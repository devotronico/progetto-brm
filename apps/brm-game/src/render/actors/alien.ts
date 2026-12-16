/**
 * Model of the alien: a little figure in a silver suit with a big pale-teal bulb
 * of a head, two antennae and two huge slanted eyes that glow while it can
 * teleport, a ray gun in its right hand. Like the zombie it is split into the
 * parts that move on their own, shared by all the aliens of the stage.
 */
import type { BufferGeometry } from 'three';
import { ball, cyl, mergeParts, part, rbox, shadeVertical, torus, xf } from '../core/model';

export interface AlienModel {
  /** Torso, origin at the hips. */
  body: BufferGeometry;
  /** Head with its antennae, origin at the neck. */
  head: BufferGeometry;
  /** Both eyes, origin at the neck like the head (drawn with a glowing or a dark material). */
  eyes: BufferGeometry;
  /** One foot, origin on the floor under the ankle. */
  foot: BufferGeometry;
  /** The left arm, hanging, origin at the shoulder. */
  arm: BufferGeometry;
  /** The right arm holding the ray gun forward (+Z), origin at the shoulder. */
  gunArm: BufferGeometry;
}

/** Where the moving parts attach, in the space of their parent. */
export const ALIEN = {
  hipY: 0.15,
  footX: 0.085,
  /** Relative to the body. */
  neckY: 0.3,
  shoulderX: 0.17,
  shoulderY: 0.25,
  /** Height of the middle of the whole figure, for effects. */
  centerY: 0.5,
  /** Muzzle of the ray gun relative to the root at rest, before the scale: up and forward. */
  muzzleY: 0.42,
  muzzleZ: 0.4,
} as const;

const SKIN = 0x8fe3d6;
const SKIN_DARK = 0x5fbcb0;
const SUIT = 0xc3cad8;
const SUIT_DARK = 0x8a93a8;
const BELT = 0x5fe3f0;
const TIP = 0xff5fa8;
const GUN = 0x4a4f66;

export function buildAlien(): AlienModel {
  const body = shadeVertical(
    mergeParts([
      part(rbox(0.28, 0.3, 0.22, 0.1, 2), SUIT, xf(0, 0.15, 0)),
      part(cyl(0.15, 0.15, 0.04, 16), BELT, xf(0, 0.06, 0, 0, 0, 0, 1, 1, 0.8)),
      // A round badge on the chest.
      part(cyl(0.045, 0.045, 0.02, 12), TIP, xf(0, 0.2, 0.112, Math.PI / 2, 0, 0)),
      part(cyl(0.07, 0.09, 0.05, 12), SKIN_DARK, xf(0, 0.31, 0)),
    ]),
    -0.05,
    0.34,
    0.62,
  );
  const head = mergeParts([
    // A big bulb, wider on top, narrowing to a small chin.
    part(ball(0.25, 18, 14), SKIN, xf(0, 0.26, 0, 0, 0, 0, 1.05, 0.92, 0.95)),
    part(ball(0.13, 12, 10), SKIN, xf(0, 0.12, 0.05, 0, 0, 0, 1, 1, 0.95)),
    part(rbox(0.06, 0.012, 0.02, 0.005), SKIN_DARK, xf(0, 0.09, 0.17)),
    // Antennae with glowing tips.
    part(cyl(0.012, 0.016, 0.2, 6), SKIN_DARK, xf(-0.1, 0.52, 0, 0, 0, 0.45)),
    part(cyl(0.012, 0.016, 0.2, 6), SKIN_DARK, xf(0.1, 0.52, 0, 0, 0, -0.45)),
    part(ball(0.035, 8, 6), TIP, xf(-0.145, 0.61, 0)),
    part(ball(0.035, 8, 6), TIP, xf(0.145, 0.61, 0)),
  ]);
  const eyes = mergeParts([
    part(ball(0.085, 12, 10), 0xffffff, xf(-0.095, 0.25, 0.185, 0.1, -0.25, 0.5, 1, 0.62, 0.42)),
    part(ball(0.085, 12, 10), 0xffffff, xf(0.095, 0.25, 0.185, 0.1, 0.25, -0.5, 1, 0.62, 0.42)),
  ]);
  const foot = shadeVertical(
    mergeParts([
      part(cyl(0.04, 0.045, 0.14, 8), SUIT_DARK, xf(0, 0.09, 0)),
      part(rbox(0.1, 0.05, 0.14, 0.025), GUN, xf(0, 0.025, 0.02)),
    ]),
    0,
    0.16,
    0.7,
  );
  const arm = mergeParts([
    part(cyl(0.035, 0.03, 0.2, 8), SUIT, xf(0, -0.1, 0)),
    part(ball(0.045, 8, 6), SKIN, xf(0, -0.22, 0)),
  ]);
  const gunArm = mergeParts([
    part(cyl(0.035, 0.03, 0.18, 8), SUIT, xf(0, 0, 0.08, Math.PI / 2, 0, 0)),
    part(ball(0.045, 8, 6), SKIN, xf(0, 0, 0.18)),
    // The ray gun: a grip, a fat body, a thin barrel ending in a ring.
    part(rbox(0.04, 0.08, 0.05, 0.015), GUN, xf(0, -0.04, 0.2)),
    part(cyl(0.045, 0.04, 0.12, 10), SUIT_DARK, xf(0, 0.02, 0.24, Math.PI / 2, 0, 0)),
    part(cyl(0.018, 0.018, 0.1, 8), GUN, xf(0, 0.02, 0.33, Math.PI / 2, 0, 0)),
    part(torus(0.03, 0.01, 6, 12), TIP, xf(0, 0.02, 0.38)),
  ]);
  return { body, head, eyes, foot, arm, gunArm };
}

export function disposeAlien(model: AlienModel): void {
  model.body.dispose();
  model.head.dispose();
  model.eyes.dispose();
  model.foot.dispose();
  model.arm.dispose();
  model.gunArm.dispose();
}
