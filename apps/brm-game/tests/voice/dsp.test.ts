import { describe, expect, it } from 'vitest';
import { VOICE_FRAME_SAMPLES, VOICE_SAMPLE_RATE } from '../../src/contracts';
import {
  GATE,
  PLAYBACK,
  createFramer,
  createResampler,
  createVoiceGate,
  createVoiceTimeline,
  frameLevel,
} from '../../src/voice/dsp';

const sine = (length: number, rate: number, hz: number, amplitude = 1, offset = 0): Float32Array =>
  Float32Array.from({ length }, (_, i) => amplitude * Math.sin((2 * Math.PI * hz * (i + offset)) / rate));

const rms = (samples: Float32Array): number =>
  Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / Math.max(1, samples.length));

/** A frame of the microphone at a level in dB below full scale (a sine: its peak is 3 dB higher). */
const frameAt = (db: number): Float32Array =>
  sine(VOICE_FRAME_SAMPLES, VOICE_SAMPLE_RATE, 440, Math.SQRT2 * 10 ** (db / 20));

const silence = (): Float32Array => new Float32Array(VOICE_FRAME_SAMPLES);

describe('frame levels', () => {
  it('are in dB below full scale', () => {
    expect(frameLevel(sine(1600, 16000, 400))).toBeCloseTo(-3.01, 1);
    expect(frameLevel(frameAt(-30))).toBeCloseTo(-30, 0);
    expect(frameLevel(silence())).toBe(-100);
  });
});

describe('the resampler', () => {
  it('brings the microphone to the rate of the voices, whatever the pieces it comes in', () => {
    for (const rate of [48000, 44100, 32000, 96000]) {
      const input = sine(rate, rate, 300, 0.5);
      const whole = createResampler(rate).push(input);
      const pieced = createResampler(rate);
      const parts: Float32Array[] = [];
      for (let at = 0, size = 128; at < input.length; at += size, size = size === 128 ? 1024 : 128) {
        parts.push(pieced.push(input.subarray(at, at + size)));
      }
      const joined = Float32Array.from(parts.flatMap((part) => [...part]));
      expect(Math.abs(whole.length - VOICE_SAMPLE_RATE)).toBeLessThanOrEqual(1);
      expect(joined.length).toBe(whole.length);
      joined.forEach((sample, i) => expect(sample).toBeCloseTo(whole[i]!, 5));
    }
  });

  it('keeps a voice and stops what the voices cannot carry from folding back into them', () => {
    const rate = 48000;
    const kept = createResampler(rate).push(sine(rate, rate, 1000));
    // Past the filter's first moments, the tone is all there.
    expect(rms(kept.subarray(800))).toBeCloseTo(Math.SQRT1_2, 1);
    const folded = createResampler(rate).push(sine(rate, rate, 12000));
    expect(rms(folded.subarray(800))).toBeLessThan(0.2 * Math.SQRT1_2);
  });
});

describe('frames', () => {
  it('come out whole and in order, however the samples arrive', () => {
    const framer = createFramer();
    const samples = Float32Array.from({ length: 1000 }, (_, i) => i);
    const frames = [
      ...framer.push(samples.subarray(0, 100)),
      ...framer.push(samples.subarray(100, 350)),
      ...framer.push(samples.subarray(350, 1000)),
    ];
    expect(frames).toHaveLength(3);
    frames.forEach((frame, index) => {
      expect(frame).toHaveLength(VOICE_FRAME_SAMPLES);
      expect(frame[0]).toBe(index * VOICE_FRAME_SAMPLES);
      expect(frame[VOICE_FRAME_SAMPLES - 1]).toBe((index + 1) * VOICE_FRAME_SAMPLES - 1);
    });
    framer.reset();
    expect(framer.push(samples.subarray(0, 319))).toHaveLength(0);
    expect(framer.push(samples.subarray(0, 1))).toHaveLength(1);
  });
});

describe('the gate', () => {
  /** Frames out for each frame in. */
  const run = (gate: ReturnType<typeof createVoiceGate>, frames: Float32Array[], ducked = false): number[] =>
    frames.map((frame) => gate.push(frame, ducked).length);

  it('lets nothing out while the player is quiet', () => {
    const gate = createVoiceGate();
    expect(
      run(
        gate,
        Array.from({ length: 100 }, () => frameAt(-60)),
      ),
    ).toEqual(new Array(100).fill(0));
    expect(gate.open).toBe(false);
  });

  it('opens at once for a loud voice, with the frames just before it', () => {
    const gate = createVoiceGate();
    run(gate, [silence(), silence(), silence()]);
    expect(gate.push(frameAt(-15), false)).toHaveLength(GATE.preRollFrames + 1);
    expect(gate.open).toBe(true);
  });

  it('wants two frames of a quieter voice', () => {
    const gate = createVoiceGate();
    run(gate, [silence(), silence()]);
    expect(run(gate, [frameAt(-38), frameAt(-38)])).toEqual([0, GATE.preRollFrames + 1]);
  });

  it('stays open through the pauses between words, then closes', () => {
    const gate = createVoiceGate();
    run(gate, [silence(), frameAt(-20), frameAt(-20)]);
    const after = run(
      gate,
      Array.from({ length: 60 }, () => frameAt(-70)),
    );
    expect(after.filter((count) => count > 0)).toHaveLength(GATE.hangoverFrames);
    expect(gate.open).toBe(false);
    // Speaking again within the pause keeps it open.
    run(gate, [frameAt(-20), frameAt(-20)]);
    run(
      gate,
      Array.from({ length: GATE.hangoverFrames - 2 }, () => frameAt(-70)),
    );
    expect(gate.push(frameAt(-20), false)).toHaveLength(1);
    expect(gate.open).toBe(true);
  });

  it('needs a louder voice while the others are heard: their echo stays out', () => {
    const gate = createVoiceGate();
    run(gate, [silence()]);
    expect(run(gate, [frameAt(-40), frameAt(-40), frameAt(-40)], true)).toEqual([0, 0, 0]);
    expect(run(gate, [frameAt(-20), frameAt(-20)], true).some((count) => count > 0)).toBe(true);
  });

  it('gets used to a steady noise and closes on it', () => {
    const gate = createVoiceGate();
    run(
      gate,
      Array.from({ length: 50 }, () => frameAt(-65)),
    );
    const noise = run(
      gate,
      Array.from({ length: 1000 }, () => frameAt(-40)),
    );
    expect(noise.slice(0, 2).some((count) => count > 0)).toBe(true);
    expect(gate.open).toBe(false);
    expect(noise.slice(-200)).toEqual(new Array(200).fill(0));
    // A voice over the noise still opens it.
    expect(run(gate, [frameAt(-12), frameAt(-12)]).some((count) => count > 0)).toBe(true);
  });
});

describe('the timeline of a voice', () => {
  const FRAME_S = VOICE_FRAME_SAMPLES / VOICE_SAMPLE_RATE;

  it('waits a moment before a voice starts, then plays its frames one after the other', () => {
    const timeline = createVoiceTimeline();
    expect(timeline.schedule(10, FRAME_S, -20)).toBeCloseTo(10 + PLAYBACK.bufferS);
    // The next ones arrive a little early or a little late: they follow on all the same.
    expect(timeline.schedule(10.03, FRAME_S, -20)).toBeCloseTo(10 + PLAYBACK.bufferS + FRAME_S);
    expect(timeline.schedule(10.035, FRAME_S, -20)).toBeCloseTo(10 + PLAYBACK.bufferS + 2 * FRAME_S);
  });

  it('starts afresh after running dry', () => {
    const timeline = createVoiceTimeline();
    timeline.schedule(10, FRAME_S, -20);
    expect(timeline.idle(10.05)).toBe(false);
    expect(timeline.idle(10 + PLAYBACK.bufferS + FRAME_S)).toBe(true);
    expect(timeline.schedule(11, FRAME_S, -20)).toBeCloseTo(11 + PLAYBACK.bufferS);
  });

  it('drops frames that would play too late, so the voice does not lag behind', () => {
    const timeline = createVoiceTimeline();
    let dropped = 0;
    // A burst: a second of frames at once.
    for (let i = 0; i < 50; i++) if (timeline.schedule(10, FRAME_S, -20) === null) dropped += 1;
    expect(dropped).toBeGreaterThan(0);
    expect(50 - dropped).toBeLessThanOrEqual(Math.ceil((PLAYBACK.maxLeadS - PLAYBACK.bufferS) / FRAME_S) + 1);
  });

  it('tells when the voice is heard, not while it is only scheduled or quiet', () => {
    const timeline = createVoiceTimeline();
    const start = timeline.schedule(10, FRAME_S, -20)!;
    expect(timeline.speaking(10)).toBe(false);
    expect(timeline.speaking(start + 0.005)).toBe(true);
    expect(timeline.speaking(start + FRAME_S + PLAYBACK.speakingHoldS - 0.01)).toBe(true);
    expect(timeline.speaking(start + FRAME_S + PLAYBACK.speakingHoldS + 0.01)).toBe(false);

    const quiet = createVoiceTimeline();
    const at = quiet.schedule(10, FRAME_S, -70)!;
    expect(quiet.speaking(at + 0.005)).toBe(false);
  });
});
