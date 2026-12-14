/**
 * Who drives each player of a round - a human's device, a CPU controller or, online,
 * the input frames of the relay - and the single place where their inputs are
 * gathered for a simulation step.
 */
import type { BotController, BotDifficulty, DeviceId, InputManager, Participant } from '../contracts';
import { IDLE_INPUT, decodeInput } from '../net/protocol';
import { stepGame } from '../sim/game';
import { NO_INPUT, type GameEvent, type GameState, type PlayerInput } from '../sim/types';

export type PlayerDriver =
  | { readonly kind: 'human'; readonly device: DeviceId }
  | { readonly kind: 'bot'; readonly controller: BotController }
  /** Online: the input arrives with the frames of the relay. */
  | { readonly kind: 'net' };

/** Signature of createBot in sim/bot.ts. */
export type BotFactory = (playerIndex: number, difficulty: BotDifficulty, seed: number) => BotController;

/**
 * One driver per participant, index-aligned with the players of the round.
 * Bots are seeded from the round's seed, so a round replays identically.
 */
export function createDrivers(
  participants: readonly Participant[],
  seed: number,
  createBot: BotFactory,
): PlayerDriver[] {
  return participants.map((participant, index): PlayerDriver => {
    if (participant.kind === 'bot') return { kind: 'bot', controller: createBot(index, participant.difficulty, seed) };
    return participant.kind === 'human' ? { kind: 'human', device: participant.device } : { kind: 'net' };
  });
}

/**
 * The drivers of an online round: every human, on this computer or another, plays
 * the inputs of the relay's frames; the CPUs think on every computer, all seeded
 * alike, so every computer steps the same round.
 */
export function createNetDrivers(
  participants: readonly Participant[],
  seed: number,
  createBot: BotFactory,
): PlayerDriver[] {
  return participants.map((participant, index): PlayerDriver =>
    participant.kind === 'bot'
      ? { kind: 'bot', controller: createBot(index, participant.difficulty, seed) }
      : { kind: 'net' },
  );
}

/**
 * Advances the round by one tick: samples every human's device, asks every bot
 * once, then steps the simulation. Without an input manager the humans stand
 * still (fast-forward).
 */
export function stepRound(state: GameState, drivers: readonly PlayerDriver[], input: InputManager | null): GameEvent[] {
  const inputs = drivers.map((driver): PlayerInput => {
    if (driver.kind === 'bot') return driver.controller.update(state);
    return input === null || driver.kind === 'net' ? NO_INPUT : input.sample(driver.device);
  });
  return stepGame(state, inputs);
}

/** One tick of an online round: `frame` holds the input code of every participant (net/protocol.ts). */
export function stepNetRound(
  state: GameState,
  drivers: readonly PlayerDriver[],
  frame: readonly number[],
): GameEvent[] {
  const inputs = drivers.map((driver, index): PlayerInput =>
    driver.kind === 'bot' ? driver.controller.update(state) : decodeInput(frame[index] ?? IDLE_INPUT),
  );
  return stepGame(state, inputs);
}
