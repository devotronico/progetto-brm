/**
 * Model of the ghost: an old bed sheet with nobody in it, floating a hand above
 * the floor. A tall bell of cloth with a ragged, rippling hem, two sleeves that
 * end in a flap, hollow eyes with a cold light deep inside, a mouth that opens in
 * a wail, and a broken chain on its right wrist. The sheet, the face and the
 * eyes are separate parts because each has its own material: the sheet turns
 * see-through, the face stays readable, the eyes glow. The soul a ghost leaves
 * is a ball of light with two eyes closed in sleep.
 */
import type { BufferGeometry } from 'three';
import { ball, cyl, lathe, mergeParts, part, rbox, shadeVertical, torus, xf } from '../core/model';

export interface GhostModel {
  /** The sheet, origin on the floor under its middle. */
  sheet: BufferGeometry;
  /** Hollow eyes and brows, in the space of the sheet. */
  face: BufferGeometry;
  /** The mouth, origin at its middle: it opens in the chase. */
  mouth: BufferGeometry;
  /** The lights in the eyes, in the space of the sheet (drawn with a glowing material). */
  eyes: BufferGeometry;
  /** A sleeve hanging from the shoulder (origin), used on both sides. */
  arm: BufferGeometry;
  /** The shackle and its links, hanging from the wrist (origin). */
  chain: BufferGeometry;
}

/** The ball of light a dead ghost leaves, origin at its middle, and the sleeping face on it. */
export interface SoulModel {
  ball: BufferGeometry;
  face: BufferGeometry;
}

/** Where the moving parts attach, in the space of the sheet. */
export const GHOST = {
  shoulderX: 0.235,
  shoulderY: 0.6,
  mouthY: 0.61,
  mouthZ: 0.262,
  /** Relative to the shoulder. */
  wristY: -0.27,
  /** Height of the middle of the whole figure, for effects. */
  centerY: 0.55,
  /** How high the soul floats. */
  soulY: 0.46,
} as const;

const SHEET = 0xeef1ff;
const SHEET_FOLD = 0xc3cbec;
const HOLLOW = 0x1b1636;
const GLINT = 0xffffff;
const IRON = 0x5a5d74;
const LID = 0x4a5a9a;

/** The bell of cloth, from the hem up to the crown. */
const SHEET_PROFILE: readonly (readonly [number, number])[] = [
  [0.335, 0.05],
  [0.32, 0.12],
  [0.29, 0.24],
  [0.262, 0.38],
  [0.255, 0.52],
  [0.27, 0.64],
  [0.268, 0.74],
  [0.235, 0.85],
  [0.165, 0.935],
  [0.08, 0.975],
  [0, 0.985],
];
/** Folds around the sheet: they start under the head and deepen down to the hem, where they end in points. */
const FOLDS = 7;

function buildSheet(): BufferGeometry {
  const cloth = lathe(SHEET_PROFILE, 42);
  const position = cloth.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const depth = Math.max(0, 1 - y / 0.6);
    const wave = Math.cos(Math.atan2(x, z) * FOLDS);
    const swell = 1 + wave * 0.13 * depth;
    position.setXYZ(i, x * swell, y - wave * 0.055 * depth * depth, z * swell);
  }
  cloth.computeVertexNormals();
  const sheet = part(cloth, SHEET);
  // The hollows of the folds are darker than their ridges.
  const color = sheet.getAttribute('color');
  const at = sheet.getAttribute('position');
  for (let i = 0; i < color.count; i++) {
    const y = at.getY(i);
    const wave = Math.cos(Math.atan2(at.getX(i), at.getZ(i)) * FOLDS);
    const f = 1 - 0.26 * Math.max(0, 1 - y / 0.62) * (0.5 - 0.5 * wave);
    color.setXYZ(i, color.getX(i) * f, color.getY(i) * f, color.getZ(i) * Math.sqrt(f));
  }
  return shadeVertical(sheet, 0, 0.7, 0.72);
}

export function buildGhost(): GhostModel {
  const eye = (side: number): BufferGeometry[] => [
    part(
      ball(0.062, 14, 10),
      HOLLOW,
      xf(side * 0.098, 0.775, 0.222, -0.16, side * 0.34, side * -0.16, 0.86, 1.38, 0.36),
    ),
    // A brow of cloth pulled down towards the outside: it looks more sorry than cross.
    part(rbox(0.12, 0.026, 0.03, 0.012), SHEET_FOLD, xf(side * 0.104, 0.875, 0.196, -0.5, side * 0.38, side * -0.32)),
  ];
  const links: BufferGeometry[] = [part(torus(0.05, 0.016, 6, 12), IRON, xf(0, 0, 0, Math.PI / 2, 0, 0))];
  for (let i = 0; i < 4; i++) {
    links.push(
      part(
        torus(0.026, 0.009, 5, 8),
        IRON,
        xf(0.04, -0.045 - i * 0.055, 0, 0, i % 2 ? Math.PI / 2 : 0, 0, 0.8, 1.4, 1),
      ),
    );
  }
  return {
    sheet: buildSheet(),
    face: mergeParts([...eye(-1), ...eye(1)]),
    mouth: part(ball(0.05, 12, 8), HOLLOW, xf(0, 0, 0, -0.05, 0, 0, 0.95, 1.1, 0.4)),
    eyes: mergeParts([
      part(ball(0.022, 8, 6), GLINT, xf(-0.094, 0.768, 0.246)),
      part(ball(0.022, 8, 6), GLINT, xf(0.094, 0.768, 0.246)),
    ]),
    arm: shadeVertical(
      mergeParts([
        part(ball(0.082, 10, 8), SHEET, xf(0, -0.01, 0)),
        part(cyl(0.078, 0.066, 0.2, 10), SHEET, xf(0, -0.11, 0)),
        // The flap of cloth over the hand it does not have.
        part(cyl(0.066, 0.02, 0.13, 10), SHEET, xf(0, -0.27, 0.012, 0.14, 0, 0)),
      ]),
      -0.34,
      0.05,
      0.74,
    ),
    chain: mergeParts(links),
  };
}

export function buildSoul(): SoulModel {
  return {
    ball: ball(0.15, 24, 18),
    face: mergeParts(
      [-1, 1].map((side) =>
        part(torus(0.032, 0.0085, 5, 10, Math.PI), LID, xf(side * 0.055, 0.012, 0.142, -0.08, side * 0.35, Math.PI)),
      ),
    ),
  };
}

export function disposeModel(model: GhostModel | SoulModel): void {
  for (const geometry of Object.values(model) as BufferGeometry[]) geometry.dispose();
}
