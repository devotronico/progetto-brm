/**
 * The custom maps saved in this browser. Like the settings, whatever is found in
 * the storage is untrusted: a map that does not read back (customMaps.ts,
 * readCustomMap) is dropped on its own, and a storage that throws only costs the
 * persistence - the maps stay for the session.
 */
import { CUSTOM_MAP_PREFIX, mapIssue, readCustomMap } from '../sim/customMaps';
import type { ArenaDef } from '../sim/types';
import type { SettingsStorage } from './settings';

/** Bump the suffix when the stored shape changes incompatibly. */
export const MAPS_STORAGE_KEY = 'miccia-corta.maps.v1';
const MAPS_VERSION = 1;

/** How many maps a browser keeps. */
export const MAX_SAVED_MAPS = 20;

/** The maps out of their stored JSON text, in the order they were first saved; [] when missing or malformed. */
export function parseMaps(text: string | null): ArenaDef[] {
  if (text === null) return [];
  try {
    const stored: unknown = JSON.parse(text);
    if (typeof stored !== 'object' || stored === null) return [];
    const { version, maps } = stored as { version?: unknown; maps?: unknown };
    if (version !== MAPS_VERSION || !Array.isArray(maps)) return [];
    const seen = new Set<string>();
    const result: ArenaDef[] = [];
    for (const entry of maps) {
      const map = readCustomMap(entry);
      if (map === null || seen.has(map.id)) continue;
      seen.add(map.id);
      result.push(map);
      if (result.length >= MAX_SAVED_MAPS) break;
    }
    return result;
  } catch {
    return [];
  }
}

/** Only what makes the map: the blurb is written by the interface, pickups are kept only when used, enemies only when there are some. */
function storedForm(map: ArenaDef): object {
  const { id, name, theme, cols, rows, layout, crateDensity, spawnMode, lootMode, pickups, enemies } = map;
  return {
    id,
    name,
    theme,
    cols,
    rows,
    layout,
    crateDensity,
    spawnMode: spawnMode ?? 'manual',
    lootMode: lootMode ?? 'random',
    ...(lootMode === 'placed' ? { pickups: pickups ?? [] } : {}),
    ...(enemies !== undefined && enemies.length > 0 ? { enemies } : {}),
  };
}

export function serializeMaps(maps: readonly ArenaDef[]): string {
  return JSON.stringify({ version: MAPS_VERSION, maps: maps.map(storedForm) });
}

export function loadMaps(storage: SettingsStorage | null): ArenaDef[] {
  if (storage === null) return [];
  try {
    return parseMaps(storage.getItem(MAPS_STORAGE_KEY));
  } catch {
    return [];
  }
}

/** Returns false when the maps could not be stored (they still exist for this session). */
export function saveMaps(storage: SettingsStorage | null, maps: readonly ArenaDef[]): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(MAPS_STORAGE_KEY, serializeMaps(maps));
    return true;
  } catch {
    return false;
  }
}

/**
 * The map as it is saved and played: read back exactly as the storage and the relay
 * will read it, so that what is tried here is what the others get.
 */
export function finalizeMap(map: ArenaDef): ArenaDef | null {
  return readCustomMap(JSON.parse(JSON.stringify(storedForm(map))));
}

/** The list with this map in place of the one with its id, or at the end. */
export function putMap(maps: readonly ArenaDef[], map: ArenaDef): ArenaDef[] {
  const at = maps.findIndex((entry) => entry.id === map.id);
  return at < 0 ? [...maps, map] : maps.map((entry, index) => (index === at ? map : entry));
}

export function dropMap(maps: readonly ArenaDef[], id: string): ArenaDef[] {
  return maps.filter((entry) => entry.id !== id);
}

/** The maps that can be played right now: the ones offered in the lobby and in the online room. */
export function playableMaps(maps: readonly ArenaDef[]): ArenaDef[] {
  return maps.filter((map) => mapIssue(map) === null);
}

/** A new map id that none of `maps` has; `random` returns a float in [0, 1). */
export function newMapId(maps: readonly ArenaDef[], random: () => number = Math.random): string {
  for (let attempt = 0; ; attempt++) {
    // The attempt counts too: even a generator that keeps repeating itself ends up with a free id.
    const id = `${CUSTOM_MAP_PREFIX}${(Math.floor(random() * 36 ** 8) + attempt).toString(36).padStart(8, '0')}`;
    if (!maps.some((map) => map.id === id)) return id;
  }
}
