/**
 * The blast forecast of the CPU players (src/sim/bot-forecast.ts) around a
 * robot's mine: its circle is kept off for as long as it lies there, and its
 * blast is expected down its cross as soon as another automaton could walk into
 * that circle, or right after a flame that sets it off.
 */
import { describe, expect, it } from 'vitest';
import { ENEMY, SIM, TICK_RATE } from '../../src/config';
import { BlastForecast, type ForecastView } from '../../src/sim/bot-forecast';
import { NO_OWNER, type BombState, type GameState } from '../../src/sim/types';
import { FIELD, newGame, stageFlame, teleport } from '../sim/helpers';

const VIEW: ForecastView = { viewer: 0, reactionTicks: 0, chainBlindness: 0, salt: 0, collapseLead: 0 };

/** FIELD with a robot's mine on (6, 5), the viewer in a corner and player 1 at (x, y). */
function field(x: number, y: number, placedAgo = 100): { state: GameState; mine: BombState } {
  const state = newGame(FIELD, { players: 2 });
  teleport(state, 0, 1, 1);
  teleport(state, 1, x, y);
  const mine: BombState = {
    id: state.nextId++,
    owner: NO_OWNER,
    x: 6,
    y: 5,
    slideDir: null,
    timer: SIM.bombFuseTicks,
    fuseTicks: SIM.bombFuseTicks,
    placedTick: state.tick - placedAgo,
    range: ENEMY.robot.mineRange,
    pierce: false,
    passThrough: [],
    mine: true,
  };
  state.bombs.push(mine);
  return { state, mine };
}

function forecast(state: GameState): BlastForecast {
  const f = new BlastForecast(state.cols * state.rows);
  f.build(state, VIEW, null, null);
  return f;
}

const cell = (state: GameState, cx: number, cy: number): number => cy * state.cols + cx;

describe("bot forecast · a robot's mine", () => {
  it('keeps its circle off for good, the eight cells around included', () => {
    const { state } = field(11, 9);
    const f = forecast(state);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) expect(f.firstThreat(cell(state, 6 + dx, 5 + dy))).toBe(0);
    }
    // Two cells away it is clear: nobody is about to set it off.
    expect(f.isThreatened(cell(state, 8, 5))).toBe(false);
    expect(f.isThreatened(cell(state, 6, 2))).toBe(false);
  });

  it('expects its blast down its cross once another automaton could walk into the circle', () => {
    const { state } = field(10, 5);
    const f = forecast(state);
    const at = Math.ceil(((4 - ENEMY.robot.mineRadius) * TICK_RATE) / SIM.baseSpeed);
    for (const [cx, cy] of [
      [6, 1],
      [6, 9],
      [1, 5],
      [9, 5],
    ] as const) {
      expect(f.firstThreat(cell(state, cx, cy))).toBe(at);
    }
    expect(f.isThreatened(cell(state, 7, 2))).toBe(false);
  });

  it('expects it right after a flame lit on it after it was left, not after the one that left it', () => {
    const old = field(11, 9, 0).state;
    stageFlame(old, 6, 5, 1, SIM.flameTicks - 1);
    expect(forecast(old).isThreatened(cell(old, 6, 2))).toBe(false);

    const newer = field(11, 9, 5).state;
    stageFlame(newer, 6, 5, 1, SIM.flameTicks - 1);
    expect(forecast(newer).firstThreat(cell(newer, 6, 2))).toBe(SIM.chainTicks);
  });
});
