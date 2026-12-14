import { describe, expect, it } from 'vitest';
import { DT, TICK_RATE } from '../../src/config';
import {
  COUNTDOWN,
  MAX_FRAME_SECONDS,
  MAX_STEPS_PER_FRAME,
  SCREEN_GUARD_SECONDS,
  actionAllowed,
  advanceClock,
  countdownNumber,
  countdownStep,
  formatClock,
  frameSeconds,
  timerView,
} from '../../src/app/timing';

describe('advanceClock', () => {
  it('runs one step per tick of real time', () => {
    const advance = advanceClock(0, DT, DT, MAX_STEPS_PER_FRAME);
    expect(advance.steps).toBe(1);
    expect(advance.accumulator).toBeCloseTo(0, 9);
    expect(advance.alpha).toBeCloseTo(0, 6);
  });

  it('carries the remainder over and reports it as alpha', () => {
    const advance = advanceClock(0, DT * 1.5, DT, MAX_STEPS_PER_FRAME);
    expect(advance.steps).toBe(1);
    expect(advance.accumulator).toBeCloseTo(DT * 0.5, 9);
    expect(advance.alpha).toBeCloseTo(0.5, 6);
  });

  it('runs no step until a whole tick has accumulated', () => {
    const first = advanceClock(0, DT * 0.4, DT, MAX_STEPS_PER_FRAME);
    expect(first.steps).toBe(0);
    expect(first.alpha).toBeCloseTo(0.4, 6);
    const second = advanceClock(first.accumulator, DT * 0.7, DT, MAX_STEPS_PER_FRAME);
    expect(second.steps).toBe(1);
    expect(second.alpha).toBeCloseTo(0.1, 6);
  });

  it('caps the catch-up steps and drops the excess time', () => {
    const advance = advanceClock(0, DT * 20.25, DT, MAX_STEPS_PER_FRAME);
    expect(advance.steps).toBe(MAX_STEPS_PER_FRAME);
    expect(advance.accumulator).toBeLessThan(DT);
    expect(advance.accumulator).toBeCloseTo(DT * 0.25, 9);
  });

  it('keeps alpha inside [0, 1)', () => {
    for (const dt of [0, DT * 0.999999999, DT, DT * 3.9999999, 0.25]) {
      const { alpha } = advanceClock(0, dt, DT, MAX_STEPS_PER_FRAME);
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThan(1);
    }
  });

  it('does not lose or invent ticks over a second of uneven frames', () => {
    let accumulator = 0;
    let steps = 0;
    const frames = [1 / 144, 1 / 30, 1 / 60, 1 / 75, 1 / 144, 1 / 50];
    let elapsed = 0;
    for (let i = 0; elapsed < 1; i++) {
      const dt = frames[i % frames.length]!;
      elapsed += dt;
      const advance = advanceClock(accumulator, dt, DT, MAX_STEPS_PER_FRAME);
      accumulator = advance.accumulator;
      steps += advance.steps;
    }
    expect(Math.abs(steps - elapsed * TICK_RATE)).toBeLessThanOrEqual(1);
  });

  it('ignores a negative frame time', () => {
    const advance = advanceClock(DT * 0.5, -1, DT, MAX_STEPS_PER_FRAME);
    expect(advance.steps).toBe(0);
    expect(advance.accumulator).toBeCloseTo(DT * 0.5, 9);
  });
});

describe('frameSeconds', () => {
  it('converts milliseconds to seconds', () => {
    expect(frameSeconds(1016, 1000)).toBeCloseTo(0.016, 9);
  });

  it('caps a long stall', () => {
    expect(frameSeconds(90_000, 1000)).toBe(MAX_FRAME_SECONDS);
  });

  it('never goes backwards', () => {
    expect(frameSeconds(1000, 1500)).toBe(0);
    expect(frameSeconds(Number.NaN, 0)).toBe(0);
  });
});

describe('countdown', () => {
  it('waits for the lead-in before the first number', () => {
    expect(countdownStep(0)).toBe(-1);
    expect(countdownStep(COUNTDOWN.leadIn - 0.001)).toBe(-1);
    expect(countdownStep(COUNTDOWN.leadIn)).toBe(0);
  });

  it('shows 3, 2, 1 one beat apart', () => {
    const at = (beats: number): number => countdownStep(COUNTDOWN.leadIn + COUNTDOWN.beat * beats);
    expect([at(0), at(0.99), at(1), at(1.99), at(2), at(2.99)]).toEqual([0, 0, 1, 1, 2, 2]);
    expect([0, 1, 2].map(countdownNumber)).toEqual([3, 2, 1]);
  });

  it('starts the round after the last number and stays there', () => {
    const end = COUNTDOWN.leadIn + COUNTDOWN.beat * COUNTDOWN.count;
    expect(countdownStep(end)).toBe(COUNTDOWN.count);
    expect(countdownStep(end + 60)).toBe(COUNTDOWN.count);
  });
});

describe('formatClock', () => {
  it('pads minutes and seconds', () => {
    expect(formatClock(120)).toBe('02:00');
    expect(formatClock(90)).toBe('01:30');
    expect(formatClock(9)).toBe('00:09');
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(600)).toBe('10:00');
  });

  it('never shows a negative time', () => {
    expect(formatClock(-5)).toBe('00:00');
  });
});

describe('timerView', () => {
  const roundTicks = 120 * TICK_RATE;

  it('shows the whole time before the first tick', () => {
    expect(timerView(roundTicks, 0)).toEqual({ kind: 'clock', text: '02:00', urgent: false });
  });

  it('rounds the remaining time up, like a stopwatch counting down', () => {
    expect(timerView(roundTicks, 1)).toEqual({ kind: 'clock', text: '02:00', urgent: false });
    expect(timerView(roundTicks, TICK_RATE)).toEqual({ kind: 'clock', text: '01:59', urgent: false });
    expect(timerView(roundTicks, roundTicks - 1)).toEqual({ kind: 'clock', text: '00:01', urgent: true });
  });

  it('turns urgent for the last ten seconds only', () => {
    expect(timerView(roundTicks, roundTicks - 10 * TICK_RATE - 1)).toMatchObject({ text: '00:11', urgent: false });
    expect(timerView(roundTicks, roundTicks - 10 * TICK_RATE)).toMatchObject({ text: '00:10', urgent: true });
  });

  it('announces the finale once the time is up', () => {
    expect(timerView(roundTicks, roundTicks)).toEqual({ kind: 'finale' });
    expect(timerView(roundTicks, roundTicks + 5000)).toEqual({ kind: 'finale' });
  });

  it('has no clock in a round without a time limit', () => {
    expect(timerView(0, 0)).toEqual({ kind: 'unlimited' });
    expect(timerView(0, 99999)).toEqual({ kind: 'unlimited' });
  });
});

describe('actionAllowed', () => {
  it('lets the cursor move on a screen that has just appeared', () => {
    for (const action of ['up', 'down', 'left', 'right'] as const) expect(actionAllowed(action, 0)).toBe(true);
  });

  it('ignores a confirm, start or back that comes with the press that opened the screen', () => {
    for (const action of ['confirm', 'start', 'back'] as const) {
      expect(actionAllowed(action, 0)).toBe(false);
      expect(actionAllowed(action, SCREEN_GUARD_SECONDS * 0.9)).toBe(false);
    }
  });

  it('accepts them once the screen has been up for a moment', () => {
    for (const action of ['confirm', 'start', 'back'] as const) {
      expect(actionAllowed(action, SCREEN_GUARD_SECONDS)).toBe(true);
      expect(actionAllowed(action, 10)).toBe(true);
    }
  });

  it('keeps the guard shorter than a deliberate second press', () => {
    expect(SCREEN_GUARD_SECONDS).toBeGreaterThan(0.1);
    expect(SCREEN_GUARD_SECONDS).toBeLessThanOrEqual(0.3);
  });
});
