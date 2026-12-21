/**
 * Staging helpers shared by the black-box rule tests (tests/sim/rules-*.test.ts).
 *
 * The expectations of those tests come from the RULES header of src/sim/types.ts
 * and from the constants of src/config.ts. Nothing in here re-implements the
 * simulation: the helpers only build arenas, edit the plain-data state to stage a
 * scenario, drive `stepGame`, and read the state back without going through the
 * simulation's own queries.
 */
import { SIM, TICK_RATE, type PickupKind } from '../../src/config';
import { createGame, stepGame } from '../../src/sim/game';
import {
  ALL_DIRS,
  CELL,
  DIR_DX,
  DIR_DY,
  type ArenaDef,
  type BombState,
  type BurningCrate,
  type Cell,
  type CellPos,
  type Dir,
  type FlameState,
  type GameConfig,
  type GameEvent,
  type GameEventType,
  type GameState,
  type PickupState,
  type PlayerInput,
  type PlayerState,
} from '../../src/sim/types';

// ───────────────────────────── arenas ─────────────────────────────

/** 9x7 open floor without crates. Spawns: 1 (1,1) · 2 (7,5) · 3 (7,1) · 4 (1,5). */
export const OPEN: ArenaDef = {
  id: 'test-open',
  name: 'Test',
  blurb: '',
  theme: 'piazza',
  cols: 9,
  rows: 7,
  crateDensity: 0,
  layout: ['#########', '#1-----3#', '#-------#', '#-------#', '#-------#', '#4-----2#', '#########'],
};

/** 13x11 open floor without crates. Spawns: 1 (1,1) · 2 (11,9) · 3 (11,1) · 4 (1,9). */
export const FIELD: ArenaDef = {
  id: 'test-field',
  name: 'Test',
  blurb: '',
  theme: 'giardino',
  cols: 13,
  rows: 11,
  crateDensity: 0,
  layout: [
    '#############',
    '#1---------3#',
    '#-----------#',
    '#-----------#',
    '#-----------#',
    '#-----------#',
    '#-----------#',
    '#-----------#',
    '#-----------#',
    '#4---------2#',
    '#############',
  ],
};

/** Wraps layout rows into an ArenaDef; the size is taken from the rows themselves. */
export function arena(layout: readonly string[], crateDensity = 0): ArenaDef {
  return {
    id: 'test-inline',
    name: 'Test',
    blurb: '',
    theme: 'molo',
    cols: layout[0]?.length ?? 0,
    rows: layout.length,
    crateDensity,
    layout,
  };
}

/**
 * Floor of any size with the spawns in the corners (1 top-left, 2 bottom-right,
 * 3 top-right, 4 bottom-left). Every other interior cell is `fill`.
 */
export function openArena(cols: number, rows: number, fill: '-' | '.' | '+' = '-', crateDensity = 0): ArenaDef {
  const layout: string[] = [];
  for (let cy = 0; cy < rows; cy++) {
    let row = '';
    for (let cx = 0; cx < cols; cx++) {
      if (cx === 0 || cy === 0 || cx === cols - 1 || cy === rows - 1) row += '#';
      else if (cx === 1 && cy === 1) row += '1';
      else if (cx === cols - 2 && cy === rows - 2) row += '2';
      else if (cx === cols - 2 && cy === 1) row += '3';
      else if (cx === 1 && cy === rows - 2) row += '4';
      else row += fill;
    }
    layout.push(row);
  }
  return arena(layout, crateDensity);
}

// ───────────────────────────── rounds ─────────────────────────────

export interface RoundOptions {
  /** A player count (seats 0..n-1 on the default spawns) or explicit participants. Default 2. */
  players?: number | GameConfig['players'];
  /** Default 1. */
  seed?: number;
  /** Default 0: no time limit, no sudden death. */
  roundSeconds?: number;
  crateDensity?: number;
  loot?: boolean;
}

export function newGame(arenaDef: ArenaDef, options: RoundOptions = {}): GameState {
  const { players = 2 } = options;
  const config: GameConfig = {
    arena: arenaDef,
    players: typeof players === 'number' ? Array.from({ length: players }, (_, slot) => ({ slot })) : players,
    seed: options.seed ?? 1,
    roundSeconds: options.roundSeconds ?? 0,
  };
  if (options.crateDensity !== undefined) config.crateDensity = options.crateDensity;
  if (options.loot !== undefined) config.loot = options.loot;
  return createGame(config);
}

// ───────────────────────────── inputs ─────────────────────────────

export type Inputs = readonly (PlayerInput | null | undefined)[];

/** Stand still and ask for a charge. */
export const BOMB: Readonly<PlayerInput> = Object.freeze({ move: null, bomb: true });

export function go(move: Dir, alt: Dir | null = null, bomb = false): PlayerInput {
  return { move, alt, bomb };
}

/** Inputs in which only player `index` acts; everybody else stands still. */
export function only(index: number, input: PlayerInput): (PlayerInput | null)[] {
  const inputs: (PlayerInput | null)[] = [null, null, null, null];
  inputs[index] = input;
  return inputs;
}

// ───────────────────────────── stepping ─────────────────────────────

export type EventOf<T extends GameEventType> = Extract<GameEvent, { type: T }>;

/** An event stamped with the tick that emitted it. */
export type Logged<E extends GameEvent = GameEvent> = E & { tick: number };

/** One tick; returns its events, each stamped with the tick. */
export function step(state: GameState, inputs: Inputs = []): Logged[] {
  const events = stepGame(state, inputs);
  return events.map((event) => ({ ...event, tick: state.tick }));
}

/** `ticks` ticks with the same inputs; returns every event in order. */
export function run(state: GameState, ticks: number, inputs: Inputs = []): Logged[] {
  const log: Logged[] = [];
  for (let i = 0; i < ticks; i++) log.push(...step(state, inputs));
  return log;
}

/** Steps until `state.tick === tick`; returns every event in order. */
export function runTo(state: GameState, tick: number, inputs: Inputs = []): Logged[] {
  if (tick < state.tick) throw new Error(`runTo(${tick}): the round is already at tick ${state.tick}`);
  const log: Logged[] = [];
  while (state.tick < tick) {
    if (state.phase === 'over') throw new Error(`runTo(${tick}): the round was over at tick ${state.tick}`);
    log.push(...step(state, inputs));
  }
  return log;
}

export function eventsOf<T extends GameEventType>(log: readonly Logged[], type: T): Logged<EventOf<T>>[] {
  const matches: Logged<EventOf<T>>[] = [];
  for (const event of log) {
    if (event.type === type) matches.push(event as Logged<EventOf<T>>);
  }
  return matches;
}

/** The single event of that type in the log; throws when there is none or more than one. */
export function theEvent<T extends GameEventType>(log: readonly Logged[], type: T): Logged<EventOf<T>> {
  const matches = eventsOf(log, type);
  const [first] = matches;
  if (!first || matches.length !== 1) throw new Error(`expected exactly one '${type}' event, found ${matches.length}`);
  return first;
}

// ───────────────────────────── tick arithmetic ─────────────────────────────

/** Tiles a player walks in one tick at the given speed level. */
export function walkStep(speedLevel = 0): number {
  return (SIM.baseSpeed + SIM.speedStep * speedLevel) / TICK_RATE;
}

/** Tiles a kicked charge slides in one tick. */
export const SLIDE_STEP = SIM.bombSlideSpeed / TICK_RATE;

/** Number of ticks needed to cover `distance` at `perTick` tiles per tick (tolerant to float noise). */
export function ticksToCover(distance: number, perTick: number): number {
  return Math.ceil(distance / perTick - 1e-9);
}

// ───────────────────────────── reading the state ─────────────────────────────

export function player(state: GameState, index: number): PlayerState {
  const p = state.players[index];
  if (!p) throw new Error(`no player ${index}`);
  return p;
}

export function cellAt(state: GameState, cx: number, cy: number): Cell {
  const cell = state.grid[cy * state.cols + cx];
  if (cell === undefined) throw new Error(`cell (${cx},${cy}) is outside the grid`);
  return cell;
}

/** The charge whose cell (rounded position) is (cx, cy). */
export function chargeAt(state: GameState, cx: number, cy: number): BombState | undefined {
  return state.bombs.find((b) => Math.round(b.x) === cx && Math.round(b.y) === cy);
}

export function chargeById(state: GameState, id: number): BombState | undefined {
  return state.bombs.find((b) => b.id === id);
}

export function flameAt(state: GameState, cx: number, cy: number): FlameState | undefined {
  return state.flames.find((f) => f.cx === cx && f.cy === cy);
}

export function burningAt(state: GameState, cx: number, cy: number): BurningCrate | undefined {
  return state.burning.find((b) => b.cx === cx && b.cy === cy);
}

export function pickupAt(state: GameState, cx: number, cy: number): PickupState | undefined {
  return state.pickups.find((p) => p.cx === cx && p.cy === cy);
}

export function cell(cx: number, cy: number): CellPos {
  return { cx, cy };
}

/** Order-independent fingerprint of a set of cells ("cx,cy" strings, sorted). */
export function cellKeys(cells: readonly CellPos[]): string[] {
  return cells.map((c) => `${c.cx},${c.cy}`).sort();
}

/** The centre followed by `reach[d]` cells in each direction d. */
export function crossCells(cx: number, cy: number, reach: readonly number[]): CellPos[] {
  const cells: CellPos[] = [{ cx, cy }];
  for (const d of ALL_DIRS) {
    for (let i = 1; i <= (reach[d] ?? 0); i++)
      cells.push({ cx: cx + (DIR_DX[d] ?? 0) * i, cy: cy + (DIR_DY[d] ?? 0) * i });
  }
  return cells;
}

/** Cells of ring `ring`: interior cells whose distance from the border wall is `ring` (0 touches it). */
export function ringCellsOf(cols: number, rows: number, ring: number): CellPos[] {
  const cells: CellPos[] = [];
  for (let cy = 1; cy <= rows - 2; cy++) {
    for (let cx = 1; cx <= cols - 2; cx++) {
      const stepsToBorder = Math.min(cx, cy, cols - 1 - cx, rows - 1 - cy);
      if (stepsToBorder - 1 === ring) cells.push({ cx, cy });
    }
  }
  return cells;
}

// ───────────────────────────── staging ─────────────────────────────

export function teleport(state: GameState, index: number, x: number, y: number): PlayerState {
  const p = player(state, index);
  p.x = x;
  p.y = y;
  return p;
}

export function setCell(state: GameState, cx: number, cy: number, value: Cell): void {
  cellAt(state, cx, cy);
  state.grid[cy * state.cols + cx] = value;
}

/** Puts a crate on (cx, cy), optionally hiding a pickup under it. */
export function setCrate(state: GameState, cx: number, cy: number, loot: PickupKind | null = null): void {
  setCell(state, cx, cy, CELL.Crate);
  state.loot[cy * state.cols + cx] = loot;
}

/** Drops a pickup on the floor, as if a crate had just revealed it. */
export function dropPickup(state: GameState, kind: PickupKind, cx: number, cy: number): PickupState {
  const pickup: PickupState = { id: state.nextId++, kind, cx, cy, spawnTick: state.tick };
  state.pickups.push(pickup);
  return pickup;
}

/**
 * Lays a resting charge on (cx, cy) as if `owner` had placed it during the tick
 * that was just simulated and then stepped away (nobody may walk through it).
 * `timer` is the number of steps before it explodes: with `timer: n` the
 * explosion happens during the n-th call to `step` from now. Range and pierce
 * default to the owner's. The owner's capacity is raised when needed so that
 * `activeBombs` never exceeds `maxBombs`.
 */
export function stageCharge(
  state: GameState,
  owner: number,
  cx: number,
  cy: number,
  overrides: { timer?: number; range?: number; pierce?: boolean } = {},
): BombState {
  const p = player(state, owner);
  const charge: BombState = {
    id: state.nextId++,
    owner,
    x: cx,
    y: cy,
    slideDir: null,
    timer: overrides.timer ?? SIM.bombFuseTicks,
    fuseTicks: SIM.bombFuseTicks,
    placedTick: state.tick,
    range: overrides.range ?? p.range,
    pierce: overrides.pierce ?? p.pierce,
    passThrough: [],
    mine: false,
    firecracker: false,
  };
  state.bombs.push(charge);
  p.activeBombs += 1;
  p.maxBombs = Math.max(p.maxBombs, p.activeBombs);
  return charge;
}

/**
 * Lights a flame on (cx, cy) that is still burning during the next `lethalTicks`
 * steps (tick order: flame timers tick down before blast damage is applied, so
 * the stored timer is one more than that).
 */
export function stageFlame(state: GameState, cx: number, cy: number, owner: number, lethalTicks = 1): void {
  state.flames.push({ cx, cy, timer: lethalTicks + 1, owner });
}

/** Deep copy through JSON, as a save / network round trip would do. */
export function jsonRoundTrip(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

// ───────────────────────────── random inputs ─────────────────────────────

/** Small xorshift generator for test inputs, independent of the simulation's own PRNG. Floats in [0, 1). */
export function testRandom(seed: number): () => number {
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x85ebca6b) | 0;
  if (s === 0) s = 0x1234567;
  const next = (): number => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  for (let i = 0; i < 8; i++) next();
  return next;
}

export interface PilotOptions {
  /** Chance per tick of asking for a charge. */
  bombChance: number;
  /** Chance per tick of choosing a new direction (and a new fallback). */
  turnChance: number;
}

/**
 * A random driver for one player: keeps a direction for a while, sometimes with
 * a fallback direction, sometimes standing still, and asks for charges now and then.
 */
export function randomPilot(rand: () => number, options: PilotOptions): () => PlayerInput {
  const anyDir = (): Dir => ALL_DIRS[Math.floor(rand() * ALL_DIRS.length)] ?? 0;
  let move: Dir | null = anyDir();
  let alt: Dir | null = null;
  return () => {
    if (rand() < options.turnChance) {
      move = rand() < 0.1 ? null : anyDir();
      alt = rand() < 0.5 ? anyDir() : null;
    }
    return { move, alt, bomb: rand() < options.bombChance };
  };
}
