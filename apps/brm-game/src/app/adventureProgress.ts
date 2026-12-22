/**
 * How far the adventure has gone on this computer: the worlds unlocked, so that a
 * new adventure may start from any of them. The first world is always open; clearing
 * the last map of a world opens the next one. Kept in the same storage as the
 * settings, and treated the same way: anything odd found there means one world
 * open, and a storage that throws only costs the persistence. The progress kept
 * when the adventure had fewer worlds - nine before the mine, which came in sixth, eight before
 * the snowy mountain, which came in fifth, seven before the vampire's castle, which came in seventh, six before the
 * haunted villa and five before Napoli, each of which came in second - is read once,
 * with the worlds after the new ones moved up.
 */
import { MAPS_PER_WORLD, WORLD_COUNT } from '../sim/adventure';
import type { SettingsStorage } from './settings';

/** Bump the suffix when the stored shape or the order of the worlds changes incompatibly. */
export const PROGRESS_STORAGE_KEY = 'miccia-corta.adventure.v6';

/** The progress of the nine worlds: zombies, ghosts, Pulcinella, slimes, snowmen, mummies, aliens, vampires, robots. */
export const NINE_WORLDS_STORAGE_KEY = 'miccia-corta.adventure.v5';
/** The progress of the eight worlds: zombies, ghosts, Pulcinella, slimes, mummies, aliens, vampires, robots. */
export const EIGHT_WORLDS_STORAGE_KEY = 'miccia-corta.adventure.v4';
/** The progress of the seven worlds: zombies, ghosts, Pulcinella, slimes, mummies, aliens, robots. */
export const SEVEN_WORLDS_STORAGE_KEY = 'miccia-corta.adventure.v3';
/** The progress of the six worlds: zombies, Pulcinella, slimes, mummies, aliens, robots. */
export const SIX_WORLDS_STORAGE_KEY = 'miccia-corta.adventure.v2';
/** The progress of the five worlds: zombies, slimes, mummies, aliens, robots. */
export const FIVE_WORLDS_STORAGE_KEY = 'miccia-corta.adventure.v1';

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
    const text = storage.getItem(PROGRESS_STORAGE_KEY);
    if (text !== null) return parseProgress(text);
    return movedUp(loadNineWorlds(storage), MINE_WORLD, 1);
  } catch {
    return NO_PROGRESS;
  }
}

/** The mine came in sixth, when there were nine worlds. */
const MINE_WORLD = 6;
/** The snowy mountain came in fifth, when there were eight. */
const MOUNTAIN_WORLD = 5;
/** The vampire's castle came in seventh, when there were seven. */
const CASTLE_WORLD = 7;

/** The progress in the nine worlds there were before the mine, moved up from the older ones when there is none. */
function loadNineWorlds(storage: SettingsStorage): AdventureProgress {
  const nine = storage.getItem(NINE_WORLDS_STORAGE_KEY);
  if (nine !== null) return parseProgress(nine);
  return movedUp(loadEightWorlds(storage), MOUNTAIN_WORLD, 1);
}

/** The progress in the eight worlds there were before the mountain, moved up from the older ones when there is none. */
function loadEightWorlds(storage: SettingsStorage): AdventureProgress {
  const eight = storage.getItem(EIGHT_WORLDS_STORAGE_KEY);
  if (eight !== null) return parseProgress(eight);
  return movedUp(loadSevenWorlds(storage), CASTLE_WORLD, 1);
}

/** The progress in the seven worlds there were before the castle, moved up from the older ones when there is none. */
function loadSevenWorlds(storage: SettingsStorage): AdventureProgress {
  const seven = storage.getItem(SEVEN_WORLDS_STORAGE_KEY);
  if (seven !== null) return parseProgress(seven);
  const six = storage.getItem(SIX_WORLDS_STORAGE_KEY);
  if (six !== null) return movedUp(parseProgress(six), 2, 1);
  return movedUp(parseProgress(storage.getItem(FIVE_WORLDS_STORAGE_KEY)), 2, 2);
}

/**
 * An old progress once `added` new worlds have come in as the `first`-th (from 1) and
 * the ones after it: whoever had opened the world that was there has them too.
 */
export function movedUp(progress: AdventureProgress, first: number, added: number): AdventureProgress {
  if (progress.worlds < first) return progress;
  return { worlds: Math.min(WORLD_COUNT, progress.worlds + added), completed: progress.completed };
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
