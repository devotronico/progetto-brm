/**
 * Turns the list of arenas written in index.html into tabs: one tab per arena, with its
 * mini map and name, and only the chosen arena shown. Without JavaScript the list stays
 * as it is, every arena one after the other.
 *
 * WAI-ARIA tabs with automatic activation: arrows move and choose, Home and End jump to
 * the first and last tab. The panels are the <section> elements of the arenas (an
 * <article> may not take the tabpanel role).
 */
import { findArena } from '../content/game';
import { reducedMotion } from '../ui/motion';
import { miniMap } from './miniMap';

export function mountArenas(root: HTMLElement): void {
  const panels = [...root.querySelectorAll<HTMLElement>('[data-arena]')];
  if (panels.length === 0) return;

  const list = document.createElement('div');
  list.className = 'arenas__tabs';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', 'Arene');

  const tabs = panels.map((panel) => {
    const id = panel.dataset.arena ?? '';
    const plan = findArena(id);
    const name = panel.querySelector('.arena__name')?.textContent?.trim() ?? id;
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'arenas__tab';
    tab.id = `tab-${id}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    tab.innerHTML = `${plan ? `<span class="arenas__map">${miniMap(plan)}</span>` : ''}<span class="arenas__label"></span>`;
    tab.querySelector('.arenas__label')!.textContent = name;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.tabIndex = 0;
    list.append(tab);
    return tab;
  });

  let current = -1;

  function select(index: number, focus: boolean): void {
    if (index === current) {
      if (focus) tabs[index]?.focus();
      return;
    }
    tabs.forEach((tab, i) => {
      const chosen = i === index;
      tab.setAttribute('aria-selected', String(chosen));
      tab.tabIndex = chosen ? 0 : -1;
      panels[i]!.hidden = !chosen;
    });
    const panel = panels[index]!;
    if (current >= 0 && !reducedMotion()) {
      panel.classList.remove('is-entering');
      void panel.offsetWidth;
      panel.classList.add('is-entering');
    }
    current = index;
    if (focus) tabs[index]!.focus();
  }

  list.addEventListener('click', (event) => {
    const tab = (event.target as Element).closest('[role="tab"]');
    const index = tabs.indexOf(tab as HTMLButtonElement);
    if (index >= 0) select(index, false);
  });

  /** How far «down» is: the tabs of a row, or one when they are all on a row or in a column. */
  const row = (): number => {
    const top = tabs[0]?.offsetTop;
    const across = tabs.filter((tab) => tab.offsetTop === top).length;
    return across === tabs.length ? 1 : across;
  };

  list.addEventListener('keydown', (event) => {
    // Alt+Arrow is the browser's Back and Forward.
    if (event.altKey || event.metaKey) return;
    const last = tabs.length - 1;
    const step = row();
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = current === last ? 0 : current + 1;
        break;
      case 'ArrowLeft':
        next = current === 0 ? last : current - 1;
        break;
      case 'ArrowDown':
        next = current + step > last ? current % step : current + step;
        break;
      case 'ArrowUp':
        next = current < step ? last - ((last - current) % step) : current - step;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    select(next, true);
  });

  // One under the other they are a vertical list, for who does not see them; in a grid or in a row, horizontal.
  const orient = (): void => {
    const column = tabs.length > 1 && tabs[1]!.offsetTop > tabs[0]!.offsetTop;
    list.setAttribute('aria-orientation', column ? 'vertical' : 'horizontal');
  };
  new ResizeObserver(orient).observe(list);

  // A link to one arena (#arena-molo-lungo) opens its tab and shows it.
  const fromHash = (): number => panels.findIndex((panel) => `#${panel.id}` === window.location.hash);
  const followHash = (): void => {
    const index = fromHash();
    if (index < 0) return;
    select(index, false);
    panels[index]!.scrollIntoView({ block: 'start' });
  };
  window.addEventListener('hashchange', followHash);

  root.prepend(list);
  root.classList.add('is-tabbed');
  if (fromHash() >= 0) followHash();
  else select(0, false);
}
