/** Piazza Faville: the old town on the evening of its fair, seen from above. */
import { TAU } from '../../../core/math';
import { PAT, noise2, pickTone, tone, type LandBuilder, type Point2 } from '../builder';
import { Plots, bush, cypress, fence, garland, house, lampPost, scatter, tree, type HouseLook } from '../props';
import type { Land } from '../types';

const LAMP = 0xffb45a;
const LEAVES = [0x4f7a4a, 0x5f8a4c, 0x3f6a50, 0x7a8a45] as const;
const BULBS = [0xff5a4a, 0xffc84a, 0x5ab0ff, 0x6ae08a, 0xffa0e0] as const;
const LOOK: HouseLook = {
  walls: [0xf2dcb4, 0xeec39a, 0xdfa9a0, 0xcfc4e4, 0xf5e8d2, 0xe6b27e],
  roofs: [0xa85846, 0x9a4c46, 0xb06c50, 0x8c4a58, 0xa2644e, 0x7a5262],
  doors: [0x5a3a2c, 0x2f5a5a, 0x7a3034, 0x35407a],
  shutters: true,
  smoke: 0xa89cc8,
  smoking: 0.22,
  porch: LAMP,
};

/** The streets are a grid bent by hand: straight lines would look like a chessboard. */
const BLOCK_X = 11.6;
const BLOCK_Z = 9.8;
const bend = (u: number, v: number): Point2 => [
  u + Math.sin(v * 0.085 + 0.6) * 1.9 + Math.sin(v * 0.19 + u * 0.05) * 0.7,
  v + Math.sin(u * 0.09 + 1.1) * 1.7 + Math.sin(u * 0.21) * 0.5,
];
/** Direction of the streets that run along u at a point, as a yaw. */
const slant = (u: number, v: number): number => {
  const a = bend(u - 0.5, v);
  const b = bend(u + 0.5, v);
  return -Math.atan2(b[1] - a[1], b[0] - a[0]);
};

const TOWN = 47;

function streets(b: LandBuilder): void {
  const line = (at: (t: number) => Point2, wide: number): void => {
    const points: Point2[] = [];
    for (let t = -TOWN - 26; t <= TOWN + 26; t += 1.6) points.push(at(t));
    b.road(points, wide + 0.8, 0x8d7f92, { soft: 0.12, lift: 0.03 });
    b.road(points, wide, 0x675a78, { soft: 0.06, lift: 0.045, pat: PAT.cobbles });
  };
  for (let i = -4; i <= 4; i++) line((t) => bend((i + 0.5) * BLOCK_X, t), 1.7);
  for (let j = -5; j <= 5; j++) line((t) => bend(t, (j + 0.5) * BLOCK_Z), 1.7);
}

/** A tiny villager out for the evening. */
function villager(b: LandBuilder, x: number, z: number): void {
  const { rng } = b;
  const coat = pickTone(rng, [0xd05a4a, 0x4a7ad0, 0xe0b04a, 0x5aa06a, 0xb06ac0, 0xe8e0d0], 0.1);
  b.blot(x + 0.06, z - 0.06, 0.2, 0.2, 0x05030c, 0.45, { sides: 6 });
  b.at(x, z, rng.next() * TAU, () => {
    b.cyl(0, 0, 0, 0.13, 0.06, 0.34, coat, { sides: 5, cap: false });
    b.ball(0, 0.41, 0, 0.085, 0.09, 0.085, 0xe8b894, { around: 5, stacks: 3 });
    if (rng.next() < 0.4) b.cyl(0, 0.46, 0, 0.12, 0.05, 0.07, tone(coat, 0.6), { sides: 5 });
  });
}

function fountain(b: LandBuilder, x: number, z: number, r: number): void {
  b.shadow(x, z, r, r, 0.5);
  b.at(x, z, 0, () => {
    b.cyl(0, 0, 0, r * 1.16, r * 1.16, 0.12, 0xb8aac0, { sides: 16 });
    b.cyl(0, 0.1, 0, r, r, 0.34, 0xc9bccc, { sides: 16, cap: false });
    b.disc(0, 0.34, 0, r * 0.9, r * 0.9, 0x3a7ab8, { sides: 16, pat: PAT.water });
    b.cyl(0, 0.3, 0, 0.2, 0.14, 0.8, 0xc9bccc, { sides: 8, cap: false });
    b.cyl(0, 1.02, 0, 0.16, 0.56, 0.2, 0xd6cad8, { sides: 12 });
    b.disc(0, 1.23, 0, 0.5, 0.5, 0x5a9ad0, { sides: 12, pat: PAT.water });
    b.cyl(0, 1.2, 0, 0.09, 0.05, 0.5, 0xc9bccc, { sides: 6 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      b.tube(
        [Math.sin(a) * 0.5, 1.2, Math.cos(a) * 0.5],
        [Math.sin(a) * 0.74, 0.36, Math.cos(a) * 0.74],
        0.03,
        0.05,
        0xbfe4ff,
        {
          sides: 3,
          glow: 0.35,
        },
      );
    }
    b.lamp(0, 0.9, 0, 0x8ad0ff, { size: 3.2, strength: 0.4, reach: 3, pool: 3 });
  });
}

/** The parish church with its bell tower, on a square of its own. */
function church(b: LandBuilder, x: number, z: number, yaw: number): void {
  const wall = 0xf0dcc0;
  const roof = 0xb84c3c;
  b.shadow(x, z, 1.7, 2.9, 4.2, yaw);
  b.at(x, z, yaw, () => {
    b.box(0, 0, 0, 3.7, 0.24, 6.3, 0xb0a0b0);
    b.box(0, 0.2, 3.1, 2.2, 0.16, 0.9, 0xc0b0be);
    // Nave and aisles; the ridge runs from the front to the back.
    b.box(0, 0.2, 0, 2.2, 3.4, 5.6, wall, { pat: PAT.windows, glow: 0.31, cell: [0.93, 1.15] });
    b.inFrame(0, 3.6, 0, Math.PI / 2, () => b.gable(0, 0, 0, 5.6, 2.2, 1.15, roof, { wall }));
    for (const s of [-1, 1]) {
      b.box(s * 1.45, 0.2, 0, 0.8, 1.7, 5.2, tone(wall, 0.94), { pat: PAT.windows, glow: 0.62, cell: [0.86, 1.2] });
      b.quad(
        s > 0 ? [1.98, 1.8, 2.7] : [-1.98, 1.8, -2.7],
        s > 0 ? [1.98, 1.8, -2.7] : [-1.98, 1.8, 2.7],
        s > 0 ? [1.08, 2.5, -2.7] : [-1.08, 2.5, 2.7],
        s > 0 ? [1.08, 2.5, 2.7] : [-1.08, 2.5, -2.7],
        roof,
        { pat: PAT.tiles },
      );
    }
    // Front: portal, rose window, cross.
    b.box(0, 0.3, 2.84, 0.8, 1.3, 0.1, 0x5a3428);
    b.box(0, 1.6, 2.84, 1.0, 0.12, 0.16, 0xd8c4b0);
    b.inFrame(
      0,
      2.7,
      2.83,
      0,
      () => b.cyl(0, 0, 0, 0.46, 0.46, 0.05, 0xffd27a, { sides: 12, glow: 1 }),
      1,
      Math.PI / 2,
    );
    b.lamp(0, 2.7, 3.0, 0xffc66a, { size: 2, strength: 0.5, reach: 3.5 });
    b.box(0, 4.7, 2.7, 0.08, 0.62, 0.08, 0xffe0a0, { glow: 0.4 });
    b.box(0, 5.02, 2.7, 0.34, 0.08, 0.08, 0xffe0a0, { glow: 0.4 });
  });
  const tx = x + Math.cos(yaw) * 2.95 - Math.sin(yaw) * -1.4;
  const tz = z - Math.sin(yaw) * 2.95 + Math.cos(yaw) * -1.4;
  b.shadow(tx, tz, 0.75, 0.75, 6.4, yaw);
  b.at(tx, tz, yaw, () => {
    b.box(0, 0, 0, 1.5, 0.4, 1.5, 0xb0a0b0);
    b.box(0, 0.3, 0, 1.3, 5.2, 1.3, tone(wall, 0.97), { pat: PAT.bricks, ao: 0.7 });
    b.box(0, 5.5, 0, 1.52, 0.16, 1.52, 0xd8c4b0);
    for (const [px, pz] of [
      [-0.54, -0.54],
      [0.54, -0.54],
      [-0.54, 0.54],
      [0.54, 0.54],
    ] as const) {
      b.box(px, 5.66, pz, 0.26, 1.0, 0.26, wall);
    }
    b.cyl(0, 5.75, 0, 0.36, 0.16, 0.5, 0xd8a040, { sides: 8, glow: 0.25 });
    b.box(0, 6.66, 0, 1.5, 0.14, 1.5, 0xd8c4b0);
    b.frustum(0, 6.8, 0, 1.46, 1.46, 0, 0, 1.5, roof, { pat: PAT.tiles });
    b.ball(0, 8.36, 0, 0.1, 0.1, 0.1, 0xffe0a0, { around: 5, stacks: 3, glow: 0.6 });
    for (const [a, px, pz] of [
      [0, 0, 0.67],
      [Math.PI / 2, 0.67, 0],
      [Math.PI, 0, -0.67],
      [-Math.PI / 2, -0.67, 0],
    ] as const) {
      b.inFrame(
        px,
        4.6,
        pz,
        a,
        () => b.cyl(0, 0, 0, 0.4, 0.4, 0.04, 0xfff0c8, { sides: 12, glow: 0.85 }),
        1,
        Math.PI / 2,
      );
    }
    b.lamp(0, 6.1, 0, LAMP, { size: 3, strength: 0.5, reach: 2.4 });
  });
}

/** A market stall with a striped awning and a lamp under it. */
function stall(b: LandBuilder, x: number, z: number, yaw: number, cloth: number): void {
  const { rng } = b;
  b.shadow(x, z, 0.8, 0.55, 0.8, yaw, 0.4);
  b.at(x, z, yaw, () => {
    for (const [px, pz] of [
      [-0.75, -0.45],
      [0.75, -0.45],
      [-0.75, 0.45],
      [0.75, 0.45],
    ] as const) {
      b.box(px, 0, pz, 0.07, 1.05, 0.07, 0x6a4a34);
    }
    b.box(0, 0, 0.18, 1.5, 0.5, 0.5, 0x8a6040, { pat: PAT.planks });
    for (let i = 0; i < 6; i++) {
      b.ball(-0.6 + i * 0.24, 0.55, 0.2, 0.1, 0.09, 0.14, rng.pick([0xe05a3a, 0xf0c040, 0x7ac04a, 0xd04a7a]), {
        around: 5,
        stacks: 3,
      });
    }
    b.gable(0, 1.02, 0, 1.6, 1.05, 0.36, cloth, { over: 0.16, wall: tone(cloth, 0.8), pat: PAT.stripes });
    b.lamp(0, 0.85, 0.35, LAMP, { size: 1.5, strength: 0.6, reach: 2, pool: 1.6 });
  });
}

/** The big wheel of the fair: it turns slowly, its bulbs lit. */
function bigWheel(b: LandBuilder, x: number, z: number, yaw: number, r: number): void {
  const hub = r + 0.9;
  b.shadow(x, z, r * 0.9, 0.6, 2.4, yaw, 0.32);
  b.at(x, z, yaw, () => {
    for (const s of [-1, 1]) {
      for (const side of [-1, 1])
        b.tube([side * r * 0.52, 0, s * 0.85], [0, hub, s * 0.42], 0.11, 0.08, 0xf0e8f4, { sides: 5 });
      b.tube([-r * 0.27, hub * 0.48, s * 0.64], [r * 0.27, hub * 0.48, s * 0.64], 0.05, 0.05, 0xd8c8e4, { sides: 4 });
    }
    b.box(0, 0, 0, r * 1.3, 0.22, 2.3, 0x7a5a8a);
    b.box(-r * 0.86, 0, 0.9, 0.8, 1.0, 0.8, 0xd05060, { pat: PAT.stripes });
    b.frustum(-r * 0.86, 1.0, 0.9, 1.0, 1.0, 0, 0, 0.5, 0xffd060);
  });
  const y = b.ground(x, z) + hub;
  b.rig(
    (m, t) => {
      const spin = t * 0.16;
      const c = Math.cos(spin);
      const s = Math.sin(spin);
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      // The yaw of the wheel after its own spin.
      m.set(cy * c, -cy * s, sy, x, s, c, 0, y, -sy * c, sy * s, cy, z, 0, 0, 0, 1);
    },
    () => {
      const n = 12;
      b.cyl(0, -0.1, 0, 0.32, 0.32, 0.2, 0xffd060, { sides: 8 });
      b.tube([0, 0, -0.5], [0, 0, 0.5], 0.16, 0.16, 0xffd060, { sides: 7 });
      for (let i = 0; i < n * 2; i++) {
        const a0 = (i / (n * 2)) * TAU;
        const a1 = ((i + 1) / (n * 2)) * TAU;
        for (const s of [-0.34, 0.34]) {
          b.tube(
            [Math.cos(a0) * r, Math.sin(a0) * r, s],
            [Math.cos(a1) * r, Math.sin(a1) * r, s],
            0.06,
            0.06,
            0xf6ecff,
            { sides: 4 },
          );
        }
        b.lamp(Math.cos(a0) * r, Math.sin(a0) * r, 0.42, BULBS[i % BULBS.length], { size: 0.95, strength: 0.75 });
        b.ball(Math.cos(a0) * r, Math.sin(a0) * r, 0.4, 0.08, 0.08, 0.08, BULBS[i % BULBS.length], {
          around: 4,
          stacks: 2,
          glow: 1,
        });
      }
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        b.tube([0, 0, -0.34], [c * r, s * r, -0.34], 0.035, 0.035, 0xd8c8e4, { sides: 3 });
        b.tube([0, 0, 0.34], [c * r, s * r, 0.34], 0.035, 0.035, 0xd8c8e4, { sides: 3 });
        // Round cabins look the same whichever way up they are.
        const tint = BULBS[(i * 2) % BULBS.length];
        b.ball(c * (r + 0.02), s * (r + 0.02), 0, 0.36, 0.36, 0.3, tint, { around: 8, stacks: 5 });
        b.tube([c * r, s * r, -0.36], [c * r, s * r, 0.36], 0.05, 0.05, 0xfff4e0, { sides: 4 });
      }
    },
  );
}

/** The carousel, turning under its striped tent. */
function carousel(b: LandBuilder, x: number, z: number): void {
  const r = 1.75;
  b.shadow(x, z, r, r, 1.4);
  b.at(x, z, 0, () => {
    b.cyl(0, 0, 0, r * 1.12, r * 1.08, 0.18, 0xb05a70, { sides: 18, top: 0xe0b080 });
    b.lamp(0, 1.4, 0, LAMP, { size: 5, strength: 0.5, reach: 4.4, pool: 3.6 });
  });
  const y = b.ground(x, z);
  b.rig(
    (m, t) => void m.makeRotationY(t * 0.5).setPosition(x, y + 0.18, z),
    () => {
      b.cyl(0, 0, 0, 0.42, 0.42, 1.7, 0xf0d8a0, { sides: 10, pat: PAT.stripes });
      const n = 12;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU;
        const a1 = ((i + 1) / n) * TAU;
        const cloth = i % 2 === 0 ? 0xe0484a : 0xfff0d8;
        const p = (a: number, k: number, h: number): [number, number, number] => [
          Math.sin(a) * r * k,
          h,
          Math.cos(a) * r * k,
        ];
        b.tri(p(a0, 1.06, 1.62), p(a1, 1.06, 1.62), [0, 2.75, 0], cloth);
        b.quad(
          p(a0, 1.06, 1.36),
          p(a1, 1.06, 1.36),
          p(a1, 1.06, 1.62),
          p(a0, 1.06, 1.62),
          i % 2 === 0 ? 0xffc84a : 0xd04a6a,
        );
        const c = p(a0, 1.08, 1.36);
        b.lamp(c[0], c[1], c[2], BULBS[i % BULBS.length], { size: 0.7, strength: 0.7 });
        if (i % 2 === 0) {
          const [hx, , hz] = p(a0, 0.76, 0);
          const lift = 0.28 + 0.12 * Math.sin(i * 1.7);
          b.box(hx, 0, hz, 0.05, 1.6, 0.05, 0xffe08a, { glow: 0.2 });
          b.inFrame(hx, lift, hz, a0, () => {
            const coat = [0xffffff, 0x8a5a3a, 0x3a3a4a, 0xf0c8a0, 0xd0d8f0, 0x6a4a3a][i / 2];
            b.box(0, 0.16, 0, 0.5, 0.2, 0.17, coat);
            b.box(0.27, 0.28, 0, 0.13, 0.3, 0.12, coat);
            b.box(0.36, 0.5, 0, 0.24, 0.12, 0.11, coat);
            for (const lx of [-0.18, 0.18]) b.box(lx, 0, 0, 0.07, 0.18, 0.13, tone(coat, 0.8));
            b.box(0, 0.35, 0, 0.18, 0.05, 0.19, 0xe04a5a);
          });
        }
      }
      b.ball(0, 2.82, 0, 0.13, 0.13, 0.13, 0xffe08a, { around: 6, stacks: 4, glow: 0.8 });
    },
  );
}

/** Houses on both long sides of a block, gardens between them. */
function block(b: LandBuilder, i: number, j: number, far: boolean): void {
  const { rng } = b;
  const cu = i * BLOCK_X;
  const cv = j * BLOCK_Z;
  const inner = BLOCK_X - 2.9;
  const [mx, mz] = bend(cu, cv);
  b.plot(mx, mz, inner + 0.4, BLOCK_Z - 2.9, slant(cu, cv), pickTone(rng, [0x4c6e4e, 0x587550, 0x46684e]), {
    soft: 0.5,
    pat: PAT.grass,
  });
  for (const side of [1, -1] as const) {
    let u = cu - inner / 2;
    while (u < cu + inner / 2 - 1.9) {
      const w = Math.min(rng.range(2.3, 3.5), cu + inner / 2 - u);
      if (rng.next() < 0.1) {
        const [tx, tz] = bend(u + w / 2, cv + side * 2.1);
        tree(b, tx, tz, rng.range(1.1, 1.5), LEAVES, far);
      } else {
        const d = rng.range(1.75, 2.25);
        const [hx, hz] = bend(u + w / 2, cv + side * (BLOCK_Z / 2 - 1.5 - d / 2));
        const yaw = slant(u + w / 2, cv) + (side > 0 ? 0 : Math.PI);
        house(b, hx, hz, yaw + rng.signed() * 0.03, w - 0.22, d, rng.range(1.5, 3.1), LOOK);
      }
      u += w;
    }
  }
  // Back gardens: trees, vegetable beds, a hedge.
  for (let k = 0; k < 7; k++) {
    const [tx, tz] = bend(cu + rng.signed() * inner * 0.46, cv + rng.signed() * 0.9);
    const pick = rng.next();
    if (pick < 0.5) tree(b, tx, tz, rng.range(0.8, 1.3), LEAVES, far);
    else if (pick < 0.66) cypress(b, tx, tz, rng.range(0.9, 1.3), [0x3a5f48, 0x466a4a]);
    else if (pick < 0.84) {
      b.plot(tx, tz, 1.3, 0.9, slant(cu, cv), 0x5a4038, { soft: 0.08, lift: 0.05 });
      for (let r = 0; r < 3; r++)
        b.plot(tx + (r - 1) * 0.36, tz, 0.14, 0.76, slant(cu, cv), 0x6a9a4a, { soft: 0.06, lift: 0.06 });
    } else bush(b, tx, tz, rng.range(0.3, 0.5), LEAVES);
  }
}

export const PIAZZA: Land = {
  look: {
    depth: 17,
    around: [15, 13],
    scale: 0.82,
    veil: 0.2,
    key: [0xffcfa8, 0.5],
    sky: [0x8c80e0, 0.55],
    bounce: [0x6a4478, 0.45],
    back: [0xff8f4e, 0.4],
    haze: [26, 104],
    window: [0xffb852, 1.25],
    lit: 0.62,
    shutter: 0x4a7a62,
  },
  build(b) {
    const { rng } = b;
    streets(b);

    // Blocks with something special in them, where the game camera sees them best.
    const special = new Map<string, () => void>();
    const paved = (i: number, j: number, color: number): Point2 => {
      const [x, z] = bend(i * BLOCK_X, j * BLOCK_Z);
      b.plot(x, z, BLOCK_X - 2.3, BLOCK_Z - 2.3, slant(i * BLOCK_X, j * BLOCK_Z), color, {
        soft: 0.1,
        pat: PAT.cobbles,
      });
      return [x, z];
    };
    special.set('-2,-1', () => {
      const [x, z] = paved(-2, -1, 0x9a8a9c);
      church(b, x + 1.3, z - 0.3, 0.12);
      for (const [dx, dz] of [
        [-3.6, 2.4],
        [-3.4, -2.2],
        [-1.7, 3.0],
      ] as const)
        cypress(b, x + dx, z + dz, 1.35, [0x3a5f48, 0x466a4a]);
      for (let k = 0; k < 9; k++) villager(b, x + rng.range(-3.4, 0.2), z + rng.range(1.4, 3.2));
      lampPost(b, x - 2.5, z + 0.6, 1.7, 0x3a3048, LAMP);
    });
    special.set('2,-1', () => {
      const [x, z] = paved(2, -1, 0x8a7a94);
      bigWheel(b, x - 0.4, z - 0.6, 0.3, 3.3);
      for (let k = 0; k < 7; k++) villager(b, x + rng.range(-3.4, 3.6), z + rng.range(1.6, 3.2));
      stall(b, x + 3.3, z + 2.3, -0.3, 0xe05a4a);
      stall(b, x - 3.5, z + 2.5, 0.3, 0x4a8ad0);
    });
    special.set('-2,0', () => {
      const [x, z] = paved(-2, 0, 0xa08f9a);
      fountain(b, x + 0.6, z - 0.2, 1.35);
      const cloths = [0xe05a4a, 0x4a8ad0, 0xe8b040, 0x5aa86a, 0xb060b8];
      for (let k = 0; k < 7; k++) {
        const a = 0.5 + (k / 7) * TAU;
        stall(b, x + 0.6 + Math.sin(a) * 3.5, z - 0.2 + Math.cos(a) * 2.6, a, cloths[k % cloths.length]);
      }
      for (let k = 0; k < 14; k++) {
        const a = rng.next() * TAU;
        villager(b, x + 0.6 + Math.sin(a) * rng.range(1.8, 2.9), z - 0.2 + Math.cos(a) * rng.range(1.6, 2.1));
      }
      for (const [dx, dz] of [
        [-4.2, -3.2],
        [4.4, -3.2],
        [-4.2, 3.2],
        [4.4, 3.2],
      ] as const)
        lampPost(b, x + dx, z + dz, 2.6, 0x3a3048, LAMP);
      garland(b, [x - 4.2, 2.7, z - 3.2], [x + 4.4, 2.7, z + 3.2], 0.5, BULBS);
      garland(b, [x + 4.4, 2.7, z - 3.2], [x - 4.2, 2.7, z + 3.2], 0.5, BULBS);
    });
    special.set('2,0', () => {
      const [x, z] = paved(2, 0, 0x94849a);
      carousel(b, x - 1.6, z + 0.2);
      stall(b, x + 2.4, z - 2.2, -0.2, 0xe8b040);
      stall(b, x + 3.2, z + 0.4, -1.2, 0xb060b8);
      stall(b, x + 1.9, z + 2.5, 0.1, 0x5aa86a);
      for (let k = 0; k < 10; k++) villager(b, x + rng.range(0.7, 2.4), z + rng.range(-1.4, 1.7));
      for (const [dx, dz] of [
        [-4.3, -3.1],
        [4.3, -3.1],
        [-4.3, 3.1],
        [4.3, 3.1],
      ] as const)
        lampPost(b, x + dx, z + dz, 2.6, 0x3a3048, LAMP);
      garland(b, [x - 4.3, 2.7, z - 3.1], [x + 4.3, 2.7, z - 3.1], 0.6, BULBS);
      garland(b, [x - 4.3, 2.7, z + 3.1], [x + 4.3, 2.7, z + 3.1], 0.6, BULBS);
    });
    const park = (i: number, j: number) => (): void => {
      const [x, z] = bend(i * BLOCK_X, j * BLOCK_Z);
      b.plot(x, z, BLOCK_X - 2.4, BLOCK_Z - 2.4, slant(i * BLOCK_X, j * BLOCK_Z), 0x557a50, {
        soft: 0.15,
        pat: PAT.grass,
      });
      b.blot(x, z, 2.2, 1.6, 0xb09a90, 1, { core: 0.92, sides: 18, pat: PAT.cobbles });
      b.road(
        [
          [x - 4.4, z - 3],
          [x, z],
          [x + 4.4, z + 3],
        ],
        0.7,
        0xb09a90,
        { soft: 0.1 },
      );
      b.road(
        [
          [x - 4.4, z + 3],
          [x, z],
          [x + 4.4, z - 3],
        ],
        0.7,
        0xb09a90,
        { soft: 0.1 },
      );
      fountain(b, x, z, 0.95);
      for (let k = 0; k < 16; k++) {
        const a = rng.next() * TAU;
        const tx = x + Math.sin(a) * rng.range(2.6, 4.4);
        const tz = z + Math.cos(a) * rng.range(2.1, 3.2);
        if (rng.next() < 0.7) tree(b, tx, tz, rng.range(1, 1.5), LEAVES);
        else bush(b, tx, tz, 0.42, LEAVES);
      }
      lampPost(b, x - 2.4, z - 1.2, 1.6, 0x3a3048, LAMP);
      lampPost(b, x + 2.4, z + 1.2, 1.6, 0x3a3048, LAMP);
    };
    special.set('-1,-2', park(-1, -2));
    special.set('2,1', park(2, 1));
    special.set('-3,1', park(-3, 1));

    for (let j = -5; j <= 5; j++) {
      for (let i = -4; i <= 4; i++) {
        const [x, z] = bend(i * BLOCK_X, j * BLOCK_Z);
        const d = Math.hypot(x, z);
        // Nobody ever sees what lies right under the stage.
        if ((i === 0 && j === 0) || d > TOWN) continue;
        const draw = special.get(`${i},${j}`);
        if (draw) draw();
        else block(b, i, j, d > 34);
      }
    }
    // Lamps along the streets.
    for (let j = -5; j <= 4; j++) {
      for (let i = -4; i <= 3; i++) {
        const [x, z] = bend((i + 0.5) * BLOCK_X + 1.05, (j + 0.5) * BLOCK_Z + 1.05);
        const d = Math.hypot(x, z);
        if (d > TOWN || d < 9) continue;
        lampPost(b, x, z, 1.7, 0x3a3048, LAMP);
        const [x2, z2] = bend((i + 0.5) * BLOCK_X - 1.05, (j + 1) * BLOCK_Z);
        lampPost(b, x2, z2, 1.7, 0x3a3048, LAMP, { pool: 1.9 });
        if (d < 34) {
          const [x3, z3] = bend((i + 1) * BLOCK_X, (j + 0.5) * BLOCK_Z + 1.05);
          lampPost(b, x3, z3, 1.7, 0x3a3048, LAMP, { pool: 1.9 });
          if (rng.next() < 0.5) villager(b, x3 + rng.signed() * 2.4, z3 - rng.range(0.4, 1.4));
        }
      }
    }
    // The country beyond the last houses: farms, rows of cypresses, woods.
    const plots = new Plots();
    scatter(b, { from: TOWN + 6, to: 96, step: 5.4 }, (x, z, d) => {
      const wood = noise2(x * 0.05 + 40, z * 0.05);
      if (wood > 0.56) {
        for (let k = 0; k < 3; k++)
          tree(b, x + rng.signed() * 2.2, z + rng.signed() * 2.2, rng.range(1.5, 2.3), LEAVES, true);
      } else if (rng.next() < 0.14 && plots.claim(x, z, 5)) {
        house(b, x, z, rng.next() * TAU, rng.range(2.6, 3.6), 2.2, rng.range(1.5, 2.2), LOOK);
        b.lamp(x + 1.4, 1, z + 1.4, LAMP, { size: 2.6, strength: 0.5, pool: 2.6 });
        cypress(b, x + 2.4, z - 1, 1.6, [0x3a5f48, 0x466a4a]);
        if (d < 70)
          fence(
            b,
            [
              [x - 3, z + 2.6],
              [x - 1, z + 3],
              [x + 1, z + 3],
              [x + 3, z + 2.6],
            ],
            0.5,
            0x7a6050,
          );
      }
    });
  },
};
