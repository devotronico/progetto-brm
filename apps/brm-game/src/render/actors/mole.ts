/**
 * The mole, built from primitives: a stout body in brown fur with a red neckerchief,
 * a pink snout and two teeth, eyes screwed shut under a miner's helmet, and two huge
 * pink hands to dig with; the mound of earth it raises before it comes out, with the
 * light of its lamp showing through the cracks; the hole it leaves behind. It faces
 * +Z, its feet on the origin.
 */
import { CircleGeometry, type BufferGeometry } from 'three';
import { hash2, TAU } from '../core/math';
import { ball, cyl, dome, mergeParts, part, rbox, shadeVertical, torus, xf } from '../core/model';

const FUR = 0x8a5c40;
const FUR_DARK = 0x67422e;
const BELLY = 0xc79a72;
const PINK = 0xf48fa0;
const PINK_DARK = 0xd86a80;
const CLAW = 0xfff0d8;
const INK = 0x2a1a18;
const HELMET = 0xf7b52c;
const HELMET_DARK = 0xc98414;
const STEEL = 0x8a909c;
const SCARF = 0xd8383c;
const EARTH = 0x7d5238;
const EARTH_DARK = 0x573724;
const EARTH_LIGHT = 0xa0704c;

/** Where the moving parts hang from. */
export const MOLE = {
  shoulderX: 0.27,
  shoulderY: 0.5,
  neckY: 0.62,
  height: 1.08,
} as const;

export interface MoleModel {
  /** Body, belly, feet, tail and neckerchief. */
  readonly body: BufferGeometry;
  /** Head and helmet, relative to the neck. */
  readonly head: BufferGeometry;
  /** The glass of the lamp, relative to the neck. */
  readonly lamp: BufferGeometry;
  /** An arm hanging down from the shoulder, its palm forward; the same for both sides. */
  readonly arm: BufferGeometry;
  /** The mound of earth over a mole about to come out. */
  readonly mound: BufferGeometry;
  /** The light in the cracks of the mound. */
  readonly cracks: BufferGeometry;
}

function buildBody(): BufferGeometry {
  const parts = [
    part(ball(0.3, 22, 16), FUR, xf(0, 0.36, 0, 0, 0, 0, 1.02, 1.14, 0.96)),
    part(ball(0.24, 18, 12), BELLY, xf(0, 0.32, 0.098, 0, 0, 0, 0.94, 1.12, 0.86)),
    // The tail, short and bare.
    part(cyl(0.012, 0.036, 0.22, 7), PINK_DARK, xf(0, 0.14, -0.34, -1.15, 0, 0)),
    // The neckerchief: a roll around the neck and its point in front.
    part(torus(0.2, 0.05, 8, 22), SCARF, xf(0, 0.6, 0.01, Math.PI / 2 + 0.1, 0, 0)),
    part(cyl(0.12, 0.004, 0.19, 4), SCARF, xf(0, 0.505, 0.235, -0.3, Math.PI / 4, 0, 1, 1, 0.35)),
  ];
  for (const side of [-1, 1]) {
    parts.push(part(ball(0.105, 12, 8), PINK, xf(side * 0.14, 0.05, 0.1, 0, 0, 0, 0.9, 0.5, 1.4)));
    for (const toe of [-1, 0, 1]) {
      parts.push(part(cyl(0, 0.02, 0.07, 5), CLAW, xf(side * 0.14 + toe * 0.05, 0.035, 0.26, Math.PI / 2, 0, 0)));
    }
  }
  return shadeVertical(mergeParts(parts), 0, 0.55, 0.62);
}

function buildHead(): BufferGeometry {
  const parts = [
    part(ball(0.225, 20, 14), FUR, xf(0, 0.13, 0, 0, 0, 0, 1.04, 0.95, 1)),
    // The snout, long and turned up, with its nose and whiskers.
    part(cyl(0.06, 0.135, 0.2, 14), FUR, xf(0, 0.11, 0.24, Math.PI / 2 - 0.12, 0, 0)),
    part(ball(0.076, 12, 9), PINK, xf(0, 0.128, 0.355, 0, 0, 0, 1.12, 0.92, 0.85)),
    part(ball(0.08, 10, 8), BELLY, xf(0, 0.055, 0.25, 0, 0, 0, 1, 0.7, 1.1)),
    // The helmet, a peak all around it, a ridge along the top, and the lamp's housing.
    part(dome(0.252, 22, 8), HELMET, xf(0, 0.17, -0.01, -0.08, 0, 0, 1, 1.02, 1.02)),
    part(cyl(0.288, 0.3, 0.03, 24), HELMET_DARK, xf(0, 0.175, 0, -0.08, 0, 0)),
    part(rbox(0.055, 0.04, 0.42, 0.016), HELMET_DARK, xf(0, 0.415, -0.03, -0.08, 0, 0)),
    part(cyl(0.088, 0.075, 0.07, 14), STEEL, xf(0, 0.32, 0.215, Math.PI / 2 - 0.3, 0, 0)),
  ];
  for (const side of [-1, 1]) {
    // Eyes shut tight: two short slanting strokes.
    parts.push(part(rbox(0.085, 0.02, 0.022, 0.008), INK, xf(side * 0.105, 0.125, 0.205, 0, side * 0.5, side * 0.38)));
    parts.push(part(rbox(0.028, 0.055, 0.016, 0.005), CLAW, xf(side * 0.017, 0.005, 0.315)));
    parts.push(part(ball(0.035, 8, 6), FUR_DARK, xf(side * 0.225, 0.13, -0.02)));
    for (const up of [-1, 1]) {
      parts.push(
        part(
          cyl(0.004, 0.004, 0.15, 4),
          INK,
          xf(side * 0.12, 0.09 + up * 0.012, 0.29, 0, side * 0.35, Math.PI / 2 + side * up * 0.2),
        ),
      );
    }
  }
  return shadeVertical(mergeParts(parts), -0.08, 0.2, 0.78);
}

function buildArm(): BufferGeometry {
  const parts = [
    part(cyl(0.075, 0.06, 0.2, 10), FUR, xf(0, -0.08, 0)),
    // A hand like a shovel, five claws fanned out of it.
    part(ball(0.125, 14, 10), PINK, xf(0, -0.22, 0.02, 0, 0, 0, 1.08, 1.05, 0.5)),
  ];
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.36;
    parts.push(
      part(
        cyl(0.03, 0.004, 0.13, 6),
        CLAW,
        xf(Math.sin(a) * 0.17, -0.22 - Math.cos(a) * 0.165, 0.03, 0, 0, a, 1, 1, 0.7),
      ),
    );
  }
  return mergeParts(parts);
}

function buildMound(): BufferGeometry {
  const parts = [part(ball(0.4, 20, 10), EARTH, xf(0, 0, 0, 0, 0, 0, 1, 0.62, 1))];
  for (let i = 0; i < 22; i++) {
    // Clods all over it, bigger at the foot.
    const a = i * 2.399;
    const d = 0.44 * Math.sqrt((i + 0.6) / 22);
    const r = 0.055 + 0.055 * hash2(i, 3);
    const y = 0.25 * Math.sqrt(Math.max(0, 1 - (d / 0.42) ** 2));
    const color = i % 4 === 0 ? EARTH_LIGHT : i % 3 === 0 ? EARTH_DARK : EARTH;
    parts.push(part(ball(r, 7, 5), color, xf(Math.cos(a) * d, y, Math.sin(a) * d, i, i * 2, 0, 1.1, 0.85, 1)));
  }
  return shadeVertical(mergeParts(parts), -0.02, 0.3, 0.6);
}

function buildCracks(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    const lean = xf(0, 0, 0, 0, a, 0).multiply(xf(0, 0.235, 0.17, 0.62, 0, 0));
    parts.push(part(rbox(0.032, 0.045, 0.15, 0.008), 0xffffff, lean.clone().multiply(xf(0, 0, -0.03, 0, 0.35, 0))));
    parts.push(part(rbox(0.024, 0.045, 0.12, 0.008), 0xffffff, lean.clone().multiply(xf(0.02, 0, 0.09, 0, -0.45, 0))));
  }
  return mergeParts(parts);
}

export function buildMole(): MoleModel {
  return {
    body: buildBody(),
    head: buildHead(),
    lamp: part(ball(0.066, 12, 8), 0xffffff, xf(0, 0.33, 0.248, -0.3, 0, 0, 1, 1, 0.55)),
    arm: buildArm(),
    mound: buildMound(),
    cracks: buildCracks(),
  };
}

export function disposeMoleModel(model: MoleModel): void {
  for (const geometry of Object.values(model) as BufferGeometry[]) geometry.dispose();
}

/** The hole: a rim of clods around a pit that gets darker towards the middle, flat on the floor. */
export function buildHole(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  [0x4a2d1d, 0x2c1a12, 0x140b09, 0x050303].forEach((color, i) => {
    const r = 0.37 - i * 0.045;
    // Seen from the front, the far wall of the pit shows more than the near one.
    parts.push(part(new CircleGeometry(r, 26).rotateX(-Math.PI / 2), color, xf(0, 0.012 + i * 0.0025, i * 0.02)));
  });
  for (let i = 0; i < 19; i++) {
    const a = (i / 19) * TAU + 0.2 * hash2(i, 5);
    const r = 0.05 + 0.045 * hash2(i, 8);
    const d = 0.39 + 0.03 * hash2(i, 2);
    const color = i % 4 === 0 ? EARTH_LIGHT : i % 3 === 0 ? EARTH_DARK : EARTH;
    parts.push(part(ball(r, 7, 5), color, xf(Math.cos(a) * d, r * 0.35, Math.sin(a) * d, i, i, 0, 1.1, 0.8, 1)));
  }
  return mergeParts(parts);
}
