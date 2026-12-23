/** Castello: the valley of the vampires under the red moon, with the castle on its crag, the hamlet, the ruined abbey and the garden of roses. */
import { TAU, smoothstep } from '../../../core/math';
import { PAT, noise2, tone, type LandBuilder, type Point2, type Point3 } from '../builder';
import {
  Plots,
  boulder,
  bush,
  curve,
  deadTree,
  nearTo,
  fence,
  fir,
  flock,
  house,
  lampPost,
  ride,
  scatter,
  sheet,
  statue,
  tombstone,
} from '../props';
import type { HouseLook } from '../props';
import type { Land } from '../types';

const STONE = 0x8a8298;
const STONE_DARK = 0x5c566e;
const SLATE = 0x6a3048;
const IRON = 0x2c2634;
const FLAME = 0xffa048;
const BLOOD = 0xff3a3a;
const WATER = 0xa02838;
const ROSE = 0xe02c40;
const NEEDLES = [0x56827e, 0x5e8a78, 0x4e7480] as const;
const LEAVES = [0x4e7a5a, 0x5a865e, 0x466c52] as const;
const BARK = 0x6a5464;
const GRAVES = [0x8a8498, 0x9a92a4, 0x7a7488] as const;

const HAMLET: HouseLook = {
  walls: [0xb8a08c, 0xa89484, 0xc0a890],
  roofs: [0x6a4450, 0x5a4458, 0x744a4a],
  doors: [0x5a3028, 0x3c3448],
  smoke: 0x9a8494,
};

const RIVER = curve(
  [
    [-90, -66],
    [-56, -46],
    [-38, -30],
    [-28, -16],
    [-24.6, -6],
    [-22.6, -1],
    [-23.6, 5],
    [-27, 12],
    [-24, 22],
    [-8, 29],
    [12, 27],
    [30, 33],
    [56, 30],
    [96, 44],
  ],
  1.2,
);
const BRIDGE = { x: -22.9, z: -2.2 } as const;
const COACH_ROAD = curve(
  [
    [-70, -14],
    [-46, -8],
    [-32, -3.4],
    [-26, -2.2],
    [-19.8, -2.2],
    [-17.2, -4],
    [-16.8, -9],
    [-17, -16],
    [-13, -22.4],
    [-2, -25],
    [12, -24],
    [18, -18.6],
    [18.2, -11],
    [17.6, -4],
    [17.8, 4],
    [18.6, 12],
    [26, 22],
    [44, 26],
    [74, 22],
  ],
  0.8,
);
const toRiver = nearTo(RIVER, 3.4);
const toRoad = nearTo(COACH_ROAD, 3.5);
const CRAG = { x: -21.6, z: -12.4, r: 5 } as const;
/** The lake that mirrors the moon. */
const LAKE = { x: 4, z: -40, rx: 15, rz: 9 } as const;

const deckAt = (x: number, z: number): boolean => Math.abs(x - BRIDGE.x) < 3.2 && Math.abs(z - BRIDGE.z) < 1.6;

function relief(x: number, z: number): number {
  const d = Math.hypot(x, z);
  let y = 1.1 + noise2(x * 0.06 + 4, z * 0.06) * 1.7 + (noise2(x * 0.19, z * 0.19 + 8) - 0.5) * 0.7;
  // Crags beyond the woods.
  y += smoothstep(38, 86, d) * 17 * noise2(x * 0.055 + 2, z * 0.055 + 6) ** 2;
  // Level ground: the hamlet, the bridge, the abbey, the garden, the road.
  const level = (cx: number, cz: number, r: number, h: number): void => {
    y += (h - y) * smoothstep(r + 2, r, Math.hypot(x - cx, z - cz));
  };
  level(-19.4, 4, 4.4, 1.2);
  level(22, -8.4, 5.2, 1.5);
  level(20.8, 2, 4.6, 1.2);
  y += (1.25 - y) * smoothstep(3.4, 0.8, toRoad(x, z)) * 0.8;
  level(BRIDGE.x, BRIDGE.z, 3.2, 1.2);
  // The crag of the castle, its sides sheer.
  const crag = Math.hypot(x - CRAG.x, (z - CRAG.z) * 1.05) / CRAG.r + (noise2(x * 0.6, z * 0.6) - 0.5) * 0.24;
  y += (3.4 - y) * smoothstep(1.16, 0.86, crag);
  const lake = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) + (noise2(x * 0.2, z * 0.2) - 0.5) * 0.3;
  y += (0 - y) * smoothstep(1.24, 0.94, lake);
  y += (0 - y) * smoothstep(3.3, 1.5, toRiver(x, z));
  return y;
}

function flame(b: LandBuilder, x: number, y: number, z: number, size: number, pool = 1.6): void {
  b.cyl(x, y, z, 0.1 * size, 0, 0.42 * size, 0xff8a30, { sides: 5, glow: 1 });
  b.cyl(x, y, z, 0.055 * size, 0, 0.5 * size, 0xffe080, { sides: 4, glow: 1 });
  b.lamp(x, y + 0.2 * size, z, FLAME, { size: 1.9 * size, strength: 0.75, reach: 3.4 * size, pool });
}

/** A round tower with a corbelled crown and a pointed roof. */
function tower(b: LandBuilder, x: number, z: number, r: number, h: number, roof: number): void {
  b.cyl(x, -1.6, z, r * 1.18, r, 1.9, STONE_DARK, { sides: 10, pat: PAT.rock, cap: false });
  b.cyl(x, 0.2, z, r, r * 0.92, h, STONE, {
    sides: 10,
    pat: PAT.windows,
    glow: 0.31 + (r % 0.2),
    cell: [1.05, 1.25],
    ao: 0.6,
    cap: false,
  });
  b.cyl(x, h + 0.1, z, r * 0.94, r * 1.24, 0.32, STONE_DARK, { sides: 10, cap: false });
  b.cyl(x, h + 0.42, z, r * 1.24, r * 1.24, 0.3, STONE, { sides: 10 });
  for (let i = 0; i < 10; i++)
    b.box(
      x + Math.sin((i / 10) * TAU) * r * 1.13,
      h + 0.7,
      z + Math.cos((i / 10) * TAU) * r * 1.13,
      0.22,
      0.22,
      0.22,
      STONE,
    );
  b.cyl(x, h + 0.66, z, r * 1.02, 0, roof, SLATE, { sides: 10, pat: PAT.tiles });
  b.tube([x, h + 0.6 + roof, z], [x, h + 1.3 + roof, z], 0.035, 0.02, IRON, { sides: 4 });
  b.lamp(x, h * 0.7, z + r * 1.3, FLAME, { size: r * 3, strength: 0.32, reach: 3 });
}

/** The castle itself: a keep and its towers, a gate with a tongue of red light. */
function castle(b: LandBuilder, x: number, z: number, yaw: number): void {
  b.shadow(x, z, 3, 2.6, 4.4, yaw, 0.4);
  b.at(x, z, yaw, () => {
    b.box(0, -0.6, 0, 6.2, 0.75, 5, STONE_DARK, { pat: PAT.cobbles });
    // Curtain wall with its battlements.
    const corners: readonly Point2[] = [
      [-2.9, 2.3],
      [2.9, 2.3],
      [2.9, -2.3],
      [-2.9, -2.3],
    ];
    corners.forEach(([ax, az], i) => {
      const [bx, bz] = corners[(i + 1) % 4];
      const l = Math.hypot(bx - ax, bz - az);
      b.inFrame((ax + bx) / 2, 0, (az + bz) / 2, -Math.atan2(bz - az, bx - ax), () => {
        b.box(0, -0.6, 0, l, 1.9, 0.36, STONE, { pat: PAT.bricks, ao: 0.6 });
        for (let k = 0; k < l / 0.44; k++) b.box(-l / 2 + 0.22 + k * 0.44, 1.3, 0, 0.24, 0.22, 0.38, STONE);
      });
    });
    tower(b, -2.9, 2.3, 0.62, 2.1, 1.5);
    tower(b, 2.9, 2.3, 0.62, 2.1, 1.5);
    tower(b, -2.9, -2.3, 0.72, 3.2, 1.9);
    tower(b, 2.9, -2.3, 0.66, 2.7, 1.7);
    // The keep, with a spire at its side.
    b.box(-0.1, 0, -0.8, 2.9, 3.1, 2.2, STONE, { pat: PAT.windows, glow: 0.42, cell: [0.72, 1.03], ao: 0.6 });
    b.gable(-0.1, 3.1, -0.8, 2.9, 2.2, 1.6, SLATE, { wall: STONE });
    tower(b, 1.5, -0.2, 0.68, 4.5, 2.2);
    tower(b, -1.6, -1.4, 0.5, 3.9, 1.8);
    // The gate.
    for (const s of [-1, 1]) b.box(s * 0.66, -0.6, 2.46, 0.42, 2.5, 0.5, STONE_DARK, { pat: PAT.bricks });
    b.box(0, 1.4, 2.46, 1.7, 0.5, 0.5, STONE_DARK, { pat: PAT.bricks });
    b.box(0, -0.1, 2.4, 0.9, 1.5, 0.3, 0xff5a3a, { glow: 0.85 });
    for (let i = 0; i < 4; i++) b.box(-0.33 + i * 0.22, -0.1, 2.58, 0.05, 1.5, 0.05, IRON);
    b.lamp(0, 0.6, 3.1, BLOOD, { size: 3, strength: 0.6, reach: 3.6 });
    for (const s of [-1, 1]) {
      flame(b, s * 0.66, 1.92, 2.6, 0.9, 0);
      sheet(
        b,
        [s * 1.66 - 0.24, 0.1, 2.54],
        [s * 1.66 + 0.24, 0.1, 2.54],
        [s * 1.66 + 0.24, 1.2, 2.52],
        [s * 1.66 - 0.24, 1.2, 2.52],
        0xb8283a,
      );
    }
  });
}

/** The bridge over the red river, three arches of old stone. */
function bridge(b: LandBuilder): void {
  b.inFrame(BRIDGE.x, 0, BRIDGE.z, 0, () => {
    b.box(0, 0.98, 0, 6.6, 0.3, 1.5, STONE_DARK, { pat: PAT.cobbles });
    for (const s of [-1, 1]) {
      b.box(0, 1.28, s * 0.72, 6.6, 0.3, 0.16, STONE, { pat: PAT.bricks });
      for (const x of [-3.2, -1.1, 1.1, 3.2]) {
        b.box(x, 1.2, s * 0.72, 0.3, 0.56, 0.3, STONE);
        if (Math.abs(x) > 2) flame(b, x, 1.76, s * 0.72, 0.8, 0);
      }
      // The arches, stepped in from pier to pier.
      for (const x of [-2.1, 0, 2.1])
        for (let k = 0; k < 6; k++) {
          const t = (k + 0.5) / 6;
          b.box(
            x - 1 + t * 2,
            0.98 - 0.62 * Math.abs(t * 2 - 1) ** 2.4,
            s * 0.6,
            0.35,
            0.62 * Math.abs(t * 2 - 1) ** 2.4 + 0.02,
            0.28,
            tone(STONE, 0.86),
          );
        }
    }
    for (const x of [-1.05, 1.05]) b.box(x, -0.4, 0, 0.34, 1.4, 1.9, STONE_DARK, { pat: PAT.bricks });
  });
}

/** A black coach with two horses, its lanterns lit. */
function coach(b: LandBuilder): void {
  b.blot(0, 0, 1.5, 0.52, 0x05030c, 0.45, { core: 0.4, sides: 12 });
  const wheel = (x: number, z: number, r: number): void =>
    b.inFrame(
      x,
      r,
      z,
      0,
      () => b.cyl(0, -0.03, 0, r, r, 0.06, 0xb08a48, { sides: 10, top: IRON }),
      1,
      z > 0 ? Math.PI / 2 : -Math.PI / 2,
    );
  for (const z of [-0.36, 0.36]) {
    wheel(-0.86, z, 0.24);
    wheel(-0.06, z, 0.2);
  }
  b.frustum(-0.5, 0.3, 0, 0.66, 0.46, 0.96, 0.6, 0.5, 0x3a2238, { ao: 0.7 });
  b.box(-0.5, 0.8, 0, 1.06, 0.07, 0.68, 0x2a1a2c);
  b.box(-0.5, 0.86, 0, 0.5, 0.12, 0.4, 0x7a5a40);
  for (const s of [-1, 1]) b.box(-0.5, 0.52, s * 0.28, 0.36, 0.22, 0.03, 0xff8a4a, { glow: 0.95 });
  b.box(0.1, 0.42, 0, 0.26, 0.2, 0.4, 0x3a2238);
  b.cyl(0.08, 0.6, 0, 0.14, 0.08, 0.3, 0x1a1420, { sides: 6 });
  b.ball(0.08, 0.96, 0, 0.08, 0.09, 0.08, 0xd8c0b8, { around: 5, stacks: 4 });
  b.cyl(0.08, 1.02, 0, 0.09, 0.08, 0.14, 0x1a1420, { sides: 6 });
  for (const z of [-0.36, 0.36]) {
    b.ball(0, 0.7, z, 0.06, 0.08, 0.06, FLAME, { around: 5, stacks: 3, glow: 1 });
    b.lamp(0, 0.7, z, FLAME, { size: 1.5, strength: 0.8, reach: 1.6, pool: 1.3 });
  }
  for (const z of [-0.19, 0.19]) {
    const hide = z > 0 ? 0x3a3040 : 0x4a3a44;
    b.ball(0.96, 0.5, z, 0.34, 0.15, 0.12, hide, { around: 7, stacks: 5 });
    b.tube([1.2, 0.56, z], [1.4, 0.84, z], 0.09, 0.06, hide, { sides: 5 });
    b.ball(1.48, 0.85, z, 0.14, 0.07, 0.06, hide, { around: 6, stacks: 4 });
    for (const x of [0.74, 1.16])
      for (const s of [-0.05, 0.05])
        b.tube([x, 0.44, z + s], [x + (s > 0 ? 0.08 : -0.06), 0, z + s], 0.04, 0.03, hide, { sides: 4 });
  }
}

/** People of the hamlet on their way to the castle, torches and pitchforks in hand. */
function mob(b: LandBuilder, count: number): void {
  const { rng } = b;
  for (let i = 0; i < count; i++) {
    const [x, z] = [-i * 0.46 + rng.signed() * 0.1, (i % 2 ? 0.24 : -0.24) + rng.signed() * 0.08];
    const coat = rng.pick([0x8a5a44, 0x5a6a80, 0x7a7048, 0x8a4450]);
    b.blot(x, z, 0.18, 0.18, 0x05030c, 0.4, { sides: 7 });
    b.cyl(x, 0, z, 0.14, 0.08, 0.4, coat, { sides: 6 });
    b.ball(x, 0.48, z, 0.085, 0.09, 0.085, 0xe0b49c, { around: 6, stacks: 4 });
    b.cyl(x, 0.52, z, 0.14, 0.05, 0.08, tone(coat, 0.6), { sides: 7 });
    b.tube([x + 0.14, 0.24, z], [x + 0.18, 0.78, z], 0.018, 0.018, 0x7a5a40, { sides: 3 });
    if (i % 3 === 1)
      for (const s of [-0.06, 0, 0.06])
        b.tube([x + 0.18, 0.76, z + s], [x + 0.19, 0.96, z + s], 0.012, 0.008, 0xc0c4d0, { sides: 3 });
    else flame(b, x + 0.18, 0.78, z, 0.42, 0.9);
  }
}

/** What is left of the abbey: arcades open to the sky and the wall with the rose window. */
function abbey(b: LandBuilder, x: number, z: number, yaw: number): void {
  const { rng } = b;
  b.at(x, z, yaw, () => {
    b.box(0, -0.3, 0, 5.8, 0.36, 9, STONE_DARK, { pat: PAT.cobbles });
    b.plot(0, 0.6, 1.5, 7, 0, 0x9a2c3c, { alpha: 0.6, lift: 0.09, soft: 0.1 });
    const pillar = (px: number, pz: number, h: number): void =>
      b.cyl(px, 0, pz, 0.27, 0.22, h, STONE, { sides: 8, ao: 0.6 });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const pz = -2.6 + i * 1.6;
        const whole = i < 3 + (s > 0 ? 1 : 0);
        pillar(s * 2.3, pz, whole ? 2.3 : rng.range(0.5, 1.7));
        if (!whole || i === 0) continue;
        // A pointed arch back to the pillar before.
        const from: Point3 = [s * 2.3, 2.2, pz];
        const tip: Point3 = [s * 2.3, 3.25, pz - 0.8];
        const to: Point3 = [s * 2.3, 2.2, pz - 1.6];
        const bow = (p: Point3, q: Point3, out: number): void => {
          const m: Point3 = [p[0], (p[1] + q[1]) / 2 + 0.24, (p[2] + q[2]) / 2 + out];
          b.tube(p, m, 0.17, 0.16, STONE, { sides: 6 });
          b.tube(m, q, 0.16, 0.15, STONE, { sides: 6 });
        };
        bow(from, tip, 0.14);
        bow(to, tip, -0.14);
        b.box(s * 2.3, 3.2, pz - 0.8, 0.36, 0.34, 1.7, tone(STONE, 0.94), { pat: PAT.bricks });
      }
    }
    // The wall at the end: two shoulders, a gable and the window between them.
    const wall = -3.8;
    for (const s of [-1, 1]) {
      b.box(s * 2, 0, wall, 1.6, 3.4, 0.5, STONE, { pat: PAT.bricks, ao: 0.6 });
      b.frustum(s * 2.7, 0, wall, 0.7, 0.8, 0.4, 0.6, 3.9, STONE_DARK, { pat: PAT.bricks });
      b.frustum(s * 2.7, 3.9, wall, 0.44, 0.6, 0, 0, 1, STONE);
    }
    b.box(0, 0, wall, 2.6, 1.7, 0.5, STONE, { pat: PAT.bricks, ao: 0.6 });
    b.box(0, 3.75, wall, 3.4, 0.4, 0.5, STONE, { pat: PAT.bricks });
    b.frustum(0, 4.1, wall, 3.4, 0.5, 0.5, 0.4, 1.3, STONE, { pat: PAT.bricks });
    b.inFrame(0, 2.72, wall + 0.1, 0, () => {
      const at = (i: number, r: number, y: number): Point3 => [
        Math.sin((i / 12) * TAU) * r,
        Math.cos((i / 12) * TAU) * r,
        y,
      ];
      for (let i = 0; i < 12; i++) {
        b.tube(at(i, 1.05, 0), at(i + 1, 1.05, 0), 0.12, 0.12, tone(STONE, 1.14), { sides: 5 });
        if (i % 2 === 0) b.tube([0, 0, 0], at(i, 1.05, 0), 0.05, 0.05, STONE, { sides: 4 });
        if (i % 5 !== 3)
          b.tri([0, 0, -0.04], at(i + 1, 1, -0.04), at(i, 1, -0.04), [0xff4a4a, 0xff9a4a, 0xc84aa8][i % 3], {
            glow: 0.85,
          });
      }
      b.ball(0, 0, 0, 0.2, 0.2, 0.1, tone(STONE, 1.14), { around: 7, stacks: 4 });
      b.lamp(0, 0, 0.6, 0xff6a5a, { size: 4, strength: 0.5, reach: 5 });
    });
    b.lamp(0, 0.3, -1.4, 0xff6a5a, { size: 1.4, strength: 0.4, reach: 4.4, pool: 3 });
    // The altar and its candles.
    b.box(0, 0.06, -2.5, 1.5, 0.6, 0.7, tone(STONE, 1.1));
    b.box(0, 0.66, -2.5, 1.7, 0.09, 0.86, STONE);
    for (const cx of [-0.6, -0.3, 0.3, 0.6]) {
      b.cyl(cx, 0.75, -2.5, 0.045, 0.04, 0.24, 0xf0e4d8, { sides: 5 });
      b.lamp(cx, 1.05, -2.5, FLAME, { size: 0.8, strength: 0.9 });
    }
    b.lamp(0, 1, -2.2, FLAME, { size: 1.6, strength: 0.4, reach: 3, pool: 1.8 });
    for (const [px, pz, k] of [
      [-1.2, 2.4, 0.3],
      [1.3, 3.3, 0.36],
      [0.4, 3.9, 0.24],
      [2, 1.4, 0.26],
    ] as const)
      b.rock(px, 0, pz, k, k * 0.9, STONE);
  });
}

/** The garden of roses: beds in rings round a fountain that does not run with water. */
function roseGarden(b: LandBuilder, x: number, z: number): void {
  const { rng } = b;
  b.blot(x, z, 4.7, 4.7, 0x5c4a58, 1, { core: 0.88, sides: 36, pat: PAT.cobbles, lift: 0.05 });
  b.at(x, z, 0, () => {
    for (const [r, n] of [
      [1.95, 20],
      [2.75, 28],
      [3.6, 36],
    ] as const) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        // Four paths lead to the fountain.
        if (Math.abs(Math.sin(a * 2)) < 0.9 / r) continue;
        const [px, pz] = [Math.sin(a) * r, Math.cos(a) * r];
        const k = rng.range(0.24, 0.31);
        b.ball(px, 0, pz, k, k * 1.35, k, tone(rng.pick(LEAVES), rng.range(0.9, 1.15)), {
          around: 6,
          stacks: 3,
          half: true,
          pat: PAT.leaves,
        });
        for (let j = 0; j < 4; j++) {
          const t = rng.next() * TAU;
          b.ball(
            px + Math.sin(t) * k * 0.6,
            k * rng.range(0.85, 1.25),
            pz + Math.cos(t) * k * 0.6,
            0.085,
            0.075,
            0.085,
            tone(ROSE, rng.range(0.85, 1.2)),
            { around: 5, stacks: 3, glow: 0.24 },
          );
        }
      }
    }
    b.cyl(0, 0, 0, 1.18, 1.14, 0.36, STONE, { sides: 12, top: STONE_DARK });
    b.cyl(0, 0.36, 0, 1.18, 1.18, 0.07, tone(STONE, 1.14), { sides: 12 });
    b.cyl(0, 0.44, 0, 0.98, 0.98, 0.02, 0xc02838, { sides: 12, glow: 0.4 });
    b.cyl(0, 0.44, 0, 0.18, 0.13, 0.8, STONE, { sides: 7 });
    b.cyl(0, 1.2, 0, 0.16, 0.52, 0.2, STONE, { sides: 10 });
    b.cyl(0, 1.41, 0, 0.45, 0.45, 0.02, 0xd83040, { sides: 10, glow: 0.5 });
    b.cyl(0, 1.41, 0, 0.09, 0.05, 0.34, STONE, { sides: 6 });
    b.ball(0, 1.82, 0, 0.13, 0.13, 0.13, ROSE, { around: 7, stacks: 5, glow: 0.5 });
    for (let i = 0; i < 8; i++) {
      const [sx, cz] = [Math.sin((i / 8) * TAU), Math.cos((i / 8) * TAU)];
      b.tube([sx * 0.5, 1.38, cz * 0.5], [sx * 0.66, 0.46, cz * 0.66], 0.03, 0.05, 0xe03848, { sides: 3, glow: 0.5 });
    }
    b.lamp(0, 1.2, 0, BLOOD, { size: 4, strength: 0.4, reach: 4, pool: 2.4 });
  });
  for (const [dx, dz, yaw] of [
    [-3.4, -3.4, 0.7],
    [3.4, -3.4, -0.7],
  ] as const)
    statue(b, x + dx, z + dz, yaw, STONE, { size: 0.9, winged: true });
  for (const [dx, dz] of [
    [-3.2, 3.2],
    [3.2, 3.2],
    [0, -4.4],
    [0, 4.4],
  ] as const)
    lampPost(b, x + dx, z + dz, 1.5, IRON, FLAME, { pool: 2.4, reach: 3.6 });
}

/** The mill on the river; its wheel is a moving part. */
function mill(b: LandBuilder, x: number, z: number, yaw: number): void {
  house(b, x, z, yaw, 2.1, 1.8, 1.7, HAMLET);
  const [ox, oz] = [x - Math.cos(yaw) * 1.36, z + Math.sin(yaw) * 1.36];
  b.rig(
    (m, t) => void m.makeRotationX(t * 0.7).setPosition(ox, 1.1, oz),
    () => {
      const at = (i: number, r: number, dx: number): Point3 => [
        dx,
        Math.cos((i / 10) * TAU) * r,
        Math.sin((i / 10) * TAU) * r,
      ];
      for (const dx of [-0.2, 0.2])
        for (let i = 0; i < 10; i++) {
          b.tube(at(i, 1, dx), at(i + 1, 1, dx), 0.05, 0.05, 0x7a5a48, { sides: 4 });
          if (i % 2 === 0) b.tube([dx, 0, 0], at(i, 1, dx), 0.04, 0.04, 0x7a5a48, { sides: 4 });
        }
      for (let i = 0; i < 10; i++)
        b.quad(at(i, 1.12, -0.24), at(i, 1.12, 0.24), at(i, 0.78, 0.24), at(i, 0.78, -0.24), 0x8a6850);
      for (let i = 0; i < 10; i++)
        b.quad(at(i, 1.12, 0.24), at(i, 1.12, -0.24), at(i, 0.78, -0.24), at(i, 0.78, 0.24), 0x8a6850);
    },
  );
}

export const CASTELLO: Land = {
  look: {
    depth: 10,
    around: [21, 17],
    scale: 0.9,
    veil: 0.08,
    key: [0xffc8bc, 0.52],
    sky: [0x9c88cc, 0.5],
    bounce: [0x7a2840, 0.44],
    back: [0xff3c34, 0.42],
    haze: [32, 104],
    window: [0xffa448, 1.4],
    lit: 0.62,
    lampGain: 2.3,
    fog: { color: 0x7c3a56, amount: 0.5, top: 2.1 },
  },
  build(b) {
    const { rng } = b;
    const taken = new Plots();
    b.ground = relief;
    b.ground = b.terrain(112, 128, (x, z, y, slope) => {
      const k = noise2(x * 0.34, z * 0.34);
      if (slope > 0.9 || y > 9) return [tone(0x6e6480, 0.8 + k * 0.4), PAT.rock];
      if (y < 0.5) return [tone(0x5a4654, 0.9 + k * 0.2), PAT.grass];
      return [tone(k > 0.6 ? 0x6a5a58 : 0x4c5e58, 0.86 + k * 0.3), PAT.grass];
    });
    const keep = (x: number, z: number, r: number): void => {
      for (let a = 0; a < TAU; a += 0.6)
        for (const k of [0, 0.5, 1]) taken.add(x + Math.sin(a) * r * k, z + Math.cos(a) * r * k, 0.5);
    };

    b.road(RIVER, 3.4, WATER, { soft: 0.3, pat: PAT.water, lift: 0.12 });
    b.road(RIVER, 0.7, 0xff6a5a, { soft: 0.7, add: true, alpha: 0.16, lift: 0.14 });
    for (const [x, z] of RIVER) taken.add(x, z, 2);
    b.disc(LAKE.x, 0.14, LAKE.z, LAKE.rx, LAKE.rz, WATER, { sides: 34, pat: PAT.water, wobble: 0.04 });
    b.disc(LAKE.x + 2, 0.2, LAKE.z, 3, 2.7, 0xff6a50, { sides: 26, glow: 0.8 });
    b.lamp(LAKE.x + 2, 0.6, LAKE.z, 0xff5a48, { size: 13, strength: 0.36 });
    for (let i = 0; i < 9; i++)
      b.blot(LAKE.x + 2 + rng.signed() * 1.4, LAKE.z + 3 + i * 0.5, 2.2 - i * 0.12, 0.12, 0xff6a50, 0.6, {
        add: true,
        sides: 10,
        lift: 0.2,
      });
    keep(LAKE.x, LAKE.z, 13);

    b.road(COACH_ROAD, 1.5, 0x8a7480, { soft: 0.4, pat: PAT.cobbles, lift: 0.05 });
    for (const [x, z] of COACH_ROAD) taken.add(x, z, 1);
    bridge(b);
    keep(BRIDGE.x, BRIDGE.z, 3.2);
    const way = (x: number, z: number): number => (deckAt(x, z) ? 1.3 : b.ground(x, z) + 0.04);
    ride(b, COACH_ROAD, { speed: 1.7, start: 0.16, height: way }, () => coach(b));
    ride(b, COACH_ROAD, { speed: 1.7, start: 0.68, height: way }, () => coach(b));
    ride(b, COACH_ROAD, { speed: 0.42, start: 0.29, height: way }, () => mob(b, 7));

    castle(b, CRAG.x, CRAG.z, 0.34);
    keep(CRAG.x, CRAG.z, 5.6);

    // The hamlet between the river and the stage.
    for (const [x, z, yaw, w, d, h] of [
      [-18.6, 1.2, 0.2, 2, 1.7, 1.5],
      [-18.2, 7.4, -0.3, 2.2, 1.7, 1.6],
      [-20.4, 9.4, 0.5, 1.9, 1.6, 1.5],
      [-17.4, 11.6, 0.1, 2, 1.7, 1.6],
    ] as const) {
      house(b, x, z, yaw, w, d, h, HAMLET);
      keep(x, z, 1.7);
    }
    mill(b, -20.8, 4, 0.1);
    keep(-20.8, 4, 1.8);
    for (const [x, z] of [
      [-17.8, 3.4],
      [-19, 5.8],
      [-19.4, -0.8],
    ] as const) {
      lampPost(b, x, z, 1.4, IRON, FLAME, { pool: 2.6, reach: 4 });
      taken.add(x, z, 0.4);
    }
    b.at(-17.9, 5, 0, () => {
      // The well.
      b.cyl(0, 0, 0, 0.4, 0.38, 0.42, STONE, { sides: 9, top: 0x1a1420, pat: PAT.bricks });
      for (const s of [-1, 1]) b.box(s * 0.36, 0.4, 0, 0.07, 0.6, 0.07, 0x6a4a40);
      b.gable(0, 1, 0, 0.9, 0.7, 0.3, 0x6a4450);
    });
    keep(-17.9, 5, 0.6);

    abbey(b, 22, -8.8, -0.16);
    keep(22, -8.8, 5);
    roseGarden(b, 20.9, 2.4);
    keep(20.9, 2.4, 4.9);
    // Graves between the abbey and the garden, one of them open and lit from below.
    for (let i = 0; i < 34; i++) {
      const [x, z] = [rng.range(17.2, 26), rng.range(-16.4, 12)];
      if (taken.claim(x, z, 0.5)) tombstone(b, x, z, rng.signed() * 0.3, GRAVES, rng.range(0.9, 1.2));
    }
    b.at(18.9, 9.2, -0.2, () => {
      b.box(0, -0.2, 0, 2.5, 0.36, 2.2, STONE_DARK, { pat: PAT.bricks });
      b.box(0, 0.16, -0.1, 1.9, 1.5, 1.6, STONE, { pat: PAT.bricks, ao: 0.6 });
      for (const s of [-1, 1]) b.cyl(s * 0.8, 0.16, 0.86, 0.13, 0.11, 1.5, tone(STONE, 1.14), { sides: 7 });
      b.box(0, 1.66, 0.04, 2.3, 0.18, 2.1, tone(STONE, 1.1));
      b.frustum(0, 1.84, 0.04, 2, 1.8, 0.3, 0.3, 0.8, SLATE, { pat: PAT.tiles });
      b.box(0, 0.16, 0.72, 0.72, 1.2, 0.04, BLOOD, { glow: 0.9 });
      for (let i = 0; i < 4; i++) b.box(-0.27 + i * 0.18, 0.16, 0.76, 0.04, 1.2, 0.04, IRON);
      b.lamp(0, 0.8, 1.2, BLOOD, { size: 3, strength: 0.6, reach: 3.4, pool: 2.4 });
    });
    keep(18.9, 9.2, 1.9);
    fence(
      b,
      [
        [25.6, -3],
        [26.2, 1],
        [26, 5],
        [24.6, 8],
      ],
      0.9,
      IRON,
    );

    // Lonely towers on the crags, a fire on each.
    for (const [x, z] of [
      [21, -20.4],
      [-36, 16],
      [44, -30],
      [-48, -20],
      [30, 44],
      [-20, 50],
      [58, 12],
    ] as const) {
      b.at(x, z, 0, () => {
        b.cyl(0, -1, 0, 1.2, 0.95, 4.6, STONE, { sides: 9, pat: PAT.windows, glow: 0.2, cell: [1.1, 1.3], cap: false });
        b.cyl(0, 3.6, 0, 1, 1.24, 0.5, STONE_DARK, { sides: 9 });
        for (let i = 0; i < 8; i++)
          b.box(Math.sin((i / 8) * TAU) * 1.1, 4.1, Math.cos((i / 8) * TAU) * 1.1, 0.3, 0.3, 0.3, STONE);
        flame(b, 0, 4.1, 0, 1.9, 0);
      });
      keep(x, z, 1.8);
    }

    // The woods: firs in the dark, dead trees, eyes that watch.
    scatter(b, { from: 14, to: 60, step: 2.1 }, (x, z, d) => {
      const y = b.ground(x, z);
      const wood = noise2(x * 0.09 + 3, z * 0.09);
      if (y < 0.7 || y > 11 || !taken.claim(x, z, 0.62)) return;
      const pick = rng.next();
      if (wood > 0.36 && pick < 0.74) {
        fir(b, x, z, rng.range(1.1, 2.1), NEEDLES, { far: d > 34 });
        if (d < 34 && rng.next() < 0.09)
          for (const s of [-0.09, 0.09]) b.lamp(x + 0.5 + s, y + 0.5, z + 0.7, BLOOD, { size: 0.42, strength: 1 });
      } else if (pick < 0.14) deadTree(b, x, z, rng.range(1.2, 2), BARK);
      else if (pick < 0.24) boulder(b, x, z, rng.range(0.25, 0.7), rng.range(0.3, 0.6), STONE_DARK);
      else if (pick < 0.36) bush(b, x, z, rng.range(0.2, 0.42), LEAVES);
      else if (pick < 0.4 && d > 24) house(b, x, z, rng.next() * TAU, 2, 1.7, 1.5, HAMLET);
    });
    scatter(b, { from: 60, to: 96, step: 4.6 }, (x, z) => {
      const y = b.ground(x, z);
      if (y > 0.7 && y < 12) fir(b, x, z, rng.range(2, 3.4), NEEDLES, { far: true, tiers: 2 });
    });
    flock(b, -20, 8, -10, 3.4, { count: 8, color: 0x1c1420, speed: 0.5 });
    flock(b, 21, 7, -6, 3, { count: 6, color: 0x1c1420, way: -1, speed: 0.55 });
    flock(b, 0, 9, -24, 6, { count: 8, color: 0x1c1420, speed: 0.4 });
    for (let i = 0; i < 46; i++) {
      const a = rng.next() * TAU;
      const r = rng.range(15, 34);
      b.wisp(Math.sin(a) * r, rng.range(2, 4.6), Math.cos(a) * r, rng.pick([0xff7a5a, 0xff4a4a, 0xffb070]), {
        size: 0.32,
        strength: 0.75,
        roam: 1.6,
      });
    }
  },
};
