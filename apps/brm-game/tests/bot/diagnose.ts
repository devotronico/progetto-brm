/**
 * Post-mortem of the deaths by the victim's own flames (and of the falls).
 *
 * A recorded round is replayed with the real simulation. For each such death the
 * ground truth is worked out independently of the bot's own forecast:
 *
 *  - the "frozen future" seen from a tick is what the real simulation does from
 *    that state when nobody acts any more (no new charges, no kicks) — exactly
 *    what a perfect observer knows at that moment;
 *  - a backward dynamic programme over (cell, tick) on that future says from
 *    which cell centres, at which ticks, a walker with the victim's speed can still
 *    survive (wait, or walk cell to cell; a step takes ceil(1/v) ticks and the
 *    walker counts as being on the next cell from the first tick it is more than
 *    half way there, as with Math.round in the simulation).
 *
 * The frozen future only changes when something new happens (a charge is laid,
 * kicked or stops), so it is rebuilt at those ticks only. With E(t) = "from where
 * the victim stands after tick t, an escape exists in the frozen future of t":
 *
 *   a-no-escape    E was already false right after the fatal charge was laid (or
 *                  the victim's own later charge is what removed the last escape);
 *   b-invalidated  the escape vanished when a rival acted (a new charge, a kick, a
 *                  charge stopping where it did) — the old future still had one;
 *   c-walked-in    the victim lost its last escape by stepping into a cell that a
 *                  known blast was going to reach;
 *   d-timing       it lost it while staying in the same cell (too late to leave)
 *                  or by stepping into flames that were still burning;
 *   e-fall         killed by a collapsing ring.
 */
import { SIM, TICK_RATE } from '../../src/config';
import { playerSpeed, stepGame } from '../../src/sim/game';
import { CELL, type ArenaDef, type GameEvent, type GameState } from '../../src/sim/types';
import { describeState, drawState, replayInputs, type Death, type DeathClass, type RoundReport } from './harness';

export interface Diagnosis {
  death: Death;
  kind: DeathClass;
  /** Picture of the round when the last escape was lost, and just before the death. */
  text: string;
}

/** Ticks of frozen future examined: every pending charge has gone off and burnt out long before. */
const HORIZON = 240;
/** How far before a death the fatal charge can have been laid (fuse, plus its flames). */
const LOOK_BACK = SIM.bombFuseTicks + SIM.flameTicks + 30;

class FrozenFuture {
  readonly size: number;
  /** lethal[t * size + c]: a player on c at the end of tick t0 + t dies. */
  readonly lethal: Uint8Array;
  /** Lethal ticks of each cell before relative tick t: pre[t * size + c]. */
  readonly pre: Int32Array;
  /** open[t * size + c]: c can be walked into during tick t0 + t (as it is after tick t0 + t - 1). */
  readonly open: Uint8Array;
  /** safe[t * size + c]: standing alive on the centre of c after tick t0 + t, an escape exists. */
  readonly safe: Uint8Array;

  constructor(
    readonly t0: number,
    from: GameState,
    readonly cols: number,
    readonly step: number,
    readonly half: number,
  ) {
    const size = from.cols * from.rows;
    this.size = size;
    this.lethal = new Uint8Array((HORIZON + 1) * size);
    this.open = new Uint8Array((HORIZON + 1) * size);
    this.pre = new Int32Array((HORIZON + 2) * size);
    this.safe = new Uint8Array((HORIZON + 1) * size);
    const s = structuredClone(from);
    for (const p of s.players) if (p.alive) p.invulnTicks = 1 << 20;
    this.markLethal(s, [], 0);
    for (let t = 1; t <= HORIZON; t++) {
      this.markOpen(s, t);
      // Keep the frozen round running: nobody can end it any more.
      s.phase = 'playing';
      const events = stepGame(s, []);
      this.markLethal(s, events, t);
    }
    for (let t = 0; t <= HORIZON; t++) {
      for (let c = 0; c < size; c++)
        this.pre[(t + 1) * size + c] = this.pre[t * size + c]! + this.lethal[t * size + c]!;
    }
    this.solve();
  }

  private markLethal(s: GameState, events: readonly GameEvent[], t: number): void {
    const base = t * this.size;
    for (const f of s.flames) this.lethal[base + f.cy * s.cols + f.cx] = 1;
    for (const e of events) {
      if (e.type === 'ringCollapsed') for (const c of e.cells) this.lethal[base + c.cy * s.cols + c.cx] = 1;
    }
  }

  private markOpen(s: GameState, t: number): void {
    const base = t * this.size;
    for (let c = 0; c < this.size; c++) this.open[base + c] = s.grid[c] === CELL.Empty ? 1 : 0;
    for (const b of s.bombs) this.open[base + Math.round(b.y) * s.cols + Math.round(b.x)] = 0;
  }

  /** Is cell c lethal at any relative tick of [a, b]? Ticks beyond the horizon are fine. */
  burns(c: number, a: number, b: number): boolean {
    if (b > HORIZON) b = HORIZON;
    if (a > b) return false;
    return this.pre[(b + 1) * this.size + c]! - this.pre[a * this.size + c]! > 0;
  }

  isSafe(c: number, t: number): boolean {
    return t >= HORIZON || this.safe[t * this.size + c] === 1;
  }

  private solve(): void {
    const { size, safe, cols, step, half } = this;
    for (let c = 0; c < size; c++) safe[HORIZON * size + c] = 1;
    const strides = [-cols, 1, cols, -1];
    for (let t = HORIZON - 1; t >= 0; t--) {
      for (let c = 0; c < size; c++) {
        let ok = this.lethal[(t + 1) * size + c] === 0 && safe[(t + 1) * size + c] === 1;
        for (let d = 0; d < 4 && !ok; d++) {
          const n = c + strides[d]!;
          if (n < 0 || n >= size || this.open[(t + 1) * size + n] === 0) continue;
          // On c for ticks t+1 .. t+half-1, on n from t+half until the centre is reached at t+step.
          if (this.burns(c, t + 1, t + half - 1) || this.burns(n, t + half, t + step)) continue;
          ok = this.isSafe(n, t + step);
        }
        safe[t * size + c] = ok ? 1 : 0;
      }
    }
  }
}

/** Can player `index` still get away, after tick t (state `s`), in the frozen future `f`? */
function escapes(f: FrozenFuture, s: GameState, index: number): boolean {
  const p = s.players[index]!;
  const rel = s.tick - f.t0;
  if (rel >= HORIZON) return true;
  const ax = Math.round(p.x);
  const ay = Math.round(p.y);
  const a = ay * s.cols + ax;
  const ox = p.x - ax;
  const oy = p.y - ay;
  const off = Math.abs(ox) + Math.abs(oy);
  if (off < 1e-9) return f.isSafe(a, rel);
  const v = playerSpeed(p) / TICK_RATE;
  const enterable = (cx: number, cy: number): boolean => {
    if (s.grid[cy * s.cols + cx] !== CELL.Empty) return false;
    const b = s.bombs.find((q) => Math.round(q.x) === cx && Math.round(q.y) === cy);
    return !b || b.passThrough.includes(index);
  };
  // Back to the centre of the cell it is on …
  const k1 = Math.ceil(off / v - 1e-9);
  if (enterable(ax, ay) && !f.burns(a, rel + 1, rel + k1) && f.isSafe(a, rel + k1)) return true;
  // … or on to the next one.
  const bx = ax + Math.sign(ox);
  const by = ay + Math.sign(oy);
  const b = by * s.cols + bx;
  const k2 = Math.ceil((1 - off) / v - 1e-9);
  const h2 = Math.floor((0.5 - off) / v) + 1;
  if (!enterable(bx, by)) return false;
  if (f.burns(a, rel + 1, rel + h2 - 1) || f.burns(b, rel + h2, rel + k2)) return false;
  return f.isSafe(b, rel + k2);
}

function cellOf(s: GameState, index: number): number {
  const p = s.players[index]!;
  return Math.round(p.y) * s.cols + Math.round(p.x);
}

/**
 * Classifies every death by the victim's own flames and every fall of a recorded
 * round (playRound with `record: true`); sets `kind` on those deaths and returns
 * one diagnosis per death, with pictures of the moments that matter.
 */
export function diagnoseRound(arena: ArenaDef, report: RoundReport, roundSeconds: number): Diagnosis[] {
  const wanted = report.deaths.filter((d) => d.cause === 'fall' || d.killedBy === d.player);
  if (wanted.length === 0 || !report.inputs) return [];
  for (const d of wanted) if (d.cause === 'fall') d.kind = 'e-fall';
  const blasts = wanted.filter((d) => d.cause === 'blast');
  if (blasts.length === 0) return wanted.map((death) => ({ death, kind: 'e-fall' as DeathClass, text: '' }));

  // Keep the states and events of the ticks that matter only.
  const keep = (tick: number): boolean => blasts.some((d) => tick <= d.tick && tick >= d.tick - LOOK_BACK);
  const states = new Map<number, GameState>();
  const events = new Map<number, GameEvent[]>();
  replayInputs(arena, report, roundSeconds, (state, tickEvents) => {
    if (!keep(state.tick)) return;
    states.set(state.tick, structuredClone(state));
    events.set(state.tick, tickEvents.slice());
  });

  const out: Diagnosis[] = [];
  for (const death of wanted) {
    if (death.cause === 'fall') {
      out.push({ death, kind: 'e-fall', text: '' });
      continue;
    }
    const kind = classify(death, states, events, report);
    death.kind = kind.kind;
    out.push({ death, kind: kind.kind, text: kind.text });
  }
  return out;
}

function classify(
  death: Death,
  states: Map<number, GameState>,
  events: Map<number, GameEvent[]>,
  report: RoundReport,
): { kind: DeathClass; text: string } {
  const P = death.player;
  const D = death.tick;
  const atDeath = states.get(D);
  if (!atDeath) return { kind: 'unknown', text: 'no state at death' };
  const deathCell = cellOf(atDeath, P);
  const cols = atDeath.cols;

  // The explosion that put the fatal flame there, and the tick its charge was laid.
  let bombId = -1;
  let blastTick = -1;
  for (let t = D; t >= D - SIM.flameTicks && bombId < 0; t--) {
    for (const e of events.get(t) ?? []) {
      if (e.type === 'explosion' && e.owner === P && e.cells.some((c) => c.cy * cols + c.cx === deathCell)) {
        bombId = e.bombId;
        blastTick = t;
      }
    }
  }
  let L = -1;
  for (let t = blastTick; t >= D - LOOK_BACK && L < 0 && bombId >= 0; t--) {
    for (const e of events.get(t) ?? []) if (e.type === 'bombPlaced' && e.bombId === bombId) L = t;
  }
  if (L < 0 || !states.has(L)) return { kind: 'unknown', text: `no laying tick found for the death of ${P} at ${D}` };

  const p0 = states.get(L)!.players[P]!;
  const v = playerSpeed(p0) / TICK_RATE;
  const step = Math.ceil(1 / v - 1e-9);
  const half = Math.floor(0.5 / v) + 1;

  // Ticks at which the frozen future changes, and the future seen from each.
  const changes: number[] = [L];
  const changeWhat = new Map<number, string>();
  for (let t = L + 1; t < D; t++) {
    for (const e of events.get(t) ?? []) {
      if (e.type === 'bombPlaced' || e.type === 'bombKicked' || e.type === 'bombStopped') {
        if (changes[changes.length - 1] !== t) changes.push(t);
        const who = e.type === 'bombPlaced' ? e.owner : e.type === 'bombKicked' ? e.by : -1;
        const what =
          e.type === 'bombPlaced'
            ? who === P
              ? 'own-charge'
              : 'rival-charge'
            : e.type === 'bombKicked'
              ? 'kick'
              : 'stop';
        // The victim's own new charge decides the classification when it is among the changes.
        if (changeWhat.get(t) !== 'own-charge') changeWhat.set(t, what);
      }
    }
  }
  const futures = new Map<number, FrozenFuture>();
  const futureAt = (t: number): FrozenFuture => {
    let e = changes[0]!;
    for (const c of changes) if (c <= t) e = c;
    let f = futures.get(e);
    if (!f) {
      f = new FrozenFuture(e, states.get(e)!, cols, step, half);
      futures.set(e, f);
    }
    return f;
  };
  const E = (t: number): boolean => escapes(futureAt(t), states.get(t)!, P);

  const seat = report.seats[P];
  const head = `[${report.arenaId} seed ${report.seed}] player ${P} (${seat}) died at ${D}, charge #${bombId} laid at ${L}, blast at ${blastTick} (fuse end ${L + SIM.bombFuseTicks})`;
  const picture = (t: number, label: string): string => {
    const s = states.get(t);
    return s ? `-- ${label} (tick ${t}):\n${drawState(s)}\n${describeState(s)}` : '';
  };

  if (!E(L)) {
    return {
      kind: 'a-no-escape',
      text: `${head}\n  a-no-escape: no way out right after laying\n${picture(L, 'laid')}\n${picture(D - 1, 'before death')}`,
    };
  }
  let tStar = L;
  for (let t = D - 1; t >= L; t--) {
    if (E(t)) {
      tStar = t;
      break;
    }
  }
  const t1 = tStar + 1;
  let kind: DeathClass;
  let detail: string;
  if (t1 < D && changes.includes(t1) && t1 > L) {
    // Was the position still fine in the future known just before the change?
    const before = futureAt(tStar);
    if (escapes(before, states.get(t1)!, P)) {
      const what = changeWhat.get(t1) ?? '?';
      kind = what === 'own-charge' ? 'a-no-escape' : 'b-invalidated';
      detail = `escape lost at ${t1} by a change: ${what}`;
      // Where the rival that did it stood when the fatal charge was laid.
      for (const e of events.get(t1) ?? []) {
        if (e.type !== 'bombPlaced' || e.owner === P) continue;
        const then = states.get(L)!.players[e.owner]!;
        const me = states.get(L)!.players[P]!;
        const d0 = Math.abs(then.x - me.x) + Math.abs(then.y - me.y);
        const d1 = Math.abs(then.x - e.cx) + Math.abs(then.y - e.cy);
        detail += ` [rival ${e.owner} was ${d0.toFixed(1)} cells away at laying, laid ${d1.toFixed(1)} cells from there]`;
      }
    } else {
      kind = cellOf(states.get(t1)!, P) === cellOf(states.get(tStar)!, P) ? 'd-timing' : 'c-walked-in';
      detail = `escape lost at ${t1} by its own move (a change happened at the same tick)`;
    }
  } else {
    const s1 = t1 === D ? atDeath : states.get(t1)!;
    const c0 = cellOf(states.get(tStar)!, P);
    const c1 = cellOf(s1, P);
    const flameThere = s1.flames.some((f) => f.cy * cols + f.cx === c1 && (t1 < D || f.timer < SIM.flameTicks));
    if (c1 === c0) {
      kind = 'd-timing';
      detail = `escape lost at ${t1} while staying on its cell`;
    } else if (flameThere) {
      kind = 'd-timing';
      detail = `escape lost at ${t1} stepping into a flame that was still burning`;
    } else {
      kind = 'c-walked-in';
      detail = `escape lost at ${t1} stepping into a cell a known blast reaches`;
    }
  }
  return {
    kind,
    text: `${head}\n  ${kind}: ${detail}\n${picture(tStar, 'last tick with an escape')}\n${picture(t1, 'escape gone')}\n${picture(D - 1, 'before death')}`,
  };
}
