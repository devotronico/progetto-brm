/**
 * Model of Pulcinella, the mask of Naples: a loose white smock with a hunch on
 * the back, a black belt with a gold buckle and a ruff at the neck, baggy white
 * trousers and black shoes; a big warm face, laughing, under a black leather
 * half-mask with a long hooked nose; the soft white sugar-loaf hat flopping over
 * at the top; a red lucky horn (the cornicello) in its right hand. Like the
 * zombie it is split into the parts that move on their own, shared by all the
 * Pulcinellas of the stage: the hat is a part of its own, so that it flops and
 * flies off.
 */
import { LatheGeometry, SphereGeometry, Vector2, type BufferGeometry } from 'three';
import { ball, cyl, lathe, mergeParts, part, rbox, shadeVertical, torus, xf } from '../core/model';

export interface PulcinellaModel {
  /** The smock with its belt, ruff and hunch, origin at the hips. */
  body: BufferGeometry;
  /** Face, half-mask and nose, origin at the neck. */
  head: BufferGeometry;
  /** Both eyes in the holes of the mask, origin at the neck like the head (drawn with a glowing material). */
  eyes: BufferGeometry;
  /** The hat, origin at the middle of its band. */
  hat: BufferGeometry;
  /** One baggy trouser leg with its shoe, hanging from the hip joint (origin) to the floor. */
  leg: BufferGeometry;
  /** The left arm: a wide sleeve and the hand, hanging, origin at the shoulder. */
  arm: BufferGeometry;
  /** The right arm, its hand holding the red horn. */
  hornArm: BufferGeometry;
}

/** Where the moving parts attach, in the space of their parent. */
export const PULCINELLA = {
  hipY: 0.16,
  legX: 0.095,
  /** Relative to the body. */
  neckY: 0.35,
  shoulderX: 0.2,
  shoulderY: 0.29,
  /** Relative to the head: where the hat sits. */
  hatY: 0.34,
  hatZ: -0.02,
  /** Height of the middle of the whole figure, for effects. */
  centerY: 0.55,
} as const;

const COSTUME = 0xf6f1e4;
const COSTUME_SHADE = 0xd6cdb8;
const BELT = 0x26232c;
const GOLD = 0xe2b24a;
const SKIN = 0xf2c49a;
const CHEEK = 0xec9a86;
const MASK = 0x1c191f;
const MOUTH = 0x5e1822;
const TOOTH = 0xfff6e6;
const SHOE = 0x1f1c24;
const HORN = 0xd8202e;

/** The smock: a loose shirt bulging at the belly, narrowing to the shoulders. */
const SMOCK: readonly (readonly [number, number])[] = [
  [0, -0.05],
  [0.2, -0.05],
  [0.218, -0.03],
  [0.222, 0.04],
  [0.212, 0.12],
  [0.196, 0.2],
  [0.174, 0.26],
  [0.14, 0.31],
  [0.08, 0.345],
  [0, 0.35],
];

/** The soft sugar-loaf hat: wide over the head, rounded at the top, flopping backwards and to one side. */
function buildHat(): BufferGeometry {
  const height = 0.37;
  const profile = [
    [0, -0.012],
    [0.198, -0.012],
    [0.205, 0.03],
    [0.192, 0.1],
    [0.168, 0.17],
    [0.134, 0.24],
    [0.094, 0.3],
    [0.056, 0.34],
    [0.024, 0.362],
    [0, height],
  ].map(([r, y]) => new Vector2(r, y));
  const cone = new LatheGeometry(profile, 18);
  const position = cone.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const t = Math.max(0, y) / height;
    position.setXYZ(i, position.getX(i) + 0.07 * t ** 2.5, y - 0.05 * t ** 3, position.getZ(i) - 0.16 * t ** 2);
  }
  cone.computeVertexNormals();
  return shadeVertical(
    mergeParts([
      part(cone, COSTUME),
      // The brim folded up all round, a shade darker.
      part(torus(0.198, 0.026, 6, 20), COSTUME_SHADE, xf(0, 0.01, 0, Math.PI / 2, 0, 0)),
    ]),
    -0.03,
    0.25,
    0.8,
  );
}

/** A wide sleeve with its cuff and the hand, hanging from the shoulder. */
function sleeve(): BufferGeometry[] {
  return [
    part(cyl(0.05, 0.078, 0.2, 10), COSTUME, xf(0, -0.095, 0)),
    part(torus(0.074, 0.014, 4, 12), COSTUME_SHADE, xf(0, -0.192, 0, Math.PI / 2, 0, 0)),
    part(ball(0.05, 10, 8), SKIN, xf(0, -0.23, 0.005)),
  ];
}

export function buildPulcinella(): PulcinellaModel {
  const body = shadeVertical(
    mergeParts([
      part(lathe(SMOCK, 18), COSTUME, xf(0, 0, 0, 0, 0, 0, 1, 1, 0.88)),
      // A fold at the hem, the hunch on its back, a loose black belt with a gold buckle, the ruff.
      part(torus(0.205, 0.02, 6, 20), COSTUME_SHADE, xf(0, -0.04, 0, Math.PI / 2, 0, 0, 1, 0.88, 1)),
      part(ball(0.13, 12, 8), COSTUME, xf(0, 0.23, -0.1, 0, 0, 0, 1.1, 0.85, 0.78)),
      part(torus(0.214, 0.03, 6, 20), BELT, xf(0, 0.075, 0.004, Math.PI / 2 - 0.08, 0, 0, 1, 0.88, 1)),
      part(rbox(0.08, 0.065, 0.03, 0.01), GOLD, xf(0.03, 0.068, 0.205, 0, 0.12, 0)),
      part(torus(0.125, 0.052, 6, 16), COSTUME, xf(0, 0.33, 0, Math.PI / 2, 0, 0)),
      part(torus(0.13, 0.014, 4, 16), COSTUME_SHADE, xf(0, 0.29, 0, Math.PI / 2, 0, 0)),
    ]),
    -0.06,
    0.36,
    0.66,
  );
  // The half-mask: a shell over the upper face, from under the hat to the cheekbones, open at the back.
  const mask = new SphereGeometry(0.238, 18, 8, Math.PI / 2 - 1.2, 2.4, 0.5, 1.05);
  const head = mergeParts([
    part(ball(0.228, 18, 14), SKIN, xf(0, 0.2, 0, 0, 0, 0, 1, 1.02, 0.96)),
    part(mask, MASK, xf(0, 0.2, 0.004)),
    // The long hooked nose, from a knob between the eyes.
    part(ball(0.06, 10, 8), MASK, xf(0, 0.235, 0.2)),
    part(cyl(0.03, 0.058, 0.17, 10), MASK, xf(0, 0.19, 0.28, 2.0, 0, 0)),
    part(ball(0.032, 10, 6), MASK, xf(0, 0.152, 0.352)),
    part(cyl(0.01, 0.03, 0.07, 8), MASK, xf(0, 0.12, 0.364, 2.75, 0, 0)),
    // Red cheeks, a wide laughing mouth with a row of teeth.
    part(ball(0.05, 10, 6), CHEEK, xf(-0.13, 0.12, 0.15, 0, 0, 0, 1, 0.7, 0.5)),
    part(ball(0.05, 10, 6), CHEEK, xf(0.13, 0.12, 0.15, 0, 0, 0, 1, 0.7, 0.5)),
    part(ball(0.07, 12, 8), MOUTH, xf(0, 0.075, 0.178, -0.35, 0, 0, 1.4, 0.62, 0.45)),
    part(rbox(0.12, 0.024, 0.02, 0.008), TOOTH, xf(0, 0.1, 0.2, -0.35, 0, 0)),
    // Ears peeking out under the hat.
    part(ball(0.045, 8, 6), SKIN, xf(-0.222, 0.19, -0.02, 0, 0, 0, 0.45, 1, 0.8)),
    part(ball(0.045, 8, 6), SKIN, xf(0.222, 0.19, -0.02, 0, 0, 0, 0.45, 1, 0.8)),
  ]);
  const eyes = mergeParts([
    part(ball(0.03, 10, 8), 0xffffff, xf(-0.085, 0.27, 0.212, 0, -0.4, 0, 1.2, 0.9, 0.5)),
    part(ball(0.03, 10, 8), 0xffffff, xf(0.085, 0.27, 0.212, 0, 0.4, 0, 1.2, 0.9, 0.5)),
  ]);
  const leg = shadeVertical(
    mergeParts([
      part(cyl(0.078, 0.095, 0.13, 10), COSTUME, xf(0, -0.065, 0)),
      part(torus(0.09, 0.014, 4, 12), COSTUME_SHADE, xf(0, -0.125, 0, Math.PI / 2, 0, 0)),
      part(rbox(0.11, 0.05, 0.18, 0.022), SHOE, xf(0, -0.135, 0.035)),
    ]),
    -0.16,
    0,
    0.72,
  );
  const arm = mergeParts(sleeve());
  // The cornicello: a little red horn, curved, its point up, a gold cap where the fist holds it.
  const hornArm = mergeParts([
    ...sleeve(),
    part(cyl(0.024, 0.024, 0.02, 10), GOLD, xf(0, -0.235, 0.05, Math.PI / 2, 0, 0)),
    part(cyl(0.017, 0.024, 0.07, 10), HORN, xf(0, -0.215, 0.085, 1.0, 0, 0)),
    part(cyl(0.004, 0.017, 0.06, 8), HORN, xf(0, -0.169, 0.127, 0.45, 0, 0)),
  ]);
  return { body, head, eyes, hat: buildHat(), leg, arm, hornArm };
}

export function disposePulcinella(model: PulcinellaModel): void {
  model.body.dispose();
  model.head.dispose();
  model.eyes.dispose();
  model.hat.dispose();
  model.leg.dispose();
  model.arm.dispose();
  model.hornArm.dispose();
}
