/**
 * INVARIANTS under seeded random play. Long rounds on every arena, driven by
 * random pilots that spam charges and kick them, run through sudden death; after
 * every single tick the state is checked against properties implied by the RULES
 * in src/sim/types.ts:
 *   - "`GameState` is plain JSON-serialisable data" (sampled: no NaN, Infinity,
 *     undefined or holes);
 *   - "A player always sits on a lane", only ever on an enterable cell, never
 *     faster than its speed, and the dead stay where they fell;
 *   - a charge per cell at most, on Empty floor, never beyond its owner's
 *     capacity ("activeBombs: Charges currently on the field that belong to this
 *     player"); timers are integers within their range; no flame on a wall; no
 *     pickup on a wall, a crate, a pit or a flame; no loot outside crates; ids unique;
 *   - every event agrees with the change it reports.
 * Nothing in here clones or hashes the state: the checks read it in place.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { PICKUP_KINDS, SIM, TICK_RATE } from '../../src/config';
import { ARENAS } from '../../src/sim/arenas';
import { stepGame } from '../../src/sim/game';
import {
  ALL_DIRS,
  CELL,
  DIR,
  type ArenaDef,
  type GameEvent,
  type GameState,
  type PickupState,
  type PlayerInput,
  type PlayerState,
} from '../../src/sim/types';
import { newGame, randomPilot, testRandom } from './helpers';

type Stats = Pick<PlayerState, 'maxBombs' | 'range' | 'speedLevel' | 'kick' | 'pierce' | 'shield'>;

const isCount = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0;

/** First reason why `value` would not survive JSON unchanged, or null. */
function jsonProblem(value: unknown, path: string): string | null {
  if (value === null) return null;
  switch (typeof value) {
    case 'number':
      return Number.isFinite(value) ? null : `${path} = ${value}`;
    case 'string':
    case 'boolean':
      return null;
    case 'object': {
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
          if (!(i in value)) return `${path}[${i}] is a hole`;
          const problem = jsonProblem(value[i], `${path}[${i}]`);
          if (problem) return problem;
        }
        return null;
      }
      if (Object.getPrototypeOf(value) !== Object.prototype) return `${path} is not a plain object`;
      for (const [key, inner] of Object.entries(value)) {
        const problem = jsonProblem(inner, `${path}.${key}`);
        if (problem) return problem;
      }
      return null;
    }
    default:
      return `${path} is ${typeof value}`;
  }
}

/** Reads the state before and after each step and records every broken invariant. */
class Watcher {
  readonly problems: string[] = [];
  readonly counts = new Map<string, number>();
  private label = '';
  private alive: boolean[] = [];
  private xs: number[] = [];
  private ys: number[] = [];
  private speeds: number[] = [];
  private stats: Stats[] = [];
  private bombIds = new Set<number>();
  private pickups = new Map<number, PickupState>();

  start(label: string): void {
    this.label = label;
  }

  private fail(s: GameState, what: string): void {
    if (this.problems.length < 25) this.problems.push(`${this.label} · tick ${s.tick}: ${what}`);
  }

  before(s: GameState): void {
    this.alive = s.players.map((p) => p.alive);
    this.xs = s.players.map((p) => p.x);
    this.ys = s.players.map((p) => p.y);
    this.speeds = s.players.map((p) => SIM.baseSpeed + SIM.speedStep * p.speedLevel);
    this.stats = s.players.map(({ maxBombs, range, speedLevel, kick, pierce, shield }) => ({
      maxBombs,
      range,
      speedLevel,
      kick,
      pierce,
      shield,
    }));
    this.bombIds = new Set(s.bombs.map((b) => b.id));
    this.pickups = new Map(s.pickups.map((pk) => [pk.id, pk]));
  }

  after(s: GameState, events: readonly GameEvent[], checkJson: boolean): void {
    const { cols, rows } = s;
    const at = (cx: number, cy: number): number | undefined =>
      Number.isInteger(cx) && Number.isInteger(cy) && cx >= 0 && cy >= 0 && cx < cols && cy < rows
        ? s.grid[cy * cols + cx]
        : undefined;

    // clock, phase, sudden death
    if (!isCount(s.tick) || !isCount(s.endTicks)) this.fail(s, 'tick / endTicks not a count');
    if (!['playing', 'ending', 'over'].includes(s.phase)) this.fail(s, `phase ${s.phase}`);
    const c = s.collapse;
    if (
      ![c.totalRings, c.collapsedRings, c.warningTicks].every(isCount) ||
      !Number.isInteger(c.warningRing) ||
      c.warningRing < -1
    ) {
      this.fail(s, `collapse ${JSON.stringify(c)}`);
    }
    if (c.collapsedRings > c.totalRings) this.fail(s, 'more rings collapsed than planned');
    if (s.phase !== 'over' && s.winner !== null) this.fail(s, 'a winner while the round runs');
    if (s.phase === 'over' && s.winner !== null && !s.players[s.winner]?.alive) this.fail(s, 'the winner is dead');

    // grid and loot
    for (let i = 0; i < s.grid.length; i++) {
      const v = s.grid[i];
      if (v !== CELL.Empty && v !== CELL.Wall && v !== CELL.Crate && v !== CELL.Pit) this.fail(s, `grid[${i}] = ${v}`);
      if (s.loot[i] !== null && v !== CELL.Crate) this.fail(s, `loot outside a crate at ${i}`);
    }
    for (let cx = 0; cx < cols; cx++) {
      if (at(cx, 0) !== CELL.Wall || at(cx, rows - 1) !== CELL.Wall) this.fail(s, 'border wall gone');
    }

    // events against the state
    const deaths = new Map<number, number>();
    const exploded = new Set<number>();
    const goneThroughEvents = new Set<number>();
    const collapsed = events.some((e) => e.type === 'ringCollapsed');
    for (const e of events) {
      this.counts.set(e.type, (this.counts.get(e.type) ?? 0) + 1);
      switch (e.type) {
        case 'explosion':
          if (!this.bombIds.has(e.bombId)) this.fail(s, `explosion of unknown charge ${e.bombId}`);
          if (exploded.has(e.bombId)) this.fail(s, `charge ${e.bombId} exploded twice`);
          exploded.add(e.bombId);
          if (s.bombs.some((b) => b.id === e.bombId)) this.fail(s, `exploded charge ${e.bombId} still on the field`);
          break;
        case 'playerDied':
          deaths.set(e.player, (deaths.get(e.player) ?? 0) + 1);
          if (e.cause === 'fall') this.counts.set('fall', (this.counts.get('fall') ?? 0) + 1);
          break;
        case 'pickupCollected': {
          goneThroughEvents.add(e.pickupId);
          if (!this.pickups.has(e.pickupId)) this.fail(s, `collected unknown pickup ${e.pickupId}`);
          if (s.pickups.some((pk) => pk.id === e.pickupId)) this.fail(s, 'collected pickup still on the floor');
          const p = s.players[e.player];
          const was = this.stats[e.player];
          if (!p || !was) break;
          const expected: Partial<Stats> =
            e.kind === 'bomb'
              ? { maxBombs: Math.min(SIM.maxBombs, was.maxBombs + 1) }
              : e.kind === 'range'
                ? { range: Math.min(SIM.maxRange, was.range + 1) }
                : e.kind === 'speed'
                  ? { speedLevel: Math.min(SIM.maxSpeedLevel, was.speedLevel + 1) }
                  : { [e.kind]: true };
          for (const [key, value] of Object.entries(expected)) {
            if (p[key as keyof Stats] !== value)
              this.fail(s, `pickup ${e.kind} left ${key} = ${String(p[key as keyof Stats])}`);
          }
          break;
        }
        case 'pickupDestroyed':
          goneThroughEvents.add(e.pickupId);
          if (s.pickups.some((pk) => pk.id === e.pickupId)) this.fail(s, 'destroyed pickup still on the floor');
          break;
        case 'bombPlaced':
          if (!s.bombs.some((b) => b.id === e.bombId) && !collapsed) this.fail(s, 'placed charge missing');
          break;
        default:
          break;
      }
    }
    const bombsNow = new Set(s.bombs.map((b) => b.id));
    for (const id of this.bombIds) {
      if (!bombsNow.has(id) && !exploded.has(id) && !collapsed) this.fail(s, `charge ${id} vanished`);
    }
    const pickupsNow = new Set(s.pickups.map((pk) => pk.id));
    for (const id of this.pickups.keys()) {
      if (!pickupsNow.has(id) && !goneThroughEvents.has(id) && !collapsed) this.fail(s, `pickup ${id} vanished`);
    }

    // players
    const owned = s.players.map(() => 0);
    for (const b of s.bombs) if (owned[b.owner] !== undefined) owned[b.owner]! += 1;
    let kills = 0;
    let credited = 0;
    for (const p of s.players) {
      const i = p.index;
      const n = deaths.get(i) ?? 0;
      if (this.alive[i] && !p.alive && n !== 1) this.fail(s, `player ${i} died with ${n} playerDied events`);
      if (!(this.alive[i] && !p.alive) && n > 0) this.fail(s, `playerDied for player ${i} without a death`);
      if (!this.alive[i] && p.alive) this.fail(s, `player ${i} came back to life`);
      kills += p.kills;
      if (!p.alive && p.deathCause === 'blast' && p.killedBy !== null && p.killedBy !== i) credited += 1;

      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        this.fail(s, `player ${i} at (${p.x}, ${p.y})`);
        continue;
      }
      if (p.x < 0 || p.y < 0 || p.x > cols - 1 || p.y > rows - 1) this.fail(s, `player ${i} outside the grid`);
      if (!ALL_DIRS.includes(p.facing)) this.fail(s, `player ${i} faces ${String(p.facing)}`);
      if (!isCount(p.invulnTicks) || !isCount(p.kills) || !Number.isInteger(p.deathTick))
        this.fail(s, `player ${i} counters`);
      if (p.activeBombs !== owned[i])
        this.fail(s, `player ${i} activeBombs ${p.activeBombs} but ${owned[i]} on the field`);
      if (owned[i]! > p.maxBombs) this.fail(s, `player ${i} over capacity`);
      if (p.maxBombs < 1 || p.maxBombs > SIM.maxBombs || p.range < 1 || p.range > SIM.maxRange)
        this.fail(s, `player ${i} stats`);
      if (p.speedLevel < 0 || p.speedLevel > SIM.maxSpeedLevel) this.fail(s, `player ${i} speed level`);

      const moved = Math.abs(p.x - this.xs[i]!) + Math.abs(p.y - this.ys[i]!);
      if (!this.alive[i]) {
        if (moved !== 0 || p.moving) this.fail(s, `dead player ${i} moved`);
        continue;
      }
      if (moved > this.speeds[i]! / TICK_RATE + 1e-9) this.fail(s, `player ${i} moved ${moved}`);
      if (p.alive && p.moving !== moved > 0) this.fail(s, `player ${i} moving flag ${p.moving} after moving ${moved}`);
      if (!p.alive) continue;
      if (!Number.isInteger(p.x) && !Number.isInteger(p.y)) this.fail(s, `player ${i} off lane (${p.x}, ${p.y})`);
      const cx = Math.round(p.x);
      const cy = Math.round(p.y);
      if (at(cx, cy) !== CELL.Empty) this.fail(s, `player ${i} stands on cell value ${at(cx, cy)}`);
      // The neighbour it overlaps while between two centres was enterable when it stepped in:
      // only a collapse can have turned it into a pit since.
      const ox = Number.isInteger(p.x) ? cx : p.x > cx ? cx + 1 : cx - 1;
      const oy = Number.isInteger(p.y) ? cy : p.y > cy ? cy + 1 : cy - 1;
      const other = at(ox, oy);
      if ((ox !== cx || oy !== cy) && other !== CELL.Empty && other !== CELL.Pit) {
        this.fail(s, `player ${i} overlaps cell value ${other}`);
      }
    }
    if (kills !== credited) this.fail(s, `kills ${kills} but ${credited} credited deaths`);

    // charges
    const ids = new Set<number>();
    const bombCells = new Set<number>();
    let lastId = -Infinity;
    for (const b of s.bombs) {
      if (b.id <= lastId) this.fail(s, 'charge ids not ascending');
      lastId = b.id;
      if (ids.has(b.id) || b.id >= s.nextId) this.fail(s, `charge id ${b.id}`);
      ids.add(b.id);
      if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) {
        this.fail(s, `charge ${b.id} at (${b.x}, ${b.y})`);
        continue;
      }
      if (b.slideDir === null && (!Number.isInteger(b.x) || !Number.isInteger(b.y)))
        this.fail(s, `resting charge ${b.id} off centre`);
      if (!Number.isInteger(b.x) && !Number.isInteger(b.y)) this.fail(s, `charge ${b.id} off lane`);
      const cx = Math.round(b.x);
      const cy = Math.round(b.y);
      if (at(cx, cy) !== CELL.Empty) this.fail(s, `charge ${b.id} on cell value ${at(cx, cy)}`);
      if (bombCells.has(cy * cols + cx)) this.fail(s, `two charges on (${cx},${cy})`);
      bombCells.add(cy * cols + cx);
      if (!Number.isInteger(b.timer) || b.timer < 1 || b.timer > b.fuseTicks)
        this.fail(s, `charge ${b.id} timer ${b.timer}`);
      if (!s.players[b.owner]) this.fail(s, `charge ${b.id} owner ${b.owner}`);
      for (const i of b.passThrough) {
        const q = s.players[i];
        if (!q) this.fail(s, `charge ${b.id} lets unknown player ${i} through`);
        else if (q.alive && !(Math.abs(q.x - b.x) < 1 && Math.abs(q.y - b.y) < 1))
          this.fail(s, `pass-through of ${i} without overlap`);
      }
      if (new Set(b.passThrough).size !== b.passThrough.length) this.fail(s, `charge ${b.id} lists a player twice`);
    }

    // flames and burning crates
    const flameCells = new Set<number>();
    for (const f of s.flames) {
      const v = at(f.cx, f.cy);
      if (v === undefined) {
        this.fail(s, `flame outside the grid at (${f.cx},${f.cy})`);
        continue;
      }
      if (v === CELL.Wall) this.fail(s, `flame on a wall at (${f.cx},${f.cy})`);
      if (flameCells.has(f.cy * cols + f.cx)) this.fail(s, 'two flames on one cell');
      flameCells.add(f.cy * cols + f.cx);
      if (!Number.isInteger(f.timer) || f.timer < 1 || f.timer > SIM.flameTicks) this.fail(s, `flame timer ${f.timer}`);
      if (!s.players[f.owner]) this.fail(s, `flame owner ${f.owner}`);
    }
    const burningCells = new Set<number>();
    for (const b of s.burning) {
      const key = b.cy * cols + b.cx;
      if (at(b.cx, b.cy) !== CELL.Crate) this.fail(s, `burning crate on cell value ${at(b.cx, b.cy)}`);
      if (!flameCells.has(key)) this.fail(s, 'burning crate without its flame');
      if (burningCells.has(key)) this.fail(s, 'crate burning twice');
      burningCells.add(key);
      if (!Number.isInteger(b.timer) || b.timer < 1 || b.timer > SIM.flameTicks) this.fail(s, `burn timer ${b.timer}`);
    }
    for (const f of s.flames) {
      if (at(f.cx, f.cy) === CELL.Crate && !burningCells.has(f.cy * cols + f.cx))
        this.fail(s, 'flame on an intact crate');
    }

    // pickups
    const pickupCells = new Set<number>();
    for (const pk of s.pickups) {
      if (ids.has(pk.id) || pk.id >= s.nextId) this.fail(s, `pickup id ${pk.id}`);
      ids.add(pk.id);
      const key = pk.cy * cols + pk.cx;
      if (at(pk.cx, pk.cy) !== CELL.Empty) this.fail(s, `pickup on cell value ${at(pk.cx, pk.cy)}`);
      if (flameCells.has(key)) this.fail(s, 'pickup under a flame');
      if (pickupCells.has(key)) this.fail(s, 'two pickups on one cell');
      pickupCells.add(key);
      // No key in a battle: the dead do not come back.
      if (pk.kind === 'revive' || !PICKUP_KINDS.includes(pk.kind)) this.fail(s, `pickup kind ${pk.kind}`);
    }

    if (checkJson) this.checkJson(s);
  }

  checkJson(s: GameState): void {
    const problem = jsonProblem(s, 'state');
    if (problem) this.fail(s, `not JSON-serialisable: ${problem}`);
  }
}

interface FuzzRun {
  arena: ArenaDef;
  seed: number;
  players: number;
  roundSeconds: number;
  /** Ticks during which nobody can be hurt by blasts (falls still kill), to reach the late rings. */
  shelterUntil: number;
}

function fuzz(watcher: Watcher, run: FuzzRun, maxTicks: number): GameState {
  const s = newGame(run.arena, { players: run.players, seed: run.seed, roundSeconds: run.roundSeconds });
  const rand = testRandom(run.seed * 7 + run.players);
  for (const p of s.players) {
    p.kick = true;
    p.maxBombs = 2 + Math.floor(rand() * 3);
    p.range = 1 + Math.floor(rand() * 4);
    p.speedLevel = Math.floor(rand() * (SIM.maxSpeedLevel + 1));
    p.pierce = rand() < 0.3;
  }
  const pilots = s.players.map((_, i) =>
    randomPilot(testRandom(run.seed * 131 + i), { bombChance: 0.06, turnChance: 0.04 }),
  );
  watcher.start(`${run.arena.id} seed ${run.seed} ×${run.players}${run.shelterUntil ? ' sheltered' : ''}`);
  while (s.phase !== 'over' && s.tick < maxTicks) {
    if (s.tick < run.shelterUntil) for (const p of s.players) if (p.alive) p.invulnTicks = Math.max(p.invulnTicks, 2);
    const inputs = pilots.map((drive) => drive());
    watcher.before(s);
    const events = stepGame(s, inputs);
    watcher.after(s, events, s.tick % 32 === 0);
  }
  watcher.checkJson(s);
  return s;
}

describe('invariants · random rounds on every arena', () => {
  const RUNS = 5;
  const watcher = new Watcher();
  const ends: string[] = [];
  let ticks = 0;

  beforeAll(() => {
    for (const arena of ARENAS) {
      for (let k = 0; k < RUNS; k++) {
        const seed = 1 + k * 7 + arena.cols;
        const run =
          k % 3 === 0
            ? { arena, seed, players: 4, roundSeconds: 2, shelterUntil: 0 }
            : k % 3 === 1
              ? { arena, seed, players: 4, roundSeconds: 12, shelterUntil: Number.POSITIVE_INFINITY }
              : { arena, seed, players: 2 + (k % 2), roundSeconds: 1, shelterUntil: 900 };
        const s = fuzz(watcher, run, 4000);
        ticks += s.tick;
        ends.push(`${arena.id}/${run.seed}: ${s.phase} at ${s.tick}`);
      }
    }
  });

  it('hold after every tick', () => {
    expect(ticks).toBeGreaterThan(15000);
    expect(watcher.problems).toEqual([]);
  });

  it('the rounds really went through kicks, chains, pickups, sudden death and round ends', () => {
    const count = (type: string): number => watcher.counts.get(type) ?? 0;
    const seen = `${ticks} ticks: ${JSON.stringify(Object.fromEntries(watcher.counts))}`;
    expect(count('bombKicked'), seen).toBeGreaterThan(50);
    expect(count('bombStopped')).toBeGreaterThan(30);
    expect(count('explosion')).toBeGreaterThan(500);
    expect(count('crateDestroyed')).toBeGreaterThan(200);
    expect(count('pickupCollected')).toBeGreaterThan(20);
    expect(count('ringCollapsed')).toBeGreaterThan(12);
    expect(count('fall')).toBeGreaterThan(5);
    expect(count('roundOver'), ends.join(' · ')).toBe(RUNS * ARENAS.length);
  });
});

describe('invariants · corner assist', () => {
  // "the player first slides towards a row/column centre from which the wanted direction is
  //  open … Distance left over after reaching the centre is spent in the wanted direction."
  it('at every speed level, turning round a wall corner never cuts it and never swings back', () => {
    for (let level = 0; level <= SIM.maxSpeedLevel; level++) {
      for (let offset = 0.05; offset < 1; offset += 0.05) {
        const s = newGame(ARENAS[0]!, { players: 2, crateDensity: 0 });
        const p = s.players[0]!;
        p.speedLevel = level;
        // Piazza Grande: (2,2) is a wall, (2,3) floor; start in column 1 between rows 2 and 3, pressing Right.
        p.x = 1;
        p.y = 2 + offset;
        let lastX = p.x;
        let lastGap = Math.abs(p.y - 3);
        for (let t = 0; t < 30; t++) {
          stepGame(s, [{ move: DIR.Right, bomb: false }]);
          const where = `level ${level} offset ${offset.toFixed(2)} tick ${s.tick}: (${p.x}, ${p.y})`;
          expect(Math.abs(p.x - 2) < 1 && Math.abs(p.y - 2) < 1, where).toBe(false);
          expect(p.x >= lastX && Math.abs(p.y - 3) <= lastGap, where).toBe(true);
          expect(Number.isInteger(p.x) || Number.isInteger(p.y), where).toBe(true);
          lastX = p.x;
          lastGap = Math.abs(p.y - 3);
        }
        expect(p.y).toBe(3);
        expect(p.x).toBeGreaterThan(1);
      }
    }
  });
});

describe('invariants · hostile inputs', () => {
  // `PlayerInput.move`: "Wanted direction, or null to stand still" — anything else must not
  // move anybody, and "`GameState` is plain JSON-serialisable data" must survive it.
  const sparse: (PlayerInput | undefined)[] = [];
  sparse[2] = { move: DIR.Left, bomb: true };
  const JUNK: unknown[] = [
    null,
    undefined,
    {},
    0,
    'x',
    true,
    [],
    { move: 4 },
    { move: -1 },
    { move: 1.5 },
    { move: Number.NaN },
    { move: Number.POSITIVE_INFINITY },
    { move: '2' },
    { move: null, alt: 7 },
    { move: DIR.Up, alt: -3 },
    { move: DIR.Down, alt: 2.5 },
    { move: 9, alt: DIR.Right },
    { bomb: 'yes' },
    { move: DIR.Right, bomb: 1 },
    { move: DIR.Right, alt: DIR.Up, bomb: true },
    { move: DIR.Left, alt: DIR.Down, bomb: false },
    { move: DIR.Up, bomb: true },
    { move: DIR.Down },
  ];

  it('stepGame never throws and every invariant still holds with arrays too short, too long, with holes, nulls and junk values', () => {
    const watcher = new Watcher();
    const thrown: string[] = [];
    for (const arena of ARENAS) {
      const s = newGame(arena, { players: 4, seed: 77, roundSeconds: 2 });
      for (const p of s.players) p.kick = true;
      const rand = testRandom(arena.cols * 100 + arena.rows);
      watcher.start(`${arena.id} hostile`);
      while (s.phase !== 'over' && s.tick < 1500) {
        if (s.tick < 1000) for (const p of s.players) if (p.alive) p.invulnTicks = Math.max(p.invulnTicks, 2);
        const inputs =
          s.tick % 10 === 0
            ? sparse
            : Array.from({ length: Math.floor(rand() * 8) }, () => JUNK[Math.floor(rand() * JUNK.length)]);
        watcher.before(s);
        let events: GameEvent[];
        try {
          events = stepGame(s, inputs as readonly PlayerInput[]);
        } catch (error) {
          thrown.push(`${arena.id} tick ${s.tick}: ${String(error)}`);
          break;
        }
        watcher.after(s, events, s.tick % 16 === 0);
      }
    }
    expect(thrown).toEqual([]);
    expect(watcher.problems).toEqual([]);
    expect(watcher.counts.get('bombPlaced') ?? 0).toBeGreaterThan(50);
  });

  it('an input array of the wrong length only drives the players it reaches', () => {
    const s = newGame(ARENAS[0]!, { players: 4 });
    const start = s.players.map((p) => [p.x, p.y]);
    stepGame(s, [{ move: DIR.Right, bomb: false }]);
    expect(s.players.slice(1).map((p) => [p.x, p.y])).toEqual(start.slice(1));
    stepGame(s, new Array(12).fill({ move: DIR.Right, bomb: false }));
    expect(s.players.every((p) => p.facing === DIR.Right)).toBe(true);
  });
});
