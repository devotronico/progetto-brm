/**
 * Visual test harness of the renderer: the real simulation at 60 Hz with a
 * small random driver for every player, drawn full-window through the public
 * contract (createRenderer / startRound / syncTick / render).
 *
 * Query parameters
 *   arena=<n>      index into ARENAS (default 0)
 *   theme=<id>     overrides the theme of the arena (THEME_IDS: piazza, giardino, molo,
 *                  tetti and the five worlds of the adventure)
 *   adventure=<n>  plays stage n (0-29) of the adventure instead of a catalogue arena:
 *                  its map, generator, traps and enemies (theme= still overrides)
 *   size=<c>x<r>   replaces the layout with a generated one of that size (odd numbers)
 *   seed=<n>       round seed (default 7)
 *   players=<n>    1-4 (default 4)
 *   slots=a,b,..   lobby seat of each player (default 0,1,2,3)
 *   quality=low|medium|high   (default medium)
 *   camera=game|attract       (default game)
 *   round=<s>      seconds before sudden death, 0 = none (default 120)
 *   insets=t,r,b,l view insets in CSS px (default none)
 *   shake=0        disables the screen shake
 *   paused=1       starts paused: nothing moves until a script drives it
 *   driver=0       players stand still unless a script passes inputs
 *   hud=1          shows a small status line
 *   nowebgl=1      pretends WebGL is missing (to see the error path)
 *
 * Scripted captures (scripts/shot.mjs --script dev/render-flows/...) use
 * `window.__sandbox`: see the Sandbox interface below.
 */
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import { ADVENTURE, DT, ENEMY, LINE_TRAPS, SIM, TICK_RATE, type PickupKind } from '../src/config';
import type { CameraMode, GameRenderer, GraphicsQuality, RoundRenderInfo, ViewInsets } from '../src/contracts';
import { createRenderer } from '../src/render';
import { StageRenderer, type RenderStats, type StageProbe } from '../src/render/renderer';
import { ADVENTURE_STAGES, adventureStage } from '../src/sim/adventure';
import { ARENAS } from '../src/sim/arenas';
import {
  canPlayerEnter,
  computeBlast,
  createGame,
  getCell,
  pickupAtCell,
  playerSpeed,
  stepGame,
} from '../src/sim/game';
import {
  ALL_DIRS,
  CELL,
  DIR_DX,
  DIR_DY,
  NO_INPUT,
  THEME_IDS,
  oppositeDir,
  type ArenaDef,
  type BombState,
  type Cell,
  type Dir,
  type EnemyState,
  type GameEvent,
  type GameState,
  type PlayerInput,
  type PlayerState,
  type ThemeId,
  type GeneratorState,
  type TrapState,
} from '../src/sim/types';

interface RoundOptions {
  arena: number;
  /** A stage of the adventure (0-14) played instead of `arena`, or null. */
  adventure: number | null;
  /** Theme override, or null for the arena's own. */
  theme: ThemeId | null;
  /** Generated layout size, or null for the arena's own layout. */
  size: { cols: number; rows: number } | null;
  seed: number;
  players: number;
  slots: number[];
  roundSeconds: number;
}

/** Helpers for building a situation by hand inside `stage()`. They edit the state they were given. */
interface StageTools {
  /** Removes crates, loot, charges, flames and pickups from a rectangle of cells (walls stay). */
  clear(x0: number, y0: number, x1: number, y1: number): void;
  cell(cx: number, cy: number, value: Cell): void;
  crate(cx: number, cy: number, loot?: PickupKind | null): void;
  bomb(
    owner: number,
    cx: number,
    cy: number,
    options?: { timer?: number; range?: number; pierce?: boolean },
  ): BombState;
  pickup(kind: PickupKind, cx: number, cy: number): void;
  /** The key of player `player` on (cx, cy), dropped a while ago; the player is dead already, or goes with it. */
  key(player: number, cx: number, cy: number): void;
  player(index: number, patch: Partial<PlayerState>): void;
  /** Puts a zombie on (cx, cy); `patch` sets its heading, chase and so on. */
  zombie(cx: number, cy: number, patch?: Partial<EnemyState>): EnemyState;
  /** Puts a ghost on (cx, cy); `patch` sets its heading, chase, ticks left see-through and so on. */
  ghost(cx: number, cy: number, patch?: Partial<EnemyState>): EnemyState;
  /** The soul of a dead ghost on (cx, cy), with its transparency still to use. */
  soul(cx: number, cy: number): void;
  /** Puts a slime on (cx, cy); `patch` sets its heading, `split` and so on. */
  slime(cx: number, cy: number, patch?: Partial<EnemyState>): EnemyState;
  /** A slime puddle on (cx, cy) whose slime rises in `timer` ticks (default: just spilled). */
  goo(cx: number, cy: number, timer?: number): void;
  /** Puts a mummy on (cx, cy); `patch` sets its heading, pyramid and so on. */
  mummy(cx: number, cy: number, patch?: Partial<EnemyState>): EnemyState;
  /** A floor of spikes on (cx, cy). */
  spikes(cx: number, cy: number): void;
  /** Puts an alien on (cx, cy); `patch` sets its heading, aim, power and so on. */
  alien(cx: number, cy: number, patch?: Partial<EnemyState>): EnemyState;
  /** A portal on (cx, cy). */
  portal(cx: number, cy: number): void;
  /** Puts a robot on (cx, cy); `patch` sets its heading, reload and so on. */
  robot(cx: number, cy: number, patch?: Partial<EnemyState>): EnemyState;
  /** A robot's missile at (x, y) flying along `dir`. */
  missile(x: number, y: number, dir: Dir): void;
  /** A robot's mine on (cx, cy), left a while ago (`fresh`: just now, so that it pops up). */
  mine(cx: number, cy: number, fresh?: boolean): BombState;
  /** Puts a Pulcinella on (cx, cy); `patch` sets its heading, chase, crates and so on. */
  pulcinella(cx: number, cy: number, patch?: Partial<EnemyState>): EnemyState;
  /** Puts a vampire on (cx, cy); `patch` sets its heading, chase, mist, bat and so on. */
  vampire(cx: number, cy: number, patch?: Partial<EnemyState>): EnemyState;
  /** Puts a snowman on (cx, cy); `patch` sets its heading, aim, reload time and so on. */
  snowman(cx: number, cy: number, patch?: Partial<EnemyState>): EnemyState;
  /** A slab of ice on (cx, cy). */
  ice(cx: number, cy: number): void;
  /** Puts a mole on (cx, cy); `patch` sets its heading, digging, time under the ground, mound and so on. */
  mole(cx: number, cy: number, patch?: Partial<EnemyState>): EnemyState;
  /** The hole of a mole on (cx, cy), which closes in `timer` ticks (default: just dug). */
  hole(cx: number, cy: number, timer?: number): void;
  /** Pulcinella's firecracker on (cx, cy) with `timer` ticks of fuse left (default: the full fuse). */
  firecracker(cx: number, cy: number, timer?: number): BombState;
  /** An acid puddle on (cx, cy) that spreads in `timer` ticks (default: just spilled; 0: it does not spread). */
  acid(cx: number, cy: number, timer?: number): void;
  /** Adventure maps: patches the generator (its cell turns Empty with hp 0, Wall otherwise). */
  generator(patch: Partial<GeneratorState>): void;
  /** Adventure maps: patches trap number `index`; a warning or active trap without cells gets its own. */
  trap(index: number, patch: Partial<TrapState>): void;
}

interface Sandbox {
  readonly renderer: GameRenderer;
  readonly state: GameState;
  readonly info: RoundRenderInfo;
  readonly arenas: readonly { id: string; theme: string; cols: number; rows: number }[];
  paused: boolean;
  /** When false the built-in random driver is off and players only move on inputs passed to step/play. */
  driver: boolean;
  /** Simulates `n` ticks at once, syncing the renderer after each one. Returns all their events. */
  step(n?: number, inputs?: readonly (PlayerInput | null)[]): GameEvent[];
  /** Runs simulation and visuals together for `seconds`: one tick and one frame per 1/60 s. */
  play(seconds: number, inputs?: readonly (PlayerInput | null)[]): GameEvent[];
  /** Advances only the visuals (effects, camera, animations) by `seconds`, without simulating. */
  settle(seconds: number): void;
  restart(options?: Partial<RoundOptions>): void;
  /** Edits the current state and rebuilds the scene from it: startRound() with a mid-round state. */
  stage(edit: (state: GameState, tools: StageTools) => void): void;
  /** Sets the view insets and outlines them on screen; null removes them. */
  insets(insets: ViewInsets | null): void;
  /**
   * Average milliseconds per frame (tick + render) over `frames` frames. With `sync` every frame
   * ends by reading a pixel back, which waits for the GPU; without it only the CPU side is timed.
   */
  bench(frames?: number, sync?: boolean): number;
  /** Like bench(), but returns the milliseconds of every single frame. */
  samples(frames?: number, sync?: boolean): number[];
  /**
   * Plays `frames` frames of a display running at `fps` with the usual fixed-step
   * loop (ticks at 60 Hz, render(alpha, dt) in between) and returns, for every
   * frame, the tick, the alpha and where the automata and the charges were drawn.
   */
  display(frames: number, fps: number, inputs?: readonly (PlayerInput | null)[]): DisplayFrame[];
  /** GPU resource counters of the renderer (null if it is not the three.js one). */
  stats(): RenderStats | null;
  /** What the stage shows right now (null if it is not the three.js renderer). */
  probe(): StageProbe | null;
  /** Disposes the renderer, creates a new one in the same place and restarts the round. */
  recreate(): void;
}

interface DisplayFrame {
  tick: number;
  alpha: number;
  players: { x: number; z: number; shown: boolean }[];
  charges: { id: number; x: number; z: number }[];
}

declare global {
  interface Window {
    __sandbox?: Sandbox;
  }
}

const query = new URLSearchParams(location.search);
const numberParam = (name: string, fallback: number): number => {
  const value = Number(query.get(name) ?? Number.NaN);
  return Number.isFinite(value) ? value : fallback;
};
const quality = (['low', 'medium', 'high'] as const).find((q) => q === query.get('quality')) ?? 'medium';
const cameraMode: CameraMode = query.get('camera') === 'attract' ? 'attract' : 'game';

/** A plain arena of any size: pillars on every other cell and the four spawns in the corners. */
function generateLayout(cols: number, rows: number): string[] {
  const layout: string[] = [];
  for (let cy = 0; cy < rows; cy++) {
    let row = '';
    for (let cx = 0; cx < cols; cx++) {
      const border = cx === 0 || cy === 0 || cx === cols - 1 || cy === rows - 1;
      const left = cx === 1;
      const right = cx === cols - 2;
      const top = cy === 1;
      const bottom = cy === rows - 2;
      if (border || (cx % 2 === 0 && cy % 2 === 0)) row += '#';
      else if (left && top) row += '1';
      else if (right && bottom) row += '2';
      else if (right && top) row += '3';
      else if (left && bottom) row += '4';
      else row += '.';
    }
    layout.push(row);
  }
  return layout;
}

function resolveArena(options: RoundOptions): ArenaDef {
  let arena = options.adventure !== null ? adventureStage(options.adventure).arena : ARENAS[options.arena]!;
  if (options.size) {
    const { cols, rows } = options.size;
    arena = { ...arena, id: `sandbox-${cols}x${rows}`, cols, rows, layout: generateLayout(cols, rows) };
  }
  return options.theme ? { ...arena, theme: options.theme } : arena;
}

function parseSize(text: string | null): { cols: number; rows: number } | null {
  const match = /^(\d+)x(\d+)$/.exec(text ?? '');
  if (!match) return null;
  return { cols: Math.max(7, Number(match[1])), rows: Math.max(7, Number(match[2])) };
}

function parseInsets(text: string | null): ViewInsets | null {
  if (!text) return null;
  const [top = 0, right = 0, bottom = 0, left = 0] = text.split(',').map(Number);
  return { top, right, bottom, left };
}

// ───────────────────────────── random driver ─────────────────────────────

/** Small deterministic generator for the driver (the sim's own PRNG must not be touched). */
function createRandom(seed: number): () => number {
  let s = (seed ^ 0x5bd1e995) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Threat {
  cell: number;
  timer: number;
  covers: number[];
}

/**
 * For every cell, the ticks left before a flame reaches it: 0 while it burns,
 * Infinity when no charge on the field threatens it. Chain reactions are
 * followed; `extra` adds a charge that is only being considered.
 */
function blastTimes(
  state: GameState,
  extra: { cx: number; cy: number; range: number; pierce: boolean } | null,
): Float32Array {
  const { cols } = state;
  const times = new Float32Array(cols * state.rows).fill(Infinity);
  for (const f of state.flames) times[f.cy * cols + f.cx] = 0;
  const threats: Threat[] = state.bombs.map((b) => ({
    cell: Math.round(b.y) * cols + Math.round(b.x),
    timer: b.timer,
    covers: computeBlast(state, Math.round(b.x), Math.round(b.y), b.range, b.pierce, b.id).cells.map(
      (c) => c.cy * cols + c.cx,
    ),
  }));
  if (extra) {
    threats.push({
      cell: extra.cy * cols + extra.cx,
      timer: SIM.bombFuseTicks,
      covers: computeBlast(state, extra.cx, extra.cy, extra.range, extra.pierce).cells.map((c) => c.cy * cols + c.cx),
    });
  }
  for (let pass = 1; pass < threats.length; pass++) {
    for (const a of threats) {
      for (const b of threats) {
        if (a !== b && a.covers.includes(b.cell)) b.timer = Math.min(b.timer, a.timer + SIM.chainTicks);
      }
    }
  }
  for (const threat of threats) {
    for (const cell of threat.covers) times[cell] = Math.min(times[cell]!, threat.timer);
  }
  return times;
}

/**
 * First step of the shortest walk from a cell to the nearest cell that no charge
 * threatens, crossing only cells the player can leave before they blow up.
 * Null when there is no such walk.
 */
function escapeStep(state: GameState, p: PlayerState, cx: number, cy: number, times: Float32Array): Dir | null {
  const { cols } = state;
  const ticksPerCell = TICK_RATE / playerSpeed(p);
  const first = new Int8Array(cols * state.rows).fill(-1);
  const depth = new Uint8Array(cols * state.rows);
  const queue: number[] = [cy * cols + cx];
  first[cy * cols + cx] = 4;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!;
    const x = i % cols;
    const y = (i - x) / cols;
    for (const d of ALL_DIRS) {
      const nx = x + DIR_DX[d]!;
      const ny = y + DIR_DY[d]!;
      const n = ny * cols + nx;
      if (!canPlayerEnter(state, p, nx, ny) || first[n] !== -1) continue;
      const steps = depth[i]! + 1;
      const step = head === 0 ? d : (first[i] as Dir);
      if (times[n] === Infinity) return step;
      if ((steps + 0.8) * ticksPerCell + 3 >= times[n]!) continue;
      first[n] = step;
      depth[n] = steps;
      queue.push(n);
    }
  }
  return null;
}

interface Walker {
  heading: Dir | null;
  /** Grid index of the cell the player is walking to, -1 when it has none. */
  goal: number;
}

/** Is there a crate or a rival right next to this cell? */
function worthACharge(state: GameState, p: PlayerState, cx: number, cy: number): boolean {
  for (const d of ALL_DIRS) {
    const nx = cx + DIR_DX[d]!;
    const ny = cy + DIR_DY[d]!;
    if (getCell(state, nx, ny) === CELL.Crate) return true;
    for (const other of state.players) {
      if (other.alive && other.index !== p.index && Math.round(other.x) === nx && Math.round(other.y) === ny)
        return true;
    }
  }
  return false;
}

/**
 * A deliberately simple driver: every player wanders from cell to cell, keeps out
 * of blast lines, runs for the nearest safe cell when it stands in one, grabs
 * pickups next to it and now and then lays a charge beside a crate or a rival.
 */
function createDriver(seed: number): (state: GameState) => PlayerInput[] {
  const random = createRandom(seed);
  const walkers: Walker[] = Array.from({ length: 4 }, () => ({ heading: null, goal: -1 }));
  return (state) => {
    const { cols } = state;
    const times = blastTimes(state, null);
    return state.players.map((p): PlayerInput => {
      const walker = walkers[p.index];
      if (!p.alive || !walker) return NO_INPUT;
      const cx = Math.round(p.x);
      const cy = Math.round(p.y);
      if (times[cy * cols + cx] !== Infinity) {
        walker.goal = -1;
        walker.heading = escapeStep(state, p, cx, cy, times);
        return { move: walker.heading, bomb: false };
      }
      // The sim carries a player past a cell centre within one tick, so "arrived" needs a tolerance.
      const reach = (playerSpeed(p) / TICK_RATE) * 0.6 + 0.001;
      if (walker.goal >= 0 && walker.heading !== null) {
        const gx = walker.goal % cols;
        const gy = (walker.goal - gx) / cols;
        const arrived = Math.abs(p.x - gx) < reach && Math.abs(p.y - gy) < reach;
        if (!arrived && times[walker.goal] === Infinity && canPlayerEnter(state, p, gx, gy)) {
          return { move: walker.heading, bomb: false };
        }
      }
      if (p.activeBombs < p.maxBombs && worthACharge(state, p, cx, cy) && random() < 0.4) {
        const flee = escapeStep(state, p, cx, cy, blastTimes(state, { cx, cy, range: p.range, pierce: p.pierce }));
        if (flee !== null) {
          walker.goal = -1;
          walker.heading = flee;
          return { move: flee, bomb: true };
        }
      }
      const open = ALL_DIRS.filter((d) => {
        const nx = cx + DIR_DX[d]!;
        const ny = cy + DIR_DY[d]!;
        return canPlayerEnter(state, p, nx, ny) && times[ny * cols + nx] === Infinity;
      });
      if (open.length === 0) {
        walker.goal = -1;
        walker.heading = null;
        return NO_INPUT;
      }
      const held = walker.heading;
      const prize = open.find((d) => pickupAtCell(state, cx + DIR_DX[d]!, cy + DIR_DY[d]!) !== null);
      const forward = open.filter((d) => held === null || d !== oppositeDir(held));
      const choices = forward.length > 0 ? forward : open;
      const onward = held !== null && open.includes(held) && random() < 0.6;
      const move = prize ?? (onward ? held : choices[Math.floor(random() * choices.length)]!);
      walker.heading = move;
      walker.goal = (cy + DIR_DY[move]!) * cols + cx + DIR_DX[move]!;
      return { move, bomb: false };
    });
  };
}

// ───────────────────────────── page ─────────────────────────────

function showError(message: string): void {
  const box = document.getElementById('error')!;
  box.textContent = message;
  box.style.display = 'grid';
}

function boot(): void {
  const stage = document.getElementById('stage')!;
  const hud = document.getElementById('hud')!;
  const insetBox = document.getElementById('insets')!;

  if (query.get('nowebgl') === '1') {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      if (kind.startsWith('webgl')) return null;
      return Reflect.apply(original, this, [kind, ...rest]) as RenderingContext | null;
    } as typeof original;
  }

  const create = (): GameRenderer => {
    const created = createRenderer(stage, {
      quality: quality as GraphicsQuality,
      screenShake: query.get('shake') !== '0',
    });
    created.setCameraMode(cameraMode);
    return created;
  };
  let renderer: GameRenderer;
  try {
    renderer = create();
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    return;
  }

  const options: RoundOptions = {
    arena: Math.max(0, Math.min(ARENAS.length - 1, Math.floor(numberParam('arena', 0)))),
    adventure: query.has('adventure')
      ? Math.max(0, Math.min(ADVENTURE_STAGES - 1, Math.floor(numberParam('adventure', 0))))
      : null,
    theme: THEME_IDS.find((id) => id === query.get('theme')) ?? null,
    size: parseSize(query.get('size')),
    seed: Math.floor(numberParam('seed', 7)),
    players: Math.max(1, Math.min(4, Math.floor(numberParam('players', 4)))),
    slots: (query.get('slots') ?? '0,1,2,3').split(',').map(Number),
    roundSeconds: Math.max(0, numberParam('round', 120)),
  };

  let state!: GameState;
  let info!: RoundRenderInfo;
  let drive = createDriver(options.seed);
  let paused = query.get('paused') === '1';
  let driver = query.get('driver') !== '0';
  let heldAlpha = 1;
  let overFor = 0;
  let celebrated = false;

  const startRound = (): void => {
    const arena = resolveArena(options);
    const seats = Array.from({ length: options.players }, (_, i) => options.slots[i] ?? i);
    state = createGame({
      arena,
      players: seats.map((slot) => ({ slot })),
      seed: options.seed,
      roundSeconds: options.roundSeconds,
    });
    info = { arena, players: seats.map((slot, i) => ({ slot, label: i === 0 ? 'G1' : `CPU ${i}`, isBot: i > 0 })) };
    drive = createDriver(options.seed);
    overFor = 0;
    celebrated = false;
    renderer.startRound(state, info);
  };

  const tick = (inputs?: readonly (PlayerInput | null)[]): GameEvent[] => {
    const events = stepGame(state, inputs ?? (driver ? drive(state) : []));
    renderer.syncTick(state, events);
    return events;
  };

  const tools = (target: GameState): StageTools => ({
    clear(x0, y0, x1, y1) {
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          const i = cy * target.cols + cx;
          if (target.grid[i] === CELL.Crate) target.grid[i] = CELL.Empty;
          target.loot[i] = null;
        }
      }
      const inside = (cx: number, cy: number): boolean => cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
      target.bombs = target.bombs.filter((b) => !inside(Math.round(b.x), Math.round(b.y)));
      target.flames = target.flames.filter((f) => !inside(f.cx, f.cy));
      target.burning = target.burning.filter((b) => !inside(b.cx, b.cy));
      target.pickups = target.pickups.filter((k) => !inside(k.cx, k.cy));
      target.enemies = target.enemies.filter((e) => !inside(Math.round(e.x), Math.round(e.y)));
      target.acid = target.acid.filter((a) => !inside(a.cx, a.cy));
      target.goo = target.goo.filter((g) => !inside(g.cx, g.cy));
      target.souls = target.souls.filter((g) => !inside(g.cx, g.cy));
      target.spikes = target.spikes.filter((g) => !inside(g.cx, g.cy));
      target.portals = target.portals.filter((g) => !inside(g.cx, g.cy));
      target.ice = target.ice.filter((g) => !inside(g.cx, g.cy));
      target.holes = target.holes.filter((g) => !inside(g.cx, g.cy));
      target.missiles = target.missiles.filter((m) => !inside(Math.round(m.x), Math.round(m.y)));
      target.snowballs = target.snowballs.filter((b) => !inside(Math.round(b.x), Math.round(b.y)));
    },
    cell(cx, cy, value) {
      target.grid[cy * target.cols + cx] = value;
    },
    crate(cx, cy, loot = null) {
      target.grid[cy * target.cols + cx] = CELL.Crate;
      target.loot[cy * target.cols + cx] = loot;
    },
    bomb(owner, cx, cy, extra = {}) {
      const p = target.players[owner]!;
      const bomb: BombState = {
        id: target.nextId++,
        owner,
        x: cx,
        y: cy,
        slideDir: null,
        timer: extra.timer ?? SIM.bombFuseTicks,
        fuseTicks: SIM.bombFuseTicks,
        placedTick: target.tick - (SIM.bombFuseTicks - (extra.timer ?? SIM.bombFuseTicks)),
        range: extra.range ?? p.range,
        pierce: extra.pierce ?? p.pierce,
        passThrough: [],
        mine: false,
        firecracker: false,
      };
      target.bombs.push(bomb);
      p.activeBombs += 1;
      return bomb;
    },
    pickup(kind, cx, cy) {
      target.pickups.push({ id: target.nextId++, kind, cx, cy, spawnTick: target.tick - 120 });
    },
    key(index, cx, cy) {
      Object.assign(target.players[index]!, { alive: false, canRevive: false, deathTick: target.tick });
      target.pickups.push({
        id: target.nextId++,
        kind: 'revive',
        player: index,
        cx,
        cy,
        spawnTick: target.tick - 120,
      });
    },
    player(index, patch) {
      Object.assign(target.players[index]!, patch);
    },
    zombie(cx, cy, patch = {}) {
      return this.slime(cx, cy, { kind: 'zombie', ...patch });
    },
    ghost(cx, cy, patch = {}) {
      return this.slime(cx, cy, { kind: 'ghost', fades: ENEMY.ghost.fades, ...patch });
    },
    soul(cx, cy) {
      target.souls.push({ id: target.nextId++, cx, cy, fades: ENEMY.ghost.fades });
    },
    slime(cx, cy, patch = {}) {
      const enemy: EnemyState = {
        id: target.nextId++,
        kind: 'slime',
        x: cx,
        y: cy,
        dir: 2,
        moving: false,
        chasing: false,
        targetX: cx,
        targetY: cy,
        split: false,
        guardTicks: 0,
        sheltered: false,
        powerTicks: 0,
        aimTicks: 0,
        reloadTicks: 0,
        crates: 0,
        fadeTicks: 0,
        fades: 0,
        mistTicks: 0,
        bat: false,
        bats: 0,
        underTicks: 0,
        moundTicks: 0,
        ...patch,
      };
      target.enemies.push(enemy);
      return enemy;
    },
    acid(cx, cy, timer = ENEMY.acidSpreadTicks) {
      target.acid.push({ cx, cy, timer });
    },
    goo(cx, cy, timer = ENEMY.gooRiseTicks) {
      target.goo.push({ cx, cy, timer });
    },
    mummy(cx, cy, patch = {}) {
      return this.slime(cx, cy, { kind: 'mummy', ...patch });
    },
    spikes(cx, cy) {
      target.spikes.push({ cx, cy });
    },
    alien(cx, cy, patch = {}) {
      return this.slime(cx, cy, { kind: 'alien', ...patch });
    },
    portal(cx, cy) {
      target.portals.push({ cx, cy });
    },
    robot(cx, cy, patch = {}) {
      return this.slime(cx, cy, { kind: 'robot', ...patch });
    },
    missile(x, y, dir) {
      target.missiles.push({ id: target.nextId++, x, y, dir });
    },
    mine(cx, cy, fresh = false) {
      const mine: BombState = {
        id: target.nextId++,
        owner: -1,
        x: cx,
        y: cy,
        slideDir: null,
        timer: SIM.bombFuseTicks,
        fuseTicks: SIM.bombFuseTicks,
        placedTick: fresh ? target.tick : target.tick - 120,
        range: ENEMY.robot.mineRange,
        pierce: false,
        passThrough: [],
        mine: true,
        firecracker: false,
      };
      target.bombs.push(mine);
      return mine;
    },
    pulcinella(cx, cy, patch = {}) {
      return this.slime(cx, cy, { kind: 'pulcinella', crates: ENEMY.pulcinella.crates, ...patch });
    },
    vampire(cx, cy, patch = {}) {
      return this.slime(cx, cy, { kind: 'vampire', bats: ENEMY.vampire.bats, ...patch });
    },
    snowman(cx, cy, patch = {}) {
      return this.slime(cx, cy, { kind: 'snowman', ...patch });
    },
    ice(cx, cy) {
      target.ice.push({ cx, cy });
    },
    mole(cx, cy, patch = {}) {
      return this.slime(cx, cy, { kind: 'mole', ...patch });
    },
    hole(cx, cy, timer = ENEMY.holeTicks) {
      target.holes.push({ cx, cy, timer });
    },
    firecracker(cx, cy, timer = SIM.bombFuseTicks) {
      const firecracker: BombState = {
        id: target.nextId++,
        owner: -1,
        x: cx,
        y: cy,
        slideDir: null,
        timer,
        fuseTicks: SIM.bombFuseTicks,
        placedTick: target.tick - (SIM.bombFuseTicks - timer),
        range: ENEMY.pulcinella.firecrackerRange,
        pierce: false,
        passThrough: [],
        mine: false,
        firecracker: true,
      };
      target.bombs.push(firecracker);
      return firecracker;
    },
    generator(patch) {
      const generator = target.adventure?.generator;
      if (!generator) return;
      Object.assign(generator, patch);
      target.grid[generator.cy * target.cols + generator.cx] = generator.hp > 0 ? CELL.Wall : CELL.Empty;
    },
    trap(index, patch) {
      const trap = target.adventure?.traps[index];
      if (!trap) return;
      Object.assign(trap, patch);
      if (trap.stage !== 'idle' && trap.cells.length === 0) {
        if (LINE_TRAPS.includes(trap.kind)) {
          for (let i = 1; i <= ADVENTURE.lineLength; i++) {
            const cx = trap.cx + DIR_DX[trap.dir]! * i;
            const cy = trap.cy + DIR_DY[trap.dir]! * i;
            const cell = getCell(target, cx, cy);
            if (cell === CELL.Wall || cell === CELL.Crate) break;
            trap.cells.push({ cx, cy });
          }
        } else {
          trap.cells.push({ cx: trap.cx, cy: trap.cy });
        }
      }
      if (trap.stage === 'idle') trap.cells = [];
    },
  });

  let currentInsets: ViewInsets | null = null;
  const showInsets = (insets: ViewInsets | null): void => {
    currentInsets = insets;
    renderer.setViewInsets(insets ?? { top: 0, right: 0, bottom: 0, left: 0 });
    insetBox.replaceChildren();
    if (!insets) return;
    const bar = (style: Partial<CSSStyleDeclaration>): void => {
      const div = document.createElement('div');
      Object.assign(div.style, style);
      insetBox.appendChild(div);
    };
    if (insets.top > 0) bar({ left: '0', right: '0', top: '0', height: `${insets.top}px` });
    if (insets.bottom > 0) bar({ left: '0', right: '0', bottom: '0', height: `${insets.bottom}px` });
    if (insets.left > 0) bar({ left: '0', top: '0', bottom: '0', width: `${insets.left}px` });
    if (insets.right > 0) bar({ right: '0', top: '0', bottom: '0', width: `${insets.right}px` });
  };

  startRound();
  showInsets(parseInsets(query.get('insets')));

  const sandbox: Sandbox = {
    get renderer() {
      return renderer;
    },
    get state() {
      return state;
    },
    get info() {
      return info;
    },
    arenas: ARENAS.map(({ id, theme, cols, rows }) => ({ id, theme, cols, rows })),
    get paused() {
      return paused;
    },
    set paused(value: boolean) {
      paused = value;
    },
    get driver() {
      return driver;
    },
    set driver(value: boolean) {
      driver = value;
    },
    step(n = 1, inputs) {
      const all: GameEvent[] = [];
      for (let i = 0; i < n; i++) all.push(...tick(inputs));
      heldAlpha = 1;
      return all;
    },
    play(seconds, inputs) {
      const all: GameEvent[] = [];
      const frames = Math.round(seconds / DT);
      for (let i = 0; i < frames; i++) {
        all.push(...tick(inputs));
        renderer.render(1, DT);
      }
      heldAlpha = 1;
      return all;
    },
    settle(seconds) {
      const frames = Math.round(seconds / DT);
      for (let i = 0; i < frames; i++) renderer.render(heldAlpha, DT);
    },
    restart(change = {}) {
      Object.assign(options, change);
      startRound();
    },
    stage(edit) {
      edit(state, tools(state));
      renderer.startRound(state, info);
      heldAlpha = 1;
    },
    insets: showInsets,
    bench(frames = 120, sync = true) {
      const gl = renderer.canvas.getContext('webgl2');
      const pixel = new Uint8Array(4);
      const t0 = performance.now();
      for (let i = 0; i < frames; i++) {
        tick();
        renderer.render(1, DT);
        if (sync && gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      }
      return (performance.now() - t0) / frames;
    },
    samples(frames = 120, sync = true) {
      const gl = renderer.canvas.getContext('webgl2');
      const pixel = new Uint8Array(4);
      const out: number[] = [];
      for (let i = 0; i < frames; i++) {
        const t0 = performance.now();
        tick();
        renderer.render(1, DT);
        if (sync && gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        out.push(performance.now() - t0);
      }
      return out;
    },
    display(frames, fps, inputs) {
      const out: DisplayFrame[] = [];
      const dt = 1 / fps;
      let pending = 0;
      for (let i = 0; i < frames; i++) {
        pending += dt;
        while (pending >= DT) {
          tick(inputs);
          pending -= DT;
        }
        const alpha = pending / DT;
        renderer.render(alpha, dt);
        const probe = renderer instanceof StageRenderer ? renderer.probe() : null;
        out.push({
          tick: state.tick,
          alpha,
          players: probe?.players.map(({ x, z, shown }) => ({ x, z, shown })) ?? [],
          charges: probe?.charges.map(({ id, x, z }) => ({ id, x, z })) ?? [],
        });
      }
      heldAlpha = pending / DT;
      return out;
    },
    stats: () => (renderer instanceof StageRenderer ? renderer.stats() : null),
    probe: () => (renderer instanceof StageRenderer ? renderer.probe() : null),
    recreate() {
      renderer.dispose();
      renderer = create();
      showInsets(currentInsets);
      startRound();
    },
  };
  window.__sandbox = sandbox;

  let last = performance.now();
  let pending = 0;
  let shown = 0;
  let frames = 0;
  let fps = 0;
  const frame = (now: number): void => {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (paused) {
      renderer.render(heldAlpha, 0);
    } else {
      pending += dt;
      let steps = 0;
      while (pending >= DT && steps < 5) {
        tick();
        pending -= DT;
        steps += 1;
      }
      if (steps === 5) pending = 0;
      heldAlpha = pending / DT;
      renderer.render(heldAlpha, dt);
      // Unattended demo: celebrate the outcome, then start over with the next seed.
      if (state.phase === 'over') {
        if (!celebrated) {
          celebrated = true;
          if (state.adventure?.outcome === 'cleared') {
            renderer.celebrateTeam(state.players.filter((p) => p.alive).map((p) => p.index));
          } else {
            renderer.celebrate(state.winner);
          }
        }
        overFor += dt;
        if (overFor > 5) {
          options.seed += 1;
          startRound();
        }
      }
    }
    frames += 1;
    if (now - shown > 500) {
      fps = (frames * 1000) / (now - shown);
      shown = now;
      frames = 0;
      if (query.get('hud') === '1') {
        hud.textContent = `${info.arena.name} · ${quality} · tick ${state.tick} · ${fps.toFixed(0)} fps`;
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot();
