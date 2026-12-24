/**
 * Development stand-in for the 3D renderer: a plain top-down 2D view that
 * implements GameRenderer, so the app shell can be built and tested before (and
 * independently of) the real one. Every call is also counted on
 * `window.__renderLog`, for the flow scripts.
 */
import { ADVENTURE, ENEMY, type EnemyKind } from '../../src/config';
import {
  SLOT_LOOKS,
  type CameraMode,
  type GameRenderer,
  type GraphicsQuality,
  type RendererOptions,
  type RoundRenderInfo,
  type ViewInsets,
} from '../../src/contracts';
import {
  DIR_DX,
  DIR_DY,
  CELL,
  type GameEvent,
  type GameState,
  type FloorPickupKind,
  type TrapKind,
} from '../../src/sim/types';

export interface RenderLog {
  created: number;
  disposed: number;
  startRound: number;
  syncTick: number;
  frames: number;
  /** Frames drawn with dt = 0 (the game was paused). */
  frozenFrames: number;
  celebrate: (number | null)[];
  /** The teams that cheered at the end of a cleared map of the adventure. */
  celebrateTeam: number[][];
  quality: GraphicsQuality;
  screenShake: boolean;
  cameraMode: CameraMode;
  insets: ViewInsets;
  arenaId: string | null;
  labels: string[];
}

declare global {
  interface Window {
    __renderLog?: RenderLog;
  }
}

const PICKUP_STYLE: Readonly<Record<FloorPickupKind, { color: string; letter: string }>> = {
  bomb: { color: '#ff5a3c', letter: 'M' },
  range: { color: '#ffb81f', letter: 'G' },
  speed: { color: '#35b8f2', letter: 'V' },
  kick: { color: '#55c768', letter: 'C' },
  pierce: { color: '#b678f0', letter: 'P' },
  shield: { color: '#8fa3c4', letter: 'S' },
  revive: { color: '#fff4dc', letter: 'K' },
};

const TRAP_STYLE: Readonly<Record<TrapKind, string>> = {
  hands: '134, 217, 74',
  chandelier: '224, 176, 84',
  rocket: '255, 60, 206',
  fire: '255, 122, 32',
  sand: '224, 180, 106',
  beam: '95, 227, 240',
  avalanche: '178, 218, 250',
  cart: '232, 150, 60',
  lance: '196, 202, 226',
  laser: '255, 50, 70',
};

/** The colour of every enemy, and of the generator that sends it out. */
const ENEMY_STYLE: Readonly<Record<EnemyKind, string>> = {
  zombie: '#86d94a',
  ghost: '#a3b4ff',
  pulcinella: '#f4efe2',
  slime: '#f25fd0',
  snowman: '#cfeaff',
  mole: '#b9825a',
  mummy: '#e6c98a',
  alien: '#5fe3f0',
  vampire: '#f0415c',
  robot: '#ff9a3c',
};

interface Point {
  x: number;
  y: number;
}

export function createCanvasRenderer(container: HTMLElement, options: RendererOptions = {}): GameRenderer {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  container.append(canvas);
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('2D canvas not available');
  const ctx = context;

  const log: RenderLog = (window.__renderLog ??= {
    created: 0,
    disposed: 0,
    startRound: 0,
    syncTick: 0,
    frames: 0,
    frozenFrames: 0,
    celebrate: [],
    celebrateTeam: [],
    quality: 'high',
    screenShake: true,
    cameraMode: 'game',
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    arenaId: null,
    labels: [],
  });
  log.created += 1;
  log.quality = options.quality ?? 'high';
  log.screenShake = options.screenShake ?? true;

  let state: GameState | null = null;
  let info: RoundRenderInfo | null = null;
  /** The state is mutated in place by the simulation: the positions of the last two ticks are copied here. */
  let previous: Point[] = [];
  let latest: Point[] = [];
  let winner: number | null | undefined;
  let clock = 0;
  let width = 0;
  let height = 0;

  function resize(): void {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    width = container.clientWidth;
    height = container.clientHeight;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  function drawBackground(): void {
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, '#2b1d57');
    gradient.addColorStop(1, '#121433');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  function drawScene(current: GameState, round: RoundRenderInfo, alpha: number): void {
    const { insets } = log;
    const attract = log.cameraMode === 'attract';
    const freeW = width - insets.left - insets.right;
    const freeH = height - insets.top - insets.bottom;
    const fill = attract ? 0.8 : 0.94;
    const cell = Math.max(4, Math.floor(Math.min((freeW * fill) / current.cols, (freeH * fill) / current.rows)));
    const sway = attract ? Math.sin(clock * 0.4) * cell * 0.6 : 0;
    const originX = insets.left + (freeW - cell * current.cols) / 2 + sway;
    const originY = insets.top + (freeH - cell * current.rows) / 2;
    const px = (cx: number): number => originX + cx * cell;
    const py = (cy: number): number => originY + cy * cell;
    const warning = current.collapse.warningRing;

    for (let cy = 0; cy < current.rows; cy++) {
      for (let cx = 0; cx < current.cols; cx++) {
        const value = current.grid[cy * current.cols + cx];
        const x = px(cx);
        const y = py(cy);
        if (value === CELL.Pit) {
          ctx.fillStyle = '#07060f';
          ctx.fillRect(x, y, cell, cell);
          continue;
        }
        ctx.fillStyle = (cx + cy) % 2 === 0 ? '#e7d3a6' : '#dcc693';
        ctx.fillRect(x, y, cell, cell);
        if (value === CELL.Wall) {
          ctx.fillStyle = '#4a3b5e';
          ctx.fillRect(x, y, cell, cell);
          ctx.fillStyle = '#655479';
          ctx.fillRect(x + cell * 0.1, y + cell * 0.1, cell * 0.8, cell * 0.35);
        } else if (value === CELL.Crate) {
          const burning = current.burning.some((crate) => crate.cx === cx && crate.cy === cy);
          ctx.fillStyle = burning ? '#ff8a2a' : '#b9773b';
          ctx.fillRect(x + cell * 0.08, y + cell * 0.08, cell * 0.84, cell * 0.84);
          ctx.strokeStyle = burning ? '#ffe08a' : '#7d4a1d';
          ctx.lineWidth = Math.max(1, cell * 0.07);
          ctx.strokeRect(x + cell * 0.14, y + cell * 0.14, cell * 0.72, cell * 0.72);
        }
        const ring = Math.min(cx - 1, cy - 1, current.cols - 2 - cx, current.rows - 2 - cy);
        if (warning >= 0 && ring === warning && Math.floor(clock * 6) % 2 === 0) {
          ctx.fillStyle = 'rgba(255, 60, 40, 0.45)';
          ctx.fillRect(x, y, cell, cell);
        }
      }
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // The adventure: traps (their cells glow in the warning, fill while they strike) and the generator.
    for (const trap of current.adventure?.traps ?? []) {
      const rgb = TRAP_STYLE[trap.kind];
      const line = trap.kind === 'fire' || trap.kind === 'laser';
      const tx = px(trap.cx) + cell / 2 + (line ? DIR_DX[trap.dir]! * cell * 0.4 : 0);
      const ty = py(trap.cy) + cell / 2 + (line ? DIR_DY[trap.dir]! * cell * 0.4 : 0);
      ctx.fillStyle = `rgb(${rgb})`;
      ctx.beginPath();
      ctx.arc(tx, ty, cell * (line ? 0.14 : 0.2), 0, Math.PI * 2);
      ctx.fill();
      if (trap.stage === 'idle') continue;
      const blink = trap.stage === 'active' || Math.floor(clock * 8) % 2 === 0;
      for (const c of trap.cells) {
        ctx.fillStyle = `rgba(${rgb}, ${trap.stage === 'active' ? 0.7 : blink ? 0.35 : 0.15})`;
        ctx.fillRect(px(c.cx) + cell * 0.06, py(c.cy) + cell * 0.06, cell * 0.88, cell * 0.88);
      }
    }
    const generator = current.adventure?.generator;
    if (generator && generator.hp > 0) {
      const gx = px(generator.cx);
      const gy = py(generator.cy);
      ctx.fillStyle = (generator.cx + generator.cy) % 2 === 0 ? '#e7d3a6' : '#dcc693';
      ctx.fillRect(gx, gy, cell, cell);
      ctx.fillStyle = '#2a1f3d';
      ctx.fillRect(gx + cell * 0.1, gy + cell * 0.1, cell * 0.8, cell * 0.8);
      ctx.fillStyle = ENEMY_STYLE[generator.kind];
      ctx.beginPath();
      ctx.arc(
        gx + cell / 2,
        gy + cell / 2,
        cell * (0.18 + 0.12 * (1 - generator.cooldown / ADVENTURE.spawnTicks)),
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(cell * 0.26)}px sans-serif`;
      ctx.fillText(String(generator.hp), gx + cell / 2, gy + cell * 0.82);
    }

    for (const pickup of current.pickups) {
      const style = PICKUP_STYLE[pickup.kind];
      ctx.fillStyle = style.color;
      ctx.beginPath();
      ctx.arc(px(pickup.cx) + cell / 2, py(pickup.cy) + cell / 2, cell * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2a1f3d';
      ctx.font = `700 ${Math.round(cell * 0.36)}px sans-serif`;
      ctx.fillText(style.letter, px(pickup.cx) + cell / 2, py(pickup.cy) + cell / 2 + 1);
    }

    for (const acid of current.acid) {
      ctx.fillStyle = 'rgba(134, 217, 74, 0.75)';
      ctx.beginPath();
      ctx.arc(px(acid.cx) + cell / 2, py(acid.cy) + cell / 2, cell * 0.44, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const goo of current.goo) {
      ctx.fillStyle = 'rgba(242, 95, 208, 0.6)';
      ctx.beginPath();
      ctx.arc(px(goo.cx) + cell / 2, py(goo.cy) + cell / 2, cell * 0.46, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const hole of current.holes) {
      ctx.fillStyle = '#120c0a';
      ctx.beginPath();
      ctx.arc(px(hole.cx) + cell / 2, py(hole.cy) + cell / 2, cell * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const ice of current.ice) {
      ctx.fillStyle = 'rgba(150, 224, 255, 0.7)';
      ctx.beginPath();
      ctx.arc(px(ice.cx) + cell / 2, py(ice.cy) + cell / 2, cell * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const spikes of current.spikes) {
      ctx.fillStyle = '#9aa0b4';
      const x = px(spikes.cx);
      const y = py(spikes.cy);
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(x + cell * (0.12 + i * 0.27), y + cell * 0.82);
        ctx.lineTo(x + cell * (0.25 + i * 0.27), y + cell * 0.2);
        ctx.lineTo(x + cell * (0.38 + i * 0.27), y + cell * 0.82);
        ctx.fill();
      }
    }

    for (const portal of current.portals) {
      ctx.strokeStyle = '#5fe3f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px(portal.cx) + cell / 2, py(portal.cy) + cell / 2, cell * 0.36, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const enemy of current.enemies) {
      if (enemy.underTicks > 0) {
        // A mole under the ground: nothing, or the mound it is about to come out of.
        if (enemy.moundTicks > 0) {
          ctx.fillStyle = '#7d5238';
          ctx.beginPath();
          ctx.arc(px(enemy.x) + cell / 2, py(enemy.y) + cell / 2, cell * 0.38, 0, Math.PI * 2);
          ctx.fill();
        }
        continue;
      }
      if (enemy.aimTicks > 0 && enemy.kind !== 'mole') {
        // The warning beam, straight ahead.
        ctx.strokeStyle = '#ff4fa3';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px(enemy.x) + cell / 2, py(enemy.y) + cell / 2);
        ctx.lineTo(
          px(enemy.x + [0, 1, 0, -1][enemy.dir]! * 6) + cell / 2,
          py(enemy.y + [-1, 0, 1, 0][enemy.dir]! * 6) + cell / 2,
        );
        ctx.stroke();
      }
      if (enemy.sheltered) {
        // The pyramid.
        ctx.fillStyle = '#e0b46a';
        ctx.beginPath();
        ctx.moveTo(px(enemy.x) + cell / 2, py(enemy.y) + cell * 0.08);
        ctx.lineTo(px(enemy.x) + cell * 0.94, py(enemy.y) + cell * 0.92);
        ctx.lineTo(px(enemy.x) + cell * 0.06, py(enemy.y) + cell * 0.92);
        ctx.fill();
        continue;
      }
      ctx.fillStyle = enemy.chasing ? '#e5484d' : '#2a1f3d';
      ctx.strokeStyle = ENEMY_STYLE[enemy.kind];
      ctx.lineWidth = Math.max(2, cell * 0.09);
      // A vampire turned into mist shows through, its bat is smaller.
      ctx.globalAlpha = enemy.mistTicks > 0 ? 0.4 : 1;
      ctx.beginPath();
      ctx.arc(
        px(enemy.x) + cell / 2,
        py(enemy.y) + cell / 2,
        cell * (enemy.split || enemy.bat ? 0.22 : 0.3),
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (const flame of current.flames) {
      ctx.fillStyle = `rgba(255, ${140 + flame.timer * 3}, 40, ${0.45 + flame.timer / 60})`;
      ctx.fillRect(px(flame.cx) + cell * 0.06, py(flame.cy) + cell * 0.06, cell * 0.88, cell * 0.88);
    }

    for (const bomb of current.bombs) {
      const x = px(bomb.x) + cell / 2;
      const y = py(bomb.y) + cell / 2;
      if (bomb.mine) {
        // A robot's mine: a steel disc in the circle that sets it off.
        ctx.strokeStyle = 'rgba(255, 138, 42, 0.8)';
        ctx.lineWidth = Math.max(1.5, cell * 0.05);
        ctx.beginPath();
        ctx.arc(x, y, cell * ENEMY.robot.mineRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#4b525c';
        ctx.beginPath();
        ctx.arc(x, y, cell * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff3b1f';
        ctx.beginPath();
        ctx.arc(x, y, cell * 0.08, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (bomb.firecracker) {
        // Pulcinella's firecracker: a red paper cylinder with gold bands, its fuse running down.
        ctx.fillStyle = '#d8262c';
        ctx.fillRect(x - cell * 0.2, y - cell * 0.3, cell * 0.4, cell * 0.6);
        ctx.fillStyle = '#f2c14e';
        ctx.fillRect(x - cell * 0.2, y - cell * 0.22, cell * 0.4, cell * 0.07);
        ctx.fillRect(x - cell * 0.2, y + cell * 0.15, cell * 0.4, cell * 0.07);
        ctx.strokeStyle = '#f2c14e';
        ctx.lineWidth = Math.max(1.5, cell * 0.06);
        ctx.beginPath();
        ctx.arc(x, y, cell * 0.42, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * bomb.timer) / bomb.fuseTicks);
        ctx.stroke();
        continue;
      }
      const pulse = 0.3 + 0.05 * Math.sin((bomb.fuseTicks - bomb.timer) * 0.35);
      ctx.fillStyle = '#c92a2a';
      ctx.beginPath();
      ctx.arc(x, y, cell * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = Math.max(1.5, cell * 0.08);
      ctx.beginPath();
      ctx.arc(x, y, cell * 0.4, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * bomb.timer) / bomb.fuseTicks);
      ctx.stroke();
    }

    for (const snowball of current.snowballs) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px(snowball.x) + cell / 2, py(snowball.y) + cell / 2, cell * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const missile of current.missiles) {
      const horizontal = missile.dir === 1 || missile.dir === 3;
      ctx.fillStyle = '#ff9a3c';
      ctx.fillRect(
        px(missile.x) + cell * (horizontal ? 0.25 : 0.42),
        py(missile.y) + cell * (horizontal ? 0.42 : 0.25),
        cell * (horizontal ? 0.5 : 0.16),
        cell * (horizontal ? 0.16 : 0.5),
      );
    }

    current.players.forEach((player, index) => {
      if (!player.alive) return;
      const look = SLOT_LOOKS[player.slot] ?? SLOT_LOOKS[0]!;
      const from = previous[index] ?? player;
      const to = latest[index] ?? player;
      const x = px(from.x + (to.x - from.x) * alpha) + cell / 2;
      const y = py(from.y + (to.y - from.y) * alpha) + cell / 2;
      if (player.shield || player.invulnTicks > 0) {
        ctx.strokeStyle = '#bfe6ff';
        ctx.lineWidth = Math.max(2, cell * 0.08);
        ctx.beginPath();
        ctx.arc(x, y, cell * 0.47, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = look.color;
      // A player turned zombie by acid wears a green rim.
      ctx.strokeStyle = player.zombieTicks > 0 ? '#86d94a' : look.dark;
      ctx.lineWidth = Math.max(2, cell * 0.09);
      ctx.beginPath();
      ctx.arc(x, y, cell * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const label = round.players[index]?.label ?? '?';
      ctx.font = `700 ${Math.round(cell * 0.3)}px sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(winner === index ? `${label} ★` : label, x, y + 1);
      // Frozen: a block of ice over it.
      if (player.frozenTicks > 0) {
        ctx.fillStyle = 'rgba(150, 224, 255, 0.6)';
        ctx.fillRect(x - cell * 0.45, y - cell * 0.45, cell * 0.9, cell * 0.9);
      }
    });
  }

  function drawCaption(): void {
    const text = `renderer 2D di sviluppo · camera ${log.cameraMode} · qualità ${log.quality} · scuotimento ${log.screenShake ? 'sì' : 'no'}`;
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillText(text, 8, height - 6);
  }

  return {
    canvas,
    setQuality(quality: GraphicsQuality): void {
      log.quality = quality;
    },
    setScreenShake(enabled: boolean): void {
      log.screenShake = enabled;
    },
    setViewInsets(insets: ViewInsets): void {
      log.insets = { ...insets };
    },
    setCameraMode(mode: CameraMode): void {
      log.cameraMode = mode;
    },
    startRound(next: GameState, round: RoundRenderInfo): void {
      state = next;
      info = round;
      latest = positions(next);
      previous = latest;
      winner = undefined;
      log.startRound += 1;
      log.arenaId = round.arena.id;
      log.labels = round.players.map((player) => player.label);
    },
    syncTick(next: GameState, _events: readonly GameEvent[]): void {
      previous = latest;
      latest = positions(next);
      state = next;
      log.syncTick += 1;
    },
    render(alpha: number, dt: number): void {
      log.frames += 1;
      if (dt === 0) log.frozenFrames += 1;
      clock += dt;
      drawBackground();
      if (state !== null && info !== null) drawScene(state, info, alpha);
      drawCaption();
    },
    celebrate(who: number | null): void {
      winner = who;
      log.celebrate.push(who);
    },
    celebrateTeam(players: readonly number[]): void {
      winner = null;
      log.celebrateTeam.push([...players]);
    },
    dispose(): void {
      observer.disconnect();
      canvas.remove();
      log.disposed += 1;
    },
  };
}

function positions(state: GameState): Point[] {
  return state.players.map((player) => ({ x: player.x, y: player.y }));
}
