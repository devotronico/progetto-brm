import { describe, expect, it } from 'vitest';
import {
  NO_PROGRESS,
  PROGRESS_STORAGE_KEY,
  clearStage,
  loadProgress,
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
