/**
 * A handful of fixed-seed rounds between CPU players of mixed difficulty, with
 * loose thresholds: a quick alarm for a bot that freezes, turns suicidal or
 * slow. The real targets are checked by the gated tournament (tournament.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { ARENAS } from '../../src/sim/arenas';
import { playRound, summarise, type RoundReport, type Seat } from './harness';

const SEATINGS: readonly (readonly Seat[])[] = [
  ['hard', 'normal', 'easy', 'hard'],
  ['easy', 'hard', 'normal', 'normal'],
  ['normal', 'easy', 'hard', 'easy'],
];

describe('a short CPU tournament', () => {
  it('ends its rounds with few self-inflicted deaths, early first charges and cheap updates', () => {
    const reports: RoundReport[] = [];
    ARENAS.forEach((arena, i) => {
      reports.push(playRound(arena, SEATINGS[i % SEATINGS.length]!, 4242 + i, { roundSeconds: 45, timed: true }));
    });
    const stats = summarise(reports);
    expect(stats.ownFirstCharge).toBe(0);
    expect(stats.lateFirstCharge).toBe(0);
    expect(stats.decided).toBeGreaterThanOrEqual(3);
    expect(stats.selfInflicted).toBeLessThanOrEqual(Math.ceil(stats.deaths * 0.5));
    expect(stats.meanUpdateMs).toBeLessThan(1);
  });
});
