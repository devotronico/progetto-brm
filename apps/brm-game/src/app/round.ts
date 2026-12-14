/**
 * Who drives each player of a round - a human's device or a CPU controller -
 * and the single place where their inputs are gathered for a simulation step.
 */
import type { BotController, BotDifficulty, DeviceId, InputManager, Participant } from '../contracts';
import { stepGame } from '../sim/game';
import { NO_INPUT, type GameEvent, type GameState, type PlayerInput } from '../sim/types';

export type PlayerDriver =
  { readonly kind: 'human'; readonly device: DeviceId } | { readonly kind: 'bot'; readonly controller: BotController };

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
  return participants.map((participant, index): PlayerDriver =>
    participant.kind === 'human'
      ? { kind: 'human', device: participant.device }
      : { kind: 'bot', controller: createBot(index, participant.difficulty, seed) },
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
    return input === null ? NO_INPUT : input.sample(driver.device);
  });
  return stepGame(state, inputs);
}
