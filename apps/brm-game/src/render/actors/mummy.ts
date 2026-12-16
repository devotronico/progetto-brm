/**
 * Model of the mummy: a stiff figure wrapped in linen, arms out in front, a dark
 * gap across the face where two eyes glow while its pyramid is ready; and the
 * little sandstone pyramid it raises over itself. Like the zombie it is split
 * into the parts that move on their own, shared by all the mummies of the stage.
 */
import type { BufferGeometry } from 'three';
import { ball, cyl, mergeParts, part, rbox, shadeVertical, xf } from '../core/model';

export interface MummyModel {
  /** Torso, origin at the hips. */
  body: BufferGeometry;
  /** Wrapped head with the dark gap of the face, origin at the neck. */
  head: BufferGeometry;
  /** Both eyes, origin at the neck like the head (drawn with a glowing or a dull material). */
  eyes: BufferGeometry;
  /** One foot, origin on the floor under the ankle. */
  foot: BufferGeometry;
  /** One arm held out forward (+Z), origin at the shoulder. */
  arm: BufferGeometry;
  /** The pyramid, origin on the floor under its apex, faces along the grid. */
  pyramid: BufferGeometry;
}

/** Where the moving parts attach, in the space of their parent. */
export const MUMMY = {
  hipY: 0.16,
  footX: 0.1,
  /** Relative to the body. */
  neckY: 0.42,
  shoulderX: 0.24,
  shoulderY: 0.33,
  /** Height of the middle of the whole figure, for effects. */
  centerY: 0.48,
  /** Height of the pyramid's apex. */
  pyramidHeight: 1.05,
} as const;

const LINEN = 0xe9dcb8;
const LINEN_DARK = 0xc9b88f;
const LINEN_GREY = 0xb3a68a;
const GAP = 0x2a1f3d;
const SAND = 0xe0b46a;
const SAND_DARK = 0xb98a45;
const GOLD = 0xffd04a;

/** Bandage bands around a part: thin, slightly tilted rings, alternating shades. */
function bands(radius: number, y0: number, y1: number, count: number, squash = 1): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / count;
    const tilt = (i % 2 === 0 ? 1 : -1) * 0.14;
    out.push(
      part(
        cyl(radius, radius, (y1 - y0) / count + 0.006, 14, true),
        i % 3 === 0 ? LINEN_DARK : i % 3 === 1 ? LINEN : LINEN_GREY,
        xf(0, y, 0, tilt, 0, tilt * 0.6, 1, 1, squash),
      ),
    );
  }
  return out;
}

/** A square pyramid with flat facets, base `width`, apex at `height`. */
function pyramidShape(width: number, height: number): BufferGeometry {
  // A four-sided cone, turned so that its faces look along the grid.
  const cone = cyl(0.001, width / Math.SQRT2, height, 4).toNonIndexed();
  cone.deleteAttribute('normal');
  cone.computeVertexNormals();
  return cone;
}

export function buildMummy(): MummyModel {
  const body = shadeVertical(
    mergeParts([
      part(rbox(0.38, 0.4, 0.27, 0.1, 2), LINEN, xf(0, 0.2, 0)),
      ...bands(0.2, 0.02, 0.4, 5, 0.72),
      // A loose end hanging from the waist.
      part(rbox(0.06, 0.16, 0.02, 0.01), LINEN_DARK, xf(0.12, 0.02, 0.14, 0.1, 0, 0.2)),
    ]),
    -0.1,
    0.42,
    0.6,
  );
  const head = mergeParts([
    part(ball(0.22, 16, 12), LINEN, xf(0, 0.21, 0, 0, 0, 0, 1, 1.04, 0.95)),
    ...bands(0.225, 0.06, 0.38, 4, 0.95),
    // The dark gap across the face, where the eyes are.
    part(rbox(0.34, 0.09, 0.1, 0.035), GAP, xf(0, 0.23, 0.165)),
  ]);
  const eyes = mergeParts([
    part(ball(0.045, 10, 8), 0xffffff, xf(-0.075, 0.23, 0.215)),
    part(ball(0.045, 10, 8), 0xffffff, xf(0.075, 0.23, 0.215)),
  ]);
  const foot = shadeVertical(
    mergeParts([
      part(cyl(0.065, 0.07, 0.16, 10), LINEN_GREY, xf(0, 0.1, 0)),
      part(rbox(0.12, 0.06, 0.17, 0.03), LINEN_DARK, xf(0, 0.03, 0.03)),
    ]),
    0,
    0.18,
    0.7,
  );
  const arm = mergeParts([
    part(cyl(0.055, 0.05, 0.18, 8), LINEN, xf(0, -0.01, 0.08, Math.PI / 2 - 0.15, 0, 0)),
    part(cyl(0.046, 0.042, 0.2, 8), LINEN_DARK, xf(0, -0.04, 0.26, Math.PI / 2 - 0.08, 0, 0)),
    part(ball(0.05, 8, 6), LINEN_GREY, xf(0, -0.05, 0.37, 0, 0, 0, 1, 0.8, 1.1)),
  ]);
  const h = MUMMY.pyramidHeight;
  const pyramid = shadeVertical(
    mergeParts([
      part(pyramidShape(1, h), SAND, xf(0, h / 2, 0, 0, Math.PI / 4, 0)),
      // A gold cap, and a darker course of stones around the base.
      part(pyramidShape(0.2, 0.21), GOLD, xf(0, h - 0.1, 0, 0, Math.PI / 4, 0)),
      part(rbox(1.02, 0.08, 1.02, 0.02), SAND_DARK, xf(0, 0.04, 0)),
    ]),
    0,
    h,
    0.7,
  );
  return { body, head, eyes, foot, arm, pyramid };
}

export function disposeMummy(model: MummyModel): void {
  model.body.dispose();
  model.head.dispose();
  model.eyes.dispose();
  model.foot.dispose();
  model.arm.dispose();
  model.pyramid.dispose();
}
