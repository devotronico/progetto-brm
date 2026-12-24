/**
 * RULES · ROUND CREATION (createGame), from the docs of ArenaDef / GameConfig in
 * src/sim/types.ts and LOOT in src/config.ts:
 *   "'.' floor that receives a crate with probability `crateDensity` · '-' floor
 *    that always stays free · '+' floor that always starts with a crate ·
 *    '1' '2' '3' '4' spawn points (exactly one of each). The spawn cell and its
 *    orthogonal floor neighbours never receive a crate."
 *   "`spawn` (0–3) picks the spawn point and defaults to the participant index."
 *   "Participants (1–4) … `slot` (0–3) is the lobby seat"
 *   "seed: Any integer; the same seed gives the same crates and loot."
 *   "`GameState` is plain JSON-serialisable data."
 *   LOOT.crateShare: "Share of the crates that hide a pickup."
 *   LOOT.weights: "Relative frequency of each pickup kind among the hidden pickups."
 */
import { describe, expect, it } from 'vitest';
import { LOOT, PICKUP_KINDS, SIM, secondsToTicks, type PickupKind } from '../../src/config';
import { ARENAS } from '../../src/sim/arenas';
import { createGame } from '../../src/sim/game';
import { ALL_DIRS, CELL, DIR_DX, DIR_DY, type ArenaDef, type GameConfig } from '../../src/sim/types';
import { FIELD, OPEN, arena, cellAt, jsonRoundTrip, newGame } from './helpers';

/** Spawn cells read straight from the layout: index 0 ↔ '1' … index 3 ↔ '4'. */
function spawnsOf(def: ArenaDef): { cx: number; cy: number }[] {
  const spawns: { cx: number; cy: number }[] = [];
  def.layout.forEach((row, cy) => {
    [...row].forEach((ch, cx) => {
      const n = '1234'.indexOf(ch);
      if (n >= 0) spawns[n] = { cx, cy };
    });
  });
  return spawns;
}

/** Spawn cells and their orthogonal neighbours, as "cx,cy" keys. */
function spawnArea(def: ArenaDef): Set<string> {
  const keys = new Set<string>();
  for (const s of spawnsOf(def)) {
    keys.add(`${s.cx},${s.cy}`);
    for (const d of ALL_DIRS) keys.add(`${s.cx + DIR_DX[d]!},${s.cy + DIR_DY[d]!}`);
  }
  return keys;
}

/** Cells of the layout holding `ch`, outside the spawn areas. */
function cellsWith(def: ArenaDef, ch: string): { cx: number; cy: number }[] {
  const area = spawnArea(def);
  const cells: { cx: number; cy: number }[] = [];
  def.layout.forEach((row, cy) => {
    [...row].forEach((c, cx) => {
      if (c === ch && !area.has(`${cx},${cy}`)) cells.push({ cx, cy });
    });
  });
  return cells;
}

const config = (def: ArenaDef, extra: Partial<GameConfig> = {}): GameConfig => ({
  arena: def,
  players: [{ slot: 0 }, { slot: 1 }],
  seed: 1,
  roundSeconds: 0,
  ...extra,
});

describe('creation · players', () => {
  it('every participant starts alive on the spawn of its index, with the starting stats', () => {
    const spawns = spawnsOf(OPEN);
    for (const count of [1, 2, 3, 4]) {
      const s = newGame(OPEN, { players: count });
      expect(s.players).toHaveLength(count);
      s.players.forEach((p, i) => {
        expect(p).toMatchObject({
          index: i,
          slot: i,
          alive: true,
          x: spawns[i]!.cx,
          y: spawns[i]!.cy,
          moving: false,
          speedLevel: 0,
          maxBombs: SIM.startBombs,
          activeBombs: 0,
          range: SIM.startRange,
          kick: false,
          pierce: false,
          shield: false,
          invulnTicks: 0,
          kills: 0,
          deathTick: -1,
          deathCause: null,
          killedBy: null,
          canRevive: false,
        });
        expect(ALL_DIRS).toContain(p.facing);
      });
    }
  });

  it('a custom spawn picks another spawn point; the others default to their index; slots are kept as given', () => {
    const spawns = spawnsOf(OPEN);
    const s = newGame(OPEN, { players: [{ slot: 2, spawn: 3 }, { slot: 0, spawn: 1 }, { slot: 3 }] });
    expect(s.players.map((p) => [p.index, p.slot, p.x, p.y])).toEqual([
      [0, 2, spawns[3]!.cx, spawns[3]!.cy],
      [1, 0, spawns[1]!.cx, spawns[1]!.cy],
      [2, 3, spawns[2]!.cx, spawns[2]!.cy],
    ]);
  });

  it('accepts every arrangement of four players on the four spawns', () => {
    const perms: number[][] = [];
    const permute = (rest: number[], acc: number[]): void => {
      if (rest.length === 0) perms.push(acc);
      rest.forEach((v, i) => permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, v]));
    };
    permute([0, 1, 2, 3], []);
    for (const perm of perms) {
      const s = newGame(FIELD, { players: perm.map((spawn, slot) => ({ slot, spawn })) });
      expect(new Set(s.players.map((p) => `${p.x},${p.y}`)).size).toBe(4);
    }
  });
});

describe('creation · invalid configurations are rejected with a clear error', () => {
  const broken = (rows: string[]): ArenaDef => arena(rows);
  const cases: [string, GameConfig, RegExp][] = [
    ['no players', config(OPEN, { players: [] }), /1 to 4 players/],
    ['five players', config(OPEN, { players: [0, 1, 2, 3, 0].map((slot) => ({ slot })) }), /1 to 4 players/],
    ['a spawn index above 3', config(OPEN, { players: [{ slot: 0, spawn: 4 }, { slot: 1 }] }), /spawn index 4/],
    ['a negative spawn index', config(OPEN, { players: [{ slot: 0, spawn: -1 }, { slot: 1 }] }), /spawn index -1/],
    ['a fractional spawn index', config(OPEN, { players: [{ slot: 0, spawn: 1.5 }, { slot: 1 }] }), /spawn index 1.5/],
    ['the same spawn twice', config(OPEN, { players: [{ slot: 0, spawn: 1 }, { slot: 1 }] }), /Spawn 1 is used twice/],
    [
      'a row of the wrong length',
      config(broken(['#########', '#1-----3#', '#------#', '#-------#', '#-------#', '#4-----2#', '#########'])),
      /row 2 has 8 cells/,
    ],
    [
      'an open border',
      config(broken(['#########', '#1-----3#', '--------#', '#-------#', '#-------#', '#4-----2#', '#########'])),
      /border cell \(0,2\)/,
    ],
    [
      'a missing spawn',
      config(broken(['#########', '#1-----3#', '#-------#', '#-------#', '#-------#', '#------2#', '#########'])),
      /spawn 4 is missing/,
    ],
    [
      'a spawn written twice',
      config(broken(['#########', '#1-----3#', '#---1---#', '#-------#', '#-------#', '#4-----2#', '#########'])),
      /spawn 1 appears twice/,
    ],
    [
      'an unknown character',
      config(broken(['#########', '#1-----3#', '#---x---#', '#-------#', '#-------#', '#4-----2#', '#########'])),
      /unknown character 'x'/,
    ],
    [
      'a grid smaller than 7x7',
      config(broken(['######', '#1--3#', '#----#', '#----#', '#4--2#', '######'])),
      /too small/,
    ],
    // "`GameState` is plain JSON-serialisable data": these would put NaN, Infinity or undefined into it.
    ['a seed that is not a number', config(OPEN, { seed: Number.NaN }), /seed/i],
    ['an infinite seed', config(OPEN, { seed: Number.POSITIVE_INFINITY }), /seed/i],
    ['an infinite round length', config(OPEN, { roundSeconds: Number.POSITIVE_INFINITY }), /round length/i],
    ['a seat that is not a number', config(OPEN, { players: [{ slot: 0 }, { slot: Number.NaN }] }), /slot NaN/],
    ['a missing seat', config(OPEN, { players: [{ slot: 0 }, {} as { slot: number }] }), /slot undefined/],
  ];
  for (const [name, cfg, message] of cases) {
    it(`rejects ${name}`, () => {
      expect(() => createGame(cfg)).toThrow(message);
    });
  }

  it('current behaviour: a round length that is not a number means no time limit', () => {
    const s = createGame(config(OPEN, { roundSeconds: Number.NaN }));
    expect([s.roundTicks, s.collapse.totalRings]).toEqual([0, 0]);
  });

  it('current behaviour: a seat outside 0-3 is accepted and kept as given', () => {
    const s = createGame(config(OPEN, { players: [{ slot: 0 }, { slot: 4 }] }));
    expect(s.players.map((p) => p.slot)).toEqual([0, 4]);
  });

  it('accepts any integer seed, including zero, negative and large ones', () => {
    for (const seed of [0, -1, -123456789, 2 ** 31, 2 ** 32 - 1, Number.MAX_SAFE_INTEGER]) {
      const s = createGame(config(ARENAS[0]!, { seed }));
      expect(s.seed).toBe(seed);
      expect(jsonRoundTrip(s)).toEqual(s);
    }
  });
});

describe('creation · round state', () => {
  it('starts on tick 0, playing, with an empty field and the clock of the round', () => {
    const s = newGame(FIELD, { seed: 77, roundSeconds: 90 });
    expect(s).toMatchObject({
      arenaId: FIELD.id,
      theme: FIELD.theme,
      cols: FIELD.cols,
      rows: FIELD.rows,
      seed: 77,
      roundTicks: secondsToTicks(90),
      tick: 0,
      phase: 'playing',
      endTicks: 0,
      winner: null,
      bombs: [],
      flames: [],
      burning: [],
      pickups: [],
      events: [],
      collapse: { totalRings: 3, collapsedRings: 0, warningRing: -1, warningTicks: 0 },
    });
    expect(s.grid).toHaveLength(FIELD.cols * FIELD.rows);
    expect(s.loot).toHaveLength(FIELD.cols * FIELD.rows);
    expect(Number.isInteger(s.nextId)).toBe(true);
    expect(Number.isInteger(s.rng) && s.rng >= 0 && s.rng < 2 ** 32).toBe(true);
    expect(jsonRoundTrip(s)).toEqual(s);
  });

  it('roundSeconds 0 (or less) means no time limit', () => {
    for (const roundSeconds of [0, -5]) {
      const s = newGame(FIELD, { roundSeconds });
      expect(s.roundTicks).toBe(0);
      expect(s.collapse.totalRings).toBe(0);
    }
  });
});

describe('creation · layout', () => {
  it("'#' is a wall, '-' stays free and '+' always gets a crate, whatever the density", () => {
    const def = arena(['#########', '#1-+-..3#', '#-...#..#', '#..+..-.#', '#.-.#...#', '#4.....2#', '#########']);
    for (const crateDensity of [0, 0.5, 1]) {
      for (let seed = 1; seed <= 10; seed++) {
        const s = newGame(def, { seed, crateDensity });
        def.layout.forEach((row, cy) => {
          [...row].forEach((ch, cx) => {
            const value = cellAt(s, cx, cy);
            if (ch === '#') expect(value).toBe(CELL.Wall);
            if (ch === '-' || '1234'.includes(ch)) expect(value).toBe(CELL.Empty);
            if (ch === '+') expect(value).toBe(CELL.Crate);
            if (ch === '.' && !spawnArea(def).has(`${cx},${cy}`)) {
              if (crateDensity === 0) expect(value).toBe(CELL.Empty);
              if (crateDensity === 1) expect(value).toBe(CELL.Crate);
            }
          });
        });
      }
    }
  });

  it('current behaviour: a fixed crate next to a spawn is left out (the spawn rule wins)', () => {
    const s = newGame(
      arena(['#########', '#1+---3-#', '#+------#', '#-------#', '#-------#', '#4-----2#', '#########']),
    );
    expect([cellAt(s, 2, 1), cellAt(s, 1, 2)]).toEqual([CELL.Empty, CELL.Empty]);
  });

  it('the spawn cells and their orthogonal neighbours never get a crate, used or not, even at density 1', () => {
    for (const def of ARENAS) {
      const area = [...spawnArea(def)].map((k) => k.split(',').map(Number) as [number, number]);
      for (let seed = 1; seed <= 20; seed++) {
        const s = newGame(def, { seed, crateDensity: 1, players: 2 });
        for (const [cx, cy] of area) expect(cellAt(s, cx, cy), `${def.id} ${cx},${cy}`).not.toBe(CELL.Crate);
      }
    }
  });

  it("the optional cells ('.') get a crate with probability crateDensity", () => {
    const SEEDS = 150;
    for (const def of ARENAS) {
      for (const density of [def.crateDensity, 0.3]) {
        const cells = cellsWith(def, '.');
        let crates = 0;
        for (let seed = 1; seed <= SEEDS; seed++) {
          const s = newGame(def, { seed, crateDensity: density });
          for (const c of cells) if (cellAt(s, c.cx, c.cy) === CELL.Crate) crates += 1;
        }
        expect(crates / (cells.length * SEEDS), `${def.id} at ${density}`).toBeCloseTo(density, 1);
        expect(Math.abs(crates / (cells.length * SEEDS) - density), `${def.id} at ${density}`).toBeLessThan(0.02);
      }
    }
  });
});

describe('creation · loot', () => {
  const SEEDS = 120;

  function tally(): { crates: number; hidden: number; kinds: Record<PickupKind, number>; misplaced: number } {
    const kinds = Object.fromEntries(PICKUP_KINDS.map((k) => [k, 0])) as Record<PickupKind, number>;
    let crates = 0;
    let hidden = 0;
    let misplaced = 0;
    for (const def of ARENAS) {
      for (let seed = 1; seed <= SEEDS; seed++) {
        const s = newGame(def, { seed });
        s.grid.forEach((value, i) => {
          if (value === CELL.Crate) crates += 1;
          const kind = s.loot[i];
          if (kind === null || kind === undefined) return;
          hidden += 1;
          kinds[kind] += 1;
          if (value !== CELL.Crate) misplaced += 1;
        });
      }
    }
    return { crates, hidden, kinds, misplaced };
  }

  const stats = tally();

  it('hides pickups only under crates', () => {
    expect(stats.misplaced).toBe(0);
  });

  it(`about LOOT.crateShare (${LOOT.crateShare}) of the crates hide a pickup`, () => {
    expect(Math.abs(stats.hidden / stats.crates - LOOT.crateShare)).toBeLessThan(0.01);
  });

  it('the hidden kinds follow LOOT.weights', () => {
    const total = PICKUP_KINDS.reduce((sum, k) => sum + LOOT.weights[k], 0);
    for (const kind of PICKUP_KINDS) {
      const share = stats.kinds[kind] / stats.hidden;
      expect(Math.abs(share - LOOT.weights[kind] / total), `${kind}: ${share.toFixed(4)}`).toBeLessThan(0.015);
    }
  });

  it('loot: false hides nothing', () => {
    for (const def of ARENAS) {
      const s = newGame(def, { seed: 5, loot: false });
      expect(s.grid.includes(CELL.Crate)).toBe(true);
      expect(s.loot.every((k) => k === null)).toBe(true);
    }
  });
});

describe('creation · seeds', () => {
  it('the same seed gives the same state; the number of players does not change crates and loot', () => {
    for (const def of ARENAS) {
      expect(newGame(def, { seed: 1234, roundSeconds: 120 })).toEqual(newGame(def, { seed: 1234, roundSeconds: 120 }));
      const two = newGame(def, { seed: 99, players: 2 });
      const four = newGame(def, { seed: 99, players: 4 });
      expect(four.grid).toEqual(two.grid);
      expect(four.loot).toEqual(two.loot);
    }
  });

  it('different seeds give different layouts', () => {
    for (const def of ARENAS) {
      const layouts = new Set<string>();
      for (let seed = 1; seed <= 30; seed++) {
        const s = newGame(def, { seed });
        layouts.add(JSON.stringify([s.grid, s.loot]));
      }
      expect(layouts.size, def.id).toBe(30);
    }
  });
});
