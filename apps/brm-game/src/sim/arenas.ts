/**
 * Arena catalogue and layout parser. See `ArenaDef` in types.ts for the layout format;
 * the maps players make themselves are checked by customMaps.ts.
 *
 * Every arena here is symmetric (both mirror axes, hence also under a 180° turn),
 * keeps its floor connected after each sudden-death ring collapses and leaves a
 * playable safe area at the end — tests/sim/arenas.test.ts checks all of it.
 */
import { ENEMY_KINDS, PICKUP_KINDS } from '../config';
import { CELL, type ArenaDef, type Cell, type ParsedArena, type PlacedEnemy, type PlacedPickup } from './types';

export const ARENAS: readonly ArenaDef[] = [
  {
    id: 'piazza-grande',
    name: 'Piazza Grande',
    blurb: 'La piazza del paese: larga, aperta, senza scuse.',
    theme: 'piazza',
    cols: 15,
    rows: 13,
    crateDensity: 0.76,
    layout: [
      '###############',
      '#1-.........-3#',
      '#-#.#.###.#.#-#',
      '#.............#',
      '#.##.#...#.##.#',
      '#....#.#.#....#',
      '#.#.........#.#',
      '#....#.#.#....#',
      '#.##.#...#.##.#',
      '#.............#',
      '#-#.#.###.#.#-#',
      '#4-.........-2#',
      '###############',
    ],
  },
  {
    id: 'orto-stretto',
    name: 'Orto Stretto',
    blurb: 'Un giardino minuscolo: qui non ci si nasconde a lungo.',
    theme: 'giardino',
    cols: 13,
    rows: 11,
    crateDensity: 0.72,
    layout: [
      '#############',
      '#1-.......-3#',
      '#-#.#...#.#-#',
      '#...#.#.#...#',
      '#.#.......#.#',
      '#...##.##...#',
      '#.#.......#.#',
      '#...#.#.#...#',
      '#-#.#...#.#-#',
      '#4-.......-2#',
      '#############',
    ],
  },
  {
    id: 'molo-lungo',
    name: 'Molo Lungo',
    blurb: 'Corsie lunghe sul mare: un botto ben piazzato arriva lontano.',
    theme: 'molo',
    cols: 17,
    rows: 13,
    crateDensity: 0.7,
    layout: [
      '#################',
      '#1-...........-3#',
      '#-##.#..#..#.##-#',
      '#...............#',
      '#.#.###.#.###.#.#',
      '#.....#...#.....#',
      '#.##.........##.#',
      '#.....#...#.....#',
      '#.#.###.#.###.#.#',
      '#...............#',
      '#-##.#..#..#.##-#',
      '#4-...........-2#',
      '#################',
    ],
  },
  {
    id: 'fontana-vecchia',
    name: 'Fontana Vecchia',
    blurb: 'Tutte le strade portano alla fontana. Anche le fiammate.',
    theme: 'piazza',
    cols: 15,
    rows: 13,
    crateDensity: 0.74,
    layout: [
      '###############',
      '#1-.........-3#',
      '#-#..#...#..#-#',
      '#..#.......#..#',
      '#...###.###...#',
      '#.#.#.....#.#.#',
      '#......#......#',
      '#.#.#.....#.#.#',
      '#...###.###...#',
      '#..#.......#..#',
      '#-#..#...#..#-#',
      '#4-.........-2#',
      '###############',
    ],
  },
  {
    id: 'tetti-e-comignoli',
    name: 'Tetti e Comignoli',
    blurb: 'Vicoli stretti tra i comignoli: occhio ai vicoli ciechi.',
    theme: 'tetti',
    cols: 15,
    rows: 11,
    crateDensity: 0.7,
    layout: [
      '###############',
      '#1-.........-3#',
      '#-##.#.#.#.##-#',
      '#....#...#....#',
      '#.##...#...##.#',
      '#.#..#...#..#.#',
      '#.##...#...##.#',
      '#....#...#....#',
      '#-##.#.#.#.##-#',
      '#4-.........-2#',
      '###############',
    ],
  },
  {
    id: 'parco-delle-lucciole',
    name: 'Parco delle Lucciole',
    blurb: 'Due giri di viali attorno al gazebo: chi corre in tondo prima o poi incontra qualcuno.',
    theme: 'giardino',
    cols: 17,
    rows: 13,
    crateDensity: 0.68,
    layout: [
      '#################',
      '#1-...........-3#',
      '#-.###.###.###.-#',
      '#...............#',
      '#.#..#.....#..#.#',
      '#.#..#.#.#.#..#.#',
      '#...............#',
      '#.#..#.#.#.#..#.#',
      '#.#..#.....#..#.#',
      '#...............#',
      '#-.###.###.###.-#',
      '#4-...........-2#',
      '#################',
    ],
  },
];

export const DEFAULT_ARENA_ID = ARENAS[0]!.id;

export function findArena(id: string): ArenaDef | undefined {
  return ARENAS.find((a) => a.id === id);
}

/** Returns the arena with that id, or the default arena when the id is unknown. */
export function getArena(id: string): ArenaDef {
  return findArena(id) ?? ARENAS[0]!;
}

/** Parses and validates a layout. Throws an Error describing the first problem found. */
export function parseArena(def: ArenaDef): ParsedArena {
  const { cols, rows, layout } = def;
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 7 || rows < 7) {
    throw new Error(`Arena "${def.id}": size ${cols}x${rows} is too small`);
  }
  if (layout.length !== rows) {
    throw new Error(`Arena "${def.id}": expected ${rows} rows, found ${layout.length}`);
  }
  const size = cols * rows;
  const walls = new Array<Cell>(size).fill(CELL.Empty);
  const crateOptional = new Array<boolean>(size).fill(false);
  const crateFixed = new Array<boolean>(size).fill(false);
  const spawns: ({ cx: number; cy: number } | undefined)[] = [undefined, undefined, undefined, undefined];
  const autoSpawns = def.spawnMode === 'auto';

  for (let cy = 0; cy < rows; cy++) {
    const row = layout[cy]!;
    if (row.length !== cols) {
      throw new Error(`Arena "${def.id}": row ${cy} has ${row.length} cells, expected ${cols}`);
    }
    for (let cx = 0; cx < cols; cx++) {
      const ch = row[cx]!;
      const i = cy * cols + cx;
      const border = cx === 0 || cy === 0 || cx === cols - 1 || cy === rows - 1;
      if (border && ch !== '#') {
        throw new Error(`Arena "${def.id}": border cell (${cx},${cy}) must be '#'`);
      }
      switch (ch) {
        case '#':
          walls[i] = CELL.Wall;
          break;
        case '.':
          crateOptional[i] = true;
          break;
        case '-':
          break;
        case '+':
          crateFixed[i] = true;
          break;
        case '1':
        case '2':
        case '3':
        case '4': {
          // With spawns picked every round the markers are plain free floor.
          if (autoSpawns) break;
          const n = Number(ch) - 1;
          if (spawns[n]) throw new Error(`Arena "${def.id}": spawn ${ch} appears twice`);
          spawns[n] = { cx, cy };
          break;
        }
        default:
          throw new Error(`Arena "${def.id}": unknown character '${ch}' at (${cx},${cy})`);
      }
    }
  }
  const resolved: { cx: number; cy: number }[] = [];
  for (let n = 0; n < 4 && !autoSpawns; n++) {
    const s = spawns[n];
    if (!s) throw new Error(`Arena "${def.id}": spawn ${n + 1} is missing`);
    resolved.push(s);
  }
  const pickups = def.lootMode === 'placed' ? parsePlaced(def, 'pickup', def.pickups, walls, resolved) : null;
  const enemies = parsePlaced(def, 'enemy', def.enemies, walls, resolved);
  return { cols, rows, walls, crateOptional, crateFixed, spawns: resolved, pickups, enemies };
}

/** Pickups or enemies placed by hand: on floor cells, one per cell, never on a spawn point. */
function parsePlaced<T extends PlacedPickup | PlacedEnemy>(
  def: ArenaDef,
  what: 'pickup' | 'enemy',
  placed: readonly T[] | undefined,
  walls: readonly Cell[],
  spawns: readonly { cx: number; cy: number }[],
): T[] {
  const kinds: readonly string[] = what === 'pickup' ? PICKUP_KINDS : ENEMY_KINDS;
  const taken = new Set<number>();
  return (placed ?? []).map((entry) => {
    const { cx, cy, kind } = entry;
    if (!kinds.includes(kind)) throw new Error(`Arena "${def.id}": unknown ${what} '${String(kind)}'`);
    if (!Number.isInteger(cx) || !Number.isInteger(cy) || cx < 1 || cy < 1 || cx > def.cols - 2 || cy > def.rows - 2) {
      throw new Error(`Arena "${def.id}": ${what} at (${cx},${cy}) is outside the floor`);
    }
    const i = cy * def.cols + cx;
    if (walls[i] !== CELL.Empty) throw new Error(`Arena "${def.id}": ${what} at (${cx},${cy}) is on a wall`);
    if (spawns.some((s) => s.cx === cx && s.cy === cy)) {
      throw new Error(`Arena "${def.id}": ${what} at (${cx},${cy}) is on a spawn point`);
    }
    if (taken.has(i))
      throw new Error(`Arena "${def.id}": two ${what === 'pickup' ? 'pickups' : 'enemies'} at (${cx},${cy})`);
    taken.add(i);
    return { ...entry };
  });
}
