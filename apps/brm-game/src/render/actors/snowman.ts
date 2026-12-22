/**
 * The snowman, built from primitives: three balls of snow, a red bobble hat and a
 * scarf to match, twigs for arms with mittens on, a carrot, a grin of coal and a
 * scowl of twigs; the snowball it throws; the slab of ice it leaves behind. It
 * faces +Z, its base on the origin.
 */
import { ExtrudeGeometry, Shape, Vector2, type BufferGeometry } from 'three';
import { TAU } from '../core/math';
import { ball, cyl, dome, mergeParts, part, rbox, shadeVertical, torus, xf } from '../core/model';

const SNOW = 0xf1f7ff;
const SNOW_LUMP = 0xe2edfa;
const COAL = 0x1d1b28;
const CARROT = 0xff8a24;
const CARROT_DARK = 0xc95f12;
const WOOL = 0xe03a3c;
const WOOL_DARK = 0xa82232;
const CREAM = 0xfff2dc;
const TWIG = 0x6e4727;
const TWIG_DARK = 0x4d301a;

/** Where the moving parts hang from; the torso stands on the base, everything above belongs to it. */
export const SNOWMAN = {
  torsoY: 0.44,
  /** Relative to the torso. */
  shoulderX: 0.195,
  shoulderY: 0.17,
  neckY: 0.3,
  /** From the shoulder to the middle of the snowball in its hand. */
  handY: -0.4,
  /** Height its snowballs fly at. */
  throwY: 0.66,
  centerY: 0.62,
} as const;

/** How much bigger than its first drawing the head is, from the neck: a big scowl reads from the high camera. */
const HEAD_SCALE = 1.3;

/** Radius of a snowball. */
export const SNOWBALL_RADIUS = 0.135;

export interface SnowmanModel {
  readonly base: BufferGeometry;
  /** The middle ball, with the buttons and the scarf. */
  readonly torso: BufferGeometry;
  /** Head, hat, carrot, scowl and grin, relative to the neck. */
  readonly head: BufferGeometry;
  readonly eyes: BufferGeometry;
  /** An arm hanging down from the shoulder; the same for both sides. */
  readonly arm: BufferGeometry;
  readonly snowball: BufferGeometry;
}

/** Pushes the vertices in and out a little, the same way wherever they meet: snow is never quite round. */
function lumpy(geometry: BufferGeometry, amount: number, scale: number): BufferGeometry {
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const n = Math.sin(x * scale + 1.3) * Math.sin(y * scale * 1.1 + 2.1) * Math.sin(z * scale * 0.9 + 0.7);
    const f = 1 + amount * n;
    position.setXYZ(i, x * f, y * f, z * f);
  }
  return geometry;
}

function snow(radius: number, detail: number): BufferGeometry {
  return lumpy(ball(radius, detail, Math.round(detail * 0.7)), 0.05, 5 / radius);
}

function buildTorso(): BufferGeometry {
  const parts = [part(snow(0.225, 20), SNOW, xf(0, 0.1, 0))];
  for (const up of [0.34, -0.08]) {
    parts.push(part(ball(0.027, 8, 6), COAL, xf(0, 0.1 + 0.222 * Math.sin(up), 0.222 * Math.cos(up))));
  }
  // The scarf: two turns of wool, a knot and an end hanging down in front.
  parts.push(
    part(torus(0.15, 0.046, 8, 22), WOOL, xf(0, 0.272, 0, Math.PI / 2 + 0.06, 0, 0, 1, 1, 0.95)),
    part(torus(0.132, 0.036, 7, 20), WOOL_DARK, xf(0, 0.318, 0, Math.PI / 2 - 0.05, 0, 0)),
    part(ball(0.052, 9, 7), WOOL, xf(0.095, 0.262, 0.145)),
    part(rbox(0.095, 0.21, 0.032, 0.012), WOOL, xf(0.115, 0.145, 0.205, -0.22, 0.35, 0.12)),
    part(rbox(0.099, 0.032, 0.036, 0.01), CREAM, xf(0.125, 0.078, 0.218, -0.22, 0.35, 0.12)),
  );
  return shadeVertical(mergeParts(parts), -0.14, 0.24, 0.72);
}

function buildHead(): BufferGeometry {
  const parts = [
    part(snow(0.178, 18), SNOW, xf(0, 0.15, 0)),
    // The carrot, with a ring where it has dried.
    part(cyl(0.004, 0.038, 0.17, 9), CARROT, xf(0, 0.142, 0.245, Math.PI / 2 + 0.06, 0, 0)),
    part(torus(0.029, 0.005, 5, 10), CARROT_DARK, xf(0, 0.145, 0.225, 0.06, 0, 0)),
    // The hat: ribbed wool over a cream cuff, a bobble on top, all a little askew.
    part(dome(0.168, 16, 7), WOOL, xf(0, 0.205, -0.01, -0.12, 0, 0.07, 1, 1.12, 1)),
    part(torus(0.16, 0.038, 8, 22), CREAM, xf(0, 0.222, -0.012, Math.PI / 2 - 0.12, 0, 0)),
    part(ball(0.062, 10, 8), CREAM, xf(-0.018, 0.425, -0.03)),
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    parts.push(
      part(
        torus(0.171, 0.008, 4, 9, Math.PI * 0.42),
        WOOL_DARK,
        xf(0, 0.205, -0.01, -0.12, 0, 0.07, 1, 1.12, 1).multiply(xf(0, 0, 0, 0, a, 0)),
      ),
    );
  }
  for (const side of [-1, 1]) {
    // Sockets of coal, and a twig over each: it is not a friendly one.
    parts.push(part(ball(0.041, 9, 7), COAL, xf(side * 0.064, 0.188, 0.146, 0, 0, 0, 1, 1, 0.6)));
    parts.push(part(rbox(0.088, 0.02, 0.024, 0.006), TWIG_DARK, xf(side * 0.066, 0.238, 0.158, 0, 0, side * 0.42)));
  }
  for (let i = -2; i <= 2; i++) {
    const up = -0.42 + 0.055 * i * i;
    const a = i * 0.24;
    parts.push(
      part(
        ball(0.0175, 7, 5),
        COAL,
        xf(Math.sin(a) * Math.cos(up) * 0.176, 0.15 + Math.sin(up) * 0.176, Math.cos(a) * Math.cos(up) * 0.176),
      ),
    );
  }
  return shadeVertical(mergeParts(parts), -0.03, 0.2, 0.8).scale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE);
}

function buildArm(): BufferGeometry {
  return mergeParts([
    part(cyl(0.021, 0.015, 0.28, 7), TWIG, xf(0, -0.13, 0)),
    part(cyl(0.006, 0.011, 0.09, 5), TWIG_DARK, xf(0.026, -0.12, 0, 0, 0, -0.8)),
    // A mitten with its cuff.
    part(torus(0.032, 0.015, 6, 12), CREAM, xf(0, -0.262, 0, Math.PI / 2, 0, 0)),
    part(ball(0.053, 10, 8), WOOL, xf(0, -0.31, 0, 0, 0, 0, 0.9, 1.1, 0.75)),
    part(ball(0.022, 7, 5), WOOL, xf(0.045, -0.292, 0.012, 0, 0, 0.6, 0.8, 1.3, 0.8)),
  ]);
}

/** A snowball, centred on the origin. */
export function buildSnowball(): BufferGeometry {
  return shadeVertical(part(snow(SNOWBALL_RADIUS, 12), SNOW), -SNOWBALL_RADIUS, SNOWBALL_RADIUS * 0.4, 0.78);
}

export function buildSnowman(): SnowmanModel {
  const base = mergeParts([
    part(snow(0.3, 22), SNOW, xf(0, 0.258, 0, 0, 0, 0, 1, 0.88, 1)),
    // Snow heaped at its foot.
    part(snow(0.12, 10), SNOW_LUMP, xf(-0.16, 0.06, 0.18, 0, 0, 0, 1.1, 0.6, 1)),
    part(snow(0.11, 10), SNOW_LUMP, xf(0.18, 0.055, 0.15, 0, 0, 0, 1.1, 0.6, 1)),
    part(snow(0.12, 10), SNOW_LUMP, xf(0.02, 0.055, -0.22, 0, 0, 0, 1.4, 0.55, 1)),
  ]);
  const eyes = mergeParts(
    [-1, 1].map((side) => part(ball(0.027, 8, 6), 0xffffff, xf(side * 0.063, 0.187, 0.166, 0, 0, 0, 1, 1, 0.55))),
  ).scale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE);
  return {
    base: shadeVertical(base, 0, 0.42, 0.66),
    torso: buildTorso(),
    head: buildHead(),
    eyes,
    arm: buildArm(),
    snowball: buildSnowball(),
  };
}

export function disposeSnowmanModel(model: SnowmanModel): void {
  for (const geometry of Object.values(model) as BufferGeometry[]) geometry.dispose();
}

/**
 * A slab of ice: the outline of a frozen puddle with a rounded edge, lying on the
 * floor. Its UVs map the unit cell onto the texture (paintIce).
 */
export function buildIceSlab(): BufferGeometry {
  const points: Vector2[] = [];
  const count = 11;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    const r = 0.405 + 0.032 * Math.sin(i * 2.7) + 0.02 * Math.sin(i * 4.9 + 1);
    points.push(new Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  const shape = new Shape();
  shape.moveTo(points[0]!.x, points[0]!.y);
  shape.splineThru([...points.slice(1), points[0]!]);
  const geometry = new ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 3,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, 0.018, 0);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) + 0.5, 0.5 - position.getZ(i));
  geometry.clearGroups();
  return geometry;
}

/** The block of ice around a frozen automaton: clear, a little ragged, with a crust of frost and crystals at its foot. */
export function buildIceBlock(): BufferGeometry {
  const parts = [
    part(rbox(0.74, 1.08, 0.68, 0.07, 2), 0xffffff, xf(0, 0.55, 0, 0, 0.06, 0)),
    part(rbox(0.52, 0.12, 0.48, 0.04), 0xffffff, xf(-0.03, 1.11, 0.02, 0.05, 0.3, 0.04)),
  ];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.35;
    const h = 0.2 + 0.13 * Math.abs(Math.sin(i * 2.3));
    parts.push(
      part(
        cyl(0, 0.075, h, 5),
        0xffffff,
        xf(Math.cos(a) * 0.41, h * 0.42, Math.sin(a) * 0.38, Math.sin(a) * 0.5, a, -Math.cos(a) * 0.5),
      ),
    );
  }
  return mergeParts(parts);
}
