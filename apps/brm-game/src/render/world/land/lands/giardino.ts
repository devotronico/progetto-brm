/** Giardino delle Lanterne: a park at dusk, with its pond, its rose garden and paper lanterns in the trees. */
import { TAU } from '../../../core/math';
import { PAT, noise2, tone, type LandBuilder, type Point2 } from '../builder';
import { Plots, bush, curve, cypress, distanceTo, lampPost, scatter, tree } from '../props';
import type { Land } from '../types';

const LANTERN = 0xffb050;
const GREENS = [0x4e8a4c, 0x5f9a4e, 0x3f7a52, 0x76994a] as const;
const BLOSSOM = [0xf0a0c0, 0xf6b8d0, 0xe88ab0] as const;
const HEDGE = 0x3c7048;
const GRAVEL = 0xc8b09c;
const STONE = 0xb4a8b8;

const POND: Point2 = [-22, -8];
const ROSES: Point2 = [21.5, -4];

/** A hedge clipped into a wall. */
function hedge(b: LandBuilder, x: number, z: number, w: number, d: number, h = 0.62, yaw = 0): void {
  b.shadow(x, z, w / 2, d / 2, h, yaw, 0.4);
  b.at(x, z, yaw, () => b.box(0, 0, 0, w, h, d, HEDGE, { top: tone(HEDGE, 1.25), pat: PAT.leaves, ao: 0.6 }));
}

/** A round bed of flowers in rings of colour. */
function flowerBed(b: LandBuilder, x: number, z: number, r: number, colors: readonly number[]): void {
  const { rng } = b;
  b.blot(x, z, r * 1.15, r * 1.15, 0x4a3430, 1, { core: 0.9, sides: 14, lift: 0.05 });
  for (let ring = 0; ring < 3; ring++) {
    const k = r * (0.18 + ring * 0.32);
    const n = ring === 0 ? 3 : 5 + ring * 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + ring;
      b.ball(
        x + Math.sin(a) * k,
        0.1,
        z + Math.cos(a) * k,
        0.15,
        0.13,
        0.15,
        tone(colors[ring % colors.length], rng.range(0.85, 1.1)),
        {
          around: 5,
          stacks: 2,
          half: true,
          pat: PAT.leaves,
        },
      );
    }
  }
}

function bench(b: LandBuilder, x: number, z: number, yaw: number): void {
  b.blot(x, z, 0.7, 0.4, 0x05030c, 0.4, { yaw, sides: 8 });
  b.at(x, z, yaw, () => {
    b.box(0, 0.24, 0, 1, 0.07, 0.34, 0x9a6a48, { pat: PAT.planks });
    b.box(0, 0.4, -0.18, 1, 0.26, 0.05, 0x9a6a48, { pat: PAT.planks });
    for (const s of [-0.42, 0.42]) b.box(s, 0, 0, 0.07, 0.26, 0.32, 0x3a3440);
  });
}

/** A stone lantern with a flame inside. */
function stoneLantern(b: LandBuilder, x: number, z: number, y = 0): void {
  b.inFrame(x, y, z, 0.4, () => {
    b.box(0, 0, 0, 0.42, 0.12, 0.42, STONE);
    b.cyl(0, 0.1, 0, 0.11, 0.09, 0.42, STONE, { sides: 6 });
    b.box(0, 0.52, 0, 0.38, 0.06, 0.38, STONE);
    b.box(0, 0.58, 0, 0.26, 0.24, 0.26, LANTERN, { glow: 1 });
    b.frustum(0, 0.82, 0, 0.56, 0.56, 0.1, 0.1, 0.2, tone(STONE, 0.9));
    b.lamp(0, 0.7, 0, LANTERN, { size: 1.9, strength: 0.7, reach: 2.6, pool: 1.8 });
  });
}

/** Paper lanterns hung in a tree. */
function lanternTree(b: LandBuilder, x: number, z: number, size: number, leaves: readonly number[]): void {
  const { rng } = b;
  tree(b, x, z, size, leaves);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + rng.next();
    const r = size * 0.6;
    const [lx, ly, lz] = [x + Math.sin(a) * r, size * rng.range(0.55, 0.95), z + Math.cos(a) * r];
    const color = rng.pick([0xffb050, 0xff7a5a, 0xffd878, 0xff90b0]);
    b.ball(lx, ly, lz, 0.13, 0.16, 0.13, color, { around: 6, stacks: 4, glow: 0.95 });
    b.lamp(lx, ly, lz, color, { size: 1.2, strength: 0.6, reach: 1.6 });
  }
}

function pond(b: LandBuilder): void {
  const { rng } = b;
  const [cx, cz] = POND;
  const [rx, rz] = [6.6, 5.4];
  const shore = (a: number): number => 1 + 0.09 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5);
  b.blot(cx, cz, rx * 1.24, rz * 1.26, 0xb8a088, 1, { core: 0.94, sides: 30, lift: 0.03 });
  for (let i = 0; i < 40; i++) {
    const a0 = (i / 40) * TAU;
    const a1 = ((i + 1) / 40) * TAU;
    const p = (a: number, k: number): [number, number, number] => [
      cx + Math.sin(a) * rx * shore(a) * k,
      0.11,
      cz + Math.cos(a) * rz * shore(a) * k,
    ];
    b.tri([cx, 0.11, cz], p(a0, 1), p(a1, 1), 0x3a7ea0, { pat: PAT.water });
    const k = rng.range(1.02, 1.1);
    if (rng.next() < 0.75) {
      const q = p(a0, k);
      b.rock(q[0], 0, q[2], rng.range(0.18, 0.4), rng.range(0.16, 0.34), STONE);
    } else {
      // Reeds.
      const q = p(a0, 0.97);
      for (let r = 0; r < 5; r++) {
        const [x, z] = [q[0] + rng.signed() * 0.3, q[2] + rng.signed() * 0.3];
        b.tube([x, 0, z], [x + rng.signed() * 0.14, rng.range(0.6, 1), z + rng.signed() * 0.14], 0.03, 0.01, 0x7a9a50, {
          sides: 3,
        });
      }
    }
  }
  // Water lilies and lanterns afloat.
  for (let i = 0; i < 46; i++) {
    const a = rng.next() * TAU;
    const k = Math.sqrt(rng.next()) * 0.88;
    const [x, z] = [cx + Math.sin(a) * rx * k, cz + Math.cos(a) * rz * k];
    if (Math.hypot(x - cx - 1.6, z - cz + 0.4) < 2) continue;
    if (i % 6 === 0) {
      b.box(x, 0.1, z, 0.34, 0.07, 0.34, 0x7a5038);
      b.box(x, 0.17, z, 0.24, 0.26, 0.24, LANTERN, { glow: 0.95 });
      b.lamp(x, 0.26, z, LANTERN, { size: 1.7, strength: 0.7, reach: 2, pool: 1.7 });
    } else {
      const r = rng.range(0.16, 0.34);
      b.disc(x, 0.13, z, r, r, tone(0x5a9a5a, rng.range(0.85, 1.15)), { sides: 7, turn: a });
      if (rng.next() < 0.35)
        b.ball(x, 0.14, z, 0.1, 0.09, 0.1, rng.pick(BLOSSOM), { around: 5, stacks: 2, half: true });
    }
  }
  // The island and its cherry tree.
  const [ix, iz] = [cx + 1.6, cz - 0.4];
  b.ball(ix, 0, iz, 1.55, 0.34, 1.3, 0x5a8a4e, { half: true, around: 12, stacks: 3, pat: PAT.grass });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    b.rock(ix + Math.sin(a) * 1.55, 0, iz + Math.cos(a) * 1.3, 0.3, 0.26, STONE);
  }
  tree(b, ix + 0.1, iz - 0.2, 1.9, BLOSSOM);
  stoneLantern(b, ix - 0.8, iz + 0.5, 0.2);
  for (let i = 0; i < 26; i++) {
    const a = rng.next() * TAU;
    const k = rng.range(0.4, 2.6);
    b.disc(ix + Math.sin(a) * k, 0.14, iz + Math.cos(a) * k, 0.06, 0.06, 0xf6c0d4, { sides: 4 });
  }
  // The red bridge from the shore to the island.
  const n = 9;
  const [ax, az] = [cx - rx * 1.02, cz + 2.1];
  const [bx, bz] = [ix - 1.1, iz + 0.4];
  const yaw = -Math.atan2(bz - az, bx - ax);
  const length = Math.hypot(bx - ax, bz - az);
  b.at((ax + bx) / 2, (az + bz) / 2, yaw, () => {
    const y = (t: number): number => 0.18 + 1.05 * Math.sin(t * Math.PI) ** 1.1;
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [i / n, (i + 1) / n];
      const [x0, x1] = [(t0 - 0.5) * length, (t1 - 0.5) * length];
      const [y0, y1] = [y(t0), y(t1)];
      b.quad([x0, y0, 0.5], [x1, y1, 0.5], [x1, y1, -0.5], [x0, y0, -0.5], 0xc05a44, { pat: PAT.planks });
      for (const s of [0.5, -0.5]) {
        const low: [number, number, number][] = [
          [x0, y0 - 0.16, s],
          [x1, y1 - 0.16, s],
          [x1, y1 + 0.04, s],
          [x0, y0 + 0.04, s],
        ];
        if (s > 0) b.quad(low[0], low[1], low[2], low[3], 0x8a3a34);
        else b.quad(low[1], low[0], low[3], low[2], 0x8a3a34);
        b.tube([x0, y0 + 0.42, s], [x1, y1 + 0.42, s], 0.045, 0.045, 0xd8644c, { sides: 4 });
        b.box(x0, y0, s, 0.08, 0.5, 0.08, 0xc05a44);
      }
    }
  });
}

/** The rose garden: a round of paths and hedges with a fountain in the middle. */
function roseGarden(b: LandBuilder): void {
  const { rng } = b;
  const [x, z] = ROSES;
  const R = 5.6;
  b.blot(x, z, R * 1.06, R * 1.06, GRAVEL, 1, { core: 0.97, sides: 32, pat: PAT.cobbles });
  for (let q = 0; q < 4; q++) {
    const a = q * (TAU / 4) + TAU / 8;
    // A wedge of lawn edged by hedges.
    const steps = 6;
    const ring = (r: number, k: number): [number, number, number] => {
      const t = a - 0.62 + (1.24 * k) / steps;
      return [x + Math.sin(t) * r, 0.06, z + Math.cos(t) * r];
    };
    for (let k = 0; k < steps; k++) {
      b.quad(ring(4.9, k), ring(4.9, k + 1), ring(2.1, k + 1), ring(2.1, k), 0x5a9450, { pat: PAT.grass });
      const mid = a - 0.62 + (1.24 * (k + 0.5)) / steps;
      hedge(b, x + Math.sin(mid) * 5.05, z + Math.cos(mid) * 5.05, 1.12, 0.32, 0.55, mid);
      if (k > 0 && k < steps - 1) hedge(b, x + Math.sin(mid) * 2.05, z + Math.cos(mid) * 2.05, 0.5, 0.24, 0.36, mid);
    }
    const tints = [
      [0xe04a5a, 0xf6d0dc, 0xffc84a],
      [0xf2f0ff, 0xe86a9a, 0xe04a5a],
      [0xffd060, 0xf08040, 0xf2f0ff],
      [0xb070e0, 0xf6b0d0, 0xf2f0ff],
    ];
    flowerBed(b, x + Math.sin(a) * 3.5, z + Math.cos(a) * 3.5, 0.95, tints[q]);
    for (const s of [-0.42, 0.42]) {
      const [tx, tz] = [x + Math.sin(a + s) * 4.2, z + Math.cos(a + s) * 4.2];
      b.shadow(tx, tz, 0.3, 0.3, 0.9, 0, 0.35);
      if (q % 2 === 0) b.cyl(tx, 0, tz, 0.34, 0, 1.15, HEDGE, { sides: 7, pat: PAT.leaves });
      else {
        b.cyl(tx, 0, tz, 0.05, 0.05, 0.6, 0x5a4030, { sides: 4 });
        b.ball(tx, 0.8, tz, 0.32, 0.32, 0.32, HEDGE, { around: 7, stacks: 5, pat: PAT.leaves });
      }
    }
    const g = q * (TAU / 4);
    bench(b, x + Math.sin(g + 0.42) * 1.75, z + Math.cos(g + 0.42) * 1.75, g + 0.42 + Math.PI);
  }
  // Fountain.
  b.shadow(x, z, 1.1, 1.1, 0.4);
  b.cyl(x, 0, z, 1.16, 1.12, 0.36, STONE, { sides: 16, cap: false });
  b.disc(x, 0.3, z, 1.04, 1.04, 0x4a8ab8, { sides: 16, pat: PAT.water });
  b.cyl(x, 0.2, z, 0.16, 0.12, 0.66, STONE, { sides: 7 });
  b.cyl(x, 0.82, z, 0.1, 0.44, 0.16, tone(STONE, 1.1), { sides: 10 });
  b.ball(x, 1.12, z, 0.14, 0.2, 0.14, STONE, { around: 6, stacks: 4 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    b.tube(
      [x + Math.sin(a) * 0.4, 0.94, z + Math.cos(a) * 0.4],
      [x + Math.sin(a) * 0.66, 0.32, z + Math.cos(a) * 0.66],
      0.025,
      0.045,
      0xcfeaff,
      { sides: 3, glow: 0.35 },
    );
  }
  b.lamp(x, 0.6, z, 0x9ad8ff, { size: 2.6, strength: 0.4, reach: 2.4, pool: 2 });
  // Arches of roses over the four ways in.
  for (let q = 0; q < 4; q++) {
    const a = q * (TAU / 4);
    b.at(x + Math.sin(a) * 5.05, z + Math.cos(a) * 5.05, a, () => {
      let last: [number, number, number] = [-0.62, 0, 0];
      for (let i = 1; i <= 8; i++) {
        const t = (i / 8) * Math.PI;
        const next: [number, number, number] = [-Math.cos(t) * 0.62, i === 8 ? 0 : 0.7 + Math.sin(t) * 0.75, 0];
        b.tube(last, next, 0.1, 0.1, HEDGE, { sides: 5, pat: PAT.leaves });
        b.ball(next[0], next[1], 0.08, 0.09, 0.09, 0.09, rng.pick([0xf6d0dc, 0xe86a8a, 0xffffff]), {
          around: 4,
          stacks: 2,
        });
        last = next;
      }
    });
  }
  for (let i = 0; i < 4; i++) {
    const a = i * (TAU / 4) + TAU / 8;
    lampPost(b, x + Math.sin(a) * 1.7, z + Math.cos(a) * 1.7, 1.5, 0x3a3444, LANTERN, { pool: 2 });
  }
}

/** An iron and glass greenhouse, lit from inside. */
function greenhouse(b: LandBuilder, x: number, z: number, yaw: number): void {
  const glass = 0xbfe8c8;
  const wing = (w: number, d: number, h: number, rise: number): void => {
    b.box(0, 0, 0, w + 0.2, 0.3, d + 0.2, STONE, { pat: PAT.bricks });
    b.box(0, 0.3, 0, w, h, d, glass, { pat: PAT.panels, glow: 0.42, ao: 1 });
    b.gable(0, 0.3 + h, 0, w, d, rise, glass, { over: 0.05, pat: PAT.panels, wall: glass });
    b.box(0, 0.3 + h + rise - 0.05, 0, w + 0.14, 0.1, 0.1, 0xf4f4ff);
    for (let i = 0; i <= 6; i++) {
      const px = (i / 6 - 0.5) * w;
      for (const s of [-1, 1])
        b.tube([px, 0.3 + h, (s * d) / 2], [px, 0.3 + h + rise, 0], 0.035, 0.035, 0xf4f4ff, { sides: 3 });
      for (const s of [-1, 1]) b.box(px, 0.3, (s * d) / 2, 0.06, h, 0.06, 0xf4f4ff);
    }
  };
  b.shadow(x, z, 3.4, 1.6, 1.8, yaw, 0.35);
  b.at(x, z, yaw, () => {
    wing(6.4, 2.8, 1.3, 1);
    b.inFrame(0, 0, 0, Math.PI / 2, () => wing(4.4, 2.2, 1.8, 1.05));
    b.lamp(-1.8, 1.2, 0, 0xd8ffb0, { size: 4.4, strength: 0.42, reach: 4, pool: 3.6 });
    b.lamp(1.8, 1.2, 0, 0xffe8a0, { size: 4.4, strength: 0.42, reach: 4, pool: 3.6 });
    b.lamp(0, 1.6, 2, 0xffe8a0, { size: 3, strength: 0.4, reach: 3 });
  });
}

function gazebo(b: LandBuilder, x: number, z: number, r: number, roof: number): void {
  b.shadow(x, z, r, r, 1.3);
  b.at(x, z, 0.2, () => {
    b.cyl(0, 0, 0, r * 1.15, r * 1.15, 0.12, STONE, { sides: 8 });
    b.cyl(0, 0.12, 0, r, r, 0.12, 0xd8c8c0, { sides: 8, top: 0xb08868, topPat: PAT.planks });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      b.cyl(Math.sin(a) * r * 0.9, 0.2, Math.cos(a) * r * 0.9, 0.06, 0.05, 1.3, 0xf0e4e0, { sides: 5, ao: 0.9 });
      const c = ((i + 1) / 8) * TAU;
      if (i !== 7) {
        b.tube(
          [Math.sin(a) * r * 0.9, 0.62, Math.cos(a) * r * 0.9],
          [Math.sin(c) * r * 0.9, 0.62, Math.cos(c) * r * 0.9],
          0.035,
          0.035,
          0xf0e4e0,
          { sides: 3 },
        );
      }
    }
    b.cyl(0, 1.5, 0, r * 1.2, r * 0.42, 0.62, roof, { sides: 8, flat: true, pat: PAT.tiles, cap: false });
    b.cyl(0, 2.08, 0, r * 0.5, 0, 0.6, tone(roof, 1.12), { sides: 8, flat: true, pat: PAT.tiles });
    b.ball(0, 2.74, 0, 0.09, 0.12, 0.09, 0xffe0a0, { around: 5, stacks: 3 });
    b.lamp(0, 1.2, 0, LANTERN, { size: 3.6, strength: 0.6, reach: 4, pool: 3 });
  });
}

/** A little round temple on a mound. */
function temple(b: LandBuilder, x: number, z: number): void {
  b.ball(x, -0.3, z, 4, 1.1, 3.4, 0x5a8f4e, { half: true, around: 16, stacks: 4, pat: PAT.grass, ao: 0.9 });
  b.inFrame(x, 0.68, z, 0, () => {
    b.cyl(0, 0, 0, 1.6, 1.5, 0.2, 0xd8d0dc, { sides: 14 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      b.cyl(Math.sin(a) * 1.2, 0.2, Math.cos(a) * 1.2, 0.12, 0.1, 1.5, 0xf0e8f0, { sides: 7, ao: 0.85 });
    }
    b.cyl(0, 1.7, 0, 1.42, 1.42, 0.2, 0xe4dce6, { sides: 14 });
    b.ball(0, 1.88, 0, 1.24, 0.8, 1.24, 0x8ab0a8, { half: true, around: 14, stacks: 4 });
    b.lamp(0, 1, 0, LANTERN, { size: 4, strength: 0.6, reach: 4, pool: 2 });
  });
}

export const GIARDINO: Land = {
  look: {
    depth: 14,
    around: [15, 13],
    scale: 0.86,
    veil: 0.14,
    key: [0xffd8b0, 0.42],
    sky: [0xa2b0e0, 0.62],
    bounce: [0x4a5a78, 0.45],
    back: [0xff9a70, 0.38],
    haze: [28, 100],
    lampGain: 1.9,
  },
  build(b) {
    const { rng } = b;
    const taken = new Plots();
    const ways: Point2[][] = [
      curve([
        [-62, 14],
        [-40, 10],
        [-27, 6],
        [-15.5, 6],
        [-13.4, -4],
        [-14, -18],
        [-6, -22],
        [7, -21.6],
        [14, -14],
        [15.6, -4],
        [14.6, 8],
        [22, 14],
        [44, 12],
        [66, 20],
      ]),
      curve([
        [-30.4, 5.6],
        [-31.5, -6],
        [-28, -16.5],
        [-14.2, -18],
      ]),
      curve([
        [14, -14],
        [21.5, -11.6],
        [30, -14],
        [46, -26],
        [62, -50],
      ]),
      curve([
        [-27, 6],
        [-24, 14],
        [-10, 22],
        [6, 18],
        [14.6, 8],
      ]),
      curve([
        [-6, -22],
        [-10, -36],
        [-24, -52],
        [-30, -72],
      ]),
      curve([
        [21.5, -9.2],
        [21.5, -11.6],
      ]),
      curve([
        [15.6, -4],
        [16.4, -4],
      ]),
      curve([
        [6, 18],
        [8, 34],
        [-4, 52],
        [-2, 76],
      ]),
    ];
    for (const way of ways) {
      b.road(way, 1.5, tone(GRAVEL, 0.8), { soft: 0.16, lift: 0.03 });
      b.road(way, 1.15, GRAVEL, { soft: 0.08, lift: 0.045 });
      way.forEach(([x, z], i) => {
        if (i % 2 === 0) taken.add(x, z, 1.1);
        if (i % 6 !== 3 || Math.hypot(x, z) > 60) return;
        const [px, pz] = way[Math.max(0, i - 1)];
        const l = Math.hypot(x - px, z - pz) || 1;
        const side = i % 12 === 3 ? 1.05 : -1.05;
        lampPost(b, x - ((z - pz) / l) * side, z + ((x - px) / l) * side, 1.5, 0x3a3444, LANTERN, { pool: 2.1 });
      });
    }
    for (const [x, z, r] of [
      [...POND, 8.6],
      [...ROSES, 6.6],
      [23, -16.6, 5],
      [-19.4, 3, 2.6],
      [7.5, -26.5, 4.2],
      [24, 6.6, 3.4],
    ] as const) {
      for (let a = 0; a < TAU; a += 0.5)
        for (let k = 0.2; k <= 1; k += 0.4) taken.add(x + Math.sin(a) * r * k, z + Math.cos(a) * r * k, 1.2);
    }
    pond(b);
    roseGarden(b);
    greenhouse(b, 23, -16.6, 0.12);
    gazebo(b, -19.4, 3, 1.5, 0xa8585c);
    temple(b, 7.5, -26.5);
    // A lawn with beds on the near side of the roses, and one behind the pond.
    for (let i = 0; i < 5; i++)
      flowerBed(
        b,
        20.4 + i * 1.9,
        5.6 + Math.sin(i) * 0.5,
        0.7,
        [
          [0xe04a5a, 0xffd060],
          [0xb070e0, 0xf2f0ff],
        ][i % 2],
      );
    for (const [x, z] of [
      [-17.4, -1.4],
      [-28.8, -1.2],
      [-28.4, -14],
      [-16.6, -14.6],
    ] as const) {
      lanternTree(b, x, z, rng.range(1.7, 2.1), BLOSSOM);
      taken.add(x, z, 1.4);
    }
    bench(b, -15.6, -8.4, -Math.PI / 2);
    bench(b, -23, 0.6, Math.PI);
    stoneLantern(b, -15.4, -10);
    stoneLantern(b, -26.4, 0.4);
    hedge(b, 15.9, -18.6, 0.6, 6, 0.8);
    hedge(b, 30.4, -9.5, 0.6, 9, 0.8, 0.1);

    // Trees, lanterns, bushes: groves near the stage, woods farther out.
    scatter(b, { from: 8, to: 40, step: 2.7 }, (x, z) => {
      const grove = noise2(x * 0.11 + 9, z * 0.11 + 4);
      if (
        distanceTo(
          [
            [-60, 90],
            [60, 90],
          ],
          x,
          z,
        ) < 1
      )
        return;
      if (grove > 0.46) {
        const size = rng.range(1.3, 2.1);
        if (!taken.claim(x, z, size * 0.5)) return;
        const pink = noise2(x * 0.08 + 30, z * 0.08) > 0.6;
        if (rng.next() < 0.22) lanternTree(b, x, z, size, pink ? BLOSSOM : GREENS);
        else if (rng.next() < 0.14) cypress(b, x, z, size, [0x3a6a4c, 0x447452]);
        else tree(b, x, z, size, pink ? BLOSSOM : GREENS);
      } else if (grove > 0.3 && rng.next() < 0.4 && taken.claim(x, z, 0.5)) {
        if (rng.next() < 0.5) bush(b, x, z, rng.range(0.35, 0.6), rng.next() < 0.3 ? [0xe08ab0, 0xf0d070] : GREENS);
        else b.rock(x, 0, z, rng.range(0.2, 0.45), rng.range(0.2, 0.4), STONE);
      }
    });
    scatter(b, { from: 40, to: 98, step: 4.2 }, (x, z) => {
      if (noise2(x * 0.05 + 9, z * 0.05 + 4) < 0.4 || !taken.free(x, z, 1)) return;
      tree(b, x, z, rng.range(1.8, 2.9), noise2(x * 0.06 + 30, z * 0.06) > 0.66 ? BLOSSOM : GREENS, true);
    });
    // Fireflies.
    for (let i = 0; i < 110; i++) {
      const a = rng.next() * TAU;
      const r = rng.range(13, 36);
      b.wisp(Math.sin(a) * r, rng.range(0.5, 1.8), Math.cos(a) * r, 0xd8ff7a, {
        size: 0.42,
        strength: 0.95,
        roam: 1.2,
      });
    }
  },
};
