/**
 * Model of the slime: a wobbly mound of pink jelly with a round, surprised face.
 * The body is drawn with a glossy see-through material and the face on top of it,
 * opaque, so that the eyes always read; both are shared by all the slimes of the
 * stage, whole or split (the halves are the same model, smaller).
 */
import type { BufferGeometry } from 'three';
import { ball, lathe, mergeParts, part, rbox, shadeVertical, xf } from '../core/model';

export interface SlimeModel {
  /** The jelly mound, origin on the floor under its middle. */
  body: BufferGeometry;
  /** Eyes, pupils, mouth and the shine on top, in the same space as the body. */
  face: BufferGeometry;
}

/** Proportions the animation needs. */
export const SLIME = {
  /** Height of the top of the mound. */
  height: 0.56,
} as const;

const JELLY = 0xf25fd0;
const JELLY_DEEP = 0xb8329f;
const EYE = 0xffffff;
const PUPIL = 0x2a1f3d;
const MOUTH = 0x5c1450;

export function buildSlime(): SlimeModel {
  const body = shadeVertical(
    mergeParts([
      part(
        lathe([
          [0, 0],
          [0.33, 0],
          [0.39, 0.05],
          [0.4, 0.14],
          [0.36, 0.28],
          [0.27, 0.42],
          [0.15, 0.52],
          [0.04, SLIME.height],
          [0, SLIME.height],
        ]),
        JELLY,
      ),
      // A darker heart, seen through the jelly.
      part(ball(0.14, 10, 8), JELLY_DEEP, xf(0.04, 0.17, -0.06, 0, 0, 0, 1, 0.8, 1)),
    ]),
    0,
    SLIME.height,
    0.55,
  );
  const face = mergeParts([
    part(ball(0.085, 12, 10), EYE, xf(-0.12, 0.3, 0.29, 0, 0, 0, 1, 1.1, 0.7)),
    part(ball(0.085, 12, 10), EYE, xf(0.12, 0.3, 0.29, 0, 0, 0, 1, 1.1, 0.7)),
    part(ball(0.04, 8, 6), PUPIL, xf(-0.115, 0.29, 0.345)),
    part(ball(0.04, 8, 6), PUPIL, xf(0.115, 0.29, 0.345)),
    part(rbox(0.09, 0.03, 0.03, 0.012), MOUTH, xf(0, 0.18, 0.345, 0.2, 0, 0)),
    // The shine of the jelly, high on its left.
    part(ball(0.05, 8, 6), EYE, xf(-0.17, 0.43, 0.13, 0.4, 0, 0.6, 1.6, 0.6, 0.8)),
  ]);
  return { body, face };
}

export function disposeSlime(model: SlimeModel): void {
  model.body.dispose();
  model.face.dispose();
}
