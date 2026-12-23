import type { StageLayout } from '../themeKit';
import type { LandBuilder } from './builder';

/** A colour and how strong it is. */
export type Tone = readonly [color: number, strength: number];

/** How a land is lit and how it fades away. */
export interface LandLook {
  /** How far below the stage the ground lies. */
  depth: number;
  /**
   * Columns and rows of the map that the land is laid out around. Around a stage
   * of another size the whole land, depth included, grows or shrinks with it, so
   * that what stands at its sides stays in view.
   */
  around: readonly [cols: number, rows: number];
  /** Size of the land against the stage (default 1): smaller looks farther away. */
  scale?: number;
  /** Evening air between the stage and the land: how much of the haze colour lies over everything (0..1). */
  veil?: number;
  /** Light from the side of the key light, from the sky and from below. */
  key: Tone;
  sky: Tone;
  bounce: Tone;
  /** The afterglow, low from the far side. */
  back: Tone;
  /** Distances at which the haze begins and at which it hides everything. */
  haze: readonly [number, number];
  /** Light behind the windows, and the share of them that is lit. */
  window?: Tone;
  lit?: number;
  shutter?: number;
  /** How strongly the lamps light what stands around them. */
  lampGain?: number;
  /** Low fog: how thick (0..1) and how high above the ground it reaches. */
  fog?: { color: number; amount: number; top: number };
}

export interface Land {
  look: LandLook;
  /** Set when the land reaches up to the stage and has to be rebuilt for a stage of another size. */
  fitted?: boolean;
  build(land: LandBuilder, stage: StageLayout): void;
}
