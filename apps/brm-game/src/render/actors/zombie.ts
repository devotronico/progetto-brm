/**
 * Model of the zombie: a hunched, lopsided festival-goer gone green, arms held
 * out in front, one eye bigger than the other. Like the automata it is split
 * into the parts that move on their own, and every part is shared by all the
 * zombies of the stage.
 */
import type { BufferGeometry } from 'three';
import { ball, cyl, mergeParts, part, rbox, shadeVertical, xf } from '../core/model';

export interface ZombieModel {
  /** Torso, origin at the hips. */
  body: BufferGeometry;
  /** Head with hair and mouth, origin at the neck. */
  head: BufferGeometry;
  /** Both eyes, origin at the neck like the head (drawn with a glowing material). */
  eyes: BufferGeometry;
  /** One foot, origin on the floor under the ankle. */
  foot: BufferGeometry;
  /** One arm held out forward (+Z), origin at the shoulder. */
  arm: BufferGeometry;
}

/** Where the moving parts attach, in the space of their parent. */
export const ZOMBIE = {
  hipY: 0.14,
  footX: 0.11,
  /** Relative to the body. */
  neckY: 0.4,
  shoulderX: 0.25,
  shoulderY: 0.31,
  /** Height of the middle of the whole figure, for effects. */
  centerY: 0.45,
} as const;

const SKIN = 0x8fc76a;
const SKIN_DARK = 0x5f9446;
const SHIRT = 0x7d6ea3;
const SHIRT_DARK = 0x5a4c7d;
const PANTS = 0x4b4f70;
const HAIR = 0x3a3150;
const MOUTH = 0x2a1f3d;
const TOOTH = 0xfff3dc;

export function buildZombie(): ZombieModel {
  const body = shadeVertical(
    mergeParts([
      // A shirt that has seen better days, a patch of skin through a tear, trousers held up by a belt.
      part(rbox(0.4, 0.36, 0.28, 0.08, 2), SHIRT, xf(0, 0.22, 0)),
      part(rbox(0.41, 0.07, 0.29, 0.03), SHIRT_DARK, xf(0, 0.06, 0)),
      part(rbox(0.12, 0.1, 0.03, 0.01), SKIN_DARK, xf(0.08, 0.2, 0.14, 0, 0, 0.3)),
      part(rbox(0.36, 0.12, 0.26, 0.05), PANTS, xf(0, -0.03, 0)),
    ]),
    -0.1,
    0.42,
    0.62,
  );
  const head = mergeParts([
    part(ball(0.24, 18, 14), SKIN, xf(0, 0.2, 0.01, 0, 0, 0, 1, 0.92, 0.96)),
    part(ball(0.07, 8, 6), SKIN_DARK, xf(-0.16, 0.32, -0.07)),
    // Tufts of hair.
    part(cyl(0.014, 0.035, 0.12, 5), HAIR, xf(-0.06, 0.43, 0, 0, 0, 0.4)),
    part(cyl(0.014, 0.035, 0.14, 5), HAIR, xf(0.035, 0.44, -0.02, -0.2, 0, -0.2)),
    part(cyl(0.014, 0.035, 0.1, 5), HAIR, xf(0.12, 0.4, 0.02, 0.1, 0, -0.7)),
    // A crooked mouth with a single tooth.
    part(rbox(0.2, 0.05, 0.07, 0.02), MOUTH, xf(0.01, 0.09, 0.205, 0, 0, -0.12)),
    part(rbox(0.035, 0.035, 0.02, 0.008), TOOTH, xf(0.045, 0.1, 0.24)),
  ]);
  const eyes = mergeParts([
    part(ball(0.062, 10, 8), 0xffffff, xf(-0.095, 0.23, 0.195)),
    part(ball(0.082, 10, 8), 0xffffff, xf(0.09, 0.25, 0.18)),
  ]);
  const foot = shadeVertical(
    mergeParts([
      part(rbox(0.12, 0.14, 0.12, 0.04), PANTS, xf(0, 0.1, 0)),
      part(rbox(0.13, 0.06, 0.19, 0.03), SKIN_DARK, xf(0, 0.03, 0.03)),
    ]),
    0,
    0.17,
    0.7,
  );
  const arm = mergeParts([
    part(cyl(0.055, 0.05, 0.16, 8), SHIRT, xf(0, -0.01, 0.07, Math.PI / 2 - 0.25, 0, 0)),
    part(cyl(0.042, 0.038, 0.2, 8), SKIN, xf(0, -0.06, 0.24, Math.PI / 2 - 0.15, 0, 0)),
    part(ball(0.058, 8, 6), SKIN, xf(0, -0.08, 0.35, 0, 0, 0, 1, 0.8, 1.1)),
  ]);
  return { body, head, eyes, foot, arm };
}

export function disposeZombie(model: ZombieModel): void {
  model.body.dispose();
  model.head.dispose();
  model.eyes.dispose();
  model.foot.dispose();
  model.arm.dispose();
}
