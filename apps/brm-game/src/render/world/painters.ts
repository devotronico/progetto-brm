/**
 * Procedural texture painters (Canvas 2D). Every surface pattern of the game is
 * drawn here at start-up: there are no image assets.
 */
import { PICKUP_KINDS, type PickupKind } from '../../config';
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
const PICKUP_ICONS: Readonly<Record<PickupKind, (ctx: Ctx) => void>> = {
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
};

/** Number of columns and rows of the pickup atlas; kinds are laid out in PICKUP_KINDS order, row by row. */
export const PICKUP_ATLAS = { columns: 3, rows: 2 } as const;

/**
 * One face per pickup kind: a block face in the kind's colour with a dark rim
 * and a large cream icon. The same face is used on every side of the block.
 */
export function paintPickupAtlas(cell: number): Painting {
  const p = createPainting(cell * PICKUP_ATLAS.columns, cell * PICKUP_ATLAS.rows);
  const { ctx } = p;
  PICKUP_KINDS.forEach((kind, index) => {
    const x = (index % PICKUP_ATLAS.columns) * cell;
    const y = Math.floor(index / PICKUP_ATLAS.columns) * cell;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = ICON_INK;
    ctx.fillRect(0, 0, cell, cell);
    const rim = cell * 0.085;
    ctx.beginPath();
    ctx.roundRect(rim, rim, cell - 2 * rim, cell - 2 * rim, cell * 0.14);
    ctx.fillStyle = PICKUP_COLORS[kind];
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
