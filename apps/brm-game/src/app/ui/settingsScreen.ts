import type { MenuAction } from '../../contracts';
import {
  DEFAULT_SETTINGS,
  VOLUME_MAX,
  VOLUME_STEP,
  QUALITY_LEVELS,
  stepQuality,
  stepVolume,
  type Settings,
  type VolumeKey,
} from '../settings';
import { T } from '../strings';
import { h, setText, setVisible } from './dom';
import { createFocusGroup, type FocusItem, type UiFeedback } from './focusGroup';
import { button, garland, valueRow, type ValueRow } from './widgets';

export interface SettingsScreenOptions {
  readonly feedback: UiFeedback;
  /** Called with the complete new settings after every change: apply and store them. */
  onChange(settings: Settings): void;
  /** Asks the browser to enter or leave full screen; the answer comes back through setFullscreen(). */
  onToggleFullscreen(): void;
  /** The default settings are back (onChange has already had them, if anything differed): tell the player. */
  onReset(): void;
  onBack(): void;
}

export interface SettingsScreen {
  readonly el: HTMLElement;
  handle(action: MenuAction): void;
  /** Shows these values and puts the cursor on the first row. */
  open(settings: Settings): void;
  /** Reflects the real full-screen state; an unsupported row is greyed out. */
  setFullscreen(active: boolean, supported: boolean): void;
  /** A line under the rows (the browser refused full screen), or null to clear it. */
  setNotice(text: string | null): void;
}

const VOLUME_ROWS: readonly { key: VolumeKey; label: string }[] = [
  { key: 'masterVolume', label: T.settings.master },
  { key: 'musicVolume', label: T.settings.music },
  { key: 'sfxVolume', label: T.settings.sfx },
  { key: 'voiceVolume', label: T.settings.voices },
];

const yesNo = (value: boolean): string => (value ? T.common.yes : T.common.no);

export function createSettingsScreen(options: SettingsScreenOptions): SettingsScreen {
  let settings: Settings | null = null;
  let fullscreen = { active: false, supported: true };

  function change(patch: Partial<Settings>): boolean {
    if (settings === null) return false;
    const next: Settings = { ...settings, ...patch };
    const changed = (Object.keys(patch) as (keyof Settings)[]).some((key) => next[key] !== settings?.[key]);
    if (!changed) return false;
    settings = next;
    paint();
    options.onChange(next);
    return true;
  }

  const adjustVolume = (key: VolumeKey, delta: -1 | 1): boolean =>
    settings !== null && change({ [key]: stepVolume(settings[key], delta) });
  const adjustQuality = (delta: -1 | 1): boolean =>
    settings !== null && change({ quality: stepQuality(settings.quality, delta) });
  const toggleShake = (): boolean => settings !== null && change({ screenShake: !settings.screenShake });

  /** Everything that is stored goes back to its default; full screen is not, and stays as it is. */
  const reset = (): void => {
    change(DEFAULT_SETTINGS);
    options.onReset();
  };

  /** Mouse arrows report through the same feedback as the cursor. */
  const audible = (changed: boolean): void => {
    if (changed) options.feedback.move();
  };

  const volumes: { key: VolumeKey; row: ValueRow }[] = VOLUME_ROWS.map(({ key, label }) => ({
    key,
    row: valueRow(label, (delta) => audible(adjustVolume(key, delta)), { meter: VOLUME_MAX / VOLUME_STEP }),
  }));
  const quality = valueRow(T.settings.quality, (delta) => audible(adjustQuality(delta)));
  const shake = valueRow(T.settings.screenShake, () => audible(toggleShake()));
  const full = valueRow(T.settings.fullscreen, () => options.onToggleFullscreen());
  const defaults = button(T.settings.reset);
  const back = button(T.common.back);
  const notice = h('p', { class: 'mc-settings__notice', hidden: true });

  /** The two buttons share a line: left / right go from one to the other, like up / down. */
  const focusOn = (target: HTMLElement): boolean => {
    group.reset(items.findIndex((item) => item.el === target));
    return true;
  };

  const items: FocusItem[] = [
    ...volumes.map(({ key, row }): FocusItem => ({ el: row.el, adjust: (delta) => adjustVolume(key, delta) })),
    { el: quality.el, adjust: adjustQuality },
    { el: shake.el, adjust: toggleShake, activate: toggleShake },
    {
      el: full.el,
      enabled: () => fullscreen.supported,
      adjust: () => {
        options.onToggleFullscreen();
        return true;
      },
      activate: options.onToggleFullscreen,
    },
    { el: defaults, activate: reset, adjust: (delta) => delta > 0 && focusOn(back) },
    { el: back, activate: options.onBack, adjust: (delta) => delta < 0 && focusOn(defaults) },
  ];
  const group = createFocusGroup({
    items,
    orientation: 'vertical',
    feedback: options.feedback,
    onBack: options.onBack,
  });

  function paint(): void {
    if (settings === null) return;
    for (const { key, row } of volumes) {
      const value = settings[key];
      row.setValue(String(value));
      row.setLevel(value / VOLUME_MAX);
      row.setArrows(value > 0, value < VOLUME_MAX);
    }
    const level = QUALITY_LEVELS.indexOf(settings.quality);
    quality.setValue(T.quality[settings.quality]);
    quality.setArrows(level > 0, level < QUALITY_LEVELS.length - 1);
    shake.setValue(yesNo(settings.screenShake));
    shake.setArrows(true, true);
    full.setValue(yesNo(fullscreen.active));
    full.setArrows(fullscreen.supported, fullscreen.supported);
  }

  const el = h(
    'section',
    { class: 'mc-screen mc-settings', hidden: true },
    h(
      'div',
      { class: 'mc-sheet mc-settings__sheet' },
      garland('mc-garland--sheet'),
      h('h2', { class: 'mc-heading' }, T.settings.title),
      h('div', { class: 'mc-rows' }, ...volumes.map(({ row }) => row.el), quality.el, shake.el, full.el),
      notice,
      h(
        'div',
        { class: 'mc-sheet__foot' },
        h('div', { class: 'mc-button-row' }, defaults, back),
        h('p', { class: 'mc-hint mc-hint--ink' }, T.settings.hint),
      ),
    ),
  );

  return {
    el,
    handle: (action) => group.handle(action),
    open(current: Settings): void {
      settings = current;
      setVisible(notice, false);
      paint();
      group.reset(0);
    },
    setFullscreen(active: boolean, supported: boolean): void {
      fullscreen = { active, supported };
      paint();
      group.refresh();
    },
    setNotice(text: string | null): void {
      setText(notice, text ?? '');
      setVisible(notice, text !== null);
    },
  };
}
