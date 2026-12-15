import { describe, expect, it, vi } from 'vitest';
import type { MicState, VoiceChat } from '../../src/contracts';
import { createSilentVoice, shieldVoice } from '../../src/app/silentVoice';

/** A voice chat that notes its calls; `failOn` throws. */
function recordingVoice(failOn: keyof VoiceChat | null = null) {
  const calls: string[] = [];
  let mic: MicState = 'off';
  const note = (name: keyof VoiceChat, detail = ''): void => {
    calls.push(`${name}${detail}`);
    if (name === failOn) throw new Error(`${name} rotto`);
  };
  const voice: VoiceChat = {
    unavailable: null,
    get mic(): MicState {
      note('mic');
      return mic;
    },
    transmitting: false,
    unlock: () => note('unlock'),
    setMic: (on) => {
      note('setMic', `:${on}`);
      mic = on ? 'on' : 'off';
    },
    onMicChange: () => {
      note('onMicChange');
      return () => undefined;
    },
    onFrame: () => {
      note('onFrame');
      return () => undefined;
    },
    play: (from) => note('play', `:${from}`),
    speaking: () => {
      note('speaking');
      return new Set(['p2']);
    },
    setVolume: (volume) => note('setVolume', `:${volume}`),
    clear: () => note('clear'),
    dispose: () => note('dispose'),
  };
  return { voice, calls };
}

describe('createSilentVoice', () => {
  it('has no microphone and hears nobody', () => {
    const voice = createSilentVoice();
    expect(voice.unavailable).toBe('unsupported');
    expect(voice.mic).toBe('off');
    expect(() => {
      voice.unlock();
      voice.setMic(true);
      voice.play('p2', new Float32Array(320));
      voice.onMicChange(() => undefined)();
      voice.dispose();
    }).not.toThrow();
    expect(voice.mic).toBe('off');
    expect(voice.speaking().size).toBe(0);
  });
});

describe('shieldVoice', () => {
  it('passes every call through while the voices work', () => {
    const { voice, calls } = recordingVoice();
    const onFailure = vi.fn();
    const shielded = shieldVoice(voice, onFailure);
    shielded.setMic(true);
    expect(shielded.mic).toBe('on');
    shielded.play('p2', new Float32Array(320));
    expect([...shielded.speaking()]).toEqual(['p2']);
    shielded.setVolume(0.5);
    shielded.dispose();
    expect(calls).toEqual(['setMic:true', 'mic', 'play:p2', 'speaking', 'setVolume:0.5', 'dispose']);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('never lets an error out, reports the first one and turns the voices off', () => {
    const { voice, calls } = recordingVoice('speaking');
    const onFailure = vi.fn();
    const shielded = shieldVoice(voice, onFailure);
    shielded.setMic(true);
    expect(shielded.speaking().size).toBe(0);
    expect(shielded.speaking().size).toBe(0);
    shielded.play('p2', new Float32Array(320));
    expect(onFailure).toHaveBeenCalledTimes(1);
    // Released as far as it could be; from now on the microphone reads as off, and as broken.
    expect(calls).toEqual(['setMic:true', 'speaking', 'dispose']);
    expect(shielded.mic).toBe('off');
    expect(shielded.unavailable).toBe('failed');
    expect(shielded.transmitting).toBe(false);
  });
});
