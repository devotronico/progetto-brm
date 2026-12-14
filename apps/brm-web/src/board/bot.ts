/**
 * The computer players of the practice field: a small, readable cousin of the game's
 * bots (apps/brm-game/src/sim/bot.ts), not a copy. At every cell centre an automaton:
 *
 *  1. runs out of the reach of every charge on the field, if it stands in it;
 *  2. otherwise places a charge where it would hit a crate or another automaton, but only
 *     if it can then reach a safe cell before the blast;
 *  3. otherwise walks towards the nearest pickup or place worth a charge, through cells
 *     no blast will reach, now and then stopping for a moment.
 *
 * Between two cell centres it keeps walking where it was going. It draws its random
 * numbers from the field (fieldRandom), so a round stays deterministic.
 */
import { RULES } from '../content/game';
import {
  DIRS,
  NO_INPUT,
  TILE,
  blastCells,
  chargesOf,
  dirBetween,
  enterable,
  fieldRandom,
  neighbour,
  speedOf,
  standingCell,
  type Automaton,
  type Dir,
  type Field,
  type FieldInput,
} from './sim';

/** Ticks a cell keeps burning once a blast reaches it. */
const BURN = RULES.flameTicks;
/** Chance of skipping a good place for a charge: the automata are no sharpshooters. */
const HESITATE = 0.35;
/** Chance of a short pause after reaching a cell, and its length in ticks. */
const IDLE_CHANCE = 0.12;
const IDLE_TICKS = [12, 40] as const;
/** How far, in cells, an automaton looks for somewhere to go. */
const HORIZON = 14;

interface Hazard {
  readonly cell: number;
  readonly range: number;
  readonly pierce: boolean;
  timer: number;
}

/**
 * For each cell, in how many ticks a flame will be on it (0 = burning now; Infinity =
 * never), following chains: a charge in the reach of another goes off chainTicks after it.
 */
export function dangerMap(field: Field, extra?: Omit<Hazard, 'timer'>): number[] {
  const danger = new Array<number>(field.tiles.length).fill(Infinity);
  field.flames.forEach((ticks, cell) => {
    if (ticks > 0) danger[cell] = 0;
  });
  const hazards: Hazard[] = field.charges.map((charge) => ({ ...charge }));
  if (extra) hazards.push({ ...extra, timer: RULES.fuseTicks });

  for (let pass = 0; pass <= hazards.length; pass++) {
    let changed = false;
    for (const hazard of hazards) {
      for (const cell of blastCells(field, hazard.cell, hazard.range, hazard.pierce)) {
        if (hazard.timer < danger[cell]!) danger[cell] = hazard.timer;
        for (const other of hazards) {
          if (other.cell === cell && other !== hazard && other.timer > hazard.timer + RULES.chainTicks) {
            other.timer = hazard.timer + RULES.chainTicks;
            changed = true;
          }
        }
      }
      // A charge placed on the cell itself is not in its own reach list when it is the extra one.
      if (hazard.timer < danger[hazard.cell]!) danger[hazard.cell] = hazard.timer;
    }
    if (!changed) break;
  }
  return danger;
}

/** Whether a walker that reaches `cell` at tick `arrive` and leaves at `leave` meets no flame there. */
const passable = (danger: readonly number[], cell: number, arrive: number, leave: number): boolean => {
  const at = danger[cell]!;
  if (at === Infinity) return true;
  if (at === 0) return false;
  return leave < at || arrive > at + BURN;
};

/**
 * Breadth-first walk from `start` through cells `seat` may enter and no flame will catch
 * while it crosses them. Returns the first step towards the nearest cell for which
 * `goal` is true, or null; `start` itself counts when `includeStart`.
 */
function search(
  field: Field,
  automaton: Automaton,
  danger: readonly number[],
  goal: (cell: number) => boolean,
  includeStart: boolean,
): { first: Dir | null; cell: number } | null {
  const start = automaton.cell;
  if (includeStart && goal(start)) return { first: null, cell: start };
  const perCell = Math.ceil(1 / speedOf(automaton));
  const seen = new Map<number, Dir>();
  seen.set(start, 0);
  let frontier: { cell: number; first: Dir | null; time: number }[] = [{ cell: start, first: null, time: 0 }];
  for (let depth = 0; depth < HORIZON && frontier.length > 0; depth++) {
    const next: typeof frontier = [];
    for (const node of frontier) {
      for (const dir of DIRS) {
        const cell = neighbour(field, node.cell, dir);
        if (seen.has(cell) || !enterable(field, automaton.seat, cell)) continue;
        const arrive = node.time + perCell;
        if (!passable(danger, cell, node.time + perCell / 2, arrive + perCell)) continue;
        const first = node.first ?? dir;
        seen.set(cell, first);
        if (goal(cell)) return { first, cell };
        next.push({ cell, first, time: arrive });
      }
    }
    frontier = next;
  }
  return null;
}

/** Whether a charge on `cell` would hit a crate or another living automaton. */
function worthACharge(field: Field, automaton: Automaton, cell: number): boolean {
  if (field.tiles[cell] !== TILE.Floor) return false;
  const reach = blastCells(field, cell, automaton.range, automaton.pierce);
  return reach.some(
    (at) =>
      (field.tiles[at] === TILE.Crate && !field.burning.some((crate) => crate.cell === at)) ||
      field.automata.some((other) => other !== automaton && other.alive && standingCell(other) === at),
  );
}

const keepWalking = (field: Field, automaton: Automaton): FieldInput =>
  automaton.target === null ? NO_INPUT : { move: dirBetween(field, automaton.cell, automaton.target), bomb: false };

/** The move of a computer player for this tick. */
export function botMove(field: Field, automaton: Automaton): FieldInput {
  if (automaton.target !== null) return keepWalking(field, automaton);
  const danger = dangerMap(field);
  const here = automaton.cell;

  // 1. In the reach of a charge: run to the nearest cell no blast will touch.
  if (danger[here] !== Infinity) {
    automaton.wait = 0;
    const way = search(field, automaton, danger, (cell) => danger[cell] === Infinity, false);
    return { move: way?.first ?? null, bomb: false };
  }

  if (automaton.wait > 0) {
    automaton.wait -= 1;
    return NO_INPUT;
  }

  // 2. A good place for a charge, with a way out: place it (the way out comes next tick).
  if (chargesOf(field, automaton.seat) < automaton.bombs && worthACharge(field, automaton, here)) {
    if (fieldRandom(field) >= HESITATE) {
      const after = dangerMap(field, { cell: here, range: automaton.range, pierce: automaton.pierce });
      if (search(field, automaton, after, (cell) => after[cell] === Infinity, false)) {
        return { move: null, bomb: true };
      }
    } else {
      automaton.wait = IDLE_TICKS[0];
    }
  }

  // 3. Somewhere to go: a pickup, or a place worth a charge, through safe cells.
  const safe = (cell: number): boolean => danger[cell] === Infinity;
  const target = search(
    field,
    automaton,
    danger,
    (cell) => safe(cell) && (field.pickups[cell] !== null || worthACharge(field, automaton, cell)),
    false,
  );
  if (fieldRandom(field) < IDLE_CHANCE) {
    automaton.wait = Math.round(IDLE_TICKS[0] + fieldRandom(field) * (IDLE_TICKS[1] - IDLE_TICKS[0]));
  }
  if (target?.first !== null && target?.first !== undefined) return { move: target.first, bomb: false };

  // Nothing in sight: a step to a random safe neighbour.
  const open = DIRS.filter((dir) => {
    const cell = neighbour(field, here, dir);
    return enterable(field, automaton.seat, cell) && safe(cell);
  });
  if (open.length === 0) return NO_INPUT;
  return { move: open[Math.floor(fieldRandom(field) * open.length)]!, bomb: false };
}
