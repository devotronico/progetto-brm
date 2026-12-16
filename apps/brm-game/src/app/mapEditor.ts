/**
 * The map editor as a reducer, like the lobby: the draft map, the cursor - on a
 * cell of the grid or on a row of the panel - and the tool in hand. The screen
 * (ui/editorScreen.ts) only draws the state and turns input into actions; sounds,
 * saving, playing and leaving come back as effects.
 *
 * The draft is an ArenaDef from the start (customMaps.ts): what the grid shows is
 * what a round will be made of, and mapIssue() says whether it can be played yet.
 */
import { ENEMY_KINDS, PICKUP_KINDS, type EnemyKind, type PickupKind } from '../config';
import type { MenuAction, SoundName } from '../contracts';
import { MAP_LIMITS, mapIssue, type MapProblem } from '../sim/customMaps';
import {
  THEME_IDS,
  type ArenaDef,
  type CellPos,
  type LootMode,
  type PlacedEnemy,
  type PlacedPickup,
  type SpawnMode,
} from '../sim/types';
import { stepFocus } from './focus';
import { stepOption } from './lobby';

// ───────────────────────────── vocabulary ─────────────────────────────

/** Rows of the panel, top to bottom. */
export const EDITOR_ROWS = [
  'name',
  'cols',
  'rows',
  'theme',
  'crates',
  'spawns',
  'loot',
  'mirror',
  'tool',
  'save',
  'play',
  'remove',
] as const;
export type EditorRow = (typeof EDITOR_ROWS)[number];
/** Rows whose value changes with left / right. */
export type EditorValueRow = Extract<
  EditorRow,
  'cols' | 'rows' | 'theme' | 'crates' | 'spawns' | 'loot' | 'mirror' | 'tool'
>;
export type EditorButton = Extract<EditorRow, 'save' | 'play' | 'remove'>;

export type TerrainTool = 'maybe' | 'crate' | 'floor' | 'wall';
export type SpawnTool = 'spawn1' | 'spawn2' | 'spawn3' | 'spawn4';
/** Terrain, a spawn point, a pickup, an enemy, or the eraser (takes pickups, enemies and spawn points off). */
export type EditorTool = TerrainTool | SpawnTool | PickupKind | EnemyKind | 'erase';

export const SPAWN_TOOLS: readonly SpawnTool[] = ['spawn1', 'spawn2', 'spawn3', 'spawn4'];
export const EDITOR_TOOLS: readonly EditorTool[] = [
  'maybe',
  'crate',
  'floor',
  'wall',
  ...SPAWN_TOOLS,
  ...PICKUP_KINDS,
  ...ENEMY_KINDS,
  'erase',
];

/** Layout character of each terrain tool (see ArenaDef in sim/types.ts). */
export const TERRAIN_MARKS: Readonly<Record<TerrainTool, string>> = { maybe: '.', crate: '+', floor: '-', wall: '#' };

/** The crate densities offered for the '.' cells. */
export const CRATE_DENSITIES: readonly number[] = [0.4, 0.55, 0.7, 0.85, 1];
const SPAWN_MODES: readonly SpawnMode[] = ['manual', 'auto'];
const LOOT_MODES: readonly LootMode[] = ['random', 'placed'];

const isSpawnTool = (tool: EditorTool): tool is SpawnTool => (SPAWN_TOOLS as readonly string[]).includes(tool);
const isPickupTool = (tool: EditorTool): tool is PickupKind => (PICKUP_KINDS as readonly string[]).includes(tool);
const isTerrainTool = (tool: EditorTool): tool is TerrainTool => tool in TERRAIN_MARKS;
export const isEnemyTool = (tool: EditorTool): tool is EnemyKind => (ENEMY_KINDS as readonly string[]).includes(tool);

/** Spawn points are placed only when the map does not pick them, pickups only when they are placed by hand. */
export function toolEnabled(map: ArenaDef, tool: EditorTool): boolean {
  if (isSpawnTool(tool)) return map.spawnMode !== 'auto';
  if (isPickupTool(tool)) return map.lootMode === 'placed';
  return true;
}

// ───────────────────────────── maps ─────────────────────────────

const DEFAULT_COLS = 15;
const DEFAULT_ROWS = 13;

const isInterior = (map: ArenaDef, cx: number, cy: number): boolean =>
  cx >= 1 && cy >= 1 && cx <= map.cols - 2 && cy <= map.rows - 2;

const isSpawnMark = (mark: string | undefined): boolean => mark !== undefined && '1234'.includes(mark);

/** Where spawn n (0-3) goes by default: the corner of the map that spawn has in the catalogue arenas. */
function spawnCorner(cols: number, rows: number, n: number): CellPos {
  return [
    { cx: 1, cy: 1 },
    { cx: cols - 2, cy: rows - 2 },
    { cx: cols - 2, cy: 1 },
    { cx: 1, cy: rows - 2 },
  ][n]!;
}

/** Border wall, a pillar every other cell, crates at random elsewhere and the four spawns in the corners. */
function templateLayout(cols: number, rows: number): string[] {
  const grid = Array.from({ length: rows }, (_, cy) =>
    Array.from({ length: cols }, (_, cx): string => {
      if (cx === 0 || cy === 0 || cx === cols - 1 || cy === rows - 1) return '#';
      return cx % 2 === 0 && cy % 2 === 0 && cx <= cols - 3 && cy <= rows - 3 ? '#' : '.';
    }),
  );
  for (let n = 0; n < 4; n++) {
    const { cx, cy } = spawnCorner(cols, rows, n);
    grid[cy]![cx] = String(n + 1);
    // The cells next to a spawn stay free, as in the catalogue: room to step away from the first charge.
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const row = grid[cy + dy];
      if (row !== undefined && row[cx + dx] === '.') row[cx + dx] = '-';
    }
  }
  return grid.map((row) => row.join(''));
}

/** A fresh map: the editor's starting point. */
export function newMap(id: string, name: string): ArenaDef {
  return {
    id,
    name,
    blurb: '',
    theme: 'piazza',
    cols: DEFAULT_COLS,
    rows: DEFAULT_ROWS,
    layout: templateLayout(DEFAULT_COLS, DEFAULT_ROWS),
    crateDensity: 0.7,
    custom: true,
    spawnMode: 'manual',
    lootMode: 'random',
    pickups: [],
  };
}

/** The map with these enemies: the list is left out while there never were any. */
function withEnemies(map: ArenaDef, enemies: readonly PlacedEnemy[]): ArenaDef {
  if (enemies.length > 0 || map.enemies !== undefined) return { ...map, enemies };
  return map;
}

/**
 * Puts every spawn point missing from the layout in its corner - or, when another spawn point
 * is there, on the floor cell nearest to it - and frees the two cells beside it towards the
 * middle, walls included: from there a player can always step away from their first charge.
 */
function placeMissingSpawns(map: ArenaDef): ArenaDef {
  const grid = map.layout.map((row) => [...row]);
  let pickups = map.pickups ?? [];
  let enemies = map.enemies ?? [];
  let changed = false;
  for (let n = 0; n < 4; n++) {
    const mark = String(n + 1);
    if (grid.some((row) => row.includes(mark))) continue;
    const corner = spawnCorner(map.cols, map.rows, n);
    let best: CellPos | null = isSpawnMark(grid[corner.cy]![corner.cx]) ? null : corner;
    let bestDistance = best === null ? Infinity : 0;
    for (let cy = 1; cy < map.rows - 1 && best === null; cy++) {
      for (let cx = 1; cx < map.cols - 1; cx++) {
        const cell = grid[cy]![cx]!;
        if (cell === '#' || isSpawnMark(cell)) continue;
        const distance = Math.abs(cx - corner.cx) + Math.abs(cy - corner.cy);
        if (distance < bestDistance) {
          best = { cx, cy };
          bestDistance = distance;
        }
      }
    }
    if (best === null) continue;
    const spot = best;
    grid[spot.cy]![spot.cx] = mark;
    pickups = pickups.filter((p) => p.cx !== spot.cx || p.cy !== spot.cy);
    enemies = enemies.filter((e) => e.cx !== spot.cx || e.cy !== spot.cy);
    const inwards = [
      { cx: spot.cx + (spot.cx < map.cols / 2 ? 1 : -1), cy: spot.cy },
      { cx: spot.cx, cy: spot.cy + (spot.cy < map.rows / 2 ? 1 : -1) },
    ];
    for (const cell of inwards) {
      const current = grid[cell.cy]?.[cell.cx];
      if (isInterior(map, cell.cx, cell.cy) && !isSpawnMark(current)) {
        if (current === '#') pickups = pickups.filter((p) => p.cx !== cell.cx || p.cy !== cell.cy);
        grid[cell.cy]![cell.cx] = '-';
      }
    }
    changed = true;
  }
  return changed ? withEnemies({ ...map, layout: grid.map((row) => row.join('')), pickups }, enemies) : map;
}

/**
 * The map at another size: the border wall moves, the cells that stay inside keep
 * what they had, the new ones are crate cells. A spawn point that sat in its corner
 * follows the corner, one that fell off goes back to it; pickups and enemies that fell off are gone.
 */
export function resizeMap(map: ArenaDef, cols: number, rows: number): ArenaDef {
  const nextCols = Math.min(MAP_LIMITS.maxCols, Math.max(MAP_LIMITS.minCols, cols));
  const nextRows = Math.min(MAP_LIMITS.maxRows, Math.max(MAP_LIMITS.minRows, rows));
  if (nextCols === map.cols && nextRows === map.rows) return map;
  const cornered = new Set(
    [0, 1, 2, 3].map((n) => {
      const { cx, cy } = spawnCorner(map.cols, map.rows, n);
      return map.layout[cy]![cx] === String(n + 1) ? cy * map.cols + cx : -1;
    }),
  );
  const layout = Array.from({ length: nextRows }, (_, cy) =>
    Array.from({ length: nextCols }, (_, cx) => {
      if (cx === 0 || cy === 0 || cx === nextCols - 1 || cy === nextRows - 1) return '#';
      if (cx > map.cols - 2 || cy > map.rows - 2) return '.';
      return cornered.has(cy * map.cols + cx) ? '-' : map.layout[cy]![cx]!;
    }).join(''),
  );
  const inside = (p: CellPos): boolean => p.cx <= nextCols - 2 && p.cy <= nextRows - 2;
  const resized: ArenaDef = withEnemies(
    { ...map, cols: nextCols, rows: nextRows, layout, pickups: (map.pickups ?? []).filter(inside) },
    (map.enemies ?? []).filter(inside),
  );
  return map.spawnMode === 'auto' ? resized : placeMissingSpawns(resized);
}

/** Spawn points picked every round take the markers off the layout; placed by hand, they come back in the corners. */
export function setSpawnMode(map: ArenaDef, mode: SpawnMode): ArenaDef {
  if ((map.spawnMode ?? 'manual') === mode) return map;
  if (mode === 'manual') return placeMissingSpawns({ ...map, spawnMode: mode });
  return { ...map, spawnMode: mode, layout: map.layout.map((row) => row.replace(/[1234]/g, '-')) };
}

/** The pickups placed by hand stay in the draft while they are not used, ready to come back. */
export function setLootMode(map: ArenaDef, mode: LootMode): ArenaDef {
  return (map.lootMode ?? 'random') === mode ? map : { ...map, lootMode: mode };
}

/** The cell and, with the mirror on, its reflections across both middle lines. */
function mirroredCells(map: ArenaDef, cx: number, cy: number, mirror: boolean): CellPos[] {
  if (!mirror) return [{ cx, cy }];
  const xs = [...new Set([cx, map.cols - 1 - cx])];
  const ys = [...new Set([cy, map.rows - 1 - cy])];
  return ys.flatMap((y) => xs.map((x) => ({ cx: x, cy: y })));
}

/**
 * The map after the tool touched cell (cx, cy) - and its reflections with the
 * mirror on (spawn points are never mirrored). Returns the same object when
 * nothing changed: the border, a tool that does not apply, a pickup or an enemy over the limit.
 * A cell holds one thing at most: a spawn point, a pickup or an enemy.
 *  - wall: the cell becomes wall, and loses what it held;
 *  - other terrain: never under a spawn point or an enemy (their cell is always free floor);
 *  - spawn N: moves spawn N there, over whatever was there;
 *  - pickup: on floor without a spawn point, in place of the pickup or the enemy there;
 *  - enemy: on floor without a spawn point, in place of the pickup or the enemy there;
 *    the cell becomes free floor;
 *  - erase: takes the pickup, the enemy and the spawn point off.
 */
export function paintCell(map: ArenaDef, cx: number, cy: number, tool: EditorTool, mirror = false): ArenaDef {
  if (!isInterior(map, cx, cy) || !toolEnabled(map, tool)) return map;
  const grid = map.layout.map((row) => [...row]);
  let pickups: PlacedPickup[] = [...(map.pickups ?? [])];
  let enemies: PlacedEnemy[] = [...(map.enemies ?? [])];
  const without = (x: number, y: number): PlacedPickup[] => pickups.filter((p) => p.cx !== x || p.cy !== y);
  const noEnemy = (x: number, y: number): PlacedEnemy[] => enemies.filter((e) => e.cx !== x || e.cy !== y);
  const hasEnemy = (x: number, y: number): boolean => enemies.some((e) => e.cx === x && e.cy === y);

  if (isSpawnTool(tool)) {
    const mark = tool.slice(-1);
    for (const row of grid) {
      const at = row.indexOf(mark);
      if (at >= 0) row[at] = '-';
    }
    grid[cy]![cx] = mark;
    pickups = without(cx, cy);
    enemies = noEnemy(cx, cy);
  } else {
    for (const cell of mirroredCells(map, cx, cy, mirror)) {
      const current = grid[cell.cy]![cell.cx]!;
      if (tool === 'wall') {
        grid[cell.cy]![cell.cx] = '#';
        pickups = without(cell.cx, cell.cy);
        enemies = noEnemy(cell.cx, cell.cy);
      } else if (isTerrainTool(tool)) {
        if (!isSpawnMark(current) && !hasEnemy(cell.cx, cell.cy)) grid[cell.cy]![cell.cx] = TERRAIN_MARKS[tool];
      } else if (tool === 'erase') {
        pickups = without(cell.cx, cell.cy);
        enemies = noEnemy(cell.cx, cell.cy);
        if (isSpawnMark(current)) grid[cell.cy]![cell.cx] = '-';
      } else if (current === '#' || isSpawnMark(current)) {
        continue;
      } else if (isEnemyTool(tool)) {
        const others = noEnemy(cell.cx, cell.cy);
        if (others.length < MAP_LIMITS.maxEnemies) {
          enemies = [...others, { cx: cell.cx, cy: cell.cy, kind: tool }];
          pickups = without(cell.cx, cell.cy);
          grid[cell.cy]![cell.cx] = TERRAIN_MARKS.floor;
        }
      } else {
        const others = without(cell.cx, cell.cy);
        if (others.length < MAP_LIMITS.maxPickups) {
          pickups = [...others, { cx: cell.cx, cy: cell.cy, kind: tool }];
          enemies = noEnemy(cell.cx, cell.cy);
        }
      }
    }
  }

  const layout = grid.map((row) => row.join(''));
  const same =
    layout.every((row, index) => row === map.layout[index]) &&
    JSON.stringify(pickups) === JSON.stringify(map.pickups ?? []) &&
    JSON.stringify(enemies) === JSON.stringify(map.enemies ?? []);
  return same ? map : withEnemies({ ...map, layout, pickups }, enemies);
}

// ───────────────────────────── state ─────────────────────────────

export type EditorFocus = 'grid' | 'panel';

export interface EditorState {
  readonly map: ArenaDef;
  /** The map as it was last saved (JSON), to tell unsaved changes; null for a map never saved. */
  readonly saved: string | null;
  /** The cursor is on a cell of the grid or on a row of the panel. */
  readonly focus: EditorFocus;
  readonly row: EditorRow;
  readonly cursor: CellPos;
  readonly tool: EditorTool;
  /** Painting is mirrored across both middle lines. */
  readonly mirror: boolean;
  /** A second press is awaited: to leave without saving, or to delete the map. */
  readonly pending: 'exit' | 'remove' | null;
  /** The map was just saved, and has not changed since. */
  readonly justSaved: boolean;
}

/** Why the draft cannot be saved yet: a nameless map, or one that cannot be played (mapIssue). */
export type EditorProblem = MapProblem | 'noName';

export interface EditorIssue {
  readonly problem: EditorProblem;
  readonly cells: readonly CellPos[];
}

export type EditorAction =
  /** A navigation action from a keyboard scheme or a gamepad. */
  | { type: 'menu'; action: MenuAction }
  /** Mouse: a press on a cell, or the pointer dragged over one with the button down. */
  | { type: 'paint'; cx: number; cy: number }
  /** Mouse: the pointer is over a cell. */
  | { type: 'hoverCell'; cx: number; cy: number }
  /** Mouse: the pointer is over a row of the panel. */
  | { type: 'hover'; row: EditorRow }
  /** Mouse: one of the arrows of a value row. */
  | { type: 'adjust'; row: EditorValueRow; delta: -1 | 1 }
  /** Mouse: a button of the panel, or the name field. */
  | { type: 'activate'; row: EditorRow }
  /** Mouse: a tool of the palette. */
  | { type: 'pickTool'; tool: EditorTool }
  /** The name field was edited. */
  | { type: 'rename'; name: string };

export type EditorEffect =
  | { type: 'sound'; sound: SoundName }
  /** Keep this map in the browser; the editor stays open. */
  | { type: 'save'; map: ArenaDef }
  /** Keep this map and go and play it. */
  | { type: 'play'; map: ArenaDef }
  /** Forget the map with this id, and leave the editor. */
  | { type: 'remove'; id: string }
  /** Leave the editor (the changes not saved are lost). */
  | { type: 'exit' }
  /** The keyboard goes to the name field. */
  | { type: 'focusName' };

export interface EditorResult {
  state: EditorState;
  effects: EditorEffect[];
}

/** The editor open on a map: `stored` when the map is already saved in the browser. */
export function createEditor(map: ArenaDef, stored: boolean): EditorState {
  return {
    map,
    saved: stored ? JSON.stringify(map) : null,
    focus: 'grid',
    row: 'tool',
    cursor: { cx: Math.floor(map.cols / 2), cy: Math.floor(map.rows / 2) },
    tool: 'wall',
    mirror: false,
    pending: null,
    justSaved: false,
  };
}

export const isDirty = (state: EditorState): boolean => state.saved !== JSON.stringify(state.map);

export function editorIssue(state: EditorState): EditorIssue | null {
  if (state.map.name.trim() === '') return { problem: 'noName', cells: [] };
  try {
    return mapIssue(state.map);
  } catch {
    // The draft is made by the editor's own edits and always parses; if it ever did not, it is not playable.
    return { problem: 'spawnMissing', cells: [] };
  }
}

/** "Elimina" exists only for a map that is saved. */
export function editorRowEnabled(state: EditorState, row: EditorRow): boolean {
  return row !== 'remove' || state.saved !== null;
}

// ───────────────────────────── reducer ─────────────────────────────

const sound = (name: SoundName): EditorEffect => ({ type: 'sound', sound: name });
const unchanged = (state: EditorState): EditorResult => ({ state, effects: [] });

/** The draft changed: the cursor and the tool stay valid, the "saved" notice goes. */
function withMap(state: EditorState, map: ArenaDef): EditorState {
  if (map === state.map) return state;
  const cursor = {
    cx: Math.min(map.cols - 2, Math.max(1, state.cursor.cx)),
    cy: Math.min(map.rows - 2, Math.max(1, state.cursor.cy)),
  };
  const tool = toolEnabled(map, state.tool) ? state.tool : 'wall';
  return { ...state, map, cursor, tool, justSaved: false };
}

function paintAt(state: EditorState, cx: number, cy: number): EditorResult {
  const map = paintCell(state.map, cx, cy, state.tool, state.mirror);
  return map === state.map ? unchanged(state) : { state: withMap(state, map), effects: [sound('uiMove')] };
}

/** The tool `delta` steps away among the ones that apply to the map, going round. */
function stepTool(state: EditorState, delta: -1 | 1): EditorTool {
  const enabled = EDITOR_TOOLS.map((tool) => toolEnabled(state.map, tool));
  return EDITOR_TOOLS[stepFocus(enabled, EDITOR_TOOLS.indexOf(state.tool), delta, true)] ?? state.tool;
}

function adjustRow(state: EditorState, row: EditorValueRow, delta: -1 | 1): EditorResult {
  const { map } = state;
  let next: EditorState = state;
  switch (row) {
    case 'cols':
      next = withMap(state, resizeMap(map, map.cols + delta, map.rows));
      break;
    case 'rows':
      next = withMap(state, resizeMap(map, map.cols, map.rows + delta));
      break;
    case 'theme': {
      const at = THEME_IDS.indexOf(map.theme);
      const theme = THEME_IDS[(at + delta + THEME_IDS.length) % THEME_IDS.length]!;
      next = withMap(state, { ...map, theme });
      break;
    }
    case 'crates': {
      const nearest = CRATE_DENSITIES.reduce((best, value) =>
        Math.abs(value - map.crateDensity) < Math.abs(best - map.crateDensity) ? value : best,
      );
      const crateDensity = stepOption(CRATE_DENSITIES, nearest, delta);
      next = crateDensity === map.crateDensity ? state : withMap(state, { ...map, crateDensity });
      break;
    }
    case 'spawns':
      next = withMap(state, setSpawnMode(map, stepOption(SPAWN_MODES, map.spawnMode ?? 'manual', delta)));
      break;
    case 'loot':
      next = withMap(state, setLootMode(map, stepOption(LOOT_MODES, map.lootMode ?? 'random', delta)));
      break;
    case 'mirror': {
      const mirror = delta > 0;
      next = mirror === state.mirror ? state : { ...state, mirror };
      break;
    }
    case 'tool': {
      const tool = stepTool(state, delta);
      next = tool === state.tool ? state : { ...state, tool };
      break;
    }
  }
  return next === state ? unchanged(state) : { state: next, effects: [sound('uiMove')] };
}

function save(state: EditorState, then: 'save' | 'play'): EditorResult {
  if (editorIssue(state) !== null) return { state, effects: [sound('uiBack')] };
  const saved: EditorState = { ...state, saved: JSON.stringify(state.map), justSaved: true };
  return { state: saved, effects: [sound('uiConfirm'), { type: then, map: state.map }] };
}

function activateRow(state: EditorState, row: EditorRow): EditorResult {
  switch (row) {
    case 'name':
      return { state, effects: [{ type: 'focusName' }] };
    case 'save':
    case 'play':
      return save(state, row);
    case 'remove':
      if (state.saved === null) return unchanged(state);
      if (state.pending === 'remove') return { state, effects: [sound('leave'), { type: 'remove', id: state.map.id }] };
      return { state: { ...state, pending: 'remove' }, effects: [sound('uiBack')] };
    default:
      // On a value row the action key goes to the grid, to draw.
      return { state: { ...state, focus: 'grid' }, effects: [sound('uiConfirm')] };
  }
}

/** Leaving with unsaved changes takes a second press. */
function leave(state: EditorState): EditorResult {
  if (isDirty(state) && state.pending !== 'exit')
    return { state: { ...state, pending: 'exit' }, effects: [sound('uiBack')] };
  return { state, effects: [sound('uiBack'), { type: 'exit' }] };
}

function moveCursor(state: EditorState, dx: number, dy: number): EditorResult {
  const cursor = {
    cx: Math.min(state.map.cols - 2, Math.max(1, state.cursor.cx + dx)),
    cy: Math.min(state.map.rows - 2, Math.max(1, state.cursor.cy + dy)),
  };
  if (cursor.cx === state.cursor.cx && cursor.cy === state.cursor.cy) return unchanged(state);
  return { state: { ...state, cursor }, effects: [sound('uiMove')] };
}

function moveRow(state: EditorState, delta: -1 | 1): EditorResult {
  const enabled = EDITOR_ROWS.map((row) => editorRowEnabled(state, row));
  const row = EDITOR_ROWS[stepFocus(enabled, EDITOR_ROWS.indexOf(state.row), delta, true)]!;
  return row === state.row ? unchanged(state) : { state: { ...state, row }, effects: [sound('uiMove')] };
}

const isValueRow = (row: EditorRow): row is EditorValueRow =>
  row !== 'name' && row !== 'save' && row !== 'play' && row !== 'remove';

function reduceGrid(state: EditorState, action: MenuAction): EditorResult {
  switch (action) {
    case 'up':
      return moveCursor(state, 0, -1);
    case 'down':
      return moveCursor(state, 0, 1);
    case 'left':
      return moveCursor(state, -1, 0);
    case 'right':
      return moveCursor(state, 1, 0);
    case 'confirm':
      return paintAt(state, state.cursor.cx, state.cursor.cy);
    case 'start': {
      const tool = stepTool(state, 1);
      return tool === state.tool ? unchanged(state) : { state: { ...state, tool }, effects: [sound('uiMove')] };
    }
    case 'back':
      return { state: { ...state, focus: 'panel' }, effects: [sound('uiBack')] };
  }
}

function reducePanel(state: EditorState, action: MenuAction): EditorResult {
  switch (action) {
    case 'up':
      return moveRow(state, -1);
    case 'down':
      return moveRow(state, 1);
    case 'left':
    case 'right':
      return isValueRow(state.row) ? adjustRow(state, state.row, action === 'left' ? -1 : 1) : unchanged(state);
    case 'confirm':
    case 'start':
      return activateRow(state, state.row);
    case 'back':
      return leave(state);
  }
}

export function reduceEditor(previous: EditorState, action: EditorAction): EditorResult {
  // Pointing somewhere keeps a second press pending; anything else is an answer to it.
  const pointing = action.type === 'hover' || action.type === 'hoverCell';
  const state = pointing || previous.pending === null ? previous : { ...previous, pending: null };
  const answer = (row: EditorRow): EditorState => (row === 'remove' ? { ...state, pending: previous.pending } : state);
  const exiting = (): EditorState => ({ ...state, pending: previous.pending });

  switch (action.type) {
    case 'menu':
      if (state.focus === 'grid') return reduceGrid(state, action.action);
      if (action.action === 'back') return leave(exiting());
      if (action.action === 'confirm' || action.action === 'start') return activateRow(answer(state.row), state.row);
      return reducePanel(state, action.action);
    case 'paint': {
      if (!isInterior(state.map, action.cx, action.cy)) return unchanged(state);
      const focused: EditorState = { ...state, focus: 'grid', cursor: { cx: action.cx, cy: action.cy } };
      return paintAt(focused, action.cx, action.cy);
    }
    case 'hoverCell': {
      if (!isInterior(state.map, action.cx, action.cy)) return unchanged(state);
      if (state.focus === 'grid' && state.cursor.cx === action.cx && state.cursor.cy === action.cy)
        return unchanged(state);
      return { state: { ...state, focus: 'grid', cursor: { cx: action.cx, cy: action.cy } }, effects: [] };
    }
    case 'hover':
      if (!editorRowEnabled(state, action.row) || (state.focus === 'panel' && state.row === action.row)) {
        return unchanged(state);
      }
      return { state: { ...state, focus: 'panel', row: action.row }, effects: [sound('uiMove')] };
    case 'adjust':
      return adjustRow({ ...state, focus: 'panel', row: action.row }, action.row, action.delta);
    case 'activate':
      if (!editorRowEnabled(state, action.row)) return unchanged(state);
      return activateRow({ ...answer(action.row), focus: 'panel', row: action.row }, action.row);
    case 'pickTool': {
      if (!toolEnabled(state.map, action.tool)) return unchanged(state);
      const picked: EditorState = { ...state, tool: action.tool, focus: 'panel', row: 'tool' };
      return { state: picked, effects: action.tool === state.tool ? [] : [sound('uiMove')] };
    }
    case 'rename': {
      const name = action.name.slice(0, MAP_LIMITS.maxName);
      if (name === state.map.name) return unchanged(state);
      return { state: withMap({ ...state, focus: 'panel', row: 'name' }, { ...state.map, name }), effects: [] };
    }
  }
}
