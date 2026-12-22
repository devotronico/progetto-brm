/**
 * The pieces of the board, drawn on a canvas: the game's own models seen from above, from the
 * atlas made by scripts/cutouts.mjs, plus flames and splinters.
 */
import atlasUrl from '../../../../brm-web/src/assets/cutouts/board-atlas.webp';

/** The atlas: cells 128 px wide and 128·sin 60° deep, in frames of 160 × 208, seven per line. */
const TILE = 128;
const FRAME = { width: 160, height: 208, foot: 58, columns: 7 };
/** Depth of a cell for a width of 1: the board is seen from 60° above. */
export const DEPTH = Math.sin(Math.PI / 3);

export const PIECE = { crate: 0, pillar: 1, wall: 2, drum: 3, automaton: 7 } as const;

let atlas: Promise<HTMLImageElement> | null = null;
export function loadPieces(): Promise<HTMLImageElement> {
  atlas ??= new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = atlasUrl;
  });
  return atlas;
}

export interface Look {
  readonly mirrored?: boolean;
  readonly scale?: number;
  readonly turn?: number;
  readonly alpha?: number;
  /** Height over the floor, in cells. */
  readonly lift?: number;
}

/** Draws a piece standing on the point (x, y) of the floor, on a board with cells `tile` wide. */
export function drawPiece(
  c: CanvasRenderingContext2D,
  pieces: HTMLImageElement,
  frame: number,
  x: number,
  y: number,
  tile: number,
  { mirrored = false, scale = 1, turn = 0, alpha = 1, lift = 0 }: Look = {},
): void {
  const s = (tile / TILE) * scale;
  c.save();
  c.globalAlpha *= alpha;
  c.translate(x, y - lift * tile);
  if (turn !== 0) {
    c.translate(0, -tile * 0.4);
    c.rotate(turn);
    c.translate(0, tile * 0.4);
  }
  c.scale(mirrored ? -s : s, s);
  c.drawImage(
    pieces,
    (frame % FRAME.columns) * FRAME.width,
    Math.floor(frame / FRAME.columns) * FRAME.height,
    FRAME.width,
    FRAME.height,
    -FRAME.width / 2,
    FRAME.foot - FRAME.height,
    FRAME.width,
    FRAME.height,
  );
  c.restore();
}

/** The shadow of the midday sun, short and to the right. */
export function drawShadow(c: CanvasRenderingContext2D, x: number, y: number, tile: number, round: boolean): void {
  c.fillStyle = 'rgba(36, 26, 74, 0.2)';
  c.beginPath();
  if (round) c.ellipse(x + tile * 0.1, y + tile * 0.06, tile * 0.38, tile * 0.27, 0, 0, Math.PI * 2);
  else c.roundRect(x - tile * 0.36, y - tile * 0.34, tile * 0.98, tile * 0.78, tile * 0.08);
  c.fill();
}

/** The fire over one cell. `t` 0–1; three flat colours, as big as the moment asks. */
export function drawFlame(c: CanvasRenderingContext2D, x: number, y: number, tile: number, t: number): void {
  const grow = t < 0.16 ? t / 0.16 : 1 - ((t - 0.16) / 0.84) ** 1.7;
  if (grow <= 0) return;
  const rings = [
    ['#ff7a1f', 0.8],
    ['#ffd23f', 0.6],
    ['#fffbe6', 0.36],
  ] as const;
  for (const [color, size] of rings) {
    c.fillStyle = color;
    c.beginPath();
    const r = tile * size * grow;
    // A puff of eight round lobes.
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const mid = a - Math.PI / 8;
      const px = x + Math.cos(a) * r * 0.84;
      const py = y - tile * 0.12 + Math.sin(a) * r * 0.78;
      if (i === 0) c.moveTo(px, py);
      else c.quadraticCurveTo(x + Math.cos(mid) * r * 1.22, y - tile * 0.12 + Math.sin(mid) * r * 1.14, px, py);
    }
    c.fill();
  }
}

interface Splinter {
  x: number;
  y: number;
  vx: number;
  vy: number;
  turn: number;
  spin: number;
  age: number;
  readonly life: number;
  readonly w: number;
  readonly h: number;
  readonly color: string;
}

const WOOD = ['#d9832e', '#a5571a', '#f0a24d', '#7d3f10'];
/** What the crates hold: fireworks. */
const PAPER = ['#f0503c', '#3d8bff', '#ffc531', '#3ecf7a'];

export class Splinters {
  private items: Splinter[] = [];

  get flying(): boolean {
    return this.items.length > 0;
  }

  burst(x: number, y: number, tile: number, count = 9): void {
    for (let i = 0; i < count; i++) {
      const wood = i % 3 !== 0;
      const angle = Math.random() * Math.PI * 2;
      const push = (2 + Math.random() * 5) * tile;
      const colors = wood ? WOOD : PAPER;
      this.items.push({
        x,
        y: y - tile * 0.3,
        vx: Math.cos(angle) * push,
        vy: Math.sin(angle) * push - tile * 4.5,
        turn: angle,
        spin: (Math.random() - 0.5) * 18,
        age: 0,
        life: 0.55 + Math.random() * 0.5,
        w: tile * (wood ? 0.34 : 0.16) * (0.6 + Math.random() * 0.7),
        h: tile * (wood ? 0.12 : 0.16),
        color: colors[Math.floor(Math.random() * colors.length)]!,
      });
    }
  }

  draw(c: CanvasRenderingContext2D, dt: number, tile: number): void {
    this.items = this.items.filter((item) => (item.age += dt) < item.life);
    for (const item of this.items) {
      item.vy += tile * 19 * dt;
      item.x += item.vx * dt;
      item.y += item.vy * dt;
      item.turn += item.spin * dt;
      const left = 1 - item.age / item.life;
      c.save();
      c.translate(item.x, item.y);
      c.rotate(item.turn);
      c.scale(Math.min(1, left * 3), Math.min(1, left * 3));
      c.fillStyle = item.color;
      c.fillRect(-item.w / 2, -item.h / 2, item.w, item.h);
      c.restore();
    }
  }
}
