import type { MenuAction } from '../../contracts';
import { T } from '../strings';
import { h } from './dom';
import { createFocusGroup, type UiFeedback } from './focusGroup';
import { button, garland, logo } from './widgets';

export interface MenuScreenOptions {
  readonly feedback: UiFeedback;
  onPlay(): void;
  /** "Avventura": the lobby, set for the adventure. */
  onAdventure(): void;
  onOnline(): void;
  onMaps(): void;
  onHowto(): void;
  onSettings(): void;
  onBack(): void;
}

export interface MenuScreen {
  readonly el: HTMLElement;
  handle(action: MenuAction): void;
  /** Puts the cursor back on the first entry. */
  reset(): void;
}

/** The main menu: Gioca / Avventura / Gioca online / Editor di mappe / Come si gioca / Impostazioni. */
export function createMenuScreen(options: MenuScreenOptions): MenuScreen {
  const play = button(T.menu.play, 'primary');
  const adventure = button(T.menu.adventure);
  const online = button(T.menu.online);
  const maps = button(T.menu.maps);
  const howto = button(T.menu.howto);
  const settings = button(T.menu.settings);

  const group = createFocusGroup({
    orientation: 'vertical',
    feedback: options.feedback,
    onBack: options.onBack,
    items: [
      { el: play, activate: options.onPlay },
      { el: adventure, activate: options.onAdventure },
      { el: online, activate: options.onOnline },
      { el: maps, activate: options.onMaps },
      { el: howto, activate: options.onHowto },
      { el: settings, activate: options.onSettings },
    ],
  });

  const el = h(
    'section',
    { class: 'mc-screen mc-menu', hidden: true },
    h(
      'div',
      { class: 'mc-menu__board' },
      garland('mc-garland--board'),
      logo('compact'),
      h('nav', { class: 'mc-menu__list' }, play, adventure, online, maps, howto, settings),
      h('p', { class: 'mc-hint' }, T.menu.hint),
    ),
  );

  return {
    el,
    handle: (action) => group.handle(action),
    reset: () => group.reset(0),
  };
}
