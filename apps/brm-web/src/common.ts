/**
 * What the three pages share: the font, the design system, the bar, the head with the name
 * written in crates, the crates over the titles and the closing section.
 */
import '@fontsource-variable/rubik/wght.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/head.css';
import './styles/closing.css';

import { NameBoard } from './hero/nameBoard';
import { coverTitles } from './hero/titleCrates';
import { fontsReady } from './ui/view';

/** The board of the page's head: `data-board` gives its lines, `data-board-narrow` those of narrow windows. */
function mountNameBoard(): NameBoard | null {
  const head = document.querySelector<HTMLElement>('[data-board]');
  const canvas = head?.querySelector<HTMLCanvasElement>('.board');
  const slab = head?.querySelector<HTMLElement>('[data-slab]');
  if (!head || !canvas || !slab) return null;
  const lines = (list: string): string[] => list.split(' ');
  const wide = lines(head.dataset.board ?? '');
  const narrow = head.dataset.boardNarrow;
  return new NameBoard(head, canvas, slab, wide, narrow ? lines(narrow) : wide);
}

export function mountCommon(): void {
  const board = mountNameBoard();
  void fontsReady(['900 1em "Rubik Variable"']).then(async () => {
    try {
      await Promise.all([board?.open(), coverTitles(document.querySelectorAll<HTMLElement>('.title'))]);
    } catch {
      // Without the drawings of the pieces the page keeps its name as text.
      document.querySelector('[data-board]')?.classList.add('is-plain');
    }
  });
}
