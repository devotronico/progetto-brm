/**
 * The rules of the "campo di prova", the practice field of the landing page: a small,
 * pure re-implementation of the part of the game's simulation that a visitor can try
 * without driving an automaton. The reference is the RULES header of
 * apps/brm-game/src/sim/types.ts; numbers come from ../content/game.ts.
 *
 * Same as in the game: the crates and the pickups they hide for a given layout, density
 * and seed; the fuse, the blast (centre plus up to `range` cells in each direction; walls
 * stop it, a crate catches fire and stops it, another charge is set off and stops it,
 * pickups on the way are destroyed), chain reactions, crates that burn for a while and
 * then drop the pickup they hid, automata knocked out by a flame, the end of the round
 * once at most one automaton is left.
 *
 * Different: the automata never move nor place charges; the visitor places them, on free
 * cells only, with at most MAX_LIT burning at once; a hand-made layout may start with a
 * charge whose fuse is not lit yet; pickups are never collected.
 *
 * No DOM, no timers, no Math.random: `stepField` advances exactly one tick of 1/60 s and
 * the same layout and seed always give the same field.
 */
import { LOOT, PICKUP_KINDS, RULES, type PickupKind } from '../content/game';

/** Lit charges a visitor may have on the field at the same time. */
export const MAX_LIT = 3;

export const TILE = { Floor: 0, Wall: 1, Crate: 2 } as const;
export type Tile = (typeof TILE)[keyof typeof TILE];

/** Up, right, down, left — the order of `arms` in an 'exploded' event. */
const DX: readonly number[] = [0, 1, 0, -1];
const DY: readonly number[] = [-1, 0, 1, 0];

export interface Charge {
  readonly id: number;
  readonly cell: number;
  /** Ticks left before the blast; they only run once the fuse is lit. */
  timer: number;
  lit: boolean;
  /** A flame reached it: it goes off as part of a chain. */
  chained: boolean;
}

export interface BurningCrate {
  readonly cell: number;
  /** Ticks left before the crate falls apart. */
  timer: number;
}

export interface Automaton {
  readonly seat: number;
  readonly cell: number;
  alive: boolean;
}

export type Phase = 'playing' | 'ending' | 'over';

export interface Field {
  readonly cols: number;
  readonly rows: number;
  /** Row-major, index = y * cols + x. */
  readonly tiles: Tile[];
  /** Pickup hidden in the crate of each cell. */
  readonly loot: (PickupKind | null)[];
  /** Pickup lying on each cell. */
  readonly pickups: (PickupKind | null)[];
  /** Ticks left of the flame on each cell; 0 = no flame. */
  readonly flames: number[];
  readonly charges: Charge[];
  readonly burning: BurningCrate[];
  readonly automata: readonly Automaton[];
  phase: Phase;
  /** Ticks left of the 'ending' phase. */
  endTimer: number;
  /** Seat of the last automaton standing, once the round is over; null = draw. */
  winner: number | null;
  tick: number;
  nextId: number;
}

export type FieldEvent =
  | { readonly type: 'placed'; readonly cell: number }
  | { readonly type: 'lit'; readonly cell: number }
  | {
      readonly type: 'exploded';
      readonly cell: number;
      /** Cells that caught a flame in each direction (up, right, down, left), from the centre outwards. */
      readonly arms: readonly (readonly number[])[];
      readonly chained: boolean;
    }
  | { readonly type: 'crateIgnited'; readonly cell: number }
  | { readonly type: 'crateDestroyed'; readonly cell: number }
  | { readonly type: 'pickupSpawned'; readonly cell: number; readonly kind: PickupKind }
  | { readonly type: 'pickupDestroyed'; readonly cell: number; readonly kind: PickupKind }
  | { readonly type: 'knockedOut'; readonly seat: number; readonly cell: number }
  | { readonly type: 'roundOver'; readonly winner: number | null };

export type PlaceOutcome =
  'placed' | 'lit' | 'outside' | 'over' | 'wall' | 'crate' | 'charge' | 'automaton' | 'pickup' | 'limit';

export interface FieldOptions {
  /** Share of the '.' cells that receive a crate, 0..1. */
  readonly crateDensity: number;
  /** Seed of the random crates and of the loot. */
  readonly seed: number;
}

/**
 * Extra layout marks for hand-made fields, on top of the game's notation: a lowercase
 * letter is a crate hiding that pickup, '*' a charge waiting for its fuse to be lit.
 */
const LOOT_MARKS: Readonly<Record<string, PickupKind>> = {
  b: 'bomb',
  r: 'range',
  s: 'speed',
  k: 'kick',
  p: 'pierce',
  d: 'shield',
};

/** mulberry32, seeded as the game seeds it (apps/brm-game/src/sim/rng.ts, seedRng). */
function random(seed: number): () => number {
  let state = (Math.floor(Number.isFinite(seed) ? seed : 0) ^ 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

/** `count` pickups split among the kinds by their weights (largest remainder), in kind order. */
export function lootQuota(count: number): PickupKind[] {
  const total = PICKUP_KINDS.reduce((sum, kind) => sum + LOOT.weights[kind], 0);
  const exact = PICKUP_KINDS.map((kind) => (count * LOOT.weights[kind]) / total);
  const shares = exact.map(Math.floor);
  let left = count - shares.reduce((sum, n) => sum + n, 0);
  const byRemainder = PICKUP_KINDS.map((_, i) => i).sort(
    (a, b) => exact[b]! - shares[b]! - (exact[a]! - shares[a]!) || a - b,
  );
  for (const i of byRemainder) {
    if (left <= 0) break;
    shares[i]! += 1;
    left -= 1;
  }
  return PICKUP_KINDS.flatMap((kind, i) => Array.from({ length: shares[i]! }, () => kind));
}

/** Builds a field from a layout (see LOOT_MARKS and ArenaPlan.layout for the characters). */
export function createField(layout: readonly string[], options: FieldOptions): Field {
  const rows = layout.length;
  const cols = layout[0]?.length ?? 0;
  if (rows < 3 || cols < 3) throw new Error(`Field layout too small: ${cols}x${rows}`);
  const size = cols * rows;
  const tiles = new Array<Tile>(size).fill(TILE.Floor);
  const loot = new Array<PickupKind | null>(size).fill(null);
  const marks: string[] = [];
  const spawns: number[] = [];
  const charges: Charge[] = [];
  let nextId = 1;

  layout.forEach((row, y) => {
    if (row.length !== cols) throw new Error(`Field row ${y} has ${row.length} cells, expected ${cols}`);
    [...row].forEach((mark, x) => {
      const cell = y * cols + x;
      const border = x === 0 || y === 0 || x === cols - 1 || y === rows - 1;
      if (border && mark !== '#') throw new Error(`Field border cell (${x},${y}) must be '#'`);
      const known = mark === '#' || mark === '.' || mark === '+' || mark === '-' || mark === '*';
      if (!known && !(mark >= '1' && mark <= '4') && LOOT_MARKS[mark] === undefined) {
        throw new Error(`Unknown field mark '${mark}' at (${x},${y})`);
      }
      marks[cell] = mark;
      if (mark === '#') tiles[cell] = TILE.Wall;
      else if (mark === '*') charges.push({ id: nextId++, cell, timer: RULES.fuseTicks, lit: false, chained: false });
      else if (mark >= '1' && mark <= '4') spawns[Number(mark) - 1] = cell;
    });
  });

  // As in the game: a spawn and its orthogonal neighbours never get a crate.
  const keepFree = new Set<number>();
  for (const cell of spawns) {
    if (cell !== undefined) for (const near of [cell, cell - cols, cell + 1, cell + cols, cell - 1]) keepFree.add(near);
  }

  // Row by row, drawing a random number only for the '.' cells, as the game does.
  const rng = random(options.seed);
  const plainCrates: number[] = [];
  for (let cell = 0; cell < size; cell++) {
    const mark = marks[cell]!;
    if (keepFree.has(cell)) continue;
    const hidden = LOOT_MARKS[mark];
    if (hidden !== undefined) {
      tiles[cell] = TILE.Crate;
      loot[cell] = hidden;
    } else if (mark === '+' || (mark === '.' && rng() < options.crateDensity)) {
      tiles[cell] = TILE.Crate;
      plainCrates.push(cell);
    }
  }

  // The quota counts every crate, the hand-filled ones included. As in the game, the kinds
  // go in their fixed order to the crates in shuffled order: same layout and seed, same loot.
  const crateCount = tiles.filter((tile) => tile === TILE.Crate).length;
  const handFilled = loot.filter((kind) => kind !== null).length;
  const kinds = lootQuota(Math.max(0, Math.round(crateCount * LOOT.crateShare) - handFilled));
  if (plainCrates.length > 0) {
    shuffle(plainCrates, rng)
      .slice(0, kinds.length)
      .forEach((cell, i) => (loot[cell] = kinds[i]!));
  }

  const automata: Automaton[] = [];
  spawns.forEach((cell, seat) => {
    if (cell !== undefined) automata.push({ seat, cell, alive: true });
  });

  return {
    cols,
    rows,
    tiles,
    loot,
    pickups: new Array<PickupKind | null>(size).fill(null),
    flames: new Array<number>(size).fill(0),
    charges,
    burning: [],
    automata,
    phase: 'playing',
    endTimer: 0,
    winner: null,
    tick: 0,
    nextId,
  };
}

export const chargeAt = (field: Field, cell: number): Charge | undefined =>
  field.charges.find((charge) => charge.cell === cell);

export const automatonAt = (field: Field, cell: number): Automaton | undefined =>
  field.automata.find((automaton) => automaton.cell === cell);

export const isBurning = (field: Field, cell: number): boolean => field.burning.some((crate) => crate.cell === cell);

export const litCount = (field: Field): number => field.charges.filter((charge) => charge.lit).length;

export const aliveCount = (field: Field): number => field.automata.filter((automaton) => automaton.alive).length;

/**
 * The visitor's move on `cell`: lights the fuse of a charge waiting there, or places a new
 * lit charge on a free cell. Anything else is refused, and the outcome says why.
 */
export function placeCharge(field: Field, cell: number): PlaceOutcome {
  if (!Number.isInteger(cell) || cell < 0 || cell >= field.tiles.length) return 'outside';
  if (field.phase === 'over') return 'over';
  const tile = field.tiles[cell];
  if (tile === TILE.Wall) return 'wall';
  if (tile === TILE.Crate) return 'crate';
  const charge = chargeAt(field, cell);
  if (charge) {
    if (charge.lit) return 'charge';
    if (litCount(field) >= MAX_LIT) return 'limit';
    charge.lit = true;
    return 'lit';
  }
  // Knocked-out automata stay on the field until the next round, and keep their cell.
  if (automatonAt(field, cell)) return 'automaton';
  if (field.pickups[cell] !== null) return 'pickup';
  if (litCount(field) >= MAX_LIT) return 'limit';
  field.charges.push({ id: field.nextId++, cell, timer: RULES.fuseTicks, lit: true, chained: false });
  return 'placed';
}

function explode(field: Field, charge: Charge, events: FieldEvent[]): void {
  const index = field.charges.indexOf(charge);
  if (index < 0) return;
  field.charges.splice(index, 1);

  const { cols, rows } = field;
  const x0 = charge.cell % cols;
  const y0 = Math.floor(charge.cell / cols);
  const sideEvents: FieldEvent[] = [];
  const arms: number[][] = [[], [], [], []];
  field.flames[charge.cell] = RULES.flameTicks;

  for (let dir = 0; dir < 4; dir++) {
    for (let step = 1; step <= RULES.range; step++) {
      const x = x0 + DX[dir]! * step;
      const y = y0 + DY[dir]! * step;
      if (x < 0 || y < 0 || x >= cols || y >= rows) break;
      const cell = y * cols + x;
      const tile = field.tiles[cell];
      if (tile === TILE.Wall) break;
      if (tile === TILE.Crate) {
        if (!isBurning(field, cell)) {
          field.burning.push({ cell, timer: RULES.flameTicks });
          field.flames[cell] = RULES.flameTicks;
          arms[dir]!.push(cell);
          sideEvents.push({ type: 'crateIgnited', cell });
        }
        break;
      }
      field.flames[cell] = RULES.flameTicks;
      arms[dir]!.push(cell);
      if (chargeAt(field, cell)) break;
      const kind = field.pickups[cell];
      if (kind) {
        field.pickups[cell] = null;
        sideEvents.push({ type: 'pickupDestroyed', cell, kind });
      }
    }
  }

  events.push({ type: 'exploded', cell: charge.cell, arms, chained: charge.chained }, ...sideEvents);
}

/** Advances the field by one tick and returns what happened during it. */
export function stepField(field: Field): FieldEvent[] {
  const events: FieldEvent[] = [];
  if (field.phase === 'over') return events;
  field.tick += 1;

  // Flames and burning crates run down; a crate that finishes burning drops its loot.
  for (let cell = 0; cell < field.flames.length; cell++) {
    if (field.flames[cell]! > 0) field.flames[cell] = field.flames[cell]! - 1;
  }
  for (const crate of field.burning) {
    crate.timer -= 1;
    if (crate.timer > 0) continue;
    field.tiles[crate.cell] = TILE.Floor;
    events.push({ type: 'crateDestroyed', cell: crate.cell });
    const kind = field.loot[crate.cell];
    if (kind) {
      field.loot[crate.cell] = null;
      field.pickups[crate.cell] = kind;
      events.push({ type: 'pickupSpawned', cell: crate.cell, kind });
    }
  }
  field.burning.splice(0, field.burning.length, ...field.burning.filter((crate) => crate.timer > 0));

  // A flame lights a charge and shortens its fuse; lit fuses burn; charges at zero go off
  // in the order they were placed. Flames made now only count from the next tick.
  for (const charge of field.charges) {
    if (field.flames[charge.cell]! > 0 && (!charge.lit || charge.timer > RULES.chainTicks)) {
      charge.timer = Math.min(charge.timer, RULES.chainTicks);
      charge.lit = true;
      charge.chained = true;
    }
  }
  for (const charge of field.charges) if (charge.lit) charge.timer -= 1;
  const due = field.charges.filter((charge) => charge.lit && charge.timer <= 0).sort((a, b) => a.id - b.id);
  for (const charge of due) explode(field, charge, events);

  // A flame knocks out the automaton standing on it.
  for (const automaton of field.automata) {
    if (automaton.alive && field.flames[automaton.cell]! > 0) {
      automaton.alive = false;
      events.push({ type: 'knockedOut', seat: automaton.seat, cell: automaton.cell });
    }
  }

  // The round ends a moment after at most one automaton is left standing.
  if (field.phase === 'playing') {
    if (aliveCount(field) <= Math.min(1, field.automata.length - 1)) {
      field.phase = 'ending';
      field.endTimer = RULES.roundEndTicks;
    }
  } else if (field.phase === 'ending') {
    field.endTimer -= 1;
    if (field.endTimer <= 0) {
      const standing = field.automata.filter((automaton) => automaton.alive);
      field.phase = 'over';
      field.winner = standing.length === 1 ? standing[0]!.seat : null;
      events.push({ type: 'roundOver', winner: field.winner });
    }
  }

  return events;
}

/**
 * True while something on the field is still changing on its own. Once the round is over
 * nothing moves any more, not even the charges and flames left on the field.
 */
export function isBusy(field: Field): boolean {
  if (field.phase === 'over') return false;
  return (
    field.phase === 'ending' ||
    field.burning.length > 0 ||
    field.charges.some((charge) => charge.lit) ||
    field.flames.some((ticks) => ticks > 0)
  );
}
