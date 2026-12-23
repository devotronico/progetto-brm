/** Napoli: the bay on New Year's Eve, from the square of the Plebiscito to the castle on the rock, Vesuvius behind. */
import { TAU, smoothstep } from '../../../core/math';
import { PAT, noise2, pickTone, tone, type LandBuilder, type Point2, type Point3 } from '../builder';
import { coast } from '../coast';
import { Plots, garland, hull, lampPost, palm, ride, scatter, sheet, statue } from '../props';
import { afloat, buoy, gulls, jetty, reef, rowboat, sailboat, shimmer, trawler } from '../sea';
import type { Land } from '../types';

const LAMP = 0xffb860;
const WALLS = [0xe8b45a, 0xd88a74, 0xf0d8a0, 0xe49a86, 0xc8705a, 0xf2e2c4, 0xdca050, 0xb0b8c8] as const;
const TERRACES = [0xa8604a, 0x8a7a80, 0x9a8478] as const;
const TUFF = 0xe0b070;
const PIPERNO = 0x6a6672;
const MARBLE = 0xe6dccc;
const LAUNDRY = [0xf4f1ea, 0x8cc4f0, 0xf08aa8, 0xffd860, 0xe04848, 0x9ad07a] as const;
const BULBS = [0xffe08a, 0xff6a5a, 0x7ad0ff, 0x8affa0, 0xff8ad8] as const;
const PALMS = [0x4f8a4a, 0x5a9450] as const;

/** Height of the quay over the sea. */
const QUAY = 0.55;
const VESUVIUS = { x: 28, z: -47, r: 21, h: 14.5 } as const;
/** The centre of the great square, and the way it faces. */
const SQUARE = { x: -16.4, z: -6.6, yaw: 0.78 } as const;

function height(x: number, z: number): number {
  const c = coast(x, z);
  if (c <= 0) return 0;
  const away = Math.hypot(x - VESUVIUS.x, z - VESUVIUS.z) / VESUVIUS.r;
  const vomero = 6.4 * Math.exp(-(((x + 31) / 11) ** 2) - ((z + 21) / 13) ** 2);
  const hills = 0.8 + vomero + 2.6 * noise2(x * 0.06 + 4, z * 0.06);
  let y = QUAY + hills * smoothstep(8.5, 25, c) * smoothstep(0.75, 1.35, away);
  if (away < 1) {
    y += VESUVIUS.h * (1 - away) ** 1.7;
    const inner = away * VESUVIUS.r;
    if (inner < 2) y -= (2 - inner) * 1.2;
  }
  return y;
}

/** The points at a given distance from the shore, from one end of the bay to the other. */
function along(level: number): Point2[] {
  const points: Point2[] = [];
  for (let i = 0; i <= 240; i++) {
    const a = -3.75 + (i / 240) * 4.35;
    const place = (t: number): Point2 => [10 + (t * Math.cos(a)) / 0.9, 14 + t * Math.sin(a)];
    let [near, far] = [8, 110];
    if (coast(...place(far)) < level) continue;
    for (let k = 0; k < 22; k++) {
      const mid = (near + far) / 2;
      if (coast(...place(mid)) < level) near = mid;
      else far = mid;
    }
    points.push(place(near));
  }
  return points;
}

/** Visits places along a line at the given distances from each other, with the heading that faces the sea. */
function along2(
  points: readonly Point2[],
  next: () => number,
  visit: (x: number, z: number, yaw: number) => void,
): void {
  let left = next();
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const l = Math.hypot(bx - ax, bz - az);
    while (left < l) {
      const k = left / l;
      visit(ax + (bx - ax) * k, az + (bz - az) * k, Math.atan2(-(bz - az), bx - ax));
      left += next();
    }
    left -= l;
  }
}

/** A block of flats: shops at its foot, shutters and balconies, a terrace with washing on top. */
function palazzo(
  b: LandBuilder,
  x: number,
  z: number,
  yaw: number,
  w: number,
  d: number,
  h: number,
  near: boolean,
): void {
  const { rng } = b;
  const wall = pickTone(rng, WALLS);
  if (near) b.shadow(x, z, w / 2, d / 2, h * 0.75, yaw);
  b.at(x, z, yaw, () => {
    b.box(0, -1.6, 0, w, 2.3, d, tone(wall, 0.66), { pat: PAT.bricks, ao: 0.6 });
    b.box(0, 0.7, 0, w, h - 0.7, d, wall, { pat: PAT.shutters, glow: rng.next(), ao: 0.86 });
    b.box(0, h, 0, w + 0.2, 0.13, d + 0.2, tone(wall, 1.2), { top: pickTone(rng, TERRACES) });
    if (!near) return;
    for (const s of [-1, 1]) b.box(0, h + 0.13, s * (d / 2), w, 0.16, 0.08, tone(wall, 1.1));
    // Shops, lit until late, some under an awning.
    const shops = Math.max(1, Math.round(w / 1.05));
    for (let i = 0; i < shops; i++) {
      const sx = ((i + 0.5) / shops - 0.5) * w;
      const lit = rng.next() < 0.7;
      b.box(sx, 0, d / 2 + 0.02, 0.6, 0.52, 0.04, lit ? pickTone(rng, [0xffc070, 0xffe0a0, 0xff9a60]) : 0x2a2230, {
        glow: lit ? 0.95 : 0,
      });
      if (rng.next() < 0.45) {
        const c = rng.pick([0xc84040, 0x3a7a5a, 0x3a6aa8, 0xe0a040]);
        b.quad(
          [sx - 0.4, 0.5, d / 2 + 0.42],
          [sx + 0.4, 0.5, d / 2 + 0.42],
          [sx + 0.4, 0.68, d / 2 + 0.02],
          [sx - 0.4, 0.68, d / 2 + 0.02],
          c,
          { pat: PAT.stripes },
        );
      }
    }
    if (rng.next() < 0.6)
      b.lamp(rng.signed() * w * 0.3, 0.4, d / 2 + 0.5, LAMP, { size: 1.5, strength: 0.4, reach: 2.6, pool: 1.5 });
    for (let y = 1.34; y < h - 0.5; y += 0.78) {
      if (rng.next() < 0.45) continue;
      const bx = rng.signed() * (w / 2 - 0.6);
      b.box(bx, y - 0.02, d / 2 + 0.12, 0.78, 0.05, 0.26, 0x3a3440);
      b.box(bx, y + 0.03, d / 2 + 0.24, 0.78, 0.2, 0.025, 0x2a2834);
      if (rng.next() < 0.5)
        b.ball(bx + 0.2, y + 0.1, d / 2 + 0.16, 0.12, 0.1, 0.08, 0x5a9450, { around: 5, stacks: 3 });
    }
    // On the terrace: the stair hut, a tank, chairs, washing.
    b.box(-w * 0.26, h + 0.13, -d * 0.18, 0.8, 0.62, 0.8, tone(wall, 0.92), { top: 0xa8604a });
    if (rng.next() < 0.5) b.cyl(w * 0.3, h + 0.13, -d * 0.2, 0.24, 0.24, 0.42, 0xb8c0cc, { sides: 8 });
    if (rng.next() < 0.6) {
      const [x0, x1, wz] = [-w * 0.05, w * 0.42, d * 0.16];
      for (const px of [x0, x1]) b.tube([px, h + 0.13, wz], [px, h + 0.8, wz], 0.025, 0.025, 0x5a4a50, { sides: 3 });
      b.tube([x0, h + 0.78, wz], [x1, h + 0.78, wz], 0.012, 0.012, 0xe8e0e8, { sides: 3 });
      for (let px = x0 + 0.16; px < x1 - 0.1; px += 0.26) {
        const drop = rng.range(0.24, 0.42);
        sheet(
          b,
          [px - 0.1, h + 0.77 - drop, wz + 0.03],
          [px + 0.1, h + 0.77 - drop, wz + 0.03],
          [px + 0.1, h + 0.77, wz],
          [px - 0.1, h + 0.77, wz],
          rng.pick(LAUNDRY),
        );
      }
    }
  });
}

/** Battlements along the edges of a w x d top at height y. */
function battlements(b: LandBuilder, x: number, y: number, z: number, w: number, d: number, color: number): void {
  const row = (n: number, place: (t: number) => Point2): void => {
    for (let i = 0; i < n; i++) {
      const [px, pz] = place((i + 0.5) / n - 0.5);
      b.box(x + px, y, z + pz, 0.2, 0.2, 0.2, color, { ao: 0.9 });
    }
  };
  for (const s of [-1, 1]) {
    row(Math.round(w / 0.4), (t) => [t * w, (s * (d - 0.2)) / 2]);
    row(Math.round(d / 0.4), (t) => [(s * (w - 0.2)) / 2, t * d]);
  }
}

/** The basilica with its dome and the two arms of columns that embrace the square. */
function plebiscito(b: LandBuilder): void {
  const { rng } = b;
  const { x, z, yaw } = SQUARE;
  const size = 0.78;
  const flat = b.ground;
  b.blot(x, z, 4.2, 4.2, 0x9a8e94, 1, { core: 0.94, sides: 34, pat: PAT.cobbles, lift: 0.03 });
  for (const r of [1.3, 2.5, 3.6]) {
    b.road(
      Array.from({ length: 33 }, (_, i): Point2 => [
        x + Math.sin((i / 32) * TAU) * r,
        z + Math.cos((i / 32) * TAU) * r,
      ]),
      0.1,
      0xe8dcd0,
      { soft: 0.04, lift: 0.05, closed: true },
    );
  }
  b.ground = () => 0;
  b.inFrame(
    x,
    QUAY,
    z,
    yaw,
    () => {
      const stone = MARBLE;
      // The colonnade.
      const ring = (a: number, r: number, y: number): Point3 => [Math.sin(a) * r, y, Math.cos(a) * r];
      for (const s of [-1, 1]) {
        const [from, to] = [1.42, 2.78];
        const n = 15;
        for (let i = 0; i <= n; i++) {
          const a = s * (from + ((to - from) * i) / n);
          const [px, , pz] = ring(a, 5.05, 0);
          b.cyl(px, 0.12, pz, 0.13, 0.11, 1.4, stone, { sides: 7, ao: 0.7, cap: false });
          if (i === n) break;
          const c = s * (from + ((to - from) * (i + 1)) / n);
          const [p, q] = s > 0 ? [a, c] : [c, a];
          b.quad(ring(p, 4.86, 1.52), ring(p, 6.2, 1.52), ring(q, 6.2, 1.52), ring(q, 4.86, 1.52), 0, {});
          b.quad(ring(p, 4.86, 1.84), ring(p, 6.2, 1.84), ring(q, 6.2, 1.84), ring(q, 4.86, 1.84), 0x9a8890);
          b.quad(ring(q, 4.86, 1.52), ring(p, 4.86, 1.52), ring(p, 4.86, 1.84), ring(q, 4.86, 1.84), tone(stone, 1.06));
          b.quad(ring(p, 6.2, -0.4), ring(q, 6.2, -0.4), ring(q, 6.2, 1.84), ring(p, 6.2, 1.84), tone(stone, 0.9), {
            pat: PAT.bricks,
          });
          b.quad(ring(q, 5.9, 0.1), ring(p, 5.9, 0.1), ring(p, 5.9, 1.52), ring(q, 5.9, 1.52), 0xffb868, {
            glow: 0.55,
          });
          if (i % 4 === 2)
            b.lamp(...ring((a + c) / 2, 5.3, 0.7), LAMP, { size: 1.6, strength: 0.34, reach: 3, pool: 0 });
        }
      }
      // The church: porch, pediment, the great dome between two small ones.
      b.box(0, -0.4, -6.1, 4.6, 0.62, 3.4, tone(stone, 0.8));
      b.box(0, 0.22, -6.4, 4.1, 2.1, 2.6, stone, { pat: PAT.bricks, ao: 0.7 });
      for (let i = 0; i < 6; i++)
        b.cyl(-1.5 + i * 0.6, 0.22, -4.75, 0.17, 0.14, 1.75, tone(stone, 1.1), { sides: 8, ao: 0.7, cap: false });
      for (const px of [-0.9, 0, 0.9]) b.box(px, 0.22, -5.06, 0.42, 1.1, 0.06, 0xffb868, { glow: 0.9 });
      b.box(0, 1.97, -4.9, 3.8, 0.34, 0.9, tone(stone, 1.06));
      b.inFrame(0, 2.31, -5.2, Math.PI / 2, () =>
        b.gable(0, 0, 0, 1.5, 3.7, 0.72, 0xa89498, { wall: tone(stone, 1.1), over: 0.06, pat: PAT.plain }),
      );
      const dome = (px: number, pz: number, r: number, y: number): void => {
        b.cyl(px, y, pz, r * 1.02, r * 0.98, r * 0.62, tone(stone, 1.04), {
          sides: 14,
          pat: PAT.windows,
          glow: 0.4,
          cell: [r * 0.45, r * 0.62],
        });
        b.cyl(px, y + r * 0.62, pz, r * 1.12, r * 1.12, 0.1, tone(stone, 1.15), { sides: 14 });
        b.ball(px, y + r * 0.7, pz, r, r * 0.92, r, 0x8fa8a4, {
          half: true,
          around: 16,
          stacks: 5,
          pat: PAT.tiles,
          ao: 0.72,
        });
        b.cyl(px, y + r * 1.58, pz, r * 0.2, r * 0.18, r * 0.36, stone, { sides: 8 });
        b.cyl(px, y + r * 1.94, pz, r * 0.22, 0, r * 0.28, 0x8fa8a4, { sides: 8 });
      };
      dome(0, -6.6, 1.5, 2.3);
      for (const s of [-1, 1]) dome(s * 2.35, -5.7, 0.7, 1.9);
      b.lamp(0, 1, -3.9, LAMP, { size: 3, strength: 0.42, reach: 4.4, pool: 0 });
      // Two bronze riders, and the crowd that waits for midnight.
      for (const s of [-1, 1]) {
        b.box(s * 1.7, 0, -1.3, 0.8, 0.7, 1.1, tone(stone, 0.9));
        b.ball(s * 1.7, 1.12, -1.3, 0.2, 0.22, 0.44, 0x4a6a62, { around: 6, stacks: 4 });
        for (const [lx, lz] of [
          [-0.1, -0.3],
          [0.1, -0.3],
          [-0.1, 0.3],
          [0.1, 0.3],
        ] as const)
          b.tube([s * 1.7 + lx, 0.7, -1.3 + lz], [s * 1.7 + lx, 1.05, -1.3 + lz], 0.04, 0.05, 0x4a6a62, { sides: 4 });
        b.tube([s * 1.7, 1.2, -0.96], [s * 1.7, 1.56, -0.74], 0.1, 0.08, 0x4a6a62, { sides: 5 });
        b.cyl(s * 1.7, 1.28, -1.36, 0.12, 0.09, 0.42, 0x4a6a62, { sides: 6 });
        b.ball(s * 1.7, 1.8, -1.36, 0.09, 0.1, 0.09, 0x4a6a62, { around: 6, stacks: 4 });
      }
      for (let i = 0; i < 46; i++) {
        const a = rng.next() * TAU;
        const r = Math.sqrt(rng.next()) * 3.6;
        const [px, pz] = [Math.sin(a) * r, 0.9 + Math.cos(a) * r * 0.8];
        if (Math.abs(px) < 0.9 && Math.abs(pz) < 0.9) continue;
        b.cyl(px, 0, pz, 0.11, 0.07, 0.3, pickTone(rng, [0xc84a4a, 0x3a5ab8, 0xe8c070, 0x5a8a5a, 0x8a4ab0, 0xe8e0e8]), {
          sides: 5,
        });
        b.ball(px, 0.37, pz, 0.075, 0.08, 0.075, 0xe8b890, { around: 5, stacks: 3 });
      }
      // The tree of lights in the middle, with its strings of bulbs.
      b.cyl(0, 0, 0, 0.62, 0, 2.5, 0x3a7a4a, { sides: 10, pat: PAT.leaves });
      for (let i = 0; i < 34; i++) {
        const t = i / 34;
        const r = 0.62 * (1 - t) + 0.03;
        const c = BULBS[i % BULBS.length];
        b.ball(Math.sin(i * 2.4) * r, 2.45 * t, Math.cos(i * 2.4) * r, 0.055, 0.055, 0.055, c, {
          around: 4,
          stacks: 3,
          glow: 1,
        });
      }
      b.ball(0, 2.6, 0, 0.14, 0.14, 0.14, 0xffe890, { around: 6, stacks: 4, glow: 1 });
      b.lamp(0, 2.6, 0, 0xffe090, { size: 3.4, strength: 0.7, reach: 3 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.3;
        garland(b, [0, 2.4, 0], [Math.sin(a) * 3.5, 1.3, Math.cos(a) * 3.5], 0.42, BULBS, 0.5);
        b.tube(
          [Math.sin(a) * 3.5, 0, Math.cos(a) * 3.5],
          [Math.sin(a) * 3.5, 1.35, Math.cos(a) * 3.5],
          0.04,
          0.03,
          0x3a3440,
          { sides: 4 },
        );
      }
    },
    size,
  );
  b.ground = flat;
  b.blot(x, z, 3.6, 3.6, LAMP, 0.26, { add: true, lift: 0.07, sides: 20 });
}

/** The castle on its rock in the sea, tied to the shore by a bridge, with the fishermen's harbour at its foot. */
function castleOnTheRock(b: LandBuilder, x: number, z: number): void {
  const { rng } = b;
  b.blot(x, z, 4.2, 5.5, 0xd8ecff, 0.38, { core: 0.74, sides: 28, wobble: 0.06 });
  b.blot(x, z, 3.7, 4.9, 0x10304e, 0.9, { core: 0.8, sides: 26, wobble: 0.06 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    b.rock(x + Math.sin(a) * 2.6, -0.3, z + Math.cos(a) * 3.7, rng.range(0.6, 0.95), rng.range(0.6, 1.1), 0x9a7a68);
  }
  b.inFrame(x, 0, z, -0.12, () => {
    b.cyl(0, -0.3, 0, 2.9, 2.7, 1, 0x9a7a68, { sides: 9, flat: true, pat: PAT.rock });
    const block = (px: number, y: number, pz: number, w: number, d: number, h: number, k = 1): void => {
      b.frustum(px, y, pz, w, d, w * 0.95, d * 0.96, h, tone(TUFF, k), {
        pat: PAT.bricks,
        ao: 0.62,
        top: tone(TUFF, k * 0.8),
        topPat: PAT.cobbles,
      });
      battlements(b, px, y + h, pz, w * 0.95, d * 0.96, tone(TUFF, k * 1.08));
    };
    block(0, 0.4, 0.1, 4, 5.9, 1.7);
    block(-0.2, 2.1, -1.3, 2.9, 2.7, 1.15, 0.94);
    block(1, 2.1, 1.2, 1.5, 2, 0.62, 1.04);
    block(-0.9, 3.25, -1.8, 1.2, 1.2, 0.72, 1.02);
    b.cyl(-1.7, 0.3, 2.7, 1.05, 0.95, 1.95, tone(TUFF, 0.98), {
      sides: 12,
      pat: PAT.bricks,
      ao: 0.62,
      top: tone(TUFF, 0.8),
    });
    for (let i = 0; i < 9; i++)
      b.box(
        -1.7 + Math.sin((i / 9) * TAU) * 0.84,
        2.25,
        2.7 + Math.cos((i / 9) * TAU) * 0.84,
        0.2,
        0.2,
        0.2,
        tone(TUFF, 1.06),
      );
    // A few lit windows, the flag, the lamps on the terraces.
    for (const [px, y, pz] of [
      [-1.98, 1.2, 1],
      [-1.98, 1.2, -0.4],
      [-1.98, 1.2, -1.8],
    ] as const)
      b.box(px, y, pz, 0.08, 0.34, 0.2, 0xffc070, { glow: 1 });
    for (const px of [-0.2, 0.6, 1.3]) b.box(px, 1.2, 3.02, 0.2, 0.34, 0.08, 0xffc070, { glow: 1 });
    for (const px of [-0.9, 0.3]) b.box(px, 2.5, 0.06, 0.18, 0.3, 0.06, 0xffc070, { glow: 1 });
    b.tube([-0.9, 3.9, -1.8], [-0.9, 5, -1.8], 0.03, 0.02, 0x4a4450, { sides: 4 });
    sheet(b, [-0.9, 4.62, -1.8], [-0.3, 4.58, -1.7], [-0.3, 4.9, -1.7], [-0.9, 4.95, -1.8], 0xd84040);
    for (const [px, y, pz] of [
      [1.2, 2.1, -0.9],
      [-1.4, 2.1, 0.6],
      [0.6, 2.1, 2.5],
    ] as const) {
      b.cyl(px, y, pz, 0.03, 0.03, 0.7, 0x3a3440, { sides: 4 });
      b.ball(px, y + 0.76, pz, 0.1, 0.1, 0.1, LAMP, { around: 5, stacks: 3, glow: 1 });
      b.lamp(px, y + 0.76, pz, LAMP, { size: 1.6, strength: 0.7, reach: 2.6 });
    }
    // Floodlights at the foot of the walls.
    for (const [px, pz] of [
      [-2.7, 1.6],
      [-2.7, -0.4],
      [-2.7, -2.4],
      [-0.4, 3.9],
      [1.4, 3.9],
      [2.8, 0.4],
      [2.8, -2.2],
    ] as const) {
      b.lamp(px, 0.7, pz, 0xffa848, { size: 1.5, strength: 0.32, reach: 3.2 });
    }
    // The fishermen's houses under the walls.
    for (const [px, pz, c] of [
      [-2.5, 0.9, 0xe49a86],
      [-2.55, -0.2, 0xf0d8a0],
      [-2.5, -1.3, 0xc8705a],
    ] as const) {
      b.box(px, 0.5, pz, 0.7, 0.85, 0.95, c, { pat: PAT.windows, glow: rng.next(), cell: [0.48, 0.85], top: 0xa8604a });
    }
  });
  shimmer(b, x - 1.6, z + 5, LAMP, 1.6, 0.4);
  shimmer(b, x - 3.6, z + 1, LAMP, 1.3, 0.34);
}

function bridge(b: LandBuilder, from: Point2, to: Point2): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const yaw = -Math.atan2(to[1] - from[1], to[0] - from[0]);
  b.inFrame((from[0] + to[0]) / 2, 0, (from[1] + to[1]) / 2, yaw, () => {
    const spans = Math.max(2, Math.round(length / 1.5));
    b.box(0, QUAY - 0.1, 0, length, 0.22, 1, PIPERNO, { top: 0x9a929a, topPat: PAT.cobbles });
    for (const s of [-1, 1]) b.box(0, QUAY + 0.12, s * 0.46, length, 0.22, 0.09, tone(PIPERNO, 1.3));
    for (let i = 0; i <= spans; i++)
      b.box((i / spans - 0.5) * length, -0.4, 0, 0.42, 0.9, 1.06, tone(PIPERNO, 0.9), { pat: PAT.bricks });
  });
}

/** The old castle by the harbour: five round towers and the white arch between two of them. */
function maschioAngioino(b: LandBuilder, x: number, z: number, yaw: number): void {
  const lava = 0x6a625e;
  b.shadow(x, z, 3.2, 2.7, 2.6, yaw);
  b.at(x, z, yaw, () => {
    b.box(0, -0.8, 0, 5, 2.9, 4, 0x9a8468, { pat: PAT.windows, glow: 0.6, cell: [1.2, 1.4], top: 0x7a6a60 });
    battlements(b, 0, 2.1, 0, 5, 4, 0xa89070);
    b.box(0, 2.11, 0, 3, 0.02, 2, 0x4a4450);
    for (const [px, pz, k] of [
      [-2.5, 2, 1],
      [2.5, 2, 1],
      [-2.5, -2, 0.96],
      [2.5, -2, 0.98],
      [-0.55, 2.1, 0.94],
    ] as const) {
      b.cyl(px, -0.8, pz, 0.98, 0.82, 1.4, tone(lava, 0.9), { sides: 12, pat: PAT.bricks });
      b.cyl(px, 0.6, pz, 0.82, 0.8, 2.3 * k, tone(lava, k), { sides: 12, pat: PAT.bricks, ao: 0.9 });
      b.cyl(px, 0.6 + 2.3 * k, pz, 0.94, 0.94, 0.26, tone(lava, 1.15), { sides: 12 });
      for (let i = 0; i < 8; i++)
        b.box(
          px + Math.sin((i / 8) * TAU) * 0.82,
          0.86 + 2.3 * k,
          pz + Math.cos((i / 8) * TAU) * 0.82,
          0.2,
          0.2,
          0.2,
          tone(lava, 1.2),
        );
      b.lamp(px, 0.2, pz + 1.3, 0xffa858, { size: 1.3, strength: 0.3, reach: 2.6 });
    }
    b.box(0.98, -0.4, 2.12, 0.9, 2.6, 0.2, 0xf4eee4, { ao: 0.8 });
    b.box(0.98, -0.4, 2.23, 0.42, 1.1, 0.04, 0xffb868, { glow: 0.8 });
    b.box(0.98, 2.2, 2.12, 1.1, 0.16, 0.3, 0xffffff);
  });
}

/** A little church with a majolica dome, as there are on every corner. */
function church(b: LandBuilder, x: number, z: number, yaw: number): void {
  const wall = pickTone(b.rng, [0xf2e2c4, 0xf0d8a0, 0xe8c8b0]);
  b.shadow(x, z, 1.2, 1.7, 3, yaw);
  b.at(x, z, yaw, () => {
    b.box(0, -1.4, 0, 2.2, 3.4, 3.2, wall, { pat: PAT.windows, glow: 0.3, cell: [1.1, 1.8], ao: 0.6 });
    b.box(0, 2, 1.55, 2.3, 0.7, 0.14, tone(wall, 1.12));
    b.frustum(0, 2.7, 1.55, 2, 0.14, 0.2, 0.12, 0.5, tone(wall, 1.12));
    b.box(0, 0, 1.64, 0.6, 1, 0.06, 0xffb868, { glow: 0.8 });
    b.cyl(0, 2, -0.3, 0.9, 0.86, 0.7, tone(wall, 1.05), { sides: 10, pat: PAT.windows, glow: 0.2, cell: [0.56, 0.7] });
    b.ball(0, 2.7, -0.3, 0.95, 0.95, 0.95, pickTone(b.rng, [0x4f9a6a, 0xd8b040, 0x4a8aa8]), {
      half: true,
      around: 12,
      stacks: 4,
      pat: PAT.tiles,
    });
    b.cyl(0, 3.6, -0.3, 0.16, 0.12, 0.36, wall, { sides: 6 });
    b.box(0, 3.95, -0.3, 0.05, 0.34, 0.05, 0xf2c14e);
    b.box(0, 4.1, -0.3, 0.2, 0.05, 0.05, 0xf2c14e);
    b.lamp(0, 0.6, 2.1, LAMP, { size: 1.6, strength: 0.5, reach: 2.8, pool: 1.6 });
  });
}

/** The fortress on the hill and the white charterhouse below it. */
function hilltop(b: LandBuilder, x: number, z: number): void {
  b.at(x, z, 0.4, () => {
    b.cyl(0, -1.5, 0, 4, 3.5, 3.2, tone(TUFF, 0.9), {
      sides: 6,
      flat: true,
      pat: PAT.bricks,
      top: tone(TUFF, 0.7),
      ao: 0.6,
    });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU;
      b.box(Math.sin(a) * 3.1, 1.7, Math.cos(a) * 3.1, 0.3, 0.26, 0.3, TUFF);
    }
    b.box(0, 1.7, 0, 2.6, 0.8, 1.6, 0xe8c890, { pat: PAT.windows, glow: 0.5, top: 0xa8604a });
    b.tube([1.6, 1.7, 0], [1.6, 3.6, 0], 0.05, 0.03, 0x4a4450, { sides: 4 });
    for (let i = 0; i < 6; i++)
      b.lamp(Math.sin((i / 6) * TAU) * 4.4, 0, Math.cos((i / 6) * TAU) * 4.4, 0xffa848, {
        size: 2,
        strength: 0.35,
        reach: 4.6,
      });
    b.box(4.4, -2.4, 3.2, 6.4, 3.2, 1.9, 0xf4ece0, { pat: PAT.windows, glow: 0.7, top: 0xa8604a });
    b.box(6.6, -2.4, 1.2, 1.6, 3.4, 3, 0xf4ece0, { pat: PAT.windows, glow: 0.2, top: 0xa8604a });
  });
}

function ferry(b: LandBuilder): void {
  for (const s of [-1, 1])
    b.glass(
      [-1.6, 0.04, s * 0.3],
      [-5.6, 0.04, s * 1.5],
      [-5.6, 0.04, s * 1.1],
      [-1.6, 0.04, s * 0.05],
      0xd8ecff,
      [0.4, 0, 0, 0.5],
    );
  b.blot(0, 0, 2.3, 1, 0x04101e, 0.5, { core: 0.6, sides: 14 });
  hull(b, 4.2, 1.35, 0.62, 0xf0f4fa, 0xb8c0cc, 0x3a6ab8);
  b.box(-0.3, 0.5, 0, 2.7, 0.42, 1.05, 0xffffff, { pat: PAT.windows, glow: 0.33, cell: [0.3, 0.42] });
  b.box(-0.5, 0.92, 0, 2, 0.38, 0.86, 0xffffff, { pat: PAT.windows, glow: 0.71, cell: [0.3, 0.38] });
  b.box(0.4, 1.3, 0, 0.5, 0.3, 0.7, 0xdfe8f4);
  b.cyl(-1, 1.3, 0, 0.2, 0.18, 0.5, 0x3a6ab8, { sides: 9, top: 0x20283a });
  for (let i = 0; i < 9; i++)
    b.ball(-1.9 + i * 0.44, 1.55 - Math.abs(i - 4) * 0.1, 0, 0.05, 0.05, 0.05, BULBS[i % 5], {
      around: 4,
      stacks: 3,
      glow: 1,
    });
  b.lamp(1.7, 0.8, 0, 0xfff0c8, { size: 1.8, strength: 0.7 });
  b.lamp(-0.4, 1, 0, LAMP, { size: 4, strength: 0.4 });
}

function car(b: LandBuilder, tint: number): void {
  b.blot(0, 0, 0.62, 0.36, 0x05030c, 0.5, { core: 0.6, sides: 8 });
  b.box(0, 0.08, 0, 0.94, 0.2, 0.44, tint, { ao: 0.8 });
  b.frustum(-0.05, 0.28, 0, 0.6, 0.42, 0.4, 0.34, 0.18, 0x2a2440, { top: tint });
  b.lamp(0.5, 0.2, 0, 0xfff0c8, { size: 0.8, strength: 0.7 });
  b.lamp(-0.5, 0.2, 0, 0xff4a3a, { size: 0.6, strength: 0.6 });
  b.blot(1.2, 0, 0.9, 0.42, 0xffe2a8, 0.34, { add: true, sides: 10 });
}

export const NAPOLI: Land = {
  look: {
    depth: 7,
    around: [21, 17],
    veil: 0.1,
    key: [0xffd8b8, 0.52],
    sky: [0x7c88e0, 0.55],
    bounce: [0x5a4a80, 0.5],
    back: [0xff9a6a, 0.36],
    haze: [32, 112],
    window: [0xffb454, 1.25],
    lit: 0.6,
    shutter: 0x3f7a5c,
    lampGain: 2,
  },
  build(b) {
    const { rng } = b;
    const taken = new Plots();
    const shore = along(0);

    // The relief: quay, hills, volcano. It stays under water up to the edge that the quay hides.
    b.ground = (x, z) => (coast(x, z) < 2 ? -0.6 : height(x, z));
    b.terrain(104, 96, (x, z, y) => {
      const away = Math.hypot(x - VESUVIUS.x, z - VESUVIUS.z) / VESUVIUS.r;
      if (away < 0.99 && y > 1.4) {
        const k = noise2(x * 0.3, z * 0.3);
        if (away > 0.62) return [tone(0x4a6048, 0.8 + k * 0.4), PAT.leaves];
        return [tone(0x6a5262, 0.8 + k * 0.4), PAT.rock];
      }
      return coast(x, z) < 9
        ? [0x7a727c, PAT.cobbles]
        : [tone(0x5c6450, 0.85 + noise2(x * 0.4, z * 0.4) * 0.3), PAT.grass];
    });
    b.ground = height;

    // The quay: wall, pavement, road, rail, lamps, palms.
    const inner = along(4);
    const n = Math.min(shore.length, inner.length);
    for (let i = 1; i < n; i++) {
      const [ax, az] = shore[i - 1];
      const [bx, bz] = shore[i];
      if (Math.hypot(bx - ax, bz - az) > 6) continue;
      b.quad([ax, -0.3, az], [bx, -0.3, bz], [bx, QUAY, bz], [ax, QUAY, az], PIPERNO, { pat: PAT.bricks, foot: 0.6 });
      b.quad(
        [ax, QUAY, az],
        [bx, QUAY, bz],
        [inner[i][0], QUAY, inner[i][1]],
        [inner[i - 1][0], QUAY, inner[i - 1][1]],
        0x8c8692,
        { pat: PAT.cobbles },
      );
    }
    b.road(along(3.1), 1.5, 0x3c3846, { soft: 0.1 });
    for (const lane of [2.3, 3.9]) b.road(along(lane), 0.12, 0xd8d0d8, { soft: 0.04, lift: 0.05 });
    b.road(along(0.16), 0.3, 0xd8d0cc, { soft: 0.02, lift: 0.05 });
    const close = (x: number, z: number, r = 46): boolean => Math.hypot(x, z) < r;
    along2(
      along(0.16),
      () => 0.62,
      (x, z) => {
        if (close(x, z, 34)) b.box(x, QUAY, z, 0.16, 0.34, 0.16, 0xd8d0cc);
      },
    );
    along2(
      along(0.75),
      () => 3.4,
      (x, z) => {
        if (!close(x, z, 62)) return;
        lampPost(b, x, z, 1.35, 0x2c3440, LAMP, { pool: 1.9 });
        shimmer(b, x + (z < -4 ? 0 : 0.6), z + 1.6, LAMP, 1.3, 0.36);
      },
    );
    along2(
      along(1.55),
      () => rng.range(3.4, 5),
      (x, z) => {
        if (close(x, z) && Math.hypot(x - SQUARE.x, z - SQUARE.z) > 4) palm(b, x, z, rng.range(1.7, 2.3), PALMS);
      },
    );
    const promenade = along(2.75);
    const wayBack = along(3.5).reverse();
    for (let i = 0; i < 3; i++) {
      ride(b, promenade, { speed: 2.3 + i * 0.3, start: 0.2 + i * 0.3 }, () =>
        car(b, [0xd84a4a, 0xf0e8e0, 0x4a8ad0][i]),
      );
      ride(b, wayBack, { speed: 2.1 + i * 0.4, start: 0.1 + i * 0.33 }, () =>
        car(b, [0xf2c14e, 0x5aa87a, 0xe8e8f0][i]),
      );
    }

    // Landmarks first: the city grows around them.
    const keep = (x: number, z: number, r: number): void => {
      for (let a = 0; a < TAU; a += 0.5)
        for (const k of [0, 0.5, 1]) taken.add(x + Math.sin(a) * r * k, z + Math.cos(a) * r * k, 1);
    };
    plebiscito(b);
    keep(SQUARE.x - 1.5, SQUARE.z - 1.5, 5.6);
    castleOnTheRock(b, 18.6, -4.4);
    bridge(b, [18.4, -7.6], [18.6, -13.6]);
    maschioAngioino(b, 1.5, -19.2, 0.06);
    keep(1.5, -19.2, 3.4);
    hilltop(b, -31, -21);
    keep(-31, -21, 5);
    keep(-27, -19.5, 3);
    for (const [x, z, yaw] of [
      [-23.5, -3.5, 1.1],
      [13, -20, -0.2],
      [-12.5, -19.5, 0.5],
      [29, -19, -0.4],
      [-34, 2, 1.3],
    ] as const) {
      church(b, x, z, yaw);
      keep(x, z, 1.9);
    }

    // The city, row above row.
    for (let row = 0; row < 11; row++) {
      const level = 6.3 + row * 3.9;
      along2(
        along(level),
        () => rng.range(2.7, 3.5),
        (x, z, yaw) => {
          const d = Math.hypot(x, z);
          const far = d > 48;
          if (d > 98 || (far && rng.next() < 0.45) || rng.next() < 0.05 + row * 0.03) return;
          if (Math.hypot(x - VESUVIUS.x, z - VESUVIUS.z) < VESUVIUS.r * 0.86) return;
          const w = rng.range(2.3, 3.1);
          if (!taken.claim(x, z, 1.3)) return;
          palazzo(b, x, z, yaw + rng.signed() * 0.06, w, rng.range(2.2, 2.7), rng.range(2.6, 4.4), !far);
        },
      );
      if (row < 6) {
        along2(
          along(level + 1.95),
          () => rng.range(4.5, 7),
          (x, z) => {
            if (close(x, z, 52)) lampPost(b, x, z, 1.2, 0x2c3440, LAMP, { pool: 2, reach: 3 });
          },
        );
      }
    }
    scatter(b, { from: 14, to: 92, step: 3.4 }, (x, z) => {
      const c = coast(x, z);
      if (c < 9 || !taken.claim(x, z, 0.8)) return;
      if (rng.next() < 0.4) palm(b, x, z, rng.range(1.4, 2), PALMS);
      else
        b.ball(x, height(x, z) + 0.7, z, 0.8, 0.9, 0.8, pickTone(rng, [0x4a6a4a, 0x567a4e]), {
          around: 7,
          stacks: 5,
          pat: PAT.leaves,
        });
    });

    // Vesuvius: embers in the crater, smoke, the lights of the towns at its foot.
    const rim = VESUVIUS.h + QUAY - 0.6;
    b.disc(VESUVIUS.x, rim - 1.6, VESUVIUS.z, 1.5, 1.5, 0xff5a28, { sides: 10, glow: 1 });
    b.lamp(VESUVIUS.x, rim, VESUVIUS.z, 0xff5a30, { size: 9, strength: 0.62, reach: 5 });
    b.smoke(VESUVIUS.x, rim, VESUVIUS.z, 0x8a7a98, { size: 6.5, rise: 11, puffs: 9, strength: 0.34 });
    for (let i = 0; i < 90; i++) {
      const a = rng.next() * TAU;
      const r = VESUVIUS.r * rng.range(0.66, 1.05);
      const [x, z] = [VESUVIUS.x + Math.sin(a) * r, VESUVIUS.z + Math.cos(a) * r];
      if (coast(x, z) < 6) continue;
      b.at(x, z, a, () =>
        b.box(0, -0.6, 0, 1.3, 1.6, 1.2, pickTone(rng, WALLS), { pat: PAT.windows, glow: rng.next(), top: 0xa8604a }),
      );
      if (i % 3 === 0) b.lamp(x, height(x, z) + 1, z + 0.8, LAMP, { size: 1.6, strength: 0.6 });
    }

    // On the water.
    jetty(b, [-20.4, 0, 2.2], [-15.6, 0, 3.6], 0.9);
    b.inFrame(0, 0.68, 0, 0, () => {
      lampPost(b, -15.9, 3.2, 1.2, 0x2c3440, LAMP, { pool: 0, reach: 3 });
      lampPost(b, -18.4, 3.1, 1.2, 0x2c3440, LAMP, { pool: 0, reach: 3 });
    });
    shimmer(b, -15.6, 4.6, LAMP, 1, 0.4);
    afloat(b, -17.2, 1.6, 0.25, () => rowboat(b, 0x4a8ad0));
    afloat(b, -17.4, 5.1, -0.2, () => trawler(b, 0x3a7ab8));
    afloat(b, -20.2, 5.4, 0.4, () => sailboat(b, 0xf2ece4, 0xe8c8a0, false));
    afloat(b, 15.7, 2.7, 1.1, () => rowboat(b, 0xe05a4a));
    afloat(b, 17.6, 4.6, 0.2, () => trawler(b, 0xd85a48));
    afloat(b, 20.4, 3.2, -0.6, () => sailboat(b, 0x3a6ab0, 0xfff4e4, true));
    buoy(b, 15.4, -8.4, 0xff6a4a);
    reef(b, 23.6, -1.4, 0.9, 0.7);
    gulls(b, 18, 5.4, -3, 2.6, 5, 1);
    ride(
      b,
      Array.from({ length: 61 }, (_, i): Point2 => [
        21 + Math.sin((i / 60) * TAU) * 5.4,
        15 - Math.cos((i / 60) * TAU) * 8.6,
      ]),
      { speed: 0.9, height: () => 0 },
      () => ferry(b),
    );
    // Paper lanterns set on the water for good luck, and the lamps of the boats out fishing.
    for (let i = 0; i < 46; i++) {
      const a = rng.next() * TAU;
      const r = rng.range(14, 34);
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      if (coast(x, z) > -1.4 || Math.hypot(x - 18.6, (z + 4.4) * 0.75) < 4.4) continue;
      const c = rng.pick([0xffb860, 0xff8a5a, 0xffd890, 0xff9ad0]);
      b.box(x, 0.04, z, 0.24, 0.2, 0.24, c, { glow: 1 });
      b.lamp(x, 0.2, z, c, { size: 1, strength: 0.7 });
      shimmer(b, x, z, c, 0.5, 0.3);
    }
    scatter(b, { from: 24, to: 92, step: 10 }, (x, z) => {
      if (coast(x, z) > -6 || rng.next() < 0.35) return;
      b.at(x, z, rng.next() * TAU, () => {
        hull(b, 2.4, 0.9, 0.4, pickTone(rng, [0xd85a48, 0x3a7ab8, 0xf0e8dc, 0x5aa87a]), 0xb08a64);
        b.tube([0, 0.2, 0], [0, 1.4, 0], 0.05, 0.04, 0x6a4a38, { sides: 4 });
        b.ball(0, 1.5, 0, 0.13, 0.13, 0.13, LAMP, { around: 5, stacks: 3, glow: 1 });
        b.lamp(0, 1.5, 0, LAMP, { size: 2.6, strength: 0.8 });
      });
      shimmer(b, x, z, LAMP, 1.6, 0.4);
    });
    // Capri on the horizon.
    for (const [x, z, r, h] of [
      [2, 72, 8, 6],
      [11, 74, 6, 4.4],
      [-7, 73, 5, 3],
    ] as const)
      b.rock(x, -0.5, z, r, h, 0x6a6480, { sides: 9 });
    for (let i = 0; i < 14; i++)
      b.lamp(-9 + i * 1.8, 0.8 + rng.next() * 1.6, 66 + rng.next() * 2, LAMP, { size: 1.6, strength: 0.6 });
    statue(b, -13.8, -3.2, SQUARE.yaw, MARBLE, { size: 0.8 });
  },
};
