/**
 * Blast forecast for the CPU players.
 *
 * Replays the fuse of every charge on the field (and when a robot's mine may be
 * set off; Pulcinella's firecracker only by its fuse) — chain reactions, crates that
 * burn away and let later blasts through, flames that are already burning, rings
 * about to collapse, acid puddles, the enemies walking about and the slimes about
 * to rise out of their puddles, the souls of the ghosts, the players
 * turned zombie, the robots' mines, the snowmen's snowballs and their ice, the mounds of the moles and their holes — and records for each cell when it will be lethal ("spans",
 * in ticks relative to the state the forecast was built from) and from when it
 * can be walked on. Everything lives in typed arrays owned by the instance, so a
 * forecast is rebuilt without allocating.
 */
import { ENEMY, SIM, TICK_RATE } from '../config';
import {
  bombAtCell,
  flameAtCell,
  flameSetsOff,
  inMineCircle,
  isWaitingMine,
  overlapsCell,
  playerSpeed,
  ringOf,
} from './game';
import {
  CELL,
  DIR,
  DIR_DX,
  DIR_DY,
  type BombState,
  type Dir,
  type EnemyState,
  type GameState,
  type MissileState,
  type SnowballState,
} from './types';

/** Lethal spans kept per cell; any further one is merged into its neighbour (the cautious way round). */
export const MAX_SPANS = 3;
/** Relative tick standing for "never" / "for ever". */
export const NEVER = 30000;

const MAX_CHARGES = 48;
/** How many steps around an enemy count as dangerous ground. */
const ENEMY_REACH_CELLS = 3;
/** Two spans closer than this are stored as one: such a short lull is of no use to anybody. */
const MIN_LULL = 5;
/** What stops a hunter (addHunter): everything but bare floor, only crates, or neither crates nor charges. */
const BLOCKED_BY_ALL = 0;
const THROUGH_CHARGES = 1;
const THROUGH_CRATES = 2;
/** A robot's mine counts as about to go off when another automaton could walk into its circle within this many ticks. */
const MINE_WATCH_TICKS = 60;

export interface ForecastView {
  /** Index of the player the forecast is made for. */
  viewer: number;
  /** Rival charges laid less than this many ticks ago are not perceived yet. */
  reactionTicks: number;
  /** 0..1: share of the charges whose chain reaction the viewer fails to foresee. */
  chainBlindness: number;
  /** Decides which charges those are, so that every viewer misjudges different ones. */
  salt: number;
  /** A ring collapsing within this many ticks counts as lethal from that moment on. */
  collapseLead: number;
}

/** A charge that does not exist yet: "what if one were laid on `cell` at relative tick `at`?" */
export interface PlannedCharge {
  cell: number;
  at: number;
  range: number;
  pierce: boolean;
}

export class BlastForecast {
  cols = 0;
  rows = 0;
  /** Lethal spans per cell, sorted by start; `spanStart` / `spanEnd` are inclusive relative ticks. */
  readonly spanCount: Uint8Array;
  readonly spanStart: Int16Array;
  readonly spanEnd: Int16Array;
  /** Relative tick from which a cell may be entered (0 = now, NEVER = solid for good). */
  readonly openAt: Int16Array;
  /** Index of the perceived charge resting on (or sliding towards) each cell, -1 when there is none. */
  readonly chargeAt: Int8Array;
  /** 1 on the cells with a slime puddle: walking across them takes longer (ENEMY.gooSlow). */
  readonly goo: Uint8Array;

  /** When the first planned charge would go off (relative tick). */
  plannedBlastAt = NEVER;
  /** How many crates the first planned charge would set alight. */
  plannedCrates = 0;
  /** When the viewer's next charge goes off, NEVER when it has none on the field. */
  ownNextBlast = NEVER;
  /** Per player index: when that player's next charge goes off (NEVER when it has none on the field). */
  readonly nextBlastOf = new Int16Array(4);

  private readonly flameNow: Uint8Array;
  /** Scratch space of the walk around each enemy. */
  private readonly enemyQueue: Int32Array;
  private readonly enemySteps: Int16Array;
  private readonly enemyFirst: Int8Array;
  private readonly enemySeen: Int32Array;
  private enemyStamp = 0;
  private readonly chargeCell = new Int16Array(MAX_CHARGES);
  private readonly chargeTime = new Int16Array(MAX_CHARGES);
  private readonly chargeFrom = new Int16Array(MAX_CHARGES);
  private readonly chargeRange = new Uint8Array(MAX_CHARGES);
  private readonly chargePierce = new Uint8Array(MAX_CHARGES);
  private readonly chargeBlind = new Uint8Array(MAX_CHARGES);
  /** 1 for Pulcinella's firecracker: only its fuse sets it off, never a flame. */
  private readonly chargeSteady = new Uint8Array(MAX_CHARGES);
  private readonly chargeOwn = new Uint8Array(MAX_CHARGES);
  private readonly chargeOwner = new Int8Array(MAX_CHARGES);
  private readonly chargeDone = new Uint8Array(MAX_CHARGES);
  private chargeCount = 0;
  /** Charges below this index are on the field; the ones from it on are only planned. */
  private existing = 0;
  private immune = 0;

  constructor(size: number) {
    this.spanCount = new Uint8Array(size);
    this.spanStart = new Int16Array(size * MAX_SPANS);
    this.spanEnd = new Int16Array(size * MAX_SPANS);
    this.openAt = new Int16Array(size);
    this.chargeAt = new Int8Array(size);
    this.goo = new Uint8Array(size);
    this.flameNow = new Uint8Array(size);
    this.enemyQueue = new Int32Array(size);
    this.enemySteps = new Int16Array(size);
    this.enemyFirst = new Int8Array(size);
    this.enemySeen = new Int32Array(size);
  }

  /** Rebuilds the forecast from `state`, optionally adding up to two charges that are only being considered. */
  build(state: GameState, view: ForecastView, first: PlannedCharge | null, second: PlannedCharge | null): void {
    const { cols, rows, grid } = state;
    const size = cols * rows;
    const { openAt, chargeAt, flameNow } = this;
    this.cols = cols;
    this.rows = rows;
    this.immune = state.players[view.viewer]?.invulnTicks ?? 0;

    this.spanCount.fill(0, 0, size);
    chargeAt.fill(-1, 0, size);
    flameNow.fill(0, 0, size);
    this.goo.fill(0, 0, size);
    for (const g of state.goo) this.goo[g.cy * cols + g.cx] = 1;
    for (let i = 0; i < size; i++) openAt[i] = grid[i] === CELL.Empty ? 0 : NEVER;
    for (const b of state.burning) openAt[b.cy * cols + b.cx] = b.timer;
    for (const f of state.flames) {
      // A flame with one tick left is removed before it can hurt anybody again.
      if (f.timer < 2) continue;
      const cell = f.cy * cols + f.cx;
      flameNow[cell] = 1;
      this.addSpan(cell, 0, f.timer - 1);
    }

    let count = 0;
    for (const b of state.bombs) {
      if (count >= MAX_CHARGES - 2) break;
      if (b.owner !== view.viewer && state.tick - b.placedTick < view.reactionTicks) continue;
      const cell = b.slideDir === null ? Math.round(b.y) * cols + Math.round(b.x) : restingCell(state, b);
      this.chargeCell[count] = cell;
      this.chargeTime[count] = isWaitingMine(b)
        ? mineFuse(state, b, view.viewer)
        : flameNow[cell] === 1 && !b.firecracker
          ? Math.min(b.timer, SIM.chainTicks)
          : b.timer;
      this.chargeSteady[count] = b.firecracker ? 1 : 0;
      this.chargeFrom[count] = 0;
      this.chargeRange[count] = b.range;
      this.chargePierce[count] = b.pierce ? 1 : 0;
      this.chargeBlind[count] = misjudged(b.id, view) ? 1 : 0;
      this.chargeOwn[count] = b.owner === view.viewer ? 1 : 0;
      this.chargeOwner[count] = b.owner;
      this.chargeDone[count] = 0;
      if (chargeAt[cell] < 0) chargeAt[cell] = count;
      if (grid[cell] === CELL.Empty) openAt[cell] = NEVER;
      count += 1;
    }
    this.existing = count;
    this.chargeCount = count;
    if (first) this.plan(grid, first);
    if (second) this.plan(grid, second);

    this.plannedBlastAt = NEVER;
    this.plannedCrates = 0;
    this.ownNextBlast = NEVER;
    this.nextBlastOf.fill(NEVER);
    // Detonations in chronological order; ties go to the older charge, as in the simulation.
    for (;;) {
      let next = -1;
      let at = NEVER;
      for (let i = 0; i < this.chargeCount; i++) {
        if (this.chargeDone[i] === 0 && this.chargeTime[i] < at) {
          at = this.chargeTime[i];
          next = i;
        }
      }
      if (next < 0) break;
      const crates = this.detonate(grid, next, at);
      if (next < this.existing) {
        const owner = this.chargeOwner[next];
        if (owner >= 0 && owner < 4 && at < this.nextBlastOf[owner]) this.nextBlastOf[owner] = at;
      }
      if (next === this.existing) {
        this.plannedBlastAt = at;
        this.plannedCrates = crates;
      } else if (this.chargeOwn[next] === 1 && at < this.ownNextBlast) {
        this.ownNextBlast = at;
      }
    }

    this.addCollapses(state, view.collapseLead);
    this.addEnemies(state, view.viewer);
    this.addMines(state, view);
  }

  /** Will anything lethal happen on this cell from now on? */
  isThreatened(cell: number): boolean {
    return this.spanCount[cell] > 0;
  }

  /** Relative tick of the first lethal moment on a cell, NEVER when it is not threatened. */
  firstThreat(cell: number): number {
    return this.spanCount[cell] > 0 ? this.spanStart[cell * MAX_SPANS] : NEVER;
  }

  /**
   * How many crates a charge laid on `cell` would burn — counting only crates no
   * pending blast will reach. Returns that count, plus 100 when `wanted` is one of them.
   */
  crateYield(grid: readonly number[], cell: number, range: number, pierce: boolean, wanted: number): number {
    const { cols, openAt } = this;
    let total = 0;
    for (let d = 0; d < 4; d++) {
      const stride = DIR_DX[d] + DIR_DY[d] * cols;
      let c = cell;
      for (let i = 0; i < range; i++) {
        c += stride;
        const g = grid[c];
        if (g === CELL.Wall) break;
        if (g !== CELL.Crate || openAt[c] !== NEVER) continue;
        total += c === wanted ? 101 : 1;
        if (!pierce) break;
      }
    }
    return total;
  }

  private plan(grid: readonly number[], planned: PlannedCharge): void {
    const index = this.chargeCount;
    this.chargeCell[index] = planned.cell;
    this.chargeTime[index] = planned.at + SIM.bombFuseTicks;
    this.chargeFrom[index] = planned.at;
    this.chargeRange[index] = planned.range;
    this.chargePierce[index] = planned.pierce ? 1 : 0;
    this.chargeBlind[index] = 0;
    this.chargeSteady[index] = 0;
    this.chargeOwn[index] = 0;
    this.chargeDone[index] = 0;
    if (grid[planned.cell] === CELL.Empty) this.openAt[planned.cell] = NEVER;
    this.chargeCount = index + 1;
  }

  /** Burns the cross of charge `index` at relative tick `at`; returns the number of crates set alight. */
  private detonate(grid: readonly number[], index: number, at: number): number {
    const { cols, openAt, chargeAt, chargeDone, chargeTime, chargeCell, chargeFrom, existing, chargeCount } = this;
    const cell = chargeCell[index];
    const range = this.chargeRange[index];
    const pierce = this.chargePierce[index] === 1;
    const until = at + SIM.flameTicks - 1;
    chargeDone[index] = 1;
    if (grid[cell] === CELL.Empty && openAt[cell] === NEVER) openAt[cell] = at;
    this.addSpan(cell, at, until);

    let crates = 0;
    for (let d = 0; d < 4; d++) {
      const stride = DIR_DX[d] + DIR_DY[d] * cols;
      let c = cell;
      for (let i = 0; i < range; i++) {
        c += stride;
        const g = grid[c];
        if (g === CELL.Wall) break;
        if (g === CELL.Crate) {
          const open = openAt[c];
          if (open === NEVER) {
            openAt[c] = at + SIM.flameTicks;
            crates += 1;
          }
          // An intact crate catches fire, one that is still burning just blocks: either way the blast ends here.
          if (open === NEVER || at < open) {
            if (pierce) continue;
            break;
          }
        }
        let other = chargeAt[c];
        if (other >= 0 && chargeDone[other] === 1) other = -1;
        for (let k = existing; other < 0 && k < chargeCount; k++) {
          if (chargeDone[k] === 0 && chargeCell[k] === c && chargeFrom[k] <= at) other = k;
        }
        this.addSpan(c, at, until);
        if (other >= 0) {
          if (
            this.chargeBlind[other] === 0 &&
            this.chargeSteady[other] === 0 &&
            chargeTime[other] > at + SIM.chainTicks
          ) {
            chargeTime[other] = at + SIM.chainTicks;
          }
          break;
        }
      }
    }
    return crates;
  }

  /** Rings due to collapse within `lead` ticks: lethal from the collapse on, and gone for good. */
  private addCollapses(state: GameState, lead: number): void {
    if (state.roundTicks <= 0) return;
    const { cols, rows } = state;
    const { collapsedRings, totalRings } = state.collapse;
    for (let ring = collapsedRings; ring < totalRings; ring++) {
      const at = state.roundTicks + ring * SIM.ringIntervalTicks + SIM.ringWarningTicks - state.tick;
      if (at > lead) break;
      for (let cy = 1; cy < rows - 1; cy++) {
        for (let cx = 1; cx < cols - 1; cx++) {
          if (ringOf(cols, rows, cx, cy) === ring) this.addSpan(cy * cols + cx, Math.max(0, at), NEVER);
        }
      }
    }
  }

  /**
   * Acid is as bad as lethal, for good: a zombie lays no charges and dies unless
   * something cures it; so is the floor around a puddle yet to spread, from the
   * moment it spreads. Spikes are lethal for good too (only a blast
   * breaks them, which the bot does not count on). An enemy is lethal around
   * itself: every cell it could walk to within ENEMY_REACH_CELLS steps, from
   * the moment it could get there at its fastest pace until a while later - and
   * further down the lane it is heading along, where a zombie runs once it has
   * seen somebody. A cell it would reach "right away" still leaves the
   * time it takes to close the gap to a bite. So is the slime that will rise out
   * of each slime puddle, from the moment its time is up. A player turned zombie is a hunter
   * too, for as long as it stays one; while the viewer is a zombie itself, acid,
   * zombies and zombie players leave it alone. Portals are kept off like spikes:
   * nobody wants to land who knows where. A see-through ghost walks through crates
   * and charges, one that can still turn so through charges; the soul of a dead one
   * is a ghost to come, from when the nearest living ghost could touch it. The bat of
   * a vampire counts as deadly too: it takes every pickup and is a vampire again. An
   * alien's laser is lethal down the line it aims along when it shoots, and down
   * the lines it looks along once it may take aim again, for a while: the time to
   * aim and shoot. A snowman's snowballs count as deadly too, on the lanes it may
   * throw down and in flight, for as long as they can freeze the viewer: who stands
   * frozen next to an enemy, or to a charge, is as good as lost. Ice is kept off like
   * the portals: who slips on it does not choose where to stop. A mole under the ground
   * is as invisible to the bots as to anybody, up to its mound: a hunter to come, from when
   * it comes out. Its hole is lethal until it closes up.
   */
  private addEnemies(state: GameState, viewer: number): void {
    const { cols } = state;
    const me = state.players[viewer];
    const spared = me && me.alive ? me.zombieTicks : 0;
    for (const a of state.acid) {
      const cell = a.cy * cols + a.cx;
      this.addSpan(cell, spared, NEVER);
      if (a.timer === 0) continue;
      // Its timer runs out during the step `timer` ticks from now, before the acid turns anybody.
      for (const next of [cell - cols, cell + 1, cell + cols, cell - 1]) {
        if (state.grid[next] === CELL.Empty) this.addSpan(next, Math.max(spared, a.timer), NEVER);
      }
    }
    for (const s of state.spikes) this.addSpan(s.cy * cols + s.cx, 0, NEVER);
    for (const p of state.portals) this.addSpan(p.cy * cols + p.cx, 0, NEVER);
    // Who stands on ice already walks off it as off any floor.
    const under = me ? Math.round(me.y) * cols + Math.round(me.x) : -1;
    for (const i of state.ice) {
      if (i.cy * cols + i.cx !== under) this.addSpan(i.cy * cols + i.cx, 0, NEVER);
    }
    for (const h of state.holes) this.addSpan(h.cy * cols + h.cx, 0, h.timer);
    // Ticks for which no snowball can freeze the viewer: still frozen, or just thawed.
    const warm = me ? (me.frozenTicks > 0 ? me.frozenTicks + ENEMY.snowman.warmTicks : me.warmTicks) : 0;
    for (const s of state.snowballs) this.addSnowball(state, s, warm);
    for (const e of state.enemies) {
      if (e.underTicks > 0) {
        // Under the ground a mole shows itself only by its mound: it comes out of it, and walks off, once its time is up.
        if (e.moundTicks === 0) continue;
        this.addHunter(state, e.x, e.y, e.dir, TICK_RATE / ENEMY.mole.speed, 0, 0, NEVER, e.moundTicks);
        continue;
      }
      // At its fastest, a kind that chases may break into a run at any moment, as far down the lane ahead as it sees.
      const tuning = ENEMY[e.kind];
      const chases = 'chaseSpeed' in tuning;
      const fastest = e.bat ? ENEMY.vampire.batChaseSpeed : chases ? tuning.chaseSpeed : tuning.speed;
      const sight = chases ? tuning.sight : 0;
      const through = e.fadeTicks > 0 ? THROUGH_CRATES : e.fades > 0 ? THROUGH_CHARGES : BLOCKED_BY_ALL;
      if (e.kind === 'alien') this.addLaser(state, e);
      if (e.kind === 'robot') this.addLaunches(state, e);
      if (e.kind === 'snowman') this.addThrows(state, e, warm);
      // A pyramid is solid for as long as the bot can tell.
      if (e.sheltered) this.openAt[Math.round(e.y) * cols + Math.round(e.x)] = NEVER;
      const floor = e.kind === 'zombie' ? spared : 0;
      this.addHunter(state, e.x, e.y, e.dir, TICK_RATE / fastest, sight, floor, NEVER, 0, through);
    }
    for (const s of state.souls) {
      let gap = Infinity;
      for (const e of state.enemies) {
        if (e.kind === 'ghost') gap = Math.min(gap, Math.abs(e.x - s.cx) + Math.abs(e.y - s.cy));
      }
      if (gap > ENEMY.ghost.soulSense) continue;
      const perCell = TICK_RATE / ENEMY.ghost.chaseSpeed;
      const delay = Math.max(0, Math.floor((gap - ENEMY.reach) * perCell));
      this.addHunter(state, s.cx, s.cy, DIR.Down, perCell, 0, 0, NEVER, delay, s.fades > 0 ? THROUGH_CHARGES : 0);
    }
    // A whole slime rises out of every slime puddle once its time is up: a hunter from then on.
    for (const g of state.goo) {
      this.addHunter(state, g.cx, g.cy, DIR.Down, TICK_RATE / ENEMY.slime.speed, 0, 0, NEVER, g.timer);
    }
    for (const m of state.missiles) this.addMissile(state, m);
    for (const p of state.players) {
      if (!p.alive || p.index === viewer || p.zombieTicks === 0) continue;
      this.addHunter(state, p.x, p.y, p.facing, TICK_RATE / playerSpeed(p), 0, spared, p.zombieTicks);
    }
  }

  /** The lines an alien's laser may sweep (see addEnemies). */
  private addLaser(state: GameState, e: EnemyState): void {
    const { cols, grid } = state;
    const here = Math.round(e.y) * cols + Math.round(e.x);
    const sweep = (dir: number, from: number, to: number): void => {
      const stride = DIR_DX[dir]! + DIR_DY[dir]! * cols;
      let cell = here + stride;
      for (let k = 1; k <= ENEMY.alien.sight && grid[cell] === CELL.Empty && this.chargeAt[cell] < 0; k++) {
        this.addSpan(cell, from, to);
        cell += stride;
      }
    };
    if (e.aimTicks > 0) {
      sweep(e.dir, Math.max(0, e.aimTicks - 3), e.aimTicks + 1);
      return;
    }
    const from = e.reloadTicks + ENEMY.alien.aimTicks;
    for (const dir of [e.dir, (e.dir + 1) % 4, (e.dir + 3) % 4]) sweep(dir, from, from + ENEMY.alien.aimTicks * 2);
  }

  /**
   * The lanes a robot may fire down once reloaded: ahead and to its sides, from
   * ENEMY.robot.minRange cells on, each cell from when a missile could get there.
   */
  private addLaunches(state: GameState, e: EnemyState): void {
    const { cols, grid } = state;
    const here = Math.round(e.y) * cols + Math.round(e.x);
    const perCell = TICK_RATE / ENEMY.robot.missileSpeed;
    for (const dir of [e.dir, (e.dir + 1) % 4, (e.dir + 3) % 4]) {
      const stride = DIR_DX[dir]! + DIR_DY[dir]! * cols;
      let cell = here + stride;
      for (let k = 1; k <= ENEMY.robot.sight && grid[cell] === CELL.Empty && this.chargeAt[cell] < 0; k++) {
        const at = e.reloadTicks + Math.floor(k * perCell);
        if (k >= ENEMY.robot.minRange - 1) this.addSpan(cell, at, at + SIM.flameTicks);
        cell += stride;
      }
    }
  }

  /**
   * The lanes a snowman may throw down: the one it is aiming along, or ahead and
   * to its sides once it may take aim again, each cell from when a snowball could
   * get there; not before relative tick `warm`.
   */
  private addThrows(state: GameState, e: EnemyState, warm: number): void {
    const { cols, grid } = state;
    const here = Math.round(e.y) * cols + Math.round(e.x);
    const perCell = TICK_RATE / ENEMY.snowman.snowballSpeed;
    const aiming = e.aimTicks > 0;
    const thrown = aiming ? e.aimTicks : e.reloadTicks + ENEMY.snowman.aimTicks;
    for (const dir of aiming ? [e.dir] : [e.dir, (e.dir + 1) % 4, (e.dir + 3) % 4]) {
      const stride = DIR_DX[dir]! + DIR_DY[dir]! * cols;
      let cell = here + stride;
      for (let k = 1; k <= ENEMY.snowman.sight && grid[cell] === CELL.Empty && this.chargeAt[cell] < 0; k++) {
        const at = thrown + Math.floor((k - 1) * perCell);
        const until = at + Math.ceil(perCell * 2) + (aiming ? 0 : ENEMY.snowman.aimTicks);
        this.addSpan(cell, Math.max(at, warm), until);
        cell += stride;
      }
    }
  }

  /** A snowball in flight: its lane, each cell while it passes; not before relative tick `warm`. */
  private addSnowball(state: GameState, s: SnowballState, warm: number): void {
    const { cols, grid } = state;
    const stride = DIR_DX[s.dir]! + DIR_DY[s.dir]! * cols;
    const perCell = TICK_RATE / ENEMY.snowman.snowballSpeed;
    let cell = Math.round(s.y) * cols + Math.round(s.x);
    for (let at = 0; ; at += perCell) {
      this.addSpan(cell, Math.max(0, Math.floor(at - perCell), warm), Math.ceil(at + perCell));
      const g = grid[cell + stride];
      if ((g !== CELL.Empty && g !== CELL.Pit) || this.chargeAt[cell + stride] >= 0) return;
      cell += stride;
    }
  }

  /** A missile in flight: its lane while it passes, then the blast where the lane ends. */
  private addMissile(state: GameState, m: MissileState): void {
    const { cols, grid } = state;
    const stride = DIR_DX[m.dir]! + DIR_DY[m.dir]! * cols;
    const perCell = TICK_RATE / ENEMY.robot.missileSpeed;
    let cell = Math.round(m.y) * cols + Math.round(m.x);
    let at = 0;
    for (;;) {
      this.addSpan(cell, Math.max(0, at - perCell), at + SIM.flameTicks);
      const g = grid[cell + stride];
      if ((g !== CELL.Empty && g !== CELL.Pit) || this.chargeAt[cell + stride] >= 0) break;
      cell += stride;
      at += perCell;
    }
    const end = Math.ceil(at);
    for (let d = 0; d < 4; d++) {
      const side = DIR_DX[d]! + DIR_DY[d]! * cols;
      let c = cell;
      for (let i = 0; i < ENEMY.robot.missileRange; i++) {
        c += side;
        if (grid[c] !== CELL.Empty && grid[c] !== CELL.Pit) break;
        this.addSpan(c, end, end + SIM.flameTicks);
      }
    }
  }

  /**
   * The circle of a robot's mine no flame has set off is kept off like spikes,
   * for as long as the mine lies there: whoever walks into it sets the mine off.
   * Every cell whose centre lies in it, the eight around included. Mines laid
   * too recently to be perceived are left out, as in the charges.
   */
  private addMines(state: GameState, view: ForecastView): void {
    const { cols } = state;
    for (const b of state.bombs) {
      if (!isWaitingMine(b) || state.tick - b.placedTick < view.reactionTicks) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (inMineCircle(b, b.x + dx, b.y + dy)) this.addSpan((b.y + dy) * cols + b.x + dx, 0, NEVER);
        }
      }
    }
  }

  /**
   * Marks the ground a hunter at (x, y) heading `dir` can bite on, between relative
   * ticks `floor` and `until`; one that shows up only `delay` ticks from now
   * (a slime rising out of its puddle) bites that much later. `through`: what it
   * can walk through.
   */
  private addHunter(
    state: GameState,
    x: number,
    y: number,
    dir: Dir,
    perCell: number,
    lane: number,
    floor: number,
    until: number,
    delay = 0,
    through = BLOCKED_BY_ALL,
  ): void {
    const { cols, grid } = state;
    const { enemyQueue: queue, enemySteps: steps, enemyFirst: first } = this;
    const open = (cell: number): boolean => {
      const g = grid[cell];
      if (g !== CELL.Empty && (g !== CELL.Crate || through < THROUGH_CRATES)) return false;
      return this.chargeAt[cell] < 0 || through >= THROUGH_CHARGES;
    };
    const span = (cell: number, from: number, to: number): void => {
      this.addSpan(cell, Math.max(from + delay, floor), Math.min(to + delay, until));
    };
    const linger = Math.ceil(perCell * 3);
    const rx = Math.round(x);
    const ry = Math.round(y);
    const here = ry * cols + rx;
    // How far it already is from its cell centre, and which way.
    const offset = Math.abs(x - rx) + Math.abs(y - ry);
    const leaning = x > rx ? 1 : x < rx ? 3 : y > ry ? 2 : y < ry ? 0 : -1;
    const lethalFrom = (distance: number): number => Math.max(0, Math.floor((distance - ENEMY.reach) * perCell));
    this.enemyStamp += 1;
    const stamp = this.enemyStamp;
    steps[here] = 0;
    first[here] = -1;
    this.enemySeen[here] = stamp;
    span(here, 0, linger);
    let tail = 0;
    queue[tail++] = here;
    for (let head = 0; head < tail; head++) {
      const cell = queue[head];
      if (steps[cell] >= ENEMY_REACH_CELLS) continue;
      for (let d = 0; d < 4; d++) {
        const next = cell + DIR_DX[d] + DIR_DY[d] * cols;
        if (this.enemySeen[next] === stamp || !open(next)) continue;
        this.enemySeen[next] = stamp;
        steps[next] = steps[cell] + 1;
        first[next] = cell === here ? d : first[cell];
        queue[tail++] = next;
        const distance = steps[next] + (first[next] === leaning ? -offset : offset);
        const from = lethalFrom(distance);
        span(next, from, from + linger);
      }
    }
    // Down the lane ahead, where it is heading.
    const stride = DIR_DX[dir] + DIR_DY[dir] * cols;
    let cell = here + stride;
    for (let k = 1; k <= lane && open(cell); k++) {
      if (k > ENEMY_REACH_CELLS) {
        const from = lethalFrom(k + (dir === leaning ? -offset : offset));
        span(cell, from, from + linger);
      }
      cell += stride;
    }
  }

  private addSpan(cell: number, from: number, to: number): void {
    if (from < this.immune) from = this.immune;
    if (to < from) return;
    const { spanStart, spanEnd } = this;
    const base = cell * MAX_SPANS;
    const n = this.spanCount[cell];

    let at = 0;
    while (at < n && spanEnd[base + at] + MIN_LULL < from) at += 1;
    if (at < n && spanStart[base + at] - MIN_LULL <= to) {
      // Overlaps (or nearly touches) span `at`: widen it and swallow the ones it now reaches.
      const start = Math.min(spanStart[base + at], from);
      let end = Math.max(spanEnd[base + at], to);
      let last = at;
      while (last + 1 < n && spanStart[base + last + 1] - MIN_LULL <= end) {
        last += 1;
        end = Math.max(end, spanEnd[base + last]);
      }
      spanStart[base + at] = start;
      spanEnd[base + at] = end;
      const removed = last - at;
      if (removed > 0) {
        for (let i = last + 1; i < n; i++) {
          spanStart[base + i - removed] = spanStart[base + i];
          spanEnd[base + i - removed] = spanEnd[base + i];
        }
        this.spanCount[cell] = n - removed;
      }
      return;
    }
    if (n === MAX_SPANS) {
      // No room left: stretch a neighbour over the gap, which only errs on the safe side.
      if (at === n) spanEnd[base + n - 1] = to;
      else spanStart[base + at] = from;
      return;
    }
    for (let i = n; i > at; i--) {
      spanStart[base + i] = spanStart[base + i - 1];
      spanEnd[base + i] = spanEnd[base + i - 1];
    }
    spanStart[base + at] = from;
    spanEnd[base + at] = to;
    this.spanCount[cell] = n + 1;
  }
}

/** Does this viewer fail to foresee the chain reaction of that charge? */
function misjudged(bombId: number, view: ForecastView): boolean {
  if (view.chainBlindness <= 0) return false;
  const h = Math.imul(bombId ^ view.salt, 0x9e3779b1) >>> 0;
  return h / 4294967296 < view.chainBlindness;
}

/**
 * When a robot's mine no flame has set off yet goes off, as a relative tick: right
 * after a flame lit on it after it was left; otherwise when the nearest other
 * automaton could walk into its circle, if that is soon (MINE_WATCH_TICKS); else
 * NEVER. A blast reaching it later is the forecast's chain reaction.
 */
function mineFuse(state: GameState, mine: BombState, viewer: number): number {
  const flame = flameAtCell(state, mine.x, mine.y);
  // A flame with one tick left is gone before the charges are looked at.
  if (flame && flame.timer >= 2 && flameSetsOff(state, mine, flame)) return SIM.chainTicks;
  let soonest = NEVER;
  for (const p of state.players) {
    if (!p.alive || p.index === viewer || mine.passThrough.includes(p.index)) continue;
    const gap = Math.hypot(p.x - mine.x, p.y - mine.y) - ENEMY.robot.mineRadius;
    soonest = Math.min(soonest, Math.max(1, Math.ceil((gap * TICK_RATE) / playerSpeed(p))));
  }
  return soonest <= MINE_WATCH_TICKS ? soonest : NEVER;
}

/** Cell on which a sliding charge will be when it stops or goes off, with the field as it is now. */
function restingCell(state: GameState, bomb: BombState): number {
  const dir = bomb.slideDir ?? 0;
  const dx = DIR_DX[dir];
  const dy = DIR_DY[dir];
  const reach = (bomb.timer * SIM.bombSlideSpeed) / TICK_RATE;
  // The charge only looks at what lies ahead when it is on a cell centre.
  let cx = dx > 0 ? Math.ceil(bomb.x) : dx < 0 ? Math.floor(bomb.x) : bomb.x;
  let cy = dy > 0 ? Math.ceil(bomb.y) : dy < 0 ? Math.floor(bomb.y) : bomb.y;
  let travelled = Math.abs(cx - bomb.x) + Math.abs(cy - bomb.y);
  while (travelled <= reach) {
    const nx = cx + dx;
    const ny = cy + dy;
    if (state.grid[ny * state.cols + nx] !== CELL.Empty) break;
    const other = bombAtCell(state, nx, ny);
    if (other && other !== bomb) break;
    let occupied = false;
    for (const p of state.players) {
      if (p.alive && overlapsCell(p.x, p.y, nx, ny)) occupied = true;
    }
    for (const e of state.enemies) {
      if (e.fadeTicks === 0 && e.underTicks === 0 && overlapsCell(e.x, e.y, nx, ny)) occupied = true;
    }
    if (occupied) break;
    cx = nx;
    cy = ny;
    travelled += 1;
  }
  if (travelled > reach) {
    cx = Math.round(bomb.x + dx * reach);
    cy = Math.round(bomb.y + dy * reach);
  }
  return cy * state.cols + cx;
}
