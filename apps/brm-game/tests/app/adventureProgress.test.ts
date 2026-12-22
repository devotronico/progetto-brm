import { describe, expect, it } from 'vitest';
import {
  EIGHT_WORLDS_STORAGE_KEY,
  FIVE_WORLDS_STORAGE_KEY,
  NINE_WORLDS_STORAGE_KEY,
  NO_PROGRESS,
  PROGRESS_STORAGE_KEY,
  SEVEN_WORLDS_STORAGE_KEY,
  SIX_WORLDS_STORAGE_KEY,
  clearStage,
  loadProgress,
  movedUp,
  parseProgress,
  saveProgress,
} from '../../src/app/adventureProgress';
import { ADVENTURE_STAGES, MAPS_PER_WORLD, WORLD_COUNT } from '../../src/sim/adventure';

function memoryStorage(): {
  items: Map<string, string>;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
} {
  const items = new Map<string, string>();
  return { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) };
}

describe('the progress of the adventure', () => {
  it('starts with the first world open', () => {
    expect(NO_PROGRESS).toEqual({ worlds: 1, completed: false });
    expect(parseProgress(null)).toEqual(NO_PROGRESS);
    expect(parseProgress('not json')).toEqual(NO_PROGRESS);
    expect(parseProgress('{"worlds":"three"}')).toEqual(NO_PROGRESS);
    expect(parseProgress('{"worlds":2.5}')).toEqual(NO_PROGRESS);
  });

  it('keeps what it finds within the worlds there are', () => {
    expect(parseProgress('{"worlds":3,"completed":false}')).toEqual({ worlds: 3, completed: false });
    expect(parseProgress('{"worlds":99,"completed":true}')).toEqual({ worlds: WORLD_COUNT, completed: true });
    expect(parseProgress('{"worlds":0}')).toEqual({ worlds: 1, completed: false });
  });

  it('opens the next world when the last map of one is cleared, and never goes back', () => {
    expect(clearStage(NO_PROGRESS, 0)).toBe(NO_PROGRESS);
    const two = clearStage(NO_PROGRESS, MAPS_PER_WORLD - 1);
    expect(two).toEqual({ worlds: 2, completed: false });
    expect(clearStage({ worlds: 4, completed: false }, MAPS_PER_WORLD - 1)).toEqual({ worlds: 4, completed: false });
    const done = clearStage({ worlds: WORLD_COUNT, completed: false }, ADVENTURE_STAGES - 1);
    expect(done).toEqual({ worlds: WORLD_COUNT, completed: true });
  });

  it('reads the progress of the nine, the eight, the seven, the six and the five worlds once, with the worlds that came in between open too', () => {
    expect(movedUp(NO_PROGRESS, 2, 1)).toBe(NO_PROGRESS);
    expect(movedUp({ worlds: 2, completed: false }, 2, 1)).toEqual({ worlds: 3, completed: false });
    expect(movedUp({ worlds: 6, completed: false }, 7, 1)).toEqual({ worlds: 6, completed: false });
    expect(movedUp({ worlds: 7, completed: true }, 7, 1)).toEqual({ worlds: 8, completed: true });
    expect(movedUp({ worlds: WORLD_COUNT, completed: true }, 2, 1)).toEqual({ worlds: WORLD_COUNT, completed: true });
    const storage = memoryStorage();
    // Zombies, slimes and mummies: Napoli, the villa, the mountain and the mine come in between.
    storage.setItem(FIVE_WORLDS_STORAGE_KEY, '{"worlds":3,"completed":false}');
    expect(loadProgress(storage)).toEqual({ worlds: 7, completed: false });
    // The six worlds are newer: zombies, Pulcinella and slimes, with the villa in between.
    storage.setItem(SIX_WORLDS_STORAGE_KEY, '{"worlds":3,"completed":false}');
    expect(loadProgress(storage)).toEqual({ worlds: 4, completed: false });
    // All six open: the mountain, the mine and the castle are open as well.
    storage.setItem(SIX_WORLDS_STORAGE_KEY, '{"worlds":6,"completed":true}');
    expect(loadProgress(storage)).toEqual({ worlds: 10, completed: true });
    // The seven worlds are newer still: the robots, seventh then, move up by three, the aliens by two.
    storage.setItem(SEVEN_WORLDS_STORAGE_KEY, '{"worlds":6,"completed":false}');
    expect(loadProgress(storage)).toEqual({ worlds: 8, completed: false });
    storage.setItem(SEVEN_WORLDS_STORAGE_KEY, '{"worlds":7,"completed":false}');
    expect(loadProgress(storage)).toEqual({ worlds: 10, completed: false });
    // The eight worlds are newer: whoever had reached the mummies, fifth then, has the mountain and the mine too.
    storage.setItem(EIGHT_WORLDS_STORAGE_KEY, '{"worlds":4,"completed":false}');
    expect(loadProgress(storage)).toEqual({ worlds: 4, completed: false });
    storage.setItem(EIGHT_WORLDS_STORAGE_KEY, '{"worlds":5,"completed":false}');
    expect(loadProgress(storage)).toEqual({ worlds: 7, completed: false });
    storage.setItem(EIGHT_WORLDS_STORAGE_KEY, '{"worlds":8,"completed":true}');
    expect(loadProgress(storage)).toEqual({ worlds: 10, completed: true });
    // The nine worlds are the newest: whoever had reached the mummies, sixth then, has the mine too.
    storage.setItem(NINE_WORLDS_STORAGE_KEY, '{"worlds":5,"completed":false}');
    expect(loadProgress(storage)).toEqual({ worlds: 5, completed: false });
    storage.setItem(NINE_WORLDS_STORAGE_KEY, '{"worlds":6,"completed":false}');
    expect(loadProgress(storage)).toEqual({ worlds: 7, completed: false });
    storage.setItem(NINE_WORLDS_STORAGE_KEY, '{"worlds":9,"completed":true}');
    expect(loadProgress(storage)).toEqual({ worlds: 10, completed: true });
    // Once saved under the new key, that one counts.
    saveProgress(storage, { worlds: 2, completed: false });
    expect(loadProgress(storage)).toEqual({ worlds: 2, completed: false });
  });

  it('is stored, and survives a storage that throws', () => {
    const storage = memoryStorage();
    expect(saveProgress(storage, { worlds: 3, completed: false })).toBe(true);
    expect(storage.items.has(PROGRESS_STORAGE_KEY)).toBe(true);
    expect(loadProgress(storage)).toEqual({ worlds: 3, completed: false });
    const broken = {
      getItem: (): string | null => {
        throw new Error('denied');
      },
      setItem: (): void => {
        throw new Error('full');
      },
    };
    expect(loadProgress(broken)).toEqual(NO_PROGRESS);
    expect(saveProgress(broken, NO_PROGRESS)).toBe(false);
    expect(loadProgress(null)).toEqual(NO_PROGRESS);
    expect(saveProgress(null, NO_PROGRESS)).toBe(false);
  });
});
