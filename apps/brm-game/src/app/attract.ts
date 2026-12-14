/**
 * The round that plays by itself behind the title and the menus: CPU players
 * only, the camera slowly circling, no sound effects. It restarts a few seconds
 * after it ends.
 */
import { DT } from '../config';
import { SLOT_LOOKS, type BotDifficulty, type GameRenderer, type Participant } from '../contracts';
import { createGame } from '../sim/game';
import type { ArenaDef, GameState } from '../sim/types';
import { freshSeed, roundRenderInfo } from './match';
import { createDrivers, stepRound, type BotFactory, type PlayerDriver } from './round';
import { MAX_STEPS_PER_FRAME, advanceClock } from './timing';

/** A lively mix: seats cycle through these. */
const DIFFICULTIES: readonly BotDifficulty[] = ['normal', 'hard', 'normal', 'easy'];
/** Short rounds, so that the collapsing arena is part of the show. */
const ROUND_SECONDS = 75;
/** Pause between the end of a round and the next one. */
const RESTART_SECONDS = 3.5;

export interface AttractOptions {
  readonly renderer: GameRenderer;
  readonly createBot: BotFactory;
}

export interface Attract {
  /** Starts a fresh round in this arena. */
  show(arena: ArenaDef): void;
  stop(): void;
  /** Advances the show by `dt` seconds; returns the interpolation alpha for the renderer. */
  update(dt: number): number;
}

/** Asked through a function: the state changes under the compiler's feet at every step. */
const isOver = (state: GameState): boolean => state.phase === 'over';

export function createAttract(options: AttractOptions): Attract {
  const { renderer } = options;
  const participants: Participant[] = SLOT_LOOKS.map((look, index) => ({
    kind: 'bot',
    slot: look.slot,
    difficulty: DIFFICULTIES[index % DIFFICULTIES.length]!,
  }));

  let arena: ArenaDef | null = null;
  let state: GameState | null = null;
  let drivers: readonly PlayerDriver[] = [];
  let accumulator = 0;
  let alpha = 0;
  let overFor = 0;

  function begin(next: ArenaDef): void {
    const seed = freshSeed();
    arena = next;
    state = createGame({
      arena: next,
      players: participants.map((participant) => ({ slot: participant.slot })),
      seed,
      roundSeconds: ROUND_SECONDS,
    });
    drivers = createDrivers(participants, seed, options.createBot);
    accumulator = 0;
    alpha = 0;
    overFor = 0;
    renderer.setCameraMode('attract');
    renderer.startRound(
      state,
      roundRenderInfo({ participants, arenaId: next.id, roundsToWin: 1, roundSeconds: ROUND_SECONDS }, next),
    );
  }

  return {
    show: begin,

    stop(): void {
      arena = null;
      state = null;
      drivers = [];
    },

    update(dt: number): number {
      if (state === null || arena === null) return 0;
      if (isOver(state)) {
        overFor += dt;
        if (overFor >= RESTART_SECONDS) begin(arena);
        return alpha;
      }
      const advance = advanceClock(accumulator, dt, DT, MAX_STEPS_PER_FRAME);
      accumulator = advance.accumulator;
      alpha = advance.alpha;
      for (let i = 0; i < advance.steps && !isOver(state); i++) {
        // Seen, not heard: these events never reach the audio manager.
        renderer.syncTick(state, stepRound(state, drivers, null));
        if (isOver(state)) renderer.celebrate(state.winner);
      }
      return alpha;
    },
  };
}
