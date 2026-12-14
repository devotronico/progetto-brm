/**
 * Development stand-in for the audio manager: silent, but every call is recorded
 * on `window.__audioLog` so that flow scripts can assert on what would be heard.
 */
import type { AudioManager, AudioVolumes, MusicTrack, SoundName } from '../../src/contracts';
import type { GameEventType } from '../../src/sim/types';

export type AudioLogEntry =
  | { type: 'unlock' }
  | { type: 'volumes'; volumes: AudioVolumes }
  | { type: 'music'; track: MusicTrack | null }
  | { type: 'play'; sound: SoundName }
  /** A tick that produced events (empty ticks are not logged). */
  | { type: 'events'; tick: number; events: GameEventType[] }
  | { type: 'paused'; paused: boolean }
  | { type: 'dispose' };

declare global {
  interface Window {
    __audioLog?: AudioLogEntry[];
  }
}

export function createLogAudio(): AudioManager {
  const log = (window.__audioLog ??= []);
  return {
    unlock: () => void log.push({ type: 'unlock' }),
    setVolumes: (volumes) => void log.push({ type: 'volumes', volumes: { ...volumes } }),
    playMusic: (track) => void log.push({ type: 'music', track }),
    play: (sound) => void log.push({ type: 'play', sound }),
    handleGameEvents(events, state): void {
      if (events.length > 0) log.push({ type: 'events', tick: state.tick, events: events.map((event) => event.type) });
    },
    setPaused: (paused) => void log.push({ type: 'paused', paused }),
    dispose: () => void log.push({ type: 'dispose' }),
  };
}
