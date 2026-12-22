/**
 * The preview shell: one page of brm-web at a time, in the current design or in one of the
 * three directions, alone, in a phone or all four side by side. Every preview is an iframe on
 * a page that also opens by itself (/manifesto/, /arena/giocatori.html…).
 *
 * The choice is kept in the address (?pagina=home&direzione=manifesto&vista=telefono), and
 * keys 1–4 switch direction.
 */
import './shell.css';
import { DIRECTIONS, PAGES, type Direction, type DirectionId, type PageId } from './directions';

const VIEWS = [
  { id: 'computer', name: 'Computer' },
  { id: 'telefono', name: 'Telefono' },
  { id: 'confronto', name: 'Tutte e quattro' },
] as const;
type ViewId = (typeof VIEWS)[number]['id'];

/** Size of the window that the small previews of the comparison imitate, in CSS pixels. */
const DESKTOP = { width: 1440, height: 900 };

function find<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`shell: ${selector} is missing`);
  return element;
}

const stage = find<HTMLElement>('[data-stage]');
const about = find<HTMLElement>('[data-about]');
const alone = find<HTMLAnchorElement>('[data-alone]');

const query = new URLSearchParams(window.location.search);
const known = <T extends { readonly id: string }>(items: readonly T[], id: string | null): T['id'] =>
  (items.find((item) => item.id === id) ?? items[0]!).id;

let page = known(PAGES, query.get('pagina')) as PageId;
let direction = known(DIRECTIONS, query.get('direzione')) as DirectionId;
let view = known(VIEWS, query.get('vista')) as ViewId;

const address = (of: DirectionId): string => `./${of}/${PAGES.find((item) => item.id === page)!.file}`;
const details = (of: DirectionId): Direction => DIRECTIONS.find((item) => item.id === of)!;

function choices<T extends string>(
  holder: HTMLElement,
  items: readonly { readonly id: T; readonly name: string }[],
  choose: (id: T) => void,
): (current: T) => void {
  const buttons = items.map((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    button.textContent = item.name;
    button.addEventListener('click', () => choose(item.id));
    holder.append(button);
    return button;
  });
  return (current) => {
    items.forEach((item, i) => buttons[i]!.setAttribute('aria-pressed', String(item.id === current)));
  };
}

const markPage = choices(find('[data-pages]'), PAGES, (id) => {
  page = id;
  show();
});
const markDirection = choices(find('[data-directions]'), DIRECTIONS, (id) => {
  direction = id;
  if (view === 'confronto') view = 'computer';
  show();
});
const markView = choices(find('[data-views]'), VIEWS, (id) => {
  view = id;
  show();
});

function describe(): void {
  const { name, idea, motion, type, colors } = details(direction);
  const swatches = colors.map(([label, hex]) => {
    const swatch = document.createElement('li');
    const chip = document.createElement('span');
    chip.className = 'about__chip';
    chip.style.background = hex;
    swatch.append(chip, label);
    return swatch;
  });
  const list = document.createElement('ul');
  list.className = 'about__colors';
  list.append(...swatches);
  const line = (label: string, text: string): HTMLElement => {
    const paragraph = document.createElement('p');
    const term = document.createElement('strong');
    term.textContent = `${label}: `;
    paragraph.append(term, text);
    return paragraph;
  };
  about.replaceChildren(line(name, idea), line('Animazioni', motion), line('Caratteri', type), list);
}

function frame(of: DirectionId): HTMLIFrameElement {
  const element = document.createElement('iframe');
  element.src = address(of);
  element.title = `${details(of).name}, pagina ${PAGES.find((item) => item.id === page)!.name}`;
  // A link inside the preview to another page of the site: the shell follows.
  element.addEventListener('load', () => {
    const file = element.contentWindow?.location.pathname.split('/').pop() ?? '';
    const landed = PAGES.find((item) => item.file === (file === 'index.html' ? '' : file));
    if (landed && landed.id !== page && view !== 'confronto') {
      page = landed.id;
      mark();
    }
  });
  return element;
}

let fit: ResizeObserver | null = null;

function compare(): HTMLElement[] {
  return DIRECTIONS.map((item) => {
    const figure = document.createElement('figure');
    figure.className = 'mini';
    const caption = document.createElement('figcaption');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'mini__open';
    open.textContent = `Apri ${item.name}`;
    open.addEventListener('click', () => {
      direction = item.id;
      view = 'computer';
      show();
    });
    caption.append(item.name, open);
    const box = document.createElement('div');
    box.className = 'mini__box';
    const preview = frame(item.id);
    preview.style.width = `${DESKTOP.width}px`;
    preview.style.height = `${DESKTOP.height}px`;
    box.append(preview);
    fit?.observe(box);
    figure.append(caption, box);
    return figure;
  });
}

function mark(): void {
  markPage(page);
  markDirection(direction);
  markView(view);
  alone.href = address(direction);
  describe();
  const next = new URLSearchParams({ pagina: page, direzione: direction, vista: view });
  window.history.replaceState(null, '', `?${next.toString()}`);
}

function show(): void {
  mark();
  stage.dataset.view = view;
  about.hidden = view === 'confronto';
  fit?.disconnect();
  fit = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const preview = entry.target.firstElementChild as HTMLElement;
      preview.style.transform = `scale(${entry.contentRect.width / DESKTOP.width})`;
    }
  });
  stage.replaceChildren(...(view === 'confronto' ? compare() : [frame(direction)]));
}

find('[data-replay]').addEventListener('click', show);

window.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const chosen = DIRECTIONS[Number(event.key) - 1];
  if (!chosen) return;
  direction = chosen.id;
  if (view === 'confronto') view = 'computer';
  show();
});

show();
