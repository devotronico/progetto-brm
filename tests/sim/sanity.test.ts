import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/config';
import { ARENAS, parseArena } from '../../src/sim/arenas';
import { bombAtCell, createGame, flameAtCell, getCell, hashState, stepGame } from '../../src/sim/game';
import { CELL, DIR, type ArenaDef, type GameState, type PlayerInput } from '../../src/sim/types';

/** Open 9x7 test arena: no crates, spawns in the corners. */
const OPEN: ArenaDef = {
  id: 'test-open',
  name: 'Test',
  blurb: '',
  theme: 'piazza',
  cols: 9,
  rows: 7,
  crateDensity: 0,
  layout: [
    '#########',
    '#1-----3#',
    '#-------#',
    '#-------#',
    '#-------#',
    '#4-----2#',
    '#########',
  ],
};

function run(state: GameState, ticks: number, inputs: (PlayerInput | null)[] = []): void {
  for (let i = 0; i < ticks; i++) stepGame(state, inputs);
}

describe('sim sanity', () => {
  it('every built-in arena parses', () => {
    for (const arena of ARENAS) expect(() => parseArena(arena)).not.toThrow();
  });

  it('walks at base speed and stops at walls', () => {
    const s = createGame({ arena: OPEN, players: [{ slot: 0 }, { slot: 1 }], seed: 1, roundSeconds: 0 });
    run(s, 60, [{ move: DIR.Right, bomb: false }]);
    expect(s.players[0]!.x).toBeCloseTo(1 + SIM.baseSpeed, 5);
    run(s, 600, [{ move: DIR.Right, bomb: false }]);
    expect(s.players[0]!.x).toBe(7);
    expect(s.players[0]!.y).toBe(1);
  });

  it('a charge explodes after the fuse and kills whoever stands in the blast', () => {
    const s = createGame({ arena: OPEN, players: [{ slot: 0 }, { slot: 1 }], seed: 1, roundSeconds: 0 });
    stepGame(s, [{ move: null, bomb: true }]);
    expect(bombAtCell(s, 1, 1)).not.toBeNull();
    expect(s.players[0]!.activeBombs).toBe(1);
    run(s, SIM.bombFuseTicks - 1);
    expect(bombAtCell(s, 1, 1)).not.toBeNull();
    stepGame(s, []);
    expect(bombAtCell(s, 1, 1)).toBeNull();
    expect(flameAtCell(s, 1, 1)).not.toBeNull();
    expect(flameAtCell(s, 3, 1)).not.toBeNull();
    expect(flameAtCell(s, 4, 1)).toBeNull();
    expect(s.players[0]!.alive).toBe(false);
    expect(s.players[1]!.alive).toBe(true);
    expect(s.phase).toBe('ending');
    run(s, SIM.roundEndTicks);
    expect(s.phase).toBe('over');
    expect(s.winner).toBe(1);
  });

  it('walking away around a corner saves the player', () => {
    const s = createGame({ arena: OPEN, players: [{ slot: 0 }, { slot: 1 }], seed: 1, roundSeconds: 0 });
    stepGame(s, [{ move: null, bomb: true }]);
    run(s, 40, [{ move: DIR.Right, bomb: false }]);
    run(s, 40, [{ move: DIR.Down, bomb: false }]);
    run(s, SIM.bombFuseTicks, []);
    expect(s.players[0]!.alive).toBe(true);
    expect(s.players[0]!.activeBombs).toBe(0);
  });

  it('crates burn away and the same seed reproduces the same round', () => {
    const make = () => createGame({ arena: ARENAS[0]!, players: [{ slot: 0 }, { slot: 1 }], seed: 42, roundSeconds: 60 });
    const a = make();
    const b = make();
    expect(hashState(a)).toBe(hashState(b));
    expect(a.grid.some((c) => c === CELL.Crate)).toBe(true);
    const script = (t: number): PlayerInput[] => [
      { move: ((t >> 5) % 4) as 0 | 1 | 2 | 3, bomb: t % 97 === 0 },
      { move: ((t >> 4) % 4) as 0 | 1 | 2 | 3, bomb: t % 131 === 0 },
    ];
    for (let t = 0; t < 2000; t++) {
      stepGame(a, script(t));
      stepGame(b, script(t));
    }
    expect(hashState(a)).toBe(hashState(b));
    expect(getCell(a, 0, 0)).toBe(CELL.Wall);
  });
});
