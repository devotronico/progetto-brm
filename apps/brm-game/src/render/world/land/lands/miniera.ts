/** La Miniera: the great cavern under the stage, terraces of rock around a glowing lake, and the railway that runs all round it. */
import { TAU, clamp01, smoothstep } from '../../../core/math';
import { PAT, noise2, pickTone, tone, type LandBuilder, type Point3 } from '../builder';
import { Plots, boulder, crystals, curve, flock, garland, lampPost, nearTo, ride, scatter } from '../props';
import type { Land } from '../types';

const ROCK = 0x6a5f82;
const EARTH = 0x8a6448;
const TIMBER = 0x9a6a3e;
const TIMBER_DARK = 0x6a4428;
const IRON = 0x4a4c5e;
const STEEL = 0xa8aec0;
const LAMP = 0xffb050;
const GOLD = 0xffc23a;
const CYAN = 0x4adcff;
const VIOLET = 0xb070ff;

/** Height of the rails over the lake. */
const RAILS = 2.7;
/** The railway: along both sides of the stage, round the cavern behind and in front of it. */
const LINE = curve(
  [
    [-18.2, -13],
    [-18.8, -6],
    [-17.9, 0.5],
    [-18.6, 7],
    [-18.4, 14],
    [-14, 20.5],
    [-4, 23],
    [6, 22],
    [14.5, 20],
    [18.6, 14],
    [18.2, 7],
    [18.9, 0],
    [18, -6.5],
    [18.7, -13],
    [15.5, -19.5],
    [6, -22.5],
    [-5, -21.6],
    [-14.5, -19.5],
  ],
  0.6,
  true,
);
const toLine = nearTo(LINE, 3);
const LAKES = [
  [-22.5, -14.5, 7.5],
  [22, 3.4, 5.6],
  [-3, -30, 9],
  [30, -28, 8],
  [-34, 16, 9],
  [8, 34, 9],
] as const;

function relief(x: number, z: number): number {
  const d = Math.hypot(x, z);
  let raw = noise2(x * 0.075 + 1.3, z * 0.075 + 4.1) * 0.64 + noise2(x * 0.19 + 11, z * 0.19) * 0.36;
  for (const [lx, lz, r] of LAKES) raw -= 0.62 * Math.exp(-(((x - lx) / r) ** 2) - ((z - lz) / r) ** 2);
  raw += smoothstep(26, 64, d) * 1.5;
  // Terraces: flat steps with a steep edge.
  const level = raw * 5.6 - 1.1;
  const step = Math.floor(level);
  let y = (step + smoothstep(0.7, 1, level - step)) * 1.3 + (noise2(x * 0.5, z * 0.5) - 0.5) * 0.24;
  // The railway needs its way clear.
  const near = toLine(x, z);
  if (near < 3 && y > RAILS - 0.9) y += (RAILS - 0.9 - y) * smoothstep(3, 1.3, near);
  return Math.max(y, -1);
}

function railway(b: LandBuilder): void {
  const { rng } = b;
  const n = LINE.length;
  LINE.forEach(([x, z], i) => {
    if (i === 0) return;
    const [px, pz] = LINE[i - 1];
    const l = Math.hypot(x - px, z - pz) || 1;
    const [dx, dz] = [(x - px) / l, (z - pz) / l];
    const yaw = -Math.atan2(dz, dx);
    for (const s of [-1, 1]) {
      const off = s * 0.3;
      b.tube([px - dz * off, RAILS, pz + dx * off], [x - dz * off, RAILS, z + dx * off], 0.045, 0.045, STEEL, {
        sides: 4,
      });
      b.tube(
        [px - dz * off * 1.4, RAILS - 0.2, pz + dx * off * 1.4],
        [x - dz * off * 1.4, RAILS - 0.2, z + dx * off * 1.4],
        0.08,
        0.08,
        TIMBER_DARK,
        { sides: 4 },
      );
    }
    b.inFrame(x, RAILS - 0.12, z, yaw, () =>
      b.box(0, 0, rng.signed() * 0.04, 0.2, 0.08, 1.02, tone(TIMBER, rng.range(0.8, 1.15))),
    );
    // Trestles down to the rock, braced.
    if (i % 3 === 0) {
      const ground = b.ground(x, z);
      const foot = Math.max(-0.4, ground - 0.2);
      if (RAILS - ground > 0.5) {
        for (const s of [-1, 1])
          b.tube(
            [x - dz * s * 0.7, foot, z + dx * s * 0.7],
            [x - dz * s * 0.36, RAILS - 0.2, z + dx * s * 0.36],
            0.085,
            0.075,
            TIMBER,
            { sides: 5 },
          );
        b.tube(
          [x + dz * 0.62, foot + 0.4, z - dx * 0.62],
          [x - dz * 0.42, RAILS - 0.5, z + dx * 0.42],
          0.045,
          0.045,
          TIMBER_DARK,
          { sides: 4 },
        );
        b.tube(
          [x - dz * 0.62, foot + 0.4, z + dx * 0.62],
          [x + dz * 0.42, RAILS - 0.5, z - dx * 0.42],
          0.045,
          0.045,
          TIMBER_DARK,
          { sides: 4 },
        );
      }
      b.blot(x + 0.3, z - 0.3, 0.9, 0.9, 0x05030c, 0.4, { core: 0.2, sides: 8 });
    }
    if (i % 9 === 4) {
      const s = i % 18 === 4 ? 1 : -1;
      const [lx, lz] = [x - dz * s * 0.66, z + dx * s * 0.66];
      b.tube([lx, RAILS - 0.3, lz], [lx, RAILS + 1.05, lz], 0.05, 0.04, TIMBER_DARK, { sides: 4 });
      b.ball(lx, RAILS + 1.12, lz, 0.14, 0.17, 0.14, LAMP, { around: 6, stacks: 4, glow: 1 });
      b.cyl(lx, RAILS + 1.27, lz, 0.13, 0.03, 0.08, IRON, { sides: 6 });
      b.lamp(lx, RAILS + 1.12, lz, LAMP, { size: 2.1, strength: 0.75, reach: 4.4, pool: 2.8 });
    }
  });
  const wheels = (): void => {
    for (const x of [-0.3, 0.3])
      for (const z of [-0.3, 0.3])
        b.inFrame(
          x,
          0.13,
          z,
          0,
          () => b.cyl(0, -0.03, 0, 0.13, 0.13, 0.06, IRON, { sides: 9, top: STEEL }),
          1,
          Math.PI / 2,
        );
  };
  // Two trains: an engine with its lamp and three carts, full of gold or of crystals.
  for (const [t, [start, speed]] of (
    [
      [0.1, 2.1],
      [0.62, 2.1],
    ] as const
  ).entries()) {
    const gap = 1.35 / (n * 0.6);
    for (let k = 0; k < 4; k++) {
      ride(b, LINE, { speed, start: start - k * gap, height: () => RAILS + 0.02 }, () => {
        wheels();
        if (k === 0) {
          b.box(0, 0.2, 0, 1.05, 0.2, 0.62, 0xc84a34);
          b.inFrame(0.12, 0.62, 0, 0, () => b.tube([-0.3, 0, 0], [0.42, 0, 0], 0.23, 0.23, 0x3a4256, { sides: 9 }));
          b.inFrame(0.54, 0.62, 0, 0, () => b.ball(0, 0, 0, 0.03, 0.23, 0.23, 0xf2c14e, { around: 9, stacks: 6 }));
          b.box(-0.36, 0.4, 0, 0.34, 0.62, 0.58, 0xc84a34, { pat: PAT.windows, glow: 0.3, cell: [0.34, 0.62] });
          b.box(-0.36, 1.02, 0, 0.46, 0.06, 0.7, 0x3a4256);
          b.cyl(0.3, 0.8, 0, 0.07, 0.11, 0.34, 0x2a2c3a, { sides: 8 });
          b.ball(0.6, 0.62, 0, 0.09, 0.09, 0.09, 0xfff0c0, { around: 6, stacks: 4, glow: 1 });
          b.lamp(0.66, 0.62, 0, 0xffe0a0, { size: 1.8, strength: 0.9 });
          b.smoke(0.3, 1.2, 0, 0xa89aa8, { size: 0.9, rise: 1.6, puffs: 4, strength: 0.4 });
          b.glass([0.7, 0.62, 0], [0.7, 0.62, 0], [4.2, 0.1, 0.8], [4.2, 0.1, -0.8], 0xffe0a0, [0.3, 0.3, 0, 0]);
          return;
        }
        b.frustum(0, 0.18, 0, 0.68, 0.5, 0.96, 0.74, 0.44, t === 0 ? 0x5a6480 : 0x7a5a48, { pat: PAT.panels });
        b.box(0, 0.6, 0, 1, 0.05, 0.78, IRON);
        const load = t === 0 ? GOLD : k % 2 ? CYAN : VIOLET;
        for (let i = 0; i < 7; i++) {
          const [x, z] = [rng.signed() * 0.3, rng.signed() * 0.2];
          if (t === 0)
            b.ball(x, 0.66, z, 0.15, 0.13, 0.14, tone(load, rng.range(0.8, 1.1)), { around: 5, stacks: 3, glow: 0.2 });
          else
            b.inFrame(
              x,
              0.6,
              z,
              i,
              () => b.cyl(0, 0, 0, 0.08, 0, 0.36, load, { sides: 5, flat: true, glow: 0.7 }),
              1,
              rng.signed() * 0.6,
            );
        }
        if (t === 1) b.lamp(0, 0.8, 0, load, { size: 1.5, strength: 0.5 });
      });
    }
  }
}

/** The mouth of a gallery in the rock, held up by timber, light coming from inside. */
function gallery(b: LandBuilder, x: number, z: number, yaw: number): void {
  b.at(x, z, yaw, () => {
    b.rock(0, -0.3, -1.4, 2.5, 3.4, ROCK, { sides: 8 });
    b.rock(-1.8, -0.3, -0.5, 1.2, 2, tone(ROCK, 0.9));
    b.rock(1.8, -0.3, -0.5, 1.2, 1.8, tone(ROCK, 1.05));
    b.box(0, 0, 0.62, 1.5, 1.7, 0.1, 0xff9a3a, { glow: 0.62 });
    b.box(0, 0, 0.69, 1.1, 1.3, 0.06, 0x1a1016);
    for (const s of [-1, 1]) b.box(s * 0.82, 0, 0.86, 0.26, 1.9, 0.3, TIMBER, { pat: PAT.planks });
    b.box(0, 1.8, 0.86, 2.3, 0.3, 0.36, TIMBER, { pat: PAT.planks });
    b.ball(0, 1.62, 1.1, 0.12, 0.15, 0.12, LAMP, { around: 6, stacks: 4, glow: 1 });
    b.lamp(0, 1.55, 1.3, LAMP, { size: 2.8, strength: 0.7, reach: 4.4, pool: 2.6 });
    for (const s of [-1, 1]) b.tube([s * 0.24, 0.05, 0.7], [s * 0.24, 0.05, 2.6], 0.035, 0.035, STEEL, { sides: 4 });
    for (let i = 0; i < 5; i++) b.box(0, 0, 0.9 + i * 0.36, 0.8, 0.05, 0.13, TIMBER_DARK);
  });
}

/** The headframe over the shaft, its wheel turning. */
function headframe(b: LandBuilder, x: number, z: number): void {
  const y = b.ground(x, z);
  b.shadow(x, z, 1.3, 1.3, 2.4, 0, 0.36);
  b.at(x, z, 0, () => {
    b.box(0, 0.02, 0, 2.1, 0.12, 2.1, TIMBER, { pat: PAT.planks });
    b.box(0, 0.15, 0, 1, 0.02, 1, 0x0c080e);
    const post = (sx: number, sz: number, h: number): Point3 => [sx * (1.1 - h * 0.17), h, sz * (0.95 - h * 0.13)];
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      b.tube(post(sx, sz, 0), post(sx, sz, 4.4), 0.12, 0.1, TIMBER, { sides: 5 });
    for (const h of [1.4, 2.8, 4.2]) {
      for (const s of [-1, 1]) {
        b.tube(post(-1, s, h), post(1, s, h), 0.07, 0.07, TIMBER_DARK, { sides: 4 });
        b.tube(post(s, -1, h), post(s, 1, h), 0.07, 0.07, TIMBER_DARK, { sides: 4 });
        b.tube(post(-1, s, h - 1.3), post(1, s, h), 0.045, 0.045, TIMBER_DARK, { sides: 4 });
      }
    }
    b.tube([0, 0.2, 0], [0, 4.6, 0], 0.025, 0.025, 0x2a2630, { sides: 3 });
    b.box(1.9, 0, 0.4, 1.5, 1.3, 1.5, 0x9a5a40, { pat: PAT.windows, glow: 0.3, cell: [0.75, 1.3] });
    b.gable(1.9, 1.3, 0.4, 1.5, 1.5, 0.6, 0x5a4450, { wall: 0x9a5a40 });
    b.lamp(1, 1.2, 1.4, LAMP, { size: 2.4, strength: 0.7, reach: 4, pool: 2.6 });
    b.lamp(0, 4.8, 0, 0xff6a4a, { size: 1.6, strength: 0.7 });
  });
  b.rig(
    (m, t) => void m.makeRotationZ(t * 0.9).setPosition(x, y + 4.62, z),
    () => {
      const at = (i: number, r: number, dz: number): Point3 => [
        Math.sin((i / 12) * TAU) * r,
        Math.cos((i / 12) * TAU) * r,
        dz,
      ];
      for (let i = 0; i < 12; i++) {
        b.tube(at(i, 0.74, 0), at(i + 1, 0.74, 0), 0.075, 0.075, 0xc84a34, { sides: 4 });
        if (i % 2 === 0) b.tube([0, 0, 0], at(i, 0.72, 0), 0.035, 0.035, STEEL, { sides: 4 });
      }
      b.ball(0, 0, 0, 0.13, 0.13, 0.13, IRON, { around: 6, stacks: 4 });
    },
  );
}

function tent(b: LandBuilder, x: number, z: number, yaw: number, cloth: number): void {
  b.shadow(x, z, 0.9, 0.8, 0.9, yaw, 0.36);
  b.at(x, z, yaw, () => {
    b.quad([-0.95, 0, 0.8], [0.95, 0, 0.8], [0.95, 1.15, 0], [-0.95, 1.15, 0], cloth, { foot: 0.76 });
    b.quad([0.95, 0, -0.8], [-0.95, 0, -0.8], [-0.95, 1.15, 0], [0.95, 1.15, 0], cloth, { foot: 0.76 });
    b.tri([0.95, 0, 0.8], [0.95, 0, -0.8], [0.95, 1.15, 0], 0xffb868, { glow: 0.6 });
    b.tri([0.97, 0, 0.8], [0.97, 0, 0.24], [0.97, 1.13, 0], tone(cloth, 1.1));
    b.tri([0.97, 0, -0.24], [0.97, 0, -0.8], [0.97, 1.13, 0], tone(cloth, 1.1));
    b.tri([-0.95, 0, -0.8], [-0.95, 0, 0.8], [-0.95, 1.15, 0], tone(cloth, 0.8));
    b.lamp(1.2, 0.4, 0, LAMP, { size: 1.8, strength: 0.5, reach: 2.2, pool: 1.5 });
  });
}

/** A miner with a lamp on the helmet. */
function miner(b: LandBuilder, x: number, z: number, yaw: number, coat: number): void {
  b.at(x, z, yaw, () => {
    b.blot(0, 0, 0.24, 0.24, 0x05030c, 0.4, { sides: 8, lift: 0.03 });
    for (const s of [-1, 1]) b.box(s * 0.07, 0, 0, 0.1, 0.2, 0.12, 0x3a3448);
    b.cyl(0, 0.18, 0, 0.17, 0.12, 0.28, coat, { sides: 7 });
    b.ball(0, 0.54, 0, 0.11, 0.11, 0.11, 0xf0c0a0, { around: 6, stacks: 4 });
    b.ball(0, 0.45, 0.06, 0.1, 0.1, 0.07, 0xb86a3a, { around: 6, stacks: 3 });
    b.ball(0, 0.58, 0, 0.14, 0.12, 0.14, GOLD, { around: 7, stacks: 2, half: true });
    b.ball(0, 0.64, 0.12, 0.04, 0.04, 0.04, 0xfff4d0, { around: 5, stacks: 3, glow: 1 });
    b.lamp(0, 0.64, 0.18, 0xffe8b0, { size: 0.9, strength: 0.8, reach: 1.6 });
  });
}

function pickaxe(b: LandBuilder, x: number, z: number, yaw: number, phase: number): void {
  const y = b.ground(x, z);
  const [sx, sz] = [Math.sin(yaw), Math.cos(yaw)];
  b.rig(
    (m, t) => {
      // Up slowly, down in one go.
      const k = (t * 0.75 + phase) % 1;
      const a = k < 0.7 ? -1.1 + 1.6 * smoothstep(0, 0.7, k) : 0.5 - 1.6 * smoothstep(0.7, 0.84, k);
      const [c, s] = [Math.cos(-a), Math.sin(-a)];
      // Turned about x by the swing, then to the way the miner faces.
      m.set(sz, sx * s, sx * c, x + sx * 0.14, 0, c, -s, y + 0.36, -sx, sz * s, sz * c, z + sz * 0.14, 0, 0, 0, 1);
    },
    () => {
      b.tube([0, 0, 0], [0, 0.56, 0], 0.025, 0.022, TIMBER, { sides: 4 });
      b.tube([0, 0.54, -0.02], [0, 0.42, 0.26], 0.04, 0.008, STEEL, { sides: 4 });
      b.tube([0, 0.54, 0.02], [0, 0.46, -0.24], 0.04, 0.008, STEEL, { sides: 4 });
    },
  );
}

function heap(b: LandBuilder, x: number, z: number, r: number, color: number, glow: number): void {
  const { rng } = b;
  b.shadow(x, z, r, r, r * 0.6, 0, 0.36);
  b.at(x, z, 0, () => {
    b.ball(0, -0.1, 0, r, r * 0.7, r, tone(color, 0.7), { half: true, around: 9, stacks: 3 });
    for (let i = 0; i < 26; i++) {
      const a = rng.next() * TAU;
      const p = Math.sqrt(rng.next()) * 1.4;
      const k = r * rng.range(0.1, 0.19);
      b.ball(
        Math.sin(a) * Math.sin(p) * r,
        -0.1 + Math.cos(p) * r * 0.7,
        Math.cos(a) * Math.sin(p) * r,
        k,
        k * 0.85,
        k,
        tone(color, rng.range(0.8, 1.2)),
        { around: 5, stacks: 3, glow },
      );
    }
  });
}

export const MINIERA: Land = {
  look: {
    depth: 9,
    around: [21, 17],
    scale: 0.94,
    veil: 0.03,
    key: [0xffd0a4, 0.36],
    sky: [0x9a86c8, 0.34],
    bounce: [0x2a7a88, 0.5],
    back: [0xff9a50, 0.2],
    haze: [30, 98],
    window: [0xffb04c, 1.3],
    lit: 0.8,
    lampGain: 2.7,
    fog: { color: 0x1c5a62, amount: 0.4, top: 1.1 },
  },
  build(b) {
    const { rng } = b;
    const taken = new Plots();
    b.ground = relief;
    b.ground = b.terrain(104, 132, (x, z, y, slope) => {
      const k = noise2(x * 0.4, z * 0.4);
      if (y < 0.34) return [0x2f7a84, PAT.rock];
      if (slope > 0.62) return [tone(ROCK, 0.8 + k * 0.4), PAT.rock];
      return [tone(k > 0.62 ? ROCK : EARTH, 0.84 + k * 0.34), PAT.rock];
    });
    railway(b);
    for (const [x, z] of LINE) taken.add(x, z, 1.1);
    const keep = (x: number, z: number, r: number): void => taken.add(x, z, r);

    // Left: the great crystals over the lake, a gallery, miners at work.
    for (const [x, z, size, color] of [
      [-22.2, -7.4, 3.4, VIOLET],
      [-23.9, -5.2, 2.2, CYAN],
      [-15.6, -9.4, 1.9, CYAN],
      [-21.6, 2.4, 2.4, CYAN],
      [15.8, -9.6, 1.9, VIOLET],
      [22.6, -1.4, 2.6, VIOLET],
      [21.4, 8.6, 2.2, CYAN],
      [-15.4, 8.8, 1.6, VIOLET],
    ] as const) {
      crystals(b, x, z, size, color, { count: 8 });
      keep(x, z, size * 0.5);
    }
    gallery(b, -22.6, -0.6, 1.2);
    keep(-22.6, -0.6, 2.4);
    heap(b, -15.5, 3.4, 0.85, GOLD, 0.25);
    keep(-15.5, 3.4, 1.1);
    for (const [i, [x, z, yaw, coat]] of (
      [
        [-15.7, -5.8, -0.6, 0x5a7ac8],
        [-15.2, 5.4, 2.7, 0xc85a4a],
        [16, -3.2, 0.5, 0x5a9a6a],
        [15.4, 4.4, -2.6, 0x5a7ac8],
      ] as const
    ).entries()) {
      miner(b, x, z, yaw, coat);
      pickaxe(b, x, z, yaw, i * 0.27);
      boulder(b, x + Math.sin(yaw) * 0.62, z + Math.cos(yaw) * 0.62, 0.34, 0.36, i % 2 ? 0xb88a3a : ROCK);
      keep(x, z, 1.1);
    }

    // Right: the headframe and the camp.
    headframe(b, 23, -9.6);
    keep(23, -9.6, 2.8);
    tent(b, 15.7, -6.4, -0.3, 0xc8b088);
    tent(b, 16.4, 0.6, 0.4, 0x8aa0b0);
    for (const [x, z] of [
      [15.7, -6.4],
      [16.4, 0.6],
    ] as const)
      keep(x, z, 1.3);
    heap(b, 21.6, -5, 0.95, GOLD, 0.25);
    keep(21.6, -5, 1.2);
    gallery(b, 25.6, -3.4, -1.1);
    keep(25.6, -3.4, 2.4);
    gallery(b, 2, -26, 0.1);
    keep(2, -26, 2.4);
    for (const [x, z] of [
      [-14.4, -1.6],
      [15.2, 7.2],
      [-24.6, -10.8],
      [21.4, -13.4],
      [-21.2, 6.4],
    ] as const) {
      lampPost(b, x, z, 1.5, TIMBER_DARK, LAMP, { pool: 3, reach: 4.6 });
      keep(x, z, 0.5);
    }
    for (const [x, z] of [
      [-14.6, 2],
      [-14.9, 2.6],
      [20.4, -6.6],
      [20.9, -7.1],
      [15, -4.7],
    ] as const) {
      b.shadow(x, z, 0.24, 0.24, 0.5, 0, 0.4);
      b.at(x, z, 0, () => {
        b.cyl(0, 0, 0, 0.24, 0.27, 0.3, 0xb4552e, { sides: 9, cap: false });
        b.cyl(0, 0.3, 0, 0.27, 0.24, 0.3, 0xb4552e, { sides: 9, top: 0x7a3c22 });
        b.cyl(0, 0.27, 0, 0.29, 0.29, 0.06, IRON, { sides: 9 });
      });
      keep(x, z, 0.35);
    }
    garland(b, [-14.4, b.ground(-14.4, -1.6) + 1.5, -1.6], [-15.4, b.ground(-15.5, 3.4) + 1.8, 3.2], 0.4, [
      LAMP,
      0xffd890,
    ]);

    // A boat on the lake, its lantern on the water.
    b.rig(
      (m, t) =>
        void m
          .makeRotationY(0.5 + Math.sin(t * 0.3) * 0.12)
          .setPosition(-22.6 + Math.sin(t * 0.17) * 0.7, 0.02, -15.4 + Math.cos(t * 0.13) * 0.5),
      () => {
        b.frustum(0, 0, 0, 0.9, 0.4, 1.7, 0.8, 0.34, TIMBER, { pat: PAT.planks, top: TIMBER_DARK });
        b.inFrame(-0.2, 0.3, 0, Math.PI / 2, () => miner(b, 0, 0, 0, 0xc85a4a));
        b.tube([0.7, 0.3, 0], [0.7, 1, 0], 0.03, 0.03, TIMBER_DARK, { sides: 4 });
        b.ball(0.7, 1.05, 0, 0.12, 0.15, 0.12, LAMP, { around: 6, stacks: 4, glow: 1 });
        b.lamp(0.7, 1.05, 0, LAMP, { size: 2.6, strength: 0.8, reach: 2 });
        b.blot(0.7, 0.4, 1.6, 2.4, LAMP, 0.3, { add: true, pat: PAT.water });
      },
    );

    // The rest of the cavern: stalagmites, crystals, boulders, lanterns, gold in the rock.
    scatter(b, { from: 12.5, to: 46, step: 2.5 }, (x, z, d) => {
      const y = b.ground(x, z);
      if (y < 0.2 || !taken.claim(x, z, 0.7)) return;
      const pick = rng.next();
      if (pick < 0.3) {
        const n = 2 + Math.floor(rng.next() * 3);
        for (let i = 0; i < n; i++) {
          const [px, pz] = [x + rng.signed() * 0.6, z + rng.signed() * 0.6];
          const h = rng.range(0.6, 2.2) * (i === 0 ? 1.2 : 0.7);
          b.cyl(px, b.ground(px, pz) - 0.2, pz, h * 0.24, 0.02, h, tone(ROCK, rng.range(0.85, 1.2)), {
            sides: 6,
            pat: PAT.rock,
            ao: 0.6,
          });
        }
      } else if (pick < 0.48) boulder(b, x, z, rng.range(0.35, 0.9), rng.range(0.4, 0.9), ROCK);
      else if (pick < 0.6) crystals(b, x, z, rng.range(0.7, 1.4), rng.pick([CYAN, VIOLET, CYAN]), { count: 5 });
      else if (pick < 0.68) {
        for (let i = 0; i < 6; i++)
          b.ball(x + rng.signed() * 0.5, y + 0.06, z + rng.signed() * 0.5, 0.13, 0.11, 0.12, GOLD, {
            around: 5,
            stacks: 3,
            glow: 0.35,
          });
        b.lamp(x, y + 0.4, z, GOLD, { size: 1.4, strength: 0.35, reach: 1.6 });
      } else if (pick < 0.73 && d < 40) lampPost(b, x, z, 1.4, TIMBER_DARK, LAMP, { pool: 2.8, reach: 4.4 });
    });
    scatter(b, { from: 46, to: 88, step: 6 }, (x, z) => {
      const y = b.ground(x, z);
      if (y < 0.2) return;
      if (rng.next() < 0.5) crystals(b, x, z, rng.range(1.6, 3.4), rng.pick([CYAN, VIOLET]), { count: 5 });
      else
        b.cyl(x, y - 0.4, z, rng.range(0.9, 1.6), 0.05, rng.range(3, 7), tone(ROCK, clamp01(rng.range(0.8, 1.1))), {
          sides: 7,
          pat: PAT.rock,
        });
    });
    for (let i = 0; i < 60; i++) {
      const a = rng.next() * TAU;
      const r = rng.range(14, 34);
      b.wisp(Math.sin(a) * r, rng.range(1.5, 5), Math.cos(a) * r, pickTone(rng, [0xffd890, 0x9af0ff]), {
        size: 0.34,
        strength: 0.7,
        roam: 1.6,
      });
    }
    flock(b, -20, 6.4, -9, 3, { count: 6, color: 0x2a2030, speed: 0.55 });
    flock(b, 21, 6, 5, 2.8, { count: 5, color: 0x2a2030, way: -1, speed: 0.6 });
  },
};
