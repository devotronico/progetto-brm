/**
 * The maps players make in the map editor: their limits, what makes one playable,
 * how one is read back from untrusted data (the storage, the relay), and the spawn
 * points that a map with `spawnMode: 'auto'` picks every round.
 *
 * Plain data and pure functions only: the relay runs this file under Node (it
 * checks the maps of the online rooms through net/protocol.ts), and the spawn
 * points come from the round's seed, so every computer of a room picks the same.
 */
import { ENEMY, ENEMY_KINDS, PICKUP_KINDS, SIM, TICK_RATE } from '../config';
import { parseArena } from './arenas';
import { randomInt, type RngHolder } from './rng';
import {
  CELL,
  THEME_IDS,
  type ArenaDef,
  type CellPos,
  type EnemyKind,
  type LootMode,
  type ParsedArena,
  type PickupKind,
  type PlacedEnemy,
  type PlacedPickup,
  type SpawnMode,
  type ThemeId,
} from './types';

export const MAP_LIMITS = {
  /** Sizes count the border wall, like the catalogue arenas ("15 × 13 caselle"). */
  minCols: 9,
  maxCols: 21,
  minRows: 9,
  maxRows: 17,
  maxPickups: 40,
  maxEnemies: 12,
  maxName: 24,
} as const;

/** Ids of custom maps: this prefix and a few lowercase letters or digits. */
export const CUSTOM_MAP_PREFIX = 'mappa-';
const CUSTOM_ID = /^mappa-[a-z0-9]{1,16}$/;

export const isCustomMapId = (id: string): boolean => CUSTOM_ID.test(id);

/** The characters a custom map's layout may use (see ArenaDef in types.ts). */
const LAYOUT_CHARS = /^[#.\-+1234]+$/;

/**
 * Why a map cannot be played yet:
 *  - spawnMissing: spawn points placed by hand, and one of the four is not on the map;
 *  - spawnTrapped: a spawn point from which a player cannot get away from their own first charge;
 *  - fewSpawnCells: spawn points picked every round, and fewer than four cells to pick from;
 *  - disconnected: the floor is split by walls into pieces that cannot reach each other;
 *  - enemyNearSpawn: an enemy starts fewer than ENEMY.spawnDistance steps from a spawn point.
 */
export type MapProblem = 'spawnMissing' | 'spawnTrapped' | 'fewSpawnCells' | 'disconnected' | 'enemyNearSpawn';

export interface MapIssue {
  readonly problem: MapProblem;
  /** The cells at fault, for the editor to point at (empty when there is nothing to point at). */
  readonly cells: readonly CellPos[];
}

// ───────────────────────────── grid helpers ─────────────────────────────

const STEPS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** Index of the neighbour of cell `i` in direction `d`, or -1 outside the grid. */
function neighbour(parsed: ParsedArena, i: number, d: number): number {
  const cx = (i % parsed.cols) + STEPS[d]![0];
  const cy = Math.floor(i / parsed.cols) + STEPS[d]![1];
  return cx < 0 || cy < 0 || cx >= parsed.cols || cy >= parsed.rows ? -1 : cy * parsed.cols + cx;
}

const isFloor = (parsed: ParsedArena, i: number): boolean => parsed.walls[i] === CELL.Empty;

/** Floor that never receives a crate: '-' and the spawn markers. */
const isAlwaysFree = (parsed: ParsedArena, i: number): boolean =>
  isFloor(parsed, i) && !parsed.crateOptional[i] && !parsed.crateFixed[i];

const toPos = (parsed: ParsedArena, i: number): CellPos => ({ cx: i % parsed.cols, cy: Math.floor(i / parsed.cols) });

/** Breadth-first walk from `start` over the cells `open` accepts, up to `maxSteps` steps; cells with their distance. */
function walk(
  parsed: ParsedArena,
  start: number,
  open: (i: number) => boolean,
  maxSteps = Infinity,
): Map<number, number> {
  const seen = new Map<number, number>([[start, 0]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!;
    const steps = seen.get(i)!;
    if (steps >= maxSteps) continue;
    for (let d = 0; d < 4; d++) {
      const n = neighbour(parsed, i, d);
      if (n < 0 || seen.has(n) || !open(n)) continue;
      seen.set(n, steps + 1);
      queue.push(n);
    }
  }
  return seen;
}

// ───────────────────────────── spawn points ─────────────────────────────

/**
 * How far a player is sure to get before their first charge goes off: the fuse
 * at starting speed, less a margin for turning corners and reacting.
 */
const ESCAPE_STEPS = Math.floor((SIM.bombFuseTicks / TICK_RATE) * SIM.baseSpeed) - 2;

/**
 * Can a player who starts on (cx, cy) place a charge and get out of its blast,
 * whatever crates the round puts down? Only floor that is sure to stay free
 * counts as walkable - '-', the spawn markers, and the start cell with its
 * neighbours, which never receive a crate - while the blast is taken to fly over
 * every cell that is not a wall. Without such a spot the player can only stand
 * still until somebody else frees them.
 */
export function canEscapeFrom(parsed: ParsedArena, cx: number, cy: number): boolean {
  const start = cy * parsed.cols + cx;
  if (!isFloor(parsed, start)) return false;
  const near = new Set<number>([start]);
  for (let d = 0; d < 4; d++) {
    const n = neighbour(parsed, start, d);
    if (n >= 0 && isFloor(parsed, n)) near.add(n);
  }
  const free = (i: number): boolean => near.has(i) || isAlwaysFree(parsed, i);
  for (const charge of walk(parsed, start, free).keys()) {
    const blast = new Set<number>([charge]);
    for (let d = 0; d < 4; d++) {
      for (let i = charge, r = 0; r < SIM.startRange; r++) {
        i = neighbour(parsed, i, d);
        if (i < 0 || !isFloor(parsed, i)) break;
        blast.add(i);
      }
    }
    for (const cell of walk(parsed, charge, free, ESCAPE_STEPS).keys()) {
      if (!blast.has(cell)) return true;
    }
  }
  return false;
}

/**
 * The cells fewer than ENEMY.spawnDistance steps from an enemy, walking over floor
 * (crates included, since they burn away): no player may start there.
 */
export function nearEnemies(parsed: ParsedArena): Set<number> {
  const near = new Set<number>();
  for (const { cx, cy } of parsed.enemies) {
    const reached = walk(parsed, cy * parsed.cols + cx, (i) => isFloor(parsed, i), ENEMY.spawnDistance - 1);
    for (const i of reached.keys()) near.add(i);
  }
  return near;
}

/**
 * Cells a round may start a player on: floor without a placed pickup, not too close
 * to an enemy, from which the player can get away.
 */
export function spawnCandidates(parsed: ParsedArena): number[] {
  const loot = new Set((parsed.pickups ?? []).map((p) => p.cy * parsed.cols + p.cx));
  const enemies = nearEnemies(parsed);
  const cells: number[] = [];
  for (let i = 0; i < parsed.walls.length; i++) {
    if (!isFloor(parsed, i) || loot.has(i) || enemies.has(i)) continue;
    const { cx, cy } = toPos(parsed, i);
    if (canEscapeFrom(parsed, cx, cy)) cells.push(i);
  }
  return cells;
}

/**
 * The four spawn points of a round on a map that picks them (`spawnMode: 'auto'`),
 * from the round's random generator: the two candidates farthest apart - by
 * walking distance, crates counting as floor - take spawns 1 and 2 (a two-player
 * round uses those), then 3 and 4 go each to the candidate farthest from the ones
 * already taken. Ties are broken at random, so the same map plays differently
 * from round to round. Throws when the map has fewer than four candidates
 * (mapIssue reports that as 'fewSpawnCells').
 */
export function chooseSpawns(parsed: ParsedArena, holder: RngHolder): CellPos[] {
  const candidates = spawnCandidates(parsed);
  if (candidates.length < 4) throw new Error(`A map needs at least 4 spawn cells, found ${candidates.length}`);
  const distances = candidates.map((cell) => walk(parsed, cell, (i) => isFloor(parsed, i)));
  const apart = (a: number, b: number): number => distances[a]!.get(candidates[b]!) ?? 0;

  let best = -1;
  let pairs: [number, number][] = [];
  for (let a = 0; a < candidates.length; a++) {
    for (let b = a + 1; b < candidates.length; b++) {
      const d = apart(a, b);
      if (d > best) {
        best = d;
        pairs = [];
      }
      if (d === best) pairs.push([a, b]);
    }
  }
  const [first, second] = pairs[randomInt(holder, pairs.length)]!;
  const chosen = randomInt(holder, 2) === 0 ? [first, second] : [second, first];

  while (chosen.length < 4) {
    let farthest = -1;
    let ties: number[] = [];
    for (let c = 0; c < candidates.length; c++) {
      if (chosen.includes(c)) continue;
      const d = Math.min(...chosen.map((taken) => apart(taken, c)));
      if (d > farthest) {
        farthest = d;
        ties = [];
      }
      if (d === farthest) ties.push(c);
    }
    chosen.push(ties[randomInt(holder, ties.length)]!);
  }
  return chosen.map((c) => toPos(parsed, candidates[c]!));
}

// ───────────────────────────── checks ─────────────────────────────

/** The digits of the layout, by spawn number (index 0 ↔ '1'). */
function spawnMarks(def: ArenaDef): (CellPos | null)[] {
  const marks: (CellPos | null)[] = [null, null, null, null];
  def.layout.forEach((row, cy) => {
    for (let cx = 0; cx < row.length; cx++) {
      const n = '1234'.indexOf(row[cx]!);
      if (n >= 0) marks[n] = { cx, cy };
    }
  });
  return marks;
}

/**
 * Why the map cannot be played yet, or null when it can. The map must already be
 * well formed (readCustomMap): only the things a player can get wrong in the
 * editor are reported, the first one found.
 */
export function mapIssue(def: ArenaDef): MapIssue | null {
  if (def.spawnMode !== 'auto' && spawnMarks(def).includes(null)) return { problem: 'spawnMissing', cells: [] };
  const parsed = parseArena(def);

  // The whole floor must be one piece: crates burn away, walls do not.
  const floor = parsed.walls.flatMap((cell, i) => (cell === CELL.Empty ? [i] : []));
  if (floor.length === 0) return { problem: 'fewSpawnCells', cells: [] };
  const reached = walk(parsed, floor[0]!, (i) => isFloor(parsed, i));
  if (reached.size < floor.length) {
    // Point at the pieces cut off from the largest one.
    const pieces: number[][] = [];
    const seen = new Set<number>();
    for (const i of floor) {
      if (seen.has(i)) continue;
      const piece = [...walk(parsed, i, (n) => isFloor(parsed, n)).keys()];
      for (const n of piece) seen.add(n);
      pieces.push(piece);
    }
    pieces.sort((a, b) => b.length - a.length);
    return {
      problem: 'disconnected',
      cells: pieces
        .slice(1)
        .flat()
        .map((i) => toPos(parsed, i)),
    };
  }

  if (def.spawnMode === 'auto') {
    return spawnCandidates(parsed).length < 4 ? { problem: 'fewSpawnCells', cells: [] } : null;
  }
  const trapped = parsed.spawns.filter((s) => !canEscapeFrom(parsed, s.cx, s.cy));
  if (trapped.length > 0) return { problem: 'spawnTrapped', cells: trapped };
  // Point at the enemies that start too close to a spawn point.
  const close = new Set<number>();
  for (const s of parsed.spawns) {
    for (const i of walk(
      parsed,
      s.cy * parsed.cols + s.cx,
      (n) => isFloor(parsed, n),
      ENEMY.spawnDistance - 1,
    ).keys()) {
      close.add(i);
    }
  }
  const crowding = parsed.enemies.filter((e) => close.has(e.cy * parsed.cols + e.cx)).map(({ cx, cy }) => ({ cx, cy }));
  return crowding.length > 0 ? { problem: 'enemyNearSpawn', cells: crowding } : null;
}

// ───────────────────────────── reading ─────────────────────────────

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isIntIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

/** A list of things placed on cells, each of one of `kinds`; null when anything is off. */
function readPlaced<K extends string>(
  value: unknown,
  kinds: readonly K[],
  max: number,
): { cx: number; cy: number; kind: K }[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max) return null;
  const placed: { cx: number; cy: number; kind: K }[] = [];
  for (const entry of value) {
    if (!isFields(entry) || !isIntIn(entry.cx, 0, 99) || !isIntIn(entry.cy, 0, 99)) return null;
    if (!(kinds as readonly unknown[]).includes(entry.kind)) return null;
    placed.push({ cx: entry.cx, cy: entry.cy, kind: entry.kind as K });
  }
  return placed;
}

/**
 * A custom map out of untrusted data - the storage of this browser, a room of the
 * relay - checked field by field and rebuilt from scratch; null when anything is
 * off. The map may still have a problem the player has to fix (mapIssue).
 * Pickups are kept only when they are used (`lootMode: 'placed'`); enemies only
 * when there are some.
 */
export function readCustomMap(raw: unknown): ArenaDef | null {
  if (!isFields(raw)) return null;
  const { id, name, theme, cols, rows, layout, crateDensity, spawnMode, lootMode } = raw;
  if (typeof id !== 'string' || !isCustomMapId(id)) return null;
  if (typeof name !== 'string' || name.trim() === '' || name.length > MAP_LIMITS.maxName) return null;
  if (!(THEME_IDS as readonly unknown[]).includes(theme)) return null;
  if (!isIntIn(cols, MAP_LIMITS.minCols, MAP_LIMITS.maxCols)) return null;
  if (!isIntIn(rows, MAP_LIMITS.minRows, MAP_LIMITS.maxRows)) return null;
  if (!Array.isArray(layout) || layout.length !== rows) return null;
  if (!layout.every((row) => typeof row === 'string' && row.length === cols && LAYOUT_CHARS.test(row))) return null;
  if (typeof crateDensity !== 'number' || !(crateDensity >= 0 && crateDensity <= 1)) return null;
  if (spawnMode !== 'manual' && spawnMode !== 'auto') return null;
  if (lootMode !== 'random' && lootMode !== 'placed') return null;
  const pickups: PlacedPickup[] | null = readPlaced<PickupKind>(raw.pickups, PICKUP_KINDS, MAP_LIMITS.maxPickups);
  if (pickups === null) return null;
  const enemies: PlacedEnemy[] | null = readPlaced<EnemyKind>(raw.enemies, ENEMY_KINDS, MAP_LIMITS.maxEnemies);
  if (enemies === null) return null;
  const map: ArenaDef = {
    id,
    name: name.trim(),
    blurb: '',
    theme: theme as ThemeId,
    cols,
    rows,
    layout: [...(layout as string[])],
    crateDensity,
    custom: true,
    spawnMode: spawnMode as SpawnMode,
    lootMode: lootMode as LootMode,
    ...(lootMode === 'placed' ? { pickups } : {}),
    ...(enemies.length > 0 ? { enemies } : {}),
  };
  try {
    parseArena(map);
  } catch {
    return null;
  }
  return map;
}

/** A custom map out of untrusted data that can be played right away; null otherwise. */
export function readPlayableMap(raw: unknown): ArenaDef | null {
  const map = readCustomMap(raw);
  return map !== null && mapIssue(map) === null ? map : null;
}
