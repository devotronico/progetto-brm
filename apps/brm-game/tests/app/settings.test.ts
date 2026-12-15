import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  audioVolumes,
  loadSettings,
  parseSettings,
  sanitizeSettings,
  saveSettings,
  serializeSettings,
  stepQuality,
  stepVolume,
  voiceVolume,
  type Settings,
  type SettingsStorage,
} from '../../src/app/settings';

function memoryStorage(initial: Record<string, string> = {}): SettingsStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const custom: Settings = {
  masterVolume: 30,
  musicVolume: 0,
  sfxVolume: 100,
  voiceVolume: 50,
  quality: 'low',
  screenShake: false,
};

describe('defaults', () => {
  it('are valid settings', () => {
    expect(sanitizeSettings(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('sanitizeSettings', () => {
  it('keeps valid values', () => {
    expect(sanitizeSettings(custom)).toEqual(custom);
  });

  it('falls back to the defaults for anything that is not an object', () => {
    for (const raw of [null, undefined, 42, 'alto', true, []]) {
      expect(sanitizeSettings(raw)).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('repairs each broken field on its own', () => {
    const repaired = sanitizeSettings({ ...custom, musicVolume: 'forte', quality: 'ultra', screenShake: 1 });
    expect(repaired).toEqual({
      ...custom,
      musicVolume: DEFAULT_SETTINGS.musicVolume,
      quality: DEFAULT_SETTINGS.quality,
      screenShake: DEFAULT_SETTINGS.screenShake,
    });
  });

  it('brings volumes back into range and onto the steps', () => {
    expect(sanitizeSettings({ masterVolume: 250 }).masterVolume).toBe(100);
    expect(sanitizeSettings({ masterVolume: -40 }).masterVolume).toBe(0);
    expect(sanitizeSettings({ masterVolume: 47 }).masterVolume).toBe(50);
    expect(sanitizeSettings({ masterVolume: 44 }).masterVolume).toBe(40);
    expect(sanitizeSettings({ masterVolume: Number.NaN }).masterVolume).toBe(DEFAULT_SETTINGS.masterVolume);
    expect(sanitizeSettings({ masterVolume: Number.POSITIVE_INFINITY }).masterVolume).toBe(
      DEFAULT_SETTINGS.masterVolume,
    );
  });

  it('ignores unknown fields', () => {
    expect(sanitizeSettings({ ...custom, cheat: true })).toEqual(custom);
  });
});

describe('storage format', () => {
  it('round-trips', () => {
    expect(parseSettings(serializeSettings(custom))).toEqual(custom);
  });

  it('is versioned', () => {
    expect(SETTINGS_STORAGE_KEY).toMatch(/\.v\d+$/);
    expect(JSON.parse(serializeSettings(custom))).toMatchObject({ version: 1 });
  });

  it('survives a missing entry, malformed JSON and foreign data', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    for (const text of ['', '{', 'null', '42', '"ciao"', '[1,2,3]', '{"masterVolume":10}']) {
      expect(parseSettings(text)).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('does not trust data written by another version', () => {
    const other = JSON.stringify({ ...custom, version: 2 });
    expect(parseSettings(other)).toEqual(DEFAULT_SETTINGS);
  });

  it('repairs a stored entry with broken fields', () => {
    const stored = JSON.stringify({ version: 1, ...custom, sfxVolume: null });
    expect(parseSettings(stored)).toEqual({ ...custom, sfxVolume: DEFAULT_SETTINGS.sfxVolume });
  });
});

describe('loadSettings / saveSettings', () => {
  it('store under the versioned key and load back', () => {
    const storage = memoryStorage();
    expect(saveSettings(storage, custom)).toBe(true);
    expect(Object.keys(storage.data)).toEqual([SETTINGS_STORAGE_KEY]);
    expect(loadSettings(storage)).toEqual(custom);
  });

  it('give the defaults when nothing was stored', () => {
    expect(loadSettings(memoryStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it('give the defaults for corrupt storage', () => {
    expect(loadSettings(memoryStorage({ [SETTINGS_STORAGE_KEY]: '<html>' }))).toEqual(DEFAULT_SETTINGS);
  });

  it('work without any storage', () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(saveSettings(null, custom)).toBe(false);
  });

  it('tolerate a storage that throws', () => {
    const broken: SettingsStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(saveSettings(broken, custom)).toBe(false);
  });
});

describe('stepping values', () => {
  it('moves a volume by ten and stops at the ends', () => {
    expect(stepVolume(50, 1)).toBe(60);
    expect(stepVolume(50, -1)).toBe(40);
    expect(stepVolume(100, 1)).toBe(100);
    expect(stepVolume(0, -1)).toBe(0);
  });

  it('moves the quality through low, medium, high and stops at the ends', () => {
    expect(stepQuality('low', 1)).toBe('medium');
    expect(stepQuality('medium', 1)).toBe('high');
    expect(stepQuality('high', 1)).toBe('high');
    expect(stepQuality('medium', -1)).toBe('low');
    expect(stepQuality('low', -1)).toBe('low');
  });
});

describe('audioVolumes', () => {
  it('converts percentages to 0..1', () => {
    expect(audioVolumes(custom)).toEqual({ master: 0.3, music: 0, sfx: 1 });
  });
});

describe('voiceVolume', () => {
  it('puts the voices under the general volume', () => {
    expect(voiceVolume(custom)).toBeCloseTo(0.15);
    expect(voiceVolume({ ...custom, masterVolume: 100, voiceVolume: 100 })).toBe(1);
    expect(voiceVolume({ ...custom, voiceVolume: 0 })).toBe(0);
  });

  it('is there for settings stored before the voices existed', () => {
    const older = { version: 1, masterVolume: 30, musicVolume: 0, sfxVolume: 100, quality: 'low', screenShake: false };
    expect(parseSettings(JSON.stringify(older))).toEqual({
      ...custom,
      voiceVolume: DEFAULT_SETTINGS.voiceVolume,
    });
  });
});
