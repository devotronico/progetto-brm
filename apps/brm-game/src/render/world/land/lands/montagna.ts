/** Montagna: a mountain village under the snow at the blue hour, with its frozen lake, the piste and the chairlift. */
import { TAU, smoothstep } from '../../../core/math';
import { PAT, noise2, tone, type LandBuilder, type Point2 } from '../builder';
import {
  Plots,
  boulder,
  curve,
  distanceTo,
  fence,
  fir,
  garland,
  house,
  lampPost,
  ride,
  scatter,
  type HouseLook,
} from '../props';
import type { Land } from '../types';

const SNOW = 0xe4ecfa;
const ROCK = 0x67708e;
const LAMP = 0xffb458;
const IRON = 0x3a4256;
const WOOD = 0x8a5a3a;
const NEEDLES = [0x1f5648, 0x27604e, 0x1c4c46] as const;
const COATS = [0xe04a4a, 0xf2b03c, 0x3a8ae0, 0x5ab868, 0xc05ad0, 0xf07a3a] as const;
const BULBS = [0xff6a5a, 0xffe08a, 0x7ad0ff, 0x8affa0] as const;
const CHALET: HouseLook = {
  walls: [0x9a6a44, 0xa87a50, 0x86583a, 0xc8a884],
  roofs: [0x6a4436, 0x5c3c34],
  doors: [0xc84a3a, 0x3a6a5a, 0x35507a],
  snow: 0xf0f5ff,
  smoke: 0xcfd8ec,
  smoking: 0.75,
  porch: LAMP,
};

const VILLAGE = { x: -21.5, z: -8.5 } as const;
const LAKE = { x: -20.4, z: 4.6, rx: 4, rz: 3.3 } as const;
/** The piste, from the top of the slope to the valley. */
const PISTE = curve(
  [
    [25.5, -34],
    [24, -26],
    [20.5, -19],
    [22, -12],
    [19, -6],
    [20.5, 0],
    [18.8, 5],
    [19.4, 10],
  ],
  0.8,
);
const LIFT: readonly Point2[] = [
  [17.4, 7.2],
  [19.2, -30],
];
const RING = curve(
  [
    [-17.6, -3.6],
    [-18, -9.4],
    [-20.4, -13],
    [-25, -12.6],
    [-26.6, -8],
    [-24.4, -4],
    [-20.6, -2.6],
  ],
  0.8,
  true,
);

const lakeAt = (x: number, z: number): number =>
  Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) + (noise2(x * 0.4, z * 0.4) - 0.5) * 0.22;

function relief(x: number, z: number): number {
  const d = Math.hypot(x, z);
  let y = 0.5 + 1.5 * noise2(x * 0.08 + 3, z * 0.08) + 0.5 * noise2(x * 0.23, z * 0.23 + 8);
  // The slope of the piste.
  const down = smoothstep(10, -36, z);
  y += 9.5 * down ** 1.35 * Math.exp(-(((x - 23) / 8) ** 2));
  // Peaks all around, sharp as folded paper.
  const far = smoothstep(33, 66, d);
  const fold = 1 - Math.abs(noise2(x * 0.052 + 7, z * 0.052 + 2) * 2 - 1);
  const crease = 1 - Math.abs(noise2(x * 0.13 + 1, z * 0.13 + 5) * 2 - 1);
  y += far * (5 + 17 * fold ** 1.6 + 4.5 * crease);
  // The village and the lake lie flat.
  y += (0.9 - y) * smoothstep(9, 6, Math.hypot(x - VILLAGE.x, (z - VILLAGE.z) * 0.9));
  y += (0.3 - y) * smoothstep(1.5, 1.05, lakeAt(x, z));
  return y;
}

/** Someone in a winter coat, a hat with a bobble on. */
function person(b: LandBuilder, x: number, z: number, yaw: number, coat: number, size = 1): void {
  b.inFrame(
    x,
    0,
    z,
    yaw,
    () => {
      b.cyl(0, 0, 0, 0.09, 0.09, 0.18, 0x2a3048, { sides: 5 });
      b.cyl(0, 0.16, 0, 0.14, 0.09, 0.28, coat, { sides: 6 });
      b.ball(0, 0.52, 0, 0.095, 0.1, 0.095, 0xf0c0a0, { around: 6, stacks: 4 });
      b.ball(0, 0.56, 0, 0.105, 0.1, 0.105, tone(coat, 0.8), { around: 6, stacks: 2, half: true });
      b.ball(0, 0.69, 0, 0.04, 0.04, 0.04, 0xffffff, { around: 4, stacks: 3 });
    },
    size,
  );
}

/** A skier crouching over the skis, nose towards +x. */
function skier(b: LandBuilder, coat: number): void {
  b.blot(0, 0, 0.45, 0.2, 0x16264a, 0.4, { sides: 8 });
  for (const s of [-1, 1]) {
    b.box(0.06, 0.03, s * 0.08, 0.86, 0.025, 0.06, tone(coat, 0.8));
    b.tube([0, 0.06, s * 0.08], [0.08, 0.24, s * 0.08], 0.045, 0.05, 0x2a3048, { sides: 4 });
    b.tube([0.1, 0.4, s * 0.12], [-0.26, 0.2, s * 0.24], 0.014, 0.01, 0xd8e0f0, { sides: 3 });
  }
  b.tube([-0.06, 0.24, 0], [0.14, 0.46, 0], 0.11, 0.13, coat, { sides: 6 });
  b.ball(0.22, 0.58, 0, 0.1, 0.1, 0.1, 0xfff4e8, { around: 6, stacks: 4 });
  b.ball(0.21, 0.61, 0, 0.11, 0.1, 0.11, tone(coat, 0.75), { around: 6, stacks: 2, half: true });
}

function snowman(b: LandBuilder, x: number, z: number, yaw: number, size: number): void {
  b.shadow(x, z, 0.36 * size, 0.36 * size, 0.9 * size, 0, 0.3);
  b.at(
    x,
    z,
    yaw,
    () => {
      b.ball(0, 0.32, 0, 0.4, 0.37, 0.4, 0xf6f9ff, { around: 10, stacks: 7 });
      b.ball(0, 0.82, 0, 0.29, 0.27, 0.29, 0xf6f9ff, { around: 9, stacks: 6 });
      b.ball(0, 1.2, 0, 0.21, 0.2, 0.21, 0xf6f9ff, { around: 9, stacks: 6 });
      b.tube([0, 1.2, 0.18], [0, 1.17, 0.46], 0.045, 0.005, 0xf08030, { sides: 5 });
      b.cyl(0, 1.34, 0, 0.24, 0.24, 0.03, 0x20263c, { sides: 9 });
      b.cyl(0, 1.36, 0, 0.15, 0.16, 0.22, 0x20263c, { sides: 9 });
      b.cyl(0, 1.0, 0, 0.23, 0.22, 0.09, 0xe04a4a, { sides: 9 });
      b.box(0.13, 0.76, 0.2, 0.09, 0.3, 0.05, 0xe04a4a);
      for (const s of [-1, 1]) {
        b.tube([s * 0.24, 0.86, 0], [s * 0.6, 1.08, 0.06], 0.025, 0.012, 0x5a3c2a, { sides: 3 });
        b.ball(s * 0.075, 1.25, 0.18, 0.025, 0.025, 0.02, 0x20263c, { around: 4, stacks: 3 });
      }
    },
    size,
  );
}

/** The village church: white walls, a slender steeple, a clock. */
function church(b: LandBuilder, x: number, z: number, yaw: number): void {
  const wall = 0xe8e4ec;
  b.shadow(x, z, 1.1, 1.8, 2.8, yaw);
  b.at(x, z, yaw, () => {
    b.box(0, -0.4, -0.5, 1.9, 1.9, 3, wall, { pat: PAT.windows, glow: 0.27, cell: [0.75, 1.5], ao: 0.66 });
    b.inFrame(0, 1.5, -0.5, Math.PI / 2, () => {
      b.gable(0, 0, 0, 3, 1.9, 1.3, 0x5c3c34, { wall });
      b.gable(0, 0.09, 0, 3.02, 1.8, 1.3, 0xf0f5ff, { over: 0.1, pat: PAT.snow });
    });
    b.box(0, -0.4, 1.3, 1.1, 3.6, 1.1, wall, { pat: PAT.plain, ao: 0.66 });
    b.box(0, 0, 1.87, 0.5, 0.9, 0.05, 0x7a4a34);
    b.box(0, 1.2, 1.87, 0.26, 0.5, 0.05, LAMP, { glow: 1 });
    b.inFrame(
      0,
      2.5,
      1.86,
      0,
      () => {
        b.disc(0, 0.02, 0, 0.3, 0.3, 0xfff0c8, { sides: 14, glow: 0.8 });
        b.box(0, 0.03, -0.1, 0.03, 0.02, 0.22, 0x20263c);
        b.box(0.06, 0.03, 0, 0.16, 0.02, 0.03, 0x20263c);
      },
      1,
      Math.PI / 2,
    );
    b.box(0, 3.2, 1.3, 1.26, 0.12, 1.26, 0xf0f5ff);
    b.frustum(0, 3.32, 1.3, 1.2, 1.2, 0, 0, 2.6, 0x4a5a78, { pat: PAT.tiles });
    b.box(0, 5.8, 1.3, 0.05, 0.5, 0.05, 0xf2c14e);
    b.box(0, 6.06, 1.3, 0.24, 0.05, 0.05, 0xf2c14e);
    b.lamp(0, 0.9, 2.4, LAMP, { size: 2, strength: 0.6, reach: 3, pool: 2 });
  });
}

/** The tree in the square, with candles, garlands and a star. */
function festiveTree(b: LandBuilder, x: number, z: number): void {
  fir(b, x, z, 2.2, [0x1c5a40], { snow: 0xf0f5ff, tiers: 4 });
  b.at(x, z, 0, () => {
    for (let i = 0; i < 46; i++) {
      const t = i / 46;
      const r = 1.12 * (1 - t) + 0.05;
      const c = BULBS[i % BULBS.length];
      const [px, py, pz] = [Math.sin(i * 2.4) * r, 0.75 + t * 2.9, Math.cos(i * 2.4) * r];
      b.ball(px, py, pz, 0.075, 0.075, 0.075, c, { around: 5, stacks: 3, glow: 1 });
      if (i % 3 === 0) b.lamp(px, py, pz, c, { size: 0.7, strength: 0.6 });
    }
    b.ball(0, 3.85, 0, 0.2, 0.2, 0.2, 0xfff0a0, { around: 6, stacks: 4, glow: 1 });
    b.lamp(0, 3.85, 0, 0xffe890, { size: 2.4, strength: 0.8, reach: 3 });
    b.lamp(0, 1, 0, LAMP, { size: 5, strength: 0.3, reach: 5, pool: 3.4 });
  });
}

function igloo(b: LandBuilder, x: number, z: number, yaw: number): void {
  b.shadow(x, z, 0.8, 0.8, 0.7, 0, 0.3);
  b.at(x, z, yaw, () => {
    b.ball(0, -0.05, 0, 0.95, 0.85, 0.95, 0xe8f0fc, { half: true, around: 14, stacks: 5, pat: PAT.bricks });
    b.box(0, 0, 0.95, 0.66, 0.5, 0.5, 0xe8f0fc, { pat: PAT.bricks });
    b.box(0, 0, 1.21, 0.4, 0.38, 0.03, 0xffb050, { glow: 0.95 });
    b.lamp(0, 0.25, 1.4, LAMP, { size: 1.5, strength: 0.6, reach: 1.8, pool: 1.2 });
  });
}

function campfire(b: LandBuilder, x: number, z: number): void {
  b.at(x, z, 0.3, () => {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      b.tube([Math.sin(a) * 0.34, 0.04, Math.cos(a) * 0.34], [0, 0.36, 0], 0.06, 0.05, 0x5a3a28, { sides: 5 });
    }
    b.cyl(0, 0.05, 0, 0.2, 0, 0.6, 0xff9a30, { sides: 6, glow: 1 });
    b.cyl(0.03, 0.05, 0, 0.11, 0, 0.74, 0xffe070, { sides: 5, glow: 1 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.4;
      person(b, Math.sin(a) * 0.95, Math.cos(a) * 0.95, a + Math.PI, COATS[i], 0.9);
    }
    b.lamp(0, 0.4, 0, 0xff9a40, { size: 2.8, strength: 0.85, reach: 3.4, pool: 2.4 });
    b.smoke(0, 0.7, 0, 0xb8c0d8, { size: 0.9, rise: 3, strength: 0.34 });
  });
}

export const MONTAGNA: Land = {
  look: {
    depth: 9,
    around: [21, 17],
    scale: 0.9,
    veil: 0.12,
    key: [0xffdccb, 0.34],
    sky: [0x72a6f0, 0.54],
    bounce: [0x7a9ae0, 0.46],
    back: [0xff9a86, 0.3],
    haze: [38, 112],
    window: [0xffb04c, 1.3],
    lit: 0.76,
    lampGain: 0.95,
  },
  build(b) {
    const { rng } = b;
    const taken = new Plots();
    b.ground = relief;
    b.ground = b.terrain(116, 118, (x, z, _y, slope) => {
      const k = noise2(x * 0.35, z * 0.35);
      if (slope > 1.05 + k * 0.4) return [tone(ROCK, 0.8 + k * 0.4), PAT.rock];
      return [tone(SNOW, 0.93 + k * 0.1), PAT.snow];
    });

    // The frozen lake: swept ice with the marks of the skates, and people on it.
    b.blot(LAKE.x, LAKE.z, LAKE.rx * 1.06, LAKE.rz * 1.06, 0x5a9ccc, 1, {
      core: 0.86,
      sides: 34,
      wobble: 0.06,
      lift: 0.06,
    });
    b.blot(LAKE.x + 0.5, LAKE.z + 0.4, LAKE.rx * 0.6, LAKE.rz * 0.6, 0x2f6ca4, 0.55, {
      core: 0.3,
      sides: 22,
      wobble: 0.12,
      lift: 0.07,
    });
    for (let i = 0; i < 9; i++) {
      const r = rng.range(0.7, 2.6);
      const [cx, cz] = [LAKE.x + rng.signed() * 1.1, LAKE.z + rng.signed() * 0.7];
      const from = rng.next() * TAU;
      b.road(
        Array.from({ length: 14 }, (_, k): Point2 => [
          cx + Math.sin(from + k * 0.24) * r,
          cz + Math.cos(from + k * 0.24) * r * 0.8,
        ]),
        0.035,
        0xe8f4ff,
        { soft: 0.02, alpha: 0.6, lift: 0.09 },
      );
    }
    for (const [r, speed, n, first] of [
      [2.4, 0.62, 3, 0],
      [1.4, -0.8, 2, 3],
    ] as const) {
      b.rig(
        (m, t) => void m.makeRotationY(t * speed).setPosition(LAKE.x, 0.36, LAKE.z),
        () => {
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + i * 0.3;
            b.blot(Math.sin(a) * r, Math.cos(a) * r, 0.2, 0.2, 0x16264a, 0.4, { sides: 8, lift: 0.02 });
            person(
              b,
              Math.sin(a) * r,
              Math.cos(a) * r,
              a + (speed > 0 ? Math.PI / 2 : -Math.PI / 2),
              COATS[(first + i) % COATS.length],
            );
          }
        },
      );
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.35;
      lampPost(b, LAKE.x + Math.sin(a) * LAKE.rx * 1.25, LAKE.z + Math.cos(a) * LAKE.rz * 1.28, 1.2, IRON, LAMP, {
        pool: 2.4,
      });
    }
    for (let a = 0; a < TAU; a += 0.35)
      for (const k of [0.3, 0.8, 1.2])
        taken.add(LAKE.x + Math.sin(a) * LAKE.rx * k, LAKE.z + Math.cos(a) * LAKE.rz * k, 0.9);
    igloo(b, -16.6, 7.6, -0.7);
    taken.add(-16.6, 7.6, 1.3);
    campfire(b, -16.6, 1.6);
    taken.add(-16.6, 1.6, 1.6);

    // The village: church, tree, chalets along the ring of its street.
    b.road(RING, 1.5, 0xaebfde, { soft: 0.5, alpha: 0.85, lift: 0.06, closed: true });
    b.blot(-21.6, -7.6, 3.4, 3, 0xaebfde, 0.85, { core: 0.8, lift: 0.055, sides: 22 });
    for (const [x, z] of RING) taken.add(x, z, 0.75);
    church(b, -22.8, -10, 0.35);
    taken.add(-22.8, -10, 1.6);
    taken.add(-22.4, -8.6, 1.4);
    festiveTree(b, -20.4, -6.4);
    taken.add(-20.4, -6.4, 1.8);
    for (const [x, z, yaw] of [
      [-15.9, -6.6, 1.35],
      [-15.6, -10.6, 1.1],
      [-18.4, -13.8, 0.4],
      [-22.6, -15.2, 0.1],
      [-27, -14.8, -0.5],
      [-29.4, -10, -1.3],
      [-29, -5.4, -1.7],
      [-25.4, -1.2, 2.6],
      [-21, -0.1, 3.05],
      [-19.6, -18, 0.2],
      [-24.8, -19, 0],
      [-30.6, -17.6, -0.4],
    ] as const) {
      house(b, x, z, yaw, rng.range(2, 2.7), rng.range(1.7, 2), rng.range(1, 1.5), CHALET);
      taken.add(x, z, 1.7);
    }
    RING.forEach(([x, z], i) => {
      if (i % 7 !== 3) return;
      const [px, pz] = RING[i - 1];
      const l = Math.hypot(x - px, z - pz) || 1;
      lampPost(b, x + ((z - pz) / l) * 0.95, z - ((x - px) / l) * 0.95, 1.4, IRON, LAMP, { pool: 2.6, reach: 4 });
    });
    garland(b, [-18.6, 3.6, -4.8], [-22.4, 3.4, -4.4], 0.5, BULBS);
    garland(b, [-17.6, 3.5, -7.6], [-18.6, 3.6, -4.8], 0.4, BULBS);
    for (const [x, z] of [
      [-18.6, -4.8],
      [-22.4, -4.4],
      [-17.6, -7.6],
    ] as const)
      b.at(x, z, 0, () => b.cyl(0, 0, 0, 0.05, 0.04, 2.7, IRON, { sides: 4 }));
    snowman(b, -18.6, -7.9, 0.3, 1);
    snowman(b, 16.4, 2.6, -0.4, 1.15);
    snowman(b, -15.4, -3.4, 0.6, 0.8);
    for (let i = 0; i < 14; i++) {
      const a = rng.next() * TAU;
      const r = rng.range(1.6, 3.1);
      const [x, z] = [-20.8 + Math.sin(a) * r, -6.8 + Math.cos(a) * r];
      b.at(x, z, rng.next() * TAU, () => person(b, 0, 0, 0, rng.pick(COATS)));
    }
    ride(b, RING, { speed: 0.9, start: 0.3 }, () => {
      // A sleigh and its horse.
      b.blot(-0.2, 0, 1.2, 0.4, 0x16264a, 0.36, { sides: 10 });
      for (const s of [-1, 1])
        b.tube([-1.1, 0.06, s * 0.22], [-0.1, 0.06, s * 0.22], 0.03, 0.03, 0xf2c14e, { sides: 4 });
      b.frustum(-0.62, 0.14, 0, 0.8, 0.44, 0.96, 0.52, 0.3, 0xc83a3a);
      b.inFrame(0, 0.24, 0, Math.PI / 2, () => person(b, 0, -0.6, 0, 0x3a6a5a, 0.9));
      b.ball(0.5, 0.46, 0, 0.36, 0.17, 0.15, 0x7a4a30, { around: 7, stacks: 5 });
      b.tube([0.74, 0.5, 0], [0.96, 0.82, 0], 0.09, 0.07, 0x7a4a30, { sides: 5 });
      b.ball(1.04, 0.84, 0, 0.15, 0.08, 0.07, 0x7a4a30, { around: 6, stacks: 4 });
      for (const lx of [0.26, 0.74])
        for (const lz of [-0.09, 0.09]) b.tube([lx, 0.36, lz], [lx, 0, lz], 0.04, 0.03, 0x5a3422, { sides: 4 });
      b.lamp(-0.1, 0.62, 0.26, LAMP, { size: 1, strength: 0.7 });
    });

    // The piste: groomed snow between flags, the tracks of the skis, people coming down.
    b.road(PISTE, 3, 0xf6faff, { soft: 0.7, alpha: 0.75, lift: 0.07 });
    for (const [phase, wide] of [
      [0, 1],
      [1.7, 0.55],
      [3.4, 1.15],
      [4.6, 0.35],
    ] as const) {
      const weave = PISTE.map(([x, z], i): Point2 => [
        x + (phase - 2.3) * 0.22 + Math.sin(i * (0.52 - phase * 0.05) + phase) * wide,
        z,
      ]);
      for (const s of [-0.07, 0.07])
        b.road(
          weave.map(([x, z]): Point2 => [x + s, z]),
          0.04,
          0x9ab2de,
          { soft: 0.03, alpha: 0.5, lift: 0.1 },
        );
      ride(b, weave, { speed: 2.6 + phase * 0.22, start: phase / 5, lift: 0.08 }, () =>
        skier(b, COATS[Math.round(phase)]),
      );
    }
    PISTE.forEach(([x, z], i) => {
      taken.add(x, z, 1.9);
      if (i % 4 !== 0) return;
      for (const s of [-1, 1]) {
        b.at(x + s * 1.75, z, 0, () => {
          b.cyl(0, 0, 0, 0.025, 0.02, 0.8, 0xf4f4f8, { sides: 3 });
          b.tri([0, 0.5, 0.01], [0.36, 0.64, 0.01], [0, 0.8, 0.01], (i / 4) % 2 ? 0xe04a4a : 0x3a8ae0);
          b.tri([0.36, 0.64, -0.01], [0, 0.5, -0.01], [0, 0.8, -0.01], (i / 4) % 2 ? 0xe04a4a : 0x3a8ae0);
        });
      }
    });

    // The chairlift beside it.
    const high = (x: number, z: number): number => relief(x, z) + 2.7;
    const lane = (s: number): Point2[] => LIFT.map(([x, z]): Point2 => [x + s * 0.5, z]);
    for (const s of [-1, 1]) {
      const line = curve(lane(s), 2.4);
      for (let i = 1; i < line.length; i++) {
        const [p, q] = [line[i - 1], line[i]];
        b.tube([p[0], high(...p), p[1]], [q[0], high(...q), q[1]], 0.022, 0.022, 0x20283c, { sides: 3 });
      }
      for (let i = 0; i < 4; i++) {
        ride(b, s > 0 ? line : [...line].reverse(), { speed: 1.1, start: i / 4, height: high }, () => {
          b.tube([0, 0.05, 0], [0, -0.72, 0], 0.025, 0.025, 0x3a4256, { sides: 4 });
          b.box(-0.05, -1.02, 0, 0.3, 0.05, 0.7, 0xd84a4a);
          b.box(-0.2, -1.02, 0, 0.05, 0.4, 0.7, 0xd84a4a);
          if (i % 4 !== 3)
            b.inFrame(0, -1.02, 0, Math.PI / 2, () =>
              person(b, 0.16, 0, 0, COATS[(i + (s > 0 ? 0 : 3)) % COATS.length], 0.86),
            );
        });
      }
    }
    for (let i = 0; i <= 5; i++) {
      const [x, z] = [
        LIFT[0][0] + ((LIFT[1][0] - LIFT[0][0]) * i) / 5,
        LIFT[0][1] + ((LIFT[1][1] - LIFT[0][1]) * i) / 5,
      ];
      b.shadow(x, z, 0.12, 0.12, 2, 0, 0.3);
      b.at(x, z, 0, () => {
        b.cyl(0, -0.3, 0, 0.13, 0.09, 3.06, 0x5a6a8a, { sides: 6 });
        b.box(0, 2.66, 0, 1.3, 0.1, 0.12, 0x5a6a8a);
        for (const s of [-1, 1]) b.cyl(s * 0.5, 2.6, 0, 0.1, 0.1, 0.1, 0x2a3048, { sides: 7 });
      });
      taken.add(x, z, 0.8);
    }
    b.at(17.4, 8, 0, () => {
      b.box(0, 0, 0, 2, 1.3, 1.5, 0xc84a3a, { pat: PAT.windows, glow: 0.4, cell: [0.66, 1.3] });
      b.gable(0, 1.3, 0, 2, 1.5, 0.5, 0xf0f5ff, { wall: 0xc84a3a, pat: PAT.snow });
      b.lamp(-1.2, 0.9, 0.9, LAMP, { size: 2, strength: 0.6, reach: 3, pool: 2 });
    });
    taken.add(17.4, 8, 1.7);
    house(b, 25.4, 3.6, -0.6, 2.8, 2, 1.4, CHALET);
    taken.add(25.4, 3.6, 2);
    fence(
      b,
      [
        [22.2, 6.2],
        [23.2, 6.8],
        [24.4, 7],
        [25.8, 6.8],
      ],
      0.5,
      WOOD,
    );

    // Firs under the snow, in woods that leave the pastures open; boulders where it is steep.
    scatter(b, { from: 12, to: 52, step: 1.75 }, (x, z, d) => {
      const wood = noise2(x * 0.09 + 14, z * 0.09);
      if (wood < 0.44 && rng.next() > 0.1) return;
      if (distanceTo(PISTE, x, z) < 2.4 || !taken.claim(x, z, 0.62)) return;
      if (rng.next() < 0.05) boulder(b, x, z, rng.range(0.4, 0.9), rng.range(0.4, 0.9), ROCK);
      else fir(b, x, z, rng.range(1.05, 1.75), NEEDLES, { snow: 0xeaf1ff, far: d > 36 });
    });
    scatter(b, { from: 52, to: 92, step: 3.3 }, (x, z) => {
      if (noise2(x * 0.07 + 14, z * 0.07) < 0.45 || b.ground(x, z) > 15) return;
      fir(b, x, z, rng.range(1.9, 2.8), NEEDLES, { snow: 0xeaf1ff, far: true });
    });
    // Lonely huts up on the slopes, a light in each.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + rng.signed() * 0.15;
      const r = rng.range(32, 62);
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      if (!taken.claim(x, z, 2)) continue;
      house(b, x, z, rng.next() * TAU, 2.6, 2, 1.3, CHALET);
      b.lamp(x, b.ground(x, z) + 1.2, z + 1.6, LAMP, { size: 2.6, strength: 0.6 });
    }
  },
};
