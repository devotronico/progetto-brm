/**
 * The vampire and its bat, built from primitives. The vampire is a pale count
 * in tails, a crimson waistcoat and a long black cape lined in red, its collar
 * standing high behind the head, black hair combed back to a widow's peak,
 * fangs over the lip; the bat is a ball of dark fur with big ears and two
 * wings of red skin that fold in the middle. Both face +Z, feet (or the centre
 * of the bat's body) at the origin.
 */
import { BufferAttribute, LatheGeometry, Shape, ShapeGeometry, Vector2, type BufferGeometry } from 'three';
import { TAU } from '../core/math';
import { ball, cyl, dome, lathe, mergeParts, part, rbox, shadeVertical, torus, xf } from '../core/model';

const COAT = 0x2e2438;
const COAT_LIGHT = 0x44354f;
const CAPE = 0x2a1f36;
const CAPE_TRIM = 0x8e1c34;
const LINING = 0xd8203f;
const WAISTCOAT = 0xb01c38;
const LINEN = 0xf6eef2;
const GOLD = 0xe6b04a;
const RUBY = 0xff3350;
const SKIN = 0xeee4f0;
const SKIN_SHADE = 0xc3b2cc;
const SOCKET = 0x6a5072;
const HAIR = 0x1a1424;
const MOUTH = 0x4a0f1e;
const TOOTH = 0xffffff;

const FUR = 0x4a3352;
const FUR_LIGHT = 0x80597c;
const EAR = 0xd8788c;
const WING = 0xa02a48;
const BONE = 0x35243e;

/** How far the cape and the collar are open in front, on each side of +Z. */
const CAPE_GAP = 0.84;
const COLLAR_GAP = 0.95;

/** How much bigger than its first drawing the head is, from the neck; the collar widens with it. */
const HEAD_SCALE = 1.3;

/** Where the moving parts of the vampire hang from. */
export const VAMPIRE = {
  hipX: 0.075,
  hipY: 0.37,
  shoulderX: 0.185,
  shoulderY: 0.735,
  /** The cape swings from the shoulders. */
  capeY: 0.8,
  /** The head turns and nods on the neck. */
  neckY: 0.82,
  /** Relative to the neck. */
  eyeY: 0.135 * HEAD_SCALE,
  eyeZ: 0.155 * HEAD_SCALE,
  centerY: 0.62,
} as const;

/** The bat: where its wings are hinged, at the body and in the middle. */
export const BAT = {
  wingX: 0.09,
  wingY: 0.05,
  /** From the root of a wing to its fold. */
  foldX: 0.25,
} as const;

export interface VampireModel {
  /** Tails, waistcoat, shirt, medal. */
  readonly body: BufferGeometry;
  /** Cape and collar, relative to the shoulders. */
  readonly cape: BufferGeometry;
  /** Head, hair, ears, fangs, relative to the neck. */
  readonly head: BufferGeometry;
  /** The two eyes, relative to the neck. */
  readonly eyes: BufferGeometry;
  /** A leg relative to the hip, an arm relative to the shoulder (they hang down). */
  readonly leg: BufferGeometry;
  readonly arm: BufferGeometry;
  readonly bat: BufferGeometry;
  readonly batEyes: BufferGeometry;
  /** The right wing (+X), root and tip, each from its own hinge; the left one is its mirror. */
  readonly wingRoot: BufferGeometry;
  readonly wingTip: BufferGeometry;
}

/** The same surface seen from its other side: normals and winding turned round. */
function insideOut(geometry: BufferGeometry): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  for (const name of Object.keys(g.attributes)) {
    const attribute = g.getAttribute(name);
    const size = attribute.itemSize;
    const flipped = new Float32Array(attribute.count * size);
    const sign = name === 'normal' ? -1 : 1;
    for (let i = 0; i < attribute.count; i++) {
      // Second and third corner of every triangle trade places.
      const from = i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1;
      for (let k = 0; k < size; k++) flipped[i * size + k] = attribute.getComponent(from, k) * sign;
    }
    g.setAttribute(name, new BufferAttribute(flipped, size));
  }
  return g;
}

/**
 * A cloth around the back, open in front by `gap` radians on each side of +Z.
 * `shape` moves the vertices of the ring at height fraction v (0 = first point
 * of the profile) around the angle phi.
 */
function drape(
  profile: readonly (readonly [number, number])[],
  gap: number,
  shape: (phi: number, v: number) => number,
): BufferGeometry {
  const geometry = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    32,
    gap,
    TAU - gap * 2,
  );
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    const phi = Math.atan2(position.getX(i), position.getZ(i));
    position.setY(i, position.getY(i) + shape(phi, uv.getY(i)));
  }
  geometry.computeVertexNormals();
  return geometry;
}

function buildCape(): BufferGeometry {
  const Y = VAMPIRE.capeY;
  const profile: [number, number][] = [
    [0.43, 0.05 - Y],
    [0.385, 0.2 - Y],
    [0.325, 0.4 - Y],
    [0.275, 0.58 - Y],
    [0.245, 0.7 - Y],
    [0.2, 0.79 - Y],
    [0.1, 0.835 - Y],
  ];
  // The hem is cut in points, like the wing of a bat.
  const hem = (phi: number, v: number): number => (v < 0.01 ? 0.09 * (1 - Math.abs(Math.sin(phi * 3.5))) : 0);
  const outer = drape(profile, CAPE_GAP, hem);
  const inner = insideOut(
    drape(
      profile.map(([r, y]) => [r - 0.014, y] as const),
      CAPE_GAP,
      hem,
    ),
  );
  // The collar: it stands behind the head and ends in two high points in front.
  const collar: [number, number][] = [
    [0.12, 0],
    [0.17 * HEAD_SCALE, 0.08],
    [0.225 * HEAD_SCALE, 0.22],
    [0.255 * HEAD_SCALE, 0.36],
  ];
  const points = (phi: number, v: number): number => {
    const front = 1 - Math.min(1, Math.abs(Math.abs(phi) - COLLAR_GAP) / 0.75);
    return v * 0.1 * front;
  };
  const collarOut = drape(collar, COLLAR_GAP, points);
  const collarIn = insideOut(
    drape(
      collar.map(([r, y]) => [r - 0.012, y] as const),
      COLLAR_GAP,
      points,
    ),
  );
  const parts = [
    shadeVertical(part(outer, CAPE), 0.05 - Y, 0.6 - Y, 0.72),
    shadeVertical(part(inner, LINING), 0.05 - Y, 0.75 - Y, 0.75),
    part(collarOut, CAPE),
    part(collarIn, LINING),
    // The cord that ties it at the throat, and its two gold clasps.
    part(torus(0.115, 0.014, 6, 16, Math.PI), GOLD, xf(0, 0.0, 0.02, Math.PI / 2 + 0.15, 0, 0)),
    part(ball(0.034, 8, 6), GOLD, xf(-0.125, 0.0, 0.1)),
    part(ball(0.034, 8, 6), GOLD, xf(0.125, 0.0, 0.1)),
  ];
  // A red piping down the two edges of the cape.
  for (const side of [-1, 1]) {
    for (let i = 0; i < profile.length - 2; i++) {
      const [r0, y0] = profile[i]!;
      const [r1, y1] = profile[i + 1]!;
      const r = (r0 + r1) / 2;
      const length = Math.hypot(r1 - r0, y1 - y0) + 0.012;
      parts.push(
        part(
          cyl(0.012, 0.012, length, 5),
          CAPE_TRIM,
          xf(side * r * Math.sin(CAPE_GAP), (y0 + y1) / 2, r * Math.cos(CAPE_GAP), -0.2, 0, side * 0.15),
        ),
      );
    }
  }
  return mergeParts(parts);
}

function buildBody(): BufferGeometry {
  return shadeVertical(
    mergeParts([
      // The tailcoat, narrow at the waist, wide at the shoulders.
      part(
        lathe(
          [
            [0, 0.33],
            [0.15, 0.34],
            [0.155, 0.42],
            [0.135, 0.52],
            [0.165, 0.66],
            [0.185, 0.74],
            [0.12, 0.81],
            [0, 0.83],
          ],
          16,
        ),
        COAT,
        xf(0, 0, 0, 0, 0, 0, 1.05, 1, 0.82),
      ),
      part(ball(0.075, 10, 8), COAT_LIGHT, xf(-0.165, 0.745, 0)),
      part(ball(0.075, 10, 8), COAT_LIGHT, xf(0.165, 0.745, 0)),
      // The waistcoat, its buttons, the lapels over it.
      part(rbox(0.17, 0.32, 0.08, 0.03), WAISTCOAT, xf(0, 0.53, 0.105, -0.05, 0, 0)),
      part(ball(0.014, 6, 4), GOLD, xf(0, 0.44, 0.15)),
      part(ball(0.014, 6, 4), GOLD, xf(0, 0.51, 0.15)),
      part(ball(0.014, 6, 4), GOLD, xf(0, 0.58, 0.148)),
      part(rbox(0.05, 0.26, 0.04, 0.012), COAT_LIGHT, xf(-0.095, 0.62, 0.125, -0.05, 0.3, -0.22)),
      part(rbox(0.05, 0.26, 0.04, 0.012), COAT_LIGHT, xf(0.095, 0.62, 0.125, -0.05, -0.3, 0.22)),
      // The shirt, a lace jabot and a ruby on a gold medal.
      part(rbox(0.11, 0.12, 0.05, 0.02), LINEN, xf(0, 0.725, 0.12, -0.1, 0, 0)),
      part(ball(0.05, 8, 6), LINEN, xf(0, 0.775, 0.125, 0, 0, 0, 1.2, 0.7, 0.7)),
      part(ball(0.04, 8, 6), LINEN, xf(0, 0.7, 0.15, 0, 0, 0, 1.2, 1.1, 0.5)),
      part(cyl(0.036, 0.036, 0.014, 12), GOLD, xf(0, 0.645, 0.163, Math.PI / 2, 0, 0)),
      part(ball(0.021, 8, 6), RUBY, xf(0, 0.645, 0.172, 0, 0, 0, 1, 1, 0.6)),
      // The tails of the coat, behind.
      part(rbox(0.1, 0.22, 0.03, 0.012), COAT, xf(-0.07, 0.28, -0.13, 0.12, 0, 0.06)),
      part(rbox(0.1, 0.22, 0.03, 0.012), COAT, xf(0.07, 0.28, -0.13, 0.12, 0, -0.06)),
    ]),
    0.15,
    0.75,
    0.72,
  );
}

function buildHead(): BufferGeometry {
  const Y = (y: number): number => y - VAMPIRE.neckY;
  const parts = [
    part(cyl(0.055, 0.06, 0.09, 10), SKIN_SHADE, xf(0, Y(0.825), 0)),
    // A long pale face, narrow at the chin.
    part(ball(0.158, 18, 14), SKIN, xf(0, Y(0.965), 0.005, 0, 0, 0, 1, 1.08, 0.96)),
    part(ball(0.085, 12, 8), SKIN, xf(0, Y(0.858), 0.055, 0, 0, 0, 1, 0.85, 1)),
    part(cyl(0.014, 0.026, 0.085, 6), SKIN_SHADE, xf(0, Y(0.93), 0.162, -0.35, 0, 0)),
    // Pointed ears.
    part(cyl(0, 0.036, 0.13, 6), SKIN, xf(-0.17, Y(0.985), -0.005, 0, 0, 0.5, 1, 1, 0.55)),
    part(cyl(0, 0.036, 0.13, 6), SKIN, xf(0.17, Y(0.985), -0.005, 0, 0, -0.5, 1, 1, 0.55)),
    // Black hair combed back, with its point in the middle of the forehead.
    part(dome(0.172, 18, 8), HAIR, xf(0, Y(0.99), -0.022, -0.62, 0, 0, 1, 1, 1.04)),
    part(ball(0.12, 12, 8), HAIR, xf(0, Y(0.955), -0.09, 0, 0, 0, 1.12, 1.25, 0.8)),
    part(cyl(0.056, 0, 0.09, 6), HAIR, xf(0, Y(1.072), 0.112, 0.75, 0, 0, 1.15, 1, 0.5)),
    // The mouth and the two fangs.
    part(rbox(0.09, 0.026, 0.02, 0.008), MOUTH, xf(0, Y(0.873), 0.137)),
    part(cyl(0.013, 0, 0.05, 5), TOOTH, xf(-0.028, Y(0.857), 0.15)),
    part(cyl(0.013, 0, 0.05, 5), TOOTH, xf(0.028, Y(0.857), 0.15)),
  ];
  for (const side of [-1, 1]) {
    parts.push(part(ball(0.05, 10, 8), SOCKET, xf(side * 0.068, 0.135, 0.124, 0, 0, side * 0.25, 1.12, 0.85, 0.5)));
    parts.push(
      part(rbox(0.09, 0.018, 0.028, 0.007), HAIR, xf(side * 0.072, Y(1.012), 0.138, 0, side * 0.3, side * 0.42)),
    );
    // A streak of silver at the temples.
    parts.push(part(rbox(0.018, 0.05, 0.11, 0.008), 0x9a8ea8, xf(side * 0.158, Y(1.03), 0.02, -0.4, 0, side * -0.4)));
  }
  return mergeParts(parts).scale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE);
}

function buildArm(): BufferGeometry {
  const parts = [
    part(cyl(0.056, 0.05, 0.27, 9), COAT, xf(0, -0.125, 0)),
    part(cyl(0.056, 0.048, 0.045, 10), LINEN, xf(0, -0.265, 0)),
    part(ball(0.048, 9, 7), SKIN, xf(0, -0.315, 0.006, 0, 0, 0, 0.9, 1.1, 0.8)),
  ];
  // Long fingers, bent like claws.
  for (const [fx, tilt] of [
    [-0.03, -0.25],
    [0, 0],
    [0.03, 0.25],
  ] as const) {
    parts.push(part(cyl(0.013, 0.004, 0.085, 5), SKIN, xf(fx, -0.378, 0.02, -0.35, 0, tilt)));
  }
  return mergeParts(parts);
}

function buildLeg(): BufferGeometry {
  return mergeParts([
    part(cyl(0.066, 0.052, 0.3, 9), COAT, xf(0, -0.15, 0)),
    part(rbox(0.095, 0.075, 0.19, 0.03), HAIR, xf(0, -0.332, 0.035)),
    part(rbox(0.05, 0.022, 0.012, 0.004), GOLD, xf(0, -0.312, 0.125)),
  ]);
}

function buildBat(): BufferGeometry {
  const parts = [
    part(ball(0.135, 14, 10), FUR, xf(0, 0, -0.02, 0, 0, 0, 0.95, 1, 1.12)),
    part(ball(0.095, 12, 8), FUR_LIGHT, xf(0, -0.045, 0.045, 0, 0, 0, 1, 1, 0.9)),
    part(ball(0.12, 14, 10), FUR, xf(0, 0.105, 0.1)),
    part(ball(0.056, 10, 8), FUR_LIGHT, xf(0, 0.072, 0.2, 0, 0, 0, 1.15, 0.8, 0.8)),
    part(ball(0.018, 6, 5), 0x1c1020, xf(0, 0.09, 0.245)),
    part(cyl(0.01, 0, 0.045, 5), TOOTH, xf(-0.022, 0.035, 0.225)),
    part(cyl(0.01, 0, 0.045, 5), TOOTH, xf(0.022, 0.035, 0.225)),
  ];
  for (const side of [-1, 1]) {
    parts.push(part(cyl(0, 0.058, 0.17, 7), FUR, xf(side * 0.075, 0.24, 0.075, 0, 0, side * -0.32, 1, 1, 0.5)));
    parts.push(part(cyl(0, 0.036, 0.12, 6), EAR, xf(side * 0.075, 0.225, 0.092, 0, 0, side * -0.32, 1, 1, 0.45)));
    parts.push(part(cyl(0.012, 0.004, 0.07, 5), BONE, xf(side * 0.045, -0.14, -0.06, 0.4, 0, 0)));
  }
  return mergeParts(parts);
}

/** A flat piece of wing skin from its outline [x, z], with the bones that hold it. */
function buildWing(
  outline: readonly (readonly [number, number])[],
  bones: readonly (readonly [number, number, number, number])[],
): BufferGeometry {
  const shape = new Shape(outline.map(([x, z]) => new Vector2(x, z)));
  const parts = [part(new ShapeGeometry(shape).rotateX(Math.PI / 2), WING)];
  for (const [x0, z0, x1, z1] of bones) {
    const length = Math.hypot(x1 - x0, z1 - z0);
    // A cylinder lies along Y: laid on the wing, then turned towards its end.
    parts.push(
      part(
        cyl(0.009, 0.014, length, 5).rotateX(Math.PI / 2),
        BONE,
        xf((x0 + x1) / 2, 0.004, (z0 + z1) / 2, 0, Math.atan2(x1 - x0, z1 - z0), 0),
      ),
    );
  }
  return mergeParts(parts);
}

export function buildVampire(): VampireModel {
  const F = BAT.foldX;
  return {
    body: buildBody(),
    cape: buildCape(),
    head: buildHead(),
    eyes: mergeParts(
      [-1, 1].map((side) =>
        part(
          ball(0.036, 10, 8),
          0xffffff,
          xf(side * 0.068, 0.135, 0.141, 0, side * 0.35, side * 0.32, 1.25, 0.74, 0.6),
        ),
      ),
    ).scale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE),
    leg: buildLeg(),
    arm: buildArm(),
    bat: shadeVertical(buildBat(), -0.15, 0.2, 0.75),
    batEyes: mergeParts(
      [-1, 1].map((side) =>
        part(ball(0.026, 8, 6), 0xffffff, xf(side * 0.052, 0.135, 0.195, 0, 0, side * 0.3, 1.1, 0.8, 0.7)),
      ),
    ),
    wingRoot: buildWing(
      [
        [0, 0.07],
        [F * 0.5, 0.15],
        [F, 0.19],
        [F, -0.13],
        [F * 0.62, -0.08],
        [F * 0.3, -0.14],
        [0, -0.09],
      ],
      [
        [0, 0.06, F, 0.19],
        [F, 0.19, F, -0.13],
      ],
    ),
    wingTip: buildWing(
      [
        [0, 0.19],
        [0.14, 0.15],
        [0.31, 0.0],
        [0.235, -0.02],
        [0.2, -0.11],
        [0.12, -0.075],
        [0, -0.13],
      ],
      [
        [0, 0.19, 0.31, 0.0],
        [0, 0.19, 0.2, -0.11],
      ],
    ),
  };
}

export function disposeVampireModel(model: VampireModel): void {
  for (const geometry of Object.values(model) as BufferGeometry[]) geometry.dispose();
}
