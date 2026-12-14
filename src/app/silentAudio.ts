import type { AudioManager } from '../contracts';

/** Stand-in used when the real audio manager cannot be created: the game simply plays without sound. */
export function createSilentAudio(): AudioManager {
  const nothing = (): void => undefined;
  return {
    unlock: nothing,
    setVolumes: nothing,
    playMusic: nothing,
    play: nothing,
    handleGameEvents: nothing,
    setPaused: nothing,
    dispose: nothing,
  };
}

/**
 * The audio manager behind a shield. Sound is never worth a broken key handler
 * or a broken frame: the first call that throws turns the game silent for the
 * rest of the session (the manager is disposed as far as it still can be), and
 * `onFailure` hears about it once.
 */
export function shieldAudio(audio: AudioManager, onFailure: (error: unknown) => void): AudioManager {
  let silent = false;

  function attempt(call: () => void): void {
    if (silent) return;
    try {
      call();
    } catch (error) {
      silent = true;
      onFailure(error);
      try {
        audio.dispose();
      } catch {
        // Broken already: nothing more to release.
      }
    }
  }

  return {
    unlock: () => attempt(() => audio.unlock()),
    setVolumes: (volumes) => attempt(() => audio.setVolumes(volumes)),
    playMusic: (track) => attempt(() => audio.playMusic(track)),
    play: (sound) => attempt(() => audio.play(sound)),
    handleGameEvents: (events, state) => attempt(() => audio.handleGameEvents(events, state)),
    setPaused: (paused) => attempt(() => audio.setPaused(paused)),
    dispose(): void {
      attempt(() => audio.dispose());
      silent = true;
    },
  };
}
