/**
 * Full bot tournament — the numbers the CPU players are tuned against. It takes
 * minutes, so it only runs on demand:
 *
 *   VITE_BOT_TOURNAMENT=1 pnpm exec vitest run tests/bot/tournament.test.ts
 *
 * VITE_BOT_ROUNDS sets the rounds per table (default 200, spread over every arena
 * and as many seeds); VITE_BOT_ROWS picks some tables only (comma separated names,
 * e.g. "hard,hard+easy"); VITE_BOT_DIAGNOSE=1 also classifies every death by the
 * victim's own flames (see diagnose.ts), and VITE_BOT_DUMP=1 prints the pictures
 * of each of them.
 */
import { describe, expect, it } from 'vitest';
import type { BotDifficulty } from '../../src/contracts';
import { ARENAS } from '../../src/sim/arenas';
import { tuneBotProfile } from '../../src/sim/bot';
import { diagnoseRound, type Diagnosis } from './diagnose';
import { playRound, summarise, type BatchStats, type RoundReport, type Seat } from './harness';

const enabled = Boolean(import.meta.env.VITE_BOT_TOURNAMENT);
const diagnose = Boolean(import.meta.env.VITE_BOT_DIAGNOSE);
/** Print the pictures of every diagnosed death (VITE_BOT_DUMP=1). */
const DUMP = Boolean(import.meta.env.VITE_BOT_DUMP);
const ROUNDS = Number(import.meta.env.VITE_BOT_ROUNDS ?? 200);
const ROW_FILTER = String(import.meta.env.VITE_BOT_ROWS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ROUND_SECONDS = 120;
const TIMEOUT_MS = 60 * 60 * 1000;

// Tuning runs: VITE_BOT_TUNE='{"hard":{"calmSlack":30}}' overrides profile values.
const TUNE = String(import.meta.env.VITE_BOT_TUNE ?? '');
if (TUNE) {
  const patches = JSON.parse(TUNE) as Partial<Record<BotDifficulty, Record<string, number | boolean>>>;
  for (const [difficulty, patch] of Object.entries(patches)) tuneBotProfile(difficulty as BotDifficulty, patch!);
}

interface Row {
  name: string;
  a: BotDifficulty;
  b: BotDifficulty;
  seedBase: number;
  /** Highest share of deaths by the victim's own flames (four of a kind only). */
  selfShare?: number;
  /** Lowest share of decided rounds won by a bot of difficulty `a` (mixed tables only). */
  strongerShare?: number;
}

const ROWS: Row[] = [
  { name: 'hard', a: 'hard', b: 'hard', seedBase: 1000, selfShare: 0.1 },
  { name: 'normal', a: 'normal', b: 'normal', seedBase: 2000, selfShare: 0.18 },
  { name: 'easy', a: 'easy', b: 'easy', seedBase: 3000, selfShare: 0.35 },
  { name: 'hard+easy', a: 'hard', b: 'easy', seedBase: 4000, strongerShare: 0.7 },
  { name: 'normal+easy', a: 'normal', b: 'easy', seedBase: 5000, strongerShare: 0.6 },
  { name: 'hard+normal', a: 'hard', b: 'normal', seedBase: 6000, strongerShare: 0.55 },
];

/**
 * Aggressiveness measured before the self-kill work (200 rounds per table):
 * charges per bot per minute alive, rivals killed per round. The bots must not
 * fall below three quarters of either.
 */
const BASELINE: Readonly<Record<string, { charges: number; kills: number }>> = {
  hard: { charges: 32.47, kills: 1.68 },
  normal: { charges: 27.56, kills: 1.95 },
  easy: { charges: 17.75, kills: 1.75 },
  'hard+easy': { charges: 27.5, kills: 2.16 },
  'normal+easy': { charges: 23.68, kills: 2.19 },
  'hard+normal': { charges: 30.51, kills: 1.88 },
};

/** The six ways of seating two pairs, so that no difficulty keeps the better spawns. */
const ARRANGEMENTS: readonly (readonly [0 | 1, 0 | 1, 0 | 1, 0 | 1])[] = [
  [0, 0, 1, 1],
  [0, 1, 0, 1],
  [0, 1, 1, 0],
  [1, 1, 0, 0],
  [1, 0, 1, 0],
  [1, 0, 0, 1],
];

const percent = (part: number, whole: number): string => (whole > 0 ? `${((100 * part) / whole).toFixed(1)}%` : 'n/a');

function seatsFor(row: Row, round: number): Seat[] {
  if (row.a === row.b) return [row.a, row.a, row.a, row.a];
  const arrangement = ARRANGEMENTS[Math.floor(round / ARENAS.length) % ARRANGEMENTS.length]!;
  return arrangement.map((k) => (k === 0 ? row.a : row.b));
}

function describeRow(row: Row, stats: BatchStats, strongerWins: number): string {
  const classes = Object.entries(stats.classes)
    .sort()
    .map(([k, v]) => `${k} ${v}`)
    .join(' · ');
  return [
    `${row.name}: ${stats.rounds} rounds · decided ${percent(stats.decided, stats.rounds)} · mean length ${(stats.meanTicks / 60).toFixed(1)} s`,
    `  deaths ${stats.deaths} · self-inflicted ${percent(stats.selfInflicted, stats.deaths)} · falls ${percent(stats.falls, stats.deaths)} · by own first charge ${stats.ownFirstCharge}`,
    `  charges ${stats.chargesPerMinute.toFixed(2)} per bot per minute · rivals killed ${stats.killsPerRound.toFixed(2)} per round · late first charge ${stats.lateFirstCharge}`,
    `  update mean ${(stats.meanUpdateMs * 1000).toFixed(1)} µs · p99 ${(stats.p99UpdateMs * 1000).toFixed(0)} µs · reversals ${stats.reversalsPerSecond.toFixed(3)}/s`,
    row.a !== row.b ? `  ${row.a} wins ${percent(strongerWins, stats.decided)} of decided rounds` : '',
    classes ? `  self-inflicted / falls by class: ${classes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

describe.skipIf(!enabled)('bot tournament', () => {
  for (const row of ROWS) {
    if (ROW_FILTER.length > 0 && !ROW_FILTER.includes(row.name)) continue;
    it(
      `table: ${row.name}`,
      () => {
        const reports: RoundReport[] = [];
        const samples: Diagnosis[] = [];
        let strongerWins = 0;
        for (let i = 0; i < ROUNDS; i++) {
          const arena = ARENAS[i % ARENAS.length]!;
          const seats = seatsFor(row, i);
          const report = playRound(arena, seats, row.seedBase + i, {
            timed: true,
            roundSeconds: ROUND_SECONDS,
            record: diagnose,
          });
          if (report.winner !== null && seats[report.winner] === row.a) strongerWins += 1;
          if (diagnose) samples.push(...diagnoseRound(arena, report, ROUND_SECONDS));
          report.inputs = null;
          reports.push(report);
        }
        const stats = summarise(reports);
        console.info(describeRow(row, stats, strongerWins));
        if (DUMP) for (const d of samples) if (d.text) console.info(d.text);

        expect(stats.ownFirstCharge).toBe(0);
        expect(stats.lateFirstCharge).toBe(0);
        expect(stats.decided / stats.rounds).toBeGreaterThanOrEqual(0.85);
        expect(stats.meanTicks / 60).toBeGreaterThanOrEqual(25);
        expect(stats.meanTicks / 60).toBeLessThanOrEqual(110);
        expect(stats.meanUpdateMs).toBeLessThanOrEqual(0.15);
        expect(stats.p99UpdateMs).toBeLessThanOrEqual(2);
        if (row.selfShare !== undefined) {
          expect(stats.selfInflicted / stats.deaths).toBeLessThanOrEqual(row.selfShare);
        }
        if (row.strongerShare !== undefined) {
          expect(strongerWins / stats.decided).toBeGreaterThanOrEqual(row.strongerShare);
        }
        const baseline = BASELINE[row.name];
        if (baseline) {
          expect(stats.chargesPerMinute).toBeGreaterThanOrEqual(baseline.charges * 0.75);
          expect(stats.killsPerRound).toBeGreaterThanOrEqual(baseline.kills * 0.75);
        }
      },
      TIMEOUT_MS,
    );
  }

  for (const difficulty of ['hard', 'normal'] as const) {
    if (ROW_FILTER.length > 0 && !ROW_FILTER.includes(`${difficulty}-motionless`)) continue;
    it(
      `${difficulty} against a player who never moves`,
      () => {
        const duels = Math.max(2, Math.round(ROUNDS / 2));
        let inTime = 0;
        for (let i = 0; i < duels; i++) {
          const arena = ARENAS[i % ARENAS.length]!;
          const botFirst = Math.floor(i / ARENAS.length) % 2 === 0;
          const bot = botFirst ? 0 : 1;
          const seats: Seat[] = botFirst ? [difficulty, 'still'] : ['still', difficulty];
          const report = playRound(arena, seats, 9000 + i, { roundSeconds: ROUND_SECONDS });
          // The win only counts when the motionless player was dealt with before sudden death began.
          const kill = report.deaths.find((d) => d.player !== bot);
          if (report.winner === bot && kill && kill.tick < ROUND_SECONDS * 60) inTime += 1;
        }
        console.info(
          `${difficulty} v motionless: ${inTime}/${duels} won before sudden death (${percent(inTime, duels)})`,
        );
        expect(inTime / duels).toBeGreaterThanOrEqual(0.95);
      },
      TIMEOUT_MS,
    );
  }
});
