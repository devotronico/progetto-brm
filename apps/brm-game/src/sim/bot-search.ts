/**
 * Time-aware route search for the CPU players.
 *
 * A cell is not simply free or blocked: it is lethal during the spans of the blast
 * forecast and fine in the "windows" between them. The search therefore works on
 * (cell, window) nodes and keeps, for each one, the earliest moment a walker can
 * stand on that cell centre inside that window — waiting on a safe cell until the
 * way ahead clears is part of a route. A cell whose last window never closes is a
 * "haven": somewhere to stay until further notice.
 *
 * Times are ticks relative to the state the forecast was built from; walking from
 * one cell centre to the next takes `pace` ticks (a real number: a walker that
 * keeps going carries the rest of a tick over, corners included) and the walker
 * changes cell half way through. Lethal spans are whole ticks, so the occupancy
 * of a cell is checked tick by tick: a walker that crosses the half-way line at
 * time x is on the old cell up to floor(x) and on the new one from ceil(x) (both
 * when x is a whole tick, as Math.round in the simulation depends on the
 * direction). A walker that has to wait sets off again on a whole tick.
 */
import { ENEMY, TICK_RATE } from '../config';
import { MAX_SPANS, NEVER, type BlastForecast } from './bot-forecast';
import { canPlayerEnter, strideSpeed } from './game';
import type { GameState, PlayerState } from './types';

const WINDOWS = MAX_SPANS + 1;
const EPS = 1e-6;
/** How much longer it takes to walk across a cell with a slime puddle. */
const GOO_DRAG = 1 / ENEMY.gooSlow;

/** Binary min-heap of integers ordered by a numeric key, without allocations after construction. */
export class MinHeap {
  private readonly items: Int32Array;
  private readonly keys: Float64Array;
  private count = 0;

  constructor(capacity: number) {
    this.items = new Int32Array(capacity);
    this.keys = new Float64Array(capacity);
  }

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.count = 0;
  }

  /** Entries beyond the capacity are dropped; callers size the heap for their worst case. */
  push(item: number, key: number): void {
    const { items, keys } = this;
    let i = this.count;
    if (i >= items.length) return;
    this.count = i + 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (keys[up] <= key) break;
      items[i] = items[up];
      keys[i] = keys[up];
      i = up;
    }
    items[i] = item;
    keys[i] = key;
  }

  pop(): number {
    const { items, keys } = this;
    const top = items[0];
    const n = this.count - 1;
    this.count = n;
    if (n > 0) {
      const item = items[n];
      const key = keys[n];
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= n) break;
        if (child + 1 < n && keys[child + 1] < keys[child]) child += 1;
        if (keys[child] >= key) break;
        items[i] = items[child];
        keys[i] = keys[child];
        i = child;
      }
      items[i] = item;
      keys[i] = key;
    }
    return top;
  }
}

/**
 * Earliest departure (not before `now`, nor before `open`, the tick the cell ahead
 * can be walked into) after which a walker that needs `cross` ticks of walking to
 * be on the cell ahead is first there on tick `enter` or later. A walker that has
 * to wait for that sets off on a whole tick.
 */
function departure(now: number, open: number, cross: number, enter: number): number {
  const go = now > open ? now : open;
  if (Math.ceil(go + cross - EPS) >= enter) return go;
  const late = enter - Math.max(1, Math.ceil(cross - EPS));
  const first = Math.ceil(go - EPS);
  return late > first ? late : first;
}

export class RouteSearch {
  /** Cells reached in their never-closing window, nearest first. */
  readonly havens: Int16Array;
  havenCount = 0;

  private readonly arrive: Float64Array;
  /** When the walker sets off towards the node: from its parent, or from where it stood for a seed. */
  private readonly leave: Float64Array;
  private readonly parent: Int32Array;
  private readonly closed: Uint8Array;
  private readonly heap: MinHeap;
  private delay = 0;
  /**
   * Optional closing time per cell (relative tick): the walker must have set off
   * towards a cell before it — used for cells a rival could block with a charge.
   */
  closing: Int16Array | null = null;
  /** Ticks elapsed since `closing` was worked out (its times are relative to that moment). */
  closingShift = 0;
  /** Extra slack (ticks) demanded before every lethal span on the way, on top of the margin. */
  avoid = 0;

  constructor(size: number) {
    const nodes = size * WINDOWS;
    this.havens = new Int16Array(size);
    this.arrive = new Float64Array(nodes);
    this.leave = new Float64Array(nodes);
    this.parent = new Int32Array(nodes);
    this.closed = new Uint8Array(nodes);
    this.heap = new MinHeap(nodes * 4);
  }

  /**
   * Explores from where `player` stands, at its own walking speed, after standing
   * still for `delay` ticks. Returns the node of the nearest haven, or -1 when
   * there is none. With `firstOnly` the search stops as soon as it has one.
   * `margin` ticks of slack are kept around every lethal span.
   */
  fromPlayer(
    state: GameState,
    forecast: BlastForecast,
    player: PlayerState,
    delay: number,
    margin: number,
    firstOnly: boolean,
  ): number {
    this.reset(delay);
    const { cols, spanCount, spanStart } = forecast;
    const pace = TICK_RATE / strideSpeed(player);
    const ax = Math.round(player.x);
    const ay = Math.round(player.y);
    const a = ay * cols + ax;
    const ox = player.x - ax;
    const oy = player.y - ay;
    const off = Math.abs(ox) + Math.abs(oy);
    const paceA = forecast.goo[a] === 1 ? pace * GOO_DRAG : pace;

    // The walker is on cell `a` now; it may stay where it stands for as long as that cell is safe.
    const windowA = windowOf(forecast, a, 0);
    if (windowA < 0) return -1;
    const stayA = windowA < spanCount[a] ? spanStart[a * MAX_SPANS + windowA] - 1 - margin : Infinity;
    if (stayA < delay) return -1;

    // To the centre of its own cell …
    const centreAt = delay + off * paceA;
    if (Math.floor(centreAt + EPS) <= stayA) this.seed(a * WINDOWS + windowA, centreAt, delay);

    // … or, when between two cells, on to the one ahead, possibly after waiting right where it is.
    if (off > EPS) {
      const bx = ax + Math.sign(ox);
      const by = ay + Math.sign(oy);
      const b = by * cols + bx;
      const open = canPlayerEnter(state, player, bx, by) ? 0 : forecast.openAt[b];
      const cross = (0.5 - off) * paceA;
      const reach = cross + (forecast.goo[b] === 1 ? pace * GOO_DRAG : pace) / 2;
      if (open < NEVER) this.expand(forecast, -1, delay, stayA, b, open, cross, reach, margin);
    }
    return this.explore(forecast, pace, margin, firstOnly);
  }

  /**
   * Explores from the centre of `cell`, reached at relative tick `time`, walking one cell every `pace` ticks
   * (more across slime).
   */
  fromCell(
    forecast: BlastForecast,
    cell: number,
    time: number,
    pace: number,
    margin: number,
    firstOnly: boolean,
  ): number {
    this.reset(time);
    const window = windowOf(forecast, cell, Math.ceil(time - EPS));
    if (window < 0) return -1;
    this.seed(cell * WINDOWS + window, time, time);
    return this.explore(forecast, pace, margin, firstOnly);
  }

  /** Earliest arrival on a cell where the walker can then stay; Infinity when out of reach. */
  havenArrival(forecast: BlastForecast, cell: number): number {
    const node = cell * WINDOWS + forecast.spanCount[cell];
    return this.closed[node] === 1 ? this.arrive[node] : Infinity;
  }

  havenNode(forecast: BlastForecast, cell: number): number {
    return cell * WINDOWS + forecast.spanCount[cell];
  }

  /** The node on which the walker gets onto `cell` the earliest, even if only for a while; -1 when it cannot. */
  earliestNode(forecast: BlastForecast, cell: number): number {
    const base = cell * WINDOWS;
    let best = -1;
    for (let w = 0, n = forecast.spanCount[cell]; w <= n; w++) {
      const node = base + w;
      if (this.closed[node] === 1 && (best < 0 || this.arrive[node] < this.arrive[best])) best = node;
    }
    return best;
  }

  /** When the walker gets onto a node the search has reached. */
  arrivalAt(node: number): number {
    return this.arrive[node];
  }

  /** Can the walker get onto this cell at all, even if only for a while? */
  touches(forecast: BlastForecast, cell: number): boolean {
    const base = cell * WINDOWS;
    for (let w = 0, n = forecast.spanCount[cell]; w <= n; w++) {
      if (this.closed[base + w] === 1) return true;
    }
    return false;
  }

  /** Node on which the walker stays out of trouble the longest — the last resort when there is no haven. */
  longestStand(forecast: BlastForecast): number {
    let best = -1;
    let bestUntil = -1;
    for (let node = 0, n = this.closed.length; node < n; node++) {
      if (this.closed[node] === 0) continue;
      const cell = (node / WINDOWS) | 0;
      const until = windowEnd(forecast, cell, node - cell * WINDOWS);
      if (until > bestUntil || (until === bestUntil && this.arrive[node] < this.arrive[best])) {
        best = node;
        bestUntil = until;
      }
    }
    return best;
  }

  /**
   * Writes the route to `node`, first step first: the cells to walk through and,
   * for each, the relative tick before which the walker must not set off towards
   * it (`delay` when it need not wait). Returns the number of steps.
   */
  trace(node: number, cells: Int16Array, go: Float64Array): number {
    const { parent, arrive, leave } = this;
    let length = 0;
    for (let at = node; at >= 0; at = parent[at]) length += 1;
    let i = length;
    for (let at = node; at >= 0; at = parent[at]) {
      i -= 1;
      cells[i] = (at / WINDOWS) | 0;
      const from = parent[at];
      const ready = from >= 0 ? arrive[from] : this.delay;
      go[i] = leave[at] > ready + EPS ? leave[at] : this.delay;
    }
    return length;
  }

  private reset(delay: number): void {
    this.arrive.fill(Infinity);
    this.closed.fill(0);
    this.heap.clear();
    this.havenCount = 0;
    this.delay = delay;
  }

  private seed(node: number, at: number, leave: number): void {
    if (at >= this.arrive[node]) return;
    this.arrive[node] = at;
    this.leave[node] = leave;
    this.parent[node] = -1;
    this.heap.push(node, at);
  }

  /**
   * Tries every window of `next` for a walker on node `from` (-1: where it stands
   * at the start) that is ready to go at `now`, may stay on its cell up to tick
   * `stay`, needs `cross` ticks of walking to be on `next` and `reach` ticks to
   * stand on its centre.
   */
  private expand(
    forecast: BlastForecast,
    from: number,
    now: number,
    stay: number,
    next: number,
    open: number,
    cross: number,
    reach: number,
    margin: number,
  ): void {
    const { spanCount, spanStart, spanEnd } = forecast;
    const { arrive, leave, parent, heap } = this;
    const closing = this.closing;
    const spans = spanCount[next];
    const base = next * MAX_SPANS;
    for (let w = 0; w <= spans; w++) {
      const start = w === 0 ? 0 : spanEnd[base + w - 1] + 1;
      if (start >= NEVER) break;
      const until = w < spans ? spanStart[base + w] - 1 - margin - this.avoid : Infinity;
      // Set off as soon as possible, but only to be on the cell ahead once its flames are out.
      const go = departure(now, open, cross, start > 0 ? start + margin : 0);
      if (closing !== null && go + this.closingShift >= closing[next]) break;
      // Leave this cell before its own next span.
      if (Math.floor(go + cross + EPS) > stay) break;
      const at = go + reach;
      if (Math.floor(at + EPS) > until) continue;
      const target = next * WINDOWS + w;
      if (at < arrive[target]) {
        arrive[target] = at;
        leave[target] = go;
        parent[target] = from;
        heap.push(target, at);
      }
    }
  }

  private explore(forecast: BlastForecast, pace: number, margin: number, firstOnly: boolean): number {
    const { cols, spanCount, spanStart, openAt, goo } = forecast;
    const { arrive, closed, heap, havens } = this;
    const half = pace / 2;
    const slowHalf = half * GOO_DRAG;
    let nearest = -1;

    while (heap.size > 0) {
      const node = heap.pop();
      if (closed[node] === 1) continue;
      closed[node] = 1;
      const cell = (node / WINDOWS) | 0;
      const window = node - cell * WINDOWS;
      const now = arrive[node];
      let stay = Infinity;
      if (window < spanCount[cell]) {
        stay = spanStart[cell * MAX_SPANS + window] - 1 - margin - this.avoid;
      } else {
        havens[this.havenCount++] = cell;
        if (nearest < 0) nearest = node;
        if (firstOnly) return node;
      }
      const leaveHalf = goo[cell] === 1 ? slowHalf : half;
      for (let d = 0; d < 4; d++) {
        const next = cell + (d === 0 ? -cols : d === 1 ? 1 : d === 2 ? cols : -1);
        const open = openAt[next];
        if (open >= NEVER) continue;
        const reach = leaveHalf + (goo[next] === 1 ? slowHalf : half);
        this.expand(forecast, node, now, stay, next, open, leaveHalf, reach, margin);
      }
    }
    return nearest;
  }
}

/** Last relative tick of a window (Infinity for the one that never closes). */
function windowEnd(forecast: BlastForecast, cell: number, window: number): number {
  return window < forecast.spanCount[cell] ? forecast.spanStart[cell * MAX_SPANS + window] - 1 : Infinity;
}

/** Window of `cell` that contains relative tick `tick`, or -1 when that tick is lethal there. */
function windowOf(forecast: BlastForecast, cell: number, tick: number): number {
  const spans = forecast.spanCount[cell];
  const base = cell * MAX_SPANS;
  for (let w = 0; w <= spans; w++) {
    const from = w === 0 ? 0 : forecast.spanEnd[base + w - 1] + 1;
    const until = w < spans ? forecast.spanStart[base + w] - 1 : Infinity;
    if (tick < from) return -1;
    if (tick <= until) return w;
  }
  return -1;
}
