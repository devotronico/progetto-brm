/**
 * Player settings: defaults, validation and storage. Whatever is found in the
 * storage is treated as untrusted - a corrupt or outdated entry falls back to
 * the defaults field by field, and a storage that throws (private mode, quota)
 * only costs the persistence.
 */
import type { AudioVolumes, GraphicsQuality } from '../contracts';

export interface Settings {
  /** Volumes are percentages: 0 … 100 in steps of VOLUME_STEP. */
  readonly masterVolume: number;
  readonly musicVolume: number;
  readonly sfxVolume: number;
  /** The voices of the other computers in an online room. */
  readonly voiceVolume: number;
  readonly quality: GraphicsQuality;
  readonly screenShake: boolean;
}

export type VolumeKey = 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'voiceVolume';

export const VOLUME_STEP = 10;
export const VOLUME_MAX = 100;
export const QUALITY_LEVELS: readonly GraphicsQuality[] = ['low', 'medium', 'high'];

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 80,
  musicVolume: 60,
  sfxVolume: 90,
  voiceVolume: 100,
  quality: 'high',
  screenShake: true,
};

/** Bump the suffix when the stored shape changes incompatibly. */
export const SETTINGS_STORAGE_KEY = 'miccia-corta.settings.v1';
const SETTINGS_VERSION = 1;

/** The part of the Web Storage API the settings use. */
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function sanitizeVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const stepped = Math.round(value / VOLUME_STEP) * VOLUME_STEP;
  return Math.min(VOLUME_MAX, Math.max(0, stepped));
}

function sanitizeQuality(value: unknown, fallback: GraphicsQuality): GraphicsQuality {
  return QUALITY_LEVELS.find((level) => level === value) ?? fallback;
}

/** Valid settings out of anything: unknown or broken fields take their default. */
export function sanitizeSettings(raw: unknown): Settings {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SETTINGS;
  const fields = raw as Readonly<Record<string, unknown>>;
  return {
    masterVolume: sanitizeVolume(fields.masterVolume, DEFAULT_SETTINGS.masterVolume),
    musicVolume: sanitizeVolume(fields.musicVolume, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: sanitizeVolume(fields.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    voiceVolume: sanitizeVolume(fields.voiceVolume, DEFAULT_SETTINGS.voiceVolume),
    quality: sanitizeQuality(fields.quality, DEFAULT_SETTINGS.quality),
    screenShake: typeof fields.screenShake === 'boolean' ? fields.screenShake : DEFAULT_SETTINGS.screenShake,
  };
}

/** Settings from their stored JSON text; the defaults when it is missing, malformed or from another version. */
export function parseSettings(text: string | null): Settings {
  if (text === null) return DEFAULT_SETTINGS;
  try {
    const stored: unknown = JSON.parse(text);
    if (typeof stored !== 'object' || stored === null) return DEFAULT_SETTINGS;
    if ((stored as { version?: unknown }).version !== SETTINGS_VERSION) return DEFAULT_SETTINGS;
    return sanitizeSettings(stored);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function serializeSettings(settings: Settings): string {
  return JSON.stringify({ version: SETTINGS_VERSION, ...settings });
}

export function loadSettings(storage: SettingsStorage | null): Settings {
  if (storage === null) return DEFAULT_SETTINGS;
  try {
    return parseSettings(storage.getItem(SETTINGS_STORAGE_KEY));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Returns false when the settings could not be stored (they still apply to this session). */
export function saveSettings(storage: SettingsStorage | null, settings: Settings): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, serializeSettings(settings));
    return true;
  } catch {
    return false;
  }
}

/** One step up or down, kept inside 0 … 100. */
export function stepVolume(value: number, delta: -1 | 1): number {
  return Math.min(VOLUME_MAX, Math.max(0, value + delta * VOLUME_STEP));
}

/** The next quality level that way; stops at the ends. */
export function stepQuality(quality: GraphicsQuality, delta: -1 | 1): GraphicsQuality {
  const at = QUALITY_LEVELS.indexOf(quality);
  return QUALITY_LEVELS[Math.min(QUALITY_LEVELS.length - 1, Math.max(0, at + delta))] ?? quality;
}

/** The volume of the voices as the voice chat wants it (0 … 1): under the general volume, like the rest. */
export function voiceVolume(settings: Settings): number {
  return (settings.masterVolume / VOLUME_MAX) * (settings.voiceVolume / VOLUME_MAX);
}

/** The volumes as the audio manager wants them (0 … 1). */
export function audioVolumes(settings: Settings): AudioVolumes {
  return {
    master: settings.masterVolume / VOLUME_MAX,
    music: settings.musicVolume / VOLUME_MAX,
    sfx: settings.sfxVolume / VOLUME_MAX,
  };
}
