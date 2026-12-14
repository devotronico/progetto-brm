/**
 * The three music loops, written for this game and played by a tiny step
 * sequencer that schedules notes a little ahead on the audio clock.
 *
 *   menu    a calm festival evening: plucked arpeggios and a music-box tune (4/4)
 *   battle  a brisk village-band dance in 6/8: reed lead, oom-pah strings, tambourine
 *   finale  the battle tune pushed: faster, a tone higher, busier percussion
 */
import type { MusicTrack } from '../contracts';
import { midiToHz } from './synth';

const NOTE_INDEX: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "A4" → 69, "G#4" → 68. */
function midi(name: string): number {
  const sharp = name[1] === '#';
  return 12 * (Number(name.slice(sharp ? 2 : 1)) + 1) + NOTE_INDEX[name[0]!]! + (sharp ? 1 : 0);
}

interface Chord {
  bass: number;
  tones: readonly [number, number, number];
}

const chord = (bass: string, a: string, b: string, c: string): Chord => ({
  bass: midi(bass),
  tones: [midi(a), midi(b), midi(c)],
});

const CHORDS: Readonly<Record<string, Chord>> = {
  Am: chord('A2', 'A3', 'C4', 'E4'),
  Dm: chord('D3', 'A3', 'D4', 'F4'),
  E: chord('E2', 'G#3', 'B3', 'E4'),
  C: chord('C3', 'G3', 'C4', 'E4'),
  G: chord('G2', 'G3', 'B3', 'D4'),
  F: chord('F2', 'A3', 'C4', 'F4'),
  Em: chord('E2', 'G3', 'B3', 'E4'),
};

interface Bar {
  chord: Chord;
  /** One entry per step: a MIDI pitch, or null to let the previous note ring. */
  lead: readonly (number | null)[];
}

const bar = (chordName: string, lead: string): Bar => ({
  chord: CHORDS[chordName]!,
  lead: lead.split(' ').map((token) => (token === '.' ? null : midi(token))),
});

type Style = 'evening' | 'dance';

export interface TrackDef {
  style: Style;
  stepSeconds: number;
  stepsPerBar: number;
  /** Semitones added to every pitch. */
  transpose: number;
  /** 0..1: how hard the percussion drives. */
  drive: number;
  bars: readonly Bar[];
}

const DANCE_BARS: readonly Bar[] = [
  bar('Am', 'A4 . C5 B4 . A4'),
  bar('Am', 'E5 . D5 C5 . B4'),
  bar('Dm', 'D5 . F5 E5 . D5'),
  bar('Am', 'C5 . A4 E4 . .'),
  bar('E', 'G#4 . B4 E5 . D5'),
  bar('E', 'B4 . G#4 E4 . .'),
  bar('Am', 'A4 C5 E5 A5 . G5'),
  bar('Am', 'E5 . C5 A4 . .'),
  bar('C', 'G5 . E5 G5 . E5'),
  bar('G', 'D5 . B4 D5 . G4'),
  bar('Am', 'C5 . E5 A5 . E5'),
  bar('E', 'G#5 . E5 B4 . .'),
  bar('F', 'A5 . F5 C5 . F5'),
  bar('Dm', 'A5 . F5 D5 . F5'),
  bar('E', 'E5 G#5 B5 G#5 E5 D5'),
  bar('Am', 'C5 . A4 A4 . .'),
];

const EVENING_BARS: readonly Bar[] = [
  bar('C', 'E5 . G5 . C6 . G5 .'),
  bar('Am', 'E5 . A5 . . . C5 .'),
  bar('F', 'F5 . A5 . C6 . A5 .'),
  bar('G', 'D5 . G5 . B5 . . .'),
  bar('C', 'C6 . G5 . E5 . G5 .'),
  bar('Em', 'B5 . G5 . E5 . . .'),
  bar('F', 'A5 . F5 . C5 . F5 .'),
  bar('G', 'G5 . D5 . G5 . . .'),
  bar('C', 'G5 . E5 . C5 . E5 .'),
  bar('Am', 'A5 . E5 . C5 . . .'),
  bar('F', 'C6 . A5 . F5 . A5 .'),
  bar('G', 'B5 . G5 . D5 . . .'),
  bar('C', 'E5 G5 C6 . G5 . E5 .'),
  bar('Em', 'G5 . B5 . E5 . . .'),
  bar('F', 'F5 A5 C6 . A5 . F5 .'),
  bar('G', 'D5 . B4 . G4 . . .'),
];

export const TRACKS: Readonly<Record<MusicTrack, TrackDef>> = {
  menu: { style: 'evening', stepSeconds: 0.33, stepsPerBar: 8, transpose: 0, drive: 0, bars: EVENING_BARS },
  battle: { style: 'dance', stepSeconds: 0.19, stepsPerBar: 6, transpose: 0, drive: 0.6, bars: DANCE_BARS },
  finale: { style: 'dance', stepSeconds: 0.158, stepsPerBar: 6, transpose: 2, drive: 1, bars: DANCE_BARS },
};

export const totalSteps = (def: TrackDef): number => def.bars.length * def.stepsPerBar;

/**
 * The player loops over two passes of the bars: on the second pass the dance
 * tracks change their arrangement, so a two-minute round does not hear the same
 * twenty seconds six times over.
 */
export const cycleSteps = (def: TrackDef): number => totalSteps(def) * 2;

// ───────────────────────────── instruments ─────────────────────────────

interface Band {
  ctx: BaseAudioContext;
  out: AudioNode;
  noise: AudioBuffer;
}

function note(
  band: Band,
  type: OscillatorType,
  pitch: number,
  at: number,
  duration: number,
  gain: number,
  attack: number,
  detune = 0,
  lowpass = 0,
): void {
  const osc = band.ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = midiToHz(pitch);
  osc.detune.value = detune;
  const amp = band.ctx.createGain();
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(gain, at + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  if (lowpass > 0) {
    const filter = band.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    osc.connect(filter).connect(amp);
  } else {
    osc.connect(amp);
  }
  amp.connect(band.out);
  osc.start(at);
  osc.stop(at + duration + 0.05);
}

/** Reedy squeeze-box lead: two slightly detuned saws behind a low-pass. */
function reed(band: Band, pitch: number, at: number, duration: number, gain: number): void {
  note(band, 'sawtooth', pitch, at, duration, gain, 0.015, -7, 2300);
  note(band, 'sawtooth', pitch, at, duration, gain, 0.015, 7, 2300);
}

const pluck = (band: Band, pitch: number, at: number, gain: number, ring = 0.22): void =>
  note(band, 'triangle', pitch, at, ring, gain, 0.004);

const bell = (band: Band, pitch: number, at: number, duration: number, gain: number): void => {
  note(band, 'sine', pitch, at, duration, gain, 0.004);
  note(band, 'sine', pitch + 12, at, duration * 0.5, gain * 0.3, 0.004);
};

const bassNote = (band: Band, pitch: number, at: number, duration: number, gain: number): void =>
  note(band, 'triangle', pitch, at, duration, gain, 0.008, 0, 900);

function drum(band: Band, at: number, gain: number): void {
  const osc = band.ctx.createOscillator();
  osc.frequency.setValueAtTime(120, at);
  osc.frequency.exponentialRampToValueAtTime(52, at + 0.11);
  const amp = band.ctx.createGain();
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
  osc.connect(amp).connect(band.out);
  osc.start(at);
  osc.stop(at + 0.18);
}

function shaker(band: Band, at: number, gain: number, duration: number): void {
  const src = band.ctx.createBufferSource();
  src.buffer = band.noise;
  src.loop = true;
  const filter = band.ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 6500;
  const amp = band.ctx.createGain();
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  src.connect(filter).connect(amp).connect(band.out);
  src.start(at, (at * 3.7) % 1);
  src.stop(at + duration + 0.02);
}

/** How many steps the lead note starting at `step` rings (until the next note, at most three steps). */
function heldSteps(lead: readonly (number | null)[], step: number): number {
  let held = 1;
  while (held < 3 && step + held < lead.length && lead[step + held] === null) held += 1;
  return held;
}

/** The lead note sounding at `step`: the one starting there, or the last one started earlier in the bar. */
function soundingPitch(lead: readonly (number | null)[], step: number): number | null {
  for (let i = step; i >= 0; i--) {
    const pitch = lead[i];
    if (pitch !== null && pitch !== undefined) return pitch;
  }
  return null;
}

/** Schedules everything that sounds on one step of a track, at audio time `at`. */
export function scheduleStep(band: Band, def: TrackDef, index: number, at: number): void {
  const barIndex = Math.floor(index / def.stepsPerBar) % def.bars.length;
  const step = index % def.stepsPerBar;
  const secondPass = Math.floor(index / totalSteps(def)) % 2 === 1;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const leadPitch = lead[step] ?? null;

  if (def.style === 'evening') {
    if (step === 0) bassNote(band, c.bass + t, at, s * 4, 0.2);
    if (step === 4) bassNote(band, c.bass + 7 + t, at, s * 3, 0.12);
    const pattern = barIndex % 2 === 0 ? [0, 1, 2, 1, 0, 2, 1, 2] : [0, 2, 1, 2, 0, 1, 2, 1];
    pluck(band, c.tones[pattern[step]!]! + 12 + t, at, 0.06, 0.3);
    if (leadPitch !== null) bell(band, leadPitch + t, at, s * heldSteps(lead, step) * 1.6, 0.11);
    if (step === 2 || step === 6) shaker(band, at, 0.012, 0.06);
    return;
  }

  // 'dance': bass on the two beats, strings on the off-steps, reed lead, tambourine.
  if (step === 0) bassNote(band, c.bass + t, at, s * 2.4, 0.26);
  if (step === 3) bassNote(band, c.bass + (barIndex % 2 === 0 ? 7 : 0) + t, at, s * 2.2, 0.2);
  if (step === 1 || step === 4) pluck(band, c.tones[1]! + t, at, 0.07);
  if (step === 2 || step === 5) {
    pluck(band, c.tones[2]! + t, at, 0.06);
    pluck(band, c.tones[0]! + 12 + t, at, 0.04);
  }
  const firstHalf = barIndex < def.bars.length / 2;
  if (secondPass && firstHalf) {
    // Second pass, first half: a mandolin tremolo an octave up takes the tune.
    const pitch = soundingPitch(lead, step);
    if (pitch !== null) pluck(band, pitch + 12 + t, at, 0.05, s * 0.9);
  } else if (leadPitch !== null) {
    const duration = s * heldSteps(lead, step) * 0.94;
    reed(band, leadPitch + t, at, duration, 0.052);
    if (def.drive >= 1 || secondPass) note(band, 'triangle', leadPitch + 12 + t, at, duration * 0.7, 0.03, 0.01);
  }
  if (step === 0) drum(band, at, 0.22 + 0.1 * def.drive);
  if (step === 3 && def.drive >= 1) drum(band, at, 0.2);
  shaker(band, at, (step % 3 === 0 ? 0.05 : 0.02) * (0.5 + def.drive), step % 3 === 0 ? 0.07 : 0.035);
}

// ───────────────────────────── player ─────────────────────────────

const LOOKAHEAD = 0.3;
const PUMP_MS = 60;
const FADE = 0.6;

interface Playing {
  track: MusicTrack;
  def: TrackDef;
  gain: GainNode;
  step: number;
  nextTime: number;
}

/** Plays one track at a time on a live AudioContext, cross-fading on changes. */
export class MusicPlayer {
  private current: Playing | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly noise: AudioBuffer,
  ) {}

  get track(): MusicTrack | null {
    return this.current?.track ?? null;
  }

  play(track: MusicTrack | null): void {
    if (track === this.track) return;
    this.fadeOutCurrent();
    if (track === null) return;
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + FADE);
    gain.connect(this.out);
    this.current = { track, def: TRACKS[track], gain, step: 0, nextTime: now + 0.08 };
    this.timer ??= setInterval(this.pump, PUMP_MS);
    this.pump();
  }

  stop(): void {
    this.fadeOutCurrent();
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private fadeOutCurrent(): void {
    const old = this.current;
    this.current = null;
    if (!old) return;
    const now = this.ctx.currentTime;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(old.gain.gain.value, now);
    old.gain.gain.linearRampToValueAtTime(0, now + FADE);
    setTimeout(() => old.gain.disconnect(), (FADE + LOOKAHEAD + 1.5) * 1000);
  }

  private readonly pump = (): void => {
    const playing = this.current;
    if (!playing || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // After a stall (hidden tab, suspended context) pick the beat up again instead of bursting.
    if (playing.nextTime < now - 0.1) playing.nextTime = now + 0.05;
    const band = { ctx: this.ctx, out: playing.gain, noise: this.noise };
    while (playing.nextTime < now + LOOKAHEAD) {
      scheduleStep(band, playing.def, playing.step, playing.nextTime);
      playing.step = (playing.step + 1) % cycleSteps(playing.def);
      playing.nextTime += playing.def.stepSeconds;
    }
  };
}
