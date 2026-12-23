/** Fiaba: islands afloat on a sea of clouds, with a castle, toadstool houses, a gingerbread cottage and a windmill. */
import { TAU } from '../../../core/math';
import { PAT, noise2, tone, type LandBuilder, type Point2, type Point3 } from '../builder';
import { bush, fence, flock, lampPost, scatter, sheet, tree } from '../props';
import type { Land } from '../types';

const LAWN = 0x6fb88a;
const ROCK = 0x8a74b0;
const WALL = 0xe8dcf6;
const ROOFS = [0x4a78e0, 0xe06aa8, 0x7a5ad8] as const;
const CAPS = [0xe04a5c, 0x9a5ae0, 0xf08a4a, 0xe86aa0, 0x4aa0d8] as const;
const TREES = [0xf09ac8, 0xb08af0, 0x7ac8a0, 0xf6b8d8] as const;
const LAMP = 0xffd078;
const CLOUD = 0xdccaf2;
const GOLD = 0xf2c14e;
const RAINBOW = [0xff6a7a, 0xffa860, 0xffe070, 0x7ae08a, 0x6ac0ff, 0x8a7aff, 0xd07af0] as const;

/** A heap of soft white billows lying on the sea of clouds. */
function cloud(b: LandBuilder, x: number, y: number, z: number, size: number, puffs = 7): void {
  const { rng } = b;
  const yaw = rng.next() * TAU;
  for (let i = 0; i < puffs; i++) {
    const t = i / (puffs - 1) - 0.5;
    const r = size * (0.95 - Math.abs(t) * 1.1) * rng.range(0.75, 1.15);
    const [dx, dz] = [t * size * 2.6, rng.signed() * size * 0.7];
    const px = x + dx * Math.cos(yaw) + dz * Math.sin(yaw);
    const pz = z - dx * Math.sin(yaw) + dz * Math.cos(yaw);
    b.ball(px, y + r * 0.1, pz, r * 1.15, r * 0.72, r, tone(CLOUD, rng.range(0.94, 1.08)), {
      around: 11,
      stacks: 7,
      ao: 0.6,
    });
  }
}

/** A floating island: a lawn with an uneven rim over a hanging cone of rock. Its top is y = 0. */
function isle(b: LandBuilder, r: number, seed: number, lawn = LAWN): void {
  const n = 22;
  const rim = (i: number, k: number, y: number): Point3 => {
    const j = i % n;
    const a = (j / n) * TAU;
    const e = r * k * (1 + (noise2(j * 0.8 + seed, seed * 3.1) - 0.5) * 0.3);
    return [Math.sin(a) * e, y - (k < 0.95 ? noise2(j * 1.7 + seed, k * 9) * r * 0.16 : 0), Math.cos(a) * e];
  };
  const rings: readonly (readonly [number, number, number, number])[] = [
    [1, 0, lawn, PAT.grass],
    [1.02, -0.26, tone(lawn, 0.8), PAT.leaves],
    [0.9, -0.5, ROCK, PAT.rock],
    [0.62, -r * 0.46, tone(ROCK, 0.92), PAT.rock],
    [0.3, -r * 0.86, tone(ROCK, 0.8), PAT.rock],
  ];
  for (let i = 0; i < n; i++) {
    b.tri([0, 0, 0], rim(i, 1, 0), rim(i + 1, 1, 0), lawn, { pat: PAT.grass });
    for (let j = 1; j < rings.length; j++) {
      const [k0, y0, color, pat] = rings[j];
      const [k1, y1] = rings[j - 1];
      b.quad(rim(i, k0, y0), rim(i + 1, k0, y0), rim(i + 1, k1, y1), rim(i, k1, y1), color, { pat, foot: 0.86 });
    }
    const [k, y] = rings[rings.length - 1];
    b.tri(rim(i + 1, k, y), rim(i, k, y), [0, -r * 1.2, 0], tone(ROCK, 0.7), { pat: PAT.rock });
  }
}

/** Something afloat: it rises and sinks slowly. */
function floating(b: LandBuilder, x: number, y: number, z: number, phase: number, draw: () => void): void {
  b.rig((m, t) => void m.makeTranslation(x, y + Math.sin(t * 0.45 + phase) * 0.14, z), draw);
}

/** Water running over the rim at angle `a` and falling into the clouds `drop` below. */
function waterfall(b: LandBuilder, r: number, a: number, wide: number, drop: number): void {
  b.inFrame(0, 0, 0, a, () => {
    const steps: readonly (readonly [number, number, number])[] = [
      [r * 0.86, 0.05, 1],
      [r * 1.05, 0, 1],
      [r * 1.05 + 0.34, -0.42, 1.04],
      [r * 1.05 + 0.52, -drop * 0.55, 1.12],
      [r * 1.05 + 0.6, -drop, 1.3],
    ];
    for (let i = 1; i < steps.length; i++) {
      const [z0, y0, w0] = steps[i - 1];
      const [z1, y1, w1] = steps[i];
      b.quad(
        [(-wide * w1) / 2, y1, z1],
        [(wide * w1) / 2, y1, z1],
        [(wide * w0) / 2, y0, z0],
        [(-wide * w0) / 2, y0, z0],
        i % 2 ? 0x9ad4ff : 0xb0e0ff,
        { pat: PAT.water, glow: 0.3 },
      );
    }
    for (let i = 0; i < 4; i++)
      b.smoke((i / 3 - 0.5) * wide, -drop, r * 1.05 + 0.7, 0xf4ecff, { size: 1.5, rise: 0.9, puffs: 3, strength: 0.4 });
    b.blot(0, r * 1.05 + 0.7, wide * 1.2, 0.9, 0xf4ecff, 0.7, { core: 0.2, lift: -drop + 0.1 });
  });
}

/** A bridge of light in seven colours, from one island to the next. */
function rainbow(b: LandBuilder, from: Point3, to: Point3, rise: number, wide: number): void {
  const n = 22;
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  const l = Math.hypot(dx, dz);
  const [nx, nz] = [-dz / l, dx / l];
  const at = (i: number, k: number): Point3 => {
    const t = i / n;
    const off = (k / RAINBOW.length - 0.5) * wide;
    return [
      from[0] + dx * t + nx * off,
      from[1] + (to[1] - from[1]) * t + 4 * t * (1 - t) * rise,
      from[2] + dz * t + nz * off,
    ];
  };
  for (let i = 0; i < n; i++) {
    const [a0, a1] = [Math.min(1, i / 3), Math.min(1, (n - i - 1) / 3)].map((k) => 0.35 + 0.5 * k);
    RAINBOW.forEach((color, k) => {
      b.glass(
        at(i, k),
        at(i + 1, k),
        at(i + 1, k + 1),
        at(i, k + 1),
        color,
        [Math.min(a0, a1), Math.min(a0, a1), Math.min(a0, a1), Math.min(a0, a1)],
        false,
      );
    });
  }
}

function spire(
  b: LandBuilder,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  roof: number,
  flag: boolean,
): void {
  b.cyl(x, y, z, r, r * 0.92, h, WALL, {
    sides: 11,
    pat: PAT.windows,
    glow: b.rng.next(),
    cell: [0.5, 0.72],
    ao: 0.72,
  });
  b.cyl(x, y + h, z, r * 1.22, r * 1.22, 0.1, tone(WALL, 0.86), { sides: 11 });
  b.cyl(x, y + h + 0.1, z, r * 1.34, 0, r * 3, roof, { sides: 11, pat: PAT.tiles });
  b.ball(x, y + h + 0.12 + r * 3, z, 0.07, 0.09, 0.07, GOLD, { around: 5, stacks: 3 });
  if (!flag) return;
  const top = y + h + r * 3;
  b.tube([x, top, z], [x, top + 0.6, z], 0.02, 0.015, 0x6a5a80, { sides: 3 });
  sheet(
    b,
    [x, top + 0.34, z],
    [x + 0.42, top + 0.36, z + 0.08],
    [x + 0.4, top + 0.56, z + 0.08],
    [x, top + 0.6, z],
    b.rng.pick([0xf2c14e, 0xe86aa8]),
  );
}

function castle(b: LandBuilder): void {
  b.cyl(0, -0.1, 0, 3, 2.7, 0.42, tone(LAWN, 0.94), {
    sides: 12,
    flat: true,
    pat: PAT.leaves,
    topPat: PAT.cobbles,
    top: 0xb8a8cc,
  });
  b.shadow(0.3, 0, 2.6, 2.4, 1.8, 0, 0.34);
  b.inFrame(0, 0.32, 0, 0.3, () => {
    const corner = (i: number): Point2 => [
      Math.sin((i / 6) * TAU + TAU / 12) * 2.2,
      Math.cos((i / 6) * TAU + TAU / 12) * 2.2,
    ];
    for (let i = 0; i < 6; i++) {
      const [ax, az] = corner(i);
      const [bx, bz] = corner(i + 1);
      b.inFrame((ax + bx) / 2, 0, (az + bz) / 2, ((i + 1) / 6) * TAU, () => {
        b.box(0, 0, 0, 2.2, 1.05, 0.3, WALL, { pat: PAT.bricks, ao: 0.66 });
        for (let k = 0; k < 6; k++) b.box(-0.8 + k * 0.32, 1.05, 0, 0.17, 0.18, 0.3, tone(WALL, 1.04), { ao: 0.9 });
        if (i !== 5) return;
        // The gate, lit from within.
        b.box(0, 0, 0.06, 1, 1.4, 0.5, tone(WALL, 1.04), { pat: PAT.bricks });
        b.box(0, 0, 0.33, 0.52, 0.86, 0.04, 0xffc060, { glow: 0.9 });
        b.box(0, 0, 0.36, 0.52, 0.42, 0.04, 0x7a4a34, { pat: PAT.planks });
        b.lamp(0, 0.7, 0.8, LAMP, { size: 2, strength: 0.6, reach: 2.4, pool: 1.4 });
      });
      spire(b, ax, 0, az, 0.42, 1.5 + (i % 2) * 0.3, ROOFS[i % 2], i % 2 === 0);
    }
    b.box(0, 0, -0.2, 1.7, 1.8, 1.5, WALL, { pat: PAT.windows, glow: 0.36, cell: [0.56, 0.78] });
    b.gable(0, 1.8, -0.2, 1.7, 1.5, 0.9, ROOFS[0], { wall: WALL });
    spire(b, 0.1, 0, -0.9, 0.52, 3, ROOFS[1], true);
    spire(b, -0.95, 0, -0.2, 0.3, 2.3, ROOFS[2], false);
    spire(b, 0.98, 0, 0.1, 0.3, 2, ROOFS[2], false);
    b.lamp(0, 1.2, 1.1, LAMP, { size: 3, strength: 0.32, reach: 2.6 });
  });
}

/** A house in a toadstool: a door in the stem, round windows, white spots on the cap. */
function toadstool(b: LandBuilder, x: number, z: number, yaw: number, size: number, cap: number, home: boolean): void {
  const { rng } = b;
  b.shadow(x, z, 0.8 * size, 0.8 * size, 1 * size, 0, 0.4);
  b.at(
    x,
    z,
    yaw,
    () => {
      b.cyl(0, -0.05, 0, 0.5, 0.36, 1.05, 0xf4e8d4, { sides: 10, ao: 0.7 });
      b.cyl(0, 0.84, 0, 0.5, 1, 0.16, 0xe0c8c0, { sides: 14, cap: false });
      b.ball(0, 0.98, 0, 1.02, 0.78, 1.02, cap, { half: true, around: 14, stacks: 5, ao: 0.78 });
      for (let i = 0; i < 11; i++) {
        const p = i === 0 ? 0.1 : i < 5 ? 0.62 : 1.12;
        const a = i * 1.9 + rng.next() * 0.5;
        const s = rng.range(0.1, 0.17);
        b.ball(
          Math.sin(a) * Math.sin(p) * 1.02,
          0.98 + Math.cos(p) * 0.78,
          Math.cos(a) * Math.sin(p) * 1.02,
          s,
          0.05,
          s,
          0xfff6fa,
          { around: 7, stacks: 3 },
        );
      }
      if (!home) return;
      b.box(0, 0, 0.44, 0.36, 0.6, 0.1, 0x8a5238, { pat: PAT.planks });
      for (const s of [-1, 1])
        b.ball(s * 0.36, 0.52, 0.32, 0.11, 0.12, 0.06, 0xffd070, { around: 7, stacks: 4, glow: 1 });
      b.box(-0.5, 1.4, -0.3, 0.2, 0.62, 0.2, 0x9a6a5a, { pat: PAT.bricks });
      b.smoke(-0.5, 2.1, -0.3, 0xf0e4f6, { size: 0.8, rise: 1.8, puffs: 4, strength: 0.36 });
      b.lamp(0, 0.6, 0.9, LAMP, { size: 1.6, strength: 0.6, reach: 2.2, pool: 1.3 });
    },
    size,
  );
}

function lollipop(b: LandBuilder, x: number, z: number, size: number, color: number): void {
  b.shadow(x, z, 0.16, 0.16, 0.8 * size, 0, 0.35);
  b.at(
    x,
    z,
    b.rng.signed() * 0.6,
    () => {
      b.tube([0, 0, 0], [0, 1.1, 0], 0.05, 0.045, 0xfff4f8, { sides: 5 });
      // Tilted back, so that its face can be seen from above.
      b.inFrame(
        0,
        1.4,
        0,
        0,
        () => b.ball(0, 0, 0, 0.48, 0.48, 0.14, color, { around: 12, stacks: 6, pat: PAT.stripes }),
        1,
        -0.85,
      );
    },
    size,
  );
}

function candyCane(b: LandBuilder, x: number, z: number, size: number): void {
  b.at(
    x,
    z,
    b.rng.next() * TAU,
    () => {
      const at = (i: number): Point3 => {
        if (i <= 6) return [0, i * 0.18, 0];
        const a = ((i - 6) / 5) * Math.PI;
        return [0.24 - Math.cos(a) * 0.24, 1.08 + Math.sin(a) * 0.26, 0];
      };
      for (let i = 0; i < 11; i++) b.tube(at(i), at(i + 1), 0.07, 0.07, i % 2 ? 0xffffff : 0xe8404c, { sides: 6 });
    },
    size,
  );
}

function gingerbread(b: LandBuilder, x: number, z: number, yaw: number): void {
  b.shadow(x, z, 0.9, 0.75, 1.2, yaw, 0.4);
  b.at(x, z, yaw, () => {
    b.box(0, 0, 0, 1.7, 0.95, 1.35, 0xb0703c, { ao: 0.7 });
    b.gable(0, 0.95, 0, 1.7, 1.35, 0.85, 0xfff0f6, { wall: 0xb0703c, pat: PAT.plain, over: 0.2 });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++)
        b.ball(-0.96 + i * 0.32, 0.84, s * 0.86, 0.11, 0.11, 0.11, [0xe8404c, 0x5ac878, 0xf2c14e, 0x6ab0ff][i % 4], {
          around: 6,
          stacks: 4,
        });
      for (let i = 0; i < 4; i++)
        b.ball(-0.6 + i * 0.4, 1.32, s * 0.42, 0.1, 0.07, 0.1, [0xf2c14e, 0xe86aa8, 0x6ab0ff, 0x5ac878][i], {
          around: 6,
          stacks: 3,
        });
    }
    b.box(0, 0, 0.7, 0.4, 0.64, 0.06, 0xe86aa8);
    for (const s of [-1, 1]) b.box(s * 0.55, 0.34, 0.69, 0.3, 0.3, 0.05, 0xffd070, { glow: 1 });
    b.box(0.5, 1.4, -0.26, 0.24, 0.62, 0.24, 0x8a4a2a);
    b.ball(0.5, 2.04, -0.26, 0.18, 0.1, 0.18, 0xfff0f6, { around: 6, stacks: 3 });
    b.lamp(0, 0.6, 1.1, LAMP, { size: 1.8, strength: 0.55, reach: 2.2, pool: 1.3 });
  });
}

function windmill(b: LandBuilder): void {
  b.shadow(0, 0, 0.8, 0.8, 1.9, 0, 0.4);
  b.cyl(0, 0, 0, 0.95, 0.62, 2, 0xf6ecf4, { sides: 10, pat: PAT.windows, glow: 0.42, cell: [1, 1] });
  b.cyl(0, 2, 0, 0.74, 0.7, 0.1, 0x8a5a80, { sides: 10 });
  b.cyl(0, 2.1, 0, 0.74, 0.1, 0.8, ROOFS[1], { sides: 10, pat: PAT.tiles });
  b.box(0, 0, 0.92, 0.4, 0.66, 0.1, 0x7a4a34);
  b.lamp(0, 0.7, 1.4, LAMP, { size: 1.7, strength: 0.55, reach: 2.4, pool: 1.3 });
}

function sails(b: LandBuilder): void {
  b.cyl(0, -0.1, 0, 0.14, 0.14, 0.2, GOLD, { sides: 8 });
  for (let i = 0; i < 4; i++) {
    b.inFrame(
      0,
      0,
      0,
      0,
      () => {
        b.tube([0, 0, 0], [0, 1.7, 0], 0.04, 0.03, 0x7a5a48, { sides: 4 });
        for (const z of [0.03, -0.03])
          sheet(b, [0.05, 0.4, z], [0.42, 0.4, z], [0.42, 1.65, z], [0.05, 1.65, z], z > 0 ? 0xfff4e8 : 0xf0dce8);
        for (let k = 0; k < 4; k++) b.box(0.235, 0.5 + k * 0.34, 0, 0.37, 0.03, 0.09, 0xb08a70);
      },
      1,
      0,
      (i / 4) * TAU,
    );
  }
}

function sheep(b: LandBuilder, x: number, z: number): void {
  b.at(x, z, b.rng.next() * TAU, () => {
    b.blot(0, 0, 0.3, 0.24, 0x2a1a4a, 0.4, { sides: 8 });
    b.ball(0, 0.22, 0, 0.24, 0.17, 0.17, 0xfffaff, { around: 7, stacks: 5 });
    b.ball(0.25, 0.3, 0, 0.09, 0.09, 0.08, 0x3a3048, { around: 6, stacks: 4 });
    for (const [lx, lz] of [
      [-0.12, -0.08],
      [0.12, -0.08],
      [-0.12, 0.08],
      [0.12, 0.08],
    ] as const)
      b.box(lx, 0, lz, 0.05, 0.12, 0.05, 0x3a3048);
  });
}

/** A hot-air balloon in coloured gores, its burner lit. */
function balloon(b: LandBuilder, r: number, one: number, two: number): void {
  const [n, k] = [12, 9];
  const at = (i: number, j: number): Point3 => {
    const p = (j / k) * Math.PI * 0.9;
    const a = (i / n) * TAU;
    const s = Math.sin(p) * r * (p > 1.7 ? 1 - (p - 1.7) * 0.12 : 1);
    return [Math.sin(a) * s, Math.cos(p) * r * 1.12, Math.cos(a) * s];
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < k; j++) {
      const color = j === 4 ? 0xfff2d8 : i % 2 ? one : two;
      const shade = 1.06 - (j / k) * 0.4;
      if (j === 0) b.tri(at(i, 0), at(i, 1), at(i + 1, 1), color, { shade });
      else b.quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), color, { foot: shade - 0.04, head: shade });
    }
  }
  b.box(0, -r * 1.72, 0, r * 0.34, r * 0.26, r * 0.34, 0xa8703c, { pat: PAT.planks });
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    b.tube([x * r * 0.15, -r * 1.48, z * r * 0.15], [x * r * 0.24, -r * 0.94, z * r * 0.24], 0.015, 0.015, 0x6a5a70, {
      sides: 3,
    });
  b.lamp(0, -r * 1.2, 0, 0xffb050, { size: r * 2.2, strength: 0.7, reach: r * 1.7 });
}

export const FIABA: Land = {
  look: {
    depth: 8,
    around: [21, 17],
    veil: 0.1,
    key: [0xffe4f0, 0.56],
    sky: [0xb8a4f4, 0.56],
    bounce: [0x9a80d8, 0.5],
    back: [0xffb0d8, 0.26],
    haze: [30, 104],
    window: [0xffc460, 1.2],
    lit: 0.6,
    lampGain: 1.6,
  },
  build(b) {
    const { rng } = b;
    // The islands beside the stage. Each is a moving part: its own origin is the middle of its lawn.
    floating(b, -17.6, 2.5, -6.6, 0, () => {
      isle(b, 4.4, 1);
      castle(b);
      waterfall(b, 4.4, 0.72, 0.9, 2.6);
      b.road(
        [
          [1.1, 2.9],
          [1.9, 3.1],
          [2.7, 3.5],
        ],
        0.86,
        0x8accff,
        { soft: 0.12, pat: PAT.water },
      );
      b.road(
        [
          [-0.6, 2.3],
          [-1.2, 3],
          [-1.4, 3.8],
        ],
        0.6,
        0xd8c8e0,
        { soft: 0.14, pat: PAT.cobbles },
      );
      for (let i = 0; i < 15; i++) {
        const a = 0.95 + (i / 15) * 5;
        const r = rng.range(3.3, 3.95);
        tree(b, Math.sin(a) * r, Math.cos(a) * r, rng.range(0.9, 1.35), TREES);
      }
    });
    floating(b, 17.7, 2.2, -6.2, 1.4, () => {
      isle(b, 4.3, 5);
      b.blot(0.7, 0.9, 1.35, 0.95, 0x6ab8f0, 1, { core: 0.86, wobble: 0.1, pat: PAT.water, sides: 18 });
      const path: Point2[] = [
        [-3.9, 1.4],
        [-2.2, 1.2],
        [-0.9, 0.2],
        [0.2, -0.7],
        [1.9, -1.1],
        [3.2, -0.2],
        [3.2, 1.8],
      ];
      b.road(path, 0.5, 0xe4d2e4, { soft: 0.14, pat: PAT.cobbles, lift: 0.05 });
      toadstool(b, -1.9, -0.9, 0.5, 1.15, CAPS[0], true);
      toadstool(b, 0.7, -2.3, 0.1, 1.35, CAPS[1], true);
      toadstool(b, 2.7, -2, -0.4, 0.95, CAPS[2], true);
      toadstool(b, -2, 2.6, 0.9, 0.95, CAPS[3], true);
      toadstool(b, 2.1, 2.7, -0.3, 1.05, CAPS[4], true);
      for (let i = 0; i < 26; i++) {
        const a = rng.next() * TAU;
        const r = rng.range(1.6, 3.9);
        const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
        if (Math.hypot(x - 0.7, z - 0.9) < 1.4) continue;
        if (i % 3 === 0) toadstool(b, x, z, 0, rng.range(0.16, 0.3), rng.pick(CAPS), false);
        else if (i % 3 === 1) bush(b, x, z, rng.range(0.2, 0.34), TREES);
        else
          b.lamp(x, 0.3, z, rng.pick([0xff9ad6, 0x9ad8ff, 0xfff0a0]), {
            size: 0.7,
            strength: 0.8,
            reach: 0.8,
            pool: 0.5,
          });
      }
      for (const [x, z] of [
        [-3.1, 0.6],
        [1.3, -0.4],
        [3.6, 0.9],
      ] as const)
        lampPost(b, x, z, 0.95, 0x6a5488, 0xffc8e8, { pool: 1.5, reach: 2 });
      waterfall(b, 4.3, -0.5, 0.7, 2.3);
      b.road(
        [
          [0.2, 1.6],
          [-0.9, 2.6],
          [-2, 3.75],
        ],
        0.66,
        0x8accff,
        { soft: 0.12, pat: PAT.water },
      );
    });
    floating(b, -16.7, 1.9, 4.3, 2.6, () => {
      isle(b, 2.9, 9, 0x8accaa);
      b.road(
        [
          [-2.8, 0.6],
          [-1, 0.9],
          [0.4, 0.6],
          [2.8, 1.4],
        ],
        0.6,
        0x7a4630,
        { soft: 0.1, pat: PAT.water },
      );
      gingerbread(b, -0.3, -0.9, 0.35);
      [
        [-1.9, -0.6, 1, 0xe86aa8],
        [1.3, -1.2, 1.15, 0x6ab0ff],
        [1.9, 0.2, 0.9, 0xf2a03c],
        [-1.4, 1.9, 0.95, 0x9a6af0],
        [0.7, 1.9, 0.85, 0x5ac878],
      ].forEach(([x, z, s, c]) => lollipop(b, x, z, s, c));
      for (const [x, z] of [
        [-1.3, 0.3],
        [0.8, 0],
        [1.5, 1.6],
        [-0.4, 1.7],
        [-2.2, 1.2],
      ] as const)
        candyCane(b, x, z, 0.62);
      for (const [x, z] of [
        [-1.5, -1.9],
        [0.7, -2.1],
        [2.3, -0.8],
      ] as const)
        tree(b, x, z, 1.1, [0xffb0dc, 0xc8a0ff]);
    });
    const mill = { x: 16.9, y: 2.3, z: 4.5, phase: 3.7 };
    floating(b, mill.x, mill.y, mill.z, mill.phase, () => {
      isle(b, 2.9, 14);
      b.at(-0.5, -0.7, 0.2, () => windmill(b));
      [0xe8505c, 0xf2c14e, 0xe86ab0, 0x9a6af0, 0xf08a4a].forEach((c, i) =>
        b.plot(0.2 + i * 0.4, 1.4, 0.24, 1.7, 0, c, { soft: 0.06, pat: PAT.leaves }),
      );
      fence(
        b,
        [
          [-0.4, 2.5],
          [0.6, 2.6],
          [1.6, 2.5],
          [2.35, 1.8],
          [2.6, 0.8],
        ],
        0.34,
        0xf4e8f0,
      );
      for (const [x, z] of [
        [-1.7, 0.7],
        [-1.2, 1.4],
        [-2, 1.5],
        [1.7, -0.6],
      ] as const)
        sheep(b, x, z);
      for (const [x, z] of [
        [-2.1, -1.2],
        [1.5, -1.6],
        [0.6, -2.2],
      ] as const)
        tree(b, x, z, 1.05, TREES);
    });
    b.rig(
      (m, t) => {
        m.makeRotationZ(-t * 0.5);
        // Turned with the mill, then carried up and down with its island.
        const [c, s] = [Math.cos(0.2), Math.sin(0.2)];
        const e = m.elements;
        const [xx, xy, yx, yy] = [e[0], e[1], e[4], e[5]];
        m.set(
          xx * c,
          yx * c,
          s,
          mill.x - 0.5 + s * 0.82,
          xy,
          yy,
          0,
          mill.y + 1.98 + Math.sin(t * 0.45 + mill.phase) * 0.14,
          -xx * s,
          -yx * s,
          c,
          mill.z - 0.7 + c * 0.82,
          0,
          0,
          0,
          1,
        );
      },
      () => sails(b),
    );
    rainbow(b, [-16.6, 2.42, -2.8], [-16.3, 1.84, 2.2], 1.1, 1.1);
    rainbow(b, [17.4, 2.12, -2.6], [17.1, 2.22, 2.4], 1.1, 1.1);

    // Balloons among the islands, doves round the castle.
    for (const [i, [x, y, z, r, one, two]] of (
      [
        [-20.2, 5.2, -0.6, 0.85, 0xe8505c, 0xfff0d8],
        [20.6, 5.4, -0.8, 0.8, 0x4a90e8, 0xf2c14e],
        [13, 5, -20, 1.2, 0x9a6af0, 0xff9ad0],
        [-34, 7, 16, 1.6, 0x5ac878, 0xfff0d8],
        [30, 6, 26, 1.5, 0xf08a4a, 0x6ac0ff],
        [-10, 6, 34, 1.5, 0xe86aa8, 0xffe070],
      ] as const
    ).entries()) {
      b.rig(
        (m, t) => {
          const s = t * 0.13 + i * 1.9;
          m.makeTranslation(x + Math.sin(s) * 0.9, y + Math.sin(s * 1.7) * 0.35, z + Math.cos(s * 0.8) * 1.3);
        },
        () => balloon(b, r, one, two),
      );
    }
    flock(b, -17.4, 7.4, -7, 2.7, { count: 6, color: 0xffffff, size: 0.8, speed: 0.4 });

    // More of the kingdom, farther and farther away.
    const far: readonly Point2[] = [
      [-31, -20],
      [30, -24],
      [2, -28],
      [-29, 17],
      [32, 9],
      [4, 31],
      [-16, 38],
      [22, 34],
      [-48, -4],
      [50, -14],
      [-20, -48],
      [24, -52],
      [-46, 34],
      [52, 32],
      [0, 62],
      [-66, -34],
      [66, -46],
      [0, -76],
    ];
    far.forEach(([x, z], i) => {
      const r = rng.range(3.6, 5.6);
      b.inFrame(x, 1.6 + rng.next() * 3.4, z, rng.next() * TAU, () => {
        isle(b, r, 20 + i * 3, i % 3 === 0 ? 0x8accaa : LAWN);
        if (i % 4 === 0) {
          spire(b, 0, 0, 0, 0.8, 3.2, ROOFS[i % 3], true);
          spire(b, 1.3, 0, 0.6, 0.5, 2, ROOFS[(i + 1) % 3], false);
          spire(b, -1.2, 0, 0.5, 0.46, 1.6, ROOFS[(i + 1) % 3], false);
          b.box(0, 0, 0.6, 2.4, 1.1, 0.5, WALL, { pat: PAT.windows, glow: 0.3 });
        } else if (i % 4 === 1) {
          for (let k = 0; k < 4; k++)
            toadstool(
              b,
              Math.sin(k * 1.7) * r * 0.45,
              Math.cos(k * 1.7) * r * 0.45,
              k,
              rng.range(0.9, 1.5),
              rng.pick(CAPS),
              k < 2,
            );
        } else if (i % 4 === 2) windmill(b);
        else gingerbread(b, 0, 0, 0.4);
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * TAU + rng.signed() * 0.3;
          tree(b, Math.sin(a) * r * 0.74, Math.cos(a) * r * 0.74, rng.range(1.1, 1.8), TREES, r > 5);
        }
      });
    });

    // Billows: banks near the islands, thinning out into the sea of clouds.
    for (const [x, z, s] of [
      [-14.6, -11.5, 1.2],
      [-20.4, -11.8, 1.5],
      [-20.5, 0.4, 1.4],
      [-14, 0.2, 1],
      [-19.6, 7.6, 1.3],
      [-14, 8, 1.1],
      [14.2, -11.6, 1.2],
      [21, -11, 1.6],
      [14, 0.4, 1],
      [20.6, 1, 1.4],
      [20, 8, 1.3],
      [13.9, 8.4, 1.1],
      [-7, -15, 1.4],
      [6, -15.5, 1.5],
    ] as const)
      cloud(b, x, 0, z, s);
    scatter(b, { from: 17, to: 96, step: 6.2 }, (x, z) => {
      const d = Math.hypot(x, z);
      if (rng.next() < 0.4 || (d < 23 && Math.abs(z) < 10)) return;
      cloud(b, x, rng.range(-0.4, 0.4), z, rng.range(1.3, 2.6) * (1 + d / 90), d > 50 ? 4 : 6);
    });
    for (let i = 0; i < 80; i++) {
      const a = rng.next() * TAU;
      const r = rng.range(13, 40);
      b.wisp(Math.sin(a) * r, rng.range(1.5, 6), Math.cos(a) * r, rng.pick([0xffe8a0, 0xff9ad6, 0x9ad8ff, 0xffffff]), {
        size: i % 5 === 0 ? 0.9 : 0.45,
        strength: 0.9,
        roam: 1.4,
      });
    }
  },
};
