/**
 * Model of the robot: a squat orange box on two stubby steel legs with heavy
 * boots, steel shoulders and a missile launcher on its back with a tube on each side
 * of the head, a big square head with a dark visor and one red eye that glows while it is loaded, a bolt of an
 * antenna on top. Like the zombie it is split into the parts that move on their
 * own, shared by all the robots of the stage.
 */
import type { BufferGeometry } from 'three';
import { ball, cyl, mergeParts, part, rbox, shadeVertical, torus, xf } from '../core/model';

export interface RobotModel {
  /** Torso with its launcher, origin at the hips. */
  body: BufferGeometry;
  /** Head with visor and antenna, origin at the neck. */
  head: BufferGeometry;
  /** The eye, origin at the neck like the head (drawn with a glowing material). */
  eye: BufferGeometry;
  /** One leg with its boot, hanging from the hip joint (origin) to the floor. */
  leg: BufferGeometry;
  /** One arm ending in a clamp, hanging, origin at the shoulder. */
  arm: BufferGeometry;
}

/** Where the moving parts attach, in the space of their parent. */
export const ROBOT = {
  hipY: 0.2,
  legX: 0.1,
  /** Relative to the body. */
  neckY: 0.3,
  shoulderX: 0.21,
  shoulderY: 0.24,
  /** Height of the middle of the whole figure, for effects. */
  centerY: 0.45,
  /** Mouths of the launcher relative to the root at rest, before the scale: up and forward. */
  launchY: 0.62,
  launchZ: 0.12,
} as const;

/** How much bigger than its first drawing the head is, from the neck. */
const HEAD_SCALE = 1.35;
/** Distance of the launcher tubes from the middle: they clear the head, also when it turns. */
const TUBE_X = 0.25;

const STEEL = 0x9aa4b0;
const STEEL_DARK = 0x4b525c;
const PAINT = 0xff9a3c;
const VISOR = 0x1d2430;
const BOLT = 0xffd23c;

export function buildRobot(): RobotModel {
  const body = shadeVertical(
    mergeParts([
      part(rbox(0.36, 0.3, 0.26, 0.05, 2), PAINT, xf(0, 0.15, 0)),
      // A steel band and a grille on the chest.
      part(rbox(0.37, 0.06, 0.27, 0.02), STEEL_DARK, xf(0, 0.04, 0)),
      part(rbox(0.16, 0.08, 0.02, 0.008), STEEL_DARK, xf(0, 0.19, 0.13)),
      part(rbox(0.12, 0.012, 0.025, 0.004), STEEL, xf(0, 0.2, 0.135)),
      part(rbox(0.12, 0.012, 0.025, 0.004), STEEL, xf(0, 0.175, 0.135)),
      // Steel shoulder pads.
      part(ball(0.075, 10, 8), STEEL, xf(-0.2, 0.25, 0, 0, 0, 0, 1, 0.8, 1)),
      part(ball(0.075, 10, 8), STEEL, xf(0.2, 0.25, 0, 0, 0, 0, 1, 0.8, 1)),
      // The launcher on its back: a box with two tubes pointing forward over the shoulders.
      part(rbox(0.56, 0.12, 0.12, 0.03), STEEL_DARK, xf(0, 0.39, -0.16)),
      part(cyl(0.045, 0.045, 0.24, 10, true), PAINT, xf(-TUBE_X, 0.42, 0, Math.PI / 2, 0, 0)),
      part(cyl(0.045, 0.045, 0.24, 10, true), PAINT, xf(TUBE_X, 0.42, 0, Math.PI / 2, 0, 0)),
      part(torus(0.042, 0.012, 6, 12), STEEL_DARK, xf(-TUBE_X, 0.42, 0.12)),
      part(torus(0.042, 0.012, 6, 12), STEEL_DARK, xf(TUBE_X, 0.42, 0.12)),
      part(cyl(0.07, 0.08, 0.04, 12), STEEL_DARK, xf(0, 0.31, 0)),
    ]),
    -0.05,
    0.48,
    0.65,
  );
  const head = mergeParts([
    part(rbox(0.26, 0.2, 0.22, 0.05, 2), STEEL, xf(0, 0.12, 0)),
    part(rbox(0.21, 0.08, 0.03, 0.012), VISOR, xf(0, 0.13, 0.105)),
    // Bolts on the cheeks, the antenna with its spark ball.
    part(cyl(0.025, 0.025, 0.02, 8), STEEL_DARK, xf(-0.135, 0.12, 0, 0, 0, Math.PI / 2)),
    part(cyl(0.025, 0.025, 0.02, 8), STEEL_DARK, xf(0.135, 0.12, 0, 0, 0, Math.PI / 2)),
    part(cyl(0.01, 0.014, 0.14, 6), STEEL_DARK, xf(0.06, 0.28, 0)),
    part(ball(0.03, 8, 6), BOLT, xf(0.06, 0.36, 0)),
  ]).scale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE);
  const eye = mergeParts([part(ball(0.035, 10, 8), 0xffffff, xf(0.03, 0.13, 0.12, 0, 0, 0, 1.3, 1, 0.5))]).scale(
    HEAD_SCALE,
    HEAD_SCALE,
    HEAD_SCALE,
  );
  const leg = shadeVertical(
    mergeParts([
      part(cyl(0.035, 0.035, 0.12, 8), STEEL_DARK, xf(0, -0.07, 0)),
      part(ball(0.04, 8, 6), STEEL, xf(0, -0.13, 0)),
      part(rbox(0.11, 0.07, 0.17, 0.025), PAINT, xf(0, -0.165, 0.025)),
    ]),
    -0.2,
    0,
    0.7,
  );
  const arm = mergeParts([
    part(cyl(0.03, 0.03, 0.18, 8), STEEL_DARK, xf(0, -0.09, 0)),
    part(rbox(0.06, 0.07, 0.06, 0.02), STEEL, xf(0, -0.2, 0)),
    part(rbox(0.015, 0.05, 0.04, 0.006), STEEL_DARK, xf(-0.02, -0.25, 0)),
    part(rbox(0.015, 0.05, 0.04, 0.006), STEEL_DARK, xf(0.02, -0.25, 0)),
  ]);
  return { body, head, eye, leg, arm };
}

export function disposeRobot(model: RobotModel): void {
  model.body.dispose();
  model.head.dispose();
  model.eye.dispose();
  model.leg.dispose();
  model.arm.dispose();
}
