/** What the three pages of the direction share: font, styles, the board, the crates on the titles. */
import '@fontsource-variable/rubik/wght.css';
import '../../shared/base.css';
import './stile.css';

import { fontsReady } from '../../shared/view';
import { Board } from './campo';
import { coverTitles } from './casse';

export function mountCommon(): void {
  const head = document.querySelector<HTMLElement>('[data-campo]');
  const canvas = head?.querySelector<HTMLCanvasElement>('.campo');
  const slab = head?.querySelector<HTMLElement>('[data-lastra]');
  void fontsReady(['900 1em "Rubik Variable"']).then(() => {
    if (head && canvas && slab) {
      const words = (list: string | undefined): string[] => (list ?? '').split(' ');
      const wide = words(head.dataset['campo']);
      void new Board(head, canvas, slab, wide, head.dataset['stretto'] ? words(head.dataset['stretto']) : wide).open();
    }
    coverTitles(document.querySelectorAll<HTMLElement>('.title'));
  });
}
