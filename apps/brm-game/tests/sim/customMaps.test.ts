/**
 * Custom maps (src/sim/customMaps.ts and the parts of parseArena / createGame
 * that serve them): playable or not, read back from untrusted data, spawn points
 * picked every round and pickups placed by hand.
 */
import { describe, expect, it } from 'vitest';
import { ARENAS, parseArena } from '../../src/sim/arenas';
import {
  MAP_LIMITS,
  canEscapeFrom,
  chooseSpawns,
  isCustomMapId,
  mapIssue,
  readCustomMap,
  readPlayableMap,
  spawnCandidates,
} from '../../src/sim/customMaps';
import { createGame, hashState } from '../../src/sim/game';
import { seedRng } from '../../src/sim/rng';
import { ALL_DIRS, CELL, DIR_DX, DIR_DY, type ArenaDef } from '../../src/sim/types';

/** 11x9, pillars every other cell, spawns in the corners: the editor's kind of map. */
const BASE: ArenaDef = {
  id: 'mappa-test1',
  name: 'Prova',
  blurb: '',
  theme: 'molo',
  cols: 11,
  rows: 9,
  crateDensity: 0.7,
  custom: true,
  spawnMode: 'manual',
  lootMode: 'random',
  layout: [
    '###########',
    '#1-.....-3#',
    '#-#.#.#.#-#',
    '#.........#',
    '#.#.#.#.#.#',
    '#.........#',
    '#-#.#.#.#-#',
    '#4-.....-2#',
    '###########',
  ],
};

const withRow = (def: ArenaDef, index: number, row: string): ArenaDef => ({
  ...def,
  layout: def.layout.map((r, i) => (i === index ? row : r)),
});

/** The stored form of a map, as JSON would give it back. */
const raw = (def: ArenaDef): unknown => JSON.parse(JSON.stringify(def));

describe('custom map ids', () => {
  it('accepts the editor ids only', () => {
    expect(isCustomMapId('mappa-k3x9')).toBe(true);
    expect(isCustomMapId('piazza-grande')).toBe(false);
    expect(isCustomMapId('mappa-')).toBe(false);
    expect(isCustomMapId('mappa-ABC')).toBe(false);
  });
});

describe('spawn safety', () => {
  it('holds for every spawn point of the catalogue', () => {
    for (const arena of ARENAS) {
      const parsed = parseArena(arena);
      for (const s of parsed.spawns)
        expect(canEscapeFrom(parsed, s.cx, s.cy), `${arena.id} ${s.cx},${s.cy}`).toBe(true);
    }
  });

  it('fails in a dead end where crates may close every way out', () => {
    // Spawn 1 in a one-cell-wide corridor of crate cells: its own charge reaches every cell it can stand on.
    const trapped = withRow(withRow(BASE, 1, '#1..##..-3#'), 2, '###.#.#.#-#');
    const parsed = parseArena(trapped);
    expect(canEscapeFrom(parsed, 1, 1)).toBe(false);
    expect(mapIssue(trapped)).toEqual({ problem: 'spawnTrapped', cells: [{ cx: 1, cy: 1 }] });
  });

  it('never starts a player on a wall', () => {
    expect(canEscapeFrom(parseArena(BASE), 0, 0)).toBe(false);
  });
});

describe('mapIssue', () => {
  it('is null for a well-made map, and for the catalogue', () => {
    expect(mapIssue(BASE)).toBeNull();
    for (const arena of ARENAS) expect(mapIssue(arena), arena.id).toBeNull();
  });

  it('reports a spawn point left off the map', () => {
    expect(mapIssue(withRow(BASE, 7, '#4-.....--#'))).toEqual({ problem: 'spawnMissing', cells: [] });
  });

  it('does not miss spawn points when the map picks them', () => {
    expect(mapIssue({ ...withRow(BASE, 7, '#--.....--#'), spawnMode: 'auto' })).toBeNull();
  });

  it('reports floor cut off by walls, pointing at the smaller piece', () => {
    // (9,3) closed in by walls on every side.
    const pocket = withRow(withRow(withRow(BASE, 2, '#-#.#.#.###'), 3, '#.......#.#'), 4, '#.#.#.#.###');
    const issue = mapIssue(pocket);
    expect(issue?.problem).toBe('disconnected');
    expect(issue?.cells).toEqual([{ cx: 9, cy: 3 }]);
  });

  it('reports a map that picks its spawns with fewer than four places to start', () => {
    const corridor: ArenaDef = {
      ...BASE,
      spawnMode: 'auto',
      layout: [
        '###########',
        '###########',
        '###########',
        '###########',
        '#.........#',
        '###########',
        '###########',
        '###########',
        '###########',
      ],
    };
    expect(spawnCandidates(parseArena(corridor))).toEqual([]);
    expect(mapIssue(corridor)).toEqual({ problem: 'fewSpawnCells', cells: [] });
  });
});

describe('readCustomMap', () => {
  it('reads back a stored map, rebuilt field by field', () => {
    const read = readCustomMap({ ...(raw(BASE) as object), extra: 'ignored', blurb: 'not kept' });
    expect(read).toEqual(BASE);
    expect(readPlayableMap(raw(BASE))).toEqual(BASE);
  });

  it('keeps placed pickups only when they are used', () => {
    const pickups = [{ cx: 3, cy: 1, kind: 'kick' }];
    expect(readCustomMap({ ...(raw(BASE) as object), pickups })?.pickups).toBeUndefined();
    expect(readCustomMap({ ...(raw(BASE) as object), lootMode: 'placed', pickups })?.pickups).toEqual(pickups);
  });

  it('turns down anything malformed', () => {
    const bad: unknown[] = [
      null,
      'mappa',
      { ...BASE, id: 'piazza-grande' },
      { ...BASE, name: '   ' },
      { ...BASE, name: 'x'.repeat(MAP_LIMITS.maxName + 1) },
      { ...BASE, theme: 'luna' },
      { ...BASE, cols: MAP_LIMITS.maxCols + 1 },
      { ...BASE, rows: 8 },
      { ...BASE, layout: BASE.layout.slice(1) },
      withRow(BASE, 3, '#....x....#'),
      withRow(BASE, 3, '..........#'),
      { ...BASE, crateDensity: 1.5 },
      { ...BASE, spawnMode: 'random' },
      { ...BASE, lootMode: 'all' },
      { ...BASE, lootMode: 'placed', pickups: [{ cx: 2, cy: 2, kind: 'kick' }] },
      { ...BASE, lootMode: 'placed', pickups: [{ cx: 1, cy: 1, kind: 'kick' }] },
      { ...BASE, lootMode: 'placed', pickups: [{ cx: 3, cy: 1, kind: 'rocket' }] },
      {
        ...BASE,
        lootMode: 'placed',
        pickups: Array.from({ length: MAP_LIMITS.maxPickups + 1 }, () => ({ cx: 3, cy: 3, kind: 'bomb' })),
      },
    ];
    for (const value of bad) expect(readCustomMap(raw(value as ArenaDef)), JSON.stringify(value)).toBeNull();
  });

  it('tells a map that cannot be played yet from one that can', () => {
    const trapped = withRow(withRow(BASE, 1, '#1..##..-3#'), 2, '###.#.#.#-#');
    expect(readCustomMap(raw(trapped))).not.toBeNull();
    expect(readPlayableMap(raw(trapped))).toBeNull();
  });
});

describe('spawn points picked every round', () => {
  const AUTO: ArenaDef = { ...BASE, spawnMode: 'auto' };

  it('picks four distinct candidates, the first two as far apart as the map allows', () => {
    const parsed = parseArena(AUTO);
    const candidates = new Set(spawnCandidates(parsed));
    for (let seed = 0; seed < 20; seed++) {
      const spawns = chooseSpawns(parsed, { rng: seedRng(seed) });
      expect(new Set(spawns.map((s) => `${s.cx},${s.cy}`)).size).toBe(4);
      for (const s of spawns) expect(candidates.has(s.cy * parsed.cols + s.cx)).toBe(true);
      // On this open map the farthest pair are opposite corners.
      const [a, b] = spawns;
      expect(Math.abs(a!.cx - b!.cx) + Math.abs(a!.cy - b!.cy)).toBe(14);
    }
  });

  it('is the same for the same seed and moves with the seed', () => {
    const parsed = parseArena(AUTO);
    const pick = (seed: number): string => JSON.stringify(chooseSpawns(parsed, { rng: seedRng(seed) }));
    expect(pick(7)).toBe(pick(7));
    expect(new Set(Array.from({ length: 12 }, (_, seed) => pick(seed))).size).toBeGreaterThan(1);
  });

  it('starts the players there, with free cells around them, the same on every computer', () => {
    const config = {
      arena: AUTO,
      players: [{ slot: 0 }, { slot: 1 }, { slot: 2 }, { slot: 3 }],
      seed: 42,
      roundSeconds: 0,
    };
    const state = createGame(config);
    const expected = chooseSpawns(parseArena(AUTO), { rng: seedRng(42) });
    expect(state.players.map((p) => ({ cx: p.x, cy: p.y }))).toEqual(expected);
    for (const p of state.players) {
      for (const d of ALL_DIRS) {
        expect(state.grid[(p.y + DIR_DY[d]!) * state.cols + p.x + DIR_DX[d]!]).not.toBe(CELL.Crate);
      }
    }
    expect(hashState(createGame(config))).toBe(hashState(state));
  });
});

describe('pickups placed by hand', () => {
  const PLACED: ArenaDef = {
    ...BASE,
    crateDensity: 1,
    lootMode: 'placed',
    layout: BASE.layout.map((row, cy) => (cy === 5 ? '#..+..-...#' : row)),
    pickups: [
      { cx: 3, cy: 5, kind: 'shield' },
      { cx: 6, cy: 5, kind: 'speed' },
      { cx: 4, cy: 3, kind: 'pierce' },
    ],
  };
  const start = (def: ArenaDef, loot?: boolean) =>
    createGame({ arena: def, players: [{ slot: 0 }, { slot: 1 }], seed: 3, roundSeconds: 0, loot });

  it('hides a pickup in the crate of its cell and leaves it in sight on free floor', () => {
    const state = start(PLACED);
    const at = (cx: number, cy: number): number => cy * state.cols + cx;
    expect(state.grid[at(3, 5)]).toBe(CELL.Crate);
    expect(state.loot[at(3, 5)]).toBe('shield');
    expect(state.grid[at(4, 3)]).toBe(CELL.Crate);
    expect(state.loot[at(4, 3)]).toBe('pierce');
    expect(state.pickups).toEqual([{ id: 1, kind: 'speed', cx: 6, cy: 5, spawnTick: 0 }]);
    expect(state.nextId).toBe(2);
  });

  it('hides nothing else in the crates', () => {
    const state = start(PLACED);
    expect(state.loot.filter((kind) => kind !== null)).toHaveLength(2);
  });

  it('places nothing when the round has no loot', () => {
    const state = start(PLACED, false);
    expect(state.loot.every((kind) => kind === null)).toBe(true);
    expect(state.pickups).toEqual([]);
  });

  it('lets a map without placed pickups hide them at random as usual', () => {
    const state = start({ ...PLACED, lootMode: 'random' });
    expect(state.loot.filter((kind) => kind !== null).length).toBeGreaterThan(2);
    expect(state.pickups).toEqual([]);
  });
});

describe('enemies placed by hand', () => {
  const zombie = (cx: number, cy: number) => ({ cx, cy, kind: 'zombie' as const });
  const WITH_ZOMBIES: ArenaDef = { ...BASE, enemies: [zombie(5, 3), zombie(5, 5)] };

  it('are read back with the map, and left out when there are none', () => {
    expect(readCustomMap(raw(WITH_ZOMBIES))?.enemies).toEqual(WITH_ZOMBIES.enemies);
    const mixed = [
      zombie(5, 3),
      { cx: 5, cy: 5, kind: 'slime' as const },
      { cx: 7, cy: 5, kind: 'mummy' as const },
      { cx: 9, cy: 5, kind: 'alien' as const },
      { cx: 3, cy: 5, kind: 'robot' as const },
    ];
    expect(readCustomMap(raw({ ...BASE, enemies: mixed }))?.enemies).toEqual(mixed);
    expect(readCustomMap(raw({ ...BASE, enemies: [] }))).not.toHaveProperty('enemies');
    expect(readCustomMap(raw(BASE))).not.toHaveProperty('enemies');
  });

  it('make the map unreadable when they are off: unknown kind, too many, on a wall, on a spawn, two on a cell', () => {
    expect(
      readCustomMap(raw({ ...BASE, enemies: [{ cx: 5, cy: 3, kind: 'dragon' }] } as unknown as ArenaDef)),
    ).toBeNull();
    const many = Array.from({ length: MAP_LIMITS.maxEnemies + 1 }, (_, i) => zombie(1 + (i % 9), 3 + 2 * (i % 2)));
    expect(readCustomMap(raw({ ...BASE, enemies: many }))).toBeNull();
    expect(readCustomMap(raw({ ...BASE, enemies: [zombie(2, 2)] }))).toBeNull();
    expect(readCustomMap(raw({ ...BASE, enemies: [zombie(1, 1)] }))).toBeNull();
    expect(readCustomMap(raw({ ...BASE, enemies: [zombie(5, 3), zombie(5, 3)] }))).toBeNull();
    expect(readCustomMap(raw({ ...BASE, enemies: 'zombie' } as unknown as ArenaDef))).toBeNull();
  });

  it('may not start too close to a spawn point: mapIssue points at them', () => {
    expect(mapIssue(WITH_ZOMBIES)).toBeNull();
    expect(mapIssue({ ...BASE, enemies: [zombie(3, 1), zombie(5, 3)] })).toEqual({
      problem: 'enemyNearSpawn',
      cells: [{ cx: 3, cy: 1 }],
    });
    // Four steps away is far enough.
    expect(mapIssue({ ...BASE, enemies: [zombie(5, 1)] })).toBeNull();
    expect(readPlayableMap(raw({ ...BASE, enemies: [zombie(3, 1)] }))).toBeNull();
  });

  it('keep the spawn points that a map picks every round away from them', () => {
    const auto: ArenaDef = {
      ...BASE,
      spawnMode: 'auto',
      layout: BASE.layout.map((row) => row.replace(/[1234]/g, '-')),
      enemies: [zombie(5, 3)],
    };
    const parsed = parseArena(auto);
    const candidates = spawnCandidates(parsed);
    for (const cell of candidates) {
      const cx = cell % parsed.cols;
      const cy = Math.floor(cell / parsed.cols);
      expect(Math.abs(cx - 5) + Math.abs(cy - 3)).toBeGreaterThanOrEqual(4);
    }
    for (let seed = 0; seed < 20; seed++) {
      for (const s of chooseSpawns(parsed, { rng: seedRng(seed) })) {
        expect(Math.abs(s.cx - 5) + Math.abs(s.cy - 3)).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('start the round on their cells, which never get a crate', () => {
    const state = createGame({
      arena: { ...WITH_ZOMBIES, crateDensity: 1 },
      players: [{ slot: 0 }, { slot: 1 }],
      seed: 5,
      roundSeconds: 0,
    });
    expect(state.enemies.map((e) => [e.x, e.y])).toEqual([
      [5, 3],
      [5, 5],
    ]);
    expect(state.grid[3 * state.cols + 5]).toBe(CELL.Empty);
    expect(state.grid[5 * state.cols + 5]).toBe(CELL.Empty);
    expect(hashState(state)).toBe(
      hashState(
        createGame({
          arena: { ...WITH_ZOMBIES, crateDensity: 1 },
          players: [{ slot: 0 }, { slot: 1 }],
          seed: 5,
          roundSeconds: 0,
        }),
      ),
    );
  });
});
