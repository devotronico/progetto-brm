/**
 * The voices of online play (VoiceChat in contracts.ts), with Web Audio.
 *
 * Microphone:  getUserMedia, with the browser's echo cancellation, noise suppression and
 *              gain control ─ AudioWorklet that hands its samples over ─ resampler to
 *              VOICE_SAMPLE_RATE ─ frames of 20 ms ─ gate (dsp.ts) ─ onFrame
 * Voices:      a frame of another computer ─ resampler to the rate of the speakers ─
 *              AudioBufferSource at its time on that computer's timeline (dsp.ts) ─
 *              voices bus ─ limiter ─ speakers
 *
 * Its own AudioContext, created by unlock() (browsers want a user gesture) or by the
 * microphone. Where Web Audio is missing the voices stay silent; where the microphone
 * cannot work (a page that is not secure, an old browser) `unavailable` says why.
 */
import type { MicProblem, MicState, VoiceChat } from '../contracts';
import { VOICE_SAMPLE_RATE } from '../contracts';
import {
  createFramer,
  createResampler,
  createVoiceGate,
  createVoiceTimeline,
  frameLevel,
  type Resampler,
  type VoiceTimeline,
} from './dsp';

type ContextCtor = typeof AudioContext;

function findContextCtor(): ContextCtor | null {
  const scope = globalThis as { AudioContext?: ContextCtor; webkitAudioContext?: ContextCtor };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

const PROCESSOR = 'miccia-microphone';

/**
 * Runs on the audio thread: hands the microphone's samples to the page in batches of
 * 1024 (8 render quanta, about 20 ms). Loaded from a Blob, so it needs no file of its own.
 */
const WORKLET_SOURCE = `
registerProcessor('${PROCESSOR}', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.batch = new Float32Array(1024);
    this.filled = 0;
  }
  process(inputs) {
    const samples = inputs[0] && inputs[0][0];
    if (samples && samples.length <= this.batch.length) {
      if (this.filled + samples.length > this.batch.length) {
        this.port.postMessage(this.batch.slice(0, this.filled));
        this.filled = 0;
      }
      this.batch.set(samples, this.filled);
      this.filled += samples.length;
    }
    return true;
  }
});
`;

const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  video: false,
};

/** Why the microphone can never start on this page, or null. */
function micUnavailable(): MicProblem | null {
  if (!window.isSecureContext) return 'insecure';
  if (typeof navigator.mediaDevices?.getUserMedia !== 'function') return 'unsupported';
  if (findContextCtor() === null || typeof AudioWorkletNode === 'undefined') return 'unsupported';
  return null;
}

/** What a refusal of getUserMedia means for the player. */
function micProblem(error: unknown): MicProblem {
  const name = (error as { name?: unknown } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  return 'failed';
}

interface Microphone {
  readonly stream: MediaStream;
  readonly source: MediaStreamAudioSourceNode;
  readonly node: AudioWorkletNode;
}

interface RemoteVoice {
  readonly timeline: VoiceTimeline;
  readonly resampler: Resampler;
}

class WebVoiceChat implements VoiceChat {
  readonly unavailable = micUnavailable();

  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private workletLoaded: Promise<void> | null = null;
  private volume = 1;
  private disposed = false;

  private micState: MicState = 'off';
  private microphone: Microphone | null = null;
  /** Counts the attempts to start the microphone: an answer that comes after another press is stale. */
  private attempt = 0;
  private resampler: Resampler | null = null;
  private readonly framer = createFramer();
  private readonly gate = createVoiceGate();

  private readonly voices = new Map<string, RemoteVoice>();
  private readonly micListeners = new Set<(mic: MicState, problem: MicProblem | null) => void>();
  private readonly frameListeners = new Set<(frame: Float32Array) => void>();

  get mic(): MicState {
    return this.micState;
  }

  get transmitting(): boolean {
    return this.micState === 'on' && this.gate.open;
  }

  unlock(): void {
    const ctx = this.context();
    if (ctx?.state === 'suspended') void ctx.resume().catch(() => undefined);
  }

  setMic(on: boolean): void {
    if (this.disposed) return;
    if (!on) {
      if (this.micState !== 'off') this.stopMic(null);
      return;
    }
    if (this.micState !== 'off') return;
    if (this.unavailable !== null) {
      this.setState('off', this.unavailable);
      return;
    }
    void this.startMic();
  }

  onMicChange(listener: (mic: MicState, problem: MicProblem | null) => void): () => void {
    this.micListeners.add(listener);
    return () => void this.micListeners.delete(listener);
  }

  onFrame(listener: (frame: Float32Array) => void): () => void {
    this.frameListeners.add(listener);
    return () => void this.frameListeners.delete(listener);
  }

  play(from: string, frame: Float32Array): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (this.disposed || ctx === null || bus === null || ctx.state !== 'running' || frame.length === 0) return;
    let voice = this.voices.get(from);
    if (voice === undefined) {
      voice = { timeline: createVoiceTimeline(), resampler: createResampler(VOICE_SAMPLE_RATE, ctx.sampleRate) };
      this.voices.set(from, voice);
    }
    const samples = voice.resampler.push(frame);
    if (samples.length === 0) return;
    const at = voice.timeline.schedule(ctx.currentTime, samples.length / ctx.sampleRate, frameLevel(frame));
    if (at === null) return;
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.getChannelData(0).set(samples);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(bus);
    // On a whole sample: the frames of a voice join without a click.
    source.start(Math.round(at * ctx.sampleRate) / ctx.sampleRate);
  }

  speaking(): ReadonlySet<string> {
    const heard = new Set<string>();
    const ctx = this.ctx;
    if (ctx === null) return heard;
    const now = ctx.currentTime;
    for (const [peer, voice] of this.voices) if (voice.timeline.speaking(now)) heard.add(peer);
    return heard;
  }

  setVolume(volume: number): void {
    this.volume = clamp01(volume);
    const ctx = this.ctx;
    this.bus?.gain.setTargetAtTime(this.volume, ctx?.currentTime ?? 0, 0.05);
  }

  clear(): void {
    this.voices.clear();
    const ctx = this.ctx;
    const limiter = this.limiter;
    if (ctx === null || limiter === null) return;
    // What was scheduled goes on playing into a bus that leads nowhere.
    this.bus?.disconnect();
    this.bus = this.newBus(ctx, limiter);
  }

  dispose(): void {
    if (this.disposed) return;
    this.micListeners.clear();
    this.frameListeners.clear();
    if (this.micState !== 'off') this.stopMic(null);
    this.disposed = true;
    this.voices.clear();
    const ctx = this.ctx;
    this.ctx = null;
    this.bus = null;
    this.limiter = null;
    if (ctx !== null && ctx.state !== 'closed') void ctx.close().catch(() => undefined);
  }

  // ───────────────────────────── microphone ─────────────────────────────

  private async startMic(): Promise<void> {
    const attempt = ++this.attempt;
    this.setState('starting', null);
    let stream: MediaStream | null = null;
    try {
      const ctx = this.context();
      if (ctx === null) throw new Error('No AudioContext');
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      await this.loadWorklet(ctx);
      stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      if (attempt !== this.attempt || this.disposed) {
        stopTracks(stream);
        return;
      }
      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, PROCESSOR, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit',
        channelInterpretation: 'speakers',
      });
      node.port.onmessage = (event: MessageEvent<unknown>) => {
        if (event.data instanceof Float32Array) this.capture(event.data);
      };
      source.connect(node);
      // The node writes nothing: connected only so that every browser keeps it running.
      node.connect(ctx.destination);
      for (const track of stream.getAudioTracks()) {
        track.addEventListener('ended', () => {
          if (this.microphone?.stream === stream) this.stopMic('lost');
        });
      }
      this.microphone = { stream, source, node };
      this.resampler = createResampler(ctx.sampleRate);
      this.framer.reset();
      this.gate.reset();
      this.setState('on', null);
    } catch (error) {
      if (stream !== null) stopTracks(stream);
      if (attempt !== this.attempt || this.disposed) return;
      this.setState('off', micProblem(error));
    }
  }

  private stopMic(problem: MicProblem | null): void {
    this.attempt += 1;
    const microphone = this.microphone;
    this.microphone = null;
    if (microphone !== null) {
      microphone.node.port.onmessage = null;
      microphone.source.disconnect();
      microphone.node.disconnect();
      stopTracks(microphone.stream);
    }
    this.resampler = null;
    this.framer.reset();
    this.gate.reset();
    this.setState('off', problem);
  }

  private capture(input: Float32Array): void {
    if (this.resampler === null) return;
    // Voices of others playing right now: their echo in the speakers must not open the gate.
    const ducked = this.voices.size > 0 && this.speaking().size > 0;
    for (const frame of this.framer.push(this.resampler.push(input))) {
      for (const out of this.gate.push(frame, ducked)) {
        for (const listener of this.frameListeners) listener(out);
      }
    }
  }

  private setState(mic: MicState, problem: MicProblem | null): void {
    this.micState = mic;
    for (const listener of this.micListeners) listener(mic, problem);
  }

  // ───────────────────────────── audio graph ─────────────────────────────

  private context(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx !== null) return this.ctx;
    const Ctor = findContextCtor();
    if (Ctor === null) return null;
    let ctx: AudioContext;
    try {
      ctx = new Ctor({ latencyHint: 'interactive' });
    } catch {
      return null;
    }
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    limiter.connect(ctx.destination);
    this.ctx = ctx;
    this.limiter = limiter;
    this.bus = this.newBus(ctx, limiter);
    return ctx;
  }

  private newBus(ctx: AudioContext, limiter: DynamicsCompressorNode): GainNode {
    const bus = ctx.createGain();
    bus.gain.value = this.volume;
    bus.connect(limiter);
    return bus;
  }

  private loadWorklet(ctx: AudioContext): Promise<void> {
    if (this.workletLoaded !== null) return this.workletLoaded;
    const url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'text/javascript' }));
    const loaded = ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    // A failed load may be tried again at the next press.
    loaded.catch(() => {
      if (this.workletLoaded === loaded) this.workletLoaded = null;
    });
    this.workletLoaded = loaded;
    return loaded;
  }
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

/** Creates the voice chat of online play (see VoiceChat in contracts.ts). */
export function createVoiceChat(): VoiceChat {
  return new WebVoiceChat();
}
