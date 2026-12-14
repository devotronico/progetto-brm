/**
 * Everything about time in the shell: the fixed-step clock of the main loop, the
 * schedule of the countdown and of the round-end sequence, and what the HUD timer
 * shows. Pure functions of numbers.
 */
import { TICK_RATE } from '../config';
import type { MenuAction } from '../contracts';

/** A frame never feeds the game more real time than this: after a stall (hidden tab, debugger) it does not sprint. */
export const MAX_FRAME_SECONDS = 0.25;
/** Catch-up limit: a frame runs at most this many simulation steps and drops the rest. */
export const MAX_STEPS_PER_FRAME = 5;

const EPSILON = 1e-9;

export interface ClockAdvance {
  /** Simulation steps to run this frame. */
  steps: number;
  /** Time carried over to the next frame, always shorter than one step. */
  accumulator: number;
  /** How far the frame is between the latest step and the next one, in [0, 1). */
  alpha: number;
}

/** Adds the real time of one frame to the accumulator and takes whole steps out of it. */
export function advanceClock(
  accumulator: number,
  frameSeconds: number,
  stepSeconds: number,
  maxSteps: number,
): ClockAdvance {
  const total = accumulator + Math.max(0, frameSeconds);
  const whole = Math.floor(total / stepSeconds + EPSILON);
  const rest = Math.max(0, total - whole * stepSeconds);
  return {
    steps: Math.min(whole, maxSteps),
    accumulator: rest,
    alpha: Math.min(rest / stepSeconds, 1 - EPSILON),
  };
}

/** Seconds since the previous frame, as the game is allowed to see them. */
export function frameSeconds(nowMs: number, previousMs: number): number {
  const seconds = (nowMs - previousMs) / 1000;
  if (!(seconds > 0)) return 0;
  return Math.min(seconds, MAX_FRAME_SECONDS);
}

// ───────────────────────────── online ─────────────────────────────

/**
 * How an online round is played back. The frames of the relay arrive unevenly; a
 * few are kept in hand against the jitter of the network, and the playback runs a
 * little slower or faster than real time to keep that many.
 */
export const PLAYOUT = {
  /** Frames kept in hand: 2 ticks, about 33 ms. */
  target: 2,
  /** Speed change per frame above or below the target. */
  gain: 0.05,
  minRate: 0.9,
  maxRate: 1.3,
  /** Past this many frames in hand (back from a stall, a tab in the background) the round jumps ahead. */
  jump: 30,
  /** Steps a jump runs in one frame at most: catching up stays smooth. */
  maxSteps: 60,
} as const;

export interface PlayoutAdvance {
  /** Frames to simulate now. */
  steps: number;
  /** Playback clock carried to the next frame, in ticks. */
  clock: number;
  /** How far the view is between the latest step and the next one, in [0, 1]. */
  alpha: number;
}

/** Frames to play in a frame of `seconds`, with `buffered` frames received and not yet played. */
export function advancePlayout(clock: number, seconds: number, buffered: number): PlayoutAdvance {
  if (buffered > PLAYOUT.jump) {
    return { steps: Math.min(buffered - PLAYOUT.target, PLAYOUT.maxSteps), clock: 0, alpha: 1 };
  }
  const rate = Math.min(PLAYOUT.maxRate, Math.max(PLAYOUT.minRate, 1 + (buffered - PLAYOUT.target) * PLAYOUT.gain));
  const ahead = clock + Math.max(0, seconds) * TICK_RATE * rate;
  const due = Math.floor(ahead + EPSILON);
  // Starved: everything there is, and the view rests on the newest tick until more arrives.
  if (due > buffered) return { steps: buffered, clock: 0, alpha: 1 };
  const rest = Math.max(0, ahead - due);
  return { steps: due, clock: rest, alpha: Math.min(rest, 1 - EPSILON) };
}

// ───────────────────────────── countdown ─────────────────────────────

export const COUNTDOWN = {
  /** Seconds the fresh arena is shown before the first number. */
  leadIn: 0.7,
  /** Seconds each number stays up. */
  beat: 0.85,
  /** Numbers counted down: 3, 2, 1. */
  count: 3,
  /** Seconds "VIA!" stays on screen once the round is running. */
  goHold: 0.9,
} as const;

/**
 * Position in the countdown after `elapsed` seconds: -1 during the lead-in,
 * 0 … count-1 while a number is up (0 is the highest number) and `count` from
 * the moment the round starts.
 */
export function countdownStep(elapsed: number): number {
  if (elapsed < COUNTDOWN.leadIn) return -1;
  return Math.min(COUNTDOWN.count, Math.floor((elapsed - COUNTDOWN.leadIn) / COUNTDOWN.beat + EPSILON));
}

/** The number shown at a countdown step ("3" for step 0). */
export function countdownNumber(step: number): number {
  return COUNTDOWN.count - step;
}

// ───────────────────────────── end of a round ─────────────────────────────

export const ROUND_END = {
  /** Seconds between the end of a round and its result panel: the winner gets a moment on stage. */
  beat: 1.2,
  /** A confirm is ignored for this long after a result appears, so nobody skips it while still mashing. */
  confirmGuard: 1,
  /** The next round starts by itself after this many seconds. */
  autoContinue: 5,
} as const;

/** Seconds the "sudden death" banner stays on screen. */
export const FINALE_BANNER_SECONDS = 2.6;

// ───────────────────────────── screen changes ─────────────────────────────

/**
 * Seconds after a screen or overlay appears during which a confirm, start or
 * back is ignored. Such a press belongs to the burst that brought the screen
 * up - a double press, two players pressing at the same moment - and must not
 * go on to skip the new screen or to undo it (a pause that resumes at once).
 */
export const SCREEN_GUARD_SECONDS = 0.25;

/** Moving a cursor is always fine; acting on a screen needs it to have been up for a moment. */
export function actionAllowed(action: MenuAction, secondsShown: number): boolean {
  const moves = action === 'up' || action === 'down' || action === 'left' || action === 'right';
  return moves || secondsShown >= SCREEN_GUARD_SECONDS;
}

// ───────────────────────────── HUD timer ─────────────────────────────

/** The timer turns red and pulses for the last seconds. */
const URGENT_SECONDS = 10;

export type TimerView =
  /** The round has no time limit. */
  | { kind: 'unlimited' }
  /** Time is up: sudden death. */
  | { kind: 'finale' }
  | { kind: 'clock'; text: string; urgent: boolean };

/** "02:00", "00:09". */
export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/** What the HUD timer shows for a round with `roundTicks` of play (0 = no limit) at `tick`. */
export function timerView(roundTicks: number, tick: number): TimerView {
  if (roundTicks <= 0) return { kind: 'unlimited' };
  const left = roundTicks - tick;
  if (left <= 0) return { kind: 'finale' };
  const seconds = Math.ceil(left / TICK_RATE);
  return { kind: 'clock', text: formatClock(seconds), urgent: seconds <= URGENT_SECONDS };
}
