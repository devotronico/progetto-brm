/** What the three pages of the direction share: fonts, styles, posters, titles, closing. */
import '@fontsource-variable/archivo/standard.css';
import '@fontsource/molle/400-italic.css';
import '../../shared/base.css';
import './stile.css';

import { fontsReady } from '../../shared/view';
import { pastePosters } from './affissione';
import { mountCast } from './cast';
import { fitTitles } from './titoli';

/** The bar's name set like the logo: one word wide, one narrow. */
function setBrand(): void {
  const brand = document.querySelector('.bar__brand');
  if (!brand) return;
  const [long = '', short = ''] = (brand.textContent ?? '').trim().split(' ');
  const word = document.createElement('span');
  word.className = 'corta';
  word.textContent = short;
  brand.replaceChildren(`${long} `, word);
}

/** Tabs to tear off under the closing poster. For the pointer only: the button above says it to everyone. */
function hangTabs(): void {
  const closing = document.querySelector<HTMLElement>('.closing');
  const link = closing?.querySelector<HTMLAnchorElement>('.button--primary');
  if (!closing || !link) return;
  const strip = document.createElement('div');
  strip.className = 'strappi';
  strip.setAttribute('aria-hidden', 'true');
  const address = new URL(link.href).host;
  for (let i = 0; i < 14; i++) {
    const tab = document.createElement('span');
    tab.className = 'strappi__uno';
    if (i === 4 || i === 10) tab.classList.add('is-gone');
    tab.textContent = address;
    tab.addEventListener('click', () => {
      tab.classList.add('is-torn');
      link.click();
    });
    strip.append(tab);
  }
  closing.append(strip);
}

export function mountCommon(): void {
  setBrand();
  hangTabs();
  mountCast();
  void fontsReady(['900 1em "Archivo Variable"']).then(() => {
    fitTitles(document.querySelectorAll<HTMLElement>('.title, .page-head__title'));
    pastePosters(document.querySelectorAll<HTMLElement>('[data-poster], .section:not(.section--aperta)'));
  });
}
