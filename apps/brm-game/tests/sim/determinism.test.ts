/**
 * DETERMINISM (see the header of src/sim/types.ts):
 *   "The sim is pure TypeScript: no DOM, no three.js, no timers, no Math.random().
 *    `stepGame(state, inputs)` advances the round by exactly one tick (see config.ts)
 *    and the same seed + the same inputs always produce the same round.
 *    `GameState` is plain JSON-serialisable data."
 */
import { describe, expect, it, vi } from 'vitest';
import { ARENAS } from '../../src/sim/arenas';
import { cloneState, createGame, hashState, stepGame } from '../../src/sim/game';
import { CELL, DIR, type ArenaDef, type GameState, type PlayerInput } from '../../src/sim/types';
import {
  FIELD,
  dropPickup,
  jsonRoundTrip,
  newGame,
  randomPilot,
  setCrate,
  stageCharge,
  stageFlame,
  testRandom,
} from './helpers';

/** Seeded random pilots for `count` players: the same seed gives the same stream of inputs. */
function pilots(seed: number, count: number): () => PlayerInput[] {
  const drivers = Array.from({ length: count }, (_, i) =>
    randomPilot(testRandom(seed * 31 + i), { bombChance: 0.05, turnChance: 0.08 }),
  );
  return () => drivers.map((drive) => drive());
}

/** Four kicking players with spare charges, sudden death after two seconds. */
function lively(arena: ArenaDef, seed: number): GameState {
  const s = newGame(arena, { players: 4, seed, roundSeconds: 2 });
  for (const p of s.players) {
    p.kick = true;
    p.maxBombs = 3;
  }
  return s;
}

/** Keeps everybody alive against blasts for the first `until` ticks (falls still kill). */
function shelter(s: GameState, until: number): void {
  if (s.tick < until) for (const p of s.players) p.invulnTicks = 2;
}

describe('determinism · same seed, same inputs, same round', () => {
  for (const arena of ARENAS) {
    it(`gives the same hashState at every tick on ${arena.id}`, () => {
      const a = lively(arena, 11);
      const b = lively(arena, 11);
      const inputsA = pilots(5, 4);
      const inputsB = pilots(5, 4);
      const mismatches: number[] = [];
      while (a.phase !== 'over' && a.tick < 1500) {
        shelter(a, 900);
        shelter(b, 900);
        const ea = JSON.stringify(stepGame(a, inputsA()));
        const eb = JSON.stringify(stepGame(b, inputsB()));
        if (ea !== eb || hashState(a) !== hashState(b)) mismatches.push(a.tick);
      }
      expect(mismatches).toEqual([]);
      expect(a.tick).toBeGreaterThan(300);
      expect(b).toEqual(a);
    });
  }

  it('different seeds give different rounds', () => {
    const hashes = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) hashes.add(hashState(lively(ARENAS[0]!, seed)));
    expect(hashes.size).toBe(10);
  });

  it('never calls Math.random, Date.now or performance.now', () => {
    const random = vi.spyOn(Math, 'random');
    const date = vi.spyOn(Date, 'now');
    const perf = vi.spyOn(performance, 'now');
    try {
      const s = lively(ARENAS[2]!, 3);
      const inputs = pilots(8, 4);
      for (let t = 0; t < 900 && s.phase !== 'over'; t++) stepGame(s, inputs());
      expect(random).not.toHaveBeenCalled();
      expect(date).not.toHaveBeenCalled();
      expect(perf).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
      date.mockRestore();
      perf.mockRestore();
    }
  });
});

describe('determinism · copies', () => {
  for (const arena of ARENAS) {
    it(`a JSON round trip (and a cloneState copy) in the middle of a round continue identically on ${arena.id}`, () => {
      const a = lively(arena, 23);
      const inputs = pilots(9, 4);
      for (let t = 0; t < 300; t++) {
        shelter(a, 700);
        stepGame(a, inputs());
      }
      const viaJson = jsonRoundTrip(a);
      const viaClone = cloneState(a);
      expect(viaJson).toEqual(a);
      expect(hashState(viaJson)).toBe(hashState(a));

      const mismatches: number[] = [];
      while (a.phase !== 'over' && a.tick < 1500) {
        const input = inputs();
        for (const s of [a, viaJson, viaClone]) shelter(s, 700);
        const ea = JSON.stringify(stepGame(a, input));
        const ej = JSON.stringify(stepGame(viaJson, input));
        const ec = JSON.stringify(stepGame(viaClone, input));
        if (ea !== ej || ea !== ec) mismatches.push(a.tick);
        else if (a.tick % 16 === 0 && (hashState(viaJson) !== hashState(a) || hashState(viaClone) !== hashState(a))) {
          mismatches.push(a.tick);
        }
      }
      expect(mismatches).toEqual([]);
      expect(viaJson).toEqual(a);
      expect(viaClone).toEqual(a);
    });
  }

  it('cloneState gives an independent deep copy', () => {
    const a = lively(ARENAS[0]!, 4);
    const inputs = pilots(4, 4);
    for (let t = 0; t < 200; t++) stepGame(a, inputs());
    const frozen = hashState(a);
    const copy = cloneState(a);
    expect(copy).toEqual(a);
    expect(copy).not.toBe(a);

    copy.players[0]!.x += 0.5;
    copy.grid[copy.cols + 1] = CELL.Pit;
    copy.collapse.warningRing = 1;
    copy.bombs.push({ ...stageCharge(copy, 1, 3, 3) });
    for (let t = 0; t < 60; t++) stepGame(copy, [{ move: DIR.Down, bomb: true }]);
    expect(hashState(a)).toBe(frozen);

    const copyHash = hashState(copy);
    for (let t = 0; t < 60; t++) stepGame(a, inputs());
    expect(hashState(copy)).toBe(copyHash);
  });
});

describe('determinism · hashState', () => {
  /** A state with something in every list: charges (one sliding), flames, a burning crate, a pickup, loot. */
  function busy(): GameState {
    const s = newGame(FIELD, { roundSeconds: 2 });
    stageCharge(s, 0, 3, 3);
    const sliding = stageCharge(s, 1, 6, 5);
    sliding.slideDir = DIR.Right;
    sliding.passThrough = [1];
    stageFlame(s, 4, 4, 0, 10);
    setCrate(s, 8, 8, 'range');
    setCrate(s, 9, 8);
    s.burning.push({ cx: 9, cy: 8, timer: 12 });
    dropPickup(s, 'shield', 2, 7);
    s.players[1]!.killedBy = 0;
    s.players[1]!.deathCause = 'blast';
    return s;
  }

  /** Every leaf of the state outside `events`, as a path of keys. */
  function leaves(value: unknown, path: (string | number)[] = []): (string | number)[][] {
    if (Array.isArray(value)) {
      const out = value.flatMap((v, i) => leaves(v, [...path, i]));
      return value.every((v) => typeof v === 'number') ? [...out, [...path, 'length']] : out;
    }
    if (value !== null && typeof value === 'object') {
      return Object.entries(value).flatMap(([k, v]) =>
        path.length === 0 && k === 'events' ? [] : leaves(v, [...path, k]),
      );
    }
    return [path];
  }

  function changed(value: unknown): unknown {
    if (typeof value === 'number') return value + 0.5;
    if (typeof value === 'boolean') return !value;
    if (typeof value === 'string') return `${value}!`;
    return 7;
  }

  it('changes when any field of the state changes (events aside)', () => {
    const s = busy();
    const base = hashState(s);
    const paths = leaves(s);
    expect(paths.length).toBeGreaterThan(2 * s.grid.length);
    const blind: string[] = [];
    for (const path of paths) {
      const copy = jsonRoundTrip(s) as unknown as Record<string | number, unknown>;
      let holder = copy;
      for (const key of path.slice(0, -1)) holder = holder[key] as Record<string | number, unknown>;
      const last = path[path.length - 1]!;
      if (last === 'length') (holder as unknown as number[]).push(1);
      else holder[last] = changed(holder[last]);
      if (hashState(copy as unknown as GameState) === base) blind.push(path.join('.'));
    }
    expect(blind).toEqual([]);
  });

  it('ignores the events of the latest step, and is a pure function of the state', () => {
    const s = busy();
    const base = hashState(s);
    expect(hashState(s)).toBe(base);
    s.events = [{ type: 'suddenDeathStarted' }];
    expect(hashState(s)).toBe(base);
    expect(hashState(jsonRoundTrip(s))).toBe(base);
    expect(hashState(cloneState(s))).toBe(base);
  });

  it('two separately created rounds with the same config hash the same', () => {
    for (const arena of ARENAS) {
      const config = { arena, players: [{ slot: 0 }, { slot: 1 }, { slot: 2 }], seed: 2024, roundSeconds: 90 };
      expect(hashState(createGame(config))).toBe(hashState(createGame(config)));
    }
  });
});
