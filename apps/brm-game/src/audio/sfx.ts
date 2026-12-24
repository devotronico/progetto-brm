/**
 * The sound effects of the festival and of the adventure: every sound is a small
 * recipe of tones and filtered noise bursts (see synth.ts). Nothing here keeps state.
 */
import type { SoundName } from '../contracts';
import type { EnemyKind, TrapKind } from '../config';
import type { DeathCause, FloorPickupKind, Leftover, PuddleKind } from '../sim/types';
import { arpeggio, midiToHz, noise, tone, type Voice } from './synth';

export function bombPlaced(v: Voice, pan: number): void {
  tone(v, { from: 190, to: 85, duration: 0.1, gain: 0.45, pan });
  noise(v, { filter: 'highpass', from: 5200, duration: 0.22, gain: 0.05, pan, at: 0.02 });
}

export function bombKicked(v: Voice, pan: number): void {
  tone(v, { type: 'triangle', from: 200, via: [560, 0.45], to: 300, duration: 0.2, gain: 0.32, pan });
  tone(v, { from: 120, to: 70, duration: 0.07, gain: 0.3, pan });
}

export function bombStopped(v: Voice, pan: number): void {
  tone(v, { type: 'triangle', from: 170, to: 105, duration: 0.06, gain: 0.22, pan });
}

/**
 * A firework going off. `size` grows with the blast range (about 0.8–1.3);
 * `crowd` is how many other blasts started in the last instant: the more there
 * are, the quieter and drier each one gets, so a chain neither clips nor smears.
 */
export function explosion(v: Voice, pan: number, size: number, crowd: number): void {
  const level = size / (1 + crowd) ** 1.3;
  tone(v, { from: 130, to: 36, duration: 0.5, gain: 0.7 * level, pan, attack: 0.002 });
  noise(v, { filter: 'lowpass', from: 2400, to: 180, duration: 0.55, gain: 0.5 * level, pan, attack: 0.002 });
  if (crowd >= 2) return;
  // Sparkle tail: a handful of bright crackles and two falling "stars".
  for (let i = 0; i < 7; i++) {
    const at = 0.12 + i * 0.07 + ((i * 37) % 11) * 0.006;
    noise(v, {
      filter: 'highpass',
      from: 5500 + ((i * 53) % 7) * 400,
      duration: 0.05,
      gain: 0.11 * level,
      pan: pan + ((i % 3) - 1) * 0.2,
      at,
    });
  }
  tone(v, { from: 2300, to: 1200, duration: 0.3, gain: 0.05 * level, pan, at: 0.1 });
  tone(v, { from: 3100, to: 1700, duration: 0.25, gain: 0.04 * level, pan: -pan, at: 0.22 });
}

export function crateIgnited(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 950, q: 2.2, duration: 0.08, gain: 0.3, pan });
  tone(v, { type: 'triangle', from: 310, to: 140, duration: 0.07, gain: 0.2, pan });
}

/** A pickup coming to light: two small bells. The key of a dead automaton calls louder: three, like a music box. */
export function pickupSpawned(v: Voice, pan: number, kind: FloorPickupKind): void {
  if (kind === 'revive') {
    arpeggio(v, [76, 83, 88], 0.11, { type: 'sine', gain: 0.14, duration: 0.3, pan });
    arpeggio(v, [88, 95, 100], 0.11, { type: 'triangle', gain: 0.035, duration: 0.22, pan });
    return;
  }
  arpeggio(v, [88, 93], 0.06, { type: 'sine', gain: 0.07, duration: 0.09, pan });
}

const PICKUP_JINGLES: Readonly<Record<FloorPickupKind, { notes: readonly number[]; type: OscillatorType }>> = {
  bomb: { notes: [72, 76, 79], type: 'triangle' },
  range: { notes: [74, 78, 81], type: 'triangle' },
  speed: { notes: [76, 80, 83, 88], type: 'triangle' },
  kick: { notes: [67, 72, 76], type: 'square' },
  pierce: { notes: [69, 73, 76, 81], type: 'sawtooth' },
  shield: { notes: [72, 79, 84], type: 'sine' },
  revive: { notes: [76, 83, 88], type: 'sine' },
};

export function pickupCollected(v: Voice, pan: number, kind: FloorPickupKind): void {
  const jingle = PICKUP_JINGLES[kind];
  const soft = jingle.type === 'square' || jingle.type === 'sawtooth';
  arpeggio(v, jingle.notes, 0.055, { type: jingle.type, gain: soft ? 0.13 : 0.2, duration: 0.1, pan });
}

export function pickupDestroyed(v: Voice, pan: number): void {
  noise(v, { filter: 'highpass', from: 3200, duration: 0.2, gain: 0.08, pan });
  tone(v, { from: 620, to: 190, duration: 0.16, gain: 0.07, pan });
}

export function shieldBroken(v: Voice, pan: number): void {
  tone(v, { from: 1900, to: 820, duration: 0.14, gain: 0.25, pan });
  noise(v, { filter: 'bandpass', from: 4200, q: 3, duration: 0.09, gain: 0.2, pan });
}

/**
 * Pulcinella's voice through the swazzle in his mouth: a squeaky, nasal buzz, like
 * a kazoo (a saw roughened by a fast wobble, its octave and a narrow nasal hiss).
 */
function swazzle(v: Voice, pan: number, at: number, from: number, to: number, duration: number, gain: number): void {
  tone(v, { type: 'sawtooth', from, to, duration, gain, pan, at, attack: 0.012, vibrato: [34, from * 0.04] });
  tone(v, { type: 'square', from: from * 2, to: to * 2, duration: duration * 0.8, gain: gain * 0.2, pan, at });
  noise(v, { filter: 'bandpass', from: 2600, q: 8, duration, gain: gain * 0.6, pan, at, attack: 0.012 });
}

/**
 * A ghost's voice: a hollow "ooh" - a pure tone and its fifth, a hair apart in
 * tune, over a breath of cold air - that slides from `from` over `peak` to `to`.
 */
function ghostCry(
  v: Voice,
  pan: number,
  at: number,
  [from, peak, to]: readonly [number, number, number],
  duration: number,
  gain: number,
): void {
  const wobble: [number, number] = [5.5, peak * 0.035];
  tone(v, { type: 'sine', from, via: [peak, 0.45], to, duration, gain, pan, at, attack: 0.09, vibrato: wobble });
  tone(v, {
    type: 'triangle',
    from: from * 1.503,
    via: [peak * 1.503, 0.45],
    to: to * 1.503,
    duration,
    gain: gain * 0.3,
    pan,
    at,
    attack: 0.12,
    vibrato: wobble,
  });
  noise(v, {
    filter: 'bandpass',
    from: peak * 1.6,
    to: to * 1.6,
    q: 5,
    duration,
    gain: gain * 0.7,
    pan,
    at,
    attack: 0.1,
  });
}

/**
 * An enemy has seen somebody: a low, wobbling groan from a zombie, a wail that
 * swells and falls from a ghost, a squeaky "ih-ih-ih" giggle rising through
 * Pulcinella's swazzle, a dry, hollow moan from a mummy, a hiss through the fangs
 * and a low, slow laugh from a vampire.
 */
export function enemySpotted(v: Voice, pan: number, kind: EnemyKind): void {
  if (kind === 'ghost') {
    ghostCry(v, pan, 0, [330, 620, 280], 0.85, 0.15);
    return;
  }
  if (kind === 'pulcinella') {
    swazzle(v, pan, 0, 620, 720, 0.08, 0.095);
    swazzle(v, pan, 0.11, 720, 830, 0.08, 0.095);
    swazzle(v, pan, 0.22, 830, 960, 0.08, 0.095);
    swazzle(v, pan, 0.33, 960, 1240, 0.2, 0.09);
    return;
  }
  if (kind === 'mummy') {
    tone(v, { type: 'triangle', from: 92, via: [128, 0.4], to: 70, duration: 0.8, gain: 0.16, pan, vibrato: [5, 9] });
    noise(v, { filter: 'bandpass', from: 900, to: 500, q: 2, duration: 0.7, gain: 0.08, pan, attack: 0.12 });
    return;
  }
  if (kind === 'vampire') {
    noise(v, { filter: 'bandpass', from: 5200, to: 2400, q: 1.6, duration: 0.3, gain: 0.09, pan, attack: 0.07 });
    for (const [i, from] of [174.6, 164.8, 146.8, 138.6].entries()) {
      const at = 0.24 + i * 0.15;
      const last = i === 3;
      vampireVoice(v, pan, at, [from * 1.06, from, from * 0.9], last ? 0.34 : 0.13, 0.1);
    }
    return;
  }
  tone(v, { type: 'sawtooth', from: 110, via: [150, 0.35], to: 82, duration: 0.6, gain: 0.12, pan, vibrato: [7, 14] });
  noise(v, { filter: 'bandpass', from: 420, to: 260, q: 5, duration: 0.5, gain: 0.1, pan, attack: 0.06 });
}

/** A vampire's voice, dark and close to the ear: a deep tone with its throat (a nasal band of noise) over it. */
function vampireVoice(
  v: Voice,
  pan: number,
  at: number,
  [from, middle, to]: readonly [number, number, number],
  duration: number,
  gain: number,
): void {
  tone(v, { type: 'triangle', from, via: [middle, 0.4], to, duration, gain: gain * 1.5, pan, at, attack: 0.015 });
  tone(v, { type: 'square', from, via: [middle, 0.4], to, duration, gain: gain * 0.25, pan, at, attack: 0.02 });
  noise(v, { filter: 'bandpass', from: 720, to: 560, q: 4, duration, gain: gain * 0.7, pan, at, attack: 0.02 });
}

/** The leather wings of a bat: `beats` soft claps of air, quicker and quicker, from `at` on. */
function wingBeats(v: Voice, pan: number, at: number, beats: number, gain: number): void {
  let when = at;
  for (let i = 0; i < beats; i++) {
    noise(v, { filter: 'bandpass', from: 760, to: 260, q: 1.4, duration: 0.075, gain, pan, at: when, attack: 0.014 });
    when += Math.max(0.055, 0.1 - i * 0.008);
  }
}

/** The squeak of a bat: two chirps at the top of what one can hear well. */
function batSqueak(v: Voice, pan: number, at: number, gain: number): void {
  tone(v, { type: 'sine', from: 3300, via: [4700, 0.4], to: 3600, duration: 0.07, gain, pan, at });
  tone(v, {
    type: 'sine',
    from: 3900,
    via: [5300, 0.4],
    to: 3500,
    duration: 0.09,
    gain: gain * 0.8,
    pan,
    at: at + 0.095,
  });
}
/** A robot firing a missile: a hiss of thrust and a rising whoosh. */
export function missileFired(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 600, to: 2400, q: 1.5, duration: 0.45, gain: 0.18, pan, attack: 0.02 });
  tone(v, { type: 'sawtooth', from: 180, to: 520, duration: 0.3, gain: 0.08, pan });
}

/** A robot kicking a charge: a hydraulic hiss and a metal clank. */
export function robotKicked(v: Voice, pan: number): void {
  noise(v, { filter: 'highpass', from: 2000, to: 4000, duration: 0.1, gain: 0.1, pan });
  tone(v, { type: 'square', from: 260, to: 120, duration: 0.12, gain: 0.14, pan, at: 0.05 });
  tone(v, { type: 'triangle', from: 200, via: [560, 0.45], to: 300, duration: 0.2, gain: 0.24, pan, at: 0.06 });
}

/** An alien taking aim: a thin whine charging up. */
export function alienAiming(v: Voice, pan: number): void {
  tone(v, { type: 'sine', from: 600, to: 2400, duration: 0.5, gain: 0.08, pan, vibrato: [24, 40] });
  tone(v, { type: 'square', from: 300, to: 1200, duration: 0.5, gain: 0.03, pan });
}

/** An alien's laser: a sharp falling zap, with a crackle when it hits somebody. */
export function laserFired(v: Voice, pan: number, hit: boolean): void {
  tone(v, { type: 'sawtooth', from: 2600, to: 220, duration: 0.22, gain: 0.16, pan });
  tone(v, { type: 'square', from: 1800, to: 160, duration: 0.18, gain: 0.06, pan, at: 0.01 });
  if (hit) noise(v, { filter: 'highpass', from: 2500, to: 5000, duration: 0.16, gain: 0.14, pan, at: 0.04 });
}

/** An alien teleporting: a warble sliding up and away, then back down where it lands. */
export function alienTeleported(v: Voice, panFrom: number, panTo: number): void {
  tone(v, { type: 'sine', from: 300, to: 1800, duration: 0.22, gain: 0.16, pan: panFrom, vibrato: [30, 80] });
  tone(v, { type: 'sine', from: 1800, to: 500, duration: 0.24, gain: 0.14, pan: panTo, at: 0.18, vibrato: [30, 80] });
}

/** A player through a portal: a swirling whoosh, then a pop on the other side. */
export function playerTeleported(v: Voice, panFrom: number, panTo: number): void {
  noise(v, { filter: 'bandpass', from: 400, to: 2600, q: 3, duration: 0.3, gain: 0.14, pan: panFrom });
  tone(v, { type: 'triangle', from: 220, via: [880, 0.6], to: 660, duration: 0.3, gain: 0.14, pan: panFrom });
  tone(v, { type: 'sine', from: 900, to: 1400, duration: 0.08, gain: 0.16, pan: panTo, at: 0.28 });
}

/** A mummy raising its pyramid: stone grinding up out of the floor, then a thud. */
export function mummySheltered(v: Voice, pan: number): void {
  noise(v, { filter: 'lowpass', from: 500, to: 1400, duration: 0.25, gain: 0.22, pan, attack: 0.05 });
  tone(v, { type: 'triangle', from: 70, to: 48, duration: 0.25, gain: 0.32, pan, at: 0.22 });
}

/**
 * Pulcinella raising a crate against a blast: the wood creaks up out of the floor,
 * lands with a thunk and puffs a little dust.
 */
export function crateRaised(v: Voice, pan: number): void {
  tone(v, {
    type: 'sawtooth',
    from: 240,
    via: [380, 0.6],
    to: 330,
    duration: 0.15,
    gain: 0.05,
    pan,
    vibrato: [38, 40],
  });
  noise(v, { filter: 'bandpass', from: 900, to: 1600, q: 6, duration: 0.14, gain: 0.08, pan, attack: 0.03 });
  tone(v, { type: 'triangle', from: 190, to: 85, duration: 0.13, gain: 0.3, pan, at: 0.13, attack: 0.002 });
  noise(v, { filter: 'bandpass', from: 650, q: 2.5, duration: 0.06, gain: 0.2, pan, at: 0.13 });
  noise(v, { filter: 'lowpass', from: 1800, to: 400, duration: 0.3, gain: 0.07, pan, at: 0.16, attack: 0.03 });
}

/** A ghost fading: its body thins out into a cold shimmer that rises and is gone. */
export function ghostFaded(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 700, to: 5200, q: 3, duration: 0.5, gain: 0.13, pan, attack: 0.12 });
  tone(v, { type: 'sine', from: 420, to: 1650, duration: 0.45, gain: 0.09, pan, attack: 0.08, vibrato: [11, 50] });
  arpeggio(v, [86, 90, 93, 98], 0.07, { type: 'sine', gain: 0.045, duration: 0.2, pan, at: 0.12 });
}

/** A ghost solid again: the shimmer runs backwards and stops with a soft, clammy thump. */
export function ghostSolid(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 4200, to: 500, q: 3, duration: 0.3, gain: 0.1, pan, attack: 0.08 });
  tone(v, { type: 'sine', from: 1300, to: 260, duration: 0.3, gain: 0.08, pan, vibrato: [11, 40] });
  tone(v, { type: 'triangle', from: 150, to: 80, duration: 0.16, gain: 0.2, pan, at: 0.27 });
}

/** A ghost back from its soul: a music-box chord climbs out of the light, then a short, glad wail. */
export function ghostRevived(v: Voice, pan: number): void {
  noise(v, { filter: 'highpass', from: 2400, to: 6500, duration: 0.5, gain: 0.06, pan, attack: 0.2 });
  arpeggio(v, [67, 70, 74, 79, 82], 0.065, { type: 'sine', gain: 0.1, duration: 0.24, pan });
  ghostCry(v, pan, 0.34, [300, 760, 520], 0.5, 0.12);
}

/** A vampire turning into mist: its cloak swirls, and it goes out like a candle in a long, cold breath. */
export function vampireMisted(v: Voice, pan: number): void {
  noise(v, { filter: 'lowpass', from: 2600, to: 240, duration: 0.7, gain: 0.26, pan, attack: 0.05 });
  noise(v, { filter: 'bandpass', from: 900, to: 340, q: 5, duration: 0.8, gain: 0.16, pan, at: 0.08, attack: 0.2 });
  tone(v, { type: 'sine', from: 392, via: [262, 0.4], to: 98, duration: 0.7, gain: 0.11, pan, vibrato: [6, 14] });
  tone(v, { type: 'sine', from: 415, via: [277, 0.4], to: 104, duration: 0.7, gain: 0.06, pan, at: 0.03 });
}

/** The mist gathering back into a vampire: the breath runs backwards and ends with the snap of a cloak. */
export function vampireReformed(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 320, to: 1500, q: 2, duration: 0.42, gain: 0.17, pan, attack: 0.3 });
  tone(v, { type: 'sine', from: 98, to: 294, duration: 0.4, gain: 0.11, pan, attack: 0.25 });
  noise(v, { filter: 'bandpass', from: 1900, to: 600, q: 0.9, duration: 0.09, gain: 0.3, pan, at: 0.38 });
  tone(v, { type: 'triangle', from: 170, to: 82, duration: 0.14, gain: 0.2, pan, at: 0.38 });
}

/** A blast hits a vampire and a bat flies out of it: a snarl that shrinks into squeaks and a flurry of wings. */
export function batRisen(v: Voice, pan: number): void {
  noise(v, { filter: 'lowpass', from: 1500, to: 260, duration: 0.24, gain: 0.3, pan });
  tone(v, {
    type: 'sawtooth',
    from: 210,
    via: [330, 0.3],
    to: 1500,
    duration: 0.3,
    gain: 0.08,
    pan,
    vibrato: [24, 30],
  });
  batSqueak(v, pan, 0.24, 0.075);
  batSqueak(v, pan, 0.5, 0.06);
  wingBeats(v, pan, 0.2, 7, 0.24);
}

/**
 * A bat drains a player: a bite, a greedy gulp and the jingle of the lost pickups
 * running down the scale; then the wings fold into a cloak.
 */
export function playerDrained(v: Voice, pan: number): void {
  batSqueak(v, pan, 0, 0.07);
  tone(v, { type: 'sine', from: 190, via: [480, 0.55], to: 130, duration: 0.24, gain: 0.26, pan, at: 0.05 });
  noise(v, { filter: 'bandpass', from: 700, to: 2300, q: 4, duration: 0.22, gain: 0.2, pan, at: 0.05, attack: 0.1 });
  arpeggio(v, [84, 79, 75, 72, 67, 63, 60], 0.06, { type: 'triangle', gain: 0.12, duration: 0.12, pan, at: 0.24 });
  tone(v, { type: 'sawtooth', from: 131, to: 65, duration: 0.45, gain: 0.05, pan, at: 0.62, vibrato: [7, 5] });
  noise(v, { filter: 'bandpass', from: 1700, to: 500, q: 0.9, duration: 0.1, gain: 0.2, pan, at: 0.66 });
}

/** The crunch of snow pressed hard: a few dry grains, `gain` loud, from `at` on. */
function crunch(v: Voice, pan: number, at: number, gain: number, from = 1500): void {
  for (let i = 0; i < 3; i++) {
    const when = at + i * 0.022;
    noise(v, {
      filter: 'bandpass',
      from: from + i * 260,
      to: from * 0.7,
      q: 2.2,
      duration: 0.045,
      gain,
      pan,
      at: when,
    });
  }
}

/** Splinters of ice falling: `count` glassy pings, lower and lower. */
function iceTinkle(v: Voice, pan: number, at: number, count: number, gain: number): void {
  for (let i = 0; i < count; i++) {
    const from = 4700 - i * 330 + ((i * 53) % 7) * 170;
    const when = at + i * 0.045 + ((i * 37) % 5) * 0.007;
    tone(v, { type: 'sine', from, to: from * 0.97, duration: 0.11, gain, pan: pan + ((i % 3) - 1) * 0.15, at: when });
  }
}

/** A snowman packing a snowball: two squeezes of snow, each tighter than the last, and a low chuckle of coal. */
export function snowmanAiming(v: Voice, pan: number): void {
  crunch(v, pan, 0, 0.2, 1100);
  crunch(v, pan, 0.15, 0.24, 1500);
  tone(v, { type: 'triangle', from: 150, via: [235, 0.6], to: 205, duration: 0.3, gain: 0.13, pan, attack: 0.05 });
}

/** It throws: an arm of twigs whips round and the snowball leaves with a whoosh. */
export function snowballThrown(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 500, to: 2300, q: 1.3, duration: 0.2, gain: 0.28, pan, attack: 0.04 });
  tone(v, { type: 'sine', from: 260, to: 620, duration: 0.13, gain: 0.12, pan });
}

/** A snowball bursting: a soft, dull "poff"; or, `melted` by a flame, a puff of steam. */
export function snowballBurst(v: Voice, pan: number, melted: boolean): void {
  if (melted) {
    noise(v, { filter: 'highpass', from: 5200, to: 2200, duration: 0.4, gain: 0.1, pan, attack: 0.02 });
    tone(v, { type: 'sine', from: 900, to: 1500, duration: 0.12, gain: 0.05, pan });
    return;
  }
  noise(v, { filter: 'lowpass', from: 1700, to: 260, duration: 0.16, gain: 0.32, pan });
  tone(v, { type: 'triangle', from: 210, to: 90, duration: 0.1, gain: 0.16, pan });
  crunch(v, pan, 0.03, 0.1);
}

/** A player shut in ice: the thud of the snowball, then crystals racing up and closing with a click. */
export function playerFrozen(v: Voice, pan: number): void {
  noise(v, { filter: 'lowpass', from: 1500, to: 240, duration: 0.14, gain: 0.3, pan });
  tone(v, { type: 'sine', from: 620, to: 2900, duration: 0.34, gain: 0.08, pan, at: 0.04, vibrato: [32, 60] });
  noise(v, {
    filter: 'bandpass',
    from: 2600,
    to: 7600,
    q: 2.5,
    duration: 0.36,
    gain: 0.14,
    pan,
    at: 0.04,
    attack: 0.08,
  });
  arpeggio(v, [88, 92, 95, 100, 104], 0.045, { type: 'sine', gain: 0.075, duration: 0.2, pan, at: 0.1 });
  tone(v, { type: 'square', from: 1900, to: 1500, duration: 0.04, gain: 0.06, pan, at: 0.38 });
}

/** The ice around a player breaking: two cracks and a shower of splinters. */
export function playerThawed(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 3000, to: 1700, q: 1.6, duration: 0.05, gain: 0.26, pan });
  noise(v, { filter: 'bandpass', from: 2300, to: 900, q: 1, duration: 0.14, gain: 0.32, pan, at: 0.07 });
  tone(v, { type: 'triangle', from: 480, to: 190, duration: 0.1, gain: 0.14, pan, at: 0.07 });
  iceTinkle(v, pan, 0.1, 8, 0.065);
}

/** A player losing their feet on a slab of ice: a slide whistle going up over the scrape of the soles. */
export function playerSlipped(v: Voice, pan: number): void {
  tone(v, { type: 'sine', from: 520, via: [700, 0.3], to: 1500, duration: 0.36, gain: 0.13, pan, vibrato: [9, 16] });
  noise(v, { filter: 'bandpass', from: 4200, to: 6400, q: 1.8, duration: 0.42, gain: 0.12, pan, attack: 0.04 });
}

/** Claws in the earth: one scrape, and the clods it throws. */
function scrape(v: Voice, pan: number, at: number, gain: number, from = 900): void {
  noise(v, { filter: 'bandpass', from, to: from * 0.5, q: 1.3, duration: 0.075, gain, pan, at, attack: 0.012 });
  noise(v, { filter: 'lowpass', from: 420, to: 160, duration: 0.09, gain: gain * 0.8, pan, at: at + 0.03 });
}

/** A mole digging itself in: a squeak of excitement and five quick strokes. */
export function moleDigging(v: Voice, pan: number): void {
  tone(v, { type: 'square', from: 880, via: [1320, 0.4], to: 1100, duration: 0.1, gain: 0.045, pan });
  for (let i = 0; i < 5; i++) scrape(v, pan, 0.06 + i * 0.09, 0.3, 1000 - i * 90);
}

/** Gone under the floor: the earth closes over it with a gulp. */
export function moleDived(v: Voice, pan: number): void {
  noise(v, { filter: 'lowpass', from: 800, to: 110, duration: 0.3, gain: 0.32, pan });
  tone(v, { type: 'sine', from: 240, to: 62, duration: 0.22, gain: 0.2, pan });
}

/** The mound trembling for a second: a rumble that swells and knocks from below, closer and closer together. */
export function moleMound(v: Voice, pan: number): void {
  noise(v, { filter: 'lowpass', from: 130, to: 480, duration: 0.98, gain: 0.4, pan, attack: 0.6 });
  tone(v, { type: 'triangle', from: 58, to: 112, duration: 0.96, gain: 0.2, pan, attack: 0.4, vibrato: [17, 60] });
  let at = 0;
  for (let i = 0; i < 7; i++) {
    tone(v, { type: 'triangle', from: 150 + i * 16, to: 70, duration: 0.08, gain: 0.14 + i * 0.018, pan, at });
    scrape(v, pan, at + 0.02, 0.12 + i * 0.02, 700 + i * 90);
    at += 0.21 - i * 0.02;
  }
}

/** It bursts out: the ground breaks, clods rain down, and it squeaks. */
export function moleSurfaced(v: Voice, pan: number): void {
  noise(v, { filter: 'lowpass', from: 2400, to: 220, duration: 0.32, gain: 0.46, pan });
  tone(v, { from: 170, to: 52, duration: 0.24, gain: 0.32, pan, attack: 0.002 });
  tone(v, { type: 'square', from: 700, via: [1500, 0.4], to: 1180, duration: 0.2, gain: 0.05, pan, at: 0.07 });
  for (let i = 0; i < 5; i++) {
    noise(v, {
      filter: 'bandpass',
      from: 520 + ((i * 3) % 5) * 90,
      q: 2,
      duration: 0.05,
      gain: 0.15,
      pan,
      at: 0.24 + i * 0.06,
    });
  }
}

/** A hole filling up by itself: earth trickling in, and a soft pat. */
export function holeClosed(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 1100, to: 450, q: 1, duration: 0.4, gain: 0.12, pan, attack: 0.1 });
  tone(v, { type: 'sine', from: 130, to: 76, duration: 0.12, gain: 0.12, pan, at: 0.32 });
}

/** A mummy coming out of its pyramid: the stone sinking back with a soft hiss of sand. */
export function mummyUncovered(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 1600, to: 600, q: 1.2, duration: 0.35, gain: 0.1, pan });
}

/**
 * An enemy bursting: a wet splat, then what it leaves behind - the hiss of acid, the
 * glop of goo, a mine arming, a portal humming, spikes springing up, the fuse of a
 * firecracker catching. A ghost has nothing wet to splat: its sheet tears, and its
 * soul comes out ringing. A vampire (`kind`), which leaves nothing, screams while
 * it crumbles to ash. A snowman is not wet either: it falls apart with a soft
 * "whump", its coal clatters on the floor, and the slab it leaves freezes over. A mole goes
 * with a squeak in a shower of earth, its helmet clanging down after it.
 */
export function enemyDied(v: Voice, pan: number, puddle: Leftover | null, kind: EnemyKind = 'zombie'): void {
  if (kind === 'vampire') {
    vampireVoice(v, pan, 0, [330, 440, 92], 0.6, 0.1);
    tone(v, {
      type: 'sawtooth',
      from: 660,
      via: [900, 0.25],
      to: 150,
      duration: 0.6,
      gain: 0.06,
      pan,
      vibrato: [15, 45],
    });
    noise(v, {
      filter: 'bandpass',
      from: 3400,
      to: 500,
      q: 0.8,
      duration: 0.7,
      gain: 0.2,
      pan,
      at: 0.08,
      attack: 0.05,
    });
    for (let i = 0; i < 7; i++) {
      const from = 1500 + ((i * 5) % 7) * 420;
      noise(v, { filter: 'bandpass', from, q: 5, duration: 0.04, gain: 0.13, pan, at: 0.3 + i * 0.07 });
    }
    return;
  }
  if (kind === 'mole' || puddle === 'hole') {
    noise(v, { filter: 'lowpass', from: 1700, to: 150, duration: 0.36, gain: 0.42, pan });
    tone(v, { type: 'triangle', from: 210, to: 60, duration: 0.24, gain: 0.26, pan });
    tone(v, { type: 'square', from: 1500, via: [1900, 0.2], to: 520, duration: 0.26, gain: 0.05, pan, at: 0.03 });
    for (const [i, at] of [0.34, 0.5, 0.6].entries()) {
      tone(v, {
        type: 'triangle',
        from: 1240 + i * 60,
        to: 1180,
        duration: 0.16 - i * 0.03,
        gain: 0.1 - i * 0.025,
        pan,
        at,
      });
    }
    if (puddle === 'hole') noise(v, { filter: 'lowpass', from: 500, to: 90, duration: 0.5, gain: 0.2, pan, at: 0.15 });
    return;
  }
  if (kind === 'snowman' || puddle === 'ice') {
    noise(v, { filter: 'lowpass', from: 1300, to: 170, duration: 0.34, gain: 0.42, pan });
    tone(v, { type: 'triangle', from: 190, to: 58, duration: 0.24, gain: 0.26, pan });
    crunch(v, pan, 0.05, 0.16);
    for (let i = 0; i < 4; i++) {
      const at = 0.2 + i * 0.075 + (i % 2) * 0.02;
      tone(v, { type: 'triangle', from: 900 + ((i * 5) % 4) * 170, to: 700, duration: 0.05, gain: 0.09, pan, at });
    }
    if (puddle === 'ice') {
      noise(v, {
        filter: 'bandpass',
        from: 3000,
        to: 7200,
        q: 3,
        duration: 0.45,
        gain: 0.1,
        pan,
        at: 0.34,
        attack: 0.12,
      });
      arpeggio(v, [93, 98, 102], 0.07, { type: 'sine', gain: 0.055, duration: 0.24, pan, at: 0.42 });
    }
    return;
  }
  if (puddle === 'soul') {
    noise(v, { filter: 'bandpass', from: 2600, to: 500, q: 1.2, duration: 0.24, gain: 0.32, pan });
    ghostCry(v, pan, 0.03, [700, 820, 190], 0.6, 0.17);
    tone(v, { type: 'sine', from: 988, duration: 0.7, gain: 0.08, pan, at: 0.3, attack: 0.06, vibrato: [4, 9] });
    tone(v, { type: 'sine', from: 1480, duration: 0.6, gain: 0.045, pan, at: 0.38, attack: 0.08, vibrato: [5, 14] });
    return;
  }
  noise(v, { filter: 'lowpass', from: 900, to: 140, duration: 0.3, gain: 0.4, pan });
  tone(v, { type: 'triangle', from: 320, to: 70, duration: 0.28, gain: 0.3, pan });
  if (puddle === 'acid')
    noise(v, { filter: 'highpass', from: 3800, to: 6000, duration: 0.7, gain: 0.07, pan, at: 0.12, attack: 0.1 });
  if (puddle === 'goo')
    tone(v, { type: 'sine', from: 140, via: [90, 0.5], to: 60, duration: 0.35, gain: 0.22, pan, at: 0.1 });
  if (puddle === 'mine') {
    // Scrap metal crashing down, then the mine arming with two short beeps.
    noise(v, { filter: 'bandpass', from: 2600, to: 900, q: 2, duration: 0.3, gain: 0.18, pan, at: 0.05 });
    tone(v, { type: 'square', from: 340, to: 160, duration: 0.18, gain: 0.08, pan, at: 0.08 });
    tone(v, { type: 'square', from: 1480, duration: 0.07, gain: 0.06, pan, at: 0.34 });
    tone(v, { type: 'square', from: 1980, duration: 0.09, gain: 0.06, pan, at: 0.46 });
  }
  if (puddle === 'portal') {
    // A hole in space opening with a hum.
    tone(v, {
      type: 'sine',
      from: 120,
      via: [360, 0.5],
      to: 240,
      duration: 0.6,
      gain: 0.16,
      pan,
      at: 0.1,
      vibrato: [6, 20],
    });
  }
  if (puddle === 'spikes') {
    // A ring of blades springing up out of the floor.
    tone(v, { type: 'square', from: 1300, to: 1700, duration: 0.12, gain: 0.07, pan, at: 0.12 });
    noise(v, { filter: 'bandpass', from: 5200, q: 4, duration: 0.14, gain: 0.12, pan, at: 0.12 });
  }
  if (puddle === 'firecracker') {
    // Pulcinella goes off with a comic pop and a last squeak, then the fuse of his firecracker catches and fizzes.
    tone(v, { type: 'sine', from: 420, to: 1500, duration: 0.07, gain: 0.22, pan, at: 0.02 });
    noise(v, { filter: 'bandpass', from: 1800, q: 1, duration: 0.05, gain: 0.2, pan, at: 0.02 });
    swazzle(v, pan, 0.1, 1100, 420, 0.28, 0.06);
    noise(v, { filter: 'highpass', from: 3600, to: 6500, duration: 0.9, gain: 0.08, pan, at: 0.4, attack: 0.08 });
    for (let i = 0; i < 5; i++) {
      noise(v, {
        filter: 'bandpass',
        from: 4200 + ((i * 7) % 5) * 500,
        q: 3,
        duration: 0.03,
        gain: 0.08,
        pan,
        at: 0.45 + i * 0.13 + ((i * 3) % 4) * 0.02,
      });
    }
  }
}

/** A slime splitting in two: a rubbery boing that splits into two notes. */
export function enemySplit(v: Voice, pan: number): void {
  tone(v, { type: 'sine', from: 180, via: [520, 0.3], to: 300, duration: 0.3, gain: 0.26, pan, vibrato: [11, 30] });
  tone(v, { type: 'sine', from: 300, to: 420, duration: 0.18, gain: 0.16, pan: pan - 0.25, at: 0.22 });
  tone(v, { type: 'sine', from: 300, to: 220, duration: 0.18, gain: 0.16, pan: pan + 0.25, at: 0.22 });
}

/** A puddle wiped by a blast: acid boils off with a hiss, goo with a wet pop, spikes snap, a portal implodes, a soul shatters like glass and sighs away, ice cracks and steams, a hole caves in. */
export function puddleCleared(v: Voice, pan: number, kind: PuddleKind): void {
  if (kind === 'acid') {
    noise(v, { filter: 'highpass', from: 5000, to: 2500, duration: 0.4, gain: 0.08, pan, at: 0.05, attack: 0.04 });
    return;
  }
  if (kind === 'soul') {
    noise(v, { filter: 'highpass', from: 5200, duration: 0.09, gain: 0.16, pan, at: 0.04 });
    arpeggio(v, [98, 94, 91, 86], 0.045, { type: 'sine', gain: 0.075, duration: 0.14, pan, at: 0.04 });
    ghostCry(v, pan, 0.14, [520, 440, 150], 0.6, 0.09);
    return;
  }
  if (kind === 'ice') {
    noise(v, { filter: 'bandpass', from: 2700, to: 1300, q: 1.6, duration: 0.07, gain: 0.2, pan, at: 0.04 });
    iceTinkle(v, pan, 0.07, 4, 0.05);
    noise(v, { filter: 'highpass', from: 4600, to: 2400, duration: 0.45, gain: 0.06, pan, at: 0.1, attack: 0.05 });
    return;
  }
  if (kind === 'hole') {
    noise(v, { filter: 'lowpass', from: 700, to: 120, duration: 0.45, gain: 0.24, pan, at: 0.05 });
    for (let i = 0; i < 3; i++) scrape(v, pan, 0.12 + i * 0.08, 0.14, 620 - i * 80);
    return;
  }
  if (kind === 'portal') {
    tone(v, { type: 'sine', from: 700, to: 90, duration: 0.3, gain: 0.16, pan, at: 0.04, vibrato: [20, 40] });
    return;
  }
  if (kind === 'spikes') {
    // Metal snapping.
    noise(v, { filter: 'bandpass', from: 3600, to: 2400, q: 3, duration: 0.12, gain: 0.14, pan, at: 0.05 });
    tone(v, { type: 'square', from: 900, to: 400, duration: 0.1, gain: 0.06, pan, at: 0.06 });
    return;
  }
  tone(v, { type: 'sine', from: 90, via: [260, 0.4], to: 160, duration: 0.16, gain: 0.14, pan, at: 0.05 });
}

/** An acid puddle spilling over onto the cells around it: a thick glug, then a hiss as it lands. */
export function acidSpread(v: Voice, pan: number): void {
  tone(v, { type: 'sine', from: 110, via: [170, 0.35], to: 70, duration: 0.3, gain: 0.2, pan, vibrato: [14, 18] });
  noise(v, { filter: 'bandpass', from: 700, to: 350, q: 3, duration: 0.2, gain: 0.1, pan });
  noise(v, { filter: 'highpass', from: 3400, to: 6000, duration: 0.6, gain: 0.07, pan, at: 0.15, attack: 0.08 });
}

/** A player turned zombie by acid: a hiss, then a low groan that bends down. */
export function playerZombified(v: Voice, pan: number): void {
  noise(v, { filter: 'highpass', from: 2600, to: 7000, duration: 0.4, gain: 0.12, pan });
  tone(v, {
    type: 'sawtooth',
    from: 150,
    via: [190, 0.3],
    to: 95,
    duration: 0.7,
    gain: 0.16,
    pan,
    at: 0.12,
    vibrato: [7, 12],
  });
}

/** A zombie player back to itself: a rising tin chime. */
export function playerCured(v: Voice, pan: number): void {
  tone(v, { type: 'triangle', from: 520, to: 1040, duration: 0.22, gain: 0.2, pan });
  tone(v, { type: 'sine', from: 1040, to: 1560, duration: 0.2, gain: 0.12, pan, at: 0.12 });
}

/** An automaton back to life: its key turns, click after click, faster and faster, and the spring that had let go comes up again. */
export function playerRevived(v: Voice, pan: number): void {
  let at = 0;
  for (let i = 0; i < 7; i++) {
    noise(v, { filter: 'bandpass', from: 2300 + i * 260, q: 5, duration: 0.035, gain: 0.3, pan, at });
    tone(v, { type: 'triangle', from: 300 + i * 55, to: 240 + i * 45, duration: 0.04, gain: 0.14, pan, at });
    at += 0.085 - i * 0.009;
  }
  tone(v, {
    type: 'triangle',
    from: 170,
    via: [420, 0.5],
    to: 880,
    duration: 0.42,
    gain: 0.24,
    pan,
    vibrato: [21, 45],
  });
  arpeggio(v, [79, 84, 88, 91], 0.06, { type: 'triangle', gain: 0.15, duration: 0.16, pan, at: 0.4 });
}

/** A whole slime rising out of its puddle: a slurp sucking the goo up, then a rubbery boing as it stands. */
export function slimeRisen(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 300, to: 900, q: 3, duration: 0.3, gain: 0.12, pan, attack: 0.08 });
  tone(v, { type: 'sine', from: 70, via: [150, 0.6], to: 260, duration: 0.34, gain: 0.2, pan, vibrato: [9, 14] });
  tone(v, { type: 'sine', from: 260, via: [480, 0.3], to: 340, duration: 0.22, gain: 0.16, pan, at: 0.3 });
}

/** A player stepping into slime: a sticky squelch. */
export function playerSlowed(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 700, to: 300, q: 4, duration: 0.22, gain: 0.16, pan });
  tone(v, { type: 'sine', from: 220, to: 110, duration: 0.2, gain: 0.12, pan });
}

export function playerDied(v: Voice, pan: number, cause: DeathCause): void {
  if (cause === 'trap') {
    // Caught: a dull crunch before the spring lets go.
    noise(v, { filter: 'bandpass', from: 900, to: 400, q: 1.5, duration: 0.14, gain: 0.2, pan });
  }
  if (cause === 'spikes') {
    noise(v, { filter: 'highpass', from: 3000, to: 6000, duration: 0.08, gain: 0.2, pan });
  }
  if (cause === 'laser') {
    noise(v, { filter: 'bandpass', from: 4000, to: 1500, q: 2, duration: 0.18, gain: 0.16, pan });
  }
  if (cause === 'acid') {
    // The acid finishes the zombie off: a last groan sinking into a fizz.
    tone(v, { type: 'sawtooth', from: 120, to: 60, duration: 0.45, gain: 0.12, pan, vibrato: [7, 10] });
    noise(v, { filter: 'highpass', from: 6000, to: 2600, duration: 0.5, gain: 0.1, pan, attack: 0.03 });
  }
  if (cause === 'hole') {
    // Down the hole: a short whistle that ends in the dark, and a far-off thud.
    noise(v, { filter: 'lowpass', from: 900, to: 200, duration: 0.16, gain: 0.2, pan });
    tone(v, { from: 1250, to: 210, duration: 0.5, gain: 0.26, pan, at: 0.04 });
    tone(v, { type: 'triangle', from: 92, to: 44, duration: 0.2, gain: 0.24, pan, at: 0.62 });
    return;
  }
  if (cause === 'fall') {
    tone(v, { from: 1500, to: 180, duration: 0.75, gain: 0.26, pan });
    return;
  }
  // A wind-up spring letting go.
  tone(v, {
    type: 'triangle',
    from: 260,
    via: [880, 0.16],
    to: 170,
    duration: 0.55,
    gain: 0.36,
    pan,
    vibrato: [21, 130],
  });
  noise(v, { filter: 'bandpass', from: 1800, q: 1.5, duration: 0.1, gain: 0.16, pan });
}

// ───────────────────────────── adventure ─────────────────────────────

/**
 * The generator sends out an enemy: a swirl rising out of it, then the newcomer's
 * own touch - earth crumbling for a zombie, a cold gust and a far-off wail for a
 * ghost, a jingle and a squeak for Pulcinella,
 * a wet blorp for a slime, two crunching hops and a sleigh bell for a snowman, claws and a squeak for a mole, a hiss of sand for a mummy, a warble for an alien, the
 * creaking lid of a coffin for a vampire, a servo and a beep for a robot.
 */
export function enemySpawned(v: Voice, pan: number, kind: EnemyKind): void {
  noise(v, { filter: 'bandpass', from: 300, to: 1500, q: 2.5, duration: 0.35, gain: 0.08, pan, attack: 0.08 });
  tone(v, { type: 'sine', from: 160, to: 420, duration: 0.32, gain: 0.08, pan, attack: 0.05 });
  switch (kind) {
    case 'zombie':
      noise(v, { filter: 'lowpass', from: 700, to: 150, duration: 0.35, gain: 0.14, pan, at: 0.25 });
      tone(v, { type: 'sawtooth', from: 120, to: 85, duration: 0.4, gain: 0.06, pan, at: 0.3, vibrato: [7, 10] });
      break;
    case 'ghost':
      noise(v, {
        filter: 'bandpass',
        from: 500,
        to: 1900,
        q: 6,
        duration: 0.55,
        gain: 0.12,
        pan,
        at: 0.2,
        attack: 0.2,
      });
      ghostCry(v, pan, 0.3, [240, 430, 300], 0.55, 0.06);
      break;
    case 'pulcinella':
      noise(v, { filter: 'bandpass', from: 6500, q: 1.5, duration: 0.08, gain: 0.07, pan, at: 0.25 });
      noise(v, { filter: 'bandpass', from: 7200, q: 1.5, duration: 0.1, gain: 0.06, pan, at: 0.33 });
      swazzle(v, pan, 0.3, 700, 980, 0.12, 0.045);
      break;
    case 'slime':
      tone(v, { type: 'sine', from: 120, via: [360, 0.4], to: 200, duration: 0.25, gain: 0.16, pan, at: 0.28 });
      break;
    case 'snowman':
      crunch(v, pan, 0.24, 0.17, 1200);
      crunch(v, pan, 0.44, 0.17, 1350);
      tone(v, { type: 'sine', from: 3136, duration: 0.16, gain: 0.035, pan, at: 0.46 });
      tone(v, { type: 'sine', from: 3951, duration: 0.14, gain: 0.03, pan, at: 0.53 });
      break;
    case 'mole':
      for (let i = 0; i < 3; i++) scrape(v, pan, 0.22 + i * 0.09, 0.2, 950 - i * 110);
      tone(v, { type: 'square', from: 820, via: [1240, 0.5], to: 1040, duration: 0.11, gain: 0.04, pan, at: 0.52 });
      break;
    case 'mummy':
      noise(v, { filter: 'bandpass', from: 1800, to: 700, q: 1.2, duration: 0.4, gain: 0.08, pan, at: 0.25 });
      tone(v, { type: 'triangle', from: 98, to: 82, duration: 0.5, gain: 0.08, pan, at: 0.28 });
      break;
    case 'alien':
      tone(v, {
        type: 'sine',
        from: 600,
        via: [1400, 0.5],
        to: 900,
        duration: 0.3,
        gain: 0.07,
        pan,
        at: 0.25,
        vibrato: [28, 60],
      });
      break;
    case 'vampire':
      tone(v, {
        type: 'sawtooth',
        from: 84,
        via: [190, 0.6],
        to: 128,
        duration: 0.55,
        gain: 0.055,
        pan,
        at: 0.2,
        attack: 0.08,
        vibrato: [27, 26],
      });
      noise(v, { filter: 'bandpass', from: 820, to: 1250, q: 9, duration: 0.5, gain: 0.16, pan, at: 0.2, attack: 0.1 });
      tone(v, { type: 'triangle', from: 150, to: 62, duration: 0.18, gain: 0.18, pan, at: 0.74 });
      break;
    case 'robot':
      tone(v, { type: 'square', from: 220, to: 330, duration: 0.14, gain: 0.05, pan, at: 0.25 });
      tone(v, { type: 'sine', from: 1760, duration: 0.06, gain: 0.07, pan, at: 0.42 });
      break;
  }
}

/**
 * A blast hits the generator: a heavy clang and a crack. `damage` (0..1, how much
 * of it is gone now) raises the pitch and the crack, so the last hits sound close
 * to breaking.
 */
export function generatorHit(v: Voice, pan: number, damage: number): void {
  const d = Math.min(1, Math.max(0, damage));
  const lift = 1 + 0.5 * d;
  tone(v, { type: 'square', from: 150 * lift, to: 92 * lift, duration: 0.3, gain: 0.12, pan, attack: 0.002 });
  tone(v, { type: 'triangle', from: 420 * lift, to: 260 * lift, duration: 0.45, gain: 0.2, pan, attack: 0.002 });
  tone(v, { type: 'sine', from: 1170 * lift, to: 1100 * lift, duration: 0.6, gain: 0.05, pan, attack: 0.002 });
  noise(v, { filter: 'bandpass', from: 2200, to: 900, q: 1.4, duration: 0.18, gain: 0.16 + 0.12 * d, pan });
}

/** The generator breaks: stone and metal crumble down, and what powered it dissipates in a rising shimmer. */
export function generatorDestroyed(v: Voice, pan: number): void {
  noise(v, { filter: 'lowpass', from: 1400, to: 80, duration: 1.2, gain: 0.55, pan, attack: 0.01 });
  tone(v, { from: 95, to: 30, duration: 1.0, gain: 0.42, pan, attack: 0.01 });
  noise(v, { filter: 'bandpass', from: 2600, to: 900, q: 2, duration: 0.4, gain: 0.16, pan, at: 0.08 });
  tone(v, {
    type: 'sine',
    from: 600,
    to: 2400,
    duration: 1.1,
    gain: 0.07,
    pan,
    at: 0.2,
    attack: 0.1,
    vibrato: [9, 120],
  });
  arpeggio(v, [96, 91, 88, 84, 79], 0.08, { type: 'sine', gain: 0.05, duration: 0.18, pan, at: 0.35 });
}

/**
 * A trap about to strike (short and soft: traps come round often): the earth
 * rumbles over a grave, the chain of a chandelier creaks and its crystals tinkle, the fuse of a rocket sizzles in its launcher, a stone
 * dragon breathes in, the planks of a snow fence groan while crumbs of snow come
 * off it, rails sing and a cart rattles in its tunnel, quicksand starts to swirl, a tractor beam hums up, a suit of
 * armour stirs with a creak and its visor clinks, a laser charges.
 */
export function trapWarning(v: Voice, pan: number, kind: TrapKind): void {
  switch (kind) {
    case 'hands':
      noise(v, { filter: 'lowpass', from: 180, to: 420, duration: 0.7, gain: 0.16, pan, attack: 0.25 });
      tone(v, { type: 'sine', from: 46, to: 58, duration: 0.7, gain: 0.12, pan, attack: 0.25 });
      break;
    case 'chandelier':
      tone(v, {
        type: 'sawtooth',
        from: 170,
        via: [250, 0.5],
        to: 150,
        duration: 0.5,
        gain: 0.08,
        pan,
        vibrato: [23, 45],
      });
      noise(v, { filter: 'bandpass', from: 1100, to: 800, q: 9, duration: 0.5, gain: 0.22, pan, attack: 0.1 });
      for (let i = 0; i < 5; i++) {
        const from = 2700 + ((i * 7) % 5) * 330;
        tone(v, { type: 'sine', from, duration: 0.09, gain: 0.07, pan, at: 0.12 + i * 0.12 + (i % 2) * 0.03 });
      }
      break;
    case 'rocket':
      noise(v, { filter: 'bandpass', from: 2200, to: 6500, q: 1.4, duration: 0.7, gain: 0.12, pan, attack: 0.35 });
      for (let i = 0; i < 4; i++) {
        noise(v, {
          filter: 'highpass',
          from: 5000 + i * 400,
          duration: 0.025,
          gain: 0.07,
          pan,
          at: 0.12 + i * 0.14 + (i % 2) * 0.03,
        });
      }
      break;
    case 'fire':
      noise(v, { filter: 'bandpass', from: 400, to: 1600, q: 1.2, duration: 0.65, gain: 0.2, pan, attack: 0.5 });
      break;
    case 'avalanche':
      noise(v, { filter: 'lowpass', from: 150, to: 520, duration: 0.8, gain: 0.34, pan, attack: 0.4 });
      tone(v, {
        type: 'sawtooth',
        from: 92,
        via: [132, 0.6],
        to: 108,
        duration: 0.5,
        gain: 0.075,
        pan,
        at: 0.1,
        attack: 0.08,
        vibrato: [19, 22],
      });
      crunch(v, pan, 0.18, 0.09, 1700);
      crunch(v, pan, 0.46, 0.12, 1500);
      break;
    case 'cart':
      noise(v, { filter: 'lowpass', from: 170, to: 640, duration: 0.9, gain: 0.28, pan, attack: 0.6 });
      tone(v, { type: 'sine', from: 1860, to: 2140, duration: 0.8, gain: 0.03, pan, attack: 0.4, vibrato: [21, 30] });
      for (let i = 0; i < 6; i++) {
        const at = 0.08 + i * 0.15 - i * i * 0.006;
        noise(v, { filter: 'bandpass', from: 2300, to: 1500, q: 5, duration: 0.04, gain: 0.12 + i * 0.025, pan, at });
      }
      break;
    case 'sand':
      noise(v, { filter: 'bandpass', from: 1200, to: 2600, q: 2, duration: 0.45, gain: 0.14, pan, attack: 0.2 });
      noise(v, { filter: 'bandpass', from: 2600, to: 1100, q: 2, duration: 0.45, gain: 0.14, pan, at: 0.4 });
      break;
    case 'beam':
      tone(v, { type: 'sine', from: 110, to: 330, duration: 0.8, gain: 0.08, pan, attack: 0.3, vibrato: [8, 12] });
      tone(v, { type: 'triangle', from: 165, to: 495, duration: 0.8, gain: 0.03, pan, attack: 0.3 });
      break;
    case 'lance':
      tone(v, {
        type: 'square',
        from: 310,
        via: [430, 0.6],
        to: 360,
        duration: 0.42,
        gain: 0.03,
        pan,
        attack: 0.1,
        vibrato: [31, 40],
      });
      noise(v, { filter: 'bandpass', from: 2100, to: 2900, q: 9, duration: 0.42, gain: 0.2, pan, attack: 0.12 });
      for (const at of [0.4, 0.52]) {
        tone(v, { type: 'triangle', from: 1420, to: 1360, duration: 0.14, gain: 0.08, pan, at });
        tone(v, { type: 'sine', from: 2310, duration: 0.18, gain: 0.05, pan, at });
      }
      break;
    case 'laser':
      tone(v, { type: 'sine', from: 800, to: 3200, duration: 0.55, gain: 0.05, pan, attack: 0.2 });
      tone(v, { type: 'square', from: 400, to: 1600, duration: 0.55, gain: 0.018, pan, attack: 0.2 });
      break;
  }
}

/**
 * A trap strikes: bony hands burst out of the earth with a rattle, the chandelier
 * crashes down in a shower of crystal, the rocket
 * whistles off and bursts into crackling sparks, the dragon roars fire, the
 * avalanche comes down with a roar and a thud and sifts to rest, the mine carts
 * thunder out and bang into the buffers, the quicksand gulps, the beam whooshes up,
 * the lance shoots out ringing and stops with a clang, the laser zaps and buzzes.
 */
export function trapStruck(v: Voice, pan: number, kind: TrapKind): void {
  switch (kind) {
    case 'hands':
      tone(v, { type: 'triangle', from: 130, to: 60, duration: 0.2, gain: 0.22, pan });
      noise(v, { filter: 'lowpass', from: 900, to: 200, duration: 0.25, gain: 0.16, pan });
      for (let i = 0; i < 4; i++) {
        noise(v, {
          filter: 'bandpass',
          from: 2600 + i * 300,
          q: 4,
          duration: 0.035,
          gain: 0.12,
          pan,
          at: 0.05 + i * 0.055,
        });
      }
      break;
    case 'chandelier':
      tone(v, { from: 150, to: 46, duration: 0.3, gain: 0.23, pan, attack: 0.002 });
      noise(v, { filter: 'bandpass', from: 2400, to: 700, q: 1, duration: 0.22, gain: 0.19, pan });
      tone(v, { type: 'square', from: 415, to: 390, duration: 0.25, gain: 0.04, pan });
      for (let i = 0; i < 9; i++) {
        const at = 0.02 + i * 0.05 + ((i * 37) % 11) * 0.005;
        const side = pan + ((i % 3) - 1) * 0.2;
        tone(v, { type: 'sine', from: 2300 + ((i * 53) % 9) * 310, duration: 0.12, gain: 0.05, pan: side, at });
        if (i % 2 === 0) noise(v, { filter: 'highpass', from: 6200, duration: 0.05, gain: 0.08, pan: side, at });
      }
      break;
    case 'rocket':
      tone(v, { type: 'sine', from: 900, to: 2800, duration: 0.32, gain: 0.08, pan, vibrato: [14, 40] });
      noise(v, { filter: 'bandpass', from: 700, to: 3200, q: 1.5, duration: 0.32, gain: 0.14, pan });
      noise(v, { filter: 'lowpass', from: 2600, to: 300, duration: 0.3, gain: 0.22, pan, at: 0.3 });
      tone(v, { from: 160, to: 50, duration: 0.2, gain: 0.2, pan, at: 0.3 });
      for (let i = 0; i < 7; i++) {
        noise(v, {
          filter: 'highpass',
          from: 4800 + ((i * 53) % 7) * 350,
          duration: 0.04,
          gain: 0.07,
          pan: pan + ((i % 3) - 1) * 0.15,
          at: 0.36 + i * 0.075 + ((i * 37) % 11) * 0.005,
        });
      }
      break;
    case 'fire':
      noise(v, { filter: 'lowpass', from: 2000, to: 500, duration: 0.75, gain: 0.3, pan, attack: 0.02 });
      noise(v, { filter: 'bandpass', from: 3500, q: 1.5, duration: 0.5, gain: 0.06, pan, at: 0.1 });
      tone(v, { type: 'sawtooth', from: 90, to: 60, duration: 0.6, gain: 0.06, pan });
      break;
    case 'avalanche':
      noise(v, { filter: 'lowpass', from: 420, to: 1500, duration: 0.3, gain: 0.3, pan, attack: 0.05 });
      noise(v, { filter: 'lowpass', from: 1300, to: 180, duration: 0.8, gain: 0.34, pan, at: 0.18, attack: 0.03 });
      tone(v, { from: 98, to: 38, duration: 0.42, gain: 0.26, pan, at: 0.16, attack: 0.01 });
      noise(v, { filter: 'highpass', from: 3600, to: 5600, duration: 0.7, gain: 0.05, pan, at: 0.35, attack: 0.15 });
      break;
    case 'cart':
      noise(v, { filter: 'lowpass', from: 1600, to: 480, duration: 0.5, gain: 0.34, pan, attack: 0.02 });
      noise(v, { filter: 'bandpass', from: 3300, to: 4600, q: 6, duration: 0.24, gain: 0.12, pan });
      tone(v, { from: 120, to: 52, duration: 0.3, gain: 0.24, pan, attack: 0.004 });
      for (const [i, from] of [640, 1010, 1630].entries()) {
        tone(v, {
          type: 'triangle',
          from,
          to: from * 0.97,
          duration: 0.34 - i * 0.07,
          gain: 0.09 - i * 0.02,
          pan,
          at: 0.17,
        });
      }
      for (let i = 0; i < 4; i++) {
        noise(v, { filter: 'bandpass', from: 1900, q: 5, duration: 0.035, gain: 0.13, pan, at: 0.28 + i * 0.09 });
      }
      break;
    case 'sand':
      tone(v, { type: 'sine', from: 260, to: 70, duration: 0.28, gain: 0.24, pan });
      noise(v, { filter: 'lowpass', from: 700, to: 200, duration: 0.35, gain: 0.14, pan, at: 0.04 });
      break;
    case 'beam':
      noise(v, { filter: 'bandpass', from: 300, to: 3000, q: 1.5, duration: 0.5, gain: 0.16, pan });
      tone(v, { type: 'sine', from: 200, to: 1200, duration: 0.5, gain: 0.1, pan, vibrato: [18, 40] });
      break;
    case 'lance':
      noise(v, { filter: 'bandpass', from: 1400, to: 5200, q: 1.6, duration: 0.16, gain: 0.22, pan, attack: 0.03 });
      tone(v, { type: 'triangle', from: 1250, to: 2350, duration: 0.18, gain: 0.08, pan });
      tone(v, { type: 'square', from: 196, to: 176, duration: 0.24, gain: 0.05, pan, at: 0.13 });
      tone(v, { from: 170, to: 58, duration: 0.2, gain: 0.24, pan, at: 0.13, attack: 0.002 });
      for (const [i, from] of [1175, 1865, 2790, 4060].entries()) {
        tone(v, { type: 'sine', from, duration: 0.6 - i * 0.1, gain: 0.07 - i * 0.012, pan, at: 0.13 });
      }
      break;
    case 'laser':
      tone(v, { type: 'sawtooth', from: 2400, to: 300, duration: 0.2, gain: 0.13, pan });
      tone(v, { type: 'square', from: 120, duration: 1.05, gain: 0.035, pan, attack: 0.02, vibrato: [30, 6] });
      noise(v, { filter: 'highpass', from: 3000, duration: 0.9, gain: 0.025, pan, attack: 0.05 });
      break;
  }
}

export function suddenDeathStarted(v: Voice): void {
  for (let i = 0; i < 3; i++) {
    tone(v, { from: 880, duration: 0.55, gain: 0.2, at: i * 0.2 });
    tone(v, { from: 1320, duration: 0.4, gain: 0.11, at: i * 0.2 });
    tone(v, { from: 2217, duration: 0.2, gain: 0.05, at: i * 0.2 });
  }
}

/** Ticks that speed up over the three seconds of a ring warning. */
export function ringWarning(v: Voice): void {
  let at = 0;
  for (let i = 0; i < 11 && at < 2.8; i++) {
    tone(v, { type: 'square', from: i % 2 === 0 ? 880 : 740, duration: 0.045, gain: 0.14, at });
    noise(v, { filter: 'bandpass', from: 320, q: 4, duration: 0.07, gain: 0.18, at });
    at += Math.max(0.12, 0.46 - i * 0.035);
  }
}

export function ringCollapsed(v: Voice): void {
  noise(v, { filter: 'lowpass', from: 520, to: 60, duration: 1.0, gain: 0.75, attack: 0.02 });
  tone(v, { from: 74, to: 30, duration: 0.9, gain: 0.5, attack: 0.02 });
  noise(v, { filter: 'bandpass', from: 1400, q: 1.2, duration: 0.25, gain: 0.2, at: 0.05 });
}

const fanfare = (v: Voice, notes: readonly (readonly [number, number])[], step: number, gain: number): void => {
  notes.forEach(([midi, steps], i) => {
    const at = notes.slice(0, i).reduce((sum, n) => sum + n[1], 0) * step;
    const duration = steps * step * 1.1;
    tone(v, { type: 'triangle', from: midiToHz(midi), duration, gain, at, attack: 0.012 });
    tone(v, { type: 'square', from: midiToHz(midi), duration: duration * 0.8, gain: gain * 0.22, at, attack: 0.012 });
  });
};

/** Interface sounds and jingles, by name. */
export const ONE_SHOTS: Readonly<Record<SoundName, (v: Voice) => void>> = {
  uiMove: (v) => tone(v, { type: 'triangle', from: 700, duration: 0.045, gain: 0.1 }),
  uiConfirm: (v) => arpeggio(v, [79, 84], 0.05, { gain: 0.14, duration: 0.07 }),
  uiBack: (v) => arpeggio(v, [76, 71], 0.05, { gain: 0.12, duration: 0.07 }),
  join: (v) => arpeggio(v, [72, 76, 79, 84], 0.05, { gain: 0.16, duration: 0.09 }),
  leave: (v) => arpeggio(v, [79, 76, 72], 0.06, { gain: 0.13, duration: 0.09 }),
  ready: (v) => arpeggio(v, [76, 79, 83], 0.045, { gain: 0.15, duration: 0.08 }),
  countdown: (v) => {
    tone(v, { type: 'triangle', from: 440, duration: 0.16, gain: 0.3 });
    noise(v, { filter: 'bandpass', from: 2000, q: 2, duration: 0.03, gain: 0.08 });
  },
  go: (v) => {
    for (const midi of [69, 76, 81])
      tone(v, { type: 'triangle', from: midiToHz(midi), duration: 0.5, gain: 0.2, attack: 0.01 });
    noise(v, { filter: 'highpass', from: 6000, duration: 0.3, gain: 0.07 });
  },
  pause: (v) => arpeggio(v, [64, 57], 0.09, { gain: 0.14, duration: 0.12 }),
  roundWin: (v) =>
    fanfare(
      v,
      [
        [72, 1],
        [76, 1],
        [79, 1],
        [84, 3],
      ],
      0.11,
      0.2,
    ),
  draw: (v) =>
    fanfare(
      v,
      [
        [76, 2],
        [74, 2],
        [72, 2],
        [69, 4],
      ],
      0.1,
      0.15,
    ),
  matchWin: (v) =>
    fanfare(
      v,
      [
        [72, 1],
        [72, 1],
        [76, 1],
        [79, 2],
        [76, 1],
        [79, 1],
        [84, 2],
        [83, 1],
        [84, 5],
      ],
      0.115,
      0.2,
    ),
};
