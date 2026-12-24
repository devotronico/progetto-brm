/**
 * CPU players.
 *
 * A bot sees what a human sees — the public state of the round — and answers
 * with a PlayerInput every tick. It keeps its own seeded generator, never touches
 * the state and never reads the clock, so a round with bots stays reproducible.
 *
 * Every few ticks (and whenever a charge is laid or starts sliding) it re-plans:
 *   1. bot-forecast.ts works out where and when every blast will land;
 *   2. bot-search.ts finds, for each cell, the earliest moment the bot can be
 *      there and stay there ("havens");
 *   3. the bot weighs laying a charge right here against walking to the most
 *      rewarding haven: a spot to corner a rival from, a spot that burns crates,
 *      a pickup, or simply the nearest cover.
 * A charge is only laid after a forecast that includes it still leaves a way out.
 * Between two plans the bot just walks the route it chose.
 */
import { ENEMY, SIM, TICK_RATE, type FloorPickupKind } from '../config';
import type { BotController, BotDifficulty } from '../contracts';
import { BlastForecast, NEVER, type ForecastView, type PlannedCharge } from './bot-forecast';
import { MinHeap, RouteSearch } from './bot-search';
import { acidAtCell, bombAtCell, canPlayerEnter, computeBlast, playerSpeed, ringOf, strideSpeed } from './game';
import { nextRandom, seedRng, type RngHolder } from './rng';
import {
  CELL,
  DIR,
  DIR_DX,
  DIR_DY,
  NO_INPUT,
  type Dir,
  type EnemyState,
  type GameState,
  type PlayerInput,
  type PlayerState,
} from './types';

interface Profile {
  /** Ticks between two re-plans when nothing calls for one sooner. */
  thinkEvery: number;
  /** Ticks before a rival's fresh charge is noticed. */
  reactionTicks: number;
  /** Share of the charges whose chain reaction goes unnoticed. */
  chainBlindness: number;
  /** Ticks of slack demanded around every lethal span. */
  margin: number;
  /** How long before a ring collapses the bot treats it as lost ground. */
  collapseLead: number;
  /** Farthest optional goal, in ticks of walking. */
  sight: number;
  /** Worth of a spot that burns one crate, and of each further crate, in ticks of walking. */
  crateValue: number;
  extraCrateValue: number;
  /** Worth of standing where a charge would reach a rival: at the start of the round, and added by its end. */
  huntValue: number;
  huntGrowth: number;
  /** Does it recognise that a charge would leave a rival no way out? */
  seesTraps: boolean;
  /** Reaction time it credits rivals with when judging a near-trap (0 = it does not try). */
  squeezeDelay: number;
  /** Charges laid just to harass a rival: minimum ticks between two, and odds of going through with one. */
  pressureCooldown: number;
  pressureChance: number;
  /**
   * Before laying a charge, rivals within this many cells are checked: could one
   * of them seal the bot in with a charge of its own? (0 = never checked.) With
   * `guardNeighbours` the cells next to the rival count too, not just the ones it
   * is on.
   */
  guardRadius: number;
  guardNeighbours: boolean;
  /**
   * Cells of the bot's own blast that a rival could reach within this many steps
   * are checked too: a charge of its there would go off with the bot's (0 = not checked).
   */
  guardZone: number;
  /**
   * Head start (ticks) the bot credits itself over rivals when it lays a charge:
   * its way out must not count on a cell that a rival could reach and block with
   * a charge before the bot sets off towards it (-1 = rivals are not considered).
   */
  rivalLead: number;
  /** When not under threat, the slack (ticks) it keeps between passing a cell and that cell's next blast. */
  calmSlack: number;
  /** How many of the nearest spots in line with a rival it checks, each plan, for a charge that would trap it. */
  trapProbes: number;
  /** Farthest such spot, in ticks of walking: the farther, the likelier the rival has moved on by then. */
  trapReach: number;
  /** Worth of such a spot, in ticks of walking. */
  trapValue: number;
  /** Ring turns of sudden death after which it stops guarding its way out against rivals (see bold()). */
  boldRings: number;
  /** Does it also stop checking rivals' answers to its charges then (not just their reach)? */
  boldGuard: boolean;
  /** Extra cost (ticks of walking) of a goal behind the bot, so that it does not dither between goals on either side. */
  turnCost: number;
  /** With charges to spare, does it also burn lesser crates on the way to a better spot? */
  opportunist: boolean;
  /** Odds of loitering before setting off for a new goal, and for how long at most. */
  dawdleChance: number;
  dawdleTicks: number;
}

const PROFILES: Record<BotDifficulty, Profile> = {
  easy: {
    thinkEvery: 16,
    reactionTicks: 26,
    chainBlindness: 0.45,
    margin: 2,
    collapseLead: 200,
    sight: 130,
    crateValue: 40,
    extraCrateValue: 6,
    huntValue: 30,
    huntGrowth: 120,
    seesTraps: true,
    squeezeDelay: 0,
    pressureCooldown: 200,
    pressureChance: 0.5,
    guardRadius: 3,
    guardNeighbours: false,
    guardZone: 0,
    rivalLead: -1,
    calmSlack: 20,
    trapProbes: 2,
    trapReach: 130,
    trapValue: 400,
    boldRings: 99,
    boldGuard: true,
    turnCost: 25,
    opportunist: false,
    dawdleChance: 0.5,
    dawdleTicks: 80,
  },
  normal: {
    thinkEvery: 8,
    reactionTicks: 8,
    chainBlindness: 0,
    margin: 2,
    collapseLead: 300,
    sight: 420,
    crateValue: 45,
    extraCrateValue: 35,
    huntValue: 25,
    huntGrowth: 90,
    seesTraps: true,
    squeezeDelay: 20,
    pressureCooldown: 100,
    pressureChance: 0.8,
    guardRadius: 5,
    guardNeighbours: false,
    guardZone: 0,
    rivalLead: 8,
    calmSlack: 20,
    trapProbes: 4,
    trapReach: 420,
    trapValue: 400,
    boldRings: 3,
    boldGuard: true,
    turnCost: 25,
    opportunist: true,
    dawdleChance: 0,
    dawdleTicks: 0,
  },
  hard: {
    thinkEvery: 4,
    reactionTicks: 0,
    chainBlindness: 0,
    margin: 2,
    collapseLead: 360,
    sight: 600,
    crateValue: 45,
    extraCrateValue: 45,
    huntValue: 45,
    huntGrowth: 120,
    seesTraps: true,
    squeezeDelay: 14,
    pressureCooldown: 45,
    pressureChance: 1,
    guardRadius: 6,
    guardNeighbours: true,
    guardZone: 3,
    rivalLead: 0,
    calmSlack: 20,
    trapProbes: 6,
    trapReach: 600,
    trapValue: 400,
    boldRings: 3,
    boldGuard: true,
    turnCost: 25,
    opportunist: true,
    dawdleChance: 0,
    dawdleTicks: 0,
  },
};

/**
 * Test hook for the tuning runs of tests/bot: overrides some profile values of a
 * difficulty for the bots created afterwards. The game never calls it.
 */
export function tuneBotProfile(difficulty: BotDifficulty, patch: Readonly<Record<string, number | boolean>>): void {
  Object.assign(PROFILES[difficulty], patch);
}

/** Attack ratings: a rival with no way out, one that needs quick reflexes to get out, one merely made to move. */
const KILL = 1000;
const CORNER = 300;
const PRESSURE = 50;
/** A rival that has not moved for this long is treated as a sitting duck. */
const STILL_TICKS = 90;
/** Distance (cells) the bot keeps from the rival it drifts towards when it has nothing better to do. */
const DRIFT_GAP = 2;
/** How far (cells) a rival must be from the centre of the cell it is taken to be on before that changes. */
const ANCHOR_SLACK = 0.65;
/** A rival whose charges are all on the field still counts when one of them goes off within this many ticks. */
const SLOT_SOON = 60;
/** How long a crate spot where a charge was turned down for fear of the rivals is left alone. */
const REFUSE_TICKS = 60;
/** Bonus that keeps the bot on its current goal when another is only marginally better. */
const STICKY = 12;
/** A goal counts as behind the bot when it lies more than this many cells back along its way. */
const TURN_SLACK = 0.3;
/** Cost of a crate, in cells of walking, when looking for the way to dig towards a target. */
const DIG_CRATE_COST = 9;
const DIG_REFRESH_TICKS = 40;
/** How long before sudden death the bot starts making for the part of the arena that will survive. */
const CORE_RUSH_TICKS = 25 * TICK_RATE;
/** Longest round used to scale time-dependent urges when the round has no limit. */
const LONG_ROUND_TICKS = 120 * TICK_RATE;
/** How far (in cells) a rival is followed when working out which cells it could block. */
const REACH_CELLS = 6;
/** A zombie bot only goes for a cure it reaches at least this many ticks before its time is up. */
const CURE_SLACK = 6;

class Brain {
  private readonly cols: number;
  private readonly rows: number;
  private readonly view: ForecastView;
  /** The same, minus the reaction time: before laying a charge it takes a good look at the field. */
  private readonly layView: ForecastView;

  /** The field as it is; with the charge being considered; with a rival's answer on top of that. */
  private readonly base: BlastForecast;
  private readonly what: BlastForecast;
  private readonly counter: BlastForecast;
  /** The bot's own routes on `base`; its way out on `what`; scratch searches for everything else. */
  private readonly routes: RouteSearch;
  private readonly escape: RouteSearch;
  private readonly probe: RouteSearch;
  /** Cells the charge under consideration would sweep (see markZone). */
  private readonly zoneCells: Uint8Array;

  private readonly mine: PlannedCharge = { cell: 0, at: 0, range: 0, pierce: false };
  private readonly theirs: PlannedCharge = { cell: 0, at: 0, range: 0, pierce: false };
  private readonly scouted: PlannedCharge = { cell: 0, at: 0, range: 0, pierce: false };

  private readonly worth: Float64Array;
  private readonly farmWorth: Float64Array;
  private readonly hunted: Uint8Array;
  /** Per player: the cell it is taken to be on when hunting it (see chooseGoal). */
  private readonly anchors = new Int32Array(4).fill(-1);
  /** A crate spot where a charge was just turned down, and until when it is left alone. */
  private refusedCell = -1;
  private refusedUntil = 0;
  /** Per cell: earliest relative tick a rival could have a charge there (NEVER: none could soon). */
  private readonly rivalReach: Int16Array;
  private readonly reachQueue: Int16Array;
  private readonly reachDist: Int16Array;
  /** Copy of `rivalReach` taken when the bot laid its latest charge, and the tick it did. */
  private readonly escapeReach: Int16Array;
  private escapeSince = -1;

  private readonly digHeap: MinHeap;
  private readonly digCost: Int32Array;
  private readonly digFrom: Int16Array;
  private readonly digDone: Uint8Array;
  private readonly digWanted: Uint8Array;
  private digCrate = -1;
  private digRefresh = 0;

  private readonly pathCells: Int16Array;
  private readonly pathGo: Float64Array;
  private pathLength = 0;
  private pathAt = 0;
  private pathTick = 0;

  private readonly seenX = new Float64Array(4).fill(-1);
  private readonly seenY = new Float64Array(4).fill(-1);
  private readonly stillSince = new Int32Array(4);

  private goal = -1;
  /** Direction it is walking in (null when standing): turning back on it costs extra when choosing a goal. */
  private moving: Dir | null = null;
  /** Verdict of retreatHolds for the current plan: -1 unknown, 0 unsafe, 1 safe. */
  private guardVerdict = -1;
  /** Bit per player: rivals the charge under consideration would leave no way out (set by rateAttack). */
  private doomed = 0;
  /** Was `rivalReach` worked out during the current plan? */
  private reachFresh = false;
  private nextThink = 0;
  private layNow = false;
  private lastPressure = -NEVER;
  private dawdleUntil = 0;

  constructor(
    private readonly index: number,
    private readonly profile: Profile,
    private readonly rng: RngHolder,
    state: GameState,
  ) {
    const size = state.cols * state.rows;
    this.cols = state.cols;
    this.rows = state.rows;
    this.view = {
      viewer: index,
      reactionTicks: profile.reactionTicks,
      chainBlindness: profile.chainBlindness,
      salt: rng.rng,
      collapseLead: profile.collapseLead,
    };
    this.layView = { ...this.view, reactionTicks: 0 };
    this.base = new BlastForecast(size);
    this.what = new BlastForecast(size);
    this.counter = new BlastForecast(size);
    this.routes = new RouteSearch(size);
    this.escape = new RouteSearch(size);
    this.probe = new RouteSearch(size);
    this.zoneCells = new Uint8Array(size);
    this.worth = new Float64Array(size);
    this.farmWorth = new Float64Array(size);
    this.hunted = new Uint8Array(size);
    this.rivalReach = new Int16Array(size);
    this.reachQueue = new Int16Array(size);
    this.reachDist = new Int16Array(size);
    this.escapeReach = new Int16Array(size);
    this.digHeap = new MinHeap(size * 4);
    this.digCost = new Int32Array(size);
    this.digFrom = new Int16Array(size);
    this.digDone = new Uint8Array(size);
    this.digWanted = new Uint8Array(size);
    this.pathCells = new Int16Array(size);
    this.pathGo = new Float64Array(size);
  }

  fits(state: GameState): boolean {
    return state.cols === this.cols && state.rows === this.rows;
  }

  update(state: GameState): PlayerInput {
    const me = state.players[this.index];
    if (!me || !me.alive || state.phase !== 'playing') return NO_INPUT;
    this.watch(state);
    if (me.frozenTicks > 1 || me.slideDir !== null) {
      // Frozen, or carried away by the ice: nothing to steer. It plans again from where it finds itself.
      this.pathLength = 0;
      this.layNow = false;
      this.nextThink = state.tick;
      return NO_INPUT;
    }
    if (state.tick >= this.nextThink) this.think(state, me);
    return this.act(state, me);
  }

  // ───────────────────────────── perception ─────────────────────────────

  private watch(state: GameState): void {
    const tick = state.tick;
    const players = state.players;
    for (let i = 0; i < players.length && i < 4; i++) {
      const p = players[i];
      if (p.x !== this.seenX[i] || p.y !== this.seenY[i]) {
        this.seenX[i] = p.x;
        this.seenY[i] = p.y;
        this.stillSince[i] = tick;
      }
    }
    for (const e of state.events) {
      if (e.type === 'bombPlaced') {
        this.thinkBy(e.owner === this.index ? tick : tick + this.profile.reactionTicks);
      } else if (e.type === 'bombKicked' || e.type === 'bombStopped' || e.type === 'ringWarning') {
        this.thinkBy(tick + this.profile.reactionTicks);
      }
    }
  }

  private thinkBy(tick: number): void {
    if (tick < this.nextThink) this.nextThink = tick;
  }

  // ───────────────────────────── planning ─────────────────────────────

  private think(state: GameState, me: PlayerState): void {
    const profile = this.profile;
    const tick = state.tick;
    const here = Math.round(me.y) * this.cols + Math.round(me.x);
    this.nextThink = tick + profile.thinkEvery;
    this.layNow = false;
    this.guardVerdict = -1;
    this.reachFresh = false;

    this.base.build(state, this.view, null, null);
    const calm = !this.base.isThreatened(here);
    if (calm) this.escapeSince = -1;
    let cover = -1;
    if (this.escapeSince >= 0) {
      // Still getting away from its own charge: keep off the cells a rival could have blocked meanwhile,
      // as judged when the charge was laid (a judgement that does not sway with every step of the rivals).
      this.routes.closing = this.escapeReach;
      this.routes.closingShift = tick - this.escapeSince;
      cover = this.routes.fromPlayer(state, this.base, me, 0, profile.margin, false);
      this.routes.closing = null;
      this.routes.closingShift = 0;
      // A commitment that can no longer be kept is dropped for good, not taken up again a moment later.
      if (cover < 0) this.escapeSince = -1;
    }
    if (cover < 0) {
      // Out of harm's way, it only crosses ground that stays quiet well after it has passed.
      this.routes.avoid = calm ? profile.calmSlack : 0;
      cover = this.routes.fromPlayer(state, this.base, me, 0, profile.margin, false);
      this.routes.avoid = 0;
    }

    // Turned zombie there is no time to loiter.
    if (me.zombieTicks > 0) {
      this.hunt(state, me, tick, calm, cover);
      return;
    }

    if (calm && tick < this.dawdleUntil) {
      this.pathLength = 0;
      return;
    }

    // Would a charge laid right here be survivable, and what would it achieve?
    let wayOut = -1;
    let hereYield = 0;
    if (me.activeBombs < me.maxBombs && bombAtCell(state, Math.round(me.x), Math.round(me.y)) === null) {
      const crates = this.base.crateYield(state.grid, here, me.range, me.pierce, -1);
      if (crates > 0 || this.rivalWithin(state, me, me.range + 2) || this.enemyWithin(state, me, me.range)) {
        const mine = this.mine;
        mine.cell = here;
        mine.at = 1;
        mine.range = me.range;
        mine.pierce = me.pierce;
        this.what.build(state, this.layView, mine, null);
        this.doomed = 0;
        wayOut = this.escape.fromPlayer(state, this.what, me, 1, profile.margin, true);
        if (wayOut >= 0) {
          hereYield = this.what.plannedCrates;
          const attack = this.rateAttack(state, me);
          // The way out must not count on cells a rival could block with a charge first — unless the
          // round is about to be called a draw, when standing back no longer pays.
          if (profile.rivalLead >= 0 && !this.bold(state)) {
            this.computeRivalReach(state, me);
            this.escape.closing = this.rivalReach;
            wayOut = this.escape.fromPlayer(state, this.what, me, 1, profile.margin, true);
            this.escape.closing = null;
            if (wayOut < 0 && crates > 0) {
              // Turned down for fear of the rivals: do not come straight back to it.
              this.refusedCell = here;
              this.refusedUntil = tick + REFUSE_TICKS;
            }
          }
          if (wayOut >= 0 && this.goesThrough(attack, tick) && this.retreatHolds(state, me, here)) {
            this.lay(tick, wayOut);
            return;
          }
        }
      }
    }

    const best = this.chooseGoal(state, me, here, wayOut >= 0 ? hereYield : 0);
    if (wayOut >= 0 && hereYield > 0) {
      const spare = me.maxBombs - me.activeBombs;
      const bestSpot = best === here && this.farmWorth[here] > 0;
      if ((bestSpot || (profile.opportunist && spare >= 2)) && this.retreatHolds(state, me, here)) {
        this.lay(tick, wayOut);
        return;
      }
    }

    if (best < 0) {
      this.takeCover(state, me, tick, calm, cover);
      return;
    }
    let target = best;
    if (best === here && this.worth[here] <= 0) target = this.driftTarget(state, me, here);
    if (target !== this.goal) {
      this.goal = target;
      if (calm && profile.dawdleChance > 0 && nextRandom(this.rng) < profile.dawdleChance) {
        this.dawdleUntil = tick + Math.round(profile.dawdleTicks * nextRandom(this.rng));
        this.pathLength = 0;
        return;
      }
    }
    this.follow(tick, this.routes, this.routes.havenNode(this.base, target));
  }

  /**
   * Turned zombie, it lays no charges and the acid finishes it off when its time is
   * up: it goes for the cure it can reach first in time - a pickup, a zombie or
   * another zombie player. Without one it goes for the nearest automaton it could
   * bite, over the cells where it can stay safe; with nobody to bite, it takes cover.
   */
  private hunt(state: GameState, me: PlayerState, tick: number, calm: boolean, cover: number): void {
    const cure = this.cureNode(state, me);
    if (cure >= 0) {
      this.goal = -1;
      this.follow(tick, this.routes, cure);
      return;
    }
    const { routes, base, cols } = this;
    const { havens, havenCount } = routes;
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < havenCount; i++) {
      const cell = havens[i]!;
      const cx = cell % cols;
      const cy = (cell - cx) / cols;
      let near = Infinity;
      for (const r of state.players) {
        if (!r.alive || r.index === me.index || r.zombieTicks > 0) continue;
        near = Math.min(near, Math.abs(r.x - cx) + Math.abs(r.y - cy));
      }
      if (near === Infinity) break;
      const score = near * 1000 + routes.havenArrival(base, cell);
      if (score < bestScore) {
        bestScore = score;
        best = cell;
      }
    }
    if (best < 0) {
      this.takeCover(state, me, tick, calm, cover);
      return;
    }
    this.goal = best;
    this.follow(tick, routes, routes.havenNode(base, best));
  }

  /**
   * The route node of the cure a zombie bot reaches first, with CURE_SLACK ticks to
   * spare before its time is up: the cell of a pickup, of a zombie or of another
   * zombie player, even one it cannot stay on; -1 when there is none in time.
   */
  private cureNode(state: GameState, me: PlayerState): number {
    const { routes, base, cols } = this;
    const deadline = me.zombieTicks - CURE_SLACK;
    let best = -1;
    let bestAt = Infinity;
    const consider = (cx: number, cy: number): void => {
      const node = routes.earliestNode(base, cy * cols + cx);
      if (node < 0) return;
      const at = routes.arrivalAt(node);
      if (at < deadline && at < bestAt) {
        best = node;
        bestAt = at;
      }
    };
    for (const pk of state.pickups) consider(pk.cx, pk.cy);
    for (const e of state.enemies) if (e.kind === 'zombie') consider(Math.round(e.x), Math.round(e.y));
    for (const p of state.players) {
      if (p.alive && p.index !== me.index && p.zombieTicks > 0) consider(Math.round(p.x), Math.round(p.y));
    }
    return best;
  }

  /** Nothing to gain: just get out of harm's way (or stay put when there is none). */
  private takeCover(state: GameState, me: PlayerState, tick: number, calm: boolean, cover: number): void {
    this.goal = -1;
    if (calm) {
      this.pathLength = 0;
    } else if (cover >= 0) {
      this.follow(tick, this.routes, cover);
    } else {
      // No haven with the usual slack: try without it, else last as long as possible and look again soon.
      const tight = this.probe.fromPlayer(state, this.base, me, 0, 0, true);
      this.follow(tick, this.probe, tight >= 0 ? tight : this.probe.longestStand(this.base));
      this.thinkBy(tick + 2);
    }
  }

  private follow(tick: number, search: RouteSearch, node: number): void {
    this.pathLength = search.trace(node, this.pathCells, this.pathGo);
    this.pathAt = 0;
    this.pathTick = tick;
  }

  private lay(tick: number, wayOut: number): void {
    this.layNow = true;
    this.goal = -1;
    this.follow(tick, this.escape, wayOut);
    if (this.reachFresh) {
      this.escapeReach.set(this.rivalReach);
      this.escapeSince = tick;
    } else {
      this.escapeSince = -1;
    }
  }

  /**
   * Fills `rivalReach`: for each cell, the earliest relative tick at which a rival
   * with a charge to spare could have laid one there (walking at its own speed
   * over the cells that are open now), plus the bot's assumed head start.
   */
  private computeRivalReach(state: GameState, me: PlayerState): void {
    const { rivalReach, reachQueue, reachDist, cols, base } = this;
    const lead = this.profile.rivalLead;
    rivalReach.fill(NEVER);
    this.reachFresh = true;
    for (const r of state.players) {
      if (!r.alive || r.index === me.index || (this.doomed & (1 << r.index)) !== 0) continue;
      // A rival with every charge on the field gets one back when the first of them goes off.
      const slotAt = r.activeBombs < r.maxBombs ? 0 : base.nextBlastOf[r.index];
      if (slotAt >= NEVER) continue;
      const pace = TICK_RATE / strideSpeed(r);
      const rx = Math.round(r.x);
      const ry = Math.round(r.y);
      const off = Math.abs(r.x - rx) + Math.abs(r.y - ry);
      const start = ry * cols + rx;
      reachDist.fill(-1);
      reachDist[start] = 0;
      reachQueue[0] = start;
      let head = 0;
      let tail = 1;
      while (head < tail) {
        const cell = reachQueue[head++];
        const k = reachDist[cell];
        // On that cell (rounded) from this tick on, its charge there one tick later.
        const on = k === 0 ? 0 : Math.max(0, Math.ceil((k - 0.5 - off) * pace));
        const at = Math.max(on, slotAt) + 1 + lead;
        if (at < rivalReach[cell]) rivalReach[cell] = at;
        if (k >= REACH_CELLS) continue;
        for (let d = 0; d < 4; d++) {
          const next = cell + (d === 0 ? -cols : d === 1 ? 1 : d === 2 ? cols : -1);
          if (reachDist[next] >= 0 || state.grid[next] !== CELL.Empty || base.chargeAt[next] >= 0) continue;
          reachDist[next] = k + 1;
          reachQueue[tail++] = next;
        }
      }
    }
  }

  /**
   * Has the round gone on so long that the bot stops guarding against what rivals
   * could do to its way out? Late in sudden death nobody wins without a risk.
   */
  private bold(state: GameState): boolean {
    if (state.roundTicks <= 0) return false;
    const rings = Math.min(this.profile.boldRings, state.collapse.totalRings);
    return state.tick >= state.roundTicks + rings * SIM.ringIntervalTicks;
  }

  private enemyWithin(state: GameState, me: PlayerState, cells: number): boolean {
    for (const e of state.enemies) {
      if (!blastable(e, Math.round(me.x), Math.round(me.y))) continue;
      if (Math.abs(e.x - me.x) + Math.abs(e.y - me.y) <= cells) return true;
    }
    return false;
  }

  private rivalWithin(state: GameState, me: PlayerState, cells: number): boolean {
    for (const r of state.players) {
      if (r.alive && r.index !== this.index && Math.abs(r.x - me.x) + Math.abs(r.y - me.y) <= cells) return true;
    }
    return false;
  }

  /**
   * What the charge under consideration (already in `what`) would do to the
   * rivals: KILL when one is left with no way out, CORNER when only quick
   * reflexes would save it, PRESSURE when it merely has to move.
   */
  private rateAttack(state: GameState, me: PlayerState): number {
    const { profile, base, what, probe } = this;
    let rating = 0;
    for (const r of state.players) {
      if (!r.alive || r.index === me.index || r.invulnTicks > 0) continue;
      const cell = Math.round(r.y) * this.cols + Math.round(r.x);
      if (!what.isThreatened(cell)) continue;
      const already = base.isThreatened(cell);
      if (profile.seesTraps) {
        if (probe.fromPlayer(state, what, r, 0, 1, true) < 0) {
          // No credit for a rival that was done for anyway.
          if (already && probe.fromPlayer(state, base, r, 0, 1, true) < 0) continue;
          rating += r.shield ? CORNER : KILL;
          if (!r.shield) this.doomed |= 1 << r.index;
          continue;
        }
        const delay = profile.squeezeDelay;
        if (delay > 0 && probe.fromPlayer(state, what, r, delay, 1, true) < 0) {
          if (!already || probe.fromPlayer(state, base, r, delay, 1, true) >= 0) {
            rating += CORNER;
            continue;
          }
        }
      }
      if (already) continue;
      rating += state.tick - this.stillSince[r.index] >= STILL_TICKS ? CORNER : PRESSURE;
    }
    if (state.enemies.length > 0) rating += this.rateEnemies(state, me);
    return rating;
  }

  /**
   * What a charge laid where the bot stands would do to the enemies in its blast
   * lines: one coming for the bot, or already close, is worth the charge; one just
   * wandering by is worth a little pressure.
   */
  private rateEnemies(state: GameState, me: PlayerState): number {
    const cx = Math.round(me.x);
    const cy = Math.round(me.y);
    const blast = computeBlast(state, cx, cy, me.range, me.pierce);
    let rating = 0;
    for (const e of state.enemies) {
      if (!blastable(e, cx, cy)) continue;
      const ex = Math.round(e.x);
      const ey = Math.round(e.y);
      if (!blast.cells.some((c) => c.cx === ex && c.cy === ey)) continue;
      rating += e.chasing || Math.abs(ex - cx) + Math.abs(ey - cy) <= 2 ? CORNER : PRESSURE;
    }
    // A soul in the blast is a ghost less, as long as there is another one that could bring it back.
    if (state.souls.length > 0 && state.enemies.some((e) => e.kind === 'ghost')) {
      for (const s of state.souls) {
        if (blast.cells.some((c) => c.cx === s.cx && c.cy === s.cy)) rating += PRESSURE;
      }
    }
    return rating;
  }

  /** Is this attack rating worth a charge right now? */
  private goesThrough(attack: number, tick: number): boolean {
    if (attack >= CORNER) return true;
    if (attack < PRESSURE || tick - this.lastPressure < this.profile.pressureCooldown) return false;
    this.lastPressure = tick;
    return nextRandom(this.rng) < this.profile.pressureChance;
  }

  /**
   * Could a rival close by answer the charge under consideration (in `mine`) with
   * one of its own — on the cell it stands on, the one it is stepping into or, for
   * the most careful bots, one next to it — sealing the bot in or setting its
   * charge off early, while getting away itself? The answer is kept until the
   * next plan.
   */
  private retreatHolds(state: GameState, me: PlayerState, here: number): boolean {
    if (this.guardVerdict >= 0) return this.guardVerdict === 1;
    const holds = this.checkRetreat(state, me, here);
    this.guardVerdict = holds ? 1 : 0;
    return holds;
  }

  private checkRetreat(state: GameState, me: PlayerState, here: number): boolean {
    const { profile, cols } = this;
    if (profile.guardRadius <= 0 || (profile.boldGuard && this.bold(state))) return true;
    let zone = 0;
    for (const r of state.players) {
      if (!r.alive || r.index === me.index || (this.doomed & (1 << r.index)) !== 0) continue;
      if (Math.abs(r.x - me.x) + Math.abs(r.y - me.y) > profile.guardRadius) continue;
      // A rival with every charge on the field gets one back when the first of them goes off.
      const slotAt = r.activeBombs < r.maxBombs ? 0 : this.base.nextBlastOf[r.index]!;
      if (slotAt > SLOT_SOON) continue;
      const pace = TICK_RATE / strideSpeed(r);
      const rx = Math.round(r.x);
      const ry = Math.round(r.y);
      const ox = r.x - rx;
      const oy = r.y - ry;
      const off = Math.abs(ox) + Math.abs(oy);
      if (!this.rivalAnswerFails(state, me, r, here, rx, ry, slotAt + 1, pace)) return false;
      if (off > 1e-6) {
        const soon = Math.max(slotAt, Math.ceil((0.5 - off) * pace)) + 1;
        if (!this.rivalAnswerFails(state, me, r, here, rx + Math.sign(ox), ry + Math.sign(oy), soon, pace))
          return false;
      }
      if (profile.guardNeighbours) {
        const later = Math.max(slotAt, Math.ceil((0.5 + off) * pace)) + 1;
        for (let d = 0; d < 4; d++) {
          const nx = rx + DIR_DX[d];
          const ny = ry + DIR_DY[d];
          if (off > 1e-6 && nx === rx + Math.sign(ox) && ny === ry + Math.sign(oy)) continue;
          if (state.grid[ny * cols + nx] !== CELL.Empty) continue;
          if (!this.rivalAnswerFails(state, me, r, here, nx, ny, later, pace)) return false;
        }
      }
      // A charge the rival could drop inside the bot's blast, a few steps away, would go off with
      // it and carry the blast on to wherever the bot thinks it is safe.
      if (profile.guardZone <= 0) continue;
      if (zone === 0) zone = this.markZone(state, me, here);
      const { reachQueue, reachDist } = this;
      reachDist.fill(-1);
      const start = ry * cols + rx;
      reachDist[start] = 0;
      reachQueue[0] = start;
      let head = 0;
      let tail = 1;
      while (head < tail) {
        const cell = reachQueue[head++]!;
        const k = reachDist[cell]!;
        if (k >= 2 && this.zoneCells[cell] === 1) {
          const cx = cell % cols;
          const at = Math.max(slotAt, Math.ceil((k - 0.5 - off) * pace)) + 1;
          if (!this.rivalAnswerFails(state, me, r, here, cx, (cell - cx) / cols, at, pace)) return false;
        }
        if (k >= profile.guardZone) continue;
        for (let d = 0; d < 4; d++) {
          const next = cell + (d === 0 ? -cols : d === 1 ? 1 : d === 2 ? cols : -1);
          if (reachDist[next] !== -1 || state.grid[next] !== CELL.Empty || this.base.chargeAt[next] >= 0) continue;
          reachDist[next] = k + 1;
          reachQueue[tail++] = next;
        }
      }
    }
    return true;
  }

  /** Marks in `zoneCells` the cells a charge of the bot's laid here would sweep; returns how many. */
  private markZone(state: GameState, me: PlayerState, here: number): number {
    const { zoneCells, cols } = this;
    zoneCells.fill(0);
    let count = 0;
    for (let d = 0; d < 4; d++) {
      const stride = d === 0 ? -cols : d === 1 ? 1 : d === 2 ? cols : -1;
      let c = here;
      for (let i = 0; i < me.range; i++) {
        c += stride;
        const g = state.grid[c];
        if (g === CELL.Wall || g === CELL.Crate) break;
        zoneCells[c] = 1;
        count += 1;
      }
    }
    return count > 0 ? count : -1;
  }

  /** False when rival `r`, laying a charge on (cx, cy) at relative tick `at`, would trap the bot and live. */
  private rivalAnswerFails(
    state: GameState,
    me: PlayerState,
    r: PlayerState,
    here: number,
    cx: number,
    cy: number,
    at: number,
    pace: number,
  ): boolean {
    const cell = cy * this.cols + cx;
    if (cell === here || state.grid[cell] !== CELL.Empty || bombAtCell(state, cx, cy) !== null) return true;
    const { counter, probe, mine, theirs } = this;
    theirs.cell = cell;
    theirs.at = at;
    theirs.range = r.range;
    theirs.pierce = r.pierce;
    counter.build(state, this.layView, mine, theirs);
    if (probe.fromPlayer(state, counter, me, 1, this.profile.margin, true) >= 0) return true;
    // Only a rival that gets away itself (or can take a hit) would do it.
    return !r.shield && probe.fromCell(counter, cell, at, pace, 0, true) < 0;
  }

  /**
   * Rates every haven in reach and returns the most rewarding one (possibly the
   * cell the bot is on), or -1 when there is none. `hereYield` is the number of
   * crates a charge laid here would burn, 0 when laying one here is not an option.
   */
  private chooseGoal(state: GameState, me: PlayerState, here: number, hereYield: number): number {
    const { profile, base, routes, worth, farmWorth, cols } = this;
    const { havens, havenCount } = routes;
    const tick = state.tick;
    const pace = TICK_RATE / strideSpeed(me);
    const progress = Math.min(1, tick / (state.roundTicks > 0 ? state.roundTicks : LONG_ROUND_TICKS));

    // Crates: a slot must be free by the time the bot gets there, or it waits for one.
    const slotAt = me.activeBombs < me.maxBombs ? 0 : base.ownNextBlast;
    this.refreshDig(state, me, here);
    const digBonus = 40 + 110 * progress;
    for (let i = 0; i < havenCount; i++) {
      const cell = havens[i];
      const at = routes.havenArrival(base, cell);
      let farm = 0;
      if (slotAt < NEVER && at <= profile.sight) {
        const refused = (cell === here && hereYield === 0) || (cell === this.refusedCell && tick < this.refusedUntil);
        const found = refused ? 0 : base.crateYield(state.grid, cell, me.range, me.pierce, this.digCrate);
        const crates = found % 100;
        if (crates > 0) {
          farm = profile.crateValue + (crates - 1) * profile.extraCrateValue - Math.max(0, slotAt - at);
          if (found >= 100) farm += digBonus;
          if (farm < 0) farm = 0;
        }
      }
      farmWorth[cell] = farm;
      worth[cell] = farm;
    }

    for (const pickup of state.pickups) {
      const cell = pickup.cy * cols + pickup.cx;
      if (routes.havenArrival(base, cell) <= profile.sight) worth[cell] += pickupValue(me, pickup.kind);
    }

    // Cells from which a charge of the bot's range would reach a rival — not the rival's own
    // cell: a charge laid there leaves both the same ways out. Where a rival "is" only moves on
    // once it is well into the next cell, so that a rival dithering on a border does not swing
    // the bot's plans back and forth.
    const hunt = profile.huntValue + profile.huntGrowth * progress;
    const { hunted, anchors } = this;
    hunted.fill(0);
    for (const r of state.players) {
      if (!r.alive || r.index === me.index) continue;
      let anchor = anchors[r.index]!;
      const ax = anchor % cols;
      const ay = (anchor - ax) / cols;
      if (anchor < 0 || Math.max(Math.abs(r.x - ax), Math.abs(r.y - ay)) > ANCHOR_SLACK) {
        anchor = Math.round(r.y) * cols + Math.round(r.x);
        anchors[r.index] = anchor;
      }
      hunted[anchor] = 2;
    }
    for (const r of state.players) {
      if (r.alive && r.index !== me.index) this.markLines(state, anchors[r.index]!, me.range, hunt);
    }
    if (profile.trapProbes > 0 && slotAt < NEVER) this.markTraps(state, me, pace, slotAt);

    // Turning back costs a little extra, so that near-equal goals on either side do not make it dither.
    const backX = this.moving === null ? 0 : -DIR_DX[this.moving]!;
    const backY = this.moving === null ? 0 : -DIR_DY[this.moving]!;
    // Take the best haven; a crate spot only counts if a charge laid there can be walked away from.
    let best = -1;
    for (let attempt = 0; attempt < 4; attempt++) {
      best = -1;
      let bestScore = -Infinity;
      for (let i = 0; i < havenCount; i++) {
        const cell = havens[i];
        let score = worth[cell] - routes.havenArrival(base, cell) + (cell === this.goal ? STICKY : 0);
        if (backX !== 0 || backY !== 0) {
          const cx = cell % cols;
          if ((cx - me.x) * backX + ((cell - cx) / cols - me.y) * backY > TURN_SLACK) score -= profile.turnCost;
        }
        if (score > bestScore) {
          bestScore = score;
          best = cell;
        }
      }
      if (best < 0 || best === here || farmWorth[best] <= 0) break;
      const scouted = this.scouted;
      scouted.cell = best;
      scouted.at = Math.ceil(Math.max(routes.havenArrival(base, best), slotAt)) + 1;
      scouted.range = me.range;
      scouted.pierce = me.pierce;
      this.what.build(state, this.view, scouted, null);
      if (this.probe.fromCell(this.what, best, scouted.at, pace, profile.margin, true) >= 0) break;
      worth[best] -= farmWorth[best];
      farmWorth[best] = 0;
    }
    return best;
  }

  /**
   * Killing spots: among the nearest havens from which a charge would reach a
   * rival, the ones where a charge laid on arrival would leave that rival no way
   * out (assuming it stays put until the charge is down) — and the bot one.
   */
  private markTraps(state: GameState, me: PlayerState, pace: number, slotAt: number): void {
    const { profile, routes, base, probe, hunted, worth } = this;
    // Only rivals that would get away from what is already on the field are worth a trap.
    let targets = 0;
    for (const r of state.players) {
      if (!r.alive || r.index === me.index || r.invulnTicks > 0 || r.shield) continue;
      if (probe.fromPlayer(state, base, r, 0, 1, true) >= 0) targets |= 1 << r.index;
    }
    if (targets === 0) return;
    // The spot it is already making for is checked first, so that a trap it is closing in on
    // does not drop out of sight just because other spots came nearer.
    const goal = this.goal;
    let probes = 0;
    if (goal >= 0 && hunted[goal] === 1 && routes.havenArrival(base, goal) <= profile.trapReach) {
      probes += 1;
      if (this.trapsFrom(state, me, goal, targets, pace, slotAt)) worth[goal] += profile.trapValue;
    }
    for (let i = 0; i < routes.havenCount && probes < profile.trapProbes; i++) {
      const cell = routes.havens[i];
      if (hunted[cell] !== 1 || cell === goal) continue;
      if (routes.havenArrival(base, cell) > profile.trapReach) break;
      probes += 1;
      if (this.trapsFrom(state, me, cell, targets, pace, slotAt)) worth[cell] += profile.trapValue;
    }
  }

  /** Would a charge laid at `cell` on arrival leave one of the `targets` (a bit per player) no way out, and the bot one? */
  private trapsFrom(
    state: GameState,
    me: PlayerState,
    cell: number,
    targets: number,
    pace: number,
    slotAt: number,
  ): boolean {
    const { profile, routes, base, what, probe, scouted, cols } = this;
    scouted.cell = cell;
    scouted.at = Math.ceil(Math.max(routes.havenArrival(base, cell), slotAt)) + 1;
    scouted.range = me.range;
    scouted.pierce = me.pierce;
    what.build(state, this.view, scouted, null);
    if (probe.fromCell(what, cell, scouted.at, pace, profile.margin, true) < 0) return false;
    for (const r of state.players) {
      if ((targets & (1 << r.index)) === 0) continue;
      if (!what.isThreatened(Math.round(r.y) * cols + Math.round(r.x))) continue;
      if (probe.fromPlayer(state, what, r, scouted.at, 1, true) < 0) return true;
    }
    return false;
  }

  /** Marks the cells from which a charge of the given range would reach `cell`. */
  private markLines(state: GameState, cell: number, range: number, value: number): void {
    const { cols, base } = this;
    for (let d = 0; d < 4; d++) {
      const stride = d === 0 ? -cols : d === 1 ? 1 : d === 2 ? cols : -1;
      let c = cell;
      for (let i = 0; i < range; i++) {
        c += stride;
        const g = state.grid[c];
        if (g === CELL.Wall || g === CELL.Crate || base.chargeAt[c] >= 0) break;
        if (g === CELL.Empty) this.markHunt(c, value);
      }
    }
  }

  private markHunt(cell: number, value: number): void {
    if (this.hunted[cell] !== 0) return;
    this.hunted[cell] = 1;
    if (this.routes.havenArrival(this.base, cell) <= this.profile.sight) this.worth[cell] += value;
  }

  /**
   * With nothing better to do: a haven a couple of cells from the nearest rival
   * (sharing its cell would only make the two shadow each other), or the one
   * closest to the middle of the arena.
   */
  private driftTarget(state: GameState, me: PlayerState, here: number): number {
    const { routes, base, cols } = this;
    let ax = (cols - 1) / 2;
    let ay = (this.rows - 1) / 2;
    let nearest = Infinity;
    for (const r of state.players) {
      if (!r.alive || r.index === me.index) continue;
      const d = Math.abs(r.x - me.x) + Math.abs(r.y - me.y);
      if (d < nearest) {
        nearest = d;
        ax = r.x;
        ay = r.y;
      }
    }
    const gap = nearest < Infinity ? DRIFT_GAP : 0;
    let best = here;
    let bestScore = Infinity;
    for (let i = 0; i < routes.havenCount; i++) {
      const cell = routes.havens[i];
      const at = routes.havenArrival(base, cell);
      if (at > this.profile.sight) continue;
      const cx = cell % cols;
      const cy = (cell - cx) / cols;
      const score = Math.abs(Math.abs(cx - ax) + Math.abs(cy - ay) - gap) * 1000 + at;
      if (score < bestScore) {
        bestScore = score;
        best = cell;
      }
    }
    return best;
  }

  /**
   * Finds the crate to burn next in order to open a way: towards the part of the
   * arena that survives sudden death when that is near and out of reach, otherwise
   * towards the nearest rival when none can be walked to.
   */
  private refreshDig(state: GameState, me: PlayerState, here: number): void {
    const { base, routes, cols, rows, digWanted, digCost, digFrom, digDone, digHeap } = this;
    const { grid, tick } = state;
    const usable = this.digCrate < 0 || (grid[this.digCrate] === CELL.Crate && base.openAt[this.digCrate] === NEVER);
    if (tick < this.digRefresh && usable) return;
    this.digRefresh = tick + DIG_REFRESH_TICKS;
    this.digCrate = -1;

    digWanted.fill(0);
    const { totalRings } = state.collapse;
    const outside = totalRings > 0 && ringOf(cols, rows, Math.round(me.x), Math.round(me.y)) < totalRings;
    if (outside && tick > state.roundTicks - CORE_RUSH_TICKS) {
      for (let cy = 1; cy < rows - 1; cy++) {
        for (let cx = 1; cx < cols - 1; cx++) {
          const cell = cy * cols + cx;
          if (ringOf(cols, rows, cx, cy) < totalRings || grid[cell] === CELL.Wall) continue;
          if (routes.touches(base, cell)) return;
          digWanted[cell] = 1;
        }
      }
    } else {
      for (const r of state.players) {
        if (!r.alive || r.index === me.index) continue;
        const cell = Math.round(r.y) * cols + Math.round(r.x);
        if (routes.touches(base, cell)) return;
        digWanted[cell] = 1;
      }
    }

    digCost.fill(0x7fffffff);
    digDone.fill(0);
    digHeap.clear();
    digCost[here] = 0;
    digFrom[here] = -1;
    digHeap.push(here, 0);
    let found = -1;
    while (digHeap.size > 0) {
      const cell = digHeap.pop();
      if (digDone[cell] === 1) continue;
      digDone[cell] = 1;
      if (digWanted[cell] === 1) {
        found = cell;
        break;
      }
      for (let d = 0; d < 4; d++) {
        const next = cell + (d === 0 ? -cols : d === 1 ? 1 : d === 2 ? cols : -1);
        const g = grid[next];
        if (g === CELL.Wall || g === CELL.Pit) continue;
        const cost = digCost[cell] + (g === CELL.Crate && base.openAt[next] === NEVER ? DIG_CRATE_COST : 1);
        if (cost < digCost[next]) {
          digCost[next] = cost;
          digFrom[next] = cell;
          digHeap.push(next, cost);
        }
      }
    }
    // Walking back from the target, the last crate met is the first one in the bot's way.
    for (let cell = found; cell >= 0 && cell !== here; cell = digFrom[cell]) {
      if (grid[cell] === CELL.Crate && base.openAt[cell] === NEVER) this.digCrate = cell;
    }
  }

  // ───────────────────────────── steering ─────────────────────────────

  private act(state: GameState, me: PlayerState): PlayerInput {
    this.moving = null;
    if (this.layNow) {
      this.layNow = false;
      return { move: null, bomb: true };
    }
    const cols = this.cols;
    const cx = Math.round(me.x);
    const cy = Math.round(me.y);
    const here = cy * cols + cx;
    while (this.pathAt < this.pathLength && this.pathCells[this.pathAt] === here) this.pathAt += 1;
    if (this.pathAt >= this.pathLength) return settle(me, cx, cy);

    const next = this.pathCells[this.pathAt];
    const step = next - here;
    const dir: Dir | null =
      step === -cols ? DIR.Up : step === 1 ? DIR.Right : step === cols ? DIR.Down : step === -1 ? DIR.Left : null;
    if (dir === null) {
      // Knocked off the route (it should not happen): stop and plan again.
      this.thinkBy(state.tick + 1);
      return settle(me, cx, cy);
    }
    if (state.tick < this.pathTick + this.pathGo[this.pathAt]) {
      // Waiting to set off: a walker already part of the way there just stands still.
      const ahead = (me.x - cx) * DIR_DX[dir] + (me.y - cy) * DIR_DY[dir];
      return ahead > 0 ? { move: null, bomb: false } : settle(me, cx, cy);
    }
    const nx = next % cols;
    const ny = (next - nx) / cols;
    if (!canPlayerEnter(state, me, nx, ny) || this.wouldBurn(state, me, nx, ny)) {
      this.thinkBy(state.tick + 1);
      return settle(me, cx, cy);
    }
    this.moving = dir;
    return { move: dir, bomb: false };
  }

  /** Last check before stepping towards a cell: will a flame still be there when the walker gets onto it? */
  private wouldBurn(state: GameState, me: PlayerState, cx: number, cy: number): boolean {
    // Acid and spikes outlast any walk onto them, and a shield's invulnerability.
    if (me.zombieTicks === 0 && acidAtCell(state, cx, cy)) return true;
    for (const s of state.spikes) {
      if (s.cx === cx && s.cy === cy) return true;
    }
    for (const p of state.portals) {
      if (p.cx === cx && p.cy === cy) return true;
    }
    for (const i of state.ice) {
      if (i.cx === cx && i.cy === cy) return true;
    }
    for (const h of state.holes) {
      if (h.cx === cx && h.cy === cy) return true;
    }
    for (const f of state.flames) {
      if (f.cx !== cx || f.cy !== cy) continue;
      const toEdge = Math.abs(me.x - cx) + Math.abs(me.y - cy) - 0.5;
      // A flame with `timer` ticks left is lethal up to `timer - 1` ticks from now.
      const onIt = Math.max(1, Math.ceil((toEdge * TICK_RATE) / playerSpeed(me) - 1e-6));
      return onIt <= f.timer - 1;
    }
    return false;
  }
}

/**
 * Could a charge laid now on (cx, cy) take this enemy out? Not a mummy that will
 * be under its pyramid by then, nor an alien that will have teleported away, nor
 * a Pulcinella with crates left that is not right next to the charge, nor a ghost
 * that will be see-through: it already is, or it can still turn so and would see the
 * charge, which is not behind it, nor a vampire that will be mist: it already is, for
 * long enough, or the charge is close enough to make it so, nor a mole that will be
 * under the ground: one that is there with no mound yet, or is digging, or may dig by then.
 */
function blastable(e: EnemyState, cx: number, cy: number): boolean {
  if (e.kind === 'vampire') {
    if (e.bat) return true;
    if (e.mistTicks > 0) return e.mistTicks <= SIM.bombFuseTicks;
    const close = Math.abs(Math.round(e.x) - cx) + Math.abs(Math.round(e.y) - cy) <= ENEMY.vampire.mistSense;
    return !close || e.powerTicks > SIM.bombFuseTicks;
  }
  if (e.kind === 'ghost') {
    if (e.fadeTicks > SIM.bombFuseTicks) return false;
    return e.fades === 0 || (cx - e.x) * DIR_DX[e.dir]! + (cy - e.y) * DIR_DY[e.dir]! < 0;
  }
  if (e.kind === 'mole') {
    if (e.moundTicks > 0) return true;
    return e.underTicks === 0 && e.aimTicks === 0 && e.powerTicks + ENEMY.mole.digTicks > SIM.bombFuseTicks;
  }
  if (e.kind === 'pulcinella') return e.crates === 0 || Math.abs(e.x - cx) + Math.abs(e.y - cy) <= 1;
  if (e.kind !== 'mummy' && e.kind !== 'alien') return true;
  return !e.sheltered && e.powerTicks > SIM.bombFuseTicks;
}

/** Steps onto the centre of the bot's own cell, then stands still. */
function settle(me: PlayerState, cx: number, cy: number): PlayerInput {
  const dx = cx - me.x;
  const dy = cy - me.y;
  // Closer than half a step, pressing on would only overshoot the centre.
  if (Math.abs(dx) + Math.abs(dy) <= (playerSpeed(me) / TICK_RATE) * 0.5) return { move: null, bomb: false };
  const move: Dir = dx > 0 ? DIR.Right : dx < 0 ? DIR.Left : dy > 0 ? DIR.Down : DIR.Up;
  return { move, bomb: false };
}

/** What a pickup is worth to this player, in ticks of walking. */
function pickupValue(me: PlayerState, kind: FloorPickupKind): number {
  switch (kind) {
    case 'bomb':
      return me.maxBombs < 4 ? 140 : me.maxBombs < SIM.maxBombs ? 80 : 15;
    case 'range':
      return me.range < 4 ? 130 : me.range < SIM.maxRange ? 70 : 15;
    case 'speed':
      return me.speedLevel < SIM.maxSpeedLevel ? 110 : 15;
    case 'shield':
      return me.shield ? 15 : 120;
    case 'pierce':
      return me.pierce ? 15 : 100;
    case 'kick':
      return me.kick ? 15 : 60;
    case 'revive':
      // Only in the adventure, which no bot plays.
      return 0;
  }
}

/** Creates the CPU controller for `state.players[playerIndex]` (see BotController in contracts.ts). */
export function createBot(playerIndex: number, difficulty: BotDifficulty, seed: number): BotController {
  const profile = PROFILES[difficulty];
  // Bots created from the same seed for different seats must not think alike.
  const rng: RngHolder = { rng: seedRng(seed + Math.imul(playerIndex + 1, 0x632be5ab)) };
  let brain: Brain | null = null;
  let lastTick = -1;
  return {
    update(state: GameState): PlayerInput {
      // Nothing to steer: a seat that is empty or out of the round, or a round that is not under way.
      const me = state.players[playerIndex];
      if (!me || !me.alive || state.phase !== 'playing') return NO_INPUT;
      // A new round (or another arena) starts from a clean slate.
      if (brain === null || state.tick < lastTick || !brain.fits(state)) {
        brain = new Brain(playerIndex, profile, rng, state);
      }
      lastTick = state.tick;
      return brain.update(state);
    },
  };
}
