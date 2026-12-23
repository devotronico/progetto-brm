/** Astronave: an alien moon under the ship, with the colony in one crater, the glowing forest in another and saucers on patrol. */
import { TAU, smoothstep } from '../../../core/math';
import { GLOW, PAT, noise2, pickTone, tone, type LandBuilder, type Point2, type Point3 } from '../builder';
import { Plots, boulder, crystals, curve, distanceTo, ride, scatter } from '../props';
import type { Land } from '../types';

const SOIL = 0x8a62c0;
const ROCK = 0x6a4aa8;
const HULL = 0xc8cee4;
const HULL_DARK = 0x6a7094;
const TEAL = 0x5ff0e0;
const PINK = 0xff7ad8;
const VIOLET = 0xb48aff;
const LIME = 0xa8ff7a;
const LAMP = 0xffe0a8;
const RED = 0xff5a5a;
const WARN = 0xffb040;

/** Craters: centre, radius, height of the rim, depth of the floor under the plain, liquid in it. */
const CRATERS = [
  { x: -21.5, z: -6, r: 8.4, rim: 1.5, deep: 0.9, pool: 0 },
  { x: 21.6, z: 2, r: 5.4, rim: 1.2, deep: 1.7, pool: TEAL },
  { x: -18.6, z: 9.4, r: 3, rim: 0.8, deep: 1.2, pool: PINK },
  { x: 17.4, z: -14.6, r: 3.4, rim: 0.9, deep: 1.2, pool: PINK },
  { x: 2, z: -31, r: 9, rim: 2.2, deep: 2, pool: TEAL },
  { x: 38, z: -22, r: 11, rim: 3, deep: 2.6, pool: 0 },
  { x: -44, z: -26, r: 13, rim: 3.6, deep: 3, pool: PINK },
  { x: -38, z: 22, r: 9, rim: 2.4, deep: 2, pool: TEAL },
  { x: 8, z: 36, r: 11, rim: 3, deep: 2.4, pool: 0 },
  { x: 42, z: 26, r: 10, rim: 2.8, deep: 2.6, pool: PINK },
  { x: -14, z: 60, r: 14, rim: 4, deep: 3, pool: TEAL },
  { x: 14, z: -66, r: 15, rim: 4.4, deep: 3.4, pool: 0 },
] as const;
const PLAIN = 2.1;
const TRACK = curve(
  [
    [-15.8, -13.6],
    [-19, -11],
    [-24.6, -9.6],
    [-26, -4.6],
    [-23.4, -0.8],
    [-18.4, -1],
    [-15.6, -5],
    [-15, -10],
  ],
  0.7,
  true,
);

function relief(x: number, z: number): number {
  const d = Math.hypot(x, z);
  let y = PLAIN + (noise2(x * 0.09, z * 0.09 + 3) - 0.5) * 1.6 + (noise2(x * 0.27 + 5, z * 0.27) - 0.5) * 0.6;
  y += smoothstep(40, 84, d) * 13 * noise2(x * 0.05 + 8, z * 0.05) ** 1.5;
  for (const c of CRATERS) {
    const away = Math.hypot(x - c.x, z - c.z) / c.r;
    if (away > 2) continue;
    const k = away + (noise2(x * 0.5 + c.r, z * 0.5) - 0.5) * 0.12;
    if (k > 1.9) continue;
    // Flat floor, steep wall, sharp rim, gentle slope outside.
    const floor = PLAIN - c.deep;
    const lip = PLAIN + c.rim;
    if (k < 1) y = floor + (lip - floor) * smoothstep(0.62, 1, k) ** 1.4;
    else y += (lip - y) * (1 - smoothstep(1, 1.9, k)) ** 1.6;
  }
  return Math.max(y, 0.05);
}

/** A greenhouse dome: a frame of metal under a skin of light, trees of another world inside. */
function dome(b: LandBuilder, x: number, z: number, r: number, light: number, garden: boolean): void {
  const { rng } = b;
  b.shadow(x, z, r, r, r * 0.6, 0, 0.42);
  b.at(x, z, 0, () => {
    b.cyl(0, -0.4, 0, r * 1.14, r * 1.08, 0.66, HULL_DARK, {
      sides: 18,
      pat: PAT.panels,
      top: garden ? 0x3a8a6a : 0x8088a8,
      topPat: garden ? PAT.grass : PAT.panels,
    });
    for (let i = 0; i < 12; i++)
      b.box(Math.sin((i / 12) * TAU) * r * 1.11, 0.02, Math.cos((i / 12) * TAU) * r * 1.11, 0.16, 0.12, 0.16, light, {
        glow: 1,
      });
    if (garden) {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        const p = r * 0.68 * Math.sqrt(i / 9);
        const h = rng.range(0.4, 0.8) * r * 0.5;
        const [px, pz] = [Math.sin(a) * p, Math.cos(a) * p];
        b.tube([px, 0.26, pz], [px, 0.26 + h, pz], 0.05, 0.04, 0x6a4a8a, { sides: 4 });
        b.ball(px, 0.3 + h, pz, h * 0.62, h * 0.52, h * 0.62, pickTone(rng, [0x5ad08a, 0xff8ad8, 0x8af0c8]), {
          around: 7,
          stacks: 5,
          glow: 0.18,
        });
      }
    } else {
      b.box(0, 0.26, 0, r * 0.9, r * 0.36, r * 0.7, HULL, { pat: PAT.windows, glow: rng.next(), cell: [0.36, 0.42] });
      b.cyl(r * 0.2, 0.26, -r * 0.3, r * 0.2, r * 0.2, r * 0.6, HULL, {
        sides: 9,
        pat: PAT.windows,
        glow: 0.3,
        cell: [0.36, 0.42],
      });
    }
    const [n, k] = [12, 4];
    const at = (i: number, j: number): Point3 => {
      const [a, p] = [(i / n) * TAU, (j / k) * (Math.PI / 2)];
      return [Math.sin(a) * Math.cos(p) * r, 0.26 + Math.sin(p) * r * 0.9, Math.cos(a) * Math.cos(p) * r];
    };
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < k; j++) {
        const [p, q] = [0.3 - j * 0.045, 0.3 - (j + 1) * 0.045];
        b.glass(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), light, [p, p, q, q]);
        b.tube(at(i, j), at(i, j + 1), 0.03, 0.03, HULL, { sides: 3 });
        if (j > 0) b.tube(at(i, j), at(i + 1, j), 0.024, 0.024, HULL, { sides: 3 });
      }
    }
    b.cyl(0, 0.24 + r * 0.9, 0, 0.12, 0.08, 0.16, HULL, { sides: 6 });
    b.lamp(0, 0.5 + r * 0.9, 0, RED, { size: 1.1, strength: 0.8, kind: GLOW.blink });
    b.lamp(0, r * 0.6, 0, light, { size: r * 3, strength: 0.3, reach: r * 2, pool: r * 1.9 });
  });
}

/** A tube for people between two domes. */
function walkway(b: LandBuilder, from: Point2, to: Point2): void {
  const [a, c]: Point3[] = [
    [from[0], b.ground(...from) + 0.42, from[1]],
    [to[0], b.ground(...to) + 0.42, to[1]],
  ];
  b.tube(a, c, 0.36, 0.36, HULL, { sides: 9 });
  const l = Math.hypot(c[0] - a[0], c[2] - a[2]);
  const n = Math.max(2, Math.round(l / 0.7));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const [x, y, z] = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
    b.inFrame(x, y, z, Math.atan2(c[0] - a[0], c[2] - a[2]), () =>
      b.box(0, 0.24, 0, 0.3, 0.14, 0.3, 0xffe0a0, { glow: 0.9 }),
    );
  }
}

/** A rocket on its pad, ready to leave. */
function rocket(b: LandBuilder, x: number, z: number): void {
  b.shadow(x, z, 0.6, 0.6, 2.6, 0, 0.42);
  b.at(x, z, 0, () => {
    b.cyl(0, -0.3, 0, 2, 1.9, 0.52, HULL_DARK, { sides: 16, pat: PAT.panels, top: 0x767ea0 });
    b.cyl(0, 0.22, 0, 1.4, 1.4, 0.02, WARN, { sides: 20, glow: 0.35 });
    b.cyl(0, 0.225, 0, 1.24, 1.24, 0.02, 0x767ea0, { sides: 20 });
    for (let i = 0; i < 8; i++) {
      const [sx, cz] = [Math.sin((i / 8) * TAU) * 1.72, Math.cos((i / 8) * TAU) * 1.72];
      b.ball(sx, 0.28, cz, 0.09, 0.09, 0.09, i % 2 ? RED : WARN, { around: 5, stacks: 3, glow: 1 });
      b.lamp(sx, 0.3, cz, i % 2 ? RED : WARN, { size: 0.9, strength: 0.75, kind: GLOW.blink });
    }
    b.cyl(0, 0.5, 0, 0.3, 0.46, 0.36, HULL_DARK, { sides: 12 });
    b.cyl(0, 0.86, 0, 0.5, 0.56, 1.1, 0xf4f6ff, { sides: 14, cap: false });
    b.cyl(0, 1.96, 0, 0.56, 0.42, 0.8, 0xf4f6ff, { sides: 14, cap: false });
    b.cyl(0, 2.76, 0, 0.42, 0, 0.9, 0xff5a6a, { sides: 14 });
    b.cyl(0, 1.3, 0, 0.575, 0.575, 0.16, 0xff5a6a, { sides: 14, cap: false });
    b.ball(0, 2.1, 0.46, 0.18, 0.18, 0.1, TEAL, { around: 9, stacks: 5, glow: 0.9 });
    for (let i = 0; i < 4; i++) {
      b.inFrame(0, 0, 0, (i / 4) * TAU + 0.4, () => {
        b.quad([0.03, 0.26, 1.04], [0.03, 0.9, 0.5], [0.03, 1.5, 0.52], [0.03, 0.7, 1.04], 0xff5a6a);
        b.quad([-0.03, 0.9, 0.5], [-0.03, 0.26, 1.04], [-0.03, 0.7, 1.04], [-0.03, 1.5, 0.52], 0xff5a6a);
      });
    }
    // The gantry.
    b.box(-1.24, 0.2, 0, 0.36, 2.7, 0.36, HULL_DARK, { pat: PAT.panels });
    b.box(-0.86, 2, 0, 0.7, 0.1, 0.24, HULL_DARK);
    b.lamp(-1.24, 3, 0, RED, { size: 1.2, strength: 0.9, kind: GLOW.blink });
    b.lamp(0.9, 0.5, 1.2, LAMP, { size: 1.4, strength: 0.5, reach: 3.2 });
    b.smoke(0.3, 0.5, 0.4, 0xc8b8f0, { size: 1.3, rise: 1, puffs: 4, strength: 0.34 });
  });
}

function rover(b: LandBuilder, tint: number): void {
  b.blot(0, 0, 0.8, 0.54, 0x0a0420, 0.5, { core: 0.5, sides: 10 });
  for (const x of [-0.42, 0, 0.42])
    for (const z of [-0.34, 0.34])
      b.inFrame(
        x,
        0.15,
        z,
        0,
        () => b.cyl(0, -0.07, 0, 0.16, 0.16, 0.14, 0x2a2648, { sides: 9, top: HULL_DARK }),
        1,
        Math.PI / 2,
      );
  b.box(0, 0.22, 0, 1.16, 0.18, 0.54, tint, { pat: PAT.panels });
  b.frustum(0.16, 0.4, 0, 0.6, 0.48, 0.4, 0.36, 0.28, TEAL, { glow: 0.5, top: HULL });
  b.box(-0.36, 0.4, 0, 0.34, 0.16, 0.44, HULL_DARK);
  b.tube([-0.4, 0.5, 0.12], [-0.44, 0.98, 0.12], 0.02, 0.015, HULL, { sides: 3 });
  b.lamp(-0.44, 1, 0.12, RED, { size: 0.7, strength: 0.9, kind: GLOW.blink });
  for (const z of [-0.18, 0.18]) b.lamp(0.6, 0.32, z, 0xe8ffff, { size: 0.8, strength: 0.8 });
  b.glass([0.6, 0.3, 0.1], [0.6, 0.3, -0.1], [3.2, 0.06, -0.8], [3.2, 0.06, 0.8], 0xc8ffff, [0.3, 0.3, 0, 0]);
}

/** A plant of this world: a bent stalk with a lantern of a flower, or a fan of tentacles. */
function plant(b: LandBuilder, x: number, z: number, size: number): void {
  const { rng } = b;
  const color = rng.pick([TEAL, PINK, LIME, VIOLET]);
  b.at(x, z, rng.next() * TAU, () => {
    if (rng.next() < 0.6) {
      const h = size * rng.range(0.9, 1.4);
      const lean = size * 0.3;
      b.tube([0, -0.1, 0], [lean * 0.3, h * 0.6, 0], size * 0.07, size * 0.05, 0x4a3a8a, { sides: 5 });
      b.tube([lean * 0.3, h * 0.6, 0], [lean, h, 0], size * 0.05, size * 0.035, 0x5a4a9a, { sides: 5 });
      b.ball(lean, h, 0, size * 0.42, size * 0.24, size * 0.42, color, {
        around: 10,
        stacks: 5,
        half: true,
        glow: 0.55,
      });
      b.cyl(lean, h - 0.04, 0, size * 0.16, size * 0.42, 0.05, tone(color, 0.6), { sides: 10, cap: false, glow: 0.4 });
      for (let i = 0; i < 5; i++)
        b.ball(
          lean + Math.sin(i * 1.3) * size * 0.24,
          h + size * 0.16,
          Math.cos(i * 1.3) * size * 0.24,
          size * 0.06,
          size * 0.04,
          size * 0.06,
          0xffffff,
          { around: 5, stacks: 3, glow: 0.9 },
        );
      b.lamp(lean, h, 0, color, { size: size * 2, strength: 0.5, reach: size * 2, pool: size * 1.2 });
    } else {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const [dx, dz] = [Math.sin(a), Math.cos(a)];
        const [r, h] = [size * 0.36, size * rng.range(0.6, 0.9)];
        b.tube([dx * 0.06, -0.05, dz * 0.06], [dx * r, h * 0.6, dz * r], size * 0.07, size * 0.05, 0x6a4ab0, {
          sides: 5,
        });
        b.tube([dx * r, h * 0.6, dz * r], [dx * r * 0.86, h, dz * r * 0.86], size * 0.05, size * 0.02, 0x8a6ad8, {
          sides: 5,
        });
        b.ball(dx * r * 0.86, h, dz * r * 0.86, size * 0.07, size * 0.07, size * 0.07, color, {
          around: 5,
          stacks: 4,
          glow: 1,
        });
      }
      b.lamp(0, size * 0.7, 0, color, { size: size * 1.7, strength: 0.4, reach: size * 1.7, pool: size });
    }
  });
}

/** One of the locals: a round body, one big eye. */
function local(b: LandBuilder, x: number, z: number, yaw: number, skin: number): void {
  b.at(x, z, yaw, () => {
    b.blot(0, 0, 0.28, 0.28, 0x0a0420, 0.44, { sides: 8 });
    b.ball(0, 0.3, 0, 0.26, 0.32, 0.24, skin, { around: 9, stacks: 7 });
    b.ball(0, 0.42, 0.17, 0.12, 0.12, 0.09, 0xffffff, { around: 7, stacks: 5, glow: 0.3 });
    b.ball(0, 0.42, 0.24, 0.055, 0.055, 0.04, 0x1a1030, { around: 6, stacks: 4 });
    for (const s of [-1, 1]) {
      b.tube([s * 0.1, 0.56, 0], [s * 0.18, 0.78, 0], 0.02, 0.016, skin, { sides: 3 });
      b.ball(s * 0.18, 0.8, 0, 0.05, 0.05, 0.05, LIME, { around: 5, stacks: 3, glow: 1 });
    }
  });
}

function saucer(b: LandBuilder, r: number, light: number): void {
  b.cyl(0, -0.16 * r, 0, 0.46 * r, r, 0.2 * r, HULL_DARK, { sides: 18, cap: false });
  b.cyl(0, 0.04 * r, 0, r, 0.5 * r, 0.18 * r, HULL, { sides: 18, pat: PAT.panels });
  b.ball(0, 0.18 * r, 0, 0.42 * r, 0.36 * r, 0.42 * r, light, { half: true, around: 12, stacks: 4, glow: 0.5 });
  for (let i = 0; i < 9; i++) {
    const [x, z] = [Math.sin((i / 9) * TAU) * r * 0.86, Math.cos((i / 9) * TAU) * r * 0.86];
    b.ball(x, 0.1 * r, z, 0.07 * r, 0.05 * r, 0.07 * r, i % 3 ? light : PINK, { around: 5, stacks: 3, glow: 1 });
  }
  b.lamp(0, 0.2 * r, 0, light, { size: r * 3, strength: 0.42 });
  // The cone of light it searches the ground with.
  const n = 14;
  const at = (i: number, k: number, y: number): Point3 => [Math.sin((i / n) * TAU) * k, y, Math.cos((i / n) * TAU) * k];
  for (let i = 0; i < n; i++)
    b.glass(
      at(i, r * 1.1, -r * 2.6),
      at(i + 1, r * 1.1, -r * 2.6),
      at(i + 1, r * 0.3, -r * 0.1),
      at(i, r * 0.3, -r * 0.1),
      light,
      [0, 0, 0.26, 0.26],
    );
}

/** Panels that follow the sun of this world. */
function solarField(b: LandBuilder, x: number, z: number, yaw: number, rows: number, cols: number): void {
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const [ox, oz] = [(i - (cols - 1) / 2) * 1.25, (j - (rows - 1) / 2) * 1.2];
      const [px, pz] = [x + ox * Math.cos(yaw) + oz * Math.sin(yaw), z - ox * Math.sin(yaw) + oz * Math.cos(yaw)];
      b.blot(px + 0.2, pz - 0.2, 0.62, 0.46, 0x0a0420, 0.44, { core: 0.5, sides: 8 });
      b.at(px, pz, yaw, () => {
        b.tube([0, 0, 0], [0, 0.42, 0], 0.04, 0.04, HULL_DARK, { sides: 4 });
        b.quad([-0.55, 0.26, 0.34], [0.55, 0.26, 0.34], [0.55, 0.66, -0.34], [-0.55, 0.66, -0.34], 0x3a5ae0, {
          pat: PAT.panels,
          glow: 0.16,
          u: 2.6,
          v: 1.7,
        });
        b.quad([0.55, 0.24, 0.34], [-0.55, 0.24, 0.34], [-0.55, 0.64, -0.34], [0.55, 0.64, -0.34], HULL_DARK);
      });
    }
  }
}

export const ASTRONAVE: Land = {
  look: {
    depth: 11,
    around: [21, 17],
    scale: 0.92,
    veil: 0.12,
    key: [0xe4d8ff, 0.52],
    sky: [0x8a78f0, 0.5],
    bounce: [0x2fa89c, 0.4],
    back: [0x5affe0, 0.3],
    haze: [36, 112],
    window: [0xffe0a0, 1.2],
    lit: 0.8,
    lampGain: 1.9,
  },
  build(b) {
    const { rng } = b;
    const taken = new Plots();
    b.ground = relief;
    b.ground = b.terrain(116, 132, (x, z, y, slope) => {
      const k = noise2(x * 0.4, z * 0.4);
      if (slope > 0.85) return [tone(ROCK, 0.84 + k * 0.4), PAT.rock];
      if (y < 0.7) return [tone(0x5a4a9a, 0.9 + k * 0.2), PAT.rock];
      return [tone(SOIL, 0.8 + k * 0.26 + y * 0.02), PAT.sand];
    });
    const keep = (x: number, z: number, r: number): void => {
      for (let a = 0; a < TAU; a += 0.6)
        for (const k of [0, 0.5, 1]) taken.add(x + Math.sin(a) * r * k, z + Math.cos(a) * r * k, 0.5);
    };
    for (const c of CRATERS) {
      if (!c.pool) continue;
      const y = PLAIN - c.deep + 0.24;
      b.disc(c.x, y, c.z, c.r * 0.76, c.r * 0.76, tone(c.pool, 0.66), {
        sides: 26,
        pat: PAT.water,
        glow: 0.34,
        wobble: 0.05,
        seed: Math.round(c.r * 9),
      });
      keep(c.x, c.z, c.r * 0.74);
      const n = Math.round(c.r * 1.3);
      for (let i = 0; i < n; i++) {
        const [a, r] = [(i / n) * TAU, c.r * 0.5];
        b.lamp(c.x + Math.sin(a) * r, y + 0.5, c.z + Math.cos(a) * r, c.pool, {
          size: 2.4,
          strength: 0.22,
          reach: c.r * 0.7,
        });
      }
      for (let i = 0; i < 5; i++)
        b.smoke(c.x + rng.signed() * c.r * 0.5, y, c.z + rng.signed() * c.r * 0.5, c.pool, {
          size: 0.5,
          rise: 2.4,
          puffs: 3,
          strength: 0.3,
        });
    }

    // The colony in its crater, on the left.
    dome(b, -21.2, -5.6, 2.5, TEAL, true);
    dome(b, -24.6, -7.4, 1.5, 0x9ac8ff, false);
    dome(b, -18.3, -8.6, 1.4, 0x9ac8ff, false);
    dome(b, -22.4, -1.9, 1.3, PINK, true);
    walkway(b, [-19.4, -7.6], [-20.2, -6.8]);
    walkway(b, [-23, -6.6], [-23.8, -7]);
    walkway(b, [-21.8, -3.1], [-21.6, -3.8]);
    for (const [x, z, r] of [
      [-21.2, -5.6, 3],
      [-24.6, -7.4, 1.9],
      [-18.3, -8.6, 1.8],
      [-22.4, -1.9, 1.7],
    ] as const)
      keep(x, z, r);
    rocket(b, -16.4, 2.6);
    keep(-16.4, 2.6, 2.4);
    solarField(b, -23.4, 3.8, 0.2, 3, 3);
    keep(-23.4, 3.8, 2.4);
    b.road(TRACK, 1.1, 0x4a3a7a, { soft: 0.4, alpha: 0.55, closed: true, lift: 0.05 });
    for (const s of [-0.34, 0.34])
      b.road(
        TRACK.map(([x, z]): Point2 => [x + s * 0.7, z + s * 0.7]),
        0.12,
        0x2f2458,
        { soft: 0.05, alpha: 0.6, closed: true, lift: 0.07 },
      );
    for (const [x, z] of TRACK) taken.add(x, z, 0.8);
    ride(b, TRACK, { speed: 1.1, start: 0 }, () => rover(b, 0xf4f0ff));
    ride(b, TRACK, { speed: 1.1, start: 0.52 }, () => rover(b, WARN));
    // Its great ear, always turning.
    const ear = { x: -16, z: -12.4 };
    b.shadow(ear.x, ear.z, 0.9, 0.9, 1.7, 0, 0.4);
    b.at(ear.x, ear.z, 0, () => {
      b.cyl(0, -0.3, 0, 0.9, 0.7, 0.6, HULL_DARK, { sides: 8, pat: PAT.panels });
      b.cyl(0, 0.3, 0, 0.26, 0.2, 1, HULL, { sides: 8 });
    });
    keep(ear.x, ear.z, 1.5);
    const earY = b.ground(ear.x, ear.z) + 1.5;
    b.rig(
      (m, t) => void m.makeRotationY(t * 0.24).setPosition(ear.x, earY, ear.z),
      () => {
        b.inFrame(
          0,
          0,
          0,
          0,
          () => {
            const rim = (i: number, r: number, y: number): Point3 => [
              Math.sin((i / 16) * TAU) * r,
              y,
              Math.cos((i / 16) * TAU) * r,
            ];
            for (let i = 0; i < 16; i++) {
              b.quad(rim(i + 1, 0.55, 0.14), rim(i, 0.55, 0.14), rim(i, 1.4, 0.62), rim(i + 1, 1.4, 0.62), HULL_DARK);
              b.quad(rim(i, 0.55, 0.17), rim(i + 1, 0.55, 0.17), rim(i + 1, 1.4, 0.64), rim(i, 1.4, 0.64), 0xf0f2ff, {
                pat: PAT.panels,
              });
              b.tri([0, 0.04, 0], rim(i, 0.55, 0.17), rim(i + 1, 0.55, 0.17), 0xf0f2ff);
              if (i % 5 === 0) b.tube(rim(i, 1.2, 0.54), [0, 1.3, 0], 0.025, 0.025, HULL, { sides: 3 });
            }
            b.ball(0, 1.32, 0, 0.1, 0.1, 0.1, RED, { around: 6, stacks: 4, glow: 1 });
            b.lamp(0, 1.32, 0, RED, { size: 1.4, strength: 0.8 });
          },
          1,
          0.75,
        );
      },
    );
    // Power lines of light from the pad to the domes.
    for (const line of [
      [
        [-16.4, 0.4],
        [-18.6, -1.6],
        [-19.6, -3.6],
      ],
      [
        [-22.6, 2.2],
        [-22.4, 0.4],
        [-22.4, -0.6],
      ],
    ] as const) {
      b.road(curve(line, 0.6), 0.09, TEAL, { soft: 0.14, add: true, alpha: 0.8, lift: 0.1 });
    }

    // The forest that glows, on the right, around the pool.
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * TAU + rng.signed() * 0.1;
      const r = rng.range(1.12, 1.62) * 5.4;
      const [x, z] = [21.6 + Math.sin(a) * r, 2 + Math.cos(a) * r];
      if (Math.abs(x) < 14.6 && Math.abs(z) < 12) continue;
      if (taken.claim(x, z, 0.7)) plant(b, x, z, rng.range(1, 1.9));
    }
    for (const [x, z, s, c] of [
      [15.8, -9, 2.4, TEAL],
      [22.8, -9.4, 3.2, VIOLET],
      [25.4, -7.6, 2.2, PINK],
      [15.7, 8.8, 1.9, VIOLET],
      [-26.4, 2.8, 2.4, VIOLET],
    ] as const) {
      crystals(b, x, z, s, c, { count: 8 });
      keep(x, z, s * 0.5);
    }
    // A saucer that did not make it.
    b.at(19.4, -6.4, 0.5, () => {
      b.inFrame(
        0,
        0.36,
        0,
        0,
        () => {
          b.cyl(0, -0.3, 0, 0.8, 1.7, 0.36, HULL_DARK, { sides: 18, cap: false });
          b.cyl(0, 0.06, 0, 1.7, 0.86, 0.32, HULL, { sides: 18, pat: PAT.panels });
          b.ball(0, 0.36, 0, 0.74, 0.6, 0.74, TEAL, { half: true, around: 12, stacks: 4, glow: 0.4 });
          for (let i = 0; i < 9; i++)
            b.ball(
              Math.sin((i / 9) * TAU) * 1.46,
              0.18,
              Math.cos((i / 9) * TAU) * 1.46,
              0.11,
              0.08,
              0.11,
              i % 2 ? PINK : 0x4a4470,
              { around: 5, stacks: 3, glow: i % 2 },
            );
        },
        1,
        0.3,
        0.24,
      );
      b.lamp(0, 1, 0, TEAL, { size: 3.4, strength: 0.4, reach: 3.4, pool: 2.4 });
    });
    b.blot(18.6, -5, 2.6, 1.3, 0x3a2a6a, 0.6, { yaw: 0.9, core: 0.3, lift: 0.05 });
    for (const dx of [-0.6, 0.5])
      b.smoke(19.4 + dx, b.ground(19.4, -6.4) + 0.9, -6.6, 0x6a5a90, { size: 1.5, rise: 3.6, puffs: 6, strength: 0.5 });
    keep(19.4, -6.4, 2.4);
    for (const [x, z, yaw, c] of [
      [17.2, -4.2, 0.6, 0x7ae08a],
      [16.6, -5.4, 1.1, 0x8ad0ff],
      [17.8, -8.6, 0.4, 0x7ae08a],
      [15.9, 1.4, -0.4, 0xffa0d8],
      [15.5, 5.6, 0.4, 0x7ae08a],
      [-15.4, 6.2, 0.5, 0x8ad0ff],
    ] as const)
      local(b, x, z, yaw, c);

    // Saucers on patrol.
    for (const [i, [cx, cz, rx, rz, y, r, light]] of (
      [
        [-19.5, 1.4, 3.6, 7.4, 6.4, 1, TEAL],
        [19.6, -5, 3, 8, 6.8, 0.9, LIME],
        [0, 0, 42, 36, 9, 1.7, PINK],
        [0, 0, 34, 46, 8, 1.6, TEAL],
      ] as const
    ).entries()) {
      b.rig(
        (m, t) => {
          const s = t * (i < 2 ? 0.22 : 0.07) + i * 2.1;
          m.makeRotationY(t * 0.7).setPosition(
            cx + Math.sin(s) * rx,
            y + Math.sin(t * 0.8 + i) * 0.3,
            cz + Math.cos(s) * rz,
          );
        },
        () => saucer(b, r, light),
      );
    }

    // The rest of the moon.
    scatter(b, { from: 13, to: 50, step: 2.7 }, (x, z, d) => {
      if (!taken.claim(x, z, 0.7)) return;
      const pick = rng.next();
      if (pick < 0.2) plant(b, x, z, rng.range(0.8, 1.5));
      else if (pick < 0.42) boulder(b, x, z, rng.range(0.25, 0.8), rng.range(0.25, 0.7), ROCK);
      else if (pick < 0.52) crystals(b, x, z, rng.range(0.7, 1.5), rng.pick([TEAL, VIOLET, PINK]), { count: 5 });
      else if (pick < 0.55 && d > 26) dome(b, x, z, rng.range(1.4, 2.4), rng.pick([TEAL, 0x9ac8ff]), rng.next() < 0.5);
    });
    scatter(b, { from: 50, to: 94, step: 7 }, (x, z) => {
      if (
        distanceTo(
          [
            [-100, 0],
            [100, 0],
          ],
          x,
          z,
        ) < 1
      )
        return;
      const pick = rng.next();
      if (pick < 0.4) crystals(b, x, z, rng.range(2.4, 5), rng.pick([TEAL, VIOLET, PINK]), { count: 5 });
      else if (pick < 0.7) boulder(b, x, z, rng.range(1.2, 2.6), rng.range(1.2, 3), ROCK);
      else if (pick < 0.76) dome(b, x, z, rng.range(2.4, 3.8), TEAL, true);
    });
    for (let i = 0; i < 70; i++) {
      const a = rng.next() * TAU;
      const r = rng.range(14, 38);
      b.wisp(Math.sin(a) * r, rng.range(2.6, 6), Math.cos(a) * r, rng.pick([TEAL, PINK, LIME]), {
        size: 0.42,
        strength: 0.85,
        roam: 1.8,
      });
    }
  },
};
