/** What the three pages of the direction share: fonts, styles, façade, crests, lamps. */
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/alegreya-sans/latin-800.css';
import '@fontsource/berkshire-swash/latin-400.css';
import '../../shared/base.css';
import './stile.css';

import { LAMPS } from './facciata';
import { crest, lampFrame, lightWhenSeen, type Shape } from './luci';
import { mountScene } from './scena';

/** Lamps in the colour an element carries (--enemy, --seat), every other one white. */
export function ownColors(element: Element, property: string): readonly string[] {
  const own = getComputedStyle(element).getPropertyValue(property).trim() || LAMPS.ambra;
  return [own, LAMPS.bianco];
}

export function frameAll(selector: string, shape: Shape, colors?: (element: HTMLElement) => readonly string[]): void {
  for (const element of document.querySelectorAll<HTMLElement>(selector)) {
    lampFrame(element, shape, colors ? { colors: colors(element) } : {});
  }
}

/** The nine worlds as nine arches, higher towards the middle: each one shows its piazza. */
export function mountRoute(picture: (world: number) => string): void {
  document.querySelectorAll<HTMLElement>('.route__stop').forEach((stop, i) => {
    const link = stop.querySelector('a');
    if (!link) return;
    const arch = document.createElement('span');
    arch.className = 'route__arco';
    arch.setAttribute('aria-hidden', 'true');
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.src = picture(i + 1);
    arch.append(image);
    link.prepend(arch);
    lampFrame(arch, 'portal', { colors: ownColors(stop, '--enemy'), gap: 15 });
  });
}

export function mountCommon(): void {
  document.querySelectorAll('.title').forEach((title) => title.before(crest()));
  document
    .querySelectorAll<HTMLElement>('.hero__actions .button--primary, .closing .button--primary')
    .forEach((button) => lampFrame(button, 'pill', { colors: [LAMPS.bianco, LAMPS.rosso], gap: 15 }));
  frameAll('.closing__body', 'arch');
  mountScene();
  lightWhenSeen();
}
