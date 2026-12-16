import { describe, expect, it } from 'vitest';
import { newMap, paintCell, setSpawnMode } from '../../src/app/mapEditor';
import {
  MAPS_STORAGE_KEY,
  MAX_SAVED_MAPS,
  dropMap,
  finalizeMap,
  loadMaps,
  newMapId,
  parseMaps,
  playableMaps,
  putMap,
  saveMaps,
  serializeMaps,
} from '../../src/app/mapStore';
import type { SettingsStorage } from '../../src/app/settings';
import { isCustomMapId } from '../../src/sim/customMaps';

function memoryStorage(): SettingsStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

const map = (id: string, name = 'Mappa') => newMap(id, name);

describe('saved maps', () => {
  it('round-trip through the storage', () => {
    const storage = memoryStorage();
    const maps = [map('mappa-a1'), setSpawnMode(map('mappa-b2', 'Due'), 'auto')];
    expect(saveMaps(storage, maps)).toBe(true);
    expect(storage.data.has(MAPS_STORAGE_KEY)).toBe(true);
    const loaded = loadMaps(storage);
    expect(loaded.map((m) => m.id)).toEqual(['mappa-a1', 'mappa-b2']);
    expect(loaded[1]!.spawnMode).toBe('auto');
  });

  it('drop broken entries and duplicates, and ignore other versions and garbage', () => {
    const good = JSON.parse(serializeMaps([map('mappa-a1')])) as { version: number; maps: unknown[] };
    const text = JSON.stringify({ ...good, maps: [...good.maps, { id: 'x' }, good.maps[0]] });
    expect(parseMaps(text).map((m) => m.id)).toEqual(['mappa-a1']);
    expect(parseMaps(JSON.stringify({ ...good, version: 9 }))).toEqual([]);
    expect(parseMaps('{')).toEqual([]);
    expect(parseMaps(null)).toEqual([]);
  });

  it('keep at most MAX_SAVED_MAPS', () => {
    const many = Array.from({ length: MAX_SAVED_MAPS + 3 }, (_, i) => map(`mappa-m${i}`));
    expect(parseMaps(serializeMaps(many))).toHaveLength(MAX_SAVED_MAPS);
  });

  it('cost only the persistence when the storage throws', () => {
    const broken: SettingsStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadMaps(broken)).toEqual([]);
    expect(saveMaps(broken, [map('mappa-a1')])).toBe(false);
    expect(saveMaps(null, [])).toBe(false);
  });

  it('are replaced by id, added at the end, and removed', () => {
    const a = map('mappa-a1');
    const b = map('mappa-b2');
    const renamed = { ...a, name: 'Nuovo' };
    expect(putMap([a, b], renamed).map((m) => m.name)).toEqual(['Nuovo', 'Mappa']);
    expect(putMap([a], b).map((m) => m.id)).toEqual(['mappa-a1', 'mappa-b2']);
    expect(dropMap([a, b], 'mappa-a1')).toEqual([b]);
  });

  it('are offered only when they can be played', () => {
    const boxed = paintCell(paintCell(map('mappa-a1'), 2, 1, 'wall'), 1, 2, 'wall');
    expect(playableMaps([boxed, map('mappa-b2')]).map((m) => m.id)).toEqual(['mappa-b2']);
  });

  it('are finalized as the others will read them: placed pickups only when used', () => {
    const draft = { ...map('mappa-a1'), pickups: [{ cx: 3, cy: 3, kind: 'kick' as const }] };
    expect(finalizeMap(draft)?.pickups).toBeUndefined();
    expect(finalizeMap({ ...draft, lootMode: 'placed' })?.pickups).toEqual(draft.pickups);
  });

  it('keep their zombies, and leave the list out when there are none', () => {
    const zombies = paintCell(map('mappa-a1'), 7, 5, 'zombie');
    expect(finalizeMap(zombies)?.enemies).toEqual([{ cx: 7, cy: 5, kind: 'zombie' }]);
    expect(parseMaps(serializeMaps([zombies]))[0]?.enemies).toEqual(zombies.enemies);
    expect(finalizeMap(paintCell(zombies, 7, 5, 'erase'))).not.toHaveProperty('enemies');
  });

  it('get fresh ids, even from a generator that repeats itself', () => {
    const first = newMapId([], () => 0.5);
    expect(isCustomMapId(first)).toBe(true);
    const second = newMapId([map(first)], () => 0.5);
    expect(second).not.toBe(first);
    expect(isCustomMapId(second)).toBe(true);
  });
});
