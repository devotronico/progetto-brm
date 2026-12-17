import { describe, expect, it } from 'vitest';
import { ARENAS, DEFAULT_ARENA_ID, findArena, getArena, parseArena } from '../../src/sim/arenas';
import { ADVENTURE_WORLDS } from '../../src/sim/adventure';
import { collapseRingCount, createGame, ringOf } from '../../src/sim/game';
import { CELL, THEME_IDS, type ArenaDef, type ParsedArena } from '../../src/sim/types';

const NEIGHBOURS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** Floor cells (everything that is not a wall) whose ring index is at least `minRing`. */
function floorCells(parsed: ParsedArena, minRing: number): number[] {
  const cells: number[] = [];
  for (let cy = 0; cy < parsed.rows; cy++) {
    for (let cx = 0; cx < parsed.cols; cx++) {
      const i = cy * parsed.cols + cx;
      if (parsed.walls[i] === CELL.Empty && ringOf(parsed.cols, parsed.rows, cx, cy) >= minRing) cells.push(i);
    }
  }
  return cells;
}

/** Size of the connected floor region that contains `cells[0]`, walking only over `cells`. */
function reachableCount(parsed: ParsedArena, cells: readonly number[]): number {
  if (cells.length === 0) return 0;
  const allowed = new Set(cells);
  const seen = new Set<number>([cells[0]!]);
  const queue = [cells[0]!];
  while (queue.length > 0) {
    const i = queue.pop()!;
    const cx = i % parsed.cols;
    const cy = Math.floor(i / parsed.cols);
    for (const [dx, dy] of NEIGHBOURS) {
      const n = (cy + dy) * parsed.cols + (cx + dx);
      if (allowed.has(n) && !seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen.size;
}

const SWAP_HALF_TURN: Readonly<Record<string, string>> = { '1': '2', '2': '1', '3': '4', '4': '3' };

describe('arena catalogue', () => {
  it('offers six arenas and every theme of the village (the others are the worlds of the adventure)', () => {
    expect(ARENAS.length).toBe(6);
    const village = THEME_IDS.filter((theme) => !ADVENTURE_WORLDS.some((world) => world.theme === theme));
    expect(village).toEqual(['piazza', 'giardino', 'molo', 'tetti']);
    for (const theme of village) expect(ARENAS.some((a) => a.theme === theme)).toBe(true);
  });

  it('has unique ids, names and blurbs, and a stable default', () => {
    expect(new Set(ARENAS.map((a) => a.id)).size).toBe(ARENAS.length);
    expect(DEFAULT_ARENA_ID).toBe('piazza-grande');
    expect(ARENAS[0]!.id).toBe(DEFAULT_ARENA_ID);
    for (const a of ARENAS) {
      expect(a.id).toMatch(/^[a-z0-9-]+$/);
      expect(a.name.trim().length).toBeGreaterThan(0);
      expect(a.blurb.trim().length).toBeGreaterThan(0);
      expect(THEME_IDS).toContain(a.theme);
    }
  });

  it('looks arenas up by id and falls back to the default', () => {
    expect(findArena('molo-lungo')?.name).toBe('Molo Lungo');
    expect(findArena('nope')).toBeUndefined();
    expect(getArena('nope').id).toBe(DEFAULT_ARENA_ID);
    expect(getArena('orto-stretto').id).toBe('orto-stretto');
  });

  describe.each(ARENAS.map((a) => [a.id, a] as const))('%s', (_id, arena) => {
    const parsed = parseArena(arena);

    it('parses and fits a landscape screen', () => {
      expect(arena.cols).toBeGreaterThanOrEqual(13);
      expect(arena.cols).toBeLessThanOrEqual(17);
      expect(arena.rows).toBeGreaterThanOrEqual(11);
      expect(arena.rows).toBeLessThanOrEqual(13);
      expect(arena.cols).toBeGreaterThan(arena.rows);
      expect(arena.crateDensity).toBeGreaterThan(0);
      expect(arena.crateDensity).toBeLessThanOrEqual(1);
    });

    it('is symmetric under a half turn, spawns included', () => {
      const { cols, rows, layout } = arena;
      for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
          const here = layout[cy]![cx]!;
          const there = layout[rows - 1 - cy]![cols - 1 - cx]!;
          expect(there, `(${cx},${cy})`).toBe(SWAP_HALF_TURN[here] ?? here);
        }
      }
    });

    it('keeps the spawns far apart', () => {
      const [s1, s2, s3, s4] = parsed.spawns as [
        ParsedArena['spawns'][0],
        ParsedArena['spawns'][0],
        ParsedArena['spawns'][0],
        ParsedArena['spawns'][0],
      ];
      const distance = (a: { cx: number; cy: number }, b: { cx: number; cy: number }): number =>
        Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy);
      const span = arena.cols + arena.rows;
      expect(distance(s1, s2)).toBeGreaterThanOrEqual(span * 0.6);
      expect(distance(s3, s4)).toBeGreaterThanOrEqual(span * 0.6);
      for (const [a, b] of [
        [s1, s3],
        [s1, s4],
        [s2, s3],
        [s2, s4],
      ] as const) {
        expect(distance(a, b)).toBeGreaterThanOrEqual(8);
      }
    });

    it('gives every spawn a corner to hide behind', () => {
      for (const spawn of parsed.spawns) {
        const open = NEIGHBOURS.map(
          ([dx, dy]) => parsed.walls[(spawn.cy + dy) * parsed.cols + spawn.cx + dx] === CELL.Empty,
        );
        const vertical = open[0] || open[2];
        const horizontal = open[1] || open[3];
        expect(vertical && horizontal, `spawn at (${spawn.cx},${spawn.cy})`).toBe(true);
      }
    });

    it('has one connected floor, before and after every ring collapses', () => {
      const rings = collapseRingCount(parsed.cols, parsed.rows);
      expect(rings).toBeGreaterThanOrEqual(1);
      for (let collapsed = 0; collapsed <= rings; collapsed++) {
        const cells = floorCells(parsed, collapsed);
        expect(reachableCount(parsed, cells), `after ${collapsed} ring(s)`).toBe(cells.length);
      }
      expect(floorCells(parsed, rings).length).toBeGreaterThanOrEqual(5);
    });

    it('has a sensible share of walls and crates', () => {
      const interior = (parsed.cols - 2) * (parsed.rows - 2);
      const innerWalls = parsed.walls.filter((c) => c === CELL.Wall).length - (parsed.cols * parsed.rows - interior);
      expect(innerWalls / interior).toBeGreaterThanOrEqual(0.1);
      expect(innerWalls / interior).toBeLessThanOrEqual(0.3);

      const walkable = interior - innerWalls;
      let crates = 0;
      const seeds = 40;
      for (let seed = 1; seed <= seeds; seed++) {
        const state = createGame({ arena, players: [{ slot: 0 }, { slot: 1 }], seed, roundSeconds: 120 });
        crates += state.grid.filter((c) => c === CELL.Crate).length;
        for (const spawn of parsed.spawns) {
          expect(state.grid[spawn.cy * parsed.cols + spawn.cx]).toBe(CELL.Empty);
        }
      }
      const share = crates / seeds / walkable;
      expect(share).toBeGreaterThanOrEqual(0.45);
      expect(share).toBeLessThanOrEqual(0.75);
    });
  });
});

describe('parseArena validation', () => {
  const base: ArenaDef = {
    id: 'test',
    name: 'Test',
    blurb: 'Test',
    theme: 'piazza',
    cols: 7,
    rows: 7,
    crateDensity: 0.5,
    layout: ['#######', '#1-.-3#', '#-#.#-#', '#..+..#', '#-#.#-#', '#4-.-2#', '#######'],
  };
  const withLayout = (layout: string[], extra: Partial<ArenaDef> = {}): ArenaDef => ({ ...base, ...extra, layout });
  const replaceRow = (index: number, row: string): string[] => base.layout.map((r, i) => (i === index ? row : r));

  it('accepts a valid layout and reports spawns, optional and fixed crates', () => {
    const parsed = parseArena(base);
    expect(parsed.spawns).toEqual([
      { cx: 1, cy: 1 },
      { cx: 5, cy: 5 },
      { cx: 5, cy: 1 },
      { cx: 1, cy: 5 },
    ]);
    expect(parsed.crateFixed[3 * 7 + 3]).toBe(true);
    expect(parsed.crateOptional[3 * 7 + 1]).toBe(true);
    expect(parsed.crateOptional[1 * 7 + 2]).toBe(false);
    expect(parsed.walls[2 * 7 + 2]).toBe(CELL.Wall);
    expect(parsed.walls[3 * 7 + 3]).toBe(CELL.Empty);
  });

  it('rejects sizes that are too small or not whole numbers', () => {
    expect(() => parseArena({ ...base, cols: 5 })).toThrow(/too small/);
    expect(() => parseArena({ ...base, rows: 6.5 })).toThrow(/too small/);
  });

  it('rejects a wrong number of rows or a row of the wrong length', () => {
    expect(() => parseArena(withLayout(base.layout.slice(0, 6)))).toThrow(/expected 7 rows/);
    expect(() => parseArena(withLayout(replaceRow(3, '#..+.#')))).toThrow(/row 3/);
  });

  it('rejects an open border', () => {
    expect(() => parseArena(withLayout(replaceRow(0, '###.###')))).toThrow(/border/);
    expect(() => parseArena(withLayout(replaceRow(3, '...+..#')))).toThrow(/border/);
  });

  it('rejects unknown characters', () => {
    expect(() => parseArena(withLayout(replaceRow(3, '#..x..#')))).toThrow(/unknown character/);
  });

  it('rejects missing and duplicate spawns', () => {
    expect(() => parseArena(withLayout(replaceRow(5, '#--.-2#')))).toThrow(/spawn 4 is missing/);
    expect(() => parseArena(withLayout(replaceRow(5, '#4-.12#')))).toThrow(/spawn 1 appears twice/);
  });
});
