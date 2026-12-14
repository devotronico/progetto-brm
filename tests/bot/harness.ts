/**
 * Shared tooling for the bot tests: plays whole rounds between CPU players (and
 * dummies: players that never touch the controls, seeded random pilots) and
 * reports what happened — deaths, kills, charges, twitching, time spent thinking.
 */
import { TICK_RATE } from '../../src/config';
import type { BotController, BotDifficulty } from '../../src/contracts';
import { createBot } from '../../src/sim/bot';
import { createGame, stepGame } from '../../src/sim/game';
import { nextRandom, seedRng, type RngHolder } from '../../src/sim/rng';
import type { ArenaDef, DeathCause, Dir, GameConfig, GameState, PlayerInput } from '../../src/sim/types';

/** Who sits in a seat: a bot of some difficulty, a player that never moves, or a seeded random pilot. */
export type Seat = BotDifficulty | 'still' | 'random';

/** Why a player died by its own flames (or fell), see diagnose.ts. */
export type DeathClass = 'a-no-escape' | 'b-invalidated' | 'c-walked-in' | 'd-timing' | 'e-fall' | 'unknown';

export interface Death {
  player: number;
  tick: number;
  cause: DeathCause;
  killedBy: number | null;
  /** The flames that did it came from the first charge the victim itself ever laid. */
  byOwnFirstCharge: boolean;
  /** Filled in by diagnose.ts for deaths by the victim's own flames and for falls. */
  kind?: DeathClass;
}

export interface RoundReport {
  arenaId: string;
  seed: number;
  seats: readonly Seat[];
  /** Ticks simulated until the round was over. */
  ticks: number;
  winner: number | null;
  deaths: Death[];
  /** Per player: tick of the first crate it set alight, Infinity when it never did. */
  firstCrateTick: number[];
  /** Per player: tick of its first charge, Infinity when it never laid one. */
  firstChargeTick: number[];
  /** Per player: charges laid. */
  chargesLaid: number[];
  /** Per player: rivals killed with its flames. */
  kills: number[];
  /** Per player: ticks spent alive while the round was being played. */
  aliveTicks: number[];
  /** Per player: ticks on which it moved in the direction opposite to its previous move (at most 4 ticks earlier). */
  reversals: number[];
  /** Calls to update() and the time they took, per seat. */
  updateCalls: number[];
  updateMs: number[];
  /** Histogram of single update() times (bins of TIME_BIN_MS, last bin = everything beyond), when timed. */
  updateHist: Uint32Array | null;
  /** Every input of every tick, when recorded (see replayInputs). */
  inputs: Uint8Array | null;
}

export interface RoundOptions {
  roundSeconds?: number;
  /** Called after every tick; return true to stop the round early. */
  afterTick?: (state: GameState, inputs: readonly (PlayerInput | null)[]) => boolean | void;
  /** Called before every tick with the state the controllers are about to see. */
  beforeTick?: (state: GameState) => void;
  /** Measure the time spent in update() (off by default: the clock itself costs time). */
  timed?: boolean;
  /** Keep every input, so that the round can be replayed (see replayInputs). */
  record?: boolean;
  /** Seed of the controllers; defaults to one derived from the round seed. */
  botSeed?: number;
}

/** Ticks after which a round is abandoned no matter what (the sim always ends one long before). */
const HARD_STOP_TICKS = 60 * 60 * 10;
export const TIME_BIN_MS = 0.005;
const TIME_BINS = 1000;
/** A move opposite to one made at most this many ticks earlier counts as a reversal. */
const REVERSAL_TICKS = 4;

export function roundConfig(arena: ArenaDef, seats: readonly Seat[], seed: number, roundSeconds: number): GameConfig {
  return { arena, players: seats.map((_, slot) => ({ slot })), seed, roundSeconds };
}

/** A pilot that wanders at random and lays charges at random: drives the seats of robustness tests. */
export function randomPilot(seed: number): BotController {
  const rng: RngHolder = { rng: seedRng(seed) };
  let move: Dir | null = null;
  return {
    update(): PlayerInput {
      if (nextRandom(rng) < 0.08) {
        const r = Math.floor(nextRandom(rng) * 5);
        move = r === 4 ? null : (r as Dir);
      }
      const alt = nextRandom(rng) < 0.3 ? (Math.floor(nextRandom(rng) * 4) as Dir) : null;
      return { move, alt, bomb: nextRandom(rng) < 0.02 };
    },
  };
}

export function seatController(seat: Seat, index: number, seed: number): BotController | null {
  if (seat === 'still') return null;
  if (seat === 'random') return randomPilot(seed);
  return createBot(index, seat, seed);
}

function encodeInput(input: PlayerInput | null): number {
  if (!input) return 0;
  const move = input.move ?? -1;
  const alt = input.alt ?? -1;
  return move + 1 + 5 * (alt + 1) + (input.bomb ? 25 : 0);
}

export function decodeInput(code: number): PlayerInput | null {
  if (code === 0) return null;
  const bomb = code >= 25;
  const rest = code % 25;
  const move = (rest % 5) - 1;
  const alt = Math.floor(rest / 5) - 1;
  return { move: move < 0 ? null : (move as Dir), alt: alt < 0 ? null : (alt as Dir), bomb };
}

export function playRound(arena: ArenaDef, seats: readonly Seat[], seed: number, options: RoundOptions = {}): RoundReport {
  const roundSeconds = options.roundSeconds ?? 120;
  const state = createGame(roundConfig(arena, seats, seed, roundSeconds));
  const botSeed = options.botSeed ?? seed * 31;
  const bots = seats.map((seat, index) => seatController(seat, index, botSeed + index));
  const count = seats.length;
  const report: RoundReport = {
    arenaId: arena.id,
    seed,
    seats,
    ticks: 0,
    winner: null,
    deaths: [],
    firstCrateTick: new Array<number>(count).fill(Infinity),
    firstChargeTick: new Array<number>(count).fill(Infinity),
    chargesLaid: new Array<number>(count).fill(0),
    kills: new Array<number>(count).fill(0),
    aliveTicks: new Array<number>(count).fill(0),
    reversals: new Array<number>(count).fill(0),
    updateCalls: new Array<number>(count).fill(0),
    updateMs: new Array<number>(count).fill(0),
    updateHist: options.timed ? new Uint32Array(TIME_BINS + 1) : null,
    inputs: null,
  };
  const recorded: number[] = [];
  /** Per player: id of its first charge, and the cells and tick of that charge's blast. */
  const firstCharge = new Array<number>(count).fill(-1);
  const firstBlast: ({ tick: number; cells: Set<number> } | null)[] = new Array(count).fill(null);
  const inputs: (PlayerInput | null)[] = new Array(count).fill(null);
  const lastX = state.players.map((p) => p.x);
  const lastY = state.players.map((p) => p.y);
  const lastDir = new Array<number>(count).fill(-1);
  const lastDirTick = new Array<number>(count).fill(-100);

  while (state.phase !== 'over' && state.tick < HARD_STOP_TICKS) {
    options.beforeTick?.(state);
    for (let i = 0; i < count; i++) {
      const bot = bots[i];
      if (!bot) continue;
      if (options.timed) {
        const before = performance.now();
        inputs[i] = bot.update(state);
        const ms = performance.now() - before;
        report.updateMs[i] += ms;
        report.updateHist![Math.min(TIME_BINS, Math.floor(ms / TIME_BIN_MS))] += 1;
      } else {
        inputs[i] = bot.update(state);
      }
      report.updateCalls[i] += 1;
    }
    if (options.record) for (let i = 0; i < count; i++) recorded.push(encodeInput(inputs[i] ?? null));
    const playing = state.phase === 'playing';
    const events = stepGame(state, inputs);
    for (let i = 0; i < count; i++) {
      const p = state.players[i]!;
      if (playing && (p.alive || p.deathTick === state.tick)) report.aliveTicks[i] += 1;
      const dx = p.x - lastX[i]!;
      const dy = p.y - lastY[i]!;
      lastX[i] = p.x;
      lastY[i] = p.y;
      if (dx === 0 && dy === 0) continue;
      // Direction of the actual displacement: what somebody watching the screen sees.
      const dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
      if (lastDir[i]! >= 0 && dir === (lastDir[i]! + 2) % 4 && state.tick - lastDirTick[i]! <= REVERSAL_TICKS) {
        report.reversals[i] += 1;
      }
      lastDir[i] = dir;
      lastDirTick[i] = state.tick;
    }
    let blastOwner = -1;
    for (const e of events) {
      if (e.type === 'bombPlaced') {
        report.chargesLaid[e.owner] += 1;
        if (report.firstChargeTick[e.owner] === Infinity) report.firstChargeTick[e.owner] = state.tick;
        if (firstCharge[e.owner] < 0) firstCharge[e.owner] = e.bombId;
      } else if (e.type === 'explosion') {
        blastOwner = e.owner;
        if (e.bombId === firstCharge[e.owner]) {
          firstBlast[e.owner] = { tick: state.tick, cells: new Set(e.cells.map((c) => c.cy * state.cols + c.cx)) };
        }
      } else if (e.type === 'crateIgnited') {
        // Crate events follow the explosion that caused them.
        if (blastOwner >= 0 && report.firstCrateTick[blastOwner] === Infinity) {
          report.firstCrateTick[blastOwner] = state.tick;
        }
      } else if (e.type === 'playerDied') {
        const blast = firstBlast[e.player];
        const cell = Math.round(e.y) * state.cols + Math.round(e.x);
        if (e.killedBy !== null && e.killedBy !== e.player) report.kills[e.killedBy] += 1;
        report.deaths.push({
          player: e.player,
          tick: state.tick,
          cause: e.cause,
          killedBy: e.killedBy,
          byOwnFirstCharge:
            e.killedBy === e.player && !!blast && state.tick - blast.tick < 30 && blast.cells.has(cell),
        });
      }
    }
    if (options.afterTick?.(state, inputs)) break;
  }
  report.ticks = state.tick;
  report.winner = state.winner;
  if (options.record) report.inputs = Uint8Array.from(recorded);
  return report;
}

/**
 * Replays a recorded round tick by tick (no controller involved): calls `visit`
 * with the state after every tick and the events of that tick.
 */
export function replayInputs(
  arena: ArenaDef,
  report: RoundReport,
  roundSeconds: number,
  visit: (state: GameState, events: ReturnType<typeof stepGame>) => void,
): GameState {
  const count = report.seats.length;
  const state = createGame(roundConfig(arena, report.seats, report.seed, roundSeconds));
  const recorded = report.inputs;
  if (!recorded) throw new Error('replayInputs: the round was not recorded');
  const inputs: (PlayerInput | null)[] = new Array(count).fill(null);
  for (let at = 0; at + count <= recorded.length; at += count) {
    for (let i = 0; i < count; i++) inputs[i] = decodeInput(recorded[at + i]!);
    const events = stepGame(state, inputs);
    visit(state, events);
  }
  return state;
}

/** Totals over a batch of rounds, for the tournament targets. */
export interface BatchStats {
  rounds: number;
  /** Rounds that ended with a winner. */
  decided: number;
  deaths: number;
  /** Deaths with killedBy equal to the victim. */
  selfInflicted: number;
  falls: number;
  ownFirstCharge: number;
  /** Rounds in which every player had burnt a crate or died within the first 15 seconds. */
  allBusyEarly: number;
  /** Players alive at 15 s that had not laid a charge yet. */
  lateFirstCharge: number;
  /** Rounds won, per seat. */
  wins: number[];
  meanTicks: number;
  /** Charges laid per bot per minute alive. */
  chargesPerMinute: number;
  /** Rivals killed (flames of another player), per round. */
  killsPerRound: number;
  /** Moves opposite to a move of the last few ticks, per bot per second alive. */
  reversalsPerSecond: number;
  /** Mean / 99th percentile time of one update() call in milliseconds (0 when the rounds were not timed). */
  meanUpdateMs: number;
  p99UpdateMs: number;
  /** Deaths per DeathClass, when the rounds were diagnosed. */
  classes: Partial<Record<DeathClass, number>>;
}

const EARLY_TICKS = 15 * TICK_RATE;

export function summarise(reports: readonly RoundReport[]): BatchStats {
  const seats = reports[0]?.firstCrateTick.length ?? 0;
  const stats: BatchStats = {
    rounds: reports.length,
    decided: 0,
    deaths: 0,
    selfInflicted: 0,
    falls: 0,
    ownFirstCharge: 0,
    allBusyEarly: 0,
    lateFirstCharge: 0,
    wins: new Array<number>(seats).fill(0),
    meanTicks: 0,
    chargesPerMinute: 0,
    killsPerRound: 0,
    reversalsPerSecond: 0,
    meanUpdateMs: 0,
    p99UpdateMs: 0,
    classes: {},
  };
  let ticks = 0;
  let calls = 0;
  let ms = 0;
  let alive = 0;
  let charges = 0;
  let kills = 0;
  let reversals = 0;
  const hist = new Uint32Array(TIME_BINS + 1);
  for (const r of reports) {
    ticks += r.ticks;
    if (r.winner !== null) {
      stats.decided += 1;
      stats.wins[r.winner] += 1;
    }
    for (const d of r.deaths) {
      stats.deaths += 1;
      if (d.killedBy === d.player) stats.selfInflicted += 1;
      if (d.cause === 'fall') stats.falls += 1;
      if (d.byOwnFirstCharge) stats.ownFirstCharge += 1;
      if (d.kind) stats.classes[d.kind] = (stats.classes[d.kind] ?? 0) + 1;
    }
    let busy = true;
    for (let i = 0; i < seats; i++) {
      const died = r.deaths.find((d) => d.player === i);
      if (r.firstCrateTick[i]! > EARLY_TICKS && !(died && died.tick <= EARLY_TICKS)) busy = false;
      if (r.seats[i] !== 'still' && r.firstChargeTick[i]! > EARLY_TICKS && !(died && died.tick <= EARLY_TICKS)) {
        stats.lateFirstCharge += 1;
      }
      calls += r.updateCalls[i]!;
      ms += r.updateMs[i]!;
      if (r.seats[i] !== 'still') {
        alive += r.aliveTicks[i]!;
        charges += r.chargesLaid[i]!;
        reversals += r.reversals[i]!;
      }
      kills += r.kills[i]!;
    }
    if (busy) stats.allBusyEarly += 1;
    if (r.updateHist) for (let b = 0; b <= TIME_BINS; b++) hist[b] += r.updateHist[b]!;
  }
  stats.meanTicks = reports.length > 0 ? ticks / reports.length : 0;
  stats.meanUpdateMs = calls > 0 ? ms / calls : 0;
  stats.chargesPerMinute = alive > 0 ? charges / (alive / (60 * TICK_RATE)) : 0;
  stats.killsPerRound = reports.length > 0 ? kills / reports.length : 0;
  stats.reversalsPerSecond = alive > 0 ? reversals / (alive / TICK_RATE) : 0;
  let total = 0;
  for (let b = 0; b <= TIME_BINS; b++) total += hist[b]!;
  if (total > 0) {
    let seen = 0;
    for (let b = 0; b <= TIME_BINS; b++) {
      seen += hist[b]!;
      if (seen >= total * 0.99) {
        stats.p99UpdateMs = (b + 1) * TIME_BIN_MS;
        break;
      }
    }
  }
  return stats;
}

/** Text picture of a state, for failure messages: `#` wall, `x` crate, `o` charge, `*` flame, digits = players. */
export function drawState(state: GameState): string {
  const rows: string[][] = [];
  for (let cy = 0; cy < state.rows; cy++) {
    const row: string[] = [];
    for (let cx = 0; cx < state.cols; cx++) {
      const g = state.grid[cy * state.cols + cx];
      row.push(g === 1 ? '#' : g === 2 ? 'x' : g === 3 ? ' ' : '.');
    }
    rows.push(row);
  }
  for (const b of state.burning) rows[b.cy]![b.cx] = '%';
  for (const p of state.pickups) rows[p.cy]![p.cx] = '+';
  for (const f of state.flames) rows[f.cy]![f.cx] = '*';
  for (const b of state.bombs) rows[Math.round(b.y)]![Math.round(b.x)] = 'o';
  for (const p of state.players) {
    if (p.alive) rows[Math.round(p.y)]![Math.round(p.x)] = String(p.index);
  }
  return rows.map((r) => r.join('')).join('\n');
}

/** One line per charge / player, to go with drawState. */
export function describeState(state: GameState): string {
  const lines = [`tick ${state.tick} phase ${state.phase}`];
  for (const b of state.bombs) {
    lines.push(
      `  charge #${b.id} of ${b.owner} at (${b.x},${b.y}) timer ${b.timer} range ${b.range}${b.pierce ? ' pierce' : ''}` +
        `${b.slideDir !== null ? ` sliding ${b.slideDir}` : ''} pass [${b.passThrough.join(',')}]`,
    );
  }
  for (const p of state.players) {
    if (!p.alive) continue;
    lines.push(
      `  player ${p.index} at (${p.x.toFixed(3)},${p.y.toFixed(3)}) speed ${p.speedLevel} bombs ${p.activeBombs}/${p.maxBombs}` +
        ` range ${p.range}${p.kick ? ' kick' : ''}${p.shield ? ' shield' : ''}${p.invulnTicks > 0 ? ` invuln ${p.invulnTicks}` : ''}`,
    );
  }
  return lines.join('\n');
}
