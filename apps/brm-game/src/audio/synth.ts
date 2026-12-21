/**
 * Building blocks of the synthesised sound effects. Everything takes a `Voice`
 * (context + destination + a shared noise buffer), so the same code runs on the
 * live AudioContext and on an OfflineAudioContext (for measuring levels).
 */

export interface Voice {
  ctx: BaseAudioContext;
  out: AudioNode;
  noise: AudioBuffer;
}

/** One second of white noise, shared by every noise-based sound. */
export function createNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x2f6e2b1;
  for (let i = 0; i < data.length; i++) {
    // xorshift: deterministic, so offline measurements are repeatable
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = ((seed >>> 0) / 0x7fffffff - 1) * 0.98;
  }
  return buffer;
}

export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

function shape(param: AudioParam, start: number, attack: number, duration: number, peak: number): void {
  // Silent until the start too: a noise source whose start falls a hair past a sample
  // boundary plays the sample before it, which the default gain of 1 turned into a click.
  param.value = 0;
  param.setValueAtTime(0, start);
  param.linearRampToValueAtTime(peak, start + attack);
  param.exponentialRampToValueAtTime(0.0001, start + Math.max(duration, attack + 0.01));
}

function route(v: Voice, node: AudioNode, pan: number): void {
  if (pan !== 0 && typeof v.ctx.createStereoPanner === 'function') {
    const panner = v.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(panner).connect(v.out);
  } else {
    node.connect(v.out);
  }
}

export interface ToneOptions {
  type?: OscillatorType;
  /** Start frequency in Hz. */
  from: number;
  /** End frequency in Hz (glide); defaults to `from`. */
  to?: number;
  /** Optional middle point of the glide: [frequency, fraction of the duration]. */
  via?: readonly [number, number];
  duration: number;
  gain: number;
  /** Delay in seconds from now. */
  at?: number;
  pan?: number;
  attack?: number;
  /** Frequency wobble: rate in Hz and depth in Hz. */
  vibrato?: readonly [number, number];
}

export function tone(v: Voice, o: ToneOptions): void {
  const start = v.ctx.currentTime + (o.at ?? 0);
  const end = start + o.duration;
  const osc = v.ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.from, start);
  if (o.via) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.via[0]), start + o.duration * o.via[1]);
  if (o.to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), end);
  if (o.vibrato) {
    const lfo = v.ctx.createOscillator();
    const depth = v.ctx.createGain();
    lfo.frequency.value = o.vibrato[0];
    depth.gain.setValueAtTime(o.vibrato[1], start);
    depth.gain.linearRampToValueAtTime(0, end);
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(start);
    lfo.stop(end + 0.05);
  }
  const amp = v.ctx.createGain();
  shape(amp.gain, start, o.attack ?? 0.005, o.duration, o.gain);
  osc.connect(amp);
  route(v, amp, o.pan ?? 0);
  osc.start(start);
  osc.stop(end + 0.05);
}

export interface NoiseOptions {
  filter: BiquadFilterType;
  /** Filter frequency at the start, in Hz. */
  from: number;
  /** Filter frequency at the end; defaults to `from`. */
  to?: number;
  q?: number;
  duration: number;
  gain: number;
  at?: number;
  pan?: number;
  attack?: number;
}

export function noise(v: Voice, o: NoiseOptions): void {
  const start = v.ctx.currentTime + (o.at ?? 0);
  const end = start + o.duration;
  const src = v.ctx.createBufferSource();
  src.buffer = v.noise;
  src.loop = true;
  const filter = v.ctx.createBiquadFilter();
  filter.type = o.filter;
  filter.Q.value = o.q ?? 0.7;
  filter.frequency.setValueAtTime(o.from, start);
  if (o.to !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(10, o.to), end);
  const amp = v.ctx.createGain();
  shape(amp.gain, start, o.attack ?? 0.003, o.duration, o.gain);
  src.connect(filter).connect(amp);
  route(v, amp, o.pan ?? 0);
  // Start at a different point of the buffer each time so repeats do not sound identical.
  src.start(start, (((start * 7.31) % 1) + 1) % 1);
  src.stop(end + 0.05);
}

/** A quick run of notes (MIDI pitches), `gap` seconds apart. */
export function arpeggio(
  v: Voice,
  notes: readonly number[],
  gap: number,
  o: { type?: OscillatorType; gain: number; duration: number; pan?: number; at?: number },
): void {
  notes.forEach((midi, i) => {
    tone(v, {
      type: o.type ?? 'triangle',
      from: midiToHz(midi),
      duration: i === notes.length - 1 ? o.duration * 1.8 : o.duration,
      gain: o.gain,
      pan: o.pan,
      at: (o.at ?? 0) + i * gap,
    });
  });
}
