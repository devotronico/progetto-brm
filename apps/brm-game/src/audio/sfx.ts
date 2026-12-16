/**
 * The sound effects of the festival: every sound is a small recipe of tones and
 * filtered noise bursts (see synth.ts). Nothing here keeps state.
 */
import type { SoundName } from '../contracts';
import type { EnemyKind } from '../config';
import type { DeathCause, Leftover, PickupKind, PuddleKind } from '../sim/types';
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

export function pickupSpawned(v: Voice, pan: number): void {
  arpeggio(v, [88, 93], 0.06, { type: 'sine', gain: 0.07, duration: 0.09, pan });
}

const PICKUP_JINGLES: Readonly<Record<PickupKind, { notes: readonly number[]; type: OscillatorType }>> = {
  bomb: { notes: [72, 76, 79], type: 'triangle' },
  range: { notes: [74, 78, 81], type: 'triangle' },
  speed: { notes: [76, 80, 83, 88], type: 'triangle' },
  kick: { notes: [67, 72, 76], type: 'square' },
  pierce: { notes: [69, 73, 76, 81], type: 'sawtooth' },
  shield: { notes: [72, 79, 84], type: 'sine' },
};

export function pickupCollected(v: Voice, pan: number, kind: PickupKind): void {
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

/** An enemy has seen somebody: a low, wobbling groan from a zombie, a dry, hollow moan from a mummy. */
export function enemySpotted(v: Voice, pan: number, kind: EnemyKind): void {
  if (kind === 'mummy') {
    tone(v, { type: 'triangle', from: 92, via: [128, 0.4], to: 70, duration: 0.8, gain: 0.16, pan, vibrato: [5, 9] });
    noise(v, { filter: 'bandpass', from: 900, to: 500, q: 2, duration: 0.7, gain: 0.08, pan, attack: 0.12 });
    return;
  }
  tone(v, { type: 'sawtooth', from: 110, via: [150, 0.35], to: 82, duration: 0.6, gain: 0.12, pan, vibrato: [7, 14] });
  noise(v, { filter: 'bandpass', from: 420, to: 260, q: 5, duration: 0.5, gain: 0.1, pan, attack: 0.06 });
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

/** A mummy coming out of its pyramid: the stone sinking back with a soft hiss of sand. */
export function mummyUncovered(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 1600, to: 600, q: 1.2, duration: 0.35, gain: 0.1, pan });
}

/** An enemy bursting: a wet splat, then the hiss of acid or the glop of goo it leaves behind. */
export function enemyDied(v: Voice, pan: number, puddle: Leftover | null): void {
  noise(v, { filter: 'lowpass', from: 900, to: 140, duration: 0.3, gain: 0.4, pan });
  tone(v, { type: 'triangle', from: 320, to: 70, duration: 0.28, gain: 0.3, pan });
  if (puddle === 'acid')
    noise(v, { filter: 'highpass', from: 3800, to: 6000, duration: 0.7, gain: 0.07, pan, at: 0.12, attack: 0.1 });
  if (puddle === 'goo')
    tone(v, { type: 'sine', from: 140, via: [90, 0.5], to: 60, duration: 0.35, gain: 0.22, pan, at: 0.1 });
  if (puddle === 'charge') {
    // Scrap metal crashing down, then a fuse catching.
    noise(v, { filter: 'bandpass', from: 2600, to: 900, q: 2, duration: 0.3, gain: 0.18, pan, at: 0.05 });
    tone(v, { type: 'square', from: 340, to: 160, duration: 0.18, gain: 0.08, pan, at: 0.08 });
    noise(v, { filter: 'highpass', from: 5000, to: 7000, duration: 0.4, gain: 0.06, pan, at: 0.3, attack: 0.05 });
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
}

/** A slime splitting in two: a rubbery boing that splits into two notes. */
export function enemySplit(v: Voice, pan: number): void {
  tone(v, { type: 'sine', from: 180, via: [520, 0.3], to: 300, duration: 0.3, gain: 0.26, pan, vibrato: [11, 30] });
  tone(v, { type: 'sine', from: 300, to: 420, duration: 0.18, gain: 0.16, pan: pan - 0.25, at: 0.22 });
  tone(v, { type: 'sine', from: 300, to: 220, duration: 0.18, gain: 0.16, pan: pan + 0.25, at: 0.22 });
}

/** A puddle wiped by a blast: acid boils off with a hiss, goo with a wet pop, spikes snap, a portal implodes. */
export function puddleCleared(v: Voice, pan: number, kind: PuddleKind): void {
  if (kind === 'acid') {
    noise(v, { filter: 'highpass', from: 5000, to: 2500, duration: 0.4, gain: 0.08, pan, at: 0.05, attack: 0.04 });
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

/** A player stepping into slime: a sticky squelch. */
export function playerSlowed(v: Voice, pan: number): void {
  noise(v, { filter: 'bandpass', from: 700, to: 300, q: 4, duration: 0.22, gain: 0.16, pan });
  tone(v, { type: 'sine', from: 220, to: 110, duration: 0.2, gain: 0.12, pan });
}

export function playerDied(v: Voice, pan: number, cause: DeathCause): void {
  if (cause === 'spikes') {
    noise(v, { filter: 'highpass', from: 3000, to: 6000, duration: 0.08, gain: 0.2, pan });
  }
  if (cause === 'laser') {
    noise(v, { filter: 'bandpass', from: 4000, to: 1500, q: 2, duration: 0.18, gain: 0.16, pan });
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
