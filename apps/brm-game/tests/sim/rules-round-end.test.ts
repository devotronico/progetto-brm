/**
 * RULES · ROUND END (see the header of src/sim/types.ts):
 *   "While 'playing': as soon as the number of living players is
 *    ≤ min(1, players.length - 1), phase becomes 'ending' for SIM.roundEndTicks
 *    ticks, during which the simulation keeps running. Then phase = 'over' and
 *    the winner is the only living player — or null (draw) if nobody is left."
 *   "If the round is still 'playing' SIM.standoffTicks after the last ring's
 *    turn (tick ≥ roundTicks + totalRings·ringInterval + standoffTicks) it ends
 *    immediately as a draw."
 *   "Once phase === 'over', stepGame does nothing and returns an empty list."
 */
import { describe, expect, it } from 'vitest';
import { SIM, secondsToTicks } from '../../src/config';
import { hashState, stepGame } from '../../src/sim/game';
import { DIR, type GameState } from '../../src/sim/types';
import {
  BOMB,
  FIELD,
  OPEN,
  eventsOf,
  go,
  newGame,
  only,
  player,
  run,
  runTo,
  stageCharge,
  stageFlame,
  step,
  teleport,
  theEvent,
  type Logged,
} from './helpers';

const END = SIM.roundEndTicks;

/** Lights a flame (owned by `owner`) under player `victim`: it dies on the next step. */
function doom(s: GameState, victim: number, owner: number): void {
  const p = player(s, victim);
  stageFlame(s, Math.round(p.x), Math.round(p.y), owner);
}

function roundEndEvents(log: readonly Logged[]): Logged[] {
  return log.filter((e) => e.type === 'roundEnding' || e.type === 'roundOver');
}

/** FIELD with a one-second limit, both players inside the safe area left by the 3 rings. */
function standoffRound(players = 2): { s: GameState; standoff: number } {
  const s = newGame(FIELD, { players, roundSeconds: 1 });
  teleport(s, 0, 5, 5);
  if (players > 1) teleport(s, 1, 7, 5);
  const rings = 3; // 11x9 interior: 9 - 2·3 = 3 = SIM.minSafeSize
  return { s, standoff: secondsToTicks(1) + rings * SIM.ringIntervalTicks + SIM.standoffTicks };
}

describe('round end · last one standing', () => {
  it("turns to 'ending' on the tick of the death and to 'over' roundEndTicks ticks later, with the survivor as winner", () => {
    const s = newGame(OPEN);
    doom(s, 1, 0);

    const first = step(s);
    expect(first.map((e) => e.type)).toEqual(['playerDied', 'roundEnding']);
    expect([s.phase, s.endTicks, s.winner]).toEqual(['ending', END, null]);

    for (let k = 1; k < END; k++) {
      expect(step(s)).toEqual([]);
      expect([s.phase, s.endTicks]).toEqual(['ending', END - k]);
    }
    expect(step(s)).toEqual([{ type: 'roundOver', tick: 1 + END, winner: 0 }]);
    expect([s.phase, s.winner]).toEqual(['over', 0]);
  });

  it('the simulation keeps running during the grace period', () => {
    const s = newGame(OPEN);
    stageCharge(s, 1, 4, 4, { timer: 30, range: 1 });
    doom(s, 1, 0);
    step(s);
    const log = run(s, 40, only(0, go(DIR.Right)));
    expect(s.phase).toBe('ending');
    expect(player(s, 0).x).toBeGreaterThan(3);
    expect(theEvent(log, 'explosion')).toMatchObject({ tick: 30, cx: 4, cy: 4 });
  });

  it('the would-be winner dying during the grace period makes it a draw', () => {
    const s = newGame(OPEN);
    doom(s, 1, 0);
    const log = run(s, 40);
    doom(s, 0, 1);
    log.push(...runTo(s, 1 + END));
    expect(roundEndEvents(log)).toEqual([
      { type: 'roundEnding', tick: 1 },
      { type: 'roundOver', tick: 1 + END, winner: null },
    ]);
    expect([s.phase, s.winner]).toEqual(['over', null]);
  });

  it('a death on the very tick the grace period runs out still counts (damage comes before the round-end bookkeeping)', () => {
    const s = newGame(OPEN);
    doom(s, 1, 0);
    runTo(s, END);
    doom(s, 0, 0);
    expect(step(s).map((e) => e.type)).toEqual(['playerDied', 'roundOver']);
    expect(s.winner).toBeNull();
  });

  it('a collapse during the grace period can also take the would-be winner: draw', () => {
    const s = newGame(OPEN, { roundSeconds: 1 });
    const collapse = secondsToTicks(1) + SIM.ringWarningTicks;
    teleport(s, 0, 1, 3); // ring 0
    teleport(s, 1, 4, 3);
    runTo(s, collapse - 50);
    doom(s, 1, 0);
    const log = runTo(s, collapse - 50 + 1 + END);
    expect(eventsOf(log, 'playerDied').map((e) => [e.tick, e.player, e.cause])).toEqual([
      [collapse - 49, 1, 'blast'],
      [collapse, 0, 'fall'],
    ]);
    expect([s.phase, s.winner]).toEqual(['over', null]);
  });
});

describe('round end · draws', () => {
  for (const players of [2, 3, 4]) {
    it(`all ${players} players dying on the same tick is a draw`, () => {
      const s = newGame(OPEN, { players });
      for (let i = 0; i < players; i++) doom(s, i, i);
      const log = runTo(s, 1 + END);
      expect(eventsOf(log, 'playerDied').map((e) => e.tick)).toEqual(new Array(players).fill(1));
      expect(roundEndEvents(log)).toEqual([
        { type: 'roundEnding', tick: 1 },
        { type: 'roundOver', tick: 1 + END, winner: null },
      ]);
      expect(s.winner).toBeNull();
    });
  }

  it('the standoff: still playing standoffTicks after the last ring had its turn, the round is over at once, as a draw', () => {
    const { s, standoff } = standoffRound();
    const log = runTo(s, standoff - 1);
    expect(s.phase).toBe('playing');
    expect(roundEndEvents(log)).toEqual([]);
    expect(step(s)).toEqual([{ type: 'roundOver', tick: standoff, winner: null }]);
    expect([s.phase, s.winner]).toEqual(['over', null]);
    expect(s.players.every((p) => p.alive)).toBe(true);
  });

  it("current behaviour: a last death on the standoff tick ends the round normally ('ending', then a winner)", () => {
    const { s, standoff } = standoffRound();
    runTo(s, standoff - 1);
    doom(s, 1, 0);
    expect(step(s).map((e) => e.type)).toEqual(['playerDied', 'roundEnding']);
    expect(s.phase).toBe('ending');
    expect(runTo(s, standoff + END)).toEqual([{ type: 'roundOver', tick: standoff + END, winner: 0 }]);
  });

  it('a round without a time limit has no standoff', () => {
    const s = newGame(FIELD);
    teleport(s, 0, 5, 5);
    teleport(s, 1, 7, 5);
    const { standoff } = standoffRound();
    expect(run(s, standoff + 10)).toEqual([]);
    expect(s.phase).toBe('playing');
  });
});

describe('round end · kills and the winner', () => {
  it('the flame owner is credited with the kill that ends the round and wins it', () => {
    const s = newGame(OPEN);
    stageCharge(s, 0, 6, 5, { timer: 1 });
    const log = runTo(s, 1 + END);
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 1, cause: 'blast', killedBy: 0 });
    expect(s.players.map((p) => p.kills)).toEqual([1, 0]);
    expect(s.winner).toBe(0);
  });

  it('a self-kill credits nobody and hands the round to the other player', () => {
    const s = newGame(OPEN);
    stageCharge(s, 1, 6, 5, { timer: 1 });
    const log = runTo(s, 1 + END);
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 1, cause: 'blast', killedBy: 1 });
    expect(s.players.map((p) => p.kills)).toEqual([0, 0]);
    expect(s.winner).toBe(0);
  });

  it('a fall credits nobody', () => {
    const s = newGame(OPEN, { roundSeconds: 1 });
    teleport(s, 0, 4, 3);
    teleport(s, 1, 1, 3);
    const collapse = secondsToTicks(1) + SIM.ringWarningTicks;
    const log = runTo(s, collapse + END);
    expect(theEvent(log, 'playerDied')).toMatchObject({ tick: collapse, player: 1, cause: 'fall', killedBy: null });
    expect(s.players.map((p) => p.kills)).toEqual([0, 0]);
    expect(s.winner).toBe(0);
  });

  it('with three players the round goes on after the first death and ends with the second', () => {
    const s = newGame(OPEN, { players: 3 });
    doom(s, 2, 0);
    const log = run(s, 20);
    expect(s.phase).toBe('playing');
    doom(s, 0, 1);
    log.push(...runTo(s, 21 + END));
    expect(roundEndEvents(log)).toEqual([
      { type: 'roundEnding', tick: 21 },
      { type: 'roundOver', tick: 21 + END, winner: 1 },
    ]);
    expect(s.players.map((p) => p.kills)).toEqual([1, 1, 0]);
  });
});

describe("round end · 'over' is final", () => {
  it('roundEnding and roundOver fire exactly once, and stepping after the end changes nothing and emits nothing', () => {
    const s = newGame(OPEN, { roundSeconds: 1 });
    doom(s, 1, 0);
    const log = runTo(s, 1 + END);
    doom(s, 0, 1);
    const hash = hashState(s);
    const tick = s.tick;
    for (let i = 0; i < 2 * SIM.ringIntervalTicks; i++) {
      const out = stepGame(s, [go(DIR.Right, DIR.Down, true), BOMB]);
      expect(out).toEqual([]);
      expect(s.events).toEqual([]);
    }
    expect(hashState(s)).toBe(hash);
    expect(s.tick).toBe(tick);
    expect([s.phase, s.winner]).toEqual(['over', 0]);
    expect(eventsOf(log, 'roundEnding')).toHaveLength(1);
    expect(eventsOf(log, 'roundOver')).toHaveLength(1);
  });

  it('after a standoff too', () => {
    const { s, standoff } = standoffRound();
    runTo(s, standoff);
    const hash = hashState(s);
    expect(run(s, 50, [go(DIR.Left, null, true), BOMB])).toEqual([]);
    expect(hashState(s)).toBe(hash);
  });
});

describe('round end · one or two players', () => {
  it('a single-player round goes on while the player lives; its death ends it as a draw', () => {
    const s = newGame(OPEN, { players: 1 });
    expect(run(s, 600)).toEqual([]);
    expect(s.phase).toBe('playing');
    doom(s, 0, 0);
    const log = run(s, 1 + END);
    expect(roundEndEvents(log)).toEqual([
      { type: 'roundEnding', tick: 601 },
      { type: 'roundOver', tick: 601 + END, winner: null },
    ]);
  });

  it('a single-player round with a time limit ends with the standoff draw', () => {
    const { s, standoff } = standoffRound(1);
    runTo(s, standoff - 1);
    expect(s.phase).toBe('playing');
    expect(step(s)).toEqual([{ type: 'roundOver', tick: standoff, winner: null }]);
  });

  it('a two-player round ends as soon as one of them is down', () => {
    const s = newGame(OPEN, { players: 2 });
    doom(s, 0, 1);
    expect(step(s).map((e) => e.type)).toEqual(['playerDied', 'roundEnding']);
    runTo(s, 1 + END);
    expect(s.winner).toBe(1);
  });
});
