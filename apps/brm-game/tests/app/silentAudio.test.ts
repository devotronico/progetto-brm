import { describe, expect, it, vi } from 'vitest';
import type { AudioManager } from '../../src/contracts';
import { createSilentAudio, shieldAudio } from '../../src/app/silentAudio';

function recordingAudio(failOn: keyof AudioManager | null = null) {
  const calls: string[] = [];
  const method =
    (name: keyof AudioManager) =>
    (...args: unknown[]): void => {
      calls.push(`${name}${args.length > 0 ? `:${JSON.stringify(args[0])}` : ''}`);
      if (name === failOn) throw new Error(`${name} rotto`);
    };
  const audio: AudioManager = {
    unlock: method('unlock'),
    setVolumes: method('setVolumes'),
    playMusic: method('playMusic'),
    play: method('play'),
    handleGameEvents: method('handleGameEvents'),
    setPaused: method('setPaused'),
    dispose: method('dispose'),
  };
  return { audio, calls };
}

describe('createSilentAudio', () => {
  it('accepts every call and does nothing', () => {
    const audio = createSilentAudio();
    expect(() => {
      audio.unlock();
      audio.play('go');
      audio.playMusic('battle');
      audio.dispose();
    }).not.toThrow();
  });
});

describe('shieldAudio', () => {
  it('passes every call through while the manager works', () => {
    const { audio, calls } = recordingAudio();
    const onFailure = vi.fn();
    const shielded = shieldAudio(audio, onFailure);
    shielded.unlock();
    shielded.setVolumes({ master: 1, music: 0.5, sfx: 0 });
    shielded.playMusic('menu');
    shielded.play('uiMove');
    shielded.setPaused(true);
    shielded.dispose();
    expect(calls).toEqual([
      'unlock',
      'setVolumes:{"master":1,"music":0.5,"sfx":0}',
      'playMusic:"menu"',
      'play:"uiMove"',
      'setPaused:true',
      'dispose',
    ]);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('never lets an error out, reports the first one and goes silent', () => {
    const { audio, calls } = recordingAudio('unlock');
    const onFailure = vi.fn();
    const shielded = shieldAudio(audio, onFailure);
    expect(() => shielded.unlock()).not.toThrow();
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(String(onFailure.mock.calls[0]![0])).toContain('unlock rotto');
    // The broken manager was released, and hears nothing more.
    expect(calls).toEqual(['unlock', 'dispose']);
    shielded.play('go');
    shielded.unlock();
    shielded.dispose();
    expect(calls).toEqual(['unlock', 'dispose']);
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it('survives a manager that cannot even be disposed', () => {
    const { audio } = recordingAudio('dispose');
    const shielded = shieldAudio(audio, () => undefined);
    expect(() => shielded.dispose()).not.toThrow();
    expect(() => shielded.play('go')).not.toThrow();
  });
});
