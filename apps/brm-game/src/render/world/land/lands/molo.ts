/** Molo Vecchio: the bay in front of the old pier, with its lighthouse, fishing huts and boats riding at anchor. */
import { Vector3 } from 'three';
import { TAU } from '../../../core/math';
import { GLOW, PAT, noise2, pickTone, tone, type LandBuilder, type Point3 } from '../builder';
import { house, hull, lampPost, scatter, sheet, tree, type HouseLook } from '../props';
import { REEF, afloat, buoy, dolphins, gulls, jetty, reef, rowboat, sailboat, shimmer, trawler } from '../sea';
import type { Land } from '../types';

const LAMP = 0xffb860;
const WOOD = 0x8a6248;
const PINES = [0x3f6a50, 0x4a7850, 0x5a804a] as const;
const VILLAGE: HouseLook = {
  walls: [0xf2dcc0, 0xf0b890, 0xe0a0a0, 0xc8d8e8, 0xf4e4b0],
  roofs: [0xa85a48, 0xb46a50, 0x94505a],
  doors: [0x35607a, 0x7a3a34, 0x3a5a4a],
  shutters: true,
  porch: LAMP,
};

/** Length of the beams of the lighthouse, and half the angle they open at. */
const BEAM = 14;
const BEAM_ANGLE = 0.146;

const _reach = new Vector3();

/** The lighthouse on its rocks, with the keeper's house; its light turns. The stage begins at `stageX`. */
function lighthouse(b: LandBuilder, x: number, z: number, size: number, stageX: number): void {
  const { rng } = b;
  b.inFrame(
    x,
    0,
    z,
    0,
    () => {
      b.blot(0, 0, 4.9, 4.4, 0xd8ecff, 0.4, { core: 0.7, sides: 24, wobble: 0.08 });
      b.blot(0, 0, 4.2, 3.8, 0x1a4a6a, 0.9, { core: 0.8, sides: 22, wobble: 0.08 });
      for (let i = 0; i < 15; i++) {
        const a = (i / 15) * TAU;
        b.rock(Math.sin(a) * 2.7, -0.3, Math.cos(a) * 2.4, rng.range(0.7, 1.1), rng.range(0.7, 1.3), REEF);
      }
      b.cyl(0, -0.3, 0, 2.8, 2.5, 1.1, 0x7a749a, {
        sides: 11,
        flat: true,
        pat: PAT.rock,
        top: 0x5f8a5a,
        topPat: PAT.grass,
      });
      b.inFrame(-0.4, 0.8, -0.3, 0, () => {
        b.cyl(0, 0, 0, 1.15, 1.1, 0.3, 0xd8d0dc, { sides: 14 });
        for (let i = 0; i < 5; i++) {
          const [r0, r1] = [0.92 - i * 0.075, 0.92 - (i + 1) * 0.075];
          b.cyl(0, 0.3 + i, 0, r0, r1, 1, i % 2 === 0 ? 0xf6f0f0 : 0xd84a48, { sides: 14, ao: 0.9, cap: false });
        }
        for (let i = 0; i < 3; i++) b.box(0.02, 1 + i * 1.35, 0.8 - i * 0.09, 0.24, 0.4, 0.14, 0xffd080, { glow: 1 });
        b.cyl(0, 5.3, 0, 0.86, 0.86, 0.12, 0x4a4460, { sides: 14 });
        const rail = (i: number, y: number): Point3 => [
          Math.sin((i / 10) * TAU) * 0.8,
          y,
          Math.cos((i / 10) * TAU) * 0.8,
        ];
        for (let i = 0; i < 10; i++) {
          b.tube(rail(i, 5.42), rail(i, 5.78), 0.02, 0.02, 0xf0eaf4, { sides: 3 });
          b.tube(rail(i, 5.78), rail(i + 1, 5.78), 0.025, 0.025, 0xf0eaf4, { sides: 3 });
        }
        b.cyl(0, 5.42, 0, 0.42, 0.42, 0.72, 0xffeeb8, { sides: 10, glow: 1 });
        b.cyl(0, 6.14, 0, 0.62, 0, 0.6, 0xc84444, { sides: 12 });
        b.ball(0, 6.78, 0, 0.08, 0.1, 0.08, 0xffe0a0, { around: 5, stacks: 3 });
        b.lamp(0, 5.8, 0, 0xffe8b0, { size: 4.6, strength: 0.85, reach: 7 });
      });
      b.inFrame(1.2, 0.8, 0.5, 0, () => {
        b.box(0, 0, 0, 1.5, 0.95, 1.1, 0xf4e8dc, { pat: PAT.windows, glow: 0.2, cell: [0.75, 0.95] });
        b.gable(0, 0.95, 0, 1.5, 1.1, 0.5, 0xb0584a, { wall: 0xf4e8dc });
        b.box(0.4, 1.1, -0.3, 0.22, 0.6, 0.22, 0x9a6a5a);
        b.lamp(0, 0.6, 0.8, LAMP, { size: 1.5, strength: 0.5, reach: 2.4 });
      });
    },
    size,
  );
  const lampX = x - 0.4 * size;
  for (const start of [0, Math.PI]) {
    b.rig(
      (m, t) => {
        const turn = start - t * 0.55;
        // Pointing at the stage the beam draws back: the light never sweeps over the field.
        const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
        const facing = Math.cos(Math.max(0, off - BEAM_ANGLE));
        const reach = Math.min(1, (stageX - 0.3 - lampX) / (BEAM * Math.max(facing, 0.01)));
        m.makeRotationY(turn).scale(_reach.set(reach, 1, reach));
        m.setPosition(lampX, 6.55 * size, z - 0.3 * size);
      },
      () => {
        for (const side of [-1, 1])
          b.glass(
            [0.2, 0, 0],
            [0.2, 0, side * 0.05],
            [BEAM - 1, 0, side * Math.tan(BEAM_ANGLE) * (BEAM - 1)],
            [BEAM, 0, 0],
            0xffecb8,
            [0.42, 0.42, 0, 0],
          );
      },
    );
  }
  shimmer(b, x + size, z + 3.6 * size, LAMP, 1);
}

/** A fisherman's hut on stilts. */
function hut(b: LandBuilder, x: number, z: number, yaw: number, wall: number): void {
  const { rng } = b;
  b.blot(x + 0.5, z - 0.5, 1.9, 1.6, 0x04101e, 0.55, { core: 0.7, sides: 12 });
  b.inFrame(x, 0, z, yaw, () => {
    for (const px of [-1.1, 0, 1.1])
      for (const pz of [-0.9, 0.9]) b.cyl(px, -0.3, pz, 0.09, 0.08, 1.2, 0x5a4038, { sides: 5 });
    b.box(0, 0.78, 0, 2.7, 0.12, 2.3, WOOD, { pat: PAT.planks });
    b.box(0, 0.9, -0.2, 1.8, 1.15, 1.3, wall, { pat: PAT.windows, glow: rng.next(), cell: [0.9, 1.15] });
    b.gable(0, 2.05, -0.2, 1.8, 1.3, 0.72, 0x7a5058, { wall, over: 0.26 });
    b.box(0.5, 0.9, 0.48, 0.42, 0.8, 0.06, 0x4a3034);
    b.box(0.95, 1.6, 0.52, 0.1, 0.14, 0.1, LAMP, { glow: 1 });
    b.lamp(0.95, 1.66, 0.7, LAMP, { size: 2.2, strength: 0.7, reach: 3.4 });
    for (const px of [-1.28, 1.28]) b.tube([px, 0.9, 1.1], [px, 1.45, 1.1], 0.035, 0.035, 0x5a4038, { sides: 4 });
    b.tube([-1.28, 1.4, 1.1], [1.28, 1.4, 1.1], 0.03, 0.03, 0x5a4038, { sides: 4 });
    // Nets hung out to dry, a barrel, a lifebelt.
    sheet(b, [-1.2, 0.95, 1.12], [-0.2, 0.95, 1.14], [-0.2, 1.4, 1.12], [-1.2, 1.4, 1.12], 0x6ab0a8);
    b.cyl(-1.05, 0.9, 0.7, 0.18, 0.18, 0.42, 0xa86a44, { sides: 8 });
    for (let i = 0; i < 8; i++) {
      const [a, c] = [(i / 8) * TAU, ((i + 1) / 8) * TAU];
      b.tube(
        [-0.45 + Math.sin(a) * 0.17, 1.55 + Math.cos(a) * 0.17, 0.5],
        [-0.45 + Math.sin(c) * 0.17, 1.55 + Math.cos(c) * 0.17, 0.5],
        0.05,
        0.05,
        i % 2 ? 0xffffff : 0xe04a44,
        { sides: 4 },
      );
    }
  });
  shimmer(b, x + 0.6, z + 1.9, LAMP, 1);
}

/** An island with a hamlet and pines. */
function island(b: LandBuilder, x: number, z: number, r: number, h: number, houses: number): void {
  const { rng } = b;
  b.blot(x, z, r * 1.24, r * 1.1, 0xd8ecff, 0.36, { core: 0.82, sides: 30, wobble: 0.05 });
  const rise = (px: number, pz: number): number => {
    const d = Math.hypot(px - x, (pz - z) * 1.12) / r;
    return d >= 1 ? 0 : h * (1 - d * d) ** 1.2 * (0.8 + 0.5 * noise2(px * 0.16, pz * 0.16));
  };
  const flat = b.ground;
  b.ground = rise;
  const [rings, sides] = [7, 26];
  const p = (i: number, j: number): Point3 => {
    const a = (j / sides) * TAU;
    const k = r * (i / rings) * (1 + 0.1 * Math.sin(a * 3 + x));
    const [px, pz] = [x + Math.sin(a) * k, z + (Math.cos(a) * k) / 1.12];
    return [px, i === rings ? -0.3 : rise(px, pz) + 0.2, pz];
  };
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const color = i === rings - 1 ? 0x7a7096 : tone(0x5a7f56, rng.range(0.9, 1.1));
      const pat = i === rings - 1 ? PAT.rock : PAT.grass;
      if (i === 0) b.tri(p(0, 0), p(1, j), p(1, j + 1), color, { pat });
      else b.quad(p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), p(i, j), color, { pat });
    }
  }
  for (let i = 0; i < houses; i++) {
    const a = (i / houses) * TAU + rng.signed() * 0.3;
    const k = r * rng.range(0.42, 0.72);
    const [hx, hz] = [x + Math.sin(a) * k, z + Math.cos(a) * k * 0.86];
    house(b, hx, hz, a + rng.signed() * 0.2, rng.range(1.9, 2.8), 1.7, rng.range(1.2, 2.2), VILLAGE);
    if (i % 3 === 0) {
      const [lx, lz] = [x + Math.sin(a) * r * 0.86, z + Math.cos(a) * r * 0.76];
      lampPost(b, lx, lz, 1.3, 0x3a3048, LAMP, { size: 2.2 });
      shimmer(b, x + Math.sin(a) * r * 1.1, z + Math.cos(a) * r * 0.98, LAMP, 1.6);
    }
  }
  for (let i = 0; i < r * 5; i++) {
    const a = rng.next() * TAU;
    const k = r * Math.sqrt(rng.next()) * 0.8;
    tree(b, x + Math.sin(a) * k, z + Math.cos(a) * k * 0.86, rng.range(0.9, 1.6), PINES, true);
  }
  b.ground = flat;
}

export const MOLO: Land = {
  fitted: true,
  look: {
    depth: 2.4,
    around: [15, 13],
    veil: 0.08,
    key: [0xffd8b4, 0.55],
    sky: [0x8a94ec, 0.58],
    bounce: [0x3a5a8a, 0.5],
    back: [0xff9a68, 0.45],
    haze: [30, 118],
    window: [0xffb858, 1.25],
    lit: 0.66,
    shutter: 0x4a7a8a,
    lampGain: 1.8,
  },
  build(b, stage) {
    const { rng } = b;
    const { outerX: ox, outerZ: oz } = stage;
    lighthouse(b, -ox - 4.3, -oz * 0.4 - 3.9, 0.68, -ox);

    // The jetty of the small boats, on the left.
    const jz = 2.4;
    jetty(b, [-ox - 9.6, 0, jz], [-ox - 2.5, 0, jz], 1.15);
    b.inFrame(0, 0.68, 0, 0, () => {
      lampPost(b, -ox - 2.8, jz - 0.42, 1.3, 0x3a3048, LAMP, { pool: 0, reach: 4 });
      lampPost(b, -ox - 6.6, jz + 0.42, 1.3, 0x3a3048, LAMP, { pool: 0, reach: 4 });
      b.box(-ox - 4.4, 0, jz + 0.2, 0.5, 0.42, 0.44, 0xb07a4a, { pat: PAT.planks });
      b.box(-ox - 4.36, 0.42, jz + 0.18, 0.36, 0.3, 0.34, 0xc88a50, { pat: PAT.planks });
      b.cyl(-ox - 5.2, 0, jz - 0.25, 0.2, 0.2, 0.46, 0xa05a40, { sides: 9 });
      b.cyl(-ox - 7.6, 0, jz - 0.1, 0.26, 0.26, 0.1, 0xc8a070, { sides: 10 });
    });
    shimmer(b, -ox - 2.6, jz + 0.9, LAMP, 1);
    shimmer(b, -ox - 6.6, jz + 1.2, LAMP, 1);
    afloat(b, -ox - 4.6, jz - 1.9, 0.2, () => rowboat(b, 0xe05a4a));
    afloat(b, -ox - 7.8, jz - 2.3, -0.3, () => rowboat(b, 0x4a8ad0));
    afloat(b, -ox - 4.2, jz + 1.9, -0.1, () => trawler(b, 0x3a7ab8));
    afloat(b, -ox - 8.2, jz + 2.7, 0.3, () => sailboat(b, 0xf2ece4, 0xe8c8a0, false));
    afloat(b, -ox - 4.4, -2.4, 1.3, () => sailboat(b, 0xc84a4a, 0xf6ead8, false));
    buoy(b, -ox - 2.6, -oz - 2.2, 0xff6a4a);

    // The fishermen's huts, on the right.
    hut(b, ox + 4.4, -oz * 0.3 - 5.4, -0.25, 0xd8a070);
    hut(b, ox + 7.8, -oz * 0.3 - 8.3, -0.1, 0x9ab8c8);
    hut(b, ox + 8.2, -oz * 0.3 - 3.2, -0.5, 0xe0c890);
    jetty(b, [ox + 5.6, 0.1, -oz * 0.3 - 6.6], [ox + 7, 0.1, -oz * 0.3 - 7.5], 0.7);
    jetty(b, [ox + 5.7, 0.1, -oz * 0.3 - 4.8], [ox + 7, 0.1, -oz * 0.3 - 3.9], 0.7);
    afloat(b, ox + 3, -oz * 0.3 - 1.7, 0.5, () => rowboat(b, 0x5aa87a));
    afloat(b, ox + 4.3, 1.1, -1.2, () => sailboat(b, 0x3a6ab0, 0xfff4e4, true));
    afloat(b, ox + 3.9, 6.2, 0.35, () => trawler(b, 0xd85a48));
    buoy(b, ox + 2.2, 3.7, 0x5aff9a);
    buoy(b, ox + 6.6, 3.9, 0xff6a4a);
    reef(b, ox + 8.6, 1.4, 1.1, 0.8);
    reef(b, -ox - 8.4, -4.6, 0.9, 0.7);
    reef(b, -ox - 2.9, -oz - 5.6, 1.1, 0.8);
    reef(b, 3, -oz - 6.5, 1.3, 0.9);
    dolphins(b, -3.5, -oz - 4.6, 0.3);
    gulls(b, -ox - 5.4, 7.4, -oz * 0.4 - 5, 2.6, 4, 1);
    gulls(b, ox + 6, 5.2, -4, 3, 4, -1);

    // The breakwater behind, with the lights of the harbour mouth.
    for (let i = 0; i < 44; i++) {
      const t = i / 43;
      const a = -0.75 + t * 1.5;
      if (Math.abs(a) < 0.1) continue;
      const [x, z] = [Math.sin(a) * 34, -Math.cos(a) * 30];
      if (i % 2 === 0) b.blot(x, z, 1.9, 1.7, 0xd8ecff, 0.34, { core: 0.5, sides: 10 });
      b.rock(x + rng.signed() * 0.5, -0.3, z + rng.signed() * 0.5, rng.range(0.8, 1.4), rng.range(0.7, 1.4), REEF);
    }
    for (const s of [-1, 1]) {
      const [x, z] = [Math.sin(s * 0.13) * 34, -Math.cos(0.13) * 30];
      const tint = s < 0 ? 0xff5a4a : 0x5aff8a;
      b.cyl(x, 0, z, 0.9, 0.8, 1.1, 0xb0a8c0, { sides: 9 });
      b.cyl(x, 1.1, z, 0.34, 0.24, 1.7, tint, { sides: 8 });
      b.ball(x, 2.95, z, 0.24, 0.24, 0.24, tint, { around: 6, stacks: 4, glow: 1 });
      b.lamp(x, 2.95, z, tint, { size: 4, strength: 0.9, reach: 3, kind: GLOW.blink });
      shimmer(b, x, z + 1, tint, 1.6);
    }

    // Islands and the far shore.
    island(b, 34, -44, 11, 5, 11);
    island(b, -46, -36, 13, 6.5, 13);
    island(b, 52, 14, 10, 4.5, 8);
    island(b, -44, 34, 9, 4, 7);
    island(b, 16, 52, 12, 5, 10);
    island(b, -6, -74, 16, 8, 15);
    // Lanterns of the boats out fishing.
    scatter(b, { from: 26, to: 92, step: 11 }, (x, z) => {
      if (rng.next() < 0.45) return;
      b.at(x, z, rng.next() * TAU, () => {
        hull(b, 2.4, 0.9, 0.4, pickTone(rng, [0xd85a48, 0x3a7ab8, 0xf0e8dc, 0x5aa87a]), 0xb08a64);
        b.tube([0, 0.2, 0], [0, 1.4, 0], 0.05, 0.04, 0x6a4a38, { sides: 4 });
        b.ball(0, 1.5, 0, 0.13, 0.13, 0.13, LAMP, { around: 5, stacks: 3, glow: 1 });
        b.lamp(0, 1.5, 0, LAMP, { size: 3, strength: 0.8 });
      });
      shimmer(b, x, z, LAMP, 1.8, 0.4);
    });
  },
};
