/**
 * The arithmetic of the voices, apart from the browser so that the tests run it under Node:
 * the microphone's samples brought to VOICE_SAMPLE_RATE and cut into frames, the gate that
 * lets frames out only while the player speaks, and the timeline that plays the frames of
 * another computer one after the other despite the bumps of the network.
 */
import { VOICE_FRAME_SAMPLES, VOICE_SAMPLE_RATE } from '../contracts';

// ───────────────────────────── levels ─────────────────────────────

/** Level of a frame in dB below full scale (a full-scale sine is -3), down to -100 for silence. */
export function frameLevel(frame: Float32Array): number {
  let sum = 0;
  for (const sample of frame) sum += sample * sample;
  const rms = Math.sqrt(sum / Math.max(1, frame.length));
  return rms > 1e-5 ? 20 * Math.log10(rms) : -100;
}

// ───────────────────────────── resampling ─────────────────────────────

/** Above this the microphone's sound is cut before resampling: VOICE_SAMPLE_RATE carries up to half of itself. */
export const RESAMPLE_CUTOFF_HZ = 7000;

/** Low-pass biquad (Audio EQ Cookbook), one sample at a time. */
function lowPass(rate: number, cutoff: number, q: number): (x: number) => number {
  const w = (2 * Math.PI * cutoff) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  const b0 = (1 - cos) / 2 / a0;
  const b1 = (1 - cos) / a0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  let z1 = 0;
  let z2 = 0;
  return (x) => {
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b0 * x - a2 * y;
    return y;
  };
}

export interface Resampler {
  /** The next samples of the microphone at its rate; returns the samples they make at the voices' rate. */
  push(input: Float32Array): Float32Array;
}

/**
 * From the rate of the microphone (that of its AudioContext, often 48000 or 44100) to
 * `outputRate`, as a stream: a 4th-order Butterworth low-pass against aliasing, then linear
 * interpolation.
 */
export function createResampler(inputRate: number, outputRate = VOICE_SAMPLE_RATE): Resampler {
  const step = inputRate / outputRate;
  // Two biquads with these Qs make a 4th-order Butterworth.
  const filters =
    inputRate > 2 * RESAMPLE_CUTOFF_HZ ? [0.5412, 1.3066].map((q) => lowPass(inputRate, RESAMPLE_CUTOFF_HZ, q)) : [];
  /** The last sample of the previous input, at position -1. */
  let previous = 0;
  /** Where the next output sample falls, in input samples from the start of the next input. */
  let position = 0;
  return {
    push(input: Float32Array): Float32Array {
      const filtered = new Float32Array(input.length);
      for (let i = 0; i < input.length; i++) {
        let sample = input[i]!;
        for (const filter of filters) sample = filter(sample);
        filtered[i] = sample;
      }
      const output: number[] = [];
      while (position < filtered.length - 1) {
        const index = Math.floor(position);
        const from = index < 0 ? previous : filtered[index]!;
        const to = filtered[index + 1]!;
        output.push(from + (to - from) * (position - index));
        position += step;
      }
      if (filtered.length > 0) {
        position -= filtered.length;
        previous = filtered[filtered.length - 1]!;
      }
      return Float32Array.from(output);
    },
  };
}

// ───────────────────────────── frames ─────────────────────────────

export interface Framer {
  /** Adds samples; returns the frames of VOICE_FRAME_SAMPLES they completed. */
  push(samples: Float32Array): Float32Array[];
  /** Forgets a frame begun. */
  reset(): void;
}

export function createFramer(size = VOICE_FRAME_SAMPLES): Framer {
  let frame = new Float32Array(size);
  let filled = 0;
  return {
    push(samples: Float32Array): Float32Array[] {
      const done: Float32Array[] = [];
      let offset = 0;
      while (offset < samples.length) {
        const count = Math.min(size - filled, samples.length - offset);
        frame.set(samples.subarray(offset, offset + count), filled);
        filled += count;
        offset += count;
        if (filled === size) {
          done.push(frame);
          frame = new Float32Array(size);
          filled = 0;
        }
      }
      return done;
    },
    reset(): void {
      frame = new Float32Array(size);
      filled = 0;
    },
  };
}

// ───────────────────────────── gate ─────────────────────────────

/** The gate of the microphone: levels in dB below full scale, times in frames of 20 ms. */
export const GATE = {
  /** A voice opens the gate above this level, or this far above the background, whichever is higher... */
  openDb: -45,
  openAboveFloorDb: 12,
  /** ...for two frames in a row, or for one frame this much louder. */
  onsetDb: 12,
  /** The gate stays open while the level stays above this, or this far above the background... */
  holdDb: -55,
  holdAboveFloorDb: 6,
  /** ...and for this long after: the pauses between words. */
  hangoverFrames: 20,
  /** Frames before the opening that go out with it, so the first syllable is whole. */
  preRollFrames: 2,
  /** While voices of others play the gate wants a louder voice: their echo in the speakers stays out. */
  duckDb: 10,
  /** The background - the first level heard - rises this much per frame while the level stays above it, and falls at once. */
  floorRiseDb: 0.1,
} as const;

export interface VoiceGate {
  /** The player is speaking: frames go out. */
  readonly open: boolean;
  /**
   * A frame of the microphone; returns the frames to send - none while the player is quiet, the
   * few before it as well on opening. `ducked`: voices of others are playing right now.
   */
  push(frame: Float32Array, ducked: boolean): Float32Array[];
  reset(): void;
}

export function createVoiceGate(): VoiceGate {
  let open = false;
  let floor: number | null = null;
  let loudFrames = 0;
  let hangover = 0;
  let before: Float32Array[] = [];
  return {
    get open(): boolean {
      return open;
    },
    push(frame: Float32Array, ducked: boolean): Float32Array[] {
      const level = frameLevel(frame);
      floor = floor === null || level < floor ? level : Math.min(level, floor + GATE.floorRiseDb);
      if (open) {
        if (level > Math.max(GATE.holdDb, floor + GATE.holdAboveFloorDb)) hangover = GATE.hangoverFrames;
        else hangover -= 1;
        if (hangover > 0) return [frame];
        open = false;
        loudFrames = 0;
        before = [];
        return [frame];
      }
      const threshold = Math.max(GATE.openDb, floor + GATE.openAboveFloorDb) + (ducked ? GATE.duckDb : 0);
      loudFrames = level > threshold ? loudFrames + 1 : 0;
      if (loudFrames >= 2 || level > threshold + GATE.onsetDb) {
        open = true;
        hangover = GATE.hangoverFrames;
        const out = [...before, frame];
        before = [];
        return out;
      }
      before.push(frame);
      if (before.length > GATE.preRollFrames) before.shift();
      return [];
    },
    reset(): void {
      open = false;
      floor = null;
      loudFrames = 0;
      hangover = 0;
      before = [];
    },
  };
}

// ───────────────────────────── playback ─────────────────────────────

/** Playing the voice of another computer: times in seconds of its AudioContext. */
export const PLAYBACK = {
  /** A voice starting afresh waits this long first: the frames that follow arrive in time despite the bumps. */
  bufferS: 0.08,
  /** A frame due sooner than this cannot be played seamlessly: the voice starts afresh. */
  lateS: 0.01,
  /** Frames that would play later than this are dropped: the voice catches up instead of lagging. */
  maxLeadS: 0.4,
  /** A voice counts as speaking from this level of its frames (dB below full scale)... */
  speakingDb: -42,
  /** ...and a moment after, so that the indicator does not flicker between words. */
  speakingHoldS: 0.15,
} as const;

/** The frames of one computer, one after the other on the clock of the AudioContext. */
export interface VoiceTimeline {
  /** When a frame lasting `duration` that arrives at `now` starts playing, or null to drop it. */
  schedule(now: number, duration: number, level: number): number | null;
  /** The voice is heard at `now`. */
  speaking(now: number): boolean;
  /** Nothing is playing or due any more. */
  idle(now: number): boolean;
}

export function createVoiceTimeline(): VoiceTimeline {
  /** When the frames scheduled so far end. */
  let end = -Infinity;
  /** When the playing run of frames began. */
  let start = -Infinity;
  /** When the latest loud frame ends. */
  let loudUntil = -Infinity;
  return {
    schedule(now: number, duration: number, level: number): number | null {
      let at = end;
      if (at < now + PLAYBACK.lateS) {
        at = now + PLAYBACK.bufferS;
        start = at;
      } else if (at > now + PLAYBACK.maxLeadS) {
        return null;
      }
      end = at + duration;
      if (level > PLAYBACK.speakingDb) loudUntil = end;
      return at;
    },
    speaking: (now) => now >= start && now < loudUntil + PLAYBACK.speakingHoldS && loudUntil > start,
    idle: (now) => now >= end,
  };
}
