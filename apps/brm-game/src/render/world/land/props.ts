/**
 * What the lands are furnished with: houses, trees, boats, rocks, lamps. Every
 * prop stands on the ground of the land at (x, z), throws its own painted
 * shadow and takes its variations from the builder's seeded generator.
 */
import { TAU } from '../../core/math';
import { PAT, blend, pickTone, tone, type LandBuilder, type Point2, type Point3 } from './builder';

// ───────────────────────────── buildings ─────────────────────────────

export interface HouseLook {
  walls: readonly number[];
  roofs: readonly number[];
  doors: readonly number[];
  /** Italian shutters next to the windows. */
  shutters?: boolean;
  /** Colour of the snow lying on the roof, if any. */
  snow?: number;
  /** Colour of the smoke of the chimneys, and how many of them smoke (0..1). */
  smoke?: number;
  smoking?: number;
  /** Colour of the light over the door; none without it. */
  porch?: number;
  /** Pattern of the roofs (default: tiles). */
  roofPat?: number;
}

/** A cottage: plastered walls with windows, a pitched roof, a chimney, now and then a dormer or a wing. */
export function house(
  b: LandBuilder,
  x: number,
  z: number,
  yaw: number,
  w: number,
  d: number,
  h: number,
  look: HouseLook,
): void {
  const { rng } = b;
  const wall = pickTone(rng, look.walls);
  const roof = pickTone(rng, look.roofs);
  const rise = d * rng.range(0.36, 0.5);
  const windows = look.shutters ? PAT.shutters : PAT.windows;
  const top = h + 0.1;
  const roofPat = look.roofPat ?? PAT.tiles;
  b.shadow(x, z, w / 2, d / 2, (h + rise * 0.6) * 0.8, yaw);
  b.at(x, z, yaw, () => {
    b.box(0, -0.4, 0, w + 0.14, 0.56, d + 0.14, tone(wall, 0.6));
    b.box(0, 0.1, 0, w, h, d, wall, { pat: windows, glow: rng.next(), ao: 0.66 });
    const roofing = (rw: number, rd: number, rh: number, rx: number, ry: number, rz: number): void => {
      b.gable(rx, ry, rz, rw, rd, rh, roof, { wall: tone(wall, 0.94), pat: roofPat });
      b.box(rx, ry + rh - 0.05, rz, rw + 0.34, 0.09, 0.15, tone(roof, 1.18));
      if (look.snow !== undefined) {
        b.gable(rx, ry + 0.09, rz, rw + 0.02, rd * 0.94, rh, look.snow, { over: 0.1, pat: PAT.snow });
      }
    };
    roofing(w, d, rise, 0, top, 0);
    // A wing towards the street on the wider houses.
    if (w > 2.6 && rng.next() < 0.45) {
      const side = rng.next() < 0.5 ? -1 : 1;
      const ww = w * 0.38;
      b.inFrame(side * (w / 2 - ww / 2), 0, d / 2, Math.PI / 2, () => {
        const wd = d * 0.62;
        b.box(0, 0, 0, wd, h * 0.86 + 0.1, ww, wall, { pat: windows, glow: rng.next(), ao: 0.66 });
        roofing(wd, ww, ww * 0.5, 0, h * 0.86 + 0.1, 0);
      });
    } else if (d > 1.7 && rng.next() < 0.5) {
      const dx = rng.signed() * w * 0.22;
      b.inFrame(dx, top + rise * 0.16, d * 0.24, Math.PI / 2, () => {
        b.box(0, 0, 0, d * 0.34, 0.5, 0.56, wall, { pat: PAT.windows, glow: rng.next(), cell: [0.56, 0.5] });
        b.gable(0, 0.5, 0, d * 0.34, 0.56, 0.26, roof, { over: 0.08, wall, pat: roofPat });
      });
    }
    // Door, step and lamp.
    const dx = rng.signed() * w * 0.2;
    b.box(dx, 0, d / 2 + 0.03, 0.42, 0.74, 0.08, pickTone(rng, look.doors), { ao: 0.9 });
    b.box(dx, 0, d / 2 + 0.16, 0.6, 0.1, 0.26, tone(wall, 0.72));
    if (look.porch !== undefined && rng.next() < 0.55) {
      b.box(dx + 0.36, 0.8, d / 2 + 0.07, 0.1, 0.14, 0.1, look.porch, { glow: 1 });
      b.lamp(dx + 0.36, 0.86, d / 2 + 0.2, look.porch, { size: 0.9, strength: 0.55, reach: 1.7, pool: 1.1 });
    }
    const cx = (rng.next() < 0.5 ? -1 : 1) * w * rng.range(0.2, 0.34);
    const cz = -d * rng.range(0.1, 0.24);
    const brick = tone(0x8f5a4c, rng.range(0.8, 1.1));
    b.box(cx, top + rise * 0.3, cz, 0.3, rise * 0.8 + 0.22, 0.3, brick, { pat: PAT.bricks, ao: 0.9 });
    b.box(cx, top + rise * 1.1 + 0.2, cz, 0.4, 0.09, 0.4, look.snow ?? tone(brick, 1.25));
    if (look.smoke !== undefined && rng.next() < (look.smoking ?? 0.3)) {
      b.smoke(cx, top + rise * 1.1 + 0.4, cz, look.smoke, { size: 0.95, rise: 2.8 });
    }
  });
}

/** A lamp post with its halo, a pool of light at its foot and its glow on what stands near. */
export function lampPost(
  b: LandBuilder,
  x: number,
  z: number,
  h: number,
  metal: number,
  light: number,
  o: { pool?: number; reach?: number; size?: number; arm?: number; strength?: number } = {},
): void {
  const arm = o.arm ?? 0;
  b.at(x, z, arm, () => {
    b.cyl(0, 0, 0, 0.1, 0.06, 0.16, metal, { sides: 5 });
    b.cyl(0, 0, 0, 0.045, 0.035, h, metal, { sides: 4, ao: 0.9, cap: false });
    b.ball(0, h + 0.13, 0, 0.16, 0.17, 0.16, light, { around: 6, stacks: 4, glow: 1 });
    b.cyl(0, h + 0.25, 0, 0.1, 0.03, 0.09, metal, { sides: 5 });
    b.lamp(0, h + 0.12, 0, light, {
      size: o.size ?? 1.7,
      strength: o.strength ?? 0.75,
      reach: o.reach ?? 3.4,
      pool: o.pool ?? 2.3,
    });
  });
}

/** Posts and two rails along a line of points. */
export function fence(b: LandBuilder, points: readonly Point2[], h: number, color: number): void {
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    const y = b.ground(x, z);
    b.box(x, y - 0.1, z, 0.09, h + 0.1, 0.09, color);
    if (i === 0) continue;
    const [px, pz] = points[i - 1];
    const py = b.ground(px, pz);
    for (const k of [0.45, 0.82])
      b.tube([px, py + h * k, pz], [x, y + h * k, z], 0.028, 0.028, tone(color, 1.1), { sides: 3 });
  }
}

/** A string of coloured bulbs hanging between two points above the ground. */
export function garland(
  b: LandBuilder,
  from: Point3,
  to: Point3,
  sag: number,
  colors: readonly number[],
  every = 0.55,
): void {
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const n = Math.max(3, Math.round(length / every));
  let last = from;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const dip = 4 * t * (1 - t) * sag;
    const next: Point3 = [
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t - dip,
      from[2] + (to[2] - from[2]) * t,
    ];
    b.tube(last, next, 0.014, 0.014, 0x1a1420, { sides: 3 });
    if (i < n) {
      const color = colors[i % colors.length];
      b.frustum(next[0], next[1] - 0.12, next[2], 0.05, 0.05, 0.1, 0.1, 0.1, color, { glow: 1 });
      b.lamp(next[0], next[1] - 0.08, next[2], color, { size: 0.62, strength: 0.6 });
    }
    last = next;
  }
}

// ───────────────────────────── plants ─────────────────────────────

/** A leafy tree; `far` draws it with a handful of faces. */
export function tree(b: LandBuilder, x: number, z: number, size: number, leaves: readonly number[], far = false): void {
  const { rng } = b;
  const color = pickTone(rng, leaves, 0.14);
  const yaw = rng.next() * TAU;
  if (!far) b.shadow(x, z, size * 0.5, size * 0.5, size * 1.2, 0, 0.42);
  b.at(x, z, yaw, () => {
    const h = size * rng.range(0.55, 0.8);
    if (far) {
      b.ball(0, h + size * 0.3, 0, size * 0.6, size * 0.6, size * 0.6, color, {
        around: 7,
        stacks: 4,
        pat: PAT.leaves,
      });
      b.ball(size * 0.34, h + size * 0.08, 0, size * 0.4, size * 0.36, size * 0.4, tone(color, 0.9), {
        around: 6,
        stacks: 3,
        pat: PAT.leaves,
      });
      return;
    }
    b.cyl(0, -0.1, 0, size * 0.1, size * 0.07, h + 0.2, 0x4a3226, { sides: 5, cap: false });
    b.ball(0, h + size * 0.34, 0, size * 0.58, size * 0.54, size * 0.58, color, {
      around: 8,
      stacks: 5,
      pat: PAT.leaves,
    });
    b.ball(size * 0.3, h + size * 0.12, size * 0.16, size * 0.36, size * 0.33, size * 0.36, tone(color, 0.92), {
      around: 7,
      stacks: 4,
      pat: PAT.leaves,
    });
    b.ball(-size * 0.28, h + size * 0.2, -size * 0.12, size * 0.38, size * 0.34, size * 0.38, tone(color, 1.06), {
      around: 7,
      stacks: 4,
      pat: PAT.leaves,
    });
  });
}

/** A cypress or a poplar. */
export function cypress(b: LandBuilder, x: number, z: number, size: number, leaves: readonly number[]): void {
  const color = pickTone(b.rng, leaves, 0.12);
  b.shadow(x, z, size * 0.2, size * 0.2, size * 1.7, 0, 0.4);
  b.at(x, z, b.rng.next() * TAU, () => {
    b.cyl(0, -0.1, 0, size * 0.07, size * 0.06, size * 0.35, 0x4a3226, { sides: 4, cap: false });
    b.ball(0, size * 1.12, 0, size * 0.27, size * 0.98, size * 0.27, color, { around: 7, stacks: 6, pat: PAT.leaves });
  });
}

/** A fir with its tiers of branches; `snow` lies on every tier. */
export function fir(
  b: LandBuilder,
  x: number,
  z: number,
  size: number,
  needles: readonly number[],
  o: { snow?: number; far?: boolean; tiers?: number } = {},
): void {
  const { rng } = b;
  const color = pickTone(rng, needles, 0.14);
  const tiers = o.tiers ?? (o.far ? 2 : 3);
  const sides = o.far ? 5 : 7;
  if (!o.far) b.shadow(x, z, size * 0.42, size * 0.42, size * 1.25, 0, 0.42);
  b.at(x, z, rng.next() * TAU, () => {
    if (!o.far) b.cyl(0, -0.15, 0, size * 0.09, size * 0.08, size * 0.4, 0x3a281e, { sides: 5, cap: false });
    let y = size * 0.24;
    for (let i = 0; i < tiers; i++) {
      const k = 1 - i / (tiers + 0.55);
      const r = size * 0.56 * k;
      const h = size * (0.55 + 0.2 * k);
      const turn = i * 0.7;
      b.cyl(0, y, 0, r, 0, h, tone(color, 0.9 + i * 0.1), { sides, turn, ao: 0.55, pat: o.far ? 0 : PAT.leaves });
      if (o.snow !== undefined) {
        b.cyl(0, y + h * 0.3, 0, r * 0.79, 0, h * 0.76, o.snow, { sides, turn: turn + 0.2, ao: 0.9, glow: 0.13 });
      }
      y += h * (o.far ? 0.52 : 0.46);
    }
  });
}

/** A bare, crooked tree. */
export function deadTree(b: LandBuilder, x: number, z: number, size: number, bark: number): void {
  const { rng } = b;
  b.shadow(x, z, size * 0.12, size * 0.12, size * 1.3, 0, 0.35);
  b.at(x, z, rng.next() * TAU, () => {
    const grow = (from: Point3, dir: Point3, length: number, r: number, depth: number): void => {
      const to: Point3 = [from[0] + dir[0] * length, from[1] + dir[1] * length, from[2] + dir[2] * length];
      b.tube(from, to, r, r * 0.62, tone(bark, 0.9 + rng.next() * 0.25), { sides: depth > 1 ? 5 : 3 });
      if (depth === 0) return;
      const forks = depth > 1 ? 3 : 2;
      const turn = rng.next() * TAU;
      for (let i = 0; i < forks; i++) {
        const a = turn + (i / forks) * TAU + rng.signed() * 0.4;
        const lean = rng.range(0.55, 1.05);
        const d: Point3 = [
          dir[0] * 0.5 + Math.sin(a) * lean * 0.75,
          Math.max(0.12, dir[1] * 0.8),
          dir[2] * 0.5 + Math.cos(a) * lean * 0.75,
        ];
        const l = Math.hypot(...d);
        grow(to, [d[0] / l, d[1] / l, d[2] / l], length * rng.range(0.6, 0.8), r * 0.6, depth - 1);
      }
    };
    grow([0, -0.1, 0], [rng.signed() * 0.18, 1, rng.signed() * 0.18], size * 0.62, size * 0.085, 2);
  });
}

export function bush(b: LandBuilder, x: number, z: number, r: number, leaves: readonly number[]): void {
  const color = pickTone(b.rng, leaves, 0.14);
  b.blot(x + 0.1, z - 0.12, r * 1.4, r * 1.3, 0x05030c, 0.4, { core: 0.5, sides: 8 });
  b.at(x, z, b.rng.next() * TAU, () => {
    b.ball(0, 0, 0, r, r * 0.8, r, color, { around: 7, stacks: 3, half: true, pat: PAT.leaves });
  });
}

/** A palm: a leaning trunk and a crown of drooping fronds. */
export function palm(
  b: LandBuilder,
  x: number,
  z: number,
  size: number,
  leaves: readonly number[],
  trunk = 0x8a6242,
): void {
  const { rng } = b;
  b.shadow(x, z, size * 0.12, size * 0.12, size * 1.1, 0, 0.3);
  b.at(x, z, rng.next() * TAU, () => {
    const lean = rng.range(0.12, 0.42) * size;
    const h = size * rng.range(1.15, 1.5);
    let last: Point3 = [0, -0.1, 0];
    for (let i = 1; i <= 4; i++) {
      const t = i / 4;
      const next: Point3 = [lean * t * t, h * t, 0];
      b.tube(
        last,
        next,
        size * 0.075 * (1.25 - t * 0.5),
        size * 0.075 * (1.15 - t * 0.5),
        tone(trunk, 0.85 + (i % 2) * 0.2),
      );
      last = next;
    }
    const [tx, ty] = [last[0], last[1]];
    const fronds = 8;
    for (let i = 0; i < fronds; i++) {
      const a = (i / fronds) * TAU + rng.signed() * 0.2;
      const color = pickTone(rng, leaves, 0.12);
      const reach = size * rng.range(0.62, 0.82);
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      const wide = size * 0.13;
      let p: Point3 = [tx, ty, 0];
      let pw = wide * 0.4;
      for (let k = 1; k <= 3; k++) {
        const t = k / 3;
        const q: Point3 = [tx + dx * reach * t, ty + size * (0.2 * t - 0.42 * t * t), dz * reach * t];
        const qw = wide * (k === 1 ? 1 : k === 2 ? 0.85 : 0.12);
        sheet(
          b,
          [p[0] - dz * pw, p[1], p[2] + dx * pw],
          [q[0] - dz * qw, q[1], q[2] + dx * qw],
          [q[0] + dz * qw, q[1], q[2] - dx * qw],
          [p[0] + dz * pw, p[1], p[2] - dx * pw],
          color,
        );
        p = q;
        pw = qw;
      }
    }
    b.ball(tx, ty - size * 0.04, 0, size * 0.09, size * 0.08, size * 0.09, 0x6a4326, { around: 5, stacks: 3 });
  });
}

/** A thin face seen from both sides. */
export function sheet(
  b: LandBuilder,
  p: Point3,
  q: Point3,
  r: Point3,
  s: Point3,
  color: number,
  o: { pat?: number; glow?: number } = {},
): void {
  b.quad(p, q, r, s, color, o);
  b.quad(q, p, s, r, tone(color, 0.86), o);
}

// ───────────────────────────── stones ─────────────────────────────

export function boulder(b: LandBuilder, x: number, z: number, r: number, h: number, color: number, pat?: number): void {
  b.shadow(x, z, r * 0.85, r * 0.85, h * 0.8, 0, 0.42);
  b.at(x, z, b.rng.next() * TAU, () => b.rock(0, 0, 0, r, h, color, pat === undefined ? {} : { pat }));
}

/** A cluster of glowing crystals. */
export function crystals(
  b: LandBuilder,
  x: number,
  z: number,
  size: number,
  color: number,
  o: { light?: boolean; count?: number } = {},
): void {
  const { rng } = b;
  const count = o.count ?? 5;
  b.at(x, z, rng.next() * TAU, () => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + rng.signed() * 0.5;
      const out = i === 0 ? 0 : size * rng.range(0.16, 0.36);
      const h = size * (i === 0 ? 1.3 : rng.range(0.5, 0.95));
      const r = size * (i === 0 ? 0.2 : rng.range(0.1, 0.16));
      const lean = i === 0 ? 0.06 : rng.range(0.25, 0.6);
      b.inFrame(
        Math.sin(a) * out,
        -0.1,
        Math.cos(a) * out,
        a,
        () => {
          b.cyl(0, 0, 0, r * 0.8, r, h * 0.72, tone(color, 0.72 + rng.next() * 0.2), {
            sides: 5,
            flat: true,
            glow: 0.62,
            cap: false,
            ao: 0.6,
          });
          b.cyl(0, h * 0.72, 0, r, 0, h * 0.34, blend(color, 0xffffff, 0.35), {
            sides: 5,
            flat: true,
            glow: 0.8,
            ao: 0.9,
          });
        },
        1,
        lean,
      );
    }
    if (o.light !== false)
      b.lamp(0, size * 0.6, 0, color, { size: size * 2.6, strength: 0.5, reach: size * 3, pool: size * 1.9 });
  });
}

/** A tombstone: slab, cross or little obelisk, a bit crooked. */
export function tombstone(b: LandBuilder, x: number, z: number, yaw: number, stone: readonly number[], size = 1): void {
  const { rng } = b;
  const color = pickTone(rng, stone, 0.14);
  const kind = rng.next();
  b.shadow(x, z, 0.24 * size, 0.1 * size, 0.6 * size, yaw, 0.45);
  b.inFrame(
    x,
    b.ground(x, z),
    z,
    yaw,
    () => {
      if (kind < 0.55) {
        b.box(0, -0.1, 0, 0.5, 0.52, 0.14, color, { ao: 0.6 });
        b.frustum(0, 0.42, 0, 0.5, 0.14, 0.3, 0.14, 0.13, color, { ao: 1 });
        b.frustum(0, 0.55, 0, 0.3, 0.14, 0.12, 0.14, 0.05, color, { ao: 1 });
        b.box(0, -0.1, 0.02, 0.66, 0.18, 0.26, tone(color, 0.8));
      } else if (kind < 0.86) {
        b.box(0, -0.1, 0, 0.13, 0.92, 0.12, color, { ao: 0.6 });
        b.box(0, 0.46, 0, 0.5, 0.13, 0.12, color, { ao: 1 });
        b.box(0, -0.1, 0, 0.38, 0.2, 0.32, tone(color, 0.8));
      } else {
        b.box(0, -0.1, 0, 0.44, 0.26, 0.44, tone(color, 0.8));
        b.frustum(0, 0.16, 0, 0.28, 0.28, 0.17, 0.17, 0.75, color, { ao: 0.75 });
        b.frustum(0, 0.91, 0, 0.17, 0.17, 0, 0, 0.14, color, { ao: 1 });
      }
    },
    size,
    rng.signed() * 0.12,
    rng.signed() * 0.14,
  );
}

/** A stone figure on a pedestal, with folded wings when `winged`. */
export function statue(
  b: LandBuilder,
  x: number,
  z: number,
  yaw: number,
  stone: number,
  o: { size?: number; winged?: boolean } = {},
): void {
  const size = o.size ?? 1;
  b.shadow(x, z, 0.42 * size, 0.42 * size, 1.5 * size, yaw, 0.42);
  b.at(
    x,
    z,
    yaw,
    () => {
      b.box(0, -0.1, 0, 0.92, 0.3, 0.92, tone(stone, 0.86));
      b.box(0, 0.2, 0, 0.66, 0.62, 0.66, tone(stone, 0.94), { ao: 0.7 });
      b.box(0, 0.82, 0, 0.8, 0.1, 0.8, stone);
      b.cyl(0, 0.92, 0, 0.27, 0.13, 0.82, stone, { sides: 8, ao: 0.7, cap: false });
      b.ball(0, 1.72, 0, 0.19, 0.16, 0.13, stone, { around: 7, stacks: 4 });
      b.ball(0, 1.97, 0.02, 0.125, 0.14, 0.125, tone(stone, 1.08), { around: 7, stacks: 5 });
      for (const s of [-1, 1]) {
        b.tube([s * 0.17, 1.7, 0], [s * 0.06, 1.42, 0.2], 0.055, 0.045, stone, { sides: 5 });
        if (o.winged) {
          sheet(
            b,
            [s * 0.04, 1.2, -0.12],
            [s * 0.42, 1.0, -0.26],
            [s * 0.5, 1.95, -0.3],
            [s * 0.1, 1.86, -0.13],
            tone(stone, 1.05),
          );
          sheet(
            b,
            [s * 0.42, 1.0, -0.26],
            [s * 0.56, 1.1, -0.3],
            [s * 0.66, 1.8, -0.34],
            [s * 0.5, 1.95, -0.3],
            tone(stone, 0.95),
          );
        }
      }
    },
    size,
  );
}

/** Bats, crows or any small flock turning in the air. */
export function flock(
  b: LandBuilder,
  x: number,
  y: number,
  z: number,
  r: number,
  o: { count: number; color: number; way?: number; size?: number; speed?: number },
): void {
  const way = o.way ?? 1;
  const speed = o.speed ?? 0.4;
  b.rig(
    (m, t) => void m.makeRotationY(way * t * speed).setPosition(x, y + Math.sin(t * 0.7 + x) * 0.4, z),
    () => {
      for (let i = 0; i < o.count; i++) {
        const a = (i / o.count) * TAU + b.rng.signed() * 0.5;
        const k = r * b.rng.range(0.6, 1.1);
        b.inFrame(
          Math.sin(a) * k,
          b.rng.signed() * 0.7,
          Math.cos(a) * k,
          a + (way > 0 ? 0 : Math.PI),
          () => {
            b.ball(0, 0, 0, 0.13, 0.05, 0.05, o.color, { around: 5, stacks: 3 });
            for (const s of [-1, 1]) {
              sheet(b, [-0.07, 0, 0], [0.07, 0.01, 0], [0.06, 0.11, s * 0.2], [-0.06, 0.09, s * 0.2], o.color);
              sheet(
                b,
                [-0.06, 0.09, s * 0.2],
                [0.06, 0.11, s * 0.2],
                [-0.02, 0.03, s * 0.42],
                [-0.08, 0.03, s * 0.38],
                tone(o.color, 0.8),
              );
            }
          },
          o.size ?? 1,
        );
      }
    },
  );
}

// ───────────────────────────── boats ─────────────────────────────

/** The hull of a boat around the origin, its bow towards +x; the water is at y = 0. */
export function hull(
  b: LandBuilder,
  length: number,
  width: number,
  height: number,
  color: number,
  deck: number,
  trim = 0xf2e6d0,
): void {
  const n = 7;
  const half = (t: number): number =>
    (width / 2) * (t < 0.55 ? 0.8 + 0.2 * (t / 0.55) : Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2)));
  const at = (t: number): { x: number; w: number; y: number } => ({
    x: (t - 0.45) * length,
    w: half(t),
    y: height * (1 + 0.35 * t * t),
  });
  for (let i = 0; i < n; i++) {
    const p = at(i / n);
    const q = at((i + 1) / n);
    for (const side of [1, -1] as const) {
      const low = (e: typeof p): Point3 => [e.x * 0.94, -0.12, e.w * 0.66 * side];
      const mid = (e: typeof p): Point3 => [e.x, e.y * 0.72, e.w * side];
      const top = (e: typeof p): Point3 => [e.x, e.y, e.w * side];
      const faces: [Point3, Point3, Point3, Point3, number][] = [
        [low(p), low(q), mid(q), mid(p), color],
        [mid(p), mid(q), top(q), top(p), trim],
      ];
      for (const [a, c, d, e, tint] of faces) {
        if (side === 1) b.quad(a, c, d, e, tint, { foot: 0.8 });
        else b.quad(c, a, e, d, tint, { foot: 0.8 });
      }
    }
    const y = height * 0.62;
    b.quad([p.x, y, p.w * 0.94], [q.x, y, q.w * 0.94], [q.x, y, -q.w * 0.94], [p.x, y, -p.w * 0.94], deck, {
      pat: PAT.planks,
    });
    // Inside of the gunwale.
    for (const side of [1, -1] as const) {
      const a: Point3 = [p.x, y, p.w * 0.94 * side];
      const c: Point3 = [q.x, y, q.w * 0.94 * side];
      const d: Point3 = [q.x, q.y, q.w * side];
      const e: Point3 = [p.x, p.y, p.w * side];
      if (side === 1) b.quad(c, a, e, d, tone(deck, 0.8));
      else b.quad(a, c, d, e, tone(deck, 0.8));
    }
  }
  const s = at(0);
  b.quad([s.x * 0.94, -0.12, -s.w * 0.66], [s.x * 0.94, -0.12, s.w * 0.66], [s.x, s.y, s.w], [s.x, s.y, -s.w], color, {
    foot: 0.8,
  });
}

// ───────────────────────────── layout helpers ─────────────────────────────

/** Points of a smooth line through the given ones (Catmull-Rom), about `step` apart. */
export function curve(points: readonly Point2[], step = 1.2, closed = false): Point2[] {
  const out: Point2[] = [];
  const n = points.length;
  const at = (i: number): Point2 => (closed ? points[((i % n) + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const f = (a: number, c: number, d: number, e: number): number =>
        0.5 * (2 * c + (d - a) * t + (2 * a - 5 * c + 4 * d - e) * t * t + (3 * c - a - 3 * d + e) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(closed ? out[0] : points[n - 1]);
  return out;
}

function toSegment([ax, az]: Point2, [bx, bz]: Point2, x: number, z: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

/** Distance from a point to a line of points. */
export function distanceTo(points: readonly Point2[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) best = Math.min(best, toSegment(points[i - 1], points[i], x, z));
  return best;
}

/** The same for a relief, that asks at every point of the land: exact within `reach` of the line, Infinity beyond. */
export function nearTo(points: readonly Point2[], reach: number): (x: number, z: number) => number {
  const cell = (at: number): number => Math.floor(at / reach);
  const key = (i: number, j: number): number => (i + 1024) * 2048 + (j + 1024);
  const near = new Map<number, number[]>();
  for (let s = 1; s < points.length; s++) {
    const [ax, az] = points[s - 1];
    const [bx, bz] = points[s];
    for (let i = cell(Math.min(ax, bx) - reach); i <= cell(Math.max(ax, bx) + reach); i++) {
      for (let j = cell(Math.min(az, bz) - reach); j <= cell(Math.max(az, bz) + reach); j++) {
        const list = near.get(key(i, j));
        if (list) list.push(s);
        else near.set(key(i, j), [s]);
      }
    }
  }
  return (x, z) => {
    let best = Infinity;
    for (const s of near.get(key(cell(x), cell(z))) ?? [])
      best = Math.min(best, toSegment(points[s - 1], points[s], x, z));
    return best;
  };
}

/** What already stands on a land, so that the next thing finds a free spot. */
export class Plots {
  private readonly cells = new Map<number, [number, number, number][]>();

  private static key(i: number, j: number): number {
    return (i + 512) * 1024 + (j + 512);
  }

  add(x: number, z: number, r: number): void {
    const k = Plots.key(Math.floor(x / 8), Math.floor(z / 8));
    const list = this.cells.get(k);
    if (list) list.push([x, z, r]);
    else this.cells.set(k, [[x, z, r]]);
  }

  free(x: number, z: number, r: number): boolean {
    const i = Math.floor(x / 8);
    const j = Math.floor(z / 8);
    for (let a = i - 1; a <= i + 1; a++) {
      for (let c = j - 1; c <= j + 1; c++) {
        for (const [px, pz, pr] of this.cells.get(Plots.key(a, c)) ?? []) {
          if (Math.hypot(px - x, pz - z) < pr + r) return false;
        }
      }
    }
    return true;
  }

  /** Takes the spot if it is free. */
  claim(x: number, z: number, r: number): boolean {
    if (!this.free(x, z, r)) return false;
    this.add(x, z, r);
    return true;
  }
}

/**
 * Calls `place` on scattered spots of a ring around the stage: a jittered grid
 * that thins out with the distance.
 */
export function scatter(
  b: LandBuilder,
  o: { from: number; to: number; step: number; thin?: number },
  place: (x: number, z: number, distance: number) => void,
): void {
  const { rng } = b;
  const n = Math.ceil(o.to / o.step);
  for (let j = -n; j <= n; j++) {
    for (let i = -n; i <= n; i++) {
      const x = (i + rng.signed() * 0.42) * o.step;
      const z = (j + rng.signed() * 0.42) * o.step;
      const d = Math.hypot(x, z);
      if (d < o.from || d > o.to) continue;
      if (o.thin !== undefined && rng.next() < o.thin * (d / o.to)) continue;
      place(x, z, d);
    }
  }
}

// ───────────────────────────── things that travel ─────────────────────────────

/**
 * Something that travels along a line of points, following the ground: carts,
 * cars, caravans, boats, cable cars. It is modelled with its nose towards +x.
 * At the end it starts again, or comes back when `shuttle` is set.
 */
export function ride(
  b: LandBuilder,
  points: readonly Point2[],
  o: { speed: number; start?: number; lift?: number; shuttle?: boolean; height?: (x: number, z: number) => number },
  draw: () => void,
): void {
  // The way in even steps, so that a place on it is a lookup.
  const step = 0.4;
  const height = o.height ?? b.ground;
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  let left = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const l = Math.hypot(bx - ax, bz - az);
    for (; left < l; left += step) {
      const [x, z] = [ax + ((bx - ax) * left) / l, az + ((bz - az) * left) / l];
      xs.push(x);
      ys.push(height(x, z) + (o.lift ?? 0));
      zs.push(z);
    }
    left -= l;
  }
  const last = xs.length - 1;
  const start = o.start ?? 0;
  b.rig((m, t) => {
    let s = (start * last + (t * o.speed) / step) % (o.shuttle ? last * 2 : last);
    if (s < 0) s += o.shuttle ? last * 2 : last;
    const back = s > last;
    if (back) s = last * 2 - s;
    const i = Math.min(Math.floor(s), last - 1);
    const k = s - i;
    // The heading is taken over a longer stretch: no jerks at the corners.
    const [p, q] = [Math.max(0, i - 1), Math.min(last, i + 2)];
    const [dx, dy, dz] = [xs[q] - xs[p], ys[q] - ys[p], zs[q] - zs[p]];
    const flat = Math.hypot(dx, dz) || 1;
    const long = Math.hypot(flat, dy);
    const [c, n] = [dx / flat, dz / flat];
    const [cp, sp] = [flat / long, dy / long];
    m.set(
      c * cp,
      -c * sp,
      -n,
      xs[i] + (xs[i + 1] - xs[i]) * k,
      sp,
      cp,
      0,
      ys[i] + (ys[i + 1] - ys[i]) * k,
      n * cp,
      -n * sp,
      c,
      zs[i] + (zs[i + 1] - zs[i]) * k,
      0,
      0,
      0,
      1,
    );
  }, draw);
}
