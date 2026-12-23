/** Cimitero: the old graveyard on the hill, its chapel, its crypts and the red candles on the graves. */
import { TAU } from '../../../core/math';
import { PAT, noise2, tone, type LandBuilder, type Point2 } from '../builder';
import {
  Plots,
  boulder,
  bush,
  curve,
  cypress,
  deadTree,
  distanceTo,
  fence,
  flock,
  lampPost,
  scatter,
  sheet,
  statue,
  tombstone,
} from '../props';
import type { Land } from '../types';

const STONES = [0x8a96a0, 0x9aa4a8, 0x7a8894, 0xa4a8a0] as const;
const STONE = 0x929ea8;
const YEW = [0x2e5248, 0x365c4c, 0x284840] as const;
const IRON = 0x2c3440;
const CANDLE = 0xff5a3a;
const GHOSTLY = 0x9affc8;
const LANTERN = 0xffb866;
const BARK = 0x54485a;

/** A votive light on a grave. */
function candle(b: LandBuilder, x: number, z: number): void {
  b.cyl(x, 0, z, 0.06, 0.05, 0.17, 0xd04030, { sides: 6, glow: 0.85 });
  b.lamp(x, 0.2, z, CANDLE, { size: 0.95, strength: 0.8, reach: 1.3, pool: 0.9 });
}

/** A crypt with columns, a pediment and an unearthly light behind the gate. */
function crypt(b: LandBuilder, x: number, z: number, yaw: number, light: number): void {
  b.shadow(x, z, 1.7, 1.5, 2.6, yaw);
  b.at(x, z, yaw, () => {
    b.box(0, -0.1, 0, 3.7, 0.3, 3.4, tone(STONE, 0.8), { pat: PAT.bricks });
    b.box(0, 0.2, 1.5, 2.2, 0.16, 0.8, tone(STONE, 0.9));
    b.box(0, 0.2, -0.2, 2.9, 2.1, 2.4, STONE, { pat: PAT.bricks, ao: 0.6 });
    for (const px of [-1.2, -0.62, 0.62, 1.2])
      b.cyl(px, 0.2, 1.3, 0.15, 0.12, 1.9, tone(STONE, 1.16), { sides: 8, ao: 0.7 });
    b.box(0, 2.1, 0.2, 3.3, 0.22, 3.2, tone(STONE, 1.12));
    b.inFrame(0, 2.32, 0.2, Math.PI / 2, () =>
      b.gable(0, 0, 0, 3.1, 3.1, 0.86, 0x5a6878, { wall: tone(STONE, 1.05), over: 0.12 }),
    );
    b.box(0, 0.3, 1.02, 0.86, 1.5, 0.04, light, { glow: 0.95 });
    for (let i = 0; i < 5; i++) b.box(-0.36 + i * 0.18, 0.3, 1.07, 0.045, 1.5, 0.04, IRON);
    b.box(0, 3.1, 1.6, 0.1, 0.66, 0.1, tone(STONE, 1.2));
    b.box(0, 3.44, 1.6, 0.38, 0.1, 0.1, tone(STONE, 1.2));
    b.lamp(0, 1, 1.5, light, { size: 3.6, strength: 0.6, reach: 3.6, pool: 2.6 });
    for (const s of [-1, 1]) {
      b.cyl(s * 1.55, 0.2, 1.75, 0.2, 0.26, 0.5, tone(STONE, 0.95), { sides: 7 });
      b.ball(s * 1.55, 0.78, 1.75, 0.2, 0.12, 0.2, 0x4a6a58, { around: 6, stacks: 3, pat: PAT.leaves });
    }
  });
}

/** The gothic chapel, candles burning inside. */
function chapel(b: LandBuilder, x: number, z: number, yaw: number): void {
  const wall = 0x8894a4;
  const slate = 0x46546c;
  b.shadow(x, z, 1.8, 3.2, 4.2, yaw);
  b.at(x, z, yaw, () => {
    b.box(0, -0.1, 0, 3.9, 0.36, 7, tone(wall, 0.78), { pat: PAT.bricks });
    b.box(0, 0.2, 0, 2.7, 2.7, 6, wall, { pat: PAT.windows, glow: 0.27, cell: [1.1, 2.7], ao: 0.55 });
    b.inFrame(0, 2.9, 0, Math.PI / 2, () => b.gable(0, 0, 0, 6, 2.7, 2.1, slate, { wall, over: 0.2 }));
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        // Buttresses with their pinnacles.
        const pz = -2.6 + i * 1.72;
        b.frustum(s * 1.55, 0.1, pz, 0.6, 0.42, 0.24, 0.36, 2.5, tone(wall, 0.92), { pat: PAT.bricks });
        b.frustum(s * 1.42, 2.6, pz, 0.26, 0.3, 0, 0, 0.7, tone(wall, 1.1));
      }
    // Front: door, rose window, bell-cote.
    b.box(0, 0.3, 3.02, 0.92, 1.4, 0.08, 0x3a2830);
    b.frustum(0, 1.7, 3.02, 0.92, 0.08, 0.1, 0.08, 0.5, 0x3a2830);
    b.inFrame(
      0,
      3.4,
      3.02,
      0,
      () => {
        b.cyl(0, 0, 0, 0.6, 0.6, 0.06, tone(wall, 1.2), { sides: 14 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          b.disc(Math.sin(a) * 0.32, 0.08, Math.cos(a) * 0.32, 0.17, 0.17, [0xff8a5a, 0x9a7aff, 0x6ad8c0][i % 3], {
            sides: 7,
            glow: 0.95,
          });
        }
        b.disc(0, 0.08, 0, 0.15, 0.15, 0xffe0a0, { sides: 7, glow: 1 });
      },
      1,
      Math.PI / 2,
    );
    b.box(0, 4.7, 2.5, 0.9, 1.3, 0.6, wall, { pat: PAT.bricks });
    b.box(0, 5, 2.5, 0.42, 0.62, 0.66, 0x1a2028);
    b.ball(0, 5.3, 2.5, 0.16, 0.2, 0.16, 0xc89a50, { around: 7, stacks: 4 });
    b.frustum(0, 6, 2.5, 1.06, 0.76, 0, 0, 1.5, slate, { pat: PAT.tiles });
    b.box(0, 7.4, 2.5, 0.07, 0.6, 0.07, 0xd8e0e8);
    b.box(0, 7.68, 2.5, 0.3, 0.07, 0.07, 0xd8e0e8);
    b.lamp(0, 3.4, 3.5, 0xffb070, { size: 3.2, strength: 0.45, reach: 4 });
    for (const s of [-1, 1]) {
      b.box(s * 0.78, 1.3, 3.1, 0.14, 0.24, 0.14, LANTERN, { glow: 1 });
      b.lamp(s * 0.78, 1.4, 3.3, LANTERN, { size: 1.7, strength: 0.7, reach: 3, pool: 1.8 });
      for (let i = 0; i < 3; i++)
        b.lamp(s * 1.7, 1.4, -1.8 + i * 1.75, 0xffa860, { size: 2, strength: 0.32, reach: 2.4, pool: 1.8 });
    }
  });
}

/** A grave dug tonight: the pit, the heap of earth, the shovel and the coffin waiting. */
function openGrave(b: LandBuilder, x: number, z: number, yaw: number): void {
  b.at(x, z, yaw, () => {
    b.box(0, 0.02, 0, 1.24, 0.06, 2.2, 0x4a3a34);
    b.box(0, 0.09, 0, 0.94, 0.012, 1.9, 0x07060a);
    b.ball(1.3, -0.1, 0, 0.7, 0.5, 1.1, 0x5e4a40, { half: true, around: 9, stacks: 3, pat: PAT.rock });
    b.tube([1.2, 0.3, 0.2], [1.55, 1.25, 0.5], 0.035, 0.035, 0x9a7050, { sides: 4 });
    b.box(1.16, 0.2, 0.16, 0.24, 0.26, 0.04, 0xa0a8b4);
    b.inFrame(-1.4, 0.06, 0.1, 0.16, () => {
      b.frustum(0, 0, 0, 0.56, 1.7, 0.7, 1.84, 0.34, 0x6a4632, { pat: PAT.planks, top: 0x7a543c, topPat: PAT.planks });
      b.box(0, 0.35, -0.2, 0.08, 0.03, 0.72, 0xd8b868);
      b.box(0, 0.35, -0.34, 0.34, 0.03, 0.08, 0xd8b868);
    });
  });
  tombstone(b, x + Math.sin(yaw) * -1.5, z + Math.cos(yaw) * -1.5, yaw, STONES, 1.2);
  lampPost(b, x - 1.2, z - 1.4, 1.2, IRON, LANTERN, { pool: 2.6 });
}

function pumpkin(b: LandBuilder, x: number, z: number, r: number, yaw: number): void {
  b.blot(x, z, r * 1.3, r * 1.2, 0x05030c, 0.5, { core: 0.4, sides: 8 });
  b.at(x, z, yaw, () => {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      b.ball(Math.sin(a) * r * 0.42, r * 0.62, Math.cos(a) * r * 0.42, r * 0.55, r * 0.64, r * 0.55, 0xe0742c, {
        around: 6,
        stacks: 4,
      });
    }
    b.tube([0, r * 1.15, 0], [r * 0.14, r * 1.55, 0], r * 0.12, r * 0.08, 0x5a7040, { sides: 4 });
    for (const s of [-1, 1])
      b.tri(
        [s * r * 0.36 - r * 0.17, r * 0.72, r * 0.95],
        [s * r * 0.36 + r * 0.17, r * 0.72, r * 0.95],
        [s * r * 0.36, r * 1.05, r * 0.86],
        0xffd060,
        { glow: 1 },
      );
    b.quad(
      [-r * 0.5, r * 0.42, r * 0.93],
      [r * 0.5, r * 0.42, r * 0.93],
      [r * 0.36, r * 0.6, r * 0.98],
      [-r * 0.36, r * 0.6, r * 0.98],
      0xffd060,
      { glow: 1 },
    );
    b.lamp(0, r * 0.7, r * 1.2, 0xffa040, { size: r * 4, strength: 0.6, reach: r * 5, pool: r * 3 });
  });
}

/** A way carried straight on from the ends that would stop in plain sight, until the haze swallows it. */
function carriedOn(way: readonly Point2[]): Point2[] {
  const beyond = ([x, z]: Point2, [fromX, fromZ]: Point2): Point2[] => {
    if (Math.hypot(x, z) < 50) return [];
    const l = Math.hypot(x - fromX, z - fromZ) || 1;
    return [15, 30, 45].map((s): Point2 => [x + ((x - fromX) / l) * s, z + ((z - fromZ) / l) * s]);
  };
  const last = way.length - 1;
  return [...beyond(way[0], way[1]).reverse(), ...way, ...beyond(way[last], way[last - 1])];
}

export const CIMITERO: Land = {
  look: {
    depth: 7.8,
    around: [21, 17],
    scale: 0.9,
    veil: 0.1,
    key: [0xbcd0ff, 0.5],
    sky: [0x86a0cc, 0.52],
    bounce: [0x3a5450, 0.5],
    back: [0x9ff0d0, 0.16],
    haze: [26, 96],
    window: [0xffa858, 1.25],
    lit: 0.8,
    lampGain: 2.1,
    fog: { color: 0x7f9ba6, amount: 0.66, top: 1.25 },
  },
  build(b) {
    const { rng } = b;
    const taken = new Plots();
    const ways: Point2[][] = [
      curve([
        [-20.5, 60],
        [-21.5, 30],
        [-20.6, 10],
        [-21.4, -4],
        [-20.4, -16],
        [-22, -34],
        [-20, -62],
      ]),
      curve([
        [-62, -2],
        [-40, -5],
        [-21.4, -4],
        [-8, -5],
        [8, -4],
        [18.6, -3.6],
        [40, -2],
        [64, -6],
      ]),
      curve([
        [21.8, -5.8],
        [18.8, -3.4],
        [19.4, 6],
        [22, 20],
        [20, 62],
      ]),
      curve([
        [-20.4, -20],
        [-6, -23],
        [8, -21.5],
        [18, -22],
        [34, -28],
        [60, -30],
      ]),
    ];
    for (const way of ways) {
      const whole = carriedOn(way);
      b.road(whole, 1.7, 0x5a5a5e, { soft: 0.3, lift: 0.03 });
      b.road(whole, 1.3, 0x9a968e, { soft: 0.16, lift: 0.045, pat: PAT.cobbles });
      way.forEach(([x, z], i) => {
        taken.add(x, z, 0.9);
        if (i % 9 !== 4 || Math.hypot(x, z) > 56) return;
        const [px, pz] = way[Math.max(0, i - 1)];
        const l = Math.hypot(x - px, z - pz) || 1;
        const side = i % 18 === 4 ? 1.15 : -1.15;
        const [lx, lz] = [x - ((z - pz) / l) * side, z + ((x - px) / l) * side];
        lampPost(b, lx, lz, 1.7, IRON, LANTERN, { pool: 2.5 });
        taken.add(lx, lz, 0.4);
      });
    }
    chapel(b, 23.4, -10.6, 0.1);
    crypt(b, -25, -9.4, 0.55, GHOSTLY);
    crypt(b, 26.2, 1.2, -0.5, GHOSTLY);
    crypt(b, -25.6, 4.2, 0.95, 0xffb060);
    openGrave(b, -17.6, 2.2, 0.1);
    statue(b, -18.8, -5.8, 0.6, 0xb4c0c4, { winged: true, size: 1.35 });
    statue(b, 17, -5.6, -0.3, 0xb4c0c4, { winged: true, size: 1.2 });
    for (const [x, z, r] of [
      [23.4, -10.6, 4.4],
      [-25, -9.4, 2.8],
      [26.2, 1.2, 2.8],
      [-25.6, 4.2, 2.8],
      [-17.6, 2.2, 2],
      [-18.8, -5.8, 0.9],
      [17, -5.6, 0.9],
    ] as const) {
      for (let a = 0; a < TAU; a += 0.6)
        for (const k of [0.3, 0.75, 1]) taken.add(x + Math.sin(a) * r * k, z + Math.cos(a) * r * k, 0.5);
    }
    for (const [x, z, r] of [
      [22.2, 5.4, 0.42],
      [23.1, 5.9, 0.34],
      [21.5, 6.2, 0.3],
      [-17.2, -8.4, 0.36],
      [17.6, -16.6, 0.4],
      [18.4, -16.1, 0.28],
    ] as const) {
      pumpkin(b, x, z, r, rng.signed() * 0.5);
      taken.add(x, z, r + 0.2);
    }
    // Rows of graves, tidy near the paths and thinning out into the grass.
    for (let j = -30; j <= 26; j++) {
      for (let i = -34; i <= 34; i++) {
        const x = i * 1.62 + noise2(i * 0.7, j * 0.3) * 0.5;
        const z = j * 2.05 + noise2(i * 0.2 + 7, j * 0.9) * 0.6;
        const d = Math.hypot(x, z);
        if (d < 11 || d > 52 || Math.abs(x) + Math.abs(z) * 0.4 < 10) continue;
        if (noise2(x * 0.13 + 3, z * 0.13) < 0.36 || rng.next() < 0.2 || !taken.claim(x, z, 0.5)) continue;
        tombstone(b, x, z, rng.signed() * 0.12, STONES, rng.range(0.9, 1.25));
        if (d > 36) continue;
        if (rng.next() < 0.7) b.blot(x, z + 0.8, 0.46, 0.9, 0x3c3430, 0.7, { core: 0.6, sides: 10, pat: PAT.rock });
        const extra = rng.next();
        if (extra < 0.3) candle(b, x + rng.signed() * 0.2, z + 0.42);
        else if (extra < 0.42) {
          for (let k = 0; k < 3; k++)
            b.ball(x - 0.16 + k * 0.16, 0.14, z + 0.4, 0.1, 0.1, 0.1, rng.pick([0xf0e0f0, 0xd87aa0, 0xf0d070]), {
              around: 5,
              stacks: 3,
            });
        }
      }
    }
    // An iron fence along the walk, broken here and there.
    for (const [x0, x1, z] of [
      [-36, -23, -13.6],
      [-34, -24, 8.6],
      [18, 34, 9.4],
      [-14, 12, -25],
    ] as const) {
      const points: Point2[] = [];
      for (let x = x0; x <= x1; x += 1) if (rng.next() > 0.06) points.push([x, z + Math.sin(x * 0.3) * 0.3]);
      fence(b, points, 0.95, IRON);
      for (const [x, pz] of points) b.frustum(x, 0.95, pz, 0.12, 0.12, 0, 0, 0.22, tone(IRON, 1.4));
    }
    // Trees: bare ones among the graves, yews and cypresses along the walks, woods outside.
    scatter(b, { from: 12, to: 48, step: 5.2 }, (x, z) => {
      if (distanceTo(ways[0], x, z) < 1.3 || !taken.claim(x, z, 0.9)) return;
      const pick = rng.next();
      if (pick < 0.44) deadTree(b, x, z, rng.range(1.9, 3), BARK);
      else if (pick < 0.68) cypress(b, x, z, rng.range(1.5, 2.2), YEW);
      else if (pick < 0.84) boulder(b, x, z, rng.range(0.3, 0.6), rng.range(0.3, 0.6), 0x77848c);
      else bush(b, x, z, rng.range(0.4, 0.7), YEW);
    });
    scatter(b, { from: 48, to: 98, step: 4.6 }, (x, z) => {
      if (noise2(x * 0.06, z * 0.06 + 5) < 0.42) return;
      if (rng.next() < 0.24) deadTree(b, x, z, rng.range(2.6, 3.8), BARK);
      else cypress(b, x, z, rng.range(2, 3), YEW);
    });
    // Cobwebs of mist are in the ground; will-o'-the-wisps drift over it.
    for (let i = 0; i < 70; i++) {
      const a = rng.next() * TAU;
      const r = rng.range(14, 40);
      b.wisp(Math.sin(a) * r, rng.range(0.6, 1.7), Math.cos(a) * r, GHOSTLY, {
        size: i % 4 === 0 ? 1.5 : 0.7,
        strength: 0.85,
        roam: 1.6,
      });
    }
    // Crows on the stones, bats round the chapel.
    for (const [x, y, z] of [
      [-18.8, 2.95, -5.8],
      [23.4, 5.2, -12.4],
    ] as const) {
      b.inFrame(x, y, z, 0.8, () => {
        b.ball(0, 0, 0, 0.18, 0.11, 0.1, 0x1a1c28, { around: 6, stacks: 4 });
        b.ball(0.15, 0.12, 0, 0.08, 0.08, 0.07, 0x1a1c28, { around: 5, stacks: 3 });
        b.tube([0.2, 0.12, 0], [0.3, 0.1, 0], 0.025, 0.005, 0xd0a040, { sides: 3 });
        sheet(b, [-0.14, 0.02, 0.04], [-0.34, -0.06, 0.05], [-0.34, -0.06, -0.05], [-0.14, 0.02, -0.04], 0x14161f);
      });
    }
    flock(b, 22, 7, -8, 2.6, { count: 6, color: 0x2a2436, way: -1, speed: 0.7 });
    flock(b, -23, 5.6, -1, 3, { count: 5, color: 0x2a2436, speed: 0.6 });
  },
};
