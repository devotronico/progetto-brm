/**
 * Procedural texture painters (Canvas 2D). Every surface pattern of the game is
 * drawn here at start-up: there are no image assets.
 */
import { PICKUP_KINDS, type FloorPickupKind, type PickupKind } from '../../config';
import { SLOT_LOOKS } from '../../contracts';
import { createPainting, type Painting } from '../core/canvas';
import { Rng, TAU } from '../core/math';

type Ctx = CanvasRenderingContext2D;

/** Soft top-left light and bottom-right shade, to give flat shapes a little volume. */
function bevelShade(ctx: Ctx, x: number, y: number, w: number, h: number, strength: number): void {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, `rgba(255,255,255,${0.22 * strength})`);
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, `rgba(0,0,0,${0.2 * strength})`);
  ctx.fillStyle = g;
  ctx.fill();
}

function speckle(ctx: Ctx, size: number, rng: Rng, count: number, alpha: number, maxRadius: number): void {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = rng.next() < 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.beginPath();
    ctx.arc(rng.next() * size, rng.next() * size, 0.6 + rng.next() * maxRadius, 0, TAU);
    ctx.fill();
  }
}

// ───────────────────────────── floors ─────────────────────────────

/** Piazza: rounded cobbles in staggered rows. */
export function paintCobbles(size: number, stones: readonly string[], grout: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(11);
  ctx.fillStyle = grout;
  ctx.fillRect(0, 0, size, size);
  const rows = 4;
  const cell = size / rows;
  const gap = size * 0.02;
  for (let row = 0; row < rows; row++) {
    const offset = row % 2 === 0 ? 0 : cell / 2;
    for (let k = -1; k <= rows; k++) {
      const x = k * cell + offset + gap;
      const y = row * cell + gap;
      const w = cell - gap * 2;
      ctx.beginPath();
      ctx.roundRect(x, y, w, w, cell * 0.24);
      ctx.fillStyle = rng.pick(stones);
      ctx.fill();
      bevelShade(ctx, x, y, w, w, 1);
    }
  }
  speckle(ctx, size, rng, 140, 0.05, size * 0.008);
  return p;
}

/** Giardino: mown lawn with a few daisies. */
export function paintLawn(size: number, base: string, blades: readonly string[]): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(23);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(0, 0, size / 2, size);
  ctx.lineCap = 'round';
  ctx.lineWidth = size * 0.011;
  for (let i = 0; i < 300; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const len = size * (0.025 + rng.next() * 0.035);
    ctx.strokeStyle = rng.pick(blades);
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.signed() * len * 0.45, y - len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 4; i++) {
    const x = size * (0.14 + rng.next() * 0.72);
    const y = size * (0.14 + rng.next() * 0.72);
    const r = size * 0.02;
    ctx.fillStyle = '#fdfbf2';
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.72, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#ffcf3f';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.62, 0, TAU);
    ctx.fill();
  }
  return p;
}

/** Molo: four boards with grain, seams and nail heads. */
export function paintPlanks(size: number, boards: readonly string[], gapColor: string, nailColor: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(37);
  const count = 4;
  const h = size / count;
  for (let i = 0; i < count; i++) {
    const y = i * h;
    ctx.fillStyle = boards[i % boards.length]!;
    ctx.fillRect(0, y, size, h);
    ctx.strokeStyle = 'rgba(70,40,15,0.16)';
    ctx.lineWidth = size * 0.006;
    for (let k = 0; k < 5; k++) {
      const gy = y + h * (0.16 + 0.68 * rng.next());
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.3, gy + rng.signed() * h * 0.12, size * 0.7, gy + rng.signed() * h * 0.12, size, gy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.fillRect(0, y + size * 0.012, size, size * 0.012);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, y + h - size * 0.03, size, size * 0.018);
    ctx.fillStyle = gapColor;
    ctx.fillRect(0, y + h - size * 0.012, size, size * 0.012);
    ctx.fillRect(0, y, size, size * 0.006);
    const seam = size * (0.25 + 0.5 * rng.next());
    ctx.fillRect(seam, y, size * 0.01, h);
    for (const nx of [size * 0.06, seam - size * 0.045, seam + size * 0.055, size * 0.94]) {
      for (const ny of [y + h * 0.28, y + h * 0.72]) {
        ctx.fillStyle = nailColor;
        ctx.beginPath();
        ctx.arc(nx, ny, size * 0.012, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(nx - size * 0.004, ny - size * 0.004, size * 0.004, 0, TAU);
        ctx.fill();
      }
    }
  }
  return p;
}

/** Tetti: overlapping round-ended roof tiles. Also used, stretched, for the eaves. */
export function paintScales(size: number, tiles: readonly string[], shadow: string, rows = 4): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(41);
  const h = size / rows;
  const w = size / rows;
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, size, size);
  // Lower rows first, so that every row overlaps the one below it.
  for (let row = rows; row >= -1; row--) {
    const offset = (row & 1) === 0 ? 0 : w / 2;
    for (let k = -1; k <= rows; k++) {
      const x = k * w + offset;
      const y = row * h;
      const lip = h * 0.42;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.04, y - h * 0.1);
      ctx.lineTo(x + w * 0.04, y + h - lip + h * 0.36);
      ctx.quadraticCurveTo(x + w * 0.04, y + h + h * 0.36, x + w / 2, y + h + h * 0.36);
      ctx.quadraticCurveTo(x + w * 0.96, y + h + h * 0.36, x + w * 0.96, y + h - lip + h * 0.36);
      ctx.lineTo(x + w * 0.96, y - h * 0.1);
      ctx.closePath();
      ctx.fillStyle = rng.pick(tiles);
      ctx.fill();
      const g = ctx.createLinearGradient(0, y, 0, y + h * 1.36);
      g.addColorStop(0, 'rgba(0,0,0,0.22)');
      g.addColorStop(0.45, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(255,255,255,0.2)');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = shadow;
      ctx.lineWidth = size * 0.012;
      ctx.stroke();
    }
  }
  return p;
}

// ───────────────────────────── walls, crates, stage ─────────────────────────────

/** Running-bond brickwork. */
export function paintBricks(size: number, bricks: readonly string[], mortar: string, rows = 4): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(53);
  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, size, size);
  const h = size / rows;
  const w = size / 2;
  const gap = size * 0.016;
  for (let row = 0; row < rows; row++) {
    const offset = row % 2 === 0 ? 0 : w / 2;
    for (let k = -1; k <= 2; k++) {
      const x = k * w + offset + gap / 2;
      const y = row * h + gap / 2;
      ctx.beginPath();
      ctx.roundRect(x, y, w - gap, h - gap, size * 0.016);
      ctx.fillStyle = rng.pick(bricks);
      ctx.fill();
      bevelShade(ctx, x, y, w - gap, h - gap, 0.7);
    }
  }
  speckle(ctx, size, rng, 120, 0.05, size * 0.007);
  return p;
}

/** Clipped hedge: a dense mass of small leaves. */
export function paintLeaves(size: number, base: string, leaves: readonly string[]): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(67);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const r = size * (0.022 + rng.next() * 0.02);
    const angle = rng.next() * Math.PI;
    ctx.fillStyle = rng.pick(leaves);
    ctx.globalAlpha = 0.85;
    // Leaves near an edge are repeated on the opposite one so the texture tiles seamlessly.
    const wrapX = x < r ? size : x > size - r ? -size : 0;
    const wrapY = y < r ? size : y > size - r ? -size : 0;
    for (let ix = 0; ix < (wrapX === 0 ? 1 : 2); ix++) {
      for (let iy = 0; iy < (wrapY === 0 ? 1 : 2); iy++) {
        ctx.beginPath();
        ctx.ellipse(x + ix * wrapX, y + iy * wrapY, r, r * 0.55, angle, 0, TAU);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  return p;
}

export type CrateEmblem = 'star' | 'none';

/** One side of a wooden crate: vertical boards inside a frame, with a diagonal brace. */
export function paintCrateSide(
  size: number,
  boards: readonly string[],
  frame: string,
  line: string,
  emblem: CrateEmblem,
  emblemColor: string,
): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(71);
  const count = 3;
  const w = size / count;
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = boards[i % boards.length]!;
    ctx.fillRect(i * w, 0, w, size);
    ctx.strokeStyle = 'rgba(60,30,10,0.14)';
    ctx.lineWidth = size * 0.006;
    for (let k = 0; k < 4; k++) {
      const gx = i * w + w * (0.15 + 0.7 * rng.next());
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(gx + rng.signed() * w * 0.1, size * 0.3, gx + rng.signed() * w * 0.1, size * 0.7, gx, size);
      ctx.stroke();
    }
    ctx.fillStyle = line;
    ctx.fillRect(i * w - size * 0.006, 0, size * 0.012, size);
  }
  const f = size * 0.13;
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.strokeStyle = line;
  ctx.lineWidth = f + size * 0.02;
  ctx.beginPath();
  ctx.moveTo(f * 0.6, size - f * 0.6);
  ctx.lineTo(size - f * 0.6, f * 0.6);
  ctx.stroke();
  ctx.strokeStyle = frame;
  ctx.lineWidth = f;
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = frame;
  ctx.fillRect(0, 0, size, f);
  ctx.fillRect(0, size - f, size, f);
  ctx.fillRect(0, 0, f, size);
  ctx.fillRect(size - f, 0, f, size);
  ctx.strokeStyle = line;
  ctx.lineWidth = size * 0.012;
  ctx.strokeRect(f, f, size - 2 * f, size - 2 * f);
  ctx.strokeRect(size * 0.006, size * 0.006, size * 0.988, size * 0.988);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(0, 0, size, size * 0.02);
  for (const [nx, ny] of [
    [f / 2, f / 2],
    [size - f / 2, f / 2],
    [f / 2, size - f / 2],
    [size - f / 2, size - f / 2],
  ] as const) {
    ctx.fillStyle = line;
    ctx.beginPath();
    ctx.arc(nx, ny, size * 0.022, 0, TAU);
    ctx.fill();
  }
  if (emblem === 'star') {
    const cx = size / 2;
    const cy = size / 2;
    const outer = size * 0.2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * TAU;
      const r = i % 2 === 0 ? outer : outer * 0.45;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = line;
    ctx.lineWidth = size * 0.05;
    ctx.stroke();
    ctx.fillStyle = emblemColor;
    ctx.fill();
  }
  return p;
}

/** Large dressed stone slabs with thin joints (stage tops and plinths). */
export function paintSlabs(size: number, slabs: readonly string[], joint: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(83);
  ctx.fillStyle = joint;
  ctx.fillRect(0, 0, size, size);
  const half = size / 2;
  const gap = size * 0.014;
  for (let row = 0; row < 2; row++) {
    const offset = row === 0 ? 0 : half / 2;
    for (let k = -1; k <= 2; k++) {
      const x = k * half + offset + gap / 2;
      const y = row * half + gap / 2;
      ctx.beginPath();
      ctx.roundRect(x, y, half - gap, half - gap, size * 0.02);
      ctx.fillStyle = rng.pick(slabs);
      ctx.fill();
      bevelShade(ctx, x, y, half - gap, half - gap, 0.5);
    }
  }
  speckle(ctx, size, rng, 200, 0.045, size * 0.006);
  return p;
}

/** Long deck boards running along U (pier edges, wooden stage rims). */
export function paintDeck(size: number, boards: readonly string[], gapColor: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(89);
  const count = 4;
  const h = size / count;
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = boards[i % boards.length]!;
    ctx.fillRect(0, i * h, size, h);
    ctx.strokeStyle = 'rgba(50,25,8,0.15)';
    ctx.lineWidth = size * 0.006;
    for (let k = 0; k < 4; k++) {
      const gy = i * h + h * (0.2 + 0.6 * rng.next());
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(size, gy);
      ctx.stroke();
    }
    ctx.fillStyle = gapColor;
    ctx.fillRect(0, i * h, size, size * 0.012);
    ctx.fillRect(size * ((i * 0.37 + 0.2) % 1), i * h, size * 0.01, h);
  }
  return p;
}

/** Wrap of a barrel (U runs around it): upright staves held by three riveted hoops. */
export function paintBarrel(
  size: number,
  staves: readonly string[],
  gapColor: string,
  hoop: string,
  hoopLight: string,
): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(97);
  const count = 8;
  const w = size / count;
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = staves[i % staves.length]!;
    ctx.fillRect(i * w, 0, w, size);
    ctx.strokeStyle = 'rgba(60,30,10,0.16)';
    ctx.lineWidth = size * 0.006;
    for (let k = 0; k < 2; k++) {
      const gx = i * w + w * (0.25 + 0.5 * rng.next());
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx + rng.signed() * w * 0.12, size);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(i * w + size * 0.008, 0, size * 0.012, size);
    ctx.fillStyle = gapColor;
    ctx.fillRect(i * w - size * 0.005, 0, size * 0.01, size);
  }
  for (const v of [0.1, 0.5, 0.9]) {
    const y = size * v;
    const h = size * 0.075;
    ctx.fillStyle = hoop;
    ctx.fillRect(0, y - h / 2, size, h);
    ctx.fillStyle = hoopLight;
    ctx.fillRect(0, y - h / 2, size, h * 0.3);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, y + h / 2, size, size * 0.012);
    for (let i = 0; i < count; i += 2) {
      ctx.fillStyle = hoopLight;
      ctx.beginPath();
      ctx.arc(i * w + w / 2, y + h * 0.1, size * 0.012, 0, TAU);
      ctx.fill();
    }
  }
  return p;
}

/** Sun-baked plaster with soft stains (house walls under the rooftops). */
export function paintPlaster(size: number, base: string, stains: readonly string[]): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(101);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const r = size * (0.08 + rng.next() * 0.16);
    const angle = rng.next() * Math.PI;
    ctx.fillStyle = rng.pick(stains);
    ctx.globalAlpha = 0.28;
    // Every stain is repeated around the tile so that the texture wraps seamlessly.
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, r, r * 0.6, angle, 0, TAU);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  speckle(ctx, size, rng, 160, 0.04, size * 0.006);
  return p;
}

// ───────────────────────────── worlds of the adventure ─────────────────────────────

/** Draws `draw` at (x, y) and again across the edges it overlaps, so that a repeating texture wraps seamlessly. */
function wrapped(size: number, x: number, y: number, reach: number, draw: (x: number, y: number) => void): void {
  for (const ox of [-size, 0, size]) {
    if (x + ox < -reach || x + ox > size + reach) continue;
    for (const oy of [-size, 0, size]) {
      if (y + oy < -reach || y + oy > size + reach) continue;
      draw(x + ox, y + oy);
    }
  }
}

/** A jagged crack from (x, y), a few short segments in roughly one direction. */
function crack(ctx: Ctx, rng: Rng, x: number, y: number, length: number, angle: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  let a = angle;
  let px = x;
  let py = y;
  for (let i = 0; i < 4; i++) {
    a += rng.signed() * 0.7;
    px += Math.cos(a) * length * 0.25;
    py += Math.sin(a) * length * 0.25;
    ctx.lineTo(px, py);
  }
  ctx.stroke();
}

/**
 * Cimitero: old flagstones of uneven shapes (a jittered 3 x 3 grid), cracked,
 * with moss in the joints and grave soil showing between them.
 */
export function paintFlagstones(size: number, stones: readonly string[], soil: string, moss: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(131);
  ctx.fillStyle = soil;
  ctx.fillRect(0, 0, size, size);
  const n = 3;
  const step = size / n;
  // Shared corners: the outer ones stay on the edges so that the stones fill the tile.
  const corner: [number, number][][] = [];
  for (let j = 0; j <= n; j++) {
    const row: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const inner = (k: number): number => (k > 0 && k < n ? rng.signed() * step * 0.22 : 0);
      row.push([i * step + inner(i), j * step + inner(j)]);
    }
    corner.push(row);
  }
  const gap = size * 0.022;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const quad = [corner[j]![i]!, corner[j]![i + 1]!, corner[j + 1]![i + 1]!, corner[j + 1]![i]!];
      const cx = quad.reduce((s, c) => s + c[0], 0) / 4;
      const cy = quad.reduce((s, c) => s + c[1], 0) / 4;
      ctx.beginPath();
      quad.forEach(([x, y], k) => {
        // Pull every corner a little towards the centre: that is the joint.
        const dx = cx - x;
        const dy = cy - y;
        const d = Math.hypot(dx, dy) || 1;
        const px = x + (dx / d) * gap;
        const py = y + (dy / d) * gap;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = rng.pick(stones);
      ctx.fill();
      bevelShade(ctx, cx - step / 2, cy - step / 2, step, step, 0.8);
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(10,10,20,0.45)';
      ctx.lineWidth = size * 0.007;
      if (rng.next() < 0.6) crack(ctx, rng, cx + rng.signed() * step * 0.2, cy, step * 0.9, rng.next() * TAU);
      // Moss creeping in from the joints.
      ctx.fillStyle = moss;
      for (let k = 0; k < 7; k++) {
        const [x, y] = quad[Math.floor(rng.next() * 4)]!;
        ctx.globalAlpha = 0.35 + rng.next() * 0.3;
        ctx.beginPath();
        ctx.arc(
          x + rng.signed() * step * 0.25,
          y + rng.signed() * step * 0.25,
          size * (0.012 + rng.next() * 0.02),
          0,
          TAU,
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  }
  speckle(ctx, size, rng, 220, 0.05, size * 0.006);
  return p;
}

/**
 * Villa: one slab of polished marble, veined and framed by a thin inlay of
 * brass with a small diamond in every corner. The checker of the ballroom comes
 * from the two tints of the floor.
 */
export function paintMarble(size: number, base: string, veins: readonly string[], inlay: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(271);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  // Soft clouds in the stone.
  for (let i = 0; i < 16; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const r = size * (0.1 + rng.next() * 0.2);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, i % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(40,16,60,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Veins: long wandering lines, thin and thinner.
  ctx.lineJoin = 'round';
  for (let i = 0; i < 9; i++) {
    let x = rng.next() * size;
    let y = -size * 0.05;
    let a = Math.PI / 2 + rng.signed() * 0.7;
    ctx.strokeStyle = rng.pick(veins);
    ctx.globalAlpha = 0.35 + rng.next() * 0.35;
    ctx.lineWidth = size * (0.003 + rng.next() * 0.007);
    ctx.beginPath();
    ctx.moveTo(x, y);
    while (y < size * 1.05 && x > -size * 0.1 && x < size * 1.1) {
      a += rng.signed() * 0.45;
      a = Math.min(Math.PI * 0.9, Math.max(Math.PI * 0.1, a));
      x += Math.cos(a) * size * 0.07;
      y += Math.sin(a) * size * 0.07;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const m = size * 0.075;
  ctx.strokeStyle = inlay;
  ctx.lineWidth = size * 0.012;
  ctx.strokeRect(m, m, size - m * 2, size - m * 2);
  ctx.fillStyle = inlay;
  for (const [x, y] of [
    [m, m],
    [size - m, m],
    [m, size - m],
    [size - m, size - m],
  ] as const) {
    const r = size * 0.032;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fill();
  }
  // The shine of the wax, from the top left.
  const shine = ctx.createLinearGradient(0, 0, size, size);
  shine.addColorStop(0, 'rgba(255,255,255,0.16)');
  shine.addColorStop(0.45, 'rgba(255,255,255,0)');
  shine.addColorStop(1, 'rgba(20,6,40,0.16)');
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, size, size);
  return p;
}

/**
 * Villa: a side of a room wall: damask paper with its bouquets above, a gold
 * dado rail, panels of dark wood below (the top of the painting is the top of the wall).
 */
export function paintWainscot(size: number, paper: string, damask: string, wood: string, rail: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(277);
  const dado = size * 0.52;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, size, dado);
  // The damask: bouquets in staggered rows, each a tall drop of petals with two curls.
  ctx.fillStyle = damask;
  ctx.strokeStyle = damask;
  ctx.lineWidth = size * 0.012;
  const step = size / 4;
  for (let row = 0; row < 2; row++) {
    for (let k = -1; k <= 4; k++) {
      const x = k * step + (row % 2 ? step : step / 2);
      const y = dado * (0.28 + row * 0.5);
      const h = dado * 0.2;
      ctx.beginPath();
      ctx.moveTo(x, y - h);
      ctx.bezierCurveTo(x + step * 0.26, y - h * 0.2, x + step * 0.16, y + h * 0.6, x, y + h);
      ctx.bezierCurveTo(x - step * 0.16, y + h * 0.6, x - step * 0.26, y - h * 0.2, x, y - h);
      ctx.fill();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(x + side * step * 0.26, y + h * 0.45, step * 0.1, 0, TAU * 0.7);
        ctx.stroke();
      }
    }
  }
  // Damp stains running down the paper.
  for (let i = 0; i < 4; i++) {
    const x = rng.next() * size;
    const w = size * (0.04 + rng.next() * 0.06);
    const g = ctx.createLinearGradient(0, 0, 0, dado);
    g.addColorStop(0, 'rgba(12,6,20,0.4)');
    g.addColorStop(1, 'rgba(12,6,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, dado * (0.5 + rng.next() * 0.5));
  }
  ctx.fillStyle = wood;
  ctx.fillRect(0, dado, size, size - dado);
  ctx.strokeStyle = 'rgba(0,0,0,0.14)';
  ctx.lineWidth = size * 0.005;
  for (let i = 0; i < 22; i++) {
    const x = rng.next() * size;
    ctx.beginPath();
    ctx.moveTo(x, dado);
    ctx.bezierCurveTo(x + 4, dado + size * 0.15, x - 4, dado + size * 0.3, x + 2, size);
    ctx.stroke();
  }
  // Two raised panels.
  for (const px of [0.07, 0.55]) {
    const x = size * px;
    const y = dado + size * 0.1;
    const w = size * 0.38;
    const h = size - y - size * 0.07;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = size * 0.02;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,220,190,0.28)';
    ctx.lineWidth = size * 0.008;
    ctx.strokeRect(x + size * 0.012, y + size * 0.012, w - size * 0.024, h - size * 0.024);
  }
  ctx.fillStyle = rail;
  ctx.fillRect(0, dado - size * 0.02, size, size * 0.045);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(0, dado - size * 0.02, size, size * 0.012);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, dado + size * 0.025, size, size * 0.012);
  return p;
}

/** Villa: a side of a steamer trunk: worn leather, wooden slats, brass corners, a strap with its lock. */
export function paintTrunkSide(size: number, leather: string, slat: string, brass: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(281);
  ctx.fillStyle = leather;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    ctx.strokeStyle = rng.next() < 0.5 ? 'rgba(255,220,180,0.08)' : 'rgba(30,8,0,0.1)';
    ctx.lineWidth = size * (0.004 + rng.next() * 0.008);
    const x = rng.next() * size;
    const y = rng.next() * size;
    const a = rng.next() * TAU;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * size * 0.12, y + Math.sin(a) * size * 0.12);
    ctx.stroke();
  }
  for (const y of [0.2, 0.68]) {
    const h = size * 0.12;
    ctx.fillStyle = slat;
    ctx.fillRect(0, size * y, size, h);
    ctx.fillStyle = 'rgba(255,240,210,0.35)';
    ctx.fillRect(0, size * y, size, h * 0.18);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, size * y + h, size, h * 0.2);
    ctx.fillStyle = brass;
    for (let k = 0; k < 6; k++) {
      ctx.beginPath();
      ctx.arc(size * (0.08 + k * 0.168), size * y + h / 2, size * 0.016, 0, TAU);
      ctx.fill();
    }
  }
  // The strap down the middle, with its lock.
  ctx.fillStyle = 'rgba(24,10,16,0.75)';
  ctx.fillRect(size * 0.44, 0, size * 0.12, size);
  ctx.fillStyle = brass;
  ctx.beginPath();
  ctx.roundRect(size * 0.4, size * 0.38, size * 0.2, size * 0.2, size * 0.03);
  ctx.fill();
  ctx.fillStyle = '#2a1608';
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.455, size * 0.025, 0, TAU);
  ctx.fill();
  ctx.fillRect(size * 0.488, size * 0.46, size * 0.024, size * 0.07);
  // Brass corners.
  const c = size * 0.2;
  for (const [x, y, sx, sy] of [
    [0, 0, 1, 1],
    [size, 0, -1, 1],
    [0, size, 1, -1],
    [size, size, -1, -1],
  ] as const) {
    ctx.fillStyle = brass;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + sx * c, y);
    ctx.quadraticCurveTo(x + sx * c * 0.55, y + sy * c * 0.55, x, y + sy * c);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(60,30,0,0.7)';
    ctx.beginPath();
    ctx.arc(x + sx * c * 0.32, y + sy * c * 0.32, size * 0.016, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(20,8,4,0.55)';
  ctx.lineWidth = size * 0.025;
  ctx.strokeRect(0, 0, size, size);
  return p;
}

/**
 * Castello: one flagstone of the ward, worn and cracked, carved with a gothic
 * rose: a ring, four lobes and a cross of leaves, touched with old red paint.
 */
export function paintGothicTile(size: number, stone: string, groove: string, light: string, paint: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(617);
  const c = size / 2;
  ctx.fillStyle = groove;
  ctx.fillRect(0, 0, size, size);
  const gap = size * 0.018;
  ctx.fillStyle = stone;
  ctx.beginPath();
  ctx.roundRect(gap, gap, size - gap * 2, size - gap * 2, size * 0.035);
  ctx.fill();
  // The stone is uneven: soft stains, darker towards the rim.
  for (let i = 0; i < 18; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const r = size * (0.08 + rng.next() * 0.16);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, i % 2 ? 'rgba(255,255,255,0.09)' : 'rgba(30,14,44,0.13)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // The four lobes, filled with what is left of the paint.
  const lobes = (grow: number): void => {
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      ctx.moveTo(c + Math.cos(a) * size * 0.13 + size * (0.105 + grow), c + Math.sin(a) * size * 0.13);
      ctx.arc(c + Math.cos(a) * size * 0.13, c + Math.sin(a) * size * 0.13, size * (0.105 + grow), 0, TAU);
    }
  };
  ctx.globalAlpha = 0.34;
  ctx.fillStyle = paint;
  lobes(0);
  ctx.fill();
  ctx.globalAlpha = 1;
  /** A carved line: dark in the groove, a thin light on its lower edge. */
  const carve = (path: () => void, width: number): void => {
    ctx.save();
    ctx.translate(size * 0.005, size * 0.006);
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = light;
    ctx.lineWidth = width;
    path();
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = groove;
    ctx.lineWidth = width;
    path();
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  const ring = (r: number) => (): void => {
    ctx.beginPath();
    ctx.arc(c, c, r, 0, TAU);
  };
  carve(ring(size * 0.33), size * 0.017);
  carve(() => lobes(0), size * 0.013);
  carve(ring(size * 0.05), size * 0.013);
  // Four pointed leaves that reach the corners.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const at = (r: number, side: number): [number, number] => [
      c + Math.cos(a) * r - Math.sin(a) * side,
      c + Math.sin(a) * r + Math.cos(a) * side,
    ];
    carve(() => {
      ctx.beginPath();
      ctx.moveTo(...at(size * 0.35, 0));
      ctx.quadraticCurveTo(...at(size * 0.45, size * 0.06), ...at(size * 0.55, 0));
      ctx.quadraticCurveTo(...at(size * 0.45, -size * 0.06), ...at(size * 0.35, 0));
    }, size * 0.012);
  }
  ctx.strokeStyle = 'rgba(20,10,30,0.4)';
  ctx.lineWidth = size * 0.007;
  for (let i = 0; i < 3; i++) crack(ctx, rng, rng.next() * size, rng.next() * size, size * 0.2, rng.next() * TAU);
  ctx.beginPath();
  ctx.roundRect(gap, gap, size - gap * 2, size - gap * 2, size * 0.035);
  bevelShade(ctx, gap, gap, size - gap * 2, size - gap * 2, 0.8);
  speckle(ctx, size, rng, 170, 0.05, size * 0.006);
  return p;
}

/**
 * Dressed stone blocks of uneven lengths in running courses, with chipped
 * corners and, optionally, moss or sand gathered along the bottom of each block.
 */
export function paintAshlar(
  size: number,
  blocks: readonly string[],
  mortar: string,
  rows: number,
  seed: number,
  dirt: string | null,
): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(seed);
  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, size, size);
  const h = size / rows;
  const gap = size * 0.018;
  for (let row = 0; row < rows; row++) {
    // Joints at random places, but the row starts and ends on the same joint so that it wraps.
    const joints = [0];
    let x = size * (0.3 + rng.next() * 0.25);
    while (x < size - size * 0.22) {
      joints.push(x);
      x += size * (0.3 + rng.next() * 0.3);
    }
    joints.push(size);
    const shift = rng.next() * size;
    for (let k = 0; k < joints.length - 1; k++) {
      const w = joints[k + 1]! - joints[k]!;
      const color = rng.pick(blocks);
      for (const wrap of [-size, 0]) {
        const bx = ((joints[k]! + shift) % size) + wrap + gap / 2;
        const by = row * h + gap / 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, w - gap, h - gap, size * 0.02);
        ctx.fillStyle = color;
        ctx.fill();
        bevelShade(ctx, bx, by, w - gap, h - gap, 0.9);
        if (dirt) {
          const g = ctx.createLinearGradient(0, by + (h - gap) * 0.55, 0, by + h - gap);
          g.addColorStop(0, 'rgba(0,0,0,0)');
          g.addColorStop(1, dirt);
          ctx.fillStyle = g;
          ctx.fill();
        }
      }
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = size * 0.006;
  for (let i = 0; i < 5; i++) crack(ctx, rng, rng.next() * size, rng.next() * size, size * 0.18, rng.next() * TAU);
  speckle(ctx, size, rng, 200, 0.06, size * 0.007);
  return p;
}

/**
 * Fiaba: large rounded pastel paving stones set in bright moss, with a few
 * tiny white flowers and golden sparkles.
 */
export function paintPavers(size: number, stones: readonly string[], moss: string, flowers: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(149);
  ctx.fillStyle = moss;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 0; i < 90; i++) {
    ctx.beginPath();
    ctx.arc(rng.next() * size, rng.next() * size, size * 0.008, 0, TAU);
    ctx.fill();
  }
  const pavers: readonly [number, number, number, number][] = [
    [0.04, 0.05, 0.5, 0.42],
    [0.58, 0.04, 0.38, 0.5],
    [0.05, 0.52, 0.42, 0.43],
    [0.52, 0.6, 0.44, 0.36],
  ];
  for (const [x, y, w, h] of pavers) {
    const px = x * size + rng.signed() * size * 0.01;
    const py = y * size + rng.signed() * size * 0.01;
    ctx.beginPath();
    ctx.roundRect(px, py, w * size, h * size, size * 0.09);
    ctx.fillStyle = rng.pick(stones);
    ctx.fill();
    bevelShade(ctx, px, py, w * size, h * size, 1.1);
  }
  for (let i = 0; i < 6; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const r = size * 0.012;
    ctx.fillStyle = flowers;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.6, 0, TAU);
    ctx.fill();
  }
  // Little four-pointed sparkles.
  ctx.fillStyle = 'rgba(255,246,200,0.85)';
  for (let i = 0; i < 5; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const r = size * (0.018 + rng.next() * 0.012);
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.fill();
  }
  return p;
}

/**
 * Montagna: slabs of blue-grey mountain stone, uneven, with trodden snow packed in
 * the joints and drifted over the corners, and a few scratches of the ice.
 */
export function paintSnowyStones(size: number, stones: readonly string[], snow: string, shade: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(709);
  ctx.fillStyle = snow;
  ctx.fillRect(0, 0, size, size);
  const slabs: readonly [number, number, number, number][] = [
    [0.03, 0.03, 0.55, 0.4],
    [0.63, 0.03, 0.34, 0.52],
    [0.03, 0.48, 0.36, 0.49],
    [0.44, 0.6, 0.53, 0.37],
    [0.435, 0.475, 0.155, 0.085],
  ];
  for (const [x, y, w, h] of slabs) {
    const px = x * size;
    const py = y * size;
    const pw = w * size;
    const ph = h * size;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, size * 0.045);
    ctx.fillStyle = rng.pick(stones);
    ctx.fill();
    bevelShade(ctx, px, py, pw, ph, 0.9);
    ctx.clip();
    // Veins of the stone, then the snow blown over its edges.
    ctx.strokeStyle = 'rgba(30, 42, 66, 0.28)';
    ctx.lineWidth = size * 0.007;
    crack(ctx, rng, px + pw * rng.next(), py + ph * 0.2, Math.max(pw, ph) * 0.9, 0.8 + rng.signed() * 0.7);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    crack(ctx, rng, px + pw * 0.2, py + ph * rng.next(), pw, rng.signed() * 0.5);
    for (let i = 0; i < 7; i++) {
      const edge = Math.floor(rng.next() * 4);
      const t = rng.next();
      const ex = edge === 0 ? px : edge === 1 ? px + pw : px + pw * t;
      const ey = edge === 2 ? py : edge === 3 ? py + ph : py + ph * t;
      const r = size * (0.018 + rng.next() * 0.034);
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.ellipse(ex + size * 0.004, ey + size * 0.006, r * 1.35, r, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = snow;
      ctx.beginPath();
      ctx.ellipse(ex, ey, r * 1.3, r * 0.92, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  speckle(ctx, size, rng, 170, 0.06, size * 0.006);
  return p;
}

/** Montagna: the wall of a log cabin, round trunks one over the other with snow caught between them (tiles both ways). */
export function paintLogs(size: number, logs: readonly string[], gap: string, snow: string, rows = 4): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(733);
  ctx.fillStyle = gap;
  ctx.fillRect(0, 0, size, size);
  const h = size / rows;
  for (let row = 0; row < rows; row++) {
    const y = row * h;
    const inset = h * 0.07;
    ctx.fillStyle = logs[row % logs.length]!;
    ctx.fillRect(0, y + inset, size, h - inset * 2);
    // Round: lit along the top, dark along the bottom.
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(255, 236, 200, 0.32)');
    g.addColorStop(0.45, 'rgba(255, 236, 200, 0)');
    g.addColorStop(1, 'rgba(20, 8, 4, 0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y + inset, size, h - inset * 2);
    ctx.lineWidth = size * 0.006;
    for (let i = 0; i < 4; i++) {
      const gy = y + h * (0.25 + 0.55 * rng.next());
      ctx.strokeStyle = 'rgba(40, 18, 8, 0.35)';
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.33, gy + rng.signed() * h * 0.1, size * 0.66, gy + rng.signed() * h * 0.1, size, gy);
      ctx.stroke();
    }
    const kx = size * (0.15 + 0.7 * rng.next());
    ctx.fillStyle = 'rgba(40, 18, 8, 0.5)';
    ctx.beginPath();
    ctx.ellipse(kx, y + h * 0.52, h * 0.13, h * 0.09, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = snow;
    for (let i = 0; i < 4; i++) {
      const sx = size * rng.next();
      const sw = size * (0.05 + 0.09 * rng.next());
      wrapped(size, sx, y + inset, sw, (wx, wy) => {
        ctx.beginPath();
        ctx.ellipse(wx, wy, sw, h * 0.07, 0, 0, TAU);
        ctx.fill();
      });
    }
  }
  speckle(ctx, size, rng, 90, 0.05, size * 0.005);
  return p;
}

/** A side of a treasure chest: boards held by two metal bands with studs. */
export function paintChestSide(size: number, boards: readonly string[], band: string, stud: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(151);
  const count = 4;
  const h = size / count;
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = boards[i % boards.length]!;
    ctx.fillRect(0, i * h, size, h);
    ctx.strokeStyle = 'rgba(60,25,8,0.18)';
    ctx.lineWidth = size * 0.006;
    for (let k = 0; k < 3; k++) {
      const gy = i * h + h * (0.2 + 0.6 * rng.next());
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.3, gy + rng.signed() * h * 0.1, size * 0.7, gy + rng.signed() * h * 0.1, size, gy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40,15,5,0.55)';
    ctx.fillRect(0, i * h, size, size * 0.012);
  }
  for (const bx of [0.16, 0.84]) {
    const w = size * 0.13;
    const x = size * bx - w / 2;
    ctx.fillStyle = band;
    ctx.fillRect(x, 0, w, size);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(x, 0, w * 0.25, size);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x + w * 0.85, 0, w * 0.15, size);
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = stud;
      ctx.beginPath();
      ctx.arc(size * bx, size * (0.12 + k * 0.25), size * 0.022, 0, TAU);
      ctx.fill();
    }
  }
  ctx.strokeStyle = band;
  ctx.lineWidth = size * 0.05;
  ctx.strokeRect(size * 0.025, size * 0.025, size * 0.95, size * 0.95);
  return p;
}

/** The hieroglyphs carved on the slabs of the desert: simple shapes in a 100 x 100 box. */
const GLYPHS: readonly ((ctx: Ctx) => void)[] = [
  // eye
  (ctx) => {
    ctx.beginPath();
    ctx.moveTo(10, 50);
    ctx.quadraticCurveTo(50, 15, 90, 50);
    ctx.quadraticCurveTo(50, 80, 10, 50);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(50, 48, 12, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(40, 70);
    ctx.quadraticCurveTo(35, 90, 20, 88);
    ctx.stroke();
  },
  // ankh
  (ctx) => {
    ctx.beginPath();
    ctx.ellipse(50, 28, 14, 18, 0, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(50, 46);
    ctx.lineTo(50, 92);
    ctx.moveTo(24, 54);
    ctx.lineTo(76, 54);
    ctx.stroke();
  },
  // bird
  (ctx) => {
    ctx.beginPath();
    ctx.ellipse(48, 55, 24, 14, -0.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(70, 36, 9, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(78, 36);
    ctx.lineTo(90, 40);
    ctx.moveTo(40, 68);
    ctx.lineTo(36, 90);
    ctx.moveTo(52, 68);
    ctx.lineTo(54, 90);
    ctx.moveTo(26, 58);
    ctx.lineTo(10, 70);
    ctx.stroke();
  },
  // water
  (ctx) => {
    for (const y of [32, 50, 68]) {
      ctx.beginPath();
      ctx.moveTo(10, y);
      for (let x = 10; x <= 90; x += 10) ctx.lineTo(x, y + (x % 20 === 0 ? -8 : 8));
      ctx.stroke();
    }
  },
  // sun
  (ctx) => {
    ctx.beginPath();
    ctx.arc(50, 50, 22, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(50, 50, 7, 0, TAU);
    ctx.fill();
  },
  // reed
  (ctx) => {
    ctx.beginPath();
    ctx.moveTo(50, 92);
    ctx.lineTo(50, 30);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(50, 22, 10, 16, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(50, 60);
    ctx.lineTo(70, 46);
    ctx.stroke();
  },
];

/** Deserto: one big sandstone slab with a carved border and a few hieroglyphs. */
export function paintGlyphSlab(size: number, stones: readonly string[], joint: string, carve: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(163);
  ctx.fillStyle = joint;
  ctx.fillRect(0, 0, size, size);
  const gap = size * 0.02;
  ctx.beginPath();
  ctx.roundRect(gap, gap, size - gap * 2, size - gap * 2, size * 0.03);
  ctx.fillStyle = stones[0]!;
  ctx.fill();
  // Sun-bleached patches.
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = rng.pick(stones);
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(rng.next() * size, rng.next() * size, size * 0.2, size * 0.12, rng.next() * Math.PI, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  bevelShade(ctx, gap, gap, size - gap * 2, size - gap * 2, 0.6);
  ctx.strokeStyle = carve;
  ctx.lineWidth = size * 0.012;
  ctx.strokeRect(size * 0.11, size * 0.11, size * 0.78, size * 0.78);
  // Two glyphs, carved: a dark stroke with a light edge below it.
  const picks = [rng.next(), rng.next()].map((v) => Math.floor(v * GLYPHS.length));
  const spots: readonly [number, number][] = [
    [0.18, 0.2],
    [0.52, 0.5],
  ];
  spots.forEach(([gx, gy], k) => {
    for (const [dy, style] of [
      [0.006, 'rgba(255,240,210,0.45)'],
      [0, carve],
    ] as const) {
      ctx.save();
      ctx.translate(size * gx, size * (gy + dy));
      ctx.scale(size * 0.0032, size * 0.0032);
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = style;
      ctx.fillStyle = style;
      GLYPHS[picks[k]!]!(ctx);
      ctx.restore();
    }
  });
  speckle(ctx, size, rng, 260, 0.05, size * 0.005);
  return p;
}

/** Deserto: wind ripples in the sand of the walkway (repeats seamlessly). */
export function paintSandRipples(size: number, base: string, dark: string, light: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(167);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  const waves = 6;
  ctx.lineWidth = size * 0.014;
  for (let i = 0; i < waves; i++) {
    for (const [offset, color] of [
      [0, dark],
      [size * 0.018, light],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      for (let x = 0; x <= size; x += size / 32) {
        const y = ((i + 0.5) / waves) * size + offset + Math.sin((x / size) * TAU * 2 + i) * size * 0.03;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 260; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    ctx.fillStyle = rng.next() < 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(90,40,10,0.08)';
    wrapped(size, x, y, 3, (wx, wy) => ctx.fillRect(wx, wy, 2, 2));
  }
  return p;
}

/** Wrap of a clay jar (U runs around it): terracotta with painted bands, zigzags and lotus petals. */
export function paintJarWrap(size: number, clay: string, paint: string, accent: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(173);
  ctx.fillStyle = clay;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = rng.next() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(80,20,0,0.08)';
    ctx.beginPath();
    ctx.ellipse(rng.next() * size, rng.next() * size, size * 0.08, size * 0.03, 0, 0, TAU);
    ctx.fill();
  }
  const band = (y: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(0, size * y, size, size * h);
  };
  band(0.2, 0.035, paint);
  band(0.27, 0.02, accent);
  band(0.62, 0.02, accent);
  band(0.67, 0.035, paint);
  // A zigzag between the bands.
  ctx.strokeStyle = paint;
  ctx.lineWidth = size * 0.02;
  ctx.beginPath();
  const teeth = 12;
  for (let i = 0; i <= teeth; i++) {
    const x = (i / teeth) * size;
    const y = size * (i % 2 === 0 ? 0.36 : 0.44);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // Lotus petals below.
  const petals = 8;
  for (let i = 0; i < petals; i++) {
    const x = ((i + 0.5) / petals) * size;
    ctx.fillStyle = i % 2 === 0 ? accent : paint;
    ctx.beginPath();
    ctx.moveTo(x - size * 0.035, size * 0.6);
    ctx.quadraticCurveTo(x, size * 0.47, x + size * 0.035, size * 0.6);
    ctx.closePath();
    ctx.fill();
  }
  return p;
}

/** Astronave: riveted deck plates with tread lines and a glowing strip (repeats seamlessly). */
export function paintDeckPlate(size: number, base: string, seam: string, rivet: string, strip: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(181);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  // Brushed metal.
  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = rng.next() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(0, rng.next() * size, size, size * 0.004);
  }
  // Diamond tread on the two big plates.
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  for (let y = size * 0.08; y < size; y += size / 10) {
    for (let x = size * 0.08; x < size; x += size / 10) {
      const odd = Math.round(y / (size / 10)) % 2 === 1;
      ctx.save();
      ctx.translate(x + (odd ? size / 20 : 0), y);
      ctx.rotate(odd ? 0.8 : -0.8);
      ctx.fillRect(-size * 0.022, -size * 0.006, size * 0.044, size * 0.012);
      ctx.restore();
    }
  }
  ctx.fillStyle = seam;
  ctx.fillRect(0, 0, size, size * 0.016);
  ctx.fillRect(0, 0, size * 0.016, size);
  ctx.fillRect(size * 0.5 - size * 0.008, 0, size * 0.016, size);
  // The glowing strip runs across, between two dark rails.
  ctx.fillStyle = seam;
  ctx.fillRect(0, size * 0.44, size, size * 0.12);
  ctx.fillStyle = strip;
  ctx.fillRect(0, size * 0.475, size, size * 0.05);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(0, size * 0.49, size, size * 0.012);
  for (const x of [0.06, 0.44, 0.56, 0.94]) {
    for (const y of [0.08, 0.36, 0.64, 0.92]) {
      ctx.fillStyle = rivet;
      ctx.beginPath();
      ctx.arc(size * x, size * y, size * 0.014, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(size * x - size * 0.004, size * y - size * 0.004, size * 0.005, 0, TAU);
      ctx.fill();
    }
  }
  return p;
}

/** Astronave: hull panels with rounded seams, a porthole row and a light line. */
export function paintHullPanels(size: number, base: string, panel: string, seam: string, light: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(191);
  ctx.fillStyle = seam;
  ctx.fillRect(0, 0, size, size);
  const gap = size * 0.02;
  const rows: readonly [number, number][] = [
    [0, 0.4],
    [0.4, 0.6],
  ];
  for (const [y0, h] of rows) {
    const split = 0.35 + rng.next() * 0.3;
    for (const [x0, w] of [
      [0, split],
      [split, 1 - split],
    ] as const) {
      const x = x0 * size + gap / 2;
      const y = y0 * size + gap / 2;
      ctx.beginPath();
      ctx.roundRect(x, y, w * size - gap, h * size - gap, size * 0.04);
      ctx.fillStyle = rng.next() < 0.5 ? base : panel;
      ctx.fill();
      bevelShade(ctx, x, y, w * size - gap, h * size - gap, 0.9);
    }
  }
  ctx.fillStyle = light;
  ctx.fillRect(0, size * 0.385, size, size * 0.03);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillRect(0, size * 0.395, size, size * 0.01);
  for (const x of [0.25, 0.75]) {
    ctx.fillStyle = seam;
    ctx.beginPath();
    ctx.arc(size * x, size * 0.72, size * 0.1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = light;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(size * x, size * 0.72, size * 0.07, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(size * x - size * 0.025, size * 0.7, size * 0.022, 0, TAU);
    ctx.fill();
  }
  return p;
}

/** Laboratorio: a steel floor grate, square holes in a frame with bolts. */
export function paintGrating(size: number, steel: string, hole: string, frame: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(197);
  ctx.fillStyle = steel;
  ctx.fillRect(0, 0, size, size);
  const border = size * 0.1;
  const n = 7;
  const cell = (size - border * 2) / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = border + i * cell + cell * 0.18;
      const y = border + j * cell + cell * 0.18;
      ctx.fillStyle = hole;
      ctx.fillRect(x, y, cell * 0.64, cell * 0.64);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x, y + cell * 0.64, cell * 0.64, size * 0.006);
    }
  }
  ctx.strokeStyle = frame;
  ctx.lineWidth = border * 0.9;
  ctx.strokeRect(border * 0.45, border * 0.45, size - border * 0.9, size - border * 0.9);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(0, 0, size, size * 0.012);
  for (const [bx, by] of [
    [0.05, 0.05],
    [0.95, 0.05],
    [0.05, 0.95],
    [0.95, 0.95],
  ] as const) {
    ctx.fillStyle = '#20242c';
    ctx.beginPath();
    ctx.arc(size * bx, size * by, size * 0.022, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(size * bx - size * 0.014, size * by - size * 0.003, size * 0.028, size * 0.006);
  }
  speckle(ctx, size, rng, 120, 0.05, size * 0.005);
  return p;
}

/** Laboratorio: the front of a server rack, units with vents and rows of status lights. */
export function paintServerRack(size: number, body: string, unit: string, leds: readonly string[]): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(199);
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, size, size);
  const units = 6;
  const margin = size * 0.08;
  const h = (size - margin * 2) / units;
  for (let i = 0; i < units; i++) {
    const y = margin + i * h;
    ctx.fillStyle = unit;
    ctx.fillRect(margin, y + h * 0.08, size - margin * 2, h * 0.84);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(margin, y + h * 0.08, size - margin * 2, h * 0.08);
    // Vents.
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    for (let k = 0; k < 7; k++) ctx.fillRect(size * 0.42 + k * size * 0.06, y + h * 0.3, size * 0.03, h * 0.42);
    // Status lights.
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = rng.pick(leds);
      ctx.beginPath();
      ctx.arc(margin + size * (0.07 + k * 0.07), y + h / 2, size * 0.018, 0, TAU);
      ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = size * 0.02;
  ctx.strokeRect(margin * 0.5, margin * 0.5, size - margin, size - margin);
  return p;
}

/** Laboratorio: a side of a steel crate, riveted frame and a hazard band across. */
export function paintHazardCrate(
  size: number,
  steel: string,
  frame: string,
  stripeA: string,
  stripeB: string,
): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  ctx.fillStyle = steel;
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, size * 0.38, size, size * 0.24);
  ctx.clip();
  ctx.fillStyle = stripeA;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = stripeB;
  const w = size / 8;
  for (let x = -size; x < size * 2; x += w * 2) {
    ctx.beginPath();
    ctx.moveTo(x, size * 0.62);
    ctx.lineTo(x + w, size * 0.62);
    ctx.lineTo(x + w + size * 0.24, size * 0.38);
    ctx.lineTo(x + size * 0.24, size * 0.38);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const f = size * 0.1;
  ctx.fillStyle = frame;
  ctx.fillRect(0, 0, size, f);
  ctx.fillRect(0, size - f, size, f);
  ctx.fillRect(0, 0, f, size);
  ctx.fillRect(size - f, 0, f, size);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, 0, size, size * 0.02);
  ctx.fillRect(0, 0, size * 0.02, size);
  for (const [nx, ny] of [
    [f / 2, f / 2],
    [size - f / 2, f / 2],
    [f / 2, size - f / 2],
    [size - f / 2, size - f / 2],
  ] as const) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.arc(nx, ny, size * 0.02, 0, TAU);
    ctx.fill();
  }
  return p;
}

/** Diagonal warning stripes (repeats seamlessly). */
export function paintHazardStripes(size: number, a: string, b: string): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = b;
  const w = size / 4;
  for (let x = -size; x < size * 2; x += w * 2) {
    ctx.beginPath();
    ctx.moveTo(x, size);
    ctx.lineTo(x + w, size);
    ctx.lineTo(x + w + size, 0);
    ctx.lineTo(x + size, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let i = 0; i < 40; i++) ctx.fillRect((i * 37) % size, (i * 61) % size, 3, 3);
  return p;
}

/** Fine gravel (repeats seamlessly): the paths of the cemetery. */
export function paintGravel(size: number, base: string, pebbles: readonly string[]): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(211);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 520; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const r = size * (0.006 + rng.next() * 0.012);
    const angle = rng.next() * Math.PI;
    const color = rng.pick(pebbles);
    wrapped(size, x, y, r, (wx, wy) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(wx, wy, r, r * 0.7, angle, 0, TAU);
      ctx.fill();
    });
  }
  return p;
}

/**
 * Napoli: big blocks of grey lava stone (basoli) in running courses, their tops
 * pecked by the chisel and worn smooth in the middle by the feet of the city.
 * Wraps seamlessly, so that it serves the floor tiles and the walkways alike.
 */
export function paintBasoli(size: number, stones: readonly string[], joint: string, rows = 3): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(167);
  ctx.fillStyle = joint;
  ctx.fillRect(0, 0, size, size);
  const h = size / rows;
  const gap = size * 0.018;
  const radius = size * 0.035;
  for (let row = 0; row < rows; row++) {
    // Joints at random places, but the course starts and ends on the same joint so that it wraps.
    const joints = [0];
    let x = size * (0.4 + rng.next() * 0.2);
    while (x < size - size * 0.32) {
      joints.push(x);
      x += size * (0.42 + rng.next() * 0.22);
    }
    joints.push(size);
    const shift = rng.next() * size;
    for (let k = 0; k < joints.length - 1; k++) {
      const w = joints[k + 1]! - joints[k]! - gap;
      const bh = h - gap;
      const color = rng.pick(stones);
      const sheen = 0.05 + rng.next() * 0.07;
      // Chisel pecks and a few pores, relative to the block, so that both copies of a wrapped block match.
      const pecks: [number, number, number, number][] = [];
      for (let i = 0; i < Math.round(70 * (w / size)); i++) {
        pecks.push([rng.next() * w, rng.next() * bh, size * (0.003 + rng.next() * 0.006), rng.next()]);
      }
      for (const wrap of [-size, 0]) {
        const bx = ((joints[k]! + shift) % size) + wrap + gap / 2;
        const by = row * h + gap / 2;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(bx, by, w, bh, radius);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.clip();
        const glow = ctx.createRadialGradient(bx + w * 0.5, by + bh * 0.45, 0, bx + w * 0.5, by + bh * 0.45, w * 0.6);
        glow.addColorStop(0, `rgba(255,255,255,${sheen})`);
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(bx, by, w, bh);
        for (const [px, py, r, kind] of pecks) {
          ctx.fillStyle = kind < 0.7 ? 'rgba(10,10,16,0.32)' : 'rgba(255,255,255,0.12)';
          ctx.beginPath();
          ctx.arc(bx + px, by + py, r, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
        ctx.beginPath();
        ctx.roundRect(bx, by, w, bh, radius);
        bevelShade(ctx, bx, by, w, bh, 1.1);
      }
    }
  }
  speckle(ctx, size, rng, 160, 0.05, size * 0.005);
  return p;
}

/** Colours of a Neapolitan house front (see paintFacades). */
export interface FacadeColors {
  plaster: string;
  stains: readonly string[];
  /** The grey stone of the ground floor and of the window frames. */
  stone: string;
  shutter: string;
  /** The lit pane, from its top to its bottom. */
  lampTop: string;
  lampBottom: string;
}

/**
 * Napoli: one side of a low house, twice, side by side: on the left with its
 * french window lit and the shutters open, on the right with the shutters
 * closed. Plaster over a base of grey stone; `height / width` of the painting
 * is that of the wall, so nothing gets squashed.
 */
export function paintFacades(width: number, height: number, colors: FacadeColors, win: FacadeWindow): Painting {
  const p = createPainting(width * 2, height);
  const { ctx } = p;
  const rng = new Rng(173);
  for (let side = 0; side < 2; side++) {
    const ox = side * width;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, 0, width, height);
    ctx.clip();
    ctx.fillStyle = colors.plaster;
    ctx.fillRect(ox, 0, width, height);
    for (let i = 0; i < 14; i++) {
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = rng.pick(colors.stains);
      ctx.beginPath();
      ctx.ellipse(
        ox + rng.next() * width,
        rng.next() * height * 0.8,
        width * (0.08 + rng.next() * 0.14),
        height * (0.06 + rng.next() * 0.12),
        rng.next() * Math.PI,
        0,
        TAU,
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Damp creeping up from the base.
    const damp = ctx.createLinearGradient(0, height * (1 - win.base) - height * 0.18, 0, height * (1 - win.base));
    damp.addColorStop(0, 'rgba(60,40,30,0)');
    damp.addColorStop(1, 'rgba(60,40,30,0.28)');
    ctx.fillStyle = damp;
    ctx.fillRect(ox, height * (1 - win.base) - height * 0.18, width, height * 0.18);
    // The base: blocks of grey stone.
    const baseTop = height * (1 - win.base);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(ox, baseTop, width, height - baseTop);
    const courses = 2;
    const ch = (height - baseTop) / courses;
    for (let c = 0; c < courses; c++) {
      const offset = c % 2 === 0 ? 0 : width / 6;
      for (let k = -1; k < 3; k++) {
        const bx = ox + offset + (k * width) / 3 + width * 0.006;
        const by = baseTop + c * ch + height * 0.008;
        ctx.beginPath();
        ctx.roundRect(bx, by, width / 3 - width * 0.012, ch - height * 0.016, width * 0.01);
        ctx.fillStyle = colors.stone;
        ctx.fill();
        bevelShade(ctx, bx, by, width / 3, ch, 0.8);
      }
    }
    // The window: a stone frame, the pane, the shutters.
    const wx = ox + width * (0.5 - win.width / 2);
    const wy = height * (1 - win.top);
    const ww = width * win.width;
    const wh = height * (win.top - win.bottom);
    const frame = width * 0.035;
    ctx.fillStyle = colors.stone;
    ctx.fillRect(wx - frame, wy - frame * 1.6, ww + frame * 2, wh + frame * 1.6);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(wx - frame, wy - frame * 1.6, ww + frame * 2, frame * 0.5);
    const shutterW = ww * 0.52;
    const slats = (x: number, y: number, w: number, h: number): void => {
      ctx.fillStyle = colors.shutter;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      for (let s = 1; s < 9; s++) ctx.fillRect(x, y + (h * s) / 9, w, h * 0.035);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = width * 0.008;
      ctx.strokeRect(x, y, w, h);
    };
    if (side === 0) {
      const lamp = ctx.createLinearGradient(0, wy, 0, wy + wh);
      lamp.addColorStop(0, colors.lampTop);
      lamp.addColorStop(1, colors.lampBottom);
      ctx.fillStyle = lamp;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = 'rgba(90,50,20,0.55)';
      ctx.fillRect(wx + ww / 2 - width * 0.006, wy, width * 0.012, wh);
      ctx.fillRect(wx, wy + wh * 0.35, ww, height * 0.012);
      // A curtain pulled to one side.
      ctx.fillStyle = 'rgba(255,240,220,0.5)';
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + ww * 0.3, wy + wh * 0.4, wx + ww * 0.08, wy + wh);
      ctx.lineTo(wx, wy + wh);
      ctx.fill();
      slats(wx - shutterW - frame * 0.4, wy, shutterW, wh);
      slats(wx + ww + frame * 0.4, wy, shutterW, wh);
    } else {
      slats(wx, wy, ww / 2, wh);
      slats(wx + ww / 2, wy, ww / 2, wh);
    }
    ctx.restore();
  }
  speckle(ctx, width * 2, rng, 220, 0.04, width * 0.006);
  return p;
}

/** Where the window of paintFacades sits, as fractions of the wall (from its bottom). */
export interface FacadeWindow {
  /** Height of the stone base. */
  base: number;
  width: number;
  bottom: number;
  top: number;
}

// ───────────────────────────── small utility textures ─────────────────────────────

/** White radial falloff used for glow halos and blob shadows (tinted by the material). */
export function paintSoftDot(size: number, hardness: number): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(hardness, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return p;
}

/** A puff of the vampires' mist: soft lumps of fog wound in a spiral, white on transparent (tinted by the material). */
export function paintFogPuff(size: number): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const c = size / 2;
  const rng = new Rng(733);
  const puff = (x: number, y: number, r: number, alpha: number): void => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.5, `rgba(255,255,255,${alpha * 0.45})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  puff(c, c, c * 0.85, 0.55);
  // Three arms winding out of the middle, thinner and fainter towards the rim.
  for (let arm = 0; arm < 3; arm++) {
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const a = (arm / 3) * TAU + t * TAU * 0.55 + rng.signed() * 0.12;
      const d = c * (0.12 + 0.6 * t);
      const r = c * (0.32 - 0.12 * t);
      puff(c + Math.cos(a) * d, c + Math.sin(a) * d, r, 0.42 * (1 - 0.6 * t));
    }
  }
  return p;
}

/** A puddle of zombie acid seen from above: lumpy, glossy, bubbling, on transparent. */
export function paintAcidPuddle(size: number): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(11);
  const c = size / 2;
  const lobes: [number, number, number][] = [[c, c, size * 0.24]];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rng.next() * 0.5;
    const d = size * (0.12 + rng.next() * 0.1);
    lobes.push([c + Math.cos(a) * d, c + Math.sin(a) * d, size * (0.13 + rng.next() * 0.07)]);
  }
  const blob = (grow: number): void => {
    for (const [x, y, r] of lobes) {
      ctx.beginPath();
      ctx.arc(x, y, r + grow, 0, TAU);
      ctx.fill();
    }
  };
  ctx.fillStyle = 'rgba(38, 92, 16, 0.85)';
  blob(size * 0.025);
  const body = ctx.createRadialGradient(c, c, 0, c, c, size * 0.46);
  body.addColorStop(0, '#e2ff7a');
  body.addColorStop(0.55, '#9cf03c');
  body.addColorStop(1, '#4fb21e');
  ctx.fillStyle = body;
  blob(0);
  ctx.lineWidth = size * 0.012;
  ctx.strokeStyle = 'rgba(246, 255, 214, 0.85)';
  for (let i = 0; i < 7; i++) {
    const a = rng.next() * TAU;
    const d = rng.next() * size * 0.22;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, size * (0.014 + rng.next() * 0.026), 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(c - size * 0.09, c - size * 0.1, size * 0.08, size * 0.035, -0.6, 0, TAU);
  ctx.fill();
  return p;
}

/** A slime puddle: a flat, glossy pink smear with thick rims and a few strings of goo. */
export function paintGooPuddle(size: number): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(23);
  const c = size / 2;
  const lobes: [number, number, number][] = [[c, c, size * 0.26]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rng.next() * 0.7;
    const d = size * (0.1 + rng.next() * 0.12);
    lobes.push([c + Math.cos(a) * d, c + Math.sin(a) * d, size * (0.12 + rng.next() * 0.08)]);
  }
  const blob = (grow: number): void => {
    for (const [x, y, r] of lobes) {
      ctx.beginPath();
      ctx.arc(x, y, r + grow, 0, TAU);
      ctx.fill();
    }
  };
  ctx.fillStyle = 'rgba(112, 24, 96, 0.9)';
  blob(size * 0.03);
  const body = ctx.createRadialGradient(c - size * 0.05, c - size * 0.05, 0, c, c, size * 0.46);
  body.addColorStop(0, '#ffc2f0');
  body.addColorStop(0.45, '#f46fd6');
  body.addColorStop(1, '#b8329f');
  ctx.fillStyle = body;
  blob(0);
  // Darker strings stretched across the smear.
  ctx.strokeStyle = 'rgba(140, 30, 120, 0.55)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = rng.next() * TAU;
    const d = size * (0.08 + rng.next() * 0.12);
    ctx.lineWidth = size * (0.012 + rng.next() * 0.012);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * d, c + Math.sin(a) * d);
    ctx.quadraticCurveTo(c, c, c - Math.cos(a + 0.6) * d, c - Math.sin(a + 0.6) * d);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.beginPath();
  ctx.ellipse(c - size * 0.1, c - size * 0.12, size * 0.1, size * 0.04, -0.5, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(c + size * 0.12, c + size * 0.08, size * 0.035, size * 0.018, -0.5, 0, TAU);
  ctx.fill();
  return p;
}

/**
 * Miniera: the trodden floor of a gallery, earth packed over the rock, stones sunk
 * in it with their tops worn, the marks of picks, and specks of gold.
 */
export function paintMineFloor(
  size: number,
  earth: readonly string[],
  stones: readonly string[],
  gold: string,
): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(811);
  ctx.fillStyle = earth[0]!;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 34; i++) {
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = rng.pick(earth);
    const r = size * (0.05 + rng.next() * 0.1);
    ctx.beginPath();
    ctx.ellipse(rng.next() * size, rng.next() * size, r * 1.4, r, rng.next() * TAU, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Stones: one on each place of a jittered grid, but for a few.
  const n = 4;
  for (let gy = 0; gy < n; gy++) {
    for (let gx = 0; gx < n; gx++) {
      if (rng.next() < 0.22) continue;
      const x = ((gx + 0.5 + rng.signed() * 0.24) / n) * size;
      const y = ((gy + 0.5 + rng.signed() * 0.24) / n) * size;
      const r = size * (0.05 + rng.next() * 0.055);
      const corners = 6 + Math.floor(rng.next() * 3);
      const turn = rng.next() * TAU;
      const outline = (dx: number, dy: number, grow: number): void => {
        ctx.beginPath();
        for (let i = 0; i < corners; i++) {
          const a = turn + (i / corners) * TAU;
          const d = r * grow * (0.86 + 0.22 * Math.sin(i * 2.7 + turn));
          ctx.lineTo(x + dx + Math.cos(a) * d * 1.18, y + dy + Math.sin(a) * d);
        }
        ctx.closePath();
      };
      outline(size * 0.006, size * 0.011, 1.12);
      ctx.fillStyle = 'rgba(22, 12, 8, 0.5)';
      ctx.fill();
      outline(0, 0, 1);
      ctx.fillStyle = rng.pick(stones);
      ctx.fill();
      bevelShade(ctx, x - r, y - r, r * 2, r * 2, 1.2);
    }
  }
  // Marks of the picks, in short parallel strokes.
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const a = 0.7 + rng.signed() * 0.3;
    for (let k = 0; k < 3; k++) {
      const ox = x + k * size * 0.022;
      ctx.strokeStyle = 'rgba(24, 12, 8, 0.32)';
      ctx.lineWidth = size * 0.009;
      ctx.beginPath();
      ctx.moveTo(ox, y);
      ctx.lineTo(ox + Math.cos(a) * size * 0.05, y + Math.sin(a) * size * 0.05);
      ctx.stroke();
    }
  }
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(rng.next() * size, rng.next() * size, size * (0.004 + rng.next() * 0.006), 0, TAU);
    ctx.fill();
  }
  speckle(ctx, size, rng, 200, 0.07, size * 0.006);
  return p;
}

/** Miniera: hewn rock, facets lit from above and a vein of gold running across them (tiles both ways). */
export function paintRockFace(size: number, facets: readonly string[], seam: string, gold: string | null): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(823);
  ctx.fillStyle = seam;
  ctx.fillRect(0, 0, size, size);
  const n = 4;
  // Corners of a jittered grid that wraps around, so that the texture tiles.
  const jitter = Array.from({ length: n * n }, () => [rng.signed() * 0.3, rng.signed() * 0.3] as const);
  const corner = (gx: number, gy: number): [number, number] => {
    const [jx, jy] = jitter[((gy + n) % n) * n + ((gx + n) % n)]!;
    return [((gx + jx) / n) * size, ((gy + jy) / n) * size];
  };
  for (let gy = -1; gy <= n; gy++) {
    for (let gx = -1; gx <= n; gx++) {
      const k = ((gy + n) % n) * n + ((gx + n) % n);
      const quad = [corner(gx, gy), corner(gx + 1, gy), corner(gx + 1, gy + 1), corner(gx, gy + 1)];
      const mx = quad.reduce((s, c) => s + c[0], 0) / 4;
      const my = quad.reduce((s, c) => s + c[1], 0) / 4;
      const inner = quad.map(([x, y]) => [mx + (x - mx) * 0.93, my + (y - my) * 0.93] as const);
      ctx.beginPath();
      for (const [x, y] of inner) ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fillStyle = facets[(k * 7) % facets.length]!;
      ctx.fill();
      // Each facet split by a ridge: its upper half catches the light.
      ctx.beginPath();
      ctx.moveTo(...inner[0]!);
      ctx.lineTo(...inner[1]!);
      ctx.lineTo(mx, my);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 226, 190, 0.2)';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(...inner[2]!);
      ctx.lineTo(...inner[3]!);
      ctx.lineTo(mx, my);
      ctx.closePath();
      ctx.fillStyle = 'rgba(12, 5, 8, 0.26)';
      ctx.fill();
    }
  }
  if (gold !== null) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [width, color] of [
      [0.034, 'rgba(60, 28, 8, 0.6)'],
      [0.02, gold],
      [0.007, 'rgba(255, 246, 200, 0.9)'],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = size * width;
      ctx.beginPath();
      ctx.moveTo(0, size * 0.42);
      for (let i = 1; i <= 8; i++) ctx.lineTo((i / 8) * size, size * (0.42 + (i === 8 ? 0 : 0.09 * Math.sin(i * 2.4))));
      ctx.stroke();
    }
  }
  speckle(ctx, size, rng, 110, 0.06, size * 0.006);
  return p;
}

/** A slab of ice seen from above: pale blue, clearer in the middle, frosted at the rim, scratched and shining. */
export function paintIce(size: number): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const rng = new Rng(677);
  const c = size / 2;
  const body = ctx.createRadialGradient(c, c, 0, c, c, size * 0.48);
  body.addColorStop(0, '#5cc3ee');
  body.addColorStop(0.55, '#86d9f8');
  body.addColorStop(0.82, '#c4f0ff');
  body.addColorStop(1, '#ffffff');
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, size, size);
  // Deep blue cracks, each with a bright edge.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rng.next();
    const x = c + Math.cos(a) * size * 0.05;
    const y = c + Math.sin(a) * size * 0.05;
    const state = rng.next() * TAU * 0.05;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + state);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    let px = 0;
    for (let k = 0; k < 4; k++) {
      px += size * (0.05 + rng.next() * 0.05);
      ctx.lineTo(px, rng.signed() * size * 0.035);
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = size * 0.016;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(28, 116, 178, 0.7)';
    ctx.lineWidth = size * 0.006;
    ctx.stroke();
    ctx.restore();
  }
  // Broad reflections, all the same way: that is what makes it look slippery.
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(-Math.PI / 4);
  for (const [y, w, h, alpha] of [
    [-0.16, 0.5, 0.055, 0.8],
    [-0.08, 0.3, 0.022, 0.7],
    [0.17, 0.4, 0.035, 0.55],
  ] as const) {
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.roundRect((-w * size) / 2, y * size, w * size, h * size, h * size * 0.5);
    ctx.fill();
  }
  ctx.restore();
  // Bubbles caught inside.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = size * 0.006;
  for (let i = 0; i < 9; i++) {
    const a = rng.next() * TAU;
    const d = rng.next() * size * 0.28;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, size * (0.006 + rng.next() * 0.012), 0, TAU);
    ctx.stroke();
  }
  return p;
}

/** Paper wrap of a charge: white with soft diagonal stripes (tinted with the owner's colour). */
export function paintPaperWrap(size: number): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = size * 0.13;
  for (let i = -2; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(i * size * 0.25, size);
    ctx.lineTo(i * size * 0.25 + size * 0.5, 0);
    ctx.stroke();
  }
  return p;
}

// ───────────────────────────── pickups ─────────────────────────────

/** Face colour of each pickup kind, in atlas order. */
export const PICKUP_COLORS: Readonly<Record<PickupKind, string>> = {
  bomb: '#ff8a2a',
  range: '#ff4d6d',
  speed: '#2fc0ff',
  kick: '#5fd54a',
  pierce: '#a070ff',
  shield: '#ffc933',
};

const ICON_INK = '#1b1730';
const ICON_PAPER = '#fffaf0';

/** Fills and outlines the current path the way every pickup icon is drawn: cream with a dark contour. */
function inkShape(ctx: Ctx, lineWidth = 7): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = ICON_INK;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.fillStyle = ICON_PAPER;
  ctx.fill();
}

function polygon(ctx: Ctx, points: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

function spark(ctx: Ctx, x: number, y: number, radius: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - Math.PI / 2;
    const r = i % 2 === 0 ? radius : radius * 0.38;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

/** Icons are drawn in a 100 x 100 box centred on (50, 50). */
const PICKUP_ICONS: Readonly<Record<FloorPickupKind, (ctx: Ctx) => void>> = {
  // One more charge: a firecracker drum with its curly fuse.
  bomb(ctx) {
    ctx.beginPath();
    ctx.roundRect(19, 44, 62, 40, 12);
    inkShape(ctx);
    ctx.fillStyle = ICON_INK;
    ctx.fillRect(19, 58, 62, 11);
    ctx.lineCap = 'round';
    ctx.strokeStyle = ICON_INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(50, 44);
    ctx.bezierCurveTo(50, 26, 72, 40, 66, 22);
    ctx.stroke();
    spark(ctx, 66, 17, 13);
    inkShape(ctx, 5);
  },
  // A longer blast: a cross of four arrows.
  range(ctx) {
    polygon(ctx, [
      [50, 8],
      [66, 28],
      [57, 28],
      [57, 43],
      [72, 43],
      [72, 34],
      [92, 50],
      [72, 66],
      [72, 57],
      [57, 57],
      [57, 72],
      [66, 72],
      [50, 92],
      [34, 72],
      [43, 72],
      [43, 57],
      [28, 57],
      [28, 66],
      [8, 50],
      [28, 34],
      [28, 43],
      [43, 43],
      [43, 28],
      [34, 28],
    ]);
    inkShape(ctx);
  },
  // Faster feet: a lightning bolt.
  speed(ctx) {
    polygon(ctx, [
      [60, 8],
      [22, 54],
      [45, 54],
      [36, 92],
      [80, 40],
      [55, 40],
      [68, 8],
    ]);
    inkShape(ctx);
  },
  // Kick: a boot in full swing.
  kick(ctx) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = ICON_INK;
    ctx.lineWidth = 6;
    for (const y of [30, 46, 62]) {
      ctx.beginPath();
      ctx.moveTo(8, y);
      ctx.lineTo(24, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(36, 14);
    ctx.lineTo(62, 14);
    ctx.lineTo(62, 50);
    ctx.bezierCurveTo(80, 52, 94, 60, 92, 78);
    ctx.lineTo(92, 84);
    ctx.lineTo(36, 84);
    ctx.closePath();
    inkShape(ctx);
    ctx.fillStyle = ICON_INK;
    ctx.fillRect(36, 72, 56, 7);
    ctx.fillRect(36, 24, 26, 6);
  },
  // Pierce: an arrow driven clean through a plank.
  pierce(ctx) {
    ctx.beginPath();
    ctx.roundRect(40, 10, 20, 80, 5);
    inkShape(ctx);
    polygon(ctx, [
      [6, 42],
      [58, 42],
      [58, 26],
      [94, 50],
      [58, 74],
      [58, 58],
      [6, 58],
    ]);
    inkShape(ctx);
    ctx.fillStyle = ICON_INK;
    ctx.fillRect(40, 39, 5, 22);
  },
  // Shield.
  shield(ctx) {
    ctx.beginPath();
    ctx.moveTo(50, 8);
    ctx.bezierCurveTo(62, 18, 76, 20, 88, 20);
    ctx.bezierCurveTo(88, 56, 76, 80, 50, 93);
    ctx.bezierCurveTo(24, 80, 12, 56, 12, 20);
    ctx.bezierCurveTo(24, 20, 38, 18, 50, 8);
    ctx.closePath();
    inkShape(ctx);
    ctx.beginPath();
    ctx.moveTo(50, 22);
    ctx.bezierCurveTo(58, 28, 68, 30, 76, 31);
    ctx.bezierCurveTo(75, 54, 66, 70, 50, 79);
    ctx.closePath();
    ctx.fillStyle = ICON_INK;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
  },
  // Back to life: the key that winds an automaton up, with its two-looped handle. Askew: upright, it looks like a face.
  revive(ctx) {
    ctx.translate(50, 50);
    ctx.rotate(0.7);
    ctx.translate(-50, -44);
    ctx.beginPath();
    ctx.roundRect(42, 34, 16, 66, 4);
    inkShape(ctx);
    ctx.beginPath();
    ctx.roundRect(34, 45, 32, 14, 4);
    inkShape(ctx);
    ctx.beginPath();
    ctx.moveTo(50, 22);
    ctx.bezierCurveTo(44, 12, 36, 7, 27, 7);
    ctx.bezierCurveTo(1, 7, 1, 49, 27, 49);
    ctx.bezierCurveTo(36, 49, 44, 44, 50, 34);
    ctx.bezierCurveTo(56, 44, 64, 49, 73, 49);
    ctx.bezierCurveTo(99, 49, 99, 7, 73, 7);
    ctx.bezierCurveTo(64, 7, 56, 12, 50, 22);
    ctx.closePath();
    inkShape(ctx);
    ctx.fillStyle = ICON_INK;
    for (const x of [27, 73]) {
      ctx.beginPath();
      ctx.arc(x, 28, 11.5, 0, TAU);
      ctx.fill();
    }
  },
};

/** The faces of the pickup atlas, row by row: the kinds in PICKUP_KINDS order, then the key of every seat in its colour. */
const PICKUP_FACES: readonly { kind: FloorPickupKind; color: string }[] = [
  ...PICKUP_KINDS.map((kind) => ({ kind, color: PICKUP_COLORS[kind] })),
  ...SLOT_LOOKS.map(({ color }) => ({ kind: 'revive' as const, color })),
];

/** Colour of every face of the pickup atlas. */
export const PICKUP_FACE_COLORS: readonly string[] = PICKUP_FACES.map(({ color }) => color);

/** The face of a pickup; the key of a dead automaton (kind 'revive') has the colour of its lobby seat. */
export function pickupFace(kind: FloorPickupKind, slot = 0): number {
  if (kind !== 'revive') return PICKUP_KINDS.indexOf(kind);
  const n = SLOT_LOOKS.length;
  return PICKUP_KINDS.length + (((Math.trunc(slot) % n) + n) % n);
}

/** Number of columns and rows of the pickup atlas. */
export const PICKUP_ATLAS = { columns: 4, rows: 3 } as const;

/**
 * One block face per pickup kind, and one per key: its colour with a dark rim
 * and a large cream icon. The same face is used on every side of the block.
 */
export function paintPickupAtlas(cell: number): Painting {
  const p = createPainting(cell * PICKUP_ATLAS.columns, cell * PICKUP_ATLAS.rows);
  const { ctx } = p;
  PICKUP_FACES.forEach(({ kind, color }, index) => {
    const x = (index % PICKUP_ATLAS.columns) * cell;
    const y = Math.floor(index / PICKUP_ATLAS.columns) * cell;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = ICON_INK;
    ctx.fillRect(0, 0, cell, cell);
    const rim = cell * 0.085;
    ctx.beginPath();
    ctx.roundRect(rim, rim, cell - 2 * rim, cell - 2 * rim, cell * 0.14);
    ctx.fillStyle = color;
    ctx.fill();
    const g = ctx.createLinearGradient(0, rim, 0, cell - rim);
    g.addColorStop(0, 'rgba(255,255,255,0.34)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = g;
    ctx.fill();
    const s = (cell * 0.66) / 100;
    ctx.translate(cell * 0.17, cell * 0.17);
    ctx.scale(s, s);
    PICKUP_ICONS[kind](ctx);
    ctx.restore();
  });
  return p;
}

/** A soft ring with a faint filled middle, white on transparent (tinted per pickup). */
export function paintGlowRing(size: number): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255,255,255,0.3)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  g.addColorStop(0.66, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.76, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.86, 'rgba(255,255,255,0.3)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return p;
}
