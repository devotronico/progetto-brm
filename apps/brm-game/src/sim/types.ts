/**
 * Data model of the simulation ("sim") and the authoritative game rules.
 *
 * The sim is pure TypeScript: no DOM, no three.js, no timers, no Math.random().
 * `stepGame(state, inputs)` advances the round by exactly one tick (see config.ts)
 * and the same seed + the same inputs always produce the same round.
 * `GameState` is plain JSON-serialisable data.
 *
 * ───────────────────────────── RULES ─────────────────────────────
 *
 * GRID
 *  - The arena is a `cols × rows` grid. Cell (cx, cy): cx grows to the right,
 *    cy grows downwards (towards the camera). The outermost ring of cells is
 *    always Wall.
 *  - Positions of players and charges ("bombs") are in tile units; integer
 *    coordinates are cell centres. The cell an entity "is on" is
 *    (Math.round(x), Math.round(y)).
 *  - An entity at (x, y) OVERLAPS cell (cx, cy) when |x - cx| < 1 and |y - cy| < 1.
 *
 * TICK ORDER — one call to stepGame, while phase !== 'over':
 *   1. tick += 1; the event list is cleared; invulnerability timers tick down.
 *   2. Players, in index order: movement, then charge placement.
 *   3. Sliding charges advance.
 *   4. Pass-through bookkeeping (a player that no longer overlaps a charge
 *      loses the right to walk through it).
 *   5. Flames and burning crates: timers tick down, expired ones are removed
 *      (a crate that finishes burning becomes Empty and reveals its loot).
 *   6. Charges: any charge standing on a flame has its timer clamped to
 *      SIM.chainTicks; then every timer ticks down; charges at 0 explode in
 *      ascending id order. (Flames created now are processed from the next tick,
 *      so a chained charge explodes exactly SIM.chainTicks ticks after the flame
 *      that reached it.)
 *   7. Blast damage: every living, non-invulnerable player standing on a flame
 *      cell loses the shield (if any) or dies.
 *   8. Pickups: a living player standing on a pickup's cell collects it.
 *   9. Sudden death (ring warnings / collapses).
 *  10. Round end bookkeeping.
 *  Once phase === 'over', stepGame does nothing and returns an empty list.
 *
 * MOVEMENT ("lane" movement)
 *  - A player always sits on a lane: at least one of x / y is an exact integer.
 *  - Per tick the player may travel `playerSpeed(p) / TICK_RATE` tiles in the
 *    direction of `input.move`. `facing` becomes that direction even when blocked.
 *  - Moving along an axis requires being aligned on the other axis. When not
 *    aligned (e.g. pressing Right while standing between two rows) the player
 *    first slides towards a row/column centre from which the wanted direction is
 *    open: the nearest one if the cell beside it is enterable, otherwise the
 *    other one if that is; when neither is, the player does not move. Distance
 *    left over after reaching the centre is spent in the wanted direction.
 *  - Advancing towards the next cell centre is only allowed if that cell is
 *    enterable for the player: inside the grid, grid value Empty (burning crates
 *    still block), and not occupied by a charge — unless the player is in that
 *    charge's `passThrough` list. A blocked player stops exactly on a cell centre.
 *  - If the primary direction produces no displacement at all and `input.alt`
 *    is set, the same procedure is tried with `alt` (and `facing` follows it if
 *    it moves). This lets "hold Right + Up" turn into the first opening.
 *  - Players never collide with each other.
 *
 * CHARGES ("bombs")
 *  - A living player with `input.bomb` and `activeBombs < maxBombs` places a
 *    charge on the cell they are on, if that cell is Empty and holds no charge.
 *    Timer = SIM.bombFuseTicks; range / pierce are copied from the player.
 *    The timer does not tick down on the tick of placement, so a charge placed
 *    during tick T explodes during tick T + SIM.bombFuseTicks (unless a flame
 *    reaches it first). Every living player overlapping that cell goes into
 *    `passThrough`.
 *  - Kick: a player with `kick`, standing exactly on a cell centre, whose move is
 *    blocked by a resting charge on the next cell (and who is not in its
 *    passThrough list) sends it sliding in that direction — provided the cell
 *    beyond is free for it. The player does not move on that tick.
 *  - A sliding charge moves SIM.bombSlideSpeed tiles/s. Each time it is on a cell
 *    centre it checks the next cell and stops (resting, snapped to the centre)
 *    when that cell is not Empty, holds another charge, or is overlapped by a
 *    living player. Pickups do not stop it.
 *  - Explosion of a charge on cell C with range R: the charge is removed, its
 *    owner gets the slot back, a flame appears on C and then, independently in
 *    each of the 4 directions, on up to R cells:
 *      · Wall or outside the grid → stop, no flame.
 *      · Crate, not burning yet → it starts burning (it stays solid for
 *        SIM.flameTicks, then becomes Empty and reveals its loot) and a flame is
 *        put on it. Crate that is already burning → nothing new happens on that
 *        cell (no new flame). In both cases the blast then stops — unless the
 *        charge has `pierce`, in which case it carries on through the crate.
 *      · A cell holding another charge → flame on that cell, then stop (the
 *        other charge chains, see tick order 6).
 *      · Empty / Pit → flame; any pickup lying there is destroyed; continue.
 *    A flame lasts SIM.flameTicks ticks; a newer flame on the same cell restarts
 *    the timer and takes over the ownership.
 *
 * DAMAGE
 *  - A living player whose cell holds a flame, with invulnTicks === 0:
 *      · with a shield → the shield is consumed and invulnTicks = SIM.shieldInvulnTicks;
 *      · otherwise → dies (cause 'blast', killedBy = owner of the flame). The
 *        killer's `kills` grows by one unless it is a self-kill.
 *
 * PICKUPS
 *  - bomb: maxBombs +1 (≤ SIM.maxBombs) · range: range +1 (≤ SIM.maxRange) ·
 *    speed: speedLevel +1 (≤ SIM.maxSpeedLevel) · kick / pierce / shield: flag on.
 *  - When several players stand on the same pickup in the same tick, the one
 *    whose index comes first starting from `tick % players.length` wins.
 *  - At creation: a share (LOOT.crateShare) of the crates hides a pickup, kinds
 *    by LOOT.weights, shuffled with the seed. A custom map with placed pickups
 *    hides nothing at random: each placed pickup goes under the crate of its
 *    cell, or lies on the floor from tick 0 (spawnTick 0) when the cell has none.
 *
 * SPAWNS
 *  - From the layout's '1'–'4', or - custom maps with `spawnMode: 'auto'` - four
 *    cells picked with the seed before the crates (customMaps.ts, chooseSpawns).
 *
 * SUDDEN DEATH (only when the round has a time limit)
 *  - Rings: ring k is the set of interior cells whose distance from the border
 *    wall is k (ring 0 touches the border). `totalRings` rings collapse, enough
 *    to leave a safe area whose shorter side is at least SIM.minSafeSize.
 *  - With T = roundTicks and s = tick - T ≥ 0, ring k = floor(s / ringInterval):
 *    it starts flashing when s % ringInterval === 0 and collapses when
 *    s % ringInterval === ringWarningTicks.
 *  - Collapse: every cell of the ring becomes Pit (walls and crates vanish, loot
 *    is lost), charges / pickups / flames / burning crates on it are removed
 *    (charges do not explode; the owner gets the slot back) and every living
 *    player standing on it dies (cause 'fall', shields do not help).
 *  - Pits are not walkable and stop sliding charges, but blasts fly over them.
 *
 * ROUND END
 *  - While 'playing': as soon as the number of living players is
 *    ≤ min(1, players.length - 1), phase becomes 'ending' for SIM.roundEndTicks
 *    ticks, during which the simulation keeps running. Then phase = 'over' and
 *    the winner is the only living player — or null (draw) if nobody is left.
 *  - If the round is still 'playing' SIM.standoffTicks after the last ring's
 *    turn (tick ≥ roundTicks + totalRings·ringInterval + standoffTicks) it ends
 *    immediately as a draw.
 */

import type { PickupKind } from '../config';

export type { PickupKind };

// ───────────────────────────── basics ─────────────────────────────

/** 0 = Up (−y), 1 = Right (+x), 2 = Down (+y), 3 = Left (−x). */
export type Dir = 0 | 1 | 2 | 3;
export const DIR = { Up: 0, Right: 1, Down: 2, Left: 3 } as const;
export const DIR_DX: readonly number[] = [0, 1, 0, -1];
export const DIR_DY: readonly number[] = [-1, 0, 1, 0];
export const ALL_DIRS: readonly Dir[] = [0, 1, 2, 3];
export const oppositeDir = (d: Dir): Dir => ((d + 2) % 4) as Dir;

export type Cell = 0 | 1 | 2 | 3;
export const CELL = {
  /** Walkable floor. */
  Empty: 0,
  /** Indestructible block. */
  Wall: 1,
  /** Destructible crate (may hide a pickup). */
  Crate: 2,
  /** Collapsed floor (sudden death): not walkable, blasts fly over it. */
  Pit: 3,
} as const;

/** Per-player, per-tick input. */
export interface PlayerInput {
  /** Wanted direction, or null to stand still. */
  move: Dir | null;
  /** Optional fallback direction, tried only when `move` produces no displacement. */
  alt?: Dir | null;
  /** True on the ticks where the player asks to place a charge. */
  bomb: boolean;
}

export const NO_INPUT: Readonly<PlayerInput> = Object.freeze({ move: null, bomb: false });

// ───────────────────────────── arenas ─────────────────────────────

/** Visual theme of an arena (the renderer owns the actual look). */
export type ThemeId = 'piazza' | 'giardino' | 'molo' | 'tetti';
export const THEME_IDS: readonly ThemeId[] = ['piazza', 'giardino', 'molo', 'tetti'];

/**
 * Arena definition. `layout` has `rows` strings of `cols` characters:
 *   '#'  Wall (the whole outer ring must be '#')
 *   '.'  floor that receives a crate with probability `crateDensity`
 *   '-'  floor that always stays free
 *   '+'  floor that always starts with a crate
 *   '1' '2' '3' '4'  spawn points (exactly one of each). The spawn cell and its
 *        orthogonal floor neighbours never receive a crate.
 * Spawns 1 and 2 must be far apart: a two-player round uses exactly those.
 *
 * Custom maps (made in the map editor, see customMaps.ts) add two choices:
 *  - `spawnMode: 'auto'`: the digits of the layout are plain free floor and every
 *    round picks its four spawn points from the round's seed;
 *  - `lootMode: 'placed'`: crates hide nothing at random; the pickups are the ones
 *    of `pickups`, each hidden in the crate of its cell when the round puts one
 *    there, lying in sight on the floor otherwise.
 */
export interface ArenaDef {
  id: string;
  /** Display name (Italian). */
  name: string;
  /** One-line description shown in the lobby (Italian). */
  blurb: string;
  theme: ThemeId;
  cols: number;
  rows: number;
  layout: readonly string[];
  /** 0..1 */
  crateDensity: number;
  /** Made by a player in the map editor (customMaps.ts); the catalogue arenas leave it out. */
  custom?: boolean;
  /** Who picks the spawn points: the layout ('manual', the default) or every round, from its seed ('auto'). */
  spawnMode?: SpawnMode;
  /** Where the pickups are: hidden at random in the crates ('random', the default) or `pickups` ('placed'). */
  lootMode?: LootMode;
  /** Pickups placed by hand; used only with `lootMode: 'placed'`. */
  pickups?: readonly PlacedPickup[];
}

export type SpawnMode = 'manual' | 'auto';
export type LootMode = 'random' | 'placed';

/** A pickup placed by hand on a floor cell of a custom map. */
export interface PlacedPickup {
  cx: number;
  cy: number;
  kind: PickupKind;
}

/** Result of parsing an ArenaDef layout. */
export interface ParsedArena {
  cols: number;
  rows: number;
  /** Row-major (index = cy * cols + cx): Wall or Empty only. */
  walls: Cell[];
  /** Per cell: may a random crate be placed here ('.')? */
  crateOptional: boolean[];
  /** Per cell: is a crate guaranteed here ('+')? */
  crateFixed: boolean[];
  /**
   * Spawn cells; index 0 ↔ marker '1' … index 3 ↔ marker '4'. Empty with
   * `spawnMode: 'auto'`: every round picks its own (customMaps.ts, chooseSpawns).
   */
  spawns: { cx: number; cy: number }[];
  /** Pickups placed by hand (`lootMode: 'placed'`), or null when the crates hide them at random. */
  pickups: PlacedPickup[] | null;
}

// ───────────────────────────── state ─────────────────────────────

export interface GameConfig {
  arena: ArenaDef;
  /**
   * Participants (1–4), index-aligned with `GameState.players` and with the
   * inputs array. `slot` (0–3) is the lobby seat and decides the look;
   * `spawn` (0–3) picks the spawn point and defaults to the participant index.
   */
  players: readonly { slot: number; spawn?: number }[];
  /** Any integer; the same seed gives the same crates and loot. */
  seed: number;
  /** Round length in seconds before sudden death; 0 = no limit, no sudden death. */
  roundSeconds: number;
  /** Overrides the arena's crate density (0..1). */
  crateDensity?: number;
  /** When false no crate hides a pickup. Default true. */
  loot?: boolean;
}

export type DeathCause = 'blast' | 'fall';

export interface PlayerState {
  /** Index in `GameState.players` (and in the inputs array). */
  index: number;
  /** Lobby seat 0–3: decides colour and look. */
  slot: number;
  alive: boolean;
  x: number;
  y: number;
  facing: Dir;
  /** Did the player change position during the latest tick? */
  moving: boolean;
  speedLevel: number;
  maxBombs: number;
  /** Charges currently on the field that belong to this player. */
  activeBombs: number;
  range: number;
  kick: boolean;
  pierce: boolean;
  shield: boolean;
  /** Ticks of invulnerability left (after a shield broke). */
  invulnTicks: number;
  kills: number;
  /** Tick of death, -1 while alive. */
  deathTick: number;
  deathCause: DeathCause | null;
  /** Index of the player whose flame did it (may be the victim itself); null otherwise. */
  killedBy: number | null;
}

export interface BombState {
  id: number;
  /** Index of the player who placed it. */
  owner: number;
  /** Position in tile units; integers while resting. */
  x: number;
  y: number;
  /** Direction of travel while sliding after a kick, null when resting. */
  slideDir: Dir | null;
  /** Ticks left before detonation. */
  timer: number;
  /** Fuse length it started with (for animations). */
  fuseTicks: number;
  /** Tick during which it was placed. */
  placedTick: number;
  range: number;
  pierce: boolean;
  /** Indices of players that may still walk through it (they overlapped it when placed). */
  passThrough: number[];
}

export interface FlameState {
  cx: number;
  cy: number;
  /** Ticks left. */
  timer: number;
  /** Index of the player whose charge produced it. */
  owner: number;
}

export interface BurningCrate {
  cx: number;
  cy: number;
  /** Ticks left before the cell becomes Empty. */
  timer: number;
}

export interface PickupState {
  id: number;
  kind: PickupKind;
  cx: number;
  cy: number;
  spawnTick: number;
}

export interface CollapseState {
  /** How many rings will collapse in total (0 when sudden death is off). */
  totalRings: number;
  /** Rings that have already collapsed. */
  collapsedRings: number;
  /** Ring currently flashing its warning, or -1. */
  warningRing: number;
  /** Ticks left before `warningRing` collapses (0 when there is no warning). */
  warningTicks: number;
}

export type RoundPhase = 'playing' | 'ending' | 'over';

export interface GameState {
  arenaId: string;
  theme: ThemeId;
  cols: number;
  rows: number;
  seed: number;
  /** Tick at which sudden death begins; 0 = no time limit. */
  roundTicks: number;
  /** Ticks simulated so far. */
  tick: number;
  phase: RoundPhase;
  /** Ticks left in the 'ending' grace period. */
  endTicks: number;
  /** Index of the winner; null while the round is running or when it was a draw. */
  winner: number | null;
  /** Row-major grid, index = cy * cols + cx. */
  grid: Cell[];
  /** Pickup hidden under the crate of each cell (null = nothing). */
  loot: (PickupKind | null)[];
  players: PlayerState[];
  /** Ascending id. */
  bombs: BombState[];
  flames: FlameState[];
  burning: BurningCrate[];
  pickups: PickupState[];
  collapse: CollapseState;
  /** Next id for charges and pickups. */
  nextId: number;
  /** PRNG state (uint32). */
  rng: number;
  /** Events emitted by the latest step. */
  events: GameEvent[];
}

// ───────────────────────────── events ─────────────────────────────

export interface CellPos {
  cx: number;
  cy: number;
}

export type GameEvent =
  | { type: 'bombPlaced'; bombId: number; owner: number; cx: number; cy: number }
  | { type: 'bombKicked'; bombId: number; by: number; dir: Dir; cx: number; cy: number }
  | { type: 'bombStopped'; bombId: number; cx: number; cy: number }
  | {
      type: 'explosion';
      bombId: number;
      owner: number;
      cx: number;
      cy: number;
      range: number;
      pierce: boolean;
      /** Distance in cells of the farthest flame cell in each direction, indexed by Dir (0 = none). */
      reach: [number, number, number, number];
      /** Every cell that received a flame, centre first. */
      cells: CellPos[];
    }
  | { type: 'crateIgnited'; cx: number; cy: number }
  | { type: 'crateDestroyed'; cx: number; cy: number }
  | { type: 'pickupSpawned'; pickupId: number; kind: PickupKind; cx: number; cy: number }
  | { type: 'pickupCollected'; pickupId: number; kind: PickupKind; player: number; cx: number; cy: number }
  | { type: 'pickupDestroyed'; pickupId: number; kind: PickupKind; cx: number; cy: number }
  | { type: 'shieldBroken'; player: number }
  | { type: 'playerDied'; player: number; cause: DeathCause; killedBy: number | null; x: number; y: number }
  | { type: 'suddenDeathStarted' }
  | { type: 'ringWarning'; ring: number; cells: CellPos[] }
  | { type: 'ringCollapsed'; ring: number; cells: CellPos[] }
  | { type: 'roundEnding' }
  | { type: 'roundOver'; winner: number | null };

export type GameEventType = GameEvent['type'];

/** What an explosion from a given cell would do with the current grid (pure preview). */
export interface BlastPreview {
  /** Cells that would receive a flame, centre first. */
  cells: CellPos[];
  /** Distance in cells of the farthest flame cell in each direction, indexed by Dir (0 = none). */
  reach: [number, number, number, number];
  /** Crates that would start burning. */
  crates: CellPos[];
  /** Ids of other charges the blast would reach. */
  bombIds: number[];
}
