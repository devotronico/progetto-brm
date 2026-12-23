/** Boats, jetties, reefs and other things of the sea, shared by the old pier and the bay of Naples. The sea is y = 0. */
import { TAU } from '../../core/math';
import { GLOW, PAT, tone, type LandBuilder, type Point3 } from './builder';
import { hull, sheet } from './props';

const LAMP = 0xffb860;
const WOOD = 0x8a6248;
export const REEF = 0x6a6488;

/** The shimmer of a light on the water. */
export function shimmer(b: LandBuilder, x: number, z: number, color: number, size = 1, alpha = 0.34): void {
  b.blot(x, z + size * 0.5, size * 0.8, size * 1.7, color, alpha, { add: true, sides: 12, pat: PAT.water, lift: 0.05 });
}

/** Rocks breaking the surface, with foam around them. */
export function reef(b: LandBuilder, x: number, z: number, r: number, h: number, n = 6): void {
  const { rng } = b;
  b.blot(x, z, r * 1.75, r * 1.6, 0xd8ecff, 0.42, { core: 0.55, sides: 18, wobble: 0.14 });
  b.blot(x, z, r * 1.35, r * 1.25, 0x1a4a6a, 0.8, { core: 0.7, sides: 16, wobble: 0.1 });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rng.signed() * 0.4;
    const k = i === 0 ? 0 : r * rng.range(0.45, 0.85);
    b.rock(x + Math.sin(a) * k, -0.2, z + Math.cos(a) * k, r * rng.range(0.32, 0.58), h * rng.range(0.55, 1.1), REEF);
  }
}

/** A fishing boat: cabin, mast, nets, a lamp at the bow. */
export function trawler(b: LandBuilder, tint: number): void {
  const { rng } = b;
  b.blot(0.1, -0.1, 1.75, 0.9, 0x04101e, 0.5, { core: 0.6, yaw: 0, sides: 14 });
  hull(b, 3.2, 1.25, 0.5, tint, 0xb08a64);
  b.box(-0.55, 0.3, 0, 0.95, 0.72, 0.8, 0xf4ece0, { pat: PAT.windows, glow: 0.1, cell: [0.46, 0.72] });
  b.box(-0.55, 1.02, 0, 1.1, 0.08, 0.95, tint);
  b.tube([0.2, 0.3, 0], [0.2, 2.1, 0], 0.05, 0.035, 0x6a4a38, { sides: 5 });
  b.tube([0.2, 1.9, 0], [1.6, 0.6, 0], 0.012, 0.012, 0x3a3040, { sides: 3 });
  b.tube([0.2, 1.9, 0], [-1.35, 0.6, 0], 0.012, 0.012, 0x3a3040, { sides: 3 });
  b.ball(0.62, 0.4, 0.12, 0.34, 0.16, 0.3, 0x5aa09a, { around: 7, stacks: 3 });
  b.box(1, 0.32, -0.12, 0.3, 0.2, 0.3, rng.pick([0xe0a050, 0xd86a4a]));
  b.ball(0.2, 2.12, 0, 0.08, 0.08, 0.08, LAMP, { around: 5, stacks: 3, glow: 1 });
  b.lamp(0.2, 2.12, 0, LAMP, { size: 1.8, strength: 0.75 });
}

export function sailboat(b: LandBuilder, tint: number, sail: number, open: boolean): void {
  b.blot(0.1, -0.1, 1.9, 0.75, 0x04101e, 0.5, { core: 0.6, sides: 14 });
  hull(b, 3.4, 1.05, 0.42, tint, 0xc09a70);
  b.box(-0.2, 0.26, 0, 1.1, 0.3, 0.6, 0xf6f0e6, { pat: PAT.windows, glow: 0.4, cell: [0.37, 0.3] });
  b.tube([0.35, 0.2, 0], [0.35, 3.5, 0], 0.05, 0.03, 0x7a5a44, { sides: 5 });
  b.tube([0.35, 0.72, 0], [-1.4, 0.76, 0.1], 0.035, 0.03, 0x7a5a44, { sides: 4 });
  if (open) {
    sheet(b, [-1.35, 0.82, 0.12], [0.3, 0.8, 0], [0.32, 3.3, 0], [-0.1, 2.2, 0.26], sail);
    sheet(b, [0.42, 0.7, 0], [1.75, 0.6, 0], [1.05, 1.7, 0.22], [0.38, 3.0, 0], tone(sail, 0.94));
  } else {
    b.tube([0.3, 0.84, 0], [-1.35, 0.86, 0.1], 0.1, 0.08, sail, { sides: 6 });
    b.tube([0.35, 3.3, 0], [1.75, 0.5, 0], 0.012, 0.012, 0xe0d8e8, { sides: 3 });
  }
  b.tube([0.35, 3.3, 0], [-1.5, 0.5, 0], 0.012, 0.012, 0xe0d8e8, { sides: 3 });
  b.ball(0.35, 3.55, 0, 0.06, 0.06, 0.06, 0xfff0d0, { around: 5, stacks: 3, glow: 1 });
  b.lamp(0.35, 3.55, 0, 0xffe0b0, { size: 1, strength: 0.6 });
}

export function rowboat(b: LandBuilder, tint: number): void {
  b.blot(0.05, -0.05, 1, 0.55, 0x04101e, 0.45, { core: 0.6, sides: 12 });
  hull(b, 1.8, 0.8, 0.28, tint, 0xa07a58);
  for (const x of [-0.45, 0.1]) b.box(x, 0.2, 0, 0.18, 0.05, 0.68, 0xc09a70);
  b.tube([-0.3, 0.3, 0.2], [0.7, 0.26, 0.5], 0.025, 0.025, 0xc8a884, { sides: 3 });
}

/** Lets something ride the waves: it bobs and rolls a little around where it is moored. */
export function afloat(b: LandBuilder, x: number, z: number, yaw: number, draw: () => void): void {
  const phase = b.rng.next() * TAU;
  b.rig((m, t) => {
    const roll = Math.sin(t * 0.9 + phase) * 0.05;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const y = Math.sin(t * 1.1 + phase * 2) * 0.05;
    // A small roll around the length of the boat, then its heading.
    m.set(c, s * roll, s, x, 0, 1, -roll, y, -s, c * roll, c, z, 0, 0, 0, 1);
  }, draw);
}

/** A wooden jetty on posts, with a lamp at its end. */
export function jetty(b: LandBuilder, from: Point3, to: Point3, wide: number): void {
  const { rng } = b;
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const yaw = -Math.atan2(to[2] - from[2], to[0] - from[0]);
  b.blot((from[0] + to[0]) / 2 + 0.4, (from[2] + to[2]) / 2 - 0.4, length / 2 + 0.2, wide * 0.8, 0x04101e, 0.5, {
    core: 0.7,
    yaw,
    sides: 14,
  });
  b.inFrame((from[0] + to[0]) / 2, 0, (from[2] + to[2]) / 2, yaw, () => {
    const n = Math.round(length / 0.3);
    for (let i = 0; i < n; i++) {
      b.box(
        (i / n - 0.5) * length + 0.15,
        0.62 + rng.signed() * 0.015,
        rng.signed() * 0.04,
        0.27,
        0.07,
        wide,
        tone(WOOD, rng.range(0.82, 1.16)),
      );
    }
    for (let i = 0; i <= 4; i++) {
      for (const s of [-1, 1]) {
        const x = (i / 4 - 0.5) * length;
        b.cyl(x, -0.3, (s * wide) / 2, 0.1, 0.09, i % 2 === 0 ? 1.4 : 1.05, 0x5a4038, { sides: 6, top: 0xb09070 });
      }
    }
  });
}

export function buoy(b: LandBuilder, x: number, z: number, tint: number): void {
  b.blot(x, z, 0.55, 0.5, 0xcfe8ff, 0.4, { core: 0.4, sides: 10 });
  b.cyl(x, -0.1, z, 0.34, 0.3, 0.3, tint, { sides: 10 });
  b.cyl(x, 0.2, z, 0.2, 0.08, 0.7, tone(tint, 1.1), { sides: 8 });
  b.ball(x, 1, z, 0.1, 0.1, 0.1, 0xfff0c0, { around: 5, stacks: 3, glow: 1 });
  b.lamp(x, 1, z, tint, { size: 1.8, strength: 0.95, kind: GLOW.blink });
  shimmer(b, x, z, tint, 0.55, 0.22);
}

/** Gulls gliding in a ring. */
export function gulls(b: LandBuilder, x: number, y: number, z: number, r: number, n: number, way: number): void {
  b.rig(
    (m, t) => void m.makeRotationY(way * t * 0.24).setPosition(x, y + Math.sin(t * 0.5) * 0.3, z),
    () => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + b.rng.signed() * 0.5;
        b.inFrame(
          Math.sin(a) * r * b.rng.range(0.7, 1.1),
          b.rng.signed() * 0.6,
          Math.cos(a) * r,
          a + (way > 0 ? 0 : Math.PI),
          () => {
            b.ball(0, 0, 0, 0.17, 0.045, 0.05, 0xffffff, { around: 5, stacks: 3 });
            for (const s of [-1, 1]) {
              sheet(b, [-0.05, 0, 0], [0.07, 0, 0], [0.05, 0.1, s * 0.22], [-0.04, 0.1, s * 0.22], 0xf4f4ff);
              sheet(
                b,
                [-0.04, 0.1, s * 0.22],
                [0.05, 0.1, s * 0.22],
                [-0.05, 0.04, s * 0.46],
                [-0.07, 0.04, s * 0.46],
                0xb8bcd0,
              );
            }
          },
          1.15,
        );
      }
    },
  );
}

/** Dolphins leaping: they turn on a wheel that is mostly under water. */
export function dolphins(b: LandBuilder, x: number, z: number, yaw: number): void {
  for (const lag of [0, 0.55]) {
    b.rig(
      (m, t) => {
        const a = -t * 1.05 + lag;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const cy = Math.cos(yaw);
        const sy = Math.sin(yaw);
        const dz = lag * 1.6;
        m.set(cy * c, -cy * s, sy, x + sy * dz, s, c, 0, -1.25, -sy * c, sy * s, cy, z + cy * dz, 0, 0, 0, 1);
      },
      () => {
        b.inFrame(0, 1.75, 0, 0, () => {
          b.ball(0, 0, 0, 0.62, 0.17, 0.16, 0x7a92b8, { around: 8, stacks: 6 });
          b.ball(0.58, -0.04, 0, 0.18, 0.06, 0.07, 0x8aa2c4, { around: 5, stacks: 4 });
          sheet(b, [-0.12, 0.13, 0], [0.1, 0.13, 0], [-0.14, 0.36, 0], [-0.2, 0.34, 0], 0x6a82a8);
          sheet(b, [-0.55, 0, 0], [-0.62, 0, 0], [-0.86, 0.04, 0.22], [-0.78, 0.04, 0.2], 0x6a82a8);
          sheet(b, [-0.55, 0, 0], [-0.62, 0, 0], [-0.86, 0.04, -0.22], [-0.78, 0.04, -0.2], 0x6a82a8);
        });
      },
    );
  }
}
