import { T } from '../strings';
import { h } from './dom';
import { garland, logo } from './widgets';

export interface TitleScreen {
  readonly el: HTMLElement;
}

/** The opening poster: logo, tagline and the invitation to press something. */
export function createTitleScreen(onStart: () => void): TitleScreen {
  const el = h(
    'section',
    { class: 'mc-screen mc-title', hidden: true },
    garland('mc-garland--top'),
    h(
      'div',
      { class: 'mc-title__poster' },
      logo('hero'),
      h('p', { class: 'mc-title__tagline' }, T.title.tagline),
    ),
    h(
      'div',
      { class: 'mc-title__foot' },
      h('p', { class: 'mc-title__prompt' }, T.title.prompt),
      h('p', { class: 'mc-title__players' }, T.title.players),
    ),
  );
  el.addEventListener('click', onStart);
  return { el };
}
