/**
 * How far the adventure has gone on this computer: the worlds unlocked, so that a
 * new adventure may start from any of them. The first world is always open; clearing
 * the last map of a world opens the next one. Kept in the same storage as the
 * settings, and treated the same way: anything odd found there means one world
 * open, and a storage that throws only costs the persistence.
 */
import { MAPS_PER_WORLD, WORLD_COUNT } from '../sim/adventure';
import type { SettingsStorage } from './settings';

/** Bump the suffix when the stored shape changes incompatibly. */
export const PROGRESS_STORAGE_KEY = 'miccia-corta.adventure.v1';

export interface AdventureProgress {
  /** Worlds that may be chosen as the start (1 … WORLD_COUNT). */
  readonly worlds: number;
  /** The whole adventure has been won at least once. */
  readonly completed: boolean;
}

export const NO_PROGRESS: AdventureProgress = { worlds: 1, completed: false };

/** Progress from its stored JSON text; none when it is missing or malformed. */
export function parseProgress(text: string | null): AdventureProgress {
  if (text === null) return NO_PROGRESS;
  try {
    const stored: unknown = JSON.parse(text);
    if (typeof stored !== 'object' || stored === null) return NO_PROGRESS;
    const { worlds, completed } = stored as { worlds?: unknown; completed?: unknown };
    if (typeof worlds !== 'number' || !Number.isInteger(worlds)) return NO_PROGRESS;
    return { worlds: Math.min(WORLD_COUNT, Math.max(1, worlds)), completed: completed === true };
  } catch {
    return NO_PROGRESS;
  }
}

export function loadProgress(storage: SettingsStorage | null): AdventureProgress {
  if (storage === null) return NO_PROGRESS;
  try {
    return parseProgress(storage.getItem(PROGRESS_STORAGE_KEY));
  } catch {
    return NO_PROGRESS;
  }
}

/** Returns false when the progress could not be stored (it still counts for this session). */
export function saveProgress(storage: SettingsStorage | null, progress: AdventureProgress): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

/**
 * The progress once stage `stage` (adventure.ts) is cleared: the last map of a world opens the
 * next one, the last map of the last world completes the adventure. Never goes back.
 */
export function clearStage(progress: AdventureProgress, stage: number): AdventureProgress {
  if ((stage + 1) % MAPS_PER_WORLD !== 0) return progress;
  const world = Math.floor(stage / MAPS_PER_WORLD);
  const worlds = Math.min(WORLD_COUNT, Math.max(progress.worlds, world + 2));
  const completed = progress.completed || world >= WORLD_COUNT - 1;
  return worlds === progress.worlds && completed === progress.completed ? progress : { worlds, completed };
}
