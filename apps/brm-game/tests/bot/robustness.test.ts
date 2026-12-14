/**
 * Properties of the CPU controller that must hold in any state a round can
 * reach: it never throws, stays silent when it has nothing to steer, gives the
 * same answers for the same round, and never writes into the state it reads.
 */
import { describe, expect, it } from 'vitest';
import type { BotDifficulty } from '../../src/contracts';
import { ARENAS } from '../../src/sim/arenas';
import { createBot } from '../../src/sim/bot';
import { createGame, stepGame } from '../../src/sim/game';
import { NO_INPUT, type GameState, type PlayerInput } from '../../src/sim/types';
import { FIELD, newGame, player } from '../sim/helpers';
import { playRound, randomPilot, roundConfig, type Seat } from './harness';

const DIFFICULTIES: readonly BotDifficulty[] = ['easy', 'normal', 'hard'];

function validInput(input: PlayerInput): boolean {
  const dir = (d: unknown): boolean => d === null || d === undefined || d === 0 || d === 1 || d === 2 || d === 3;
  return dir(input.move) && dir(input.alt) && typeof input.bomb === 'boolean';
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}

describe('the CPU controller', () => {
  it('answers every state of rounds against random pilots, sudden death included, on every arena', () => {
    ARENAS.forEach((arena, i) => {
      // Every difficulty sits in every seat over the six rounds; seat 3 is a random pilot.
      const seats: Seat[] = [DIFFICULTIES[i % 3]!, DIFFICULTIES[(i + 1) % 3]!, DIFFICULTIES[(i + 2) % 3]!, 'random'];
      let bad = 0;
      const report = playRound(arena, seats, 900 + i, {
        roundSeconds: 6,
        afterTick: (_state, inputs) => {
          for (let s = 0; s < 3; s++) if (inputs[s] && !validInput(inputs[s]!)) bad += 1;
        },
      });
      expect(bad).toBe(0);
      expect(report.ticks).toBeGreaterThan(0);
    });
  });

  it('keeps answering when every other seat is a random pilot laying charges everywhere', () => {
    for (const difficulty of DIFFICULTIES) {
      const state = createGame(roundConfig(ARENAS[3]!, ['random', 'random', 'random', 'random'], 31, 5));
      const bot = createBot(0, difficulty, 5);
      const pilots = [1, 2, 3].map((i) => randomPilot(70 + i));
      const inputs: (PlayerInput | null)[] = [null, null, null, null];
      while (state.phase !== 'over' && state.tick < 3000) {
        inputs[0] = bot.update(state);
        expect(validInput(inputs[0])).toBe(true);
        for (let i = 1; i < 4; i++) inputs[i] = pilots[i - 1]!.update(state);
        stepGame(state, inputs);
      }
    }
  });

  it.each(DIFFICULTIES)(
    'stays neutral when its player is dead or missing, or the round is not under way (%s)',
    (difficulty) => {
      const state = newGame(FIELD, { players: 2 });
      const bot = createBot(0, difficulty, 3);
      bot.update(state);

      expect(createBot(3, difficulty, 3).update(state)).toEqual(NO_INPUT);

      state.phase = 'ending';
      expect(bot.update(state)).toEqual(NO_INPUT);
      state.phase = 'over';
      expect(bot.update(state)).toEqual(NO_INPUT);

      state.phase = 'playing';
      player(state, 0).alive = false;
      expect(bot.update(state)).toEqual(NO_INPUT);
    },
  );

  it('plays the same round the same way twice', () => {
    const seats: Seat[] = ['hard', 'normal', 'easy', 'hard'];
    const once = playRound(ARENAS[1]!, seats, 77, { roundSeconds: 20, record: true });
    const twice = playRound(ARENAS[1]!, seats, 77, { roundSeconds: 20, record: true });
    expect(twice.ticks).toBe(once.ticks);
    expect(twice.winner).toBe(once.winner);
    expect(Array.from(twice.inputs!)).toEqual(Array.from(once.inputs!));
  });

  it('never writes into the state it reads', () => {
    // Each tick the bots read a deep-frozen copy: any write would throw. The copy and the
    // real state must also still agree afterwards.
    const seats: Seat[] = ['easy', 'normal', 'hard', 'hard'];
    const state: GameState = createGame(roundConfig(ARENAS[0]!, seats, 12, 10));
    const bots = seats.map((seat, i) => createBot(i, seat as BotDifficulty, 40 + i));
    const inputs: (PlayerInput | null)[] = [null, null, null, null];
    while (state.phase !== 'over' && state.tick < 900) {
      const before = JSON.stringify(state);
      const frozen = deepFreeze(structuredClone(state));
      for (let i = 0; i < 4; i++) inputs[i] = bots[i]!.update(frozen);
      expect(JSON.stringify(frozen)).toBe(before);
      stepGame(state, inputs);
    }
  });
});
