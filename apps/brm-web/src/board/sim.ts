/**
 * The rules of the "campo di prova", the practice field of the landing page: a small,
 * pure re-implementation of a round of the game. The visitor drives one automaton, the
 * others are driven by a simple computer player (bot.ts). The reference is the RULES
 * header of apps/brm-game/src/sim/types.ts; numbers come from ../content/game.ts.
 *
 * Same as in the game: the crates and the pickups they hide for a given layout, density
 * and seed; walking from cell to cell at the game's speed (a walk can stop or turn back
 * half-way, and a turn first goes back to the nearer cell centre); one charge at a time
 * to start with, placed on the cell the automaton stands on, walkable by whoever stood on
 * it until they step off; the fuse, the blast (centre plus up to `range` cells in each
 * direction; walls stop it, a crate catches fire and stops it unless the charge pierces,
 * another charge is set off and stops it, pickups on the way are destroyed), chain
 * reactions, crates that burn for a while and then drop the pickup they hid, pickups
 * collected by walking on them (more charges, longer reach, more speed, piercing blasts,
 * a shield that absorbs one blast), automata knocked out by a flame, the end of the round
 * once at most one automaton is left.
 *
 * Different: the field is smaller and has no sudden death; «Calcione» is collected but
 * does nothing; the round also ends as soon as the visitor's automaton is knocked out.
 *
 * No DOM, no timers, no Math.random: `stepField` advances exactly one tick of 1/60 s and
 * the same layout, seed and inputs always give the same round.
 */
import { LOOT, PICKUP_KINDS, RULES, TICK_RATE, type PickupKind } from '../content/game';

export const TILE = { Floor: 0, Wall: 1, Crate: 2 } as const;
export type Tile = (typeof TILE)[keyof typeof TILE];

/** Up, right, down, left — the order of `arms` in an 'exploded' event. */
export type Dir = 0 | 1 | 2 | 3;
export const DIRS: readonly Dir[] = [0, 1, 2, 3];
const DX: readonly number[] = [0, 1, 0, -1];
const DY: readonly number[] = [-1, 0, 1, 0];

export interface Charge {
  readonly id: number;
  readonly cell: number;
  /** Seat of the automaton that placed it; -1 = placed by the rules (tests). */
  readonly owner: number;
  readonly range: number;
  readonly pierce: boolean;
  /** Ticks left before the blast. */
  timer: number;
  /** A flame reached it: it goes off as part of a chain. */
  chained: boolean;
  /** Seats that may still walk on it: whoever stood on its cell when it was placed. */
  passThrough: number[];
}

export interface BurningCrate {
  readonly cell: number;
  /** Ticks left before the crate falls apart. */
  timer: number;
}

export interface Automaton {
  readonly seat: number;
  /** The cell it stands on, or the one it is leaving while it walks. */
  cell: number;
  /** The cell it walks to; null = standing on the centre of `cell`. */
  target: number | null;
  /** How far it is from `cell` to `target`, 0..1. */
  progress: number;
  facing: Dir;
  alive: boolean;
  bombs: number;
  range: number;
  speedLevel: number;
  pierce: boolean;
  kick: boolean;
  shield: boolean;
  /** Ticks left of the invulnerability after a shield took a blast. */
  invulnerable: number;
  /** Ticks a computer player waits before its next decision. */
  wait: number;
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
  /** Seat driven by the visitor; null = nobody. */
  readonly player: number | null;
  phase: Phase;
  /** Ticks left of the 'ending' phase. */
  endTimer: number;
  /** Seat of the last automaton standing, once the round is over; null = nobody, or several. */
  winner: number | null;
  tick: number;
  nextId: number;
  /** State of the random numbers the computer players draw. */
  rngState: number;
}

/** What the visitor's automaton is asked to do during one tick. */
export interface FieldInput {
  readonly move: Dir | null;
  /** Place a charge on the cell it stands on. */
  readonly bomb: boolean;
}

export const NO_INPUT: FieldInput = { move: null, bomb: false };

export type FieldEvent =
  | { readonly type: 'placed'; readonly cell: number; readonly seat: number }
  /** The bomb button did nothing: why, for the visitor's automaton only. */
  | { readonly type: 'refused'; readonly cell: number; readonly seat: number; readonly reason: PlaceOutcome }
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
  | { readonly type: 'collected'; readonly cell: number; readonly kind: PickupKind; readonly seat: number }
  | { readonly type: 'shieldLost'; readonly seat: number; readonly cell: number }
  | { readonly type: 'knockedOut'; readonly seat: number; readonly cell: number }
  | { readonly type: 'roundOver'; readonly winner: number | null };

export type PlaceOutcome = 'placed' | 'outside' | 'over' | 'wall' | 'crate' | 'charge' | 'pickup' | 'limit' | 'out';

export interface FieldOptions {
  /** Share of the '.' cells that receive a crate, 0..1. */
  readonly crateDensity: number;
  /** Seed of the random crates, of the loot and of the computer players. */
  readonly seed: number;
  /** Seat driven by the visitor. */
  readonly player?: number;
}

/** Extra layout marks for hand-made fields: a lowercase letter is a crate hiding that pickup. */
const LOOT_MARKS: Readonly<Record<string, PickupKind>> = {
  b: 'bomb',
  r: 'range',
  s: 'speed',
  k: 'kick',
  p: 'pierce',
  d: 'shield',
};

/** mulberry32, seeded as the game seeds it (apps/brm-game/src/sim/rng.ts, seedRng). */
const seedState = (seed: number): number => (Math.floor(Number.isFinite(seed) ? seed : 0) ^ 0x9e3779b9) >>> 0;

function mulberry(state: number): [number, number] {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [next, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

function random(seed: number): () => number {
  let state = seedState(seed);
  return () => {
    const [next, value] = mulberry(state);
    state = next;
    return value;
  };
}

/** A random number in [0, 1) for the computer players, from the field's own sequence. */
export function fieldRandom(field: Field): number {
  const [next, value] = mulberry(field.rngState);
  field.rngState = next;
  return value;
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

  layout.forEach((row, y) => {
    if (row.length !== cols) throw new Error(`Field row ${y} has ${row.length} cells, expected ${cols}`);
    [...row].forEach((mark, x) => {
      const cell = y * cols + x;
      const border = x === 0 || y === 0 || x === cols - 1 || y === rows - 1;
      if (border && mark !== '#') throw new Error(`Field border cell (${x},${y}) must be '#'`);
      const known = mark === '#' || mark === '.' || mark === '+' || mark === '-';
      if (!known && !(mark >= '1' && mark <= '4') && LOOT_MARKS[mark] === undefined) {
        throw new Error(`Unknown field mark '${mark}' at (${x},${y})`);
      }
      marks[cell] = mark;
      if (mark === '#') tiles[cell] = TILE.Wall;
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
    if (cell === undefined) return;
    automata.push({
      seat,
      cell,
      target: null,
      progress: 0,
      facing: 2,
      alive: true,
      bombs: RULES.startBombs,
      range: RULES.range,
      speedLevel: 0,
      pierce: false,
      kick: false,
      shield: false,
      invulnerable: 0,
      wait: 0,
    });
  });

  return {
    cols,
    rows,
    tiles,
    loot,
    pickups: new Array<PickupKind | null>(size).fill(null),
    flames: new Array<number>(size).fill(0),
    charges: [],
    burning: [],
    automata,
    player: options.player ?? null,
    phase: 'playing',
    endTimer: 0,
    winner: null,
    tick: 0,
    nextId: 1,
    // A sequence of its own, so the computer players never change the crates.
    rngState: seedState(options.seed * 7919 + 1),
  };
}

// ───────────── queries ─────────────

export const chargeAt = (field: Field, cell: number): Charge | undefined =>
  field.charges.find((charge) => charge.cell === cell);

export const isBurning = (field: Field, cell: number): boolean => field.burning.some((crate) => crate.cell === cell);

export const aliveCount = (field: Field): number => field.automata.filter((automaton) => automaton.alive).length;

/** The cell an automaton counts as standing on: the one it is closer to. */
export const standingCell = (automaton: Automaton): number =>
  automaton.target !== null && automaton.progress >= 0.5 ? automaton.target : automaton.cell;

export const chargesOf = (field: Field, seat: number): number =>
  field.charges.filter((charge) => charge.owner === seat).length;

/** Cells walked per tick. */
export const speedOf = (automaton: Automaton): number =>
  (RULES.baseSpeed + RULES.speedStep * automaton.speedLevel) / TICK_RATE;

export function neighbour(field: Field, cell: number, dir: Dir): number {
  const x = (cell % field.cols) + DX[dir]!;
  const y = Math.floor(cell / field.cols) + DY[dir]!;
  if (x < 0 || y < 0 || x >= field.cols || y >= field.rows) return -1;
  return y * field.cols + x;
}

/** The direction from a cell to one of its neighbours. */
export function dirBetween(field: Field, from: number, to: number): Dir {
  const d = to - from;
  if (d === -field.cols) return 0;
  if (d === 1) return 1;
  if (d === field.cols) return 2;
  return 3;
}

const opposite = (dir: Dir): Dir => ((dir + 2) % 4) as Dir;

/** Whether `seat` may walk into `cell`: floor (a burning crate still blocks) without a charge it may not cross. */
export function enterable(field: Field, seat: number, cell: number): boolean {
  if (cell < 0 || cell >= field.tiles.length || field.tiles[cell] !== TILE.Floor) return false;
  const charge = chargeAt(field, cell);
  return !charge || charge.passThrough.includes(seat);
}

// ───────────── moves ─────────────

/**
 * Walks an automaton for one tick in `dir` (the game's lane movement, on a grid of cells).
 * With `stopAtCentre` it stops on reaching a cell centre, so a computer player can choose
 * again there; the visitor walks on without a hitch.
 */
function walk(field: Field, automaton: Automaton, dir: Dir | null, stopAtCentre: boolean): void {
  if (dir === null) return;
  automaton.facing = dir;
  let budget = speedOf(automaton);
  for (let turn = 0; turn < 4 && budget > 1e-9; turn++) {
    if (automaton.target === null) {
      const next = neighbour(field, automaton.cell, dir);
      if (!enterable(field, automaton.seat, next)) return;
      automaton.target = next;
      automaton.progress = 0;
    }
    const heading = dirBetween(field, automaton.cell, automaton.target);
    // Turning back, or turning sideways while closer to where it came from: walk back.
    if (heading === opposite(dir) || (heading !== dir && automaton.progress < 0.5)) {
      [automaton.cell, automaton.target] = [automaton.target, automaton.cell];
      automaton.progress = 1 - automaton.progress;
    }
    const left = 1 - automaton.progress;
    if (budget < left) {
      automaton.progress += budget;
      return;
    }
    budget -= left;
    automaton.cell = automaton.target;
    automaton.target = null;
    automaton.progress = 0;
    if (stopAtCentre) return;
  }
}

/**
 * Places a charge on `cell` for `seat`, as the automaton's bomb button does; seat -1
 * places one for nobody, with no limit (tests). Anything that is not possible is refused,
 * and the outcome says why.
 */
export function placeCharge(field: Field, cell: number, seat = -1): PlaceOutcome {
  if (!Number.isInteger(cell) || cell < 0 || cell >= field.tiles.length) return 'outside';
  if (field.phase === 'over') return 'over';
  const tile = field.tiles[cell];
  if (tile === TILE.Wall) return 'wall';
  if (tile === TILE.Crate) return 'crate';
  if (chargeAt(field, cell)) return 'charge';
  const owner = seat >= 0 ? field.automata.find((automaton) => automaton.seat === seat) : undefined;
  if (seat >= 0) {
    if (!owner?.alive) return 'out';
    if (chargesOf(field, seat) >= owner.bombs) return 'limit';
  } else if (field.pickups[cell] !== null) {
    return 'pickup';
  }
  field.charges.push({
    id: field.nextId++,
    cell,
    owner: seat,
    range: owner?.range ?? RULES.range,
    pierce: owner?.pierce ?? false,
    timer: RULES.fuseTicks,
    chained: false,
    passThrough: field.automata
      .filter((automaton) => automaton.alive && (automaton.cell === cell || automaton.target === cell))
      .map((automaton) => automaton.seat),
  });
  return 'placed';
}

function collect(automaton: Automaton, kind: PickupKind): void {
  switch (kind) {
    case 'bomb':
      automaton.bombs = Math.min(RULES.maxBombs, automaton.bombs + 1);
      break;
    case 'range':
      automaton.range = Math.min(RULES.maxRange, automaton.range + 1);
      break;
    case 'speed':
      automaton.speedLevel = Math.min(RULES.maxSpeedLevel, automaton.speedLevel + 1);
      break;
    case 'kick':
      automaton.kick = true;
      break;
    case 'pierce':
      automaton.pierce = true;
      break;
    case 'shield':
      automaton.shield = true;
      break;
  }
}

// ───────────── blasts ─────────────

/** Cells a blast from `cell` would reach, on the field as it is now (for the computer players). */
export function blastCells(field: Field, cell: number, range: number, pierce: boolean): number[] {
  const cells = [cell];
  for (const dir of DIRS) {
    let at = cell;
    for (let step = 1; step <= range; step++) {
      at = neighbour(field, at, dir);
      if (at < 0 || field.tiles[at] === TILE.Wall) break;
      cells.push(at);
      if (field.tiles[at] === TILE.Crate && !pierce) break;
      if (chargeAt(field, at)) break;
    }
  }
  return cells;
}

function explode(field: Field, charge: Charge, events: FieldEvent[]): void {
  const index = field.charges.indexOf(charge);
  if (index < 0) return;
  field.charges.splice(index, 1);

  const sideEvents: FieldEvent[] = [];
  const arms: number[][] = [[], [], [], []];
  field.flames[charge.cell] = RULES.flameTicks;

  for (const dir of DIRS) {
    let cell = charge.cell;
    for (let step = 1; step <= charge.range; step++) {
      cell = neighbour(field, cell, dir);
      if (cell < 0) break;
      const tile = field.tiles[cell];
      if (tile === TILE.Wall) break;
      if (tile === TILE.Crate) {
        if (!isBurning(field, cell)) {
          field.burning.push({ cell, timer: RULES.flameTicks });
          field.flames[cell] = RULES.flameTicks;
          arms[dir]!.push(cell);
          sideEvents.push({ type: 'crateIgnited', cell });
        } else if (charge.pierce) {
          arms[dir]!.push(cell);
        }
        if (charge.pierce) continue;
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

// ───────────── the tick ─────────────

/** Chooses the move of an automaton nobody drives (bot.ts), keeping tactics out of the rules. */
export type BotBrain = (field: Field, automaton: Automaton) => FieldInput;

/**
 * Advances the field by one tick and returns what happened during it. The visitor's
 * automaton follows `input`; the others follow `brain`, or stand still without one.
 */
export function stepField(field: Field, input: FieldInput = NO_INPUT, brain?: BotBrain): FieldEvent[] {
  const events: FieldEvent[] = [];
  if (field.phase === 'over') return events;
  field.tick += 1;

  // Automata, in seat order: movement, then a charge.
  for (const automaton of field.automata) {
    if (automaton.invulnerable > 0) automaton.invulnerable -= 1;
    if (!automaton.alive) continue;
    let order: FieldInput = NO_INPUT;
    if (automaton.seat === field.player) order = input;
    else if (brain) order = brain(field, automaton);
    walk(field, automaton, order.move, automaton.seat !== field.player);
    if (order.bomb) {
      const cell = standingCell(automaton);
      const outcome = placeCharge(field, cell, automaton.seat);
      if (outcome === 'placed') events.push({ type: 'placed', cell, seat: automaton.seat });
      else if (automaton.seat === field.player)
        events.push({ type: 'refused', cell, seat: automaton.seat, reason: outcome });
    }
  }

  // Whoever has stepped off a charge may no longer walk back on it.
  for (const charge of field.charges) {
    if (charge.passThrough.length === 0) continue;
    charge.passThrough = charge.passThrough.filter((seat) => {
      const automaton = field.automata.find((a) => a.seat === seat);
      return !!automaton && (automaton.cell === charge.cell || automaton.target === charge.cell);
    });
  }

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

  // A flame shortens the fuse of a charge; fuses burn; charges at zero go off in the order
  // they were placed. Flames made now only count from the next tick.
  for (const charge of field.charges) {
    if (field.flames[charge.cell]! > 0 && charge.timer > RULES.chainTicks) {
      charge.timer = RULES.chainTicks;
      charge.chained = true;
    }
  }
  for (const charge of field.charges) charge.timer -= 1;
  const due = field.charges.filter((charge) => charge.timer <= 0).sort((a, b) => a.id - b.id);
  for (const charge of due) explode(field, charge, events);

  // A flame knocks out the automaton standing on it, or takes its shield.
  for (const automaton of field.automata) {
    const cell = standingCell(automaton);
    if (!automaton.alive || automaton.invulnerable > 0 || field.flames[cell]! <= 0) continue;
    if (automaton.shield) {
      automaton.shield = false;
      automaton.invulnerable = RULES.shieldInvulnTicks;
      events.push({ type: 'shieldLost', seat: automaton.seat, cell });
    } else {
      automaton.alive = false;
      automaton.cell = cell;
      automaton.target = null;
      automaton.progress = 0;
      events.push({ type: 'knockedOut', seat: automaton.seat, cell });
    }
  }

  // Walking on a pickup collects it.
  for (const automaton of field.automata) {
    if (!automaton.alive) continue;
    const cell = standingCell(automaton);
    const kind = field.pickups[cell];
    if (!kind) continue;
    field.pickups[cell] = null;
    collect(automaton, kind);
    events.push({ type: 'collected', cell, kind, seat: automaton.seat });
  }

  // The round ends a moment after at most one automaton is left standing, or after the
  // visitor's automaton is knocked out.
  if (field.phase === 'playing') {
    const playerOut = field.player !== null && field.automata.some((a) => a.seat === field.player && !a.alive);
    if (playerOut || aliveCount(field) <= Math.min(1, field.automata.length - 1)) {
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
 * True while a charge, a flame or a burning crate is still changing on its own. Once the round is over nothing
 * moves any more, not even the charges and flames left on the field.
 */
export function isBusy(field: Field): boolean {
  if (field.phase === 'over') return false;
  return (
    field.phase === 'ending' ||
    field.burning.length > 0 ||
    field.charges.length > 0 ||
    field.flames.some((ticks) => ticks > 0)
  );
}
