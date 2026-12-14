/**
 * A small stand-in for the Web Audio API: just enough of AudioContext for
 * src/audio. It records the graph that gets built and refuses what a browser
 * would refuse (non-finite values, exponential ramps to zero, negative times,
 * starting a source twice, stopping it before it started).
 *
 * The clock follows Date.now(), so vi.useFakeTimers() drives it together with
 * the music player's timers; `clockOffset` jumps it ahead to fake a stall.
 */
import { vi } from 'vitest';

function finite(value: number, what: string): number {
  if (!Number.isFinite(value)) throw new TypeError(`${what}: non-finite value ${value}`);
  return value;
}

function time(value: number, what: string): number {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${what}: bad time ${value}`);
  return value;
}

export class FakeParam {
  private current: number;
  /** Every value the parameter was asked to reach, in call order. */
  readonly targets: number[] = [];

  constructor(value: number) {
    this.current = value;
  }

  get value(): number {
    return this.current;
  }

  set value(value: number) {
    this.current = finite(value, 'AudioParam.value');
  }

  setValueAtTime(value: number, at: number): this {
    this.current = finite(value, 'setValueAtTime');
    time(at, 'setValueAtTime');
    this.targets.push(value);
    return this;
  }

  linearRampToValueAtTime(value: number, at: number): this {
    finite(value, 'linearRampToValueAtTime');
    time(at, 'linearRampToValueAtTime');
    this.targets.push(value);
    return this;
  }

  exponentialRampToValueAtTime(value: number, at: number): this {
    finite(value, 'exponentialRampToValueAtTime');
    if (value === 0) throw new RangeError('exponentialRampToValueAtTime: value 0');
    time(at, 'exponentialRampToValueAtTime');
    this.targets.push(value);
    return this;
  }

  setTargetAtTime(value: number, at: number, constant: number): this {
    finite(value, 'setTargetAtTime');
    time(at, 'setTargetAtTime');
    if (!Number.isFinite(constant) || constant < 0)
      throw new RangeError(`setTargetAtTime: bad time constant ${constant}`);
    this.targets.push(value);
    return this;
  }

  cancelScheduledValues(at: number): this {
    time(at, 'cancelScheduledValues');
    return this;
  }

  /** The value of the latest automation call (or the plain value). */
  get last(): number {
    return this.targets.length > 0 ? this.targets[this.targets.length - 1]! : this.current;
  }

  /** The highest value the parameter was ever asked to reach. */
  get peak(): number {
    return Math.max(this.current, ...this.targets);
  }
}

export type NodeKind = 'destination' | 'gain' | 'oscillator' | 'noise' | 'filter' | 'compressor' | 'panner';

export class FakeNode {
  readonly outputs: unknown[] = [];
  disconnected = false;

  constructor(
    readonly ctx: FakeAudioContext,
    readonly kind: NodeKind,
  ) {
    ctx.nodes.push(this);
  }

  connect<T>(target: T): T {
    if (this.ctx.state === 'closed') throw new Error('InvalidStateError: context closed');
    this.outputs.push(target);
    return target;
  }

  disconnect(): void {
    this.outputs.length = 0;
    this.disconnected = true;
  }
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'gain');
  }
}

export class FakeFilter extends FakeNode {
  type = 'lowpass';
  readonly frequency = new FakeParam(350);
  readonly Q = new FakeParam(1);
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'filter');
  }
}

export class FakePanner extends FakeNode {
  readonly pan = new FakeParam(0);
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'panner');
  }
}

export class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam(-24);
  readonly knee = new FakeParam(30);
  readonly ratio = new FakeParam(12);
  readonly attack = new FakeParam(0.003);
  readonly release = new FakeParam(0.25);
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'compressor');
  }
}

export class FakeSource extends FakeNode {
  startTime: number | null = null;
  stopTime: number | null = null;

  start(when = 0, offset = 0): void {
    if (this.startTime !== null) throw new Error('InvalidStateError: start() called twice');
    this.startTime = time(when, 'start');
    time(offset, 'start offset');
  }

  stop(when = 0): void {
    if (this.startTime === null) throw new Error('InvalidStateError: stop() before start()');
    this.stopTime = time(when, 'stop');
  }
}

export class FakeOscillator extends FakeSource {
  type = 'sine';
  readonly frequency = new FakeParam(440);
  readonly detune = new FakeParam(0);
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'oscillator');
  }
}

export class FakeBufferSource extends FakeSource {
  buffer: unknown = null;
  loop = false;
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'noise');
  }
}

export class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  /** State of the next context created. */
  static startState: 'running' | 'suspended' = 'running';
  /** Whether resume() of the next contexts fails (autoplay policy). */
  static refuseResume = false;

  state: 'running' | 'suspended' | 'closed';
  readonly sampleRate = 48000;
  readonly nodes: FakeNode[] = [];
  readonly destination: FakeNode;
  clockOffset = 0;
  resumeCalls = 0;
  closeCalls = 0;
  private readonly origin = Date.now();

  constructor(_options?: unknown) {
    FakeAudioContext.instances.push(this);
    this.state = FakeAudioContext.startState;
    this.destination = new FakeNode(this, 'destination');
  }

  get currentTime(): number {
    return (Date.now() - this.origin) / 1000 + this.clockOffset;
  }

  createGain(): FakeGain {
    return new FakeGain(this);
  }

  createOscillator(): FakeOscillator {
    return new FakeOscillator(this);
  }

  createBufferSource(): FakeBufferSource {
    return new FakeBufferSource(this);
  }

  createBiquadFilter(): FakeFilter {
    return new FakeFilter(this);
  }

  createStereoPanner(): FakePanner {
    return new FakePanner(this);
  }

  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor(this);
  }

  createBuffer(
    channels: number,
    length: number,
    sampleRate: number,
  ): { length: number; sampleRate: number; numberOfChannels: number; getChannelData(channel: number): Float32Array } {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { length, sampleRate, numberOfChannels: channels, getChannelData: (channel) => data[channel]! };
  }

  resume(): Promise<void> {
    this.resumeCalls += 1;
    if (FakeAudioContext.refuseResume) return Promise.reject(new Error('NotAllowedError: no user gesture'));
    if (this.state !== 'closed') this.state = 'running';
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closeCalls += 1;
    this.state = 'closed';
    return Promise.resolve();
  }

  /** Oscillators and noise sources created so far. */
  get sources(): FakeSource[] {
    return this.nodes.filter((node): node is FakeSource => node instanceof FakeSource);
  }

  gains(): FakeGain[] {
    return this.nodes.filter((node): node is FakeGain => node instanceof FakeGain);
  }

  /** The fixed part of the graph built by the audio manager. */
  buses(): { master: FakeGain; sfx: FakeGain; music: FakeGain; musicFilter: FakeFilter; limiter: FakeCompressor } {
    const limiter = this.nodes.find((node): node is FakeCompressor => node instanceof FakeCompressor);
    if (!limiter || !limiter.outputs.includes(this.destination)) throw new Error('no limiter on the destination');
    const master = this.gains().find((node) => node.outputs.includes(limiter));
    if (!master) throw new Error('no master gain');
    const musicFilter = this.nodes.find(
      (node): node is FakeFilter => node instanceof FakeFilter && node.outputs.includes(master),
    );
    if (!musicFilter) throw new Error('no music filter');
    const music = this.gains().find((node) => node.outputs.includes(musicFilter));
    const sfx = this.gains().find((node) => node !== master && node.outputs.includes(master));
    if (!music || !sfx) throw new Error('missing music or sfx bus');
    return { master, sfx, music, musicFilter, limiter };
  }
}

/** Installs the fake as the global AudioContext; undo with vi.unstubAllGlobals(). */
export function installFakeAudio(options: { startState?: 'running' | 'suspended'; refuseResume?: boolean } = {}): void {
  FakeAudioContext.instances = [];
  FakeAudioContext.startState = options.startState ?? 'running';
  FakeAudioContext.refuseResume = options.refuseResume ?? false;
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('webkitAudioContext', undefined);
}

/** The only context created so far. */
export function theContext(): FakeAudioContext {
  if (FakeAudioContext.instances.length !== 1)
    throw new Error(`expected one AudioContext, got ${FakeAudioContext.instances.length}`);
  return FakeAudioContext.instances[0]!;
}
