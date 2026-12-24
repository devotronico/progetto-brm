/**
 * The deterministic simulation. The rules implemented here are specified in the
 * header of types.ts — keep the two in sync.
 */
import {
  ADVENTURE,
  ENEMY,
  LINE_TRAPS,
  LOOT,
  PICKUP_KINDS,
  SIM,
  TICK_RATE,
  TRAP,
  secondsToTicks,
  type EnemyKind,
  type PickupKind,
} from '../config';
import { parseArena } from './arenas';
import { chooseSpawns } from './customMaps';
import { nextRandom, randomInt, seedRng, shuffle } from './rng';
import {
  ALL_DIRS,
  CELL,
  DIR,
  DIR_DX,
  DIR_DY,
  NO_INPUT,
  NO_OWNER,
  oppositeDir,
  type AcidState,
  type AdventureState,
  type ArenaDef,
  type BlastPreview,
  type BombState,
  type Cell,
  type CellPos,
  type DeathCause,
  type Dir,
  type EnemyState,
  type FlameState,
  type GameConfig,
  type GooState,
  type HoleState,
  type IceState,
  type KeyState,
  type Leftover,
  type MissileState,
  type GameEvent,
  type GameState,
  type PickupState,
  type PortalState,
  type SnowballState,
  type SoulState,
  type SpikesState,
  type PlayerInput,
  type PlayerState,
  type TrapState,
} from './types';

const EPS = 1e-9;
const SNAP = 1e-6;

/** Snaps a coordinate onto the cell centre when it is within rounding noise of it. */
function snap(v: number): number {
  const r = Math.round(v);
  return Math.abs(v - r) < SNAP ? r : v;
}

// ───────────────────────────── queries ─────────────────────────────

export function inBounds(state: GameState, cx: number, cy: number): boolean {
  return cx >= 0 && cy >= 0 && cx < state.cols && cy < state.rows;
}

/** Grid value of a cell; anything outside the grid counts as Wall. */
export function getCell(state: GameState, cx: number, cy: number): Cell {
  if (!inBounds(state, cx, cy)) return CELL.Wall;
  return state.grid[cy * state.cols + cx]!;
}

/** The charge whose cell (rounded position) is (cx, cy), if any. */
export function bombAtCell(state: GameState, cx: number, cy: number): BombState | null {
  for (const b of state.bombs) {
    if (Math.round(b.x) === cx && Math.round(b.y) === cy) return b;
  }
  return null;
}

export function flameAtCell(state: GameState, cx: number, cy: number): FlameState | null {
  for (const f of state.flames) {
    if (f.cx === cx && f.cy === cy) return f;
  }
  return null;
}

export function pickupAtCell(state: GameState, cx: number, cy: number): PickupState | null {
  for (const p of state.pickups) {
    if (p.cx === cx && p.cy === cy) return p;
  }
  return null;
}

export function acidAtCell(state: GameState, cx: number, cy: number): AcidState | null {
  for (const a of state.acid) {
    if (a.cx === cx && a.cy === cy) return a;
  }
  return null;
}

export function spikesAtCell(state: GameState, cx: number, cy: number): SpikesState | null {
  for (const s of state.spikes) {
    if (s.cx === cx && s.cy === cy) return s;
  }
  return null;
}

export function portalAtCell(state: GameState, cx: number, cy: number): PortalState | null {
  for (const p of state.portals) {
    if (p.cx === cx && p.cy === cy) return p;
  }
  return null;
}

/** The mummy sheltering under its pyramid on cell (cx, cy), if any: that cell is solid. */
export function pyramidAtCell(state: GameState, cx: number, cy: number): EnemyState | null {
  for (const e of state.enemies) {
    if (e.sheltered && e.x === cx && e.y === cy) return e;
  }
  return null;
}

export function gooAtCell(state: GameState, cx: number, cy: number): GooState | null {
  for (const g of state.goo) {
    if (g.cx === cx && g.cy === cy) return g;
  }
  return null;
}

/** The first soul of a dead ghost lying on cell (cx, cy), if any. */
export function soulAtCell(state: GameState, cx: number, cy: number): SoulState | null {
  for (const s of state.souls) {
    if (s.cx === cx && s.cy === cy) return s;
  }
  return null;
}

export function iceAtCell(state: GameState, cx: number, cy: number): IceState | null {
  for (const i of state.ice) {
    if (i.cx === cx && i.cy === cy) return i;
  }
  return null;
}

/** The hole left by a mole on (cx, cy), or null. */
export function holeAtCell(state: GameState, cx: number, cy: number): HoleState | null {
  for (const h of state.holes) {
    if (h.cx === cx && h.cy === cy) return h;
  }
  return null;
}

/** Is (cx, cy) the cell of an enemy generator still standing? (Its cell is Wall meanwhile.) */
export function isGeneratorCell(state: GameState, cx: number, cy: number): boolean {
  const generator = state.adventure?.generator;
  return generator !== undefined && generator.hp > 0 && generator.cx === cx && generator.cy === cy;
}

/** How full the map is for the generator: a slime that has not split yet counts for two. */
export function enemyLoad(state: GameState): number {
  let load = 0;
  for (const e of state.enemies) load += e.kind === 'slime' && !e.split ? 2 : 1;
  return load;
}

/** The most a map holds (enemyLoad) when an enemy comes out of a slime puddle or a soul. */
const enemyRoom = (state: GameState): number => (state.adventure === null ? ENEMY.maxLoad : ADVENTURE.maxEnemies);

export function isCrateBurning(state: GameState, cx: number, cy: number): boolean {
  for (const b of state.burning) {
    if (b.cx === cx && b.cy === cy) return true;
  }
  return false;
}

/** A robot's mine no flame has set off yet: its timer stands still, an automaton in its circle sets it off. */
export function isWaitingMine(bomb: BombState): boolean {
  return bomb.mine && bomb.timer > SIM.chainTicks;
}

/** Is the position (x, y) in the circle of this mine (see Robot's mine in types.ts)? */
export function inMineCircle(bomb: BombState, x: number, y: number): boolean {
  const dx = x - bomb.x;
  const dy = y - bomb.y;
  return dx * dx + dy * dy < ENEMY.robot.mineRadius * ENEMY.robot.mineRadius;
}

/**
 * Does this flame, on the cell of this charge, set it off? Any flame does, but a
 * mine only one lit (or relit) after it was left, and none Pulcinella's
 * firecracker. `ticked`: the flame timers of `state.tick` have already ticked
 * down (from step 5 on, and between two ticks).
 */
export function flameSetsOff(state: GameState, bomb: BombState, flame: FlameState, ticked = true): boolean {
  if (bomb.firecracker) return false;
  if (!bomb.mine) return true;
  const lit = state.tick - (ticked ? 0 : 1) - (SIM.flameTicks - flame.timer);
  return lit > bomb.placedTick;
}

/** Walking speed in tiles per second on clean floor, whatever the player stands in. */
export function strideSpeed(p: PlayerState): number {
  return SIM.baseSpeed + SIM.speedStep * p.speedLevel;
}

/** Walking speed in tiles per second right now: slower in a slime puddle. */
export function playerSpeed(p: PlayerState): number {
  return p.slowed ? strideSpeed(p) * ENEMY.gooSlow : strideSpeed(p);
}

/** Does an entity at (x, y) overlap cell (cx, cy)? */
export function overlapsCell(x: number, y: number, cx: number, cy: number): boolean {
  return Math.abs(x - cx) < 1 && Math.abs(y - cy) < 1;
}

/** Is this player where the `passThrough` of a charge counts: on it, or in the circle of a mine? */
const inPassZone = (b: BombState, p: PlayerState): boolean =>
  b.mine ? inMineCircle(b, p.x, p.y) : overlapsCell(p.x, p.y, b.x, b.y);

/** May this player advance towards the centre of cell (cx, cy)? */
export function canPlayerEnter(state: GameState, p: PlayerState, cx: number, cy: number): boolean {
  if (!inBounds(state, cx, cy)) return false;
  if (state.grid[cy * state.cols + cx] !== CELL.Empty) return false;
  for (const b of state.bombs) {
    if (Math.round(b.x) === cx && Math.round(b.y) === cy && !b.passThrough.includes(p.index)) return false;
  }
  // A pyramid is solid, except for a player already overlapping it, who may walk out.
  if (state.enemies.length > 0 && pyramidAtCell(state, cx, cy) && !overlapsCell(p.x, p.y, cx, cy)) return false;
  return true;
}

/** May a sliding charge advance towards the centre of cell (cx, cy)? */
export function canBombEnter(state: GameState, bomb: BombState, cx: number, cy: number): boolean {
  if (!inBounds(state, cx, cy)) return false;
  if (state.grid[cy * state.cols + cx] !== CELL.Empty) return false;
  for (const b of state.bombs) {
    if (b === bomb) continue;
    if (Math.round(b.x) === cx && Math.round(b.y) === cy) return false;
    // A charge already sliding into (cx, cy) holds it too, so two charges never share a cell.
    if (b.slideDir !== null) {
      const tx = b.slideDir === DIR.Right ? Math.ceil(b.x) : b.slideDir === DIR.Left ? Math.floor(b.x) : b.x;
      const ty = b.slideDir === DIR.Down ? Math.ceil(b.y) : b.slideDir === DIR.Up ? Math.floor(b.y) : b.y;
      if (tx === cx && ty === cy) return false;
    }
  }
  for (const p of state.players) {
    if (p.alive && overlapsCell(p.x, p.y, cx, cy)) return false;
  }
  for (const e of state.enemies) {
    // It goes through a see-through ghost, and over a mole under the ground.
    if (e.fadeTicks === 0 && e.underTicks === 0 && overlapsCell(e.x, e.y, cx, cy)) return false;
  }
  return true;
}

/** May an enemy advance towards the centre of cell (cx, cy)? Floor without a charge. */
export function canEnemyEnter(state: GameState, cx: number, cy: number): boolean {
  if (!inBounds(state, cx, cy)) return false;
  if (state.grid[cy * state.cols + cx] !== CELL.Empty) return false;
  return bombAtCell(state, cx, cy) === null && pyramidAtCell(state, cx, cy) === null;
}

/** Is (cx, cy) floor with nothing on it: no charge, pyramid, flame, pickup nor puddle? */
function clearFloor(state: GameState, cx: number, cy: number): boolean {
  if (!canEnemyEnter(state, cx, cy) || flameAtCell(state, cx, cy) || pickupAtCell(state, cx, cy)) return false;
  if (acidAtCell(state, cx, cy) || gooAtCell(state, cx, cy) || spikesAtCell(state, cx, cy)) return false;
  if (portalAtCell(state, cx, cy) || soulAtCell(state, cx, cy) || iceAtCell(state, cx, cy)) return false;
  return holeAtCell(state, cx, cy) === null;
}

/** Is (cx, cy) floor with no charge on it? */
const bareFloor = (state: GameState, cx: number, cy: number): boolean =>
  getCell(state, cx, cy) === CELL.Empty && bombAtCell(state, cx, cy) === null;

/**
 * Does this enemy walk through crates and charges right now (see Ghost and Mole in
 * types.ts)? A mole under the ground does, and a see-through ghost; once its time is up, only while it is still in one.
 */
export function walksThrough(state: GameState, e: EnemyState): boolean {
  if (e.underTicks > 0) return true;
  if (e.fadeTicks === 0) return false;
  return e.fadeTicks > 1 || !bareFloor(state, Math.round(e.x), Math.round(e.y));
}

/** May this enemy advance towards the centre of cell (cx, cy)? As canEnemyEnter, but for a see-through ghost and a mole under the ground. */
export function mayEnter(state: GameState, e: EnemyState, cx: number, cy: number): boolean {
  if (!walksThrough(state, e)) return canEnemyEnter(state, cx, cy);
  const cell = getCell(state, cx, cy);
  return (cell === CELL.Empty || cell === CELL.Crate) && pyramidAtCell(state, cx, cy) === null;
}

/** Walking speed of an enemy in tiles per second: some kinds run while they chase, the mist of a vampire has a pace of its own. */
export function enemySpeed(e: EnemyState): number {
  if (e.bat) return e.chasing ? ENEMY.vampire.batChaseSpeed : ENEMY.vampire.batSpeed;
  if (e.mistTicks > 0) return ENEMY.vampire.mistSpeed;
  if (e.underTicks > 0) return ENEMY.mole.underSpeed;
  const tuning = ENEMY[e.kind];
  return e.chasing && 'chaseSpeed' in tuning ? tuning.chaseSpeed : tuning.speed;
}

/** Ring index of an interior cell (0 touches the border wall); -1 for border cells and outside. */
export function ringOf(cols: number, rows: number, cx: number, cy: number): number {
  if (cx < 1 || cy < 1 || cx > cols - 2 || cy > rows - 2) return -1;
  return Math.min(cx - 1, cy - 1, cols - 2 - cx, rows - 2 - cy);
}

/** All cells of a ring, row by row. */
export function ringCells(cols: number, rows: number, ring: number): CellPos[] {
  const cells: CellPos[] = [];
  for (let cy = 1; cy < rows - 1; cy++) {
    for (let cx = 1; cx < cols - 1; cx++) {
      if (ringOf(cols, rows, cx, cy) === ring) cells.push({ cx, cy });
    }
  }
  return cells;
}

/** How many rings collapse during sudden death in an arena of this size. */
export function collapseRingCount(cols: number, rows: number): number {
  const shortSide = Math.min(cols - 2, rows - 2);
  return Math.max(0, Math.floor((shortSide - SIM.minSafeSize) / 2));
}

/** Ticks left before sudden death (0 once it started, Infinity when there is no time limit). */
export function timeLeftTicks(state: GameState): number {
  if (state.roundTicks <= 0) return Infinity;
  return Math.max(0, state.roundTicks - state.tick);
}

export function livingPlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => p.alive);
}

/**
 * Pure preview of an explosion centred on (cx, cy) with the current grid.
 * `ignoreBombId` lets the caller exclude the exploding charge itself.
 */
export function computeBlast(
  state: GameState,
  cx: number,
  cy: number,
  range: number,
  pierce: boolean,
  ignoreBombId = -1,
): BlastPreview {
  const cells: CellPos[] = [{ cx, cy }];
  const reach: [number, number, number, number] = [0, 0, 0, 0];
  const crates: CellPos[] = [];
  const bombIds: number[] = [];
  let generator = false;
  for (const d of ALL_DIRS) {
    for (let i = 1; i <= range; i++) {
      const x = cx + DIR_DX[d]! * i;
      const y = cy + DIR_DY[d]! * i;
      const cell = getCell(state, x, y);
      if (cell === CELL.Wall) {
        if (state.adventure !== null && isGeneratorCell(state, x, y)) generator = true;
        break;
      }
      if (cell === CELL.Crate) {
        if (!isCrateBurning(state, x, y)) {
          crates.push({ cx: x, cy: y });
          cells.push({ cx: x, cy: y });
          reach[d] = i;
        }
        if (pierce) continue;
        break;
      }
      const other = bombAtCell(state, x, y);
      if (other && other.id !== ignoreBombId) {
        cells.push({ cx: x, cy: y });
        reach[d] = i;
        bombIds.push(other.id);
        break;
      }
      cells.push({ cx: x, cy: y });
      reach[d] = i;
    }
  }
  return { cells, reach, crates, bombIds, generator };
}

/** Deep copy of a state (the state is plain data). */
export function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

/** Short fingerprint of a state, for determinism checks. */
export function hashState(state: GameState): string {
  const json = JSON.stringify({ ...state, events: undefined });
  let h = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) {
    h ^= json.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ───────────────────────────── creation ─────────────────────────────

/** Splits `count` hidden pickups among the kinds proportionally to LOOT.weights (largest remainder). */
function allocateLoot(count: number): PickupKind[] {
  const total = PICKUP_KINDS.reduce((sum, k) => sum + LOOT.weights[k], 0);
  const shares = PICKUP_KINDS.map((kind, order) => {
    const exact = (count * LOOT.weights[kind]) / total;
    return { kind, order, n: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let assigned = shares.reduce((sum, s) => sum + s.n, 0);
  const byRest = [...shares].sort((a, b) => b.rest - a.rest || a.order - b.order);
  for (let i = 0; assigned < count; i = (i + 1) % byRest.length) {
    byRest[i]!.n += 1;
    assigned += 1;
  }
  const kinds: PickupKind[] = [];
  for (const s of shares) {
    for (let i = 0; i < s.n; i++) kinds.push(s.kind);
  }
  return kinds;
}

export function createGame(config: GameConfig): GameState {
  const { arena } = config;
  const parsed = parseArena(arena);
  const { cols, rows } = parsed;
  const count = config.players.length;
  if (count < 1 || count > 4) throw new Error(`A round needs 1 to 4 players, got ${count}`);
  // The state must stay JSON-serialisable: no NaN / Infinity may slip into it.
  if (!Number.isFinite(config.seed)) throw new Error(`Invalid seed ${config.seed}: expected a finite number`);
  if (config.roundSeconds > 0 && !Number.isFinite(config.roundSeconds)) {
    throw new Error(`Invalid round length ${config.roundSeconds}: use 0 for no time limit`);
  }

  const holder = { rng: seedRng(config.seed) };
  const grid = parsed.walls.slice();
  const loot = new Array<PickupKind | null>(cols * rows).fill(null);

  // A map that picks its spawn points does it first, so that their cells stay free like any other spawn.
  const spawns = parsed.spawns.length > 0 ? parsed.spawns : chooseSpawns(parsed, holder);

  // Spawn cells and their orthogonal neighbours always stay free, and so do the cells of the enemies,
  // the generator with the cells around it and the cells of the traps.
  const keepFree = new Set<number>(parsed.enemies.map((e) => e.cy * cols + e.cx));
  const generatorCell = checkAdventure(arena, parsed.walls, spawns, keepFree);
  for (const t of arena.traps ?? []) {
    if (!LINE_TRAPS.includes(t.kind)) keepFree.add(t.cy * cols + t.cx);
  }
  if (generatorCell >= 0) {
    keepFree.add(generatorCell);
    for (const d of ALL_DIRS) keepFree.add(generatorCell + DIR_DX[d]! + DIR_DY[d]! * cols);
  }
  for (const s of spawns) {
    keepFree.add(s.cy * cols + s.cx);
    for (const d of ALL_DIRS) {
      const nx = s.cx + DIR_DX[d]!;
      const ny = s.cy + DIR_DY[d]!;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) keepFree.add(ny * cols + nx);
    }
  }

  const density = Math.min(1, Math.max(0, config.crateDensity ?? arena.crateDensity));
  const crateCells: number[] = [];
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] !== CELL.Empty || keepFree.has(i)) continue;
    if (parsed.crateFixed[i]) {
      grid[i] = CELL.Crate;
      crateCells.push(i);
    } else if (parsed.crateOptional[i] && nextRandom(holder) < density) {
      grid[i] = CELL.Crate;
      crateCells.push(i);
    }
  }

  // Pickups placed by hand hide in the crate of their cell, or lie in sight where the round put none.
  const pickups: PickupState[] = [];
  let nextId = 1;
  if (config.loot !== false && parsed.pickups !== null) {
    for (const { cx, cy, kind } of parsed.pickups) {
      const i = cy * cols + cx;
      if (grid[i] === CELL.Crate) loot[i] = kind;
      else pickups.push({ id: nextId++, kind, cx, cy, spawnTick: 0 });
    }
  } else if (config.loot !== false && crateCells.length > 0) {
    const kinds = allocateLoot(Math.round(crateCells.length * LOOT.crateShare));
    const order = shuffle(holder, crateCells.slice());
    for (let i = 0; i < kinds.length; i++) loot[order[i]!] = kinds[i]!;
  }

  const enemies: EnemyState[] = parsed.enemies.map(({ cx, cy, kind }) => newEnemy(nextId++, kind, cx, cy, DIR.Down));

  // The generator's cell is Wall while it stands: nothing goes through it.
  if (generatorCell >= 0) grid[generatorCell] = CELL.Wall;
  const adventure = createAdventure(arena);

  const usedSpawns = new Set<number>();
  const players: PlayerState[] = config.players.map((p, index) => {
    const spawnIndex = p.spawn ?? index;
    if (!Number.isInteger(spawnIndex) || spawnIndex < 0 || spawnIndex > 3) {
      throw new Error(`Invalid spawn index ${spawnIndex} for player ${index}`);
    }
    if (usedSpawns.has(spawnIndex)) throw new Error(`Spawn ${spawnIndex} is used twice`);
    if (!Number.isFinite(p.slot)) throw new Error(`Invalid slot ${p.slot} for player ${index}`);
    usedSpawns.add(spawnIndex);
    const spawn = spawns[spawnIndex]!;
    const out = adventure !== null && p.out === true;
    return {
      index,
      slot: p.slot,
      alive: !out,
      x: spawn.cx,
      y: spawn.cy,
      facing: DIR.Down,
      moving: false,
      speedLevel: 0,
      maxBombs: SIM.startBombs,
      activeBombs: 0,
      range: SIM.startRange,
      kick: false,
      pierce: false,
      shield: false,
      invulnTicks: 0,
      slowed: false,
      zombieTicks: 0,
      frozenTicks: 0,
      warmTicks: 0,
      slideDir: null,
      kills: 0,
      deathTick: out ? 0 : -1,
      deathCause: null,
      killedBy: null,
      canRevive: adventure !== null && !out,
    };
  });

  // The maps of the adventure have no time limit.
  const roundTicks = config.roundSeconds > 0 && adventure === null ? secondsToTicks(config.roundSeconds) : 0;

  return {
    arenaId: arena.id,
    theme: arena.theme,
    cols,
    rows,
    seed: config.seed,
    roundTicks,
    tick: 0,
    phase: 'playing',
    endTicks: 0,
    winner: null,
    grid,
    loot,
    players,
    bombs: [],
    flames: [],
    burning: [],
    pickups,
    enemies,
    acid: [],
    goo: [],
    spikes: [],
    portals: [],
    souls: [],
    ice: [],
    holes: [],
    missiles: [],
    snowballs: [],
    collapse: {
      totalRings: roundTicks > 0 ? collapseRingCount(cols, rows) : 0,
      collapsedRings: 0,
      warningRing: -1,
      warningTicks: 0,
    },
    adventure,
    nextId,
    rng: holder.rng,
    events: [],
  };
}

/** A fresh enemy on the centre of (cx, cy). */
function newEnemy(id: number, kind: EnemyKind, cx: number, cy: number, dir: Dir): EnemyState {
  return {
    id,
    kind,
    x: cx,
    y: cy,
    dir,
    moving: false,
    chasing: false,
    targetX: cx,
    targetY: cy,
    split: false,
    guardTicks: 0,
    sheltered: false,
    powerTicks: kind === 'mole' ? ENEMY.mole.powerTicks : 0,
    aimTicks: 0,
    reloadTicks: 0,
    crates: kind === 'pulcinella' ? ENEMY.pulcinella.crates : 0,
    fadeTicks: 0,
    fades: kind === 'ghost' ? ENEMY.ghost.fades : 0,
    mistTicks: 0,
    bat: false,
    bats: kind === 'vampire' ? ENEMY.vampire.bats : 0,
    underTicks: 0,
    moundTicks: 0,
  };
}

/**
 * Checks the generator and the traps of a map of the adventure against the
 * layout; returns the generator's cell index, or -1 when the map has none.
 */
function checkAdventure(
  arena: ArenaDef,
  walls: readonly Cell[],
  spawns: readonly CellPos[],
  enemyCells: ReadonlySet<number>,
): number {
  const { cols, rows } = arena;
  const inner = (cx: number, cy: number): boolean =>
    Number.isInteger(cx) && Number.isInteger(cy) && cx >= 1 && cy >= 1 && cx <= cols - 2 && cy <= rows - 2;
  const traps = arena.traps ?? [];
  const generator = arena.generator;
  if (!generator) {
    if (traps.length > 0) throw new Error(`Arena "${arena.id}": traps without an enemy generator`);
    return -1;
  }
  const { cx, cy } = generator;
  const at = cy * cols + cx;
  if (!inner(cx, cy) || walls[at] !== CELL.Empty) {
    throw new Error(`Arena "${arena.id}": the generator at (${cx},${cy}) is not on the floor`);
  }
  if (spawns.some((s) => s.cx === cx && s.cy === cy) || enemyCells.has(at)) {
    throw new Error(`Arena "${arena.id}": the generator at (${cx},${cy}) shares its cell`);
  }
  if (!Number.isInteger(generator.hp) || generator.hp < 1) {
    throw new Error(`Arena "${arena.id}": the generator needs at least one hit point`);
  }
  for (const t of traps) {
    const i = t.cy * cols + t.cx;
    if (LINE_TRAPS.includes(t.kind)) {
      const dir = t.dir ?? -1;
      const nx = t.cx + (DIR_DX[dir] ?? 0);
      const ny = t.cy + (DIR_DY[dir] ?? 0);
      if (walls[i] !== CELL.Wall || dir < 0 || !inner(nx, ny)) {
        throw new Error(
          `Arena "${arena.id}": the ${t.kind} trap at (${t.cx},${t.cy}) must sit on a wall facing the floor`,
        );
      }
    } else if (!inner(t.cx, t.cy) || walls[i] !== CELL.Empty || i === at) {
      throw new Error(`Arena "${arena.id}": the ${t.kind} trap at (${t.cx},${t.cy}) is not on the floor`);
    }
  }
  return at;
}

/** The generator and the traps of a map of the adventure, as they start; null for any other arena. */
function createAdventure(arena: ArenaDef): AdventureState | null {
  const generator = arena.generator;
  if (!generator) return null;
  return {
    generator: {
      cx: generator.cx,
      cy: generator.cy,
      kind: generator.kind,
      hp: generator.hp,
      maxHp: generator.hp,
      cooldown: ADVENTURE.spawnTicks,
      spawned: 0,
    },
    traps: (arena.traps ?? []).map((t, k) => ({
      kind: t.kind,
      cx: t.cx,
      cy: t.cy,
      dir: t.dir ?? DIR.Down,
      stage: 'idle',
      timer: ADVENTURE.trapLeadTicks + ((k * ADVENTURE.trapStaggerTicks) % TRAP[t.kind].idle),
      cells: [],
    })),
    outcome: null,
  };
}

// ───────────────────────────── movement ─────────────────────────────

const BLOCKED = 0;
const MOVED = 1;
const KICKED = 2;
type MoveResult = typeof BLOCKED | typeof MOVED | typeof KICKED;

/**
 * Picks the lane centre (integer coordinate) a misaligned player should slide to:
 * the nearest one that satisfies `open`, else the other one, else null.
 */
function pickLane(v: number, open: (lane: number) => boolean): number | null {
  const lo = Math.floor(v);
  const hi = lo + 1;
  const near = Math.round(v);
  const far = near === lo ? hi : lo;
  if (open(near)) return near;
  if (open(far)) return far;
  return null;
}

function tryKick(state: GameState, p: PlayerState, cx: number, cy: number, dir: Dir, events: GameEvent[]): boolean {
  const bomb = bombAtCell(state, cx, cy);
  // Nobody kicks a robot's mine.
  if (!bomb || !p.kick || bomb.mine) return false;
  if (bomb.slideDir !== null || bomb.passThrough.includes(p.index)) return false;
  if (!canBombEnter(state, bomb, cx + DIR_DX[dir]!, cy + DIR_DY[dir]!)) return false;
  bomb.slideDir = dir;
  events.push({ type: 'bombKicked', bombId: bomb.id, by: p.index, dir, cx, cy });
  return true;
}

/** Advances an aligned player along one axis. Returns true when a charge was kicked. */
function advance(state: GameState, p: PlayerState, dir: Dir, budget: number, events: GameEvent[]): boolean {
  const horizontal = DIR_DX[dir] !== 0;
  const sign = horizontal ? DIR_DX[dir]! : DIR_DY[dir]!;
  while (budget > EPS) {
    const pos = horizontal ? p.x : p.y;
    const next = sign > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1;
    const ncx = horizontal ? next : p.x;
    const ncy = horizontal ? p.y : next;
    if (!canPlayerEnter(state, p, ncx, ncy)) {
      return Number.isInteger(pos) ? tryKick(state, p, ncx, ncy, dir, events) : false;
    }
    const step = Math.min(budget, Math.abs(next - pos));
    const moved = snap(pos + sign * step);
    if (horizontal) p.x = moved;
    else p.y = moved;
    budget -= step;
  }
  return false;
}

function movePlayer(state: GameState, p: PlayerState, dir: Dir, events: GameEvent[]): MoveResult {
  const startX = p.x;
  const startY = p.y;
  const dx = DIR_DX[dir]!;
  const dy = DIR_DY[dir]!;
  let budget = playerSpeed(p) / TICK_RATE;
  let kicked = false;

  if (dx !== 0) {
    if (!Number.isInteger(p.y)) {
      const cx = Math.round(p.x);
      const lane = pickLane(p.y, (row) => canPlayerEnter(state, p, cx, row) && canPlayerEnter(state, p, cx + dx, row));
      if (lane === null) return BLOCKED;
      const delta = lane - p.y;
      const step = Math.min(budget, Math.abs(delta));
      p.y = snap(p.y + Math.sign(delta) * step);
      budget -= step;
    }
    if (Number.isInteger(p.y)) kicked = advance(state, p, dir, budget, events);
  } else {
    if (!Number.isInteger(p.x)) {
      const cy = Math.round(p.y);
      const lane = pickLane(p.x, (col) => canPlayerEnter(state, p, col, cy) && canPlayerEnter(state, p, col, cy + dy));
      if (lane === null) return BLOCKED;
      const delta = lane - p.x;
      const step = Math.min(budget, Math.abs(delta));
      p.x = snap(p.x + Math.sign(delta) * step);
      budget -= step;
    }
    if (Number.isInteger(p.x)) kicked = advance(state, p, dir, budget, events);
  }

  if (p.x !== startX || p.y !== startY) return MOVED;
  return kicked ? KICKED : BLOCKED;
}

/**
 * One tick of the slide of a player who slipped on ice (see Ice in types.ts).
 * Returns false when it is over: the player did not get any further, and it walks
 * again on this very tick.
 */
function slidePlayer(state: GameState, p: PlayerState, dir: Dir, events: GameEvent[]): boolean {
  const startX = p.x;
  const startY = p.y;
  p.facing = dir;
  const kicked = advance(state, p, dir, ENEMY.iceSlideSpeed / TICK_RATE, events);
  p.moving = p.x !== startX || p.y !== startY;
  if (p.moving) return true;
  p.slideDir = null;
  return kicked;
}

/** A player who has just walked from cell (fromX, fromY) onto another one, with ice on it, slips that way. */
function slipOnIce(state: GameState, p: PlayerState, fromX: number, fromY: number, events: GameEvent[]): void {
  const cx = Math.round(p.x);
  const cy = Math.round(p.y);
  if ((cx === fromX && cy === fromY) || !iceAtCell(state, cx, cy)) return;
  const dir = cx > fromX ? DIR.Right : cx < fromX ? DIR.Left : cy > fromY ? DIR.Down : DIR.Up;
  p.slideDir = dir;
  events.push({ type: 'playerSlipped', player: p.index, dir, cx, cy });
}

function tryPlaceBomb(state: GameState, p: PlayerState, events: GameEvent[]): void {
  if (p.activeBombs >= p.maxBombs) return;
  const cx = Math.round(p.x);
  const cy = Math.round(p.y);
  if (getCell(state, cx, cy) !== CELL.Empty) return;
  if (bombAtCell(state, cx, cy)) return;
  if (state.enemies.length > 0 && pyramidAtCell(state, cx, cy)) return;
  const passThrough: number[] = [];
  for (const other of state.players) {
    if (other.alive && overlapsCell(other.x, other.y, cx, cy)) passThrough.push(other.index);
  }
  const bomb: BombState = {
    id: state.nextId++,
    owner: p.index,
    x: cx,
    y: cy,
    slideDir: null,
    timer: SIM.bombFuseTicks,
    fuseTicks: SIM.bombFuseTicks,
    placedTick: state.tick,
    range: p.range,
    pierce: p.pierce,
    passThrough,
    mine: false,
    firecracker: false,
  };
  state.bombs.push(bomb);
  p.activeBombs += 1;
  events.push({ type: 'bombPlaced', bombId: bomb.id, owner: p.index, cx, cy });
}

function slideBomb(state: GameState, bomb: BombState, events: GameEvent[]): void {
  const dir = bomb.slideDir;
  if (dir === null) return;
  const horizontal = DIR_DX[dir] !== 0;
  const sign = horizontal ? DIR_DX[dir]! : DIR_DY[dir]!;
  let budget = SIM.bombSlideSpeed / TICK_RATE;
  while (budget > EPS) {
    const pos = horizontal ? bomb.x : bomb.y;
    if (Number.isInteger(pos)) {
      const ncx = bomb.x + DIR_DX[dir]!;
      const ncy = bomb.y + DIR_DY[dir]!;
      if (!canBombEnter(state, bomb, ncx, ncy)) {
        bomb.slideDir = null;
        events.push({ type: 'bombStopped', bombId: bomb.id, cx: bomb.x, cy: bomb.y });
        return;
      }
    }
    const next = sign > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1;
    if (
      !Number.isInteger(pos) &&
      getCell(state, horizontal ? next : bomb.x, horizontal ? bomb.y : next) !== CELL.Empty
    ) {
      // The cell ahead collapsed while the charge was on its way: pits stop sliding
      // charges, so it comes to rest on the centre it came from.
      if (horizontal) bomb.x = next - sign;
      else bomb.y = next - sign;
      bomb.slideDir = null;
      events.push({ type: 'bombStopped', bombId: bomb.id, cx: bomb.x, cy: bomb.y });
      return;
    }
    const step = Math.min(budget, Math.abs(next - pos));
    const moved = snap(pos + sign * step);
    if (horizontal) bomb.x = moved;
    else bomb.y = moved;
    budget -= step;
  }
}

// ───────────────────────────── enemies ─────────────────────────────

interface Sighting {
  player: PlayerState;
  dir: Dir;
  distance: number;
}

/** Where an enemy heading `dir` looks: ahead, then to the right, then to the left. Never behind. */
const viewOf = (dir: Dir): Dir[] => [dir, ((dir + 1) % 4) as Dir, ((dir + 3) % 4) as Dir];

/**
 * What an enemy on a cell centre sees: the nearest living player in a straight
 * line ahead or to its sides, within its sight, before the view is stopped by a
 * cell it could not enter: one that is not floor or holds a charge (a see-through
 * ghost looks through crates and charges). Slimes and moles see nobody, zombies
 * no zombie players, snowmen the players they cannot freeze right now.
 */
function lookAround(state: GameState, e: EnemyState): Sighting | null {
  if (e.kind === 'slime' || e.kind === 'mole') return null;
  let best: Sighting | null = null;
  const sight = ENEMY[e.kind].sight;
  const ignores = (p: PlayerState): boolean =>
    e.kind === 'zombie' ? p.zombieTicks > 0 : e.kind === 'snowman' && (p.frozenTicks > 0 || p.warmTicks > 0);
  for (const dir of viewOf(e.dir)) {
    let cx = e.x;
    let cy = e.y;
    for (let distance = 1; distance <= sight; distance++) {
      if (best !== null && distance >= best.distance) break;
      cx += DIR_DX[dir]!;
      cy += DIR_DY[dir]!;
      if (!mayEnter(state, e, cx, cy)) break;
      const player = state.players.find(
        (p) => p.alive && Math.round(p.x) === cx && Math.round(p.y) === cy && !ignores(p),
      );
      if (player) {
        best = { player, dir, distance };
        break;
      }
    }
  }
  return best;
}

/** Does this ghost, solid and on a cell centre, see a charge: on its own cell, or where its view stops? */
function seesCharge(state: GameState, e: EnemyState): boolean {
  if (bombAtCell(state, e.x, e.y) !== null) return true;
  return viewOf(e.dir).some((dir) => {
    for (let k = 1; k <= ENEMY.ghost.sight; k++) {
      const cx = e.x + DIR_DX[dir]! * k;
      const cy = e.y + DIR_DY[dir]! * k;
      if (canEnemyEnter(state, cx, cy)) continue;
      return getCell(state, cx, cy) === CELL.Empty && bombAtCell(state, cx, cy) !== null;
    }
    return false;
  });
}

/** The heading of an enemy standing on a cell centre (see ENEMIES in types.ts); null when it has to wait. */
function steer(state: GameState, e: EnemyState, events: GameEvent[]): Dir | null {
  const open = (dir: Dir): boolean => mayEnter(state, e, e.x + DIR_DX[dir]!, e.y + DIR_DY[dir]!);
  if (e.fadeTicks === 1 && !bareFloor(state, e.x, e.y)) {
    // A ghost whose time ran out in a crate or on a charge: out of there, it can turn solid on bare floor only.
    e.chasing = false;
    return firstStep(
      state,
      e,
      (cx, cy) => bareFloor(state, cx, cy),
      (cx, cy) => mayEnter(state, e, cx, cy),
    );
  }
  if (e.kind === 'alien' || e.kind === 'snowman') {
    // They do not chase: they stop and take aim.
    const target = e.reloadTicks === 0 ? lookAround(state, e) : null;
    if (target !== null) {
      e.dir = target.dir;
      e.aimTicks = ENEMY[e.kind].aimTicks;
      e.reloadTicks = ENEMY[e.kind].reloadTicks;
      const type = e.kind === 'alien' ? 'alienAiming' : 'snowmanAiming';
      events.push({ type, enemyId: e.id, dir: target.dir, cx: e.x, cy: e.y });
      return null;
    }
  }
  if (e.kind === 'mole') {
    if (e.underTicks > 0) return burrow(state, e, events);
    if (e.powerTicks === 0 && feelsSomebody(state, e)) {
      e.aimTicks = ENEMY.mole.digTicks;
      events.push({ type: 'moleDigging', enemyId: e.id, cx: e.x, cy: e.y });
      return null;
    }
  }
  if (e.kind === 'robot' && robotActs(state, e, events)) return null;
  const seen = e.kind === 'alien' || e.kind === 'snowman' || e.kind === 'robot' ? null : lookAround(state, e);
  if (e.fades > 0 && e.fadeTicks === 0 && (seen !== null || seesCharge(state, e))) {
    e.fades -= 1;
    e.fadeTicks = ENEMY.ghost.fadeTicks;
    events.push({ type: 'ghostFaded', enemyId: e.id, x: e.x, y: e.y });
  }
  if (seen !== null) {
    if (!e.chasing) {
      events.push({ type: 'enemySpotted', enemyId: e.id, kind: e.kind, player: seen.player.index, x: e.x, y: e.y });
    }
    e.chasing = true;
    e.targetX = Math.round(seen.player.x);
    e.targetY = Math.round(seen.player.y);
    return seen.dir;
  }
  if (e.kind === 'pulcinella' || e.mistTicks > 0) {
    // Nobody in sight: Pulcinella, or the mist of a vampire, follows the nearest automaton all the same, along the shortest way.
    e.chasing = false;
    const way = wayToNearest(state, e);
    if (way !== null) return way;
    // An automaton on its own cell: it stays on it; none it can reach: it wanders.
    if (state.players.some((p) => p.alive && Math.round(p.x) === e.x && Math.round(p.y) === e.y)) return null;
  }
  if (e.chasing) {
    // The target lies straight ahead: the prey was seen that way.
    if ((e.x !== e.targetX || e.y !== e.targetY) && open(e.dir)) return e.dir;
    e.chasing = false;
  }
  if (e.kind === 'ghost' && state.souls.length > 0) {
    const way = wayToSoul(state, e);
    if (way !== null) return way;
  }
  if (open(e.dir)) return e.dir;
  const back = oppositeDir(e.dir);
  const turns = ALL_DIRS.filter((dir) => dir !== e.dir && dir !== back && open(dir));
  if (turns.length > 0) return turns[randomInt(state, turns.length)]!;
  return open(back) ? back : null;
}

/**
 * The first step of a shortest walk from the centre `e` stands on to a cell that is
 * `wanted`, over the cells that are `open`, at most `reach` steps long. At every
 * step the heading comes first, then right, left and back. Null when there is none.
 */
function firstStep(
  state: GameState,
  e: EnemyState,
  wanted: (cx: number, cy: number) => boolean,
  open: (cx: number, cy: number) => boolean,
  reach = Infinity,
): Dir | null {
  const { cols, rows } = state;
  const start = e.y * cols + e.x;
  // The first step of the way to each cell reached (-1 = not reached yet), and how many steps it takes.
  const first = new Int8Array(cols * rows).fill(-1);
  const steps = new Int16Array(cols * rows);
  first[start] = 4;
  const order: readonly Dir[] = [...viewOf(e.dir), oppositeDir(e.dir)];
  const queue: number[] = [start];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head]!;
    if (steps[cell]! >= reach) break;
    const x = cell % cols;
    const y = (cell - x) / cols;
    for (const d of order) {
      const nx = x + DIR_DX[d]!;
      const ny = y + DIR_DY[d]!;
      if (!open(nx, ny)) continue;
      const next = ny * cols + nx;
      if (first[next] !== -1) continue;
      first[next] = cell === start ? d : first[cell]!;
      steps[next] = steps[cell]! + 1;
      if (wanted(nx, ny)) return first[next] as Dir;
      queue.push(next);
    }
  }
  return null;
}

/**
 * The way of Pulcinella, or of a vampire's mist, to the nearest living automaton (see Pulcinella in types.ts):
 * the first step of a shortest walk to the cell (rounded position) of a living
 * player. Null when none can be reached, or one stands on its own cell.
 */
function wayToNearest(state: GameState, e: EnemyState): Dir | null {
  const { cols } = state;
  const targets = new Set<number>();
  for (const p of state.players) {
    if (p.alive) targets.add(Math.round(p.y) * cols + Math.round(p.x));
  }
  if (targets.size === 0 || targets.has(e.y * cols + e.x)) return null;
  return firstStep(
    state,
    e,
    (cx, cy) => targets.has(cy * cols + cx),
    (cx, cy) => canEnemyEnter(state, cx, cy),
  );
}

/** Could a mole come out of the ground on (cx, cy)? Floor with no charge nor pyramid on it. */
const canSurface = (state: GameState, cx: number, cy: number): boolean => canEnemyEnter(state, cx, cy);

/** Where a mole wants to come out (see Sites in types.ts), as cell indices: by the living automata. */
function moleSites(state: GameState): Set<number> {
  const sites = new Set<number>();
  for (const p of state.players) {
    if (!p.alive) continue;
    const cx = Math.round(p.x);
    const cy = Math.round(p.y);
    if (canSurface(state, cx, cy)) {
      sites.add(cy * state.cols + cx);
      continue;
    }
    for (const dir of ALL_DIRS) {
      const nx = cx + DIR_DX[dir]!;
      const ny = cy + DIR_DY[dir]!;
      if (canSurface(state, nx, ny)) sites.add(ny * state.cols + nx);
    }
  }
  return sites;
}

/** May a mole under the ground go under (cx, cy)? */
const canBurrow = (state: GameState, cx: number, cy: number): boolean => {
  const cell = getCell(state, cx, cy);
  return (cell === CELL.Empty || cell === CELL.Crate) && pyramidAtCell(state, cx, cy) === null;
};

/** Does this mole, on a cell centre, feel an automaton it could come out by? */
function feelsSomebody(state: GameState, e: EnemyState): boolean {
  const { cols } = state;
  const sites = moleSites(state);
  if (sites.size === 0) return false;
  if (sites.has(e.y * cols + e.x)) return true;
  const wanted = (cx: number, cy: number): boolean => sites.has(cy * cols + cx);
  return firstStep(state, e, wanted, (cx, cy) => canBurrow(state, cx, cy), ENEMY.mole.sense) !== null;
}

/** The heading of a mole under the ground, on a cell centre; null when it waits, or stops under its mound. */
function burrow(state: GameState, e: EnemyState, events: GameEvent[]): Dir | null {
  const { cols } = state;
  const sites = e.underTicks > 1 ? moleSites(state) : null;
  const wanted = (cx: number, cy: number): boolean =>
    sites === null ? canSurface(state, cx, cy) : sites.has(cy * cols + cx);
  if (wanted(e.x, e.y)) {
    e.moundTicks = ENEMY.mole.moundTicks;
    events.push({ type: 'moleMound', enemyId: e.id, cx: e.x, cy: e.y });
    return null;
  }
  return firstStep(state, e, wanted, (cx, cy) => canBurrow(state, cx, cy));
}

/** Step 3 for a mole under its mound: its time up, out it comes, unless something has come over it meanwhile. */
function tickMound(state: GameState, e: EnemyState, events: GameEvent[]): void {
  e.moving = false;
  e.moundTicks -= 1;
  if (e.moundTicks > 0 || !canSurface(state, e.x, e.y)) return;
  e.underTicks = 0;
  e.powerTicks = ENEMY.mole.powerTicks;
  events.push({ type: 'moleSurfaced', enemyId: e.id, cx: e.x, cy: e.y });
}

/** Can this soul come back to life where it lies (see Souls in types.ts), room on the map apart? */
function soulCanRise(state: GameState, s: SoulState): boolean {
  if (!bareFloor(state, s.cx, s.cy) || flameAtCell(state, s.cx, s.cy)) return false;
  return !state.players.some((p) => p.alive && overlapsCell(p.x, p.y, s.cx, s.cy));
}

/** A ghost's way to the soul of another one close by, clear of the flames (see Ghost in types.ts); null when there is none. */
function wayToSoul(state: GameState, e: EnemyState): Dir | null {
  if (enemyLoad(state) >= enemyRoom(state)) return null;
  const { cols } = state;
  const targets = new Set<number>();
  for (const s of state.souls) if (soulCanRise(state, s)) targets.add(s.cy * cols + s.cx);
  if (targets.size === 0 || targets.has(e.y * cols + e.x)) return null;
  return firstStep(
    state,
    e,
    (cx, cy) => targets.has(cy * cols + cx),
    (cx, cy) => mayEnter(state, e, cx, cy) && flameAtCell(state, cx, cy) === null,
    ENEMY.ghost.soulSense,
  );
}

/** Step 3, after the bites: the souls a living ghost touches come back to life (see Souls in types.ts). */
function reviveGhosts(state: GameState, events: GameEvent[]): void {
  const ghosts = state.enemies.filter((e) => e.kind === 'ghost');
  if (ghosts.length === 0) return;
  const room = enemyRoom(state);
  let load = enemyLoad(state);
  state.souls = state.souls.filter((s) => {
    const by = ghosts.find((e) => Math.abs(e.x - s.cx) < ENEMY.reach && Math.abs(e.y - s.cy) < ENEMY.reach);
    if (!by || load + 1 > room || !soulCanRise(state, s)) return true;
    const ghost = newEnemy(state.nextId++, 'ghost', s.cx, s.cy, oppositeDir(by.dir));
    ghost.fades = s.fades;
    state.enemies.push(ghost);
    load += 1;
    events.push({ type: 'ghostRevived', enemyId: ghost.id, soul: s.id, by: by.id, cx: s.cx, cy: s.cy });
    return false;
  });
}

/**
 * Step 5 for a see-through ghost: its time runs, and at the end it is solid again
 * - once it stands wholly on bare floor, out of every crate and charge.
 */
function tickFade(state: GameState, e: EnemyState, events: GameEvent[]): void {
  e.fadeTicks -= 1;
  if (e.fadeTicks > 0) return;
  for (const cx of [Math.floor(e.x), Math.ceil(e.x)]) {
    for (const cy of [Math.floor(e.y), Math.ceil(e.y)]) {
      if (bareFloor(state, cx, cy)) continue;
      e.fadeTicks = 1;
      return;
    }
  }
  events.push({ type: 'ghostSolid', enemyId: e.id, x: e.x, y: e.y });
}

/**
 * A robot on a cell centre (see Robot in types.ts): kicks away a charge next to
 * it, or fires a missile at a player it sees far enough; then heads the other
 * way. Returns true when it did either (it stays put on that tick).
 */
function robotActs(state: GameState, e: EnemyState, events: GameEvent[]): boolean {
  for (const dir of [...viewOf(e.dir), oppositeDir(e.dir)]) {
    const cx = e.x + DIR_DX[dir]!;
    const cy = e.y + DIR_DY[dir]!;
    const bomb = bombAtCell(state, cx, cy);
    // Neither a mine nor Pulcinella's firecracker: those it leaves where they are.
    if (!bomb || bomb.mine || bomb.firecracker || bomb.slideDir !== null || bomb.x !== cx || bomb.y !== cy) continue;
    if (!canBombEnter(state, bomb, cx + DIR_DX[dir]!, cy + DIR_DY[dir]!)) continue;
    bomb.slideDir = dir;
    events.push({ type: 'robotKicked', enemyId: e.id, bombId: bomb.id, dir, cx, cy });
    e.dir = oppositeDir(dir);
    return true;
  }
  if (e.reloadTicks > 0) return false;
  const target = lookAround(state, e);
  if (target === null || target.distance < ENEMY.robot.minRange) return false;
  const missile: MissileState = { id: state.nextId++, x: e.x, y: e.y, dir: target.dir };
  state.missiles.push(missile);
  e.reloadTicks = ENEMY.robot.reloadTicks;
  events.push({ type: 'missileFired', enemyId: e.id, missileId: missile.id, dir: target.dir, cx: e.x, cy: e.y });
  e.dir = oppositeDir(target.dir);
  return true;
}

/** May a missile or a snowball fly towards the centre of cell (cx, cy)? Floor or pit, with no charge and no pyramid. */
function missileCanEnter(state: GameState, cx: number, cy: number): boolean {
  if (!inBounds(state, cx, cy)) return false;
  const cell = state.grid[cy * state.cols + cx];
  if (cell !== CELL.Empty && cell !== CELL.Pit) return false;
  return bombAtCell(state, cx, cy) === null && pyramidAtCell(state, cx, cy) === null;
}

function missileTouches(state: GameState, m: MissileState): boolean {
  return state.players.some((p) => p.alive && Math.abs(p.x - m.x) < ENEMY.reach && Math.abs(p.y - m.y) < ENEMY.reach);
}

/** One tick of a missile's flight; returns true when it exploded. */
function flyMissile(state: GameState, m: MissileState, events: GameEvent[]): boolean {
  const burst = (): true => {
    blastAt(state, m.id, NO_OWNER, Math.round(m.x), Math.round(m.y), ENEMY.robot.missileRange, false, events);
    return true;
  };
  if (missileTouches(state, m)) return burst();
  const horizontal = DIR_DX[m.dir] !== 0;
  const sign = horizontal ? DIR_DX[m.dir]! : DIR_DY[m.dir]!;
  let budget = ENEMY.robot.missileSpeed / TICK_RATE;
  while (budget > EPS) {
    const pos = horizontal ? m.x : m.y;
    const next = sign > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1;
    if (!missileCanEnter(state, horizontal ? next : m.x, horizontal ? m.y : next)) return burst();
    const step = Math.min(budget, Math.abs(next - pos));
    const moved = snap(pos + sign * step);
    if (horizontal) m.x = moved;
    else m.y = moved;
    budget -= step;
    if (missileTouches(state, m)) return burst();
  }
  return false;
}

/** A snowman that has finished winding up throws a snowball along its heading (see Snowman in types.ts). */
function throwSnowball(state: GameState, e: EnemyState, events: GameEvent[]): void {
  const ball: SnowballState = { id: state.nextId++, x: e.x, y: e.y, dir: e.dir };
  state.snowballs.push(ball);
  events.push({ type: 'snowballThrown', enemyId: e.id, snowballId: ball.id, dir: e.dir, cx: e.x, cy: e.y });
}

/** A snowball hits this player: the shield takes it, or the player freezes, unless it cannot right now. */
function freezePlayer(state: GameState, p: PlayerState, events: GameEvent[]): void {
  if (p.invulnTicks > 0 || p.frozenTicks > 0 || p.warmTicks > 0) return;
  if (p.shield) {
    hurtPlayer(state, p, 'enemy', null, events);
    return;
  }
  p.frozenTicks = ENEMY.snowman.freezeTicks;
  p.slideDir = null;
  p.moving = false;
  events.push({ type: 'playerFrozen', player: p.index, x: p.x, y: p.y });
}

/** One tick of a snowball's flight; returns true when it burst. */
function flySnowball(state: GameState, s: SnowballState, events: GameEvent[]): boolean {
  const burst = (player: PlayerState | null, melted: boolean): true => {
    const hit = player === null ? null : player.index;
    events.push({ type: 'snowballBurst', snowballId: s.id, dir: s.dir, x: s.x, y: s.y, player: hit, melted });
    if (player !== null) freezePlayer(state, player, events);
    return true;
  };
  const stopped = (): boolean => {
    if (flameAtCell(state, Math.round(s.x), Math.round(s.y))) return burst(null, true);
    const player = state.players.find((p) => p.alive && touching(p, s.x, s.y));
    return player !== undefined && burst(player, false);
  };
  if (stopped()) return true;
  const horizontal = DIR_DX[s.dir] !== 0;
  const sign = horizontal ? DIR_DX[s.dir]! : DIR_DY[s.dir]!;
  let budget = ENEMY.snowman.snowballSpeed / TICK_RATE;
  while (budget > EPS) {
    const pos = horizontal ? s.x : s.y;
    const next = sign > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1;
    if (!missileCanEnter(state, horizontal ? next : s.x, horizontal ? s.y : next)) return burst(null, false);
    const step = Math.min(budget, Math.abs(next - pos));
    const moved = snap(pos + sign * step);
    if (horizontal) s.x = moved;
    else s.y = moved;
    budget -= step;
    if (stopped()) return true;
  }
  return false;
}

/** Moves an enemy for one tick: from centre to centre, deciding where to go on every centre. */
function moveEnemy(state: GameState, e: EnemyState, events: GameEvent[]): void {
  const startX = e.x;
  const startY = e.y;
  const centred = (): boolean => Number.isInteger(e.x) && Number.isInteger(e.y);
  if (centred()) {
    const dir = steer(state, e, events);
    if (dir === null) {
      e.moving = false;
      return;
    }
    e.dir = dir;
  }
  let budget = enemySpeed(e) / TICK_RATE;
  let turnedBack = false;
  while (budget > EPS) {
    const horizontal = DIR_DX[e.dir] !== 0;
    const sign = horizontal ? DIR_DX[e.dir]! : DIR_DY[e.dir]!;
    const pos = horizontal ? e.x : e.y;
    const next = sign > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1;
    if (!mayEnter(state, e, horizontal ? next : e.x, horizontal ? e.y : next)) {
      // On a centre, steer() only picks open ways; between two, the way ahead was just closed: back it goes.
      if (Number.isInteger(pos) || turnedBack) break;
      e.dir = oppositeDir(e.dir);
      e.chasing = false;
      turnedBack = true;
      continue;
    }
    const stepLength = Math.min(budget, Math.abs(next - pos));
    const moved = snap(pos + sign * stepLength);
    if (horizontal) e.x = moved;
    else e.y = moved;
    budget -= stepLength;
    if (budget > EPS && centred()) {
      const dir = steer(state, e, events);
      if (dir === null) break;
      e.dir = dir;
    }
  }
  e.moving = e.x !== startX || e.y !== startY;
}

/** An aiming alien shoots along its heading (see Alien in types.ts). */
function fireLaser(state: GameState, e: EnemyState, events: GameEvent[]): void {
  let cx = e.x;
  let cy = e.y;
  let length = 0;
  let hit: PlayerState | null = null;
  for (let distance = 1; distance <= ENEMY.alien.sight && hit === null; distance++) {
    cx += DIR_DX[e.dir]!;
    cy += DIR_DY[e.dir]!;
    if (!canEnemyEnter(state, cx, cy)) break;
    length = distance;
    hit = state.players.find((p) => p.alive && Math.round(p.x) === cx && Math.round(p.y) === cy) ?? null;
  }
  events.push({
    type: 'laserFired',
    enemyId: e.id,
    dir: e.dir,
    cx: e.x,
    cy: e.y,
    length,
    player: hit === null ? null : hit.index,
  });
  if (hit !== null && hit.invulnTicks === 0) hurtPlayer(state, hit, 'laser', null, events);
}

/**
 * The cells a blast will reach within `lead` ticks (see the mummy's pyramid in
 * types.ts): from every charge whose timer is at most `lead` or which stands on
 * a flame that sets it off (a mine no flame has set off has no timer to count).
 * As cell indices. `ticked` as in flameSetsOff.
 */
function threatenedCells(state: GameState, lead: number, ticked: boolean): Set<number> {
  const cells = new Set<number>();
  for (const b of state.bombs) {
    const cx = Math.round(b.x);
    const cy = Math.round(b.y);
    const flame = flameAtCell(state, cx, cy);
    const lit = flame !== null && flameSetsOff(state, b, flame, ticked);
    if ((b.timer > lead || isWaitingMine(b)) && !lit) continue;
    for (const c of computeBlast(state, cx, cy, b.range, b.pierce, b.id).cells) cells.add(c.cy * state.cols + c.cx);
  }
  return cells;
}

/** Mummies: under the pyramid when a blast is coming, out of it once it has passed. */
function shelterMummies(state: GameState, events: GameEvent[]): void {
  let threats: Set<number> | null = null;
  for (const e of state.enemies) {
    if (e.kind !== 'mummy' || (!e.sheltered && e.powerTicks > 0)) continue;
    const cx = Math.round(e.x);
    const cy = Math.round(e.y);
    threats ??= threatenedCells(state, ENEMY.mummy.shelterLeadTicks, false);
    const threatened = threats.has(cy * state.cols + cx);
    if (e.sheltered) {
      if (threatened || flameAtCell(state, cx, cy)) continue;
      e.sheltered = false;
      events.push({ type: 'mummyUncovered', enemyId: e.id, cx, cy });
    } else if (threatened) {
      e.x = cx;
      e.y = cy;
      e.sheltered = true;
      e.chasing = false;
      e.moving = false;
      e.powerTicks = ENEMY.mummy.powerTicks;
      events.push({ type: 'mummySheltered', enemyId: e.id, cx, cy });
    }
  }
}

/** Aliens: away from a blast that is coming, as far from the automata as they can get. Returns who jumped. */
function teleportAliens(state: GameState, events: GameEvent[]): EnemyState[] | null {
  let threats: Set<number> | null = null;
  let jumped: EnemyState[] | null = null;
  for (const e of state.enemies) {
    if (e.kind !== 'alien' || e.powerTicks > 0) continue;
    const fromX = e.x;
    const fromY = e.y;
    threats ??= threatenedCells(state, ENEMY.alien.dodgeLeadTicks, false);
    if (!threats.has(Math.round(fromY) * state.cols + Math.round(fromX))) continue;
    const landing = farthestCell(state, e, threats);
    if (landing === null) continue;
    e.x = landing % state.cols;
    e.y = (landing - e.x) / state.cols;
    e.aimTicks = 0;
    e.chasing = false;
    e.moving = false;
    e.powerTicks = ENEMY.alien.powerTicks;
    events.push({ type: 'alienTeleported', enemyId: e.id, fromX, fromY, cx: e.x, cy: e.y });
    (jumped ??= []).push(e);
  }
  return jumped;
}

/**
 * Pulcinella: a crate on the cell next to it, against the blast of a charge that
 * is coming (see Pulcinella's crates in types.ts). Returns who raised one: it
 * stays put on that tick.
 */
function guardPulcinellas(state: GameState, events: GameEvent[]): EnemyState[] | null {
  let raised: EnemyState[] | null = null;
  for (const e of state.enemies) {
    if (e.kind !== 'pulcinella' || e.crates <= 0) continue;
    const cx = Math.round(e.x);
    const cy = Math.round(e.y);
    const dir = incomingBlast(state, cx, cy);
    if (dir === null) continue;
    const kx = cx + DIR_DX[dir]!;
    const ky = cy + DIR_DY[dir]!;
    if (!crateFits(state, e, kx, ky)) continue;
    e.x = cx;
    e.y = cy;
    e.moving = false;
    e.crates -= 1;
    const i = ky * state.cols + kx;
    state.grid[i] = CELL.Crate;
    state.loot[i] = null;
    events.push({ type: 'crateRaised', enemyId: e.id, cx: kx, cy: ky });
    (raised ??= []).push(e);
  }
  return raised;
}

/**
 * The way the nearest blast coming for cell (cx, cy) comes from: a charge along
 * its row or column, 2 to ENEMY.pulcinella.guardReach cells away with only bare
 * floor in between, without pierce, whose blast reaches the cell and is due
 * within ENEMY.pulcinella.guardLeadTicks (or which stands on a flame that sets it
 * off). Ties: Up, Right, Down, Left. Null when there is none.
 */
function incomingBlast(state: GameState, cx: number, cy: number): Dir | null {
  let best: Dir | null = null;
  let bestDistance = Infinity;
  for (const dir of ALL_DIRS) {
    for (let k = 1; k <= ENEMY.pulcinella.guardReach && k < bestDistance; k++) {
      const x = cx + DIR_DX[dir]! * k;
      const y = cy + DIR_DY[dir]! * k;
      if (getCell(state, x, y) !== CELL.Empty) break;
      const bomb = bombAtCell(state, x, y);
      if (!bomb) continue;
      if (k >= 2 && !bomb.pierce && bomb.range >= k && blastComing(state, bomb, ENEMY.pulcinella.guardLeadTicks)) {
        best = dir;
        bestDistance = k;
      }
      break;
    }
  }
  return best;
}

/** Will this charge go off within `lead` ticks? As threatenedCells sees it, before the flames of this tick tick down. */
function blastComing(state: GameState, bomb: BombState, lead: number): boolean {
  const flame = flameAtCell(state, Math.round(bomb.x), Math.round(bomb.y));
  if (flame !== null && flameSetsOff(state, bomb, flame, false)) return true;
  return bomb.timer <= lead && !isWaitingMine(bomb);
}

/**
 * May Pulcinella `e` raise a crate on (cx, cy)? Bare floor with nothing on it or
 * on its way into it: no charge, flame, pickup, puddle, missile or snowball, no living
 * player and no other enemy overlapping it.
 */
function crateFits(state: GameState, e: EnemyState, cx: number, cy: number): boolean {
  if (!clearFloor(state, cx, cy)) return false;
  for (const b of state.bombs) {
    if (b.slideDir === null) continue;
    const tx = b.slideDir === DIR.Right ? Math.ceil(b.x) : b.slideDir === DIR.Left ? Math.floor(b.x) : b.x;
    const ty = b.slideDir === DIR.Down ? Math.ceil(b.y) : b.slideDir === DIR.Up ? Math.floor(b.y) : b.y;
    if (tx === cx && ty === cy) return false;
  }
  if (state.players.some((p) => p.alive && overlapsCell(p.x, p.y, cx, cy))) return false;
  if (state.enemies.some((o) => o !== e && o.underTicks === 0 && overlapsCell(o.x, o.y, cx, cy))) return false;
  return ![...state.missiles, ...state.snowballs].some((m) => overlapsCell(m.x, m.y, cx, cy));
}

/** Vampires: into mist with a charge close by (see Mist in types.ts). It does not stop them. */
function mistVampires(state: GameState, events: GameEvent[]): void {
  if (state.bombs.length === 0) return;
  for (const e of state.enemies) {
    if (e.kind !== 'vampire' || e.bat || e.mistTicks > 0 || e.powerTicks > 0) continue;
    if (!nearCharge(state, Math.round(e.x), Math.round(e.y))) continue;
    e.mistTicks = ENEMY.vampire.mistTicks;
    e.powerTicks = ENEMY.vampire.powerTicks;
    events.push({ type: 'vampireMisted', enemyId: e.id, x: e.x, y: e.y });
  }
}

/** Is there a charge at most ENEMY.vampire.mistSense steps from (cx, cy), walls or not? */
function nearCharge(state: GameState, cx: number, cy: number): boolean {
  return state.bombs.some(
    (b) => Math.abs(Math.round(b.x) - cx) + Math.abs(Math.round(b.y) - cy) <= ENEMY.vampire.mistSense,
  );
}

/**
 * A vampire's bat touches a player (see Vampire's bat in types.ts): the player is
 * back to what every automaton starts a round with, the bat to a vampire.
 */
function drainPlayer(p: PlayerState, bat: EnemyState, events: GameEvent[]): void {
  p.maxBombs = SIM.startBombs;
  p.range = SIM.startRange;
  p.speedLevel = 0;
  p.kick = false;
  p.pierce = false;
  p.shield = false;
  // The vampire is right on top of it: time to get away.
  p.invulnTicks = ENEMY.vampire.drainGuardTicks;
  bat.bat = false;
  bat.chasing = false;
  events.push({ type: 'playerDrained', player: p.index, enemyId: bat.id, x: bat.x, y: bat.y });
}

/** Where a teleporting alien lands (see Alien's teleport in types.ts), as a cell index; null when nowhere. */
function farthestCell(state: GameState, alien: EnemyState, threats: Set<number>): number | null {
  const { cols, rows } = state;
  const living = state.players.filter((p) => p.alive);
  let best: number | null = null;
  let bestNear = -1;
  let bestSum = -1;
  for (let cy = 1; cy < rows - 1; cy++) {
    for (let cx = 1; cx < cols - 1; cx++) {
      const cell = cy * cols + cx;
      if (threats.has(cell) || !canEnemyEnter(state, cx, cy) || flameAtCell(state, cx, cy)) continue;
      if (state.enemies.some((o) => o !== alien && overlapsCell(o.x, o.y, cx, cy))) continue;
      let near = Infinity;
      let sum = 0;
      for (const p of living) {
        const d = Math.abs(Math.round(p.x) - cx) + Math.abs(Math.round(p.y) - cy);
        near = Math.min(near, d);
        sum += d;
      }
      if (near > bestNear || (near === bestNear && sum > bestSum)) {
        best = cell;
        bestNear = near;
        bestSum = sum;
      }
    }
  }
  return best;
}

/** Where a portal sends a player (see Puddles in types.ts), as a cell index; null when nowhere. */
function portalLanding(state: GameState): number | null {
  const { cols, rows } = state;
  const threats = threatenedCells(state, ENEMY.alien.dodgeLeadTicks, true);
  const warning = state.collapse.warningRing;
  const mines = state.bombs.filter(isWaitingMine);
  const free: number[] = [];
  for (let cy = 1; cy < rows - 1; cy++) {
    for (let cx = 1; cx < cols - 1; cx++) {
      const cell = cy * cols + cx;
      if (threats.has(cell) || !clearFloor(state, cx, cy)) continue;
      if (warning >= 0 && ringOf(cols, rows, cx, cy) === warning) continue;
      if (mines.some((m) => inMineCircle(m, cx, cy))) continue;
      // Neither on an enemy nor right next to one.
      if (state.enemies.some((e) => Math.abs(Math.round(e.x) - cx) + Math.abs(Math.round(e.y) - cy) <= 1)) continue;
      free.push(cell);
    }
  }
  return free.length > 0 ? free[randomInt(state, free.length)]! : null;
}

/**
 * What an enemy leaves where it dies: a zombie acid, a ghost its soul, a slime goo,
 * a snowman ice, a mole a hole, a mummy spikes, an alien a portal, a robot a mine, Pulcinella a firecracker
 * (neither of the last two when its cell already holds a charge), a vampire nothing.
 */
function spillPuddle(state: GameState, e: EnemyState, cx: number, cy: number): Leftover | null {
  const { kind } = e;
  if (kind === 'vampire') return null;
  if (kind === 'ghost') {
    state.souls.push({ id: e.id, cx, cy, fades: e.fades });
    return 'soul';
  }
  if (kind === 'pulcinella') {
    if (bombAtCell(state, cx, cy)) return null;
    const firecracker: BombState = {
      id: state.nextId++,
      owner: NO_OWNER,
      x: cx,
      y: cy,
      slideDir: null,
      timer: SIM.bombFuseTicks,
      fuseTicks: SIM.bombFuseTicks,
      placedTick: state.tick,
      range: ENEMY.pulcinella.firecrackerRange,
      pierce: false,
      passThrough: [],
      mine: false,
      firecracker: true,
    };
    // Whoever stands on it may walk off it, as from a charge just laid.
    for (const p of state.players) {
      if (p.alive && overlapsCell(p.x, p.y, cx, cy)) firecracker.passThrough.push(p.index);
    }
    state.bombs.push(firecracker);
    return 'firecracker';
  }
  if (kind === 'robot') {
    if (bombAtCell(state, cx, cy)) return null;
    const mine: BombState = {
      id: state.nextId++,
      owner: NO_OWNER,
      x: cx,
      y: cy,
      slideDir: null,
      timer: SIM.bombFuseTicks,
      fuseTicks: SIM.bombFuseTicks,
      placedTick: state.tick,
      range: ENEMY.robot.mineRange,
      pierce: false,
      passThrough: [],
      mine: true,
      firecracker: false,
    };
    // Whoever is in its circle already does not set it off until it has stepped out.
    for (const p of state.players) {
      if (p.alive && inMineCircle(mine, p.x, p.y)) mine.passThrough.push(p.index);
    }
    state.bombs.push(mine);
    return 'mine';
  }
  if (kind === 'slime') {
    // A newer slime puddle on the same cell starts the wait for its slime over.
    const goo = gooAtCell(state, cx, cy);
    if (goo) goo.timer = ENEMY.gooRiseTicks;
    else state.goo.push({ cx, cy, timer: ENEMY.gooRiseTicks });
    return 'goo';
  }
  if (kind === 'snowman') {
    if (!iceAtCell(state, cx, cy)) state.ice.push({ cx, cy });
    return 'ice';
  }
  if (kind === 'mole') {
    // A newer hole on the same cell starts its time over.
    const hole = holeAtCell(state, cx, cy);
    if (hole) hole.timer = ENEMY.holeTicks;
    else state.holes.push({ cx, cy, timer: ENEMY.holeTicks });
    return 'hole';
  }
  if (kind === 'mummy') {
    if (!spikesAtCell(state, cx, cy)) state.spikes.push({ cx, cy });
    return 'spikes';
  }
  if (kind === 'alien') {
    if (!portalAtCell(state, cx, cy)) state.portals.push({ cx, cy });
    return 'portal';
  }
  // A newer acid puddle on the same cell starts its countdown to the spread over.
  const existing = acidAtCell(state, cx, cy);
  if (existing) existing.timer = ENEMY.acidSpreadTicks;
  else state.acid.push({ cx, cy, timer: ENEMY.acidSpreadTicks });
  return 'acid';
}

/**
 * Step 5 for the acid (see Puddles in types.ts): every puddle still counting down
 * gets one tick closer to its spread; at 0 it spreads onto the floor cells around
 * it that hold no acid yet, in the order of ALL_DIRS, and the new puddles never spread.
 */
function spreadAcid(state: GameState, events: GameEvent[]): void {
  const count = state.acid.length;
  for (let i = 0; i < count; i++) {
    const a = state.acid[i]!;
    if (a.timer === 0) continue;
    a.timer -= 1;
    if (a.timer > 0) continue;
    const cells: CellPos[] = [];
    for (const dir of ALL_DIRS) {
      const cx = a.cx + DIR_DX[dir]!;
      const cy = a.cy + DIR_DY[dir]!;
      if (getCell(state, cx, cy) !== CELL.Empty || acidAtCell(state, cx, cy)) continue;
      state.acid.push({ cx, cy, timer: 0 });
      cells.push({ cx, cy });
    }
    if (cells.length > 0) events.push({ type: 'acidSpread', cx: a.cx, cy: a.cy, cells });
  }
}

/**
 * Step 5 for the goo (see Puddles in types.ts): every puddle still counting down
 * gets one tick closer to its slime; at 0 a whole slime rises out of it, and the
 * puddle is gone, as soon as its cell is free and the map has room for the slime.
 */
function raiseSlimes(state: GameState, events: GameEvent[]): void {
  const room = enemyRoom(state);
  let load = -1;
  let kept = 0;
  const goo = state.goo;
  for (let i = 0; i < goo.length; i++) {
    const g = goo[i]!;
    if (g.timer > 0) g.timer -= 1;
    if (g.timer === 0) {
      if (load < 0) load = enemyLoad(state);
      if (load + 2 <= room && spawnCellFree(state, g.cx, g.cy)) {
        const slime = newEnemy(state.nextId++, 'slime', g.cx, g.cy, DIR.Down);
        state.enemies.push(slime);
        load += 2;
        events.push({ type: 'slimeRisen', enemyId: slime.id, cx: g.cx, cy: g.cy });
        continue;
      }
    }
    goo[kept++] = g;
  }
  goo.length = kept;
}

/** Step 5 for the holes of the moles: they close up when their time is up. */
function closeHoles(state: GameState, events: GameEvent[]): void {
  state.holes = state.holes.filter((h) => {
    h.timer -= 1;
    if (h.timer > 0) return true;
    events.push({ type: 'holeClosed', cx: h.cx, cy: h.cy });
    return false;
  });
}

/** A zombie player is itself again; `guard` ticks of invulnerability come with it (see ZOMBIE PLAYERS). */
function curePlayer(p: PlayerState, guard: number, events: GameEvent[]): void {
  p.zombieTicks = 0;
  if (guard > p.invulnTicks) p.invulnTicks = guard;
  events.push({ type: 'playerCured', player: p.index });
}

/** Are a player and something at (x, y) touching, closer than ENEMY.reach along both axes? */
function touching(p: PlayerState, x: number, y: number): boolean {
  return Math.abs(p.x - x) < ENEMY.reach && Math.abs(p.y - y) < ENEMY.reach;
}

/**
 * An enemy on a flame (see ENEMIES in types.ts): a whole slime splits in two, a
 * vampire turns into a bat the first time, anything else dies and leaves its puddle.
 */
function hitEnemies(state: GameState, events: GameEvent[]): void {
  const still: EnemyState[] = [];
  const halves: EnemyState[] = [];
  for (const e of state.enemies) {
    const cx = Math.round(e.x);
    const cy = Math.round(e.y);
    const safe = e.guardTicks > 0 || e.sheltered || e.fadeTicks > 0 || e.mistTicks > 0 || e.underTicks > 0;
    const flame = safe ? null : flameAtCell(state, cx, cy);
    if (!flame) {
      still.push(e);
      continue;
    }
    if (e.kind === 'slime' && !e.split) {
      e.split = true;
      e.guardTicks = ENEMY.splitGuardTicks;
      const half: EnemyState = { ...e, id: state.nextId++, dir: oppositeDir(e.dir), moving: false };
      still.push(e);
      halves.push(half);
      events.push({ type: 'enemySplit', enemyId: e.id, newId: half.id, kind: e.kind, x: e.x, y: e.y });
      continue;
    }
    const by = flame.owner === NO_OWNER ? null : flame.owner;
    if (e.bats > 0) {
      e.bats -= 1;
      e.bat = true;
      e.chasing = false;
      e.guardTicks = ENEMY.splitGuardTicks;
      still.push(e);
      events.push({ type: 'batRisen', enemyId: e.id, by, x: e.x, y: e.y });
      continue;
    }
    const puddle = spillPuddle(state, e, cx, cy);
    events.push({
      type: 'enemyDied',
      enemyId: e.id,
      kind: e.kind,
      cause: 'blast',
      killedBy: by,
      x: e.x,
      y: e.y,
      puddle,
    });
  }
  state.enemies = halves.length > 0 ? still.concat(halves) : still;
}

// ───────────────────────────── explosions & damage ─────────────────────────────

function removePickupAt(state: GameState, cx: number, cy: number, events: GameEvent[]): void {
  for (let i = state.pickups.length - 1; i >= 0; i--) {
    const pk = state.pickups[i]!;
    if (pk.cx === cx && pk.cy === cy) {
      state.pickups.splice(i, 1);
      events.push({ type: 'pickupDestroyed', pickupId: pk.id, kind: pk.kind, cx, cy });
    }
  }
}

/** Is a living player, other than the ones already there when it was left, in the circle of this mine? */
function mineTripped(state: GameState, mine: BombState): boolean {
  for (const p of state.players) {
    if (p.alive && !mine.passThrough.includes(p.index) && inMineCircle(mine, p.x, p.y)) return true;
  }
  return false;
}

function explode(state: GameState, bomb: BombState, events: GameEvent[]): void {
  const at = state.bombs.indexOf(bomb);
  if (at < 0) return;
  state.bombs.splice(at, 1);
  const owner = state.players[bomb.owner];
  if (owner && owner.activeBombs > 0) owner.activeBombs -= 1;
  blastAt(state, bomb.id, bomb.owner, Math.round(bomb.x), Math.round(bomb.y), bomb.range, bomb.pierce, events);
}

/** An explosion on (cx, cy): a charge's, or a robot's missile's (`id` is the one that went off). */
function blastAt(
  state: GameState,
  id: number,
  owner: number,
  cx: number,
  cy: number,
  range: number,
  pierce: boolean,
  events: GameEvent[],
): void {
  const blast = computeBlast(state, cx, cy, range, pierce, id);

  events.push({
    type: 'explosion',
    bombId: id,
    owner,
    cx,
    cy,
    range,
    pierce,
    reach: blast.reach,
    cells: blast.cells,
  });

  for (const c of blast.crates) {
    state.burning.push({ cx: c.cx, cy: c.cy, timer: SIM.flameTicks });
    events.push({ type: 'crateIgnited', cx: c.cx, cy: c.cy });
  }
  if (blast.generator) hitGenerator(state, owner, events);
  for (const c of blast.cells) {
    const existing = flameAtCell(state, c.cx, c.cy);
    if (existing) {
      existing.timer = SIM.flameTicks;
      existing.owner = owner;
    } else {
      state.flames.push({ cx: c.cx, cy: c.cy, timer: SIM.flameTicks, owner });
    }
    removePickupAt(state, c.cx, c.cy, events);
    clearPuddlesAt(state, c.cx, c.cy, events);
  }
}

/** A blast reached the enemy generator: one hit point less; at 0 it falls and its cell is floor again. */
function hitGenerator(state: GameState, by: number, events: GameEvent[]): void {
  const generator = state.adventure?.generator;
  if (!generator || generator.hp <= 0) return;
  const { cx, cy } = generator;
  generator.hp -= 1;
  events.push({ type: 'generatorHit', by, hp: generator.hp, cx, cy });
  if (generator.hp > 0) return;
  generator.cooldown = 0;
  state.grid[cy * state.cols + cx] = CELL.Empty;
  events.push({ type: 'generatorDestroyed', by, cx, cy });
}

/**
 * May a new enemy appear on (cx, cy), from the generator or out of a slime
 * puddle? Floor with no charge, flame or enemy on it, and no living player overlapping it.
 */
function spawnCellFree(state: GameState, cx: number, cy: number): boolean {
  if (getCell(state, cx, cy) !== CELL.Empty) return false;
  if (bombAtCell(state, cx, cy) || flameAtCell(state, cx, cy)) return false;
  if (state.enemies.some((e) => e.underTicks === 0 && overlapsCell(e.x, e.y, cx, cy))) return false;
  return !state.players.some((p) => p.alive && overlapsCell(p.x, p.y, cx, cy));
}

/** The generator sends out an enemy when it is time, the map has room and a cell next to it is free. */
function runGenerator(state: GameState, adventure: AdventureState, events: GameEvent[]): void {
  const generator = adventure.generator;
  if (generator.hp <= 0) return;
  if (generator.cooldown > 0) generator.cooldown -= 1;
  if (generator.cooldown > 0 || enemyLoad(state) >= ADVENTURE.maxEnemies) return;
  for (let k = 0; k < 4; k++) {
    const dir = ((generator.spawned + k) % 4) as Dir;
    const cx = generator.cx + DIR_DX[dir]!;
    const cy = generator.cy + DIR_DY[dir]!;
    if (!spawnCellFree(state, cx, cy)) continue;
    const enemy = newEnemy(state.nextId++, generator.kind, cx, cy, dir);
    state.enemies.push(enemy);
    generator.spawned += 1;
    generator.cooldown = ADVENTURE.spawnTicks;
    events.push({
      type: 'enemySpawned',
      enemyId: enemy.id,
      kind: enemy.kind,
      x: cx,
      y: cy,
      fromX: generator.cx,
      fromY: generator.cy,
    });
    return;
  }
}

/** The cells a trap strikes now: its own cell, or a line from its wall up to the first wall or crate. */
function trapCells(state: GameState, trap: TrapState): CellPos[] {
  if (!LINE_TRAPS.includes(trap.kind)) return [{ cx: trap.cx, cy: trap.cy }];
  const cells: CellPos[] = [];
  for (let i = 1; i <= ADVENTURE.lineLength; i++) {
    const cx = trap.cx + DIR_DX[trap.dir]! * i;
    const cy = trap.cy + DIR_DY[trap.dir]! * i;
    const cell = getCell(state, cx, cy);
    if (cell === CELL.Wall || cell === CELL.Crate) break;
    cells.push({ cx, cy });
  }
  return cells;
}

/** The traps move on through their cycle; the active ones hurt the players on their cells. */
function runTraps(state: GameState, adventure: AdventureState, events: GameEvent[]): void {
  adventure.traps.forEach((trap, index) => {
    trap.timer -= 1;
    if (trap.timer > 0) return;
    const timing = TRAP[trap.kind];
    if (trap.stage === 'idle') {
      trap.stage = 'warning';
      trap.timer = timing.warn;
      trap.cells = trapCells(state, trap);
      events.push({ type: 'trapWarning', trap: index, kind: trap.kind, cells: trap.cells.slice() });
    } else if (trap.stage === 'warning') {
      trap.stage = 'active';
      trap.timer = timing.active;
      events.push({ type: 'trapStruck', trap: index, kind: trap.kind, cells: trap.cells.slice() });
    } else {
      trap.stage = 'idle';
      trap.timer = timing.idle;
      trap.cells = [];
    }
  });
  for (const trap of adventure.traps) {
    if (trap.stage !== 'active') continue;
    for (const p of state.players) {
      if (!p.alive || p.invulnTicks > 0) continue;
      const cx = Math.round(p.x);
      const cy = Math.round(p.y);
      if (trap.cells.some((c) => c.cx === cx && c.cy === cy)) hurtPlayer(state, p, 'trap', null, events);
    }
  }
}

/** An explosion wipes the acid, the goo, the spikes, the portal, the ice, the hole and the souls on a cell it reaches. */
function clearPuddlesAt(state: GameState, cx: number, cy: number, events: GameEvent[]): void {
  if (state.acid.length > 0) {
    const acid = acidAtCell(state, cx, cy);
    if (acid) {
      state.acid.splice(state.acid.indexOf(acid), 1);
      events.push({ type: 'puddleCleared', kind: 'acid', cx, cy });
    }
  }
  if (state.goo.length > 0) {
    const goo = gooAtCell(state, cx, cy);
    if (goo) {
      state.goo.splice(state.goo.indexOf(goo), 1);
      events.push({ type: 'puddleCleared', kind: 'goo', cx, cy });
    }
  }
  if (state.spikes.length > 0) {
    const spikes = spikesAtCell(state, cx, cy);
    if (spikes) {
      state.spikes.splice(state.spikes.indexOf(spikes), 1);
      events.push({ type: 'puddleCleared', kind: 'spikes', cx, cy });
    }
  }
  if (state.portals.length > 0) {
    const portal = portalAtCell(state, cx, cy);
    if (portal) {
      state.portals.splice(state.portals.indexOf(portal), 1);
      events.push({ type: 'puddleCleared', kind: 'portal', cx, cy });
    }
  }
  if (state.ice.length > 0) {
    const ice = iceAtCell(state, cx, cy);
    if (ice) {
      state.ice.splice(state.ice.indexOf(ice), 1);
      events.push({ type: 'puddleCleared', kind: 'ice', cx, cy });
    }
  }
  if (state.holes.length > 0) {
    const hole = holeAtCell(state, cx, cy);
    if (hole) {
      state.holes.splice(state.holes.indexOf(hole), 1);
      events.push({ type: 'puddleCleared', kind: 'hole', cx, cy });
    }
  }
  if (state.souls.length > 0) {
    state.souls = state.souls.filter((s) => {
      if (s.cx !== cx || s.cy !== cy) return true;
      events.push({ type: 'puddleCleared', kind: 'soul', cx, cy });
      return false;
    });
  }
}

function killPlayer(
  state: GameState,
  p: PlayerState,
  cause: DeathCause,
  killedBy: number | null,
  events: GameEvent[],
): void {
  p.alive = false;
  p.moving = false;
  p.zombieTicks = 0;
  p.frozenTicks = 0;
  p.warmTicks = 0;
  p.slideDir = null;
  p.deathTick = state.tick;
  p.deathCause = cause;
  p.killedBy = killedBy;
  if (killedBy !== null && killedBy !== p.index) {
    const killer = state.players[killedBy];
    if (killer) killer.kills += 1;
  }
  events.push({ type: 'playerDied', player: p.index, cause, killedBy, x: p.x, y: p.y });
}

/** Something lethal reached a player who is not invulnerable: the shield takes it, or the player dies. */
function hurtPlayer(
  state: GameState,
  p: PlayerState,
  cause: DeathCause,
  killedBy: number | null,
  events: GameEvent[],
): void {
  if (p.shield) {
    p.shield = false;
    p.invulnTicks = SIM.shieldInvulnTicks;
    events.push({ type: 'shieldBroken', player: p.index });
  } else {
    killPlayer(state, p, cause, killedBy, events);
  }
}

/**
 * Where the key of a dead player lands (see KEYS in types.ts), as a cell index: where it
 * died, or the first free cell on a walk from there over floor and crates; null when nowhere.
 */
function keyLanding(state: GameState, adventure: AdventureState, p: PlayerState): number | null {
  const { cols } = state;
  // Any charge with its fuse burning would destroy it.
  const unsafe = threatenedCells(state, SIM.bombFuseTicks, true);
  for (const trap of adventure.traps) {
    for (const c of trapCells(state, trap)) unsafe.add(c.cy * cols + c.cx);
  }
  const mines = state.bombs.filter(isWaitingMine);
  const smashers = state.enemies.filter((e) => e.kind === 'pulcinella');
  const isFree = (cell: number, cx: number, cy: number): boolean =>
    !unsafe.has(cell) &&
    clearFloor(state, cx, cy) &&
    !mines.some((m) => inMineCircle(m, cx, cy)) &&
    !smashers.some((e) => overlapsCell(e.x, e.y, cx, cy));
  const start = Math.round(p.y) * cols + Math.round(p.x);
  const seen = new Set<number>([start]);
  const queue = [start];
  for (const cell of queue) {
    const cx = cell % cols;
    const cy = (cell - cx) / cols;
    if (isFree(cell, cx, cy)) return cell;
    for (const d of ALL_DIRS) {
      const nx = cx + DIR_DX[d]!;
      const ny = cy + DIR_DY[d]!;
      const next = ny * cols + nx;
      const value = getCell(state, nx, ny);
      if (seen.has(next) || (value !== CELL.Empty && value !== CELL.Crate)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return null;
}

/** The players dead for long enough leave their key, once per map (see KEYS in types.ts). */
function dropKeys(state: GameState, adventure: AdventureState, events: GameEvent[]): void {
  for (const p of state.players) {
    if (p.alive || !p.canRevive || state.tick - p.deathTick < ADVENTURE.reviveDropTicks) continue;
    const cell = keyLanding(state, adventure, p);
    if (cell === null) continue;
    p.canRevive = false;
    const cx = cell % state.cols;
    const cy = (cell - cx) / state.cols;
    const key: KeyState = { id: state.nextId++, kind: 'revive', player: p.index, cx, cy, spawnTick: state.tick };
    state.pickups.push(key);
    events.push({ type: 'pickupSpawned', pickupId: key.id, kind: key.kind, cx, cy });
  }
}

/** The player `by` collected this key: its player is alive again on the key's cell (see KEYS in types.ts). */
function revivePlayer(state: GameState, key: KeyState, by: number, events: GameEvent[]): void {
  const p = state.players[key.player];
  if (!p || p.alive) return;
  p.alive = true;
  p.x = key.cx;
  p.y = key.cy;
  p.facing = DIR.Down;
  p.invulnTicks = ADVENTURE.reviveInvulnTicks;
  p.deathTick = -1;
  p.deathCause = null;
  p.killedBy = null;
  // Whoever collected the key may have laid a charge there on this very tick, or stand in the circle of a mine.
  for (const b of state.bombs) {
    if (inPassZone(b, p)) b.passThrough.push(p.index);
  }
  events.push({ type: 'playerRevived', player: p.index, by, cx: key.cx, cy: key.cy });
}

function applyPickup(p: PlayerState, kind: PickupKind): void {
  switch (kind) {
    case 'bomb':
      p.maxBombs = Math.min(SIM.maxBombs, p.maxBombs + 1);
      break;
    case 'range':
      p.range = Math.min(SIM.maxRange, p.range + 1);
      break;
    case 'speed':
      p.speedLevel = Math.min(SIM.maxSpeedLevel, p.speedLevel + 1);
      break;
    case 'kick':
      p.kick = true;
      break;
    case 'pierce':
      p.pierce = true;
      break;
    case 'shield':
      p.shield = true;
      break;
  }
}

function collapseRing(state: GameState, ring: number, events: GameEvent[]): void {
  const { cols, rows } = state;
  const cells = ringCells(cols, rows, ring);
  const inRing = (cx: number, cy: number): boolean => ringOf(cols, rows, cx, cy) === ring;
  for (const c of cells) {
    const i = c.cy * cols + c.cx;
    state.grid[i] = CELL.Pit;
    state.loot[i] = null;
  }
  state.burning = state.burning.filter((b) => !inRing(b.cx, b.cy));
  state.flames = state.flames.filter((f) => !inRing(f.cx, f.cy));
  state.pickups = state.pickups.filter((pk) => !inRing(pk.cx, pk.cy));
  state.acid = state.acid.filter((a) => !inRing(a.cx, a.cy));
  state.goo = state.goo.filter((g) => !inRing(g.cx, g.cy));
  state.spikes = state.spikes.filter((s) => !inRing(s.cx, s.cy));
  state.portals = state.portals.filter((p) => !inRing(p.cx, p.cy));
  state.souls = state.souls.filter((s) => !inRing(s.cx, s.cy));
  state.ice = state.ice.filter((i) => !inRing(i.cx, i.cy));
  state.holes = state.holes.filter((h) => !inRing(h.cx, h.cy));
  state.bombs = state.bombs.filter((b) => {
    if (!inRing(Math.round(b.x), Math.round(b.y))) return true;
    const owner = state.players[b.owner];
    if (owner && owner.activeBombs > 0) owner.activeBombs -= 1;
    return false;
  });
  events.push({ type: 'ringCollapsed', ring, cells });
  for (const p of state.players) {
    if (p.alive && inRing(Math.round(p.x), Math.round(p.y))) killPlayer(state, p, 'fall', null, events);
  }
  state.enemies = state.enemies.filter((e) => {
    if (!inRing(Math.round(e.x), Math.round(e.y))) return true;
    events.push({
      type: 'enemyDied',
      enemyId: e.id,
      kind: e.kind,
      cause: 'fall',
      killedBy: null,
      x: e.x,
      y: e.y,
      puddle: null,
    });
    return false;
  });
}

// ───────────────────────────── step ─────────────────────────────

/** A direction from an input field; anything that is not exactly 0, 1, 2 or 3 counts as none. */
function asDir(value: unknown): Dir | null {
  return value === 0 || value === 1 || value === 2 || value === 3 ? value : null;
}

/**
 * Advances the round by one tick. `inputs[i]` belongs to `state.players[i]`;
 * a missing entry means "no input". Returns the events of this tick (also kept
 * in `state.events`).
 */
export function stepGame(state: GameState, inputs: readonly (PlayerInput | null | undefined)[]): GameEvent[] {
  const events: GameEvent[] = [];
  state.events = events;
  if (state.phase === 'over') return events;

  // 1. clock and timers
  state.tick += 1;
  for (const p of state.players) {
    if (p.invulnTicks > 0) p.invulnTicks -= 1;
    if (p.zombieTicks > 0 && p.alive) {
      p.zombieTicks -= 1;
      // Its time as a zombie is up and nothing brought it back: the acid finishes it off.
      if (p.zombieTicks === 0) killPlayer(state, p, 'acid', null, events);
    }
    if (p.warmTicks > 0) p.warmTicks -= 1;
    if (p.frozenTicks > 0) {
      p.frozenTicks -= 1;
      if (p.frozenTicks === 0) {
        p.warmTicks = ENEMY.snowman.warmTicks;
        events.push({ type: 'playerThawed', player: p.index, x: p.x, y: p.y });
      }
    }
  }

  // 2. players: movement (or the slide on ice), then charge placement
  for (const p of state.players) {
    p.moving = false;
    if (!p.alive || p.frozenTicks > 0) continue;
    const input = inputs[p.index] ?? NO_INPUT;
    const move = asDir(input.move);
    const fromX = Math.round(p.x);
    const fromY = Math.round(p.y);
    if (p.slideDir !== null && slidePlayer(state, p, p.slideDir, events)) {
      // It goes wherever the ice sent it, whatever it presses.
    } else if (move !== null) {
      p.facing = move;
      let result = movePlayer(state, p, move, events);
      const alt = asDir(input.alt);
      if (result === BLOCKED && alt !== null && alt !== move) {
        result = movePlayer(state, p, alt, events);
        if (result === MOVED) p.facing = alt;
      }
      p.moving = result === MOVED;
      if (p.moving && state.ice.length > 0) slipOnIce(state, p, fromX, fromY, events);
    }
    if (input.bomb && p.zombieTicks === 0) tryPlaceBomb(state, p, events);
  }

  // 3. sliding charges
  for (const b of state.bombs) {
    if (b.slideDir !== null) slideBomb(state, b, events);
  }

  // 3b. enemies: steering and moving, then bites
  if (state.enemies.length > 0) {
    shelterMummies(state, events);
    const jumped = teleportAliens(state, events);
    const guarded = guardPulcinellas(state, events);
    mistVampires(state, events);
    for (const e of state.enemies) {
      // An alien that has just landed, or a Pulcinella that has just raised a crate, stays put until the next tick.
      if (e.sheltered || jumped?.includes(e) || guarded?.includes(e)) continue;
      if (e.moundTicks > 0) {
        tickMound(state, e, events);
        continue;
      }
      if (e.aimTicks > 0) {
        e.moving = false;
        e.aimTicks -= 1;
        if (e.aimTicks === 0) {
          if (e.kind === 'snowman') throwSnowball(state, e, events);
          else if (e.kind === 'mole') {
            e.underTicks = ENEMY.mole.underTicks;
            events.push({ type: 'moleDived', enemyId: e.id, cx: e.x, cy: e.y });
          } else fireLaser(state, e, events);
        }
        continue;
      }
      moveEnemy(state, e, events);
      // Pulcinella smashes the pickups it walks over.
      if (e.kind === 'pulcinella' && state.pickups.length > 0) {
        removePickupAt(state, Math.round(e.x), Math.round(e.y), events);
      }
    }
    for (const e of state.enemies) {
      if (e.sheltered || e.underTicks > 0) continue;
      for (const p of state.players) {
        if (!p.alive || p.invulnTicks > 0 || !touching(p, e.x, e.y)) continue;
        // A zombie does not bite a zombie player: its touch makes it itself again.
        if (p.zombieTicks > 0 && e.kind === 'zombie') curePlayer(p, ENEMY.cureInvulnTicks, events);
        else if (e.bat) {
          // One player is enough for a bat: it is a vampire again, and bites from the next tick on.
          drainPlayer(p, e, events);
          break;
        } else hurtPlayer(state, p, 'enemy', null, events);
      }
    }
    if (state.souls.length > 0) reviveGhosts(state, events);
  }

  // 3c. the enemy generator
  const adventure = state.adventure;
  if (adventure !== null) runGenerator(state, adventure, events);

  // 4. pass-through bookkeeping (a mine keeps whoever is still in its circle)
  for (const b of state.bombs) {
    if (b.passThrough.length === 0) continue;
    b.passThrough = b.passThrough.filter((i) => {
      const p = state.players[i];
      return p !== undefined && p.alive && inPassZone(b, p);
    });
  }

  // 5. flames and burning crates
  if (state.flames.length > 0) {
    for (const f of state.flames) f.timer -= 1;
    state.flames = state.flames.filter((f) => f.timer > 0);
  }
  if (state.acid.length > 0) spreadAcid(state, events);
  if (state.goo.length > 0) raiseSlimes(state, events);
  if (state.holes.length > 0) closeHoles(state, events);
  for (const e of state.enemies) {
    if (e.guardTicks > 0) e.guardTicks -= 1;
    if (e.powerTicks > 0) e.powerTicks -= 1;
    if (e.reloadTicks > 0) e.reloadTicks -= 1;
    if (e.fadeTicks > 0) tickFade(state, e, events);
    // Under the ground its time runs while it looks for a place, not under its mound.
    if (e.underTicks > 1 && e.moundTicks === 0) e.underTicks -= 1;
    if (e.mistTicks > 0) {
      e.mistTicks -= 1;
      if (e.mistTicks === 0) events.push({ type: 'vampireReformed', enemyId: e.id, x: e.x, y: e.y });
    }
  }
  if (state.burning.length > 0) {
    const still: typeof state.burning = [];
    for (const b of state.burning) {
      b.timer -= 1;
      if (b.timer > 0) {
        still.push(b);
        continue;
      }
      const i = b.cy * state.cols + b.cx;
      state.grid[i] = CELL.Empty;
      events.push({ type: 'crateDestroyed', cx: b.cx, cy: b.cy });
      const kind = state.loot[i];
      if (kind) {
        state.loot[i] = null;
        const pickup: PickupState = { id: state.nextId++, kind, cx: b.cx, cy: b.cy, spawnTick: state.tick };
        state.pickups.push(pickup);
        events.push({ type: 'pickupSpawned', pickupId: pickup.id, kind, cx: b.cx, cy: b.cy });
      }
    }
    state.burning = still;
  }

  // 6. charges: chain reactions, fuses, explosions
  if (state.bombs.length > 0) {
    const exploding: BombState[] = [];
    for (const b of state.bombs) {
      if (b.timer > SIM.chainTicks) {
        const flame = flameAtCell(state, Math.round(b.x), Math.round(b.y));
        if (flame && flameSetsOff(state, b, flame)) b.timer = SIM.chainTicks;
      }
      if (isWaitingMine(b)) {
        // No fuse: it goes off as soon as an automaton comes into its circle.
        if (mineTripped(state, b)) exploding.push(b);
        continue;
      }
      if (b.placedTick !== state.tick) b.timer -= 1;
      if (b.timer <= 0) exploding.push(b);
    }
    for (const b of exploding) explode(state, b, events);
  }
  // 6b. missiles
  if (state.missiles.length > 0) {
    const flying = state.missiles;
    state.missiles = [];
    for (const m of flying) {
      if (!flyMissile(state, m, events)) state.missiles.push(m);
    }
  }
  // 6c. snowballs
  if (state.snowballs.length > 0) {
    state.snowballs = state.snowballs.filter((s) => !flySnowball(state, s, events));
  }

  // 7. blast damage, then acid, then zombie players touching, then spikes, then holes, then portals, then goo
  if (state.flames.length > 0) {
    for (const p of state.players) {
      if (!p.alive || p.invulnTicks > 0) continue;
      const flame = flameAtCell(state, Math.round(p.x), Math.round(p.y));
      if (flame) hurtPlayer(state, p, 'blast', flame.owner === NO_OWNER ? null : flame.owner, events);
    }
    if (state.enemies.length > 0) hitEnemies(state, events);
  }
  if (state.acid.length > 0) {
    for (const p of state.players) {
      if (!p.alive || p.invulnTicks > 0) continue;
      if (p.zombieTicks > 0) continue;
      const cx = Math.round(p.x);
      const cy = Math.round(p.y);
      if (!acidAtCell(state, cx, cy)) continue;
      if (p.shield) {
        hurtPlayer(state, p, 'enemy', null, events);
        continue;
      }
      p.zombieTicks = ENEMY.zombifyTicks;
      events.push({ type: 'playerZombified', player: p.index, cx, cy });
    }
  }
  // Two zombie players that touch are both themselves again; then the zombie players bite (never in the adventure).
  const zombies = state.players.filter((z) => z.alive && z.zombieTicks > 0);
  if (zombies.length > 1) {
    const cured = zombies.filter((z) => zombies.some((o) => o !== z && touching(z, o.x, o.y)));
    for (const z of cured) curePlayer(z, ENEMY.cureInvulnTicks, events);
  }
  if (adventure === null) {
    for (const z of zombies) {
      if (!z.alive || z.zombieTicks === 0) continue;
      for (const p of state.players) {
        if (!p.alive || p.zombieTicks > 0 || p.invulnTicks > 0) continue;
        if (touching(p, z.x, z.y)) hurtPlayer(state, p, 'enemy', z.index, events);
      }
    }
  }
  if (state.spikes.length > 0) {
    for (const p of state.players) {
      if (!p.alive || p.invulnTicks > 0) continue;
      if (spikesAtCell(state, Math.round(p.x), Math.round(p.y))) hurtPlayer(state, p, 'spikes', null, events);
    }
  }
  if (state.holes.length > 0) {
    for (const p of state.players) {
      if (!p.alive || p.invulnTicks > 0) continue;
      if (holeAtCell(state, Math.round(p.x), Math.round(p.y))) hurtPlayer(state, p, 'hole', null, events);
    }
  }
  if (state.portals.length > 0) {
    for (const p of state.players) {
      if (!p.alive || !portalAtCell(state, Math.round(p.x), Math.round(p.y))) continue;
      const landing = portalLanding(state);
      if (landing === null) continue;
      const fromX = p.x;
      const fromY = p.y;
      p.x = landing % state.cols;
      p.y = (landing - p.x) / state.cols;
      p.slideDir = null;
      events.push({ type: 'playerTeleported', player: p.index, fromX, fromY, cx: p.x, cy: p.y });
    }
  }
  if (adventure !== null && adventure.traps.length > 0) runTraps(state, adventure, events);
  for (const p of state.players) {
    const cx = Math.round(p.x);
    const cy = Math.round(p.y);
    const slowed = p.alive && state.goo.length > 0 && gooAtCell(state, cx, cy) !== null;
    if (slowed && !p.slowed) events.push({ type: 'playerSlowed', player: p.index, cx, cy });
    p.slowed = slowed;
  }

  // 8. the keys of the dead players, then the pickups collected
  if (adventure !== null && state.phase === 'playing') dropKeys(state, adventure, events);
  if (state.pickups.length > 0) {
    const n = state.players.length;
    const first = state.tick % n;
    for (let k = 0; k < n; k++) {
      const p = state.players[(first + k) % n]!;
      if (!p.alive) continue;
      const cx = Math.round(p.x);
      const cy = Math.round(p.y);
      const at = state.pickups.findIndex((pk) => pk.cx === cx && pk.cy === cy);
      if (at < 0) continue;
      const pk = state.pickups[at]!;
      state.pickups.splice(at, 1);
      if (pk.kind !== 'revive') applyPickup(p, pk.kind);
      events.push({ type: 'pickupCollected', pickupId: pk.id, kind: pk.kind, player: p.index, cx, cy });
      if (pk.kind === 'revive') revivePlayer(state, pk, p.index, events);
      // Any pickup makes a zombie player itself again.
      if (p.zombieTicks > 0) curePlayer(p, 0, events);
    }
  }

  // 9. sudden death
  if (state.roundTicks > 0 && state.tick >= state.roundTicks) {
    const since = state.tick - state.roundTicks;
    if (since === 0) events.push({ type: 'suddenDeathStarted' });
    const collapse = state.collapse;
    const ring = Math.floor(since / SIM.ringIntervalTicks);
    const at = since % SIM.ringIntervalTicks;
    if (ring < collapse.totalRings) {
      if (at === 0) {
        collapse.warningRing = ring;
        collapse.warningTicks = SIM.ringWarningTicks;
        events.push({ type: 'ringWarning', ring, cells: ringCells(state.cols, state.rows, ring) });
      } else if (at < SIM.ringWarningTicks) {
        collapse.warningTicks = SIM.ringWarningTicks - at;
      } else if (at === SIM.ringWarningTicks) {
        collapse.warningRing = -1;
        collapse.warningTicks = 0;
        collapse.collapsedRings = ring + 1;
        collapseRing(state, ring, events);
      }
    }
  }

  // 10. round end
  if (state.phase === 'playing' && adventure !== null) {
    // A slime puddle left is a slime to come; a soul is not, with no ghost left to touch it.
    const cleared = adventure.generator.hp <= 0 && state.enemies.length === 0 && state.goo.length === 0;
    if (cleared || !state.players.some((p) => p.alive)) {
      adventure.outcome = cleared ? 'cleared' : 'failed';
      state.phase = 'ending';
      state.endTicks = SIM.roundEndTicks;
      events.push({ type: 'roundEnding' });
    }
  } else if (state.phase === 'playing') {
    let alive = 0;
    for (const p of state.players) if (p.alive) alive += 1;
    if (alive <= Math.min(1, state.players.length - 1)) {
      state.phase = 'ending';
      state.endTicks = SIM.roundEndTicks;
      events.push({ type: 'roundEnding' });
    } else if (
      state.roundTicks > 0 &&
      state.tick >= state.roundTicks + state.collapse.totalRings * SIM.ringIntervalTicks + SIM.standoffTicks
    ) {
      state.phase = 'over';
      state.winner = null;
      events.push({ type: 'roundOver', winner: null });
    }
  } else if (state.phase === 'ending') {
    state.endTicks -= 1;
    if (state.endTicks <= 0) {
      const alive = state.players.filter((p) => p.alive);
      state.phase = 'over';
      state.winner = alive.length === 1 && adventure === null ? alive[0]!.index : null;
      events.push({ type: 'roundOver', winner: state.winner });
    }
  }

  return events;
}
