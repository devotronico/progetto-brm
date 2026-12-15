import type { MicProblem, MicState, VoiceChat } from '../contracts';

/** Stand-in used when the voice chat cannot be created: no microphone, no voices, and the game goes on. */
export function createSilentVoice(): VoiceChat {
  const nothing = (): void => undefined;
  return {
    unavailable: 'unsupported',
    mic: 'off',
    transmitting: false,
    unlock: nothing,
    setMic: nothing,
    onMicChange: () => nothing,
    onFrame: () => nothing,
    play: nothing,
    speaking: () => new Set(),
    setVolume: nothing,
    clear: nothing,
    dispose: nothing,
  };
}

/**
 * The voice chat behind a shield, as the audio (silentAudio.ts): the voices are never worth
 * a broken key handler or a broken frame. The first call that throws turns them off for the
 * rest of the session - the microphone included, as far as it can still be released - and
 * `onFailure` hears about it once. The microphone then reads as off, and as 'failed'.
 */
export function shieldVoice(voice: VoiceChat, onFailure: (error: unknown) => void): VoiceChat {
  let broken = false;

  function fail(error: unknown): void {
    broken = true;
    onFailure(error);
    try {
      voice.dispose();
    } catch {
      // Broken already: nothing more to release.
    }
  }

  function attempt<T>(call: () => T, fallback: T): T {
    if (broken) return fallback;
    try {
      return call();
    } catch (error) {
      fail(error);
      return fallback;
    }
  }

  const nothing = (): void => undefined;
  const none: ReadonlySet<string> = new Set();

  return {
    get unavailable(): MicProblem | null {
      return attempt<MicProblem | null>(() => voice.unavailable, 'failed');
    },
    get mic(): MicState {
      return attempt<MicState>(() => voice.mic, 'off');
    },
    get transmitting(): boolean {
      return attempt(() => voice.transmitting, false);
    },
    unlock: () => attempt(() => voice.unlock(), undefined),
    setMic: (on) => attempt(() => voice.setMic(on), undefined),
    onMicChange: (listener) => attempt(() => voice.onMicChange(listener), nothing),
    onFrame: (listener) => attempt(() => voice.onFrame(listener), nothing),
    play: (from, frame) => attempt(() => voice.play(from, frame), undefined),
    speaking: () => attempt(() => voice.speaking(), none),
    setVolume: (volume) => attempt(() => voice.setVolume(volume), undefined),
    clear: () => attempt(() => voice.clear(), undefined),
    dispose(): void {
      attempt(() => voice.dispose(), undefined);
      broken = true;
    },
  };
}
