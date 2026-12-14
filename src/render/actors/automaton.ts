/**
 * Model of the players: little wind-up tin automata. Every seat has the same
 * chunky body in its own colour plus one unmistakable piece of headgear, so the
 * four are told apart by silhouette as well as by colour:
 *   seat 0  a funnel worn as a hat        seat 1  two ear dishes
 *   seat 2  a propeller cap               seat 3  twin bolts
 * The model is split into the parts that move on their own.
 */
import { Color, type BufferGeometry } from 'three';
import type { SlotLook } from '../../contracts';
import { ball, cyl, dome, drumProfile, lathe, mergeParts, part, rbox, shadeVertical, torus, xf } from '../core/model';

export interface AutomatonModel {
  /** Torso, origin at the hips. */
  body: BufferGeometry;
  /** Head with face plate and fixed headgear, origin at the neck. */
  head: BufferGeometry;
  /** Both eyes, origin at the middle of the face plate. */
  eyes: BufferGeometry;
  /** One foot, origin on the floor under the ankle. */
  foot: BufferGeometry;
  /** One arm hanging down, origin at the shoulder. */
  arm: BufferGeometry;
  /** Wind-up key, origin on its shaft where it enters the back; it spins around Z. */
  key: BufferGeometry;
  /** Spinning part of the headgear (the propeller), origin on its vertical axis; null for the other seats. */
  spinner: BufferGeometry | null;
}

/** Where the moving parts attach, in the space of their parent. */
export const AUTOMATON = {
  hipY: 0.1,
  footX: 0.135,
  /** Relative to the body. */
  neckY: 0.4,
  shoulderX: 0.285,
  shoulderY: 0.27,
  keyY: 0.2,
  keyZ: -0.24,
  /** Relative to the head. */
  eyesY: 0.2,
  eyesZ: 0.262,
  spinnerY: 0.6,
  /** Height of the top of the head above the floor (without headgear). */
  headTop: 0.9,
  /** Height of the middle of the whole figure, for effects and the shield bubble. */
  centerY: 0.5,
} as const;

const FACE = 0x1b1730;
const STEEL = 0xc5cfdf;
const STEEL_DARK = 0x8791a6;
const BRASS = 0xf0b23c;
const BRASS_DARK = 0xb87a1c;
const CREAM = 0xfff3dc;
const GLOVE = 0xfff7ea;

function mix(a: string, b: number | string, t: number): Color {
  return new Color(a).lerp(new Color(b), t);
}

function headgear(slot: number): { fixed: BufferGeometry[]; spinner: BufferGeometry | null } {
  switch (slot % 4) {
    case 0:
      // A kitchen funnel, upside down.
      return {
        fixed: [
          part(torus(0.235, 0.028, 6, 18), STEEL_DARK, xf(0, 0.405, 0, Math.PI / 2, 0, 0)),
          part(cyl(0.06, 0.235, 0.2, 18), STEEL, xf(0, 0.5, 0)),
          part(cyl(0.045, 0.06, 0.16, 12), STEEL, xf(0, 0.68, 0)),
          part(torus(0.047, 0.014, 5, 12), STEEL_DARK, xf(0, 0.76, 0, Math.PI / 2, 0, 0)),
        ],
        spinner: null,
      };
    case 1: {
      // Two listening dishes on stalks.
      const fixed: BufferGeometry[] = [];
      for (const side of [-1, 1]) {
        fixed.push(part(cyl(0.04, 0.04, 0.1, 8), STEEL_DARK, xf(side * 0.31, 0.22, 0, 0, 0, Math.PI / 2)));
        fixed.push(part(cyl(0.17, 0.05, 0.08, 16), STEEL, xf(side * 0.385, 0.22, 0, 0, 0, -side * (Math.PI / 2))));
        fixed.push(part(cyl(0.17, 0.17, 0.02, 16, true), STEEL_DARK, xf(side * 0.432, 0.22, 0, 0, 0, Math.PI / 2)));
        fixed.push(part(ball(0.04, 8, 6), CREAM, xf(side * 0.42, 0.22, 0)));
      }
      return { fixed, spinner: null };
    }
    case 2: {
      // A beanie with a propeller on top.
      const blade = (side: number): BufferGeometry =>
        part(rbox(0.27, 0.022, 0.1, 0.01), CREAM, xf(side * 0.165, 0, 0, side * 0.3, 0, 0));
      return {
        fixed: [
          part(dome(0.17, 14, 5), STEEL, xf(0, 0.385, 0, 0, 0, 0, 1, 0.62, 1)),
          part(cyl(0.024, 0.03, 0.13, 8), STEEL_DARK, xf(0, 0.54, 0)),
        ],
        spinner: mergeParts([blade(-1), blade(1), part(ball(0.045, 8, 6), 0xe8483a)]),
      };
    }
    default: {
      // Two fat hexagonal bolts.
      const fixed: BufferGeometry[] = [];
      for (const side of [-1, 1]) {
        fixed.push(part(cyl(0.05, 0.055, 0.14, 8), STEEL_DARK, xf(side * 0.15, 0.46, 0)));
        fixed.push(part(cyl(0.095, 0.095, 0.075, 6), STEEL, xf(side * 0.15, 0.565, 0)));
      }
      return { fixed, spinner: null };
    }
  }
}

export function buildAutomaton(look: SlotLook): AutomatonModel {
  const main = new Color(look.color);
  const dark = new Color(look.dark);
  const trim = mix(look.dark, 0x15122a, 0.35);
  const bright = mix(look.color, look.light, 0.4);

  const body = shadeVertical(
    mergeParts([
      part(lathe(drumProfile(0.255, 0.38, 0.09, 0.02), 18), main),
      part(torus(0.25, 0.03, 6, 18), trim, xf(0, 0.045, 0, Math.PI / 2, 0, 0)),
      // chest plate with two rivets
      part(rbox(0.25, 0.17, 0.05, 0.025), CREAM, xf(0, 0.2, 0.243)),
      part(ball(0.022, 6, 5), dark, xf(-0.075, 0.2, 0.272)),
      part(ball(0.022, 6, 5), dark, xf(0.075, 0.2, 0.272)),
      // socket of the key and the neck
      part(cyl(0.07, 0.07, 0.05, 10), trim, xf(0, AUTOMATON.keyY, -0.245, Math.PI / 2, 0, 0)),
      part(cyl(0.1, 0.12, 0.07, 12), trim, xf(0, 0.385, 0)),
      // shoulder studs
      part(ball(0.06, 8, 6), trim, xf(-0.255, AUTOMATON.shoulderY, 0)),
      part(ball(0.06, 8, 6), trim, xf(0.255, AUTOMATON.shoulderY, 0)),
    ]),
    0,
    0.3,
    0.7,
  );

  const gear = headgear(look.slot);
  const head = shadeVertical(
    mergeParts([
      part(rbox(0.56, 0.4, 0.48, 0.13, 2), bright, xf(0, 0.2, 0)),
      part(rbox(0.43, 0.25, 0.07, 0.035), FACE, xf(0, AUTOMATON.eyesY, 0.222)),
      part(rbox(0.47, 0.29, 0.03, 0.02), trim, xf(0, AUTOMATON.eyesY, 0.231)),
      // a rivet on each temple
      part(ball(0.028, 6, 5), STEEL, xf(-0.283, 0.2, 0.06)),
      part(ball(0.028, 6, 5), STEEL, xf(0.283, 0.2, 0.06)),
      ...gear.fixed,
    ]),
    0,
    0.35,
    0.8,
  );

  const eye = (side: number): BufferGeometry =>
    part(ball(0.062, 12, 8), 0xffffff, xf(side * 0.105, 0, 0, 0, 0, 0, 1, 1.08, 0.35));
  const eyes = mergeParts([eye(-1), eye(1)]);

  const foot = shadeVertical(
    mergeParts([
      part(rbox(0.18, 0.11, 0.27, 0.05), trim, xf(0, 0.055, 0.035)),
      part(rbox(0.14, 0.03, 0.2, 0.012), dark, xf(0, 0.118, 0.03)),
    ]),
    0,
    0.11,
    0.75,
  );

  const arm = mergeParts([
    part(cyl(0.045, 0.05, 0.15, 8), trim, xf(0, -0.085, 0)),
    part(ball(0.078, 10, 8), GLOVE, xf(0, -0.19, 0)),
  ]);

  const key = mergeParts([
    part(cyl(0.028, 0.028, 0.14, 8), BRASS_DARK, xf(0, 0, -0.07, Math.PI / 2, 0, 0)),
    part(torus(0.078, 0.028, 6, 14), BRASS, xf(-0.1, 0, -0.15)),
    part(torus(0.078, 0.028, 6, 14), BRASS, xf(0.1, 0, -0.15)),
    part(rbox(0.07, 0.07, 0.06, 0.02), BRASS_DARK, xf(0, 0, -0.15)),
  ]);

  return { body, head, eyes, foot, arm, key, spinner: gear.spinner };
}

export function disposeAutomaton(model: AutomatonModel): void {
  model.body.dispose();
  model.head.dispose();
  model.eyes.dispose();
  model.foot.dispose();
  model.arm.dispose();
  model.key.dispose();
  model.spinner?.dispose();
}
