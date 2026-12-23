/** Deserto: dunes at sunset, an oasis with its camp, the ruins of a temple and the pyramids behind them. */
import { TAU, smoothstep } from '../../../core/math';
import { PAT, noise2, pickTone, tone, type LandBuilder, type Point3 } from '../builder';
import { Plots, boulder, bush, curve, flock, hull, nearTo, palm, ride, scatter, sheet } from '../props';
import type { Land } from '../types';

const SAND = 0xdcb08a;
const STONE = 0xe2bd90;
const FIRE = 0xffa040;
const LAMP = 0xffb860;
const TEAL = 0x3aa0a8;
const PALMS = [0x4f8a4a, 0x5f9448, 0x458050] as const;
const CLOTHS = [0xc8443a, 0x3a7aa8, 0xe0a030, 0x7a4a9a] as const;

const POND = { x: -21, z: 2, rx: 3.5, rz: 2.7 } as const;
const TEMPLE = { x: 21.6, z: -8.6 } as const;
/** The great river, far beyond the dunes. */
const RIVER = curve(
  [
    [-100, 30],
    [-60, 40],
    [-30, 37],
    [0, 44],
    [30, 40],
    [64, 46],
    [100, 38],
  ],
  2.4,
);
const toRiver = nearTo(RIVER, 11);
const CARAVAN = curve(
  [
    [19, -40],
    [15.9, -28],
    [16.4, -17],
    [15.8, -9],
    [16.6, -1],
    [16.2, 6],
    [18, 14],
    [23, 24],
    [22, 34],
  ],
  0.8,
);

const pondAt = (x: number, z: number): number =>
  Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz) + (noise2(x * 0.5, z * 0.5) - 0.5) * 0.24;

function relief(x: number, z: number): number {
  const d = Math.hypot(x, z);
  // Long dunes, gentle on the side of the wind and steep on the other, bent by a slower wave.
  const bend = noise2(x * 0.035 + 2, z * 0.035) * 9 + noise2(x * 0.1, z * 0.1 + 5) * 1.6;
  const phase = (x * 0.17 + z * 0.075 + bend * 0.32) / 1.1;
  const s = phase - Math.floor(phase);
  const dune = s < 0.72 ? smoothstep(0, 0.72, s) : 1 - smoothstep(0.72, 1, s);
  const size = 0.5 + 0.8 * noise2(x * 0.05 + 9, z * 0.05 + 3);
  let y = 0.5 + dune * size * (1.5 + 2.4 * smoothstep(22, 60, d)) + noise2(x * 0.045, z * 0.045 + 7) * 1.2;
  // Flat ground at the oasis, at the temple, along the river.
  y += (0.62 - y) * smoothstep(2.9, 1.5, pondAt(x, z));
  if (pondAt(x, z) < 1.12) y -= 0.5 * smoothstep(1.12, 0.9, pondAt(x, z));
  y += (0.7 - y) * smoothstep(8.4, 6, Math.hypot(x - TEMPLE.x, (z - TEMPLE.z) * 0.8));
  y += (0.5 - y) * smoothstep(11, 6, toRiver(x, z));
  return y;
}

function camel(b: LandBuilder, saddle: number, rider: boolean): void {
  const hide = tone(0xc08a58, b.rng.range(0.9, 1.1));
  b.blot(0, 0, 0.66, 0.3, 0x3a1408, 0.36, { sides: 10 });
  b.ball(0, 0.74, 0, 0.5, 0.24, 0.22, hide, { around: 9, stacks: 6 });
  b.ball(0, 0.98, 0, 0.24, 0.2, 0.16, tone(hide, 1.06), { around: 7, stacks: 5 });
  b.tube([0.4, 0.78, 0], [0.62, 0.86, 0], 0.13, 0.1, hide, { sides: 6 });
  b.tube([0.6, 0.84, 0], [0.76, 1.24, 0], 0.09, 0.07, hide, { sides: 6 });
  b.ball(0.86, 1.27, 0, 0.17, 0.085, 0.08, hide, { around: 7, stacks: 5 });
  for (const x of [-0.32, 0.32])
    for (const z of [-0.12, 0.12]) b.tube([x, 0.64, z], [x + 0.02, 0, z], 0.065, 0.04, tone(hide, 0.86), { sides: 5 });
  b.tube([-0.48, 0.8, 0], [-0.58, 0.46, 0], 0.03, 0.02, tone(hide, 0.8), { sides: 3 });
  b.box(0, 0.86, 0, 0.42, 0.1, 0.5, saddle, { pat: PAT.stripes });
  if (!rider) {
    for (const z of [-0.3, 0.3]) b.box(-0.02, 0.56, z, 0.34, 0.28, 0.16, pickTone(b.rng, CLOTHS));
    return;
  }
  b.cyl(0, 1.08, 0, 0.16, 0.1, 0.36, 0xf4ead8, { sides: 7 });
  b.ball(0, 1.52, 0, 0.1, 0.11, 0.1, 0xa86a48, { around: 6, stacks: 4 });
  b.ball(0, 1.56, 0, 0.13, 0.11, 0.13, saddle, { around: 7, stacks: 3, half: true });
}

function person(b: LandBuilder, x: number, z: number, robe: number): void {
  b.at(x, z, b.rng.next() * TAU, () => {
    b.blot(0, 0, 0.2, 0.2, 0x3a1408, 0.36, { sides: 7 });
    b.cyl(0, 0, 0, 0.17, 0.09, 0.44, robe, { sides: 7 });
    b.ball(0, 0.52, 0, 0.095, 0.1, 0.095, 0xa86a48, { around: 6, stacks: 4 });
    b.ball(0, 0.55, 0, 0.12, 0.11, 0.12, 0xf4ead8, { around: 6, stacks: 2, half: true });
  });
}

/** A low tent of striped cloth, open in front, a carpet before it. */
function tent(b: LandBuilder, x: number, z: number, yaw: number, cloth: number): void {
  b.shadow(x, z, 1.2, 0.9, 1, yaw, 0.4);
  const [fx, fz] = [x + Math.sin(yaw) * 1.5, z + Math.cos(yaw) * 1.5];
  b.plot(fx, fz, 1.5, 0.9, yaw, tone(cloth, 0.9), { soft: 0.03, pat: PAT.stripes });
  b.at(x, z, yaw, () => {
    const [w, d, h] = [1.25, 0.95, 1.25];
    b.quad([-w, 0.55, d], [w, 0.55, d], [w * 0.55, h, 0], [-w * 0.55, h, 0], cloth, { pat: PAT.stripes, u: 2.6 });
    b.quad([w, 0.45, -d], [-w, 0.45, -d], [-w * 0.55, h, 0], [w * 0.55, h, 0], cloth, { pat: PAT.stripes, u: 2.6 });
    b.tri([w, 0.55, d], [w, 0.45, -d], [w * 0.55, h, 0], tone(cloth, 0.9));
    b.tri([-w, 0.45, -d], [-w, 0.55, d], [-w * 0.55, h, 0], tone(cloth, 0.9));
    b.quad([w, 0, -d], [-w, 0, -d], [-w, 0.45, -d], [w, 0.45, -d], tone(cloth, 0.7));
    b.quad([w, 0, d * 0.9], [w, 0, -d], [w, 0.45, -d], [w, 0.55, d], tone(cloth, 0.78));
    b.quad([-w, 0, -d], [-w, 0, d * 0.9], [-w, 0.55, d], [-w, 0.45, -d], tone(cloth, 0.78));
    b.quad([-w, 0, -d * 0.7], [w, 0, -d * 0.7], [w, 0.5, -d * 0.7], [-w, 0.5, -d * 0.7], 0xffb060, { glow: 0.66 });
    for (const s of [-1, 1]) b.tube([s * w, 0, d], [s * w, 0.6, d], 0.03, 0.03, 0x6a4028, { sides: 4 });
    b.ball(0.5, 0.42, d - 0.1, 0.09, 0.12, 0.09, LAMP, { around: 6, stacks: 4, glow: 1 });
    b.lamp(0.5, 0.42, d, LAMP, { size: 1.9, strength: 0.65, reach: 2.8, pool: 1.9 });
  });
}

function fire(b: LandBuilder, x: number, z: number, y: number, size: number): void {
  b.cyl(x, y, z, 0.17 * size, 0, 0.6 * size, 0xff8a2a, { sides: 6, glow: 1 });
  b.cyl(x + 0.02, y, z + 0.02, 0.09 * size, 0, 0.74 * size, 0xffe070, { sides: 5, glow: 1 });
  b.lamp(x, y + 0.3 * size, z, FIRE, { size: 2.6 * size, strength: 0.8, reach: 4.6, pool: 2.8 * size });
}

function brazier(b: LandBuilder, x: number, z: number): void {
  b.shadow(x, z, 0.2, 0.2, 0.7, 0, 0.36);
  b.at(x, z, 0, () => {
    b.cyl(0, 0, 0, 0.24, 0.12, 0.2, STONE, { sides: 7 });
    b.cyl(0, 0.2, 0, 0.1, 0.1, 0.4, STONE, { sides: 7 });
    b.cyl(0, 0.6, 0, 0.12, 0.3, 0.2, 0x8a5a34, { sides: 8 });
    fire(b, 0, 0, 0.76, 0.8);
  });
}

/** A pyramid in courses of stone, its tip still gilded, half buried in the sand. */
function pyramid(b: LandBuilder, x: number, z: number, size: number, yaw: number): void {
  const n = 15;
  const y = b.ground(x, z) - size * 0.05;
  b.shadow(x, z, size * 0.46, size * 0.46, size * 0.3, yaw, 0.42);
  b.inFrame(x, y, z, yaw, () => {
    const h = (size * 0.62) / n;
    for (let i = 0; i < n - 1; i++) {
      const w = size * (1 - i / n);
      const c = tone(STONE, 0.9 + noise2(i * 1.7, size) * 0.22);
      b.box(0, i * h, 0, w, h, w, c, { pat: PAT.bricks, ao: 0.84, topPat: PAT.sand });
    }
    b.frustum(0, (n - 1) * h, 0, size / n, size / n, 0, 0, h * 1.5, 0xffd870, { glow: 0.5 });
    b.lamp(0, size * 0.63, 0, 0xffd870, { size: 2.4, strength: 0.4 });
    b.box(0, size * 0.045, size * 0.47, size * 0.1, size * 0.09, size * 0.06, tone(STONE, 0.9));
    b.box(0, size * 0.045, size * 0.502, size * 0.05, size * 0.065, 0.02, 0xffa050, { glow: 0.8 });
    b.lamp(0, size * 0.08, size * 0.54, FIRE, { size: 2.4, strength: 0.6, reach: 3 });
  });
}

function column(b: LandBuilder, x: number, z: number, h: number, whole: boolean): void {
  b.shadow(x, z, 0.36, 0.36, h * 0.8, 0, 0.4);
  b.at(x, z, 0, () => {
    b.cyl(0, -0.1, 0, 0.52, 0.5, 0.24, STONE, { sides: 9 });
    const drums = Math.max(1, Math.round(h / 0.7));
    for (let i = 0; i < drums; i++)
      b.cyl(0, 0.14 + (i * h) / drums, 0, 0.38, 0.35, h / drums, tone(STONE, i % 2 ? 0.94 : 1.04), {
        sides: 9,
        ao: 0.84,
      });
    if (!whole) return;
    b.cyl(0, 0.14 + h, 0, 0.36, 0.56, 0.36, tone(STONE, 1.08), { sides: 9 });
    b.cyl(0, 0.14 + h - 0.12, 0, 0.4, 0.4, 0.12, TEAL, { sides: 9 });
  });
}

function obelisk(b: LandBuilder, x: number, z: number, h: number): void {
  b.shadow(x, z, 0.36, 0.36, h * 0.9, 0, 0.4);
  b.at(x, z, 0, () => {
    b.box(0, -0.1, 0, 1, 0.42, 1, tone(STONE, 0.86));
    b.frustum(0, 0.32, 0, 0.6, 0.6, 0.4, 0.4, h, STONE, { pat: PAT.windows, glow: 0.99, cell: [0.6, 0.5] });
    b.frustum(0, 0.32 + h, 0, 0.4, 0.4, 0, 0, 0.42, 0xffd870, { glow: 0.4 });
  });
}

/** The guardian: a lion lying down with the head of a king, its paws forward. */
function sphinx(b: LandBuilder, x: number, z: number, yaw: number, size: number): void {
  b.shadow(x, z, 1.1 * size, 2.3 * size, 1.2 * size, yaw, 0.42);
  b.at(
    x,
    z,
    yaw,
    () => {
      b.box(0, -0.2, 0.1, 2.5, 0.42, 5.2, tone(STONE, 0.84), { pat: PAT.bricks });
      b.ball(0, 0.75, -0.7, 0.82, 0.74, 1.8, STONE, { around: 11, stacks: 7, ao: 0.6 });
      for (const s of [-1, 1]) {
        b.ball(s * 0.66, 0.6, -1.7, 0.44, 0.52, 0.8, tone(STONE, 0.96), { around: 8, stacks: 6 });
        b.box(s * 0.52, 0.22, 1.5, 0.44, 0.38, 1.9, STONE);
        b.ball(s * 0.52, 0.42, 2.44, 0.25, 0.22, 0.24, STONE, { around: 7, stacks: 5 });
      }
      b.frustum(0, 0.3, 0.55, 1.4, 1, 0.8, 0.7, 1.5, STONE, { ao: 0.7 });
      // The striped headdress and the face.
      b.frustum(0, 1.45, 0.45, 1.75, 0.7, 1.05, 0.66, 1.15, 0xc88a48, { pat: PAT.stripes });
      b.ball(0, 2.06, 0.78, 0.4, 0.52, 0.34, tone(STONE, 1.06), { around: 9, stacks: 7 });
      b.ball(0, 2.62, 0.5, 0.54, 0.22, 0.42, 0xc88a48, { around: 9, stacks: 4, half: true });
      for (const s of [-1, 1]) b.ball(s * 0.15, 2.14, 1.08, 0.07, 0.04, 0.04, 0x3a2418, { around: 5, stacks: 3 });
      b.box(0, 2.5, 0.92, 0.1, 0.26, 0.12, 0xffd870);
    },
    size,
  );
}

function temple(b: LandBuilder, x: number, z: number): void {
  const { rng } = b;
  b.plot(x, z + 0.4, 9.4, 11, 0, 0xc89866, { soft: 0.6, pat: PAT.cobbles, alpha: 0.9 });
  // The gate: two leaning towers with a passage of light.
  for (const s of [-1, 1]) {
    b.shadow(x + s * 1.9, z - 4.4, 1.2, 0.6, 2.4, 0, 0.4);
    b.at(x + s * 1.9, z - 4.4, 0, () => {
      b.frustum(0, -0.2, 0, 2.5, 1.2, 2.1, 0.86, 3.2, STONE, { pat: PAT.bricks, ao: 0.66 });
      b.box(0, 3, 0, 2.4, 0.26, 1.1, tone(STONE, 1.12));
      b.box(0, 1.2, 0.6, 0.6, 1.1, 0.1, TEAL);
      b.box(0, 1.9, 0.62, 1.3, 0.16, 0.1, 0xc8443a);
      sheet(b, [-0.9, 2.2, 0.72], [-0.6, 2.2, 0.72], [-0.6, 4.1, 0.6], [-0.9, 4.1, 0.6], pickTone(rng, CLOTHS));
    });
  }
  b.at(x, z - 4.4, 0, () => {
    b.box(0, 1.7, 0, 1.4, 0.5, 0.9, tone(STONE, 1.06));
    b.box(0, 0, -0.2, 1.2, 1.7, 0.08, 0xffa850, { glow: 0.7 });
    b.lamp(0, 0.9, 0.7, FIRE, { size: 3.4, strength: 0.5, reach: 4, pool: 2.6 });
  });
  for (const [i, dz] of [-2.6, -0.8, 1, 2.8].entries()) {
    for (const dx of [-3.4, -1.7, 1.7, 3.4]) {
      const broken = rng.next() < 0.36;
      column(b, x + dx, z + dz, broken ? rng.range(0.6, 1.5) : 2.3, !broken);
      if (!broken && i < 2 && Math.abs(dx) > 3)
        b.at(x + dx, z + dz + 0.9, 0, () => b.box(0, 2.78, 0, 0.66, 0.36, 2.6, tone(STONE, 1.02), { pat: PAT.bricks }));
    }
  }
  // Drums that rolled away.
  for (const [dx, dz, turn] of [
    [-0.4, 3.6, 0.5],
    [2.6, 4.2, -0.7],
    [-4.6, 1.9, 1.2],
  ] as const) {
    b.shadow(x + dx, z + dz, 0.5, 0.36, 0.5, turn, 0.4);
    b.at(x + dx, z + dz, turn, () =>
      b.inFrame(-0.5, 0.33, 0, 0, () => b.cyl(0, 0, 0, 0.36, 0.36, 1, STONE, { sides: 9 }), 1, 0, -Math.PI / 2),
    );
  }
  for (const s of [-1, 1]) {
    obelisk(b, x + s * 2.6, z + 4.9, 3.3);
    brazier(b, x + s * 1, z - 2.9);
    brazier(b, x + s * 1.2, z + 4.6);
  }
}

/** The ribs of something huge that the sand has given back. */
function bones(b: LandBuilder, x: number, z: number, yaw: number): void {
  const bone = 0xf4e4c8;
  b.at(x, z, yaw, () => {
    for (let i = 0; i < 7; i++) {
      const [dz, r] = [i * 0.46 - 1.4, 0.8 - Math.abs(i - 2.6) * 0.12];
      for (const s of [-1, 1]) {
        let last: Point3 = [0, r * 1.02, dz];
        for (let k = 1; k <= 5; k++) {
          const a = (k / 5) * 1.9;
          const next: Point3 = [s * Math.sin(a) * r * 0.86, 0.1 + Math.cos(a) * r * 0.94, dz + k * 0.03];
          b.tube(last, next, 0.06 - k * 0.006, 0.055 - k * 0.006, bone, { sides: 4 });
          last = next;
        }
      }
      b.ball(0, r * 1.02, dz, 0.09, 0.08, 0.2, bone, { around: 6, stacks: 4 });
    }
    b.ball(0, 0.34, 2.2, 0.4, 0.34, 0.6, bone, { around: 8, stacks: 6 });
    for (const s of [-1, 1]) b.ball(s * 0.2, 0.5, 2.42, 0.12, 0.12, 0.16, 0x4a2414, { around: 6, stacks: 4 });
  });
}

export const DESERTO: Land = {
  look: {
    depth: 7.4,
    around: [21, 17],
    scale: 0.9,
    veil: 0.1,
    key: [0xffd8ac, 0.5],
    sky: [0xb490d8, 0.5],
    bounce: [0x8a5078, 0.46],
    back: [0xff7a48, 0.42],
    haze: [36, 112],
    window: [0xffb060, 1],
    lit: 0,
    lampGain: 1.3,
  },
  build(b) {
    const { rng } = b;
    const taken = new Plots();
    b.ground = relief;
    b.ground = b.terrain(116, 124, (x, z, y) => {
      const k = noise2(x * 0.3, z * 0.3);
      const green = smoothstep(2.4, 1.2, pondAt(x, z) + (k - 0.5) * 0.9);
      const bank = toRiver(x, z);
      if (bank < 7.5) return [tone(noise2(x * 0.2, z * 0.4) > 0.5 ? 0x7a9a48 : 0x9aa850, 0.85 + k * 0.3), PAT.grass];
      if (green > 0.5) return [tone(0x86a058, 0.85 + k * 0.3), PAT.grass];
      return [tone(SAND, 0.88 + k * 0.1 + Math.min(y, 5) * 0.03), PAT.sand];
    });
    const keep = (x: number, z: number, r: number): void => {
      for (let a = 0; a < TAU; a += 0.6)
        for (const k of [0, 0.5, 1]) taken.add(x + Math.sin(a) * r * k, z + Math.cos(a) * r * k, 0.6);
    };

    // The oasis.
    b.disc(POND.x, b.ground(POND.x, POND.z) + 0.36, POND.z, POND.rx * 1.16, POND.rz * 1.16, 0x46c4c8, {
      sides: 30,
      pat: PAT.water,
      glow: 0.12,
    });
    keep(POND.x, POND.z, 3.6);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU + rng.signed() * 0.12;
      const r = rng.range(1.18, 1.5);
      const [x, z] = [POND.x + Math.sin(a) * POND.rx * r, POND.z + Math.cos(a) * POND.rz * r];
      // The palms stand behind the water, so that it can be seen from the stage.
      if (i % 3 === 0 && Math.cos(a) < 0.2) palm(b, x, z, rng.range(1.5, 2.1), PALMS);
      else if (i % 3 === 1) bush(b, x, z, rng.range(0.3, 0.5), PALMS);
      else
        b.at(x, z, 0, () => {
          for (let k = 0; k < 6; k++)
            b.tube(
              [rng.signed() * 0.24, 0, rng.signed() * 0.24],
              [rng.signed() * 0.4, rng.range(0.5, 0.9), rng.signed() * 0.4],
              0.025,
              0.006,
              0x7a9a48,
              { sides: 3 },
            );
        });
      taken.add(x, z, 0.6);
    }
    for (const [x, z, yaw, c] of [
      [-17, -4.4, 0.4, CLOTHS[0]],
      [-20.6, -5.8, 0.1, CLOTHS[1]],
      [-24, -4.6, -0.4, CLOTHS[2]],
    ] as const) {
      tent(b, x, z, yaw, c);
      keep(x, z, 1.8);
    }
    b.at(-19.8, -2.6, 0, () => fire(b, 0, 0, 0, 0.9));
    for (let i = 0; i < 6; i++)
      b.at(-19.8, -2.6, 0, () => b.rock(Math.sin(i) * 0.36, 0, Math.cos(i) * 0.36, 0.12, 0.14, 0x8a6a50));
    keep(-19.8, -2.6, 1.2);
    for (const [x, z, c] of [
      [-18.7, -2.4, 0xf4ead8],
      [-20.4, -1.7, 0x3a7aa8],
      [-20.8, -3.2, 0xc8443a],
      [-16.4, -2.6, 0xf4ead8],
      [-22.6, -3, 0x7a4a9a],
    ] as const)
      person(b, x, z, c);
    for (const [x, z, yaw] of [
      [-17.2, 0.6, 2.9],
      [-16.6, 2.6, 3.3],
      [-16.2, -7.2, 0.6],
      [-18.6, 6.6, 1.9],
    ] as const) {
      b.at(x, z, yaw, () => camel(b, rng.pick(CLOTHS), false));
      taken.add(x, z, 1);
    }
    bones(b, -16.6, 8.8, 0.9);
    keep(-16.6, 8.8, 1.8);

    // The temple and its guardian.
    temple(b, TEMPLE.x, TEMPLE.z);
    keep(TEMPLE.x, TEMPLE.z, 6.4);
    sphinx(b, 21.4, 2.9, -0.5, 1.05);
    keep(21.4, 2.9, 2.8);
    for (const [x, z] of [
      [19.2, 5.6],
      [18.6, 1.4],
    ] as const)
      brazier(b, x, z);

    pyramid(b, -30, -23, 17, 0.12);
    keep(-30, -23, 11);
    pyramid(b, -15, -33, 11, 0.12);
    keep(-15, -33, 7);
    pyramid(b, 34, -36, 22, 0.12);
    keep(34, -36, 14);
    pyramid(b, 52, 6, 15, 0.12);
    keep(52, 6, 10);
    pyramid(b, -58, 4, 18, 0.12);
    keep(-58, 4, 12);

    // The caravan on its way to the river.
    b.road(CARAVAN, 0.9, 0xb87a48, { soft: 0.5, alpha: 0.4, lift: 0.05 });
    for (let i = 0; i < 6; i++)
      ride(b, CARAVAN, { speed: 0.62, start: 0.62 - i * 0.026 }, () =>
        camel(b, CLOTHS[i % CLOTHS.length], i % 2 === 0),
      );
    for (const [x, z] of CARAVAN) taken.add(x, z, 0.8);

    // The river, its fields and its white sails.
    b.road(RIVER, 7, 0x2f8a96, { soft: 0.6, pat: PAT.water, lift: 0.1 });
    for (const [i, [x, z]] of (
      [
        [-34, 37.6],
        [-8, 42.4],
        [18, 42],
        [44, 42.4],
      ] as const
    ).entries()) {
      b.rig(
        (m, t) =>
          void m
            .makeRotationY(-0.1 + Math.sin(t * 0.4 + i) * 0.06)
            .setPosition(x + Math.sin(t * 0.05 + i * 2) * 5, 0.66, z),
        () => {
          hull(b, 3.6, 1.1, 0.44, 0xf4ead8, 0xb08a64);
          b.tube([0.3, 0.3, 0], [0.3, 2.4, 0], 0.06, 0.04, 0x6a4028, { sides: 4 });
          sheet(b, [-1.4, 0.8, 0.1], [0.9, 0.6, 0], [0.6, 3.9, 0.1], [0.2, 3.2, 0.3], 0xfff6e8);
          b.lamp(-1.2, 0.8, 0, LAMP, { size: 1.8, strength: 0.7 });
        },
      );
    }
    for (const [i, [x, z]] of RIVER.entries()) {
      for (const s of [-1, 1]) {
        if (rng.next() < 0.3) palm(b, x + rng.signed(), z + s * rng.range(4.6, 7), rng.range(1.8, 2.6), PALMS);
        if (i % 6 === 0 && Math.abs(x) < 80) {
          b.at(x + s * 2, z + s * 7.4, rng.signed() * 0.3, () => {
            b.box(0, -0.4, 0, 2.2, 1.7, 1.8, 0xf0d8b0, { top: 0xd8b888 });
            b.box(0.5, 1.3, 0, 1, 0.8, 1.2, 0xe8c898, { top: 0xd8b888 });
            for (const wx of [-0.6, 0.1, 0.7]) b.box(wx, 0.6, 0.92, 0.24, 0.34, 0.04, 0xffb868, { glow: 1 });
            b.lamp(0, 0.7, 1.4, LAMP, { size: 2, strength: 0.6, reach: 2.6 });
          });
        }
      }
    }
    // Stones, dry bushes, lonely palms among the dunes.
    scatter(b, { from: 13, to: 78, step: 4.4 }, (x, z, d) => {
      if (!taken.claim(x, z, 0.8) || toRiver(x, z) < 9) return;
      const pick = rng.next();
      if (pick < 0.24) boulder(b, x, z, rng.range(0.3, 0.9), rng.range(0.3, 0.8), tone(STONE, 0.84));
      else if (pick < 0.4) bush(b, x, z, rng.range(0.25, 0.45), [0x8a8a48, 0x9a9050]);
      else if (pick < 0.46) palm(b, x, z, rng.range(1.6, 2.4), PALMS);
      else if (pick < 0.5 && d > 24) column(b, x, z, rng.range(0.6, 2), false);
    });
    flock(b, 21, 7, -4, 3.4, { count: 4, color: 0x3a2420, size: 1.4, speed: 0.3 });
    flock(b, -24, 9, -16, 4, { count: 5, color: 0x3a2420, size: 1.4, way: -1, speed: 0.26 });
    for (let i = 0; i < 40; i++) {
      const a = rng.next() * TAU;
      const r = rng.range(14, 34);
      b.wisp(Math.sin(a) * r, rng.range(1, 3.6), Math.cos(a) * r, 0xffd090, { size: 0.3, strength: 0.6, roam: 2 });
    }
  },
};
