/**
 * A full-size Italian (ISO) keyboard, drawn faint, with the keys of the four keyboard
 * schemes of the game picked out: movement in cream, the charge in yellow, as keycaps of
 * the game. Pointing at a scheme in the list (or at its keys) dims the other three.
 *
 * The drawing repeats what the list under it says, so it is hidden from assistive tech.
 */

type Scheme = 'wasd' | 'ijkl' | 'arrows' | 'numpad';
type Role = 'move' | 'action';
type Arrow = 'up' | 'left' | 'down' | 'right';

interface Key {
  readonly x: number;
  readonly y: number;
  readonly w?: number;
  readonly h?: number;
  readonly label?: string;
  readonly arrow?: Arrow;
  readonly scheme?: Scheme;
  readonly role?: Role;
  /** Outline of the ISO Enter, instead of a rectangle. */
  readonly isoEnter?: boolean;
}

/** One key unit, in SVG pixels. */
const U = 40;
/** Gap between keys, in units. */
const GAP = 0.08;

const MOVE = (scheme: Scheme, label: string, x: number, y: number): Key => ({ x, y, label, scheme, role: 'move' });

function keys(): Key[] {
  const list: Key[] = [];
  const row = (y: number, start: number, count: number, width = 1): void => {
    for (let i = 0; i < count; i++) list.push({ x: start + i * width, y, w: width });
  };

  // Main block, 15 units wide.
  row(0, 0, 13);
  list.push({ x: 13, y: 0, w: 2 });
  list.push({ x: 0, y: 1, w: 1.5 });
  'QWERTYUIOPè+'.split('').forEach((letter, i) => {
    const x = 1.5 + i;
    if (letter === 'W') list.push(MOVE('wasd', 'W', x, 1));
    else if (letter === 'I') list.push(MOVE('ijkl', 'I', x, 1));
    else list.push({ x, y: 1 });
  });
  list.push({ x: 13.5, y: 1, w: 1.5, h: 2, isoEnter: true, label: 'Invio', scheme: 'arrows', role: 'action' });
  list.push({ x: 0, y: 2, w: 1.75 });
  'ASDFGHJKLòàù'.split('').forEach((letter, i) => {
    const x = 1.75 + i;
    if ('ASD'.includes(letter)) list.push(MOVE('wasd', letter, x, 2));
    else if ('JKL'.includes(letter)) list.push(MOVE('ijkl', letter, x, 2));
    else list.push({ x, y: 2 });
  });
  list.push({ x: 0, y: 3, w: 1.25 });
  list.push({ x: 1.25, y: 3 });
  'ZXCVBNM,.-'.split('').forEach((letter, i) => {
    const x = 2.25 + i;
    if (letter === 'N' || letter === 'M') list.push({ x, y: 3, label: letter, scheme: 'ijkl', role: 'action' });
    else list.push({ x, y: 3 });
  });
  list.push({ x: 12.25, y: 3, w: 2.75, label: 'Maiusc', scheme: 'arrows', role: 'action' });
  [0, 1.25, 2.5].forEach((x) => list.push({ x, y: 4, w: 1.25 }));
  list.push({ x: 3.75, y: 4, w: 6.25, label: 'Spazio', scheme: 'wasd', role: 'action' });
  [10, 11.25, 12.5, 13.75].forEach((x) => list.push({ x, y: 4, w: 1.25 }));

  // Editing keys and arrows.
  row(0, 15.5, 3);
  row(1, 15.5, 3);
  list.push({ x: 16.5, y: 3, arrow: 'up', scheme: 'arrows', role: 'move' });
  list.push({ x: 15.5, y: 4, arrow: 'left', scheme: 'arrows', role: 'move' });
  list.push({ x: 16.5, y: 4, arrow: 'down', scheme: 'arrows', role: 'move' });
  list.push({ x: 17.5, y: 4, arrow: 'right', scheme: 'arrows', role: 'move' });

  // Numeric keypad.
  row(0, 19, 4);
  list.push({ x: 19, y: 1 }, MOVE('numpad', '8', 20, 1), { x: 21, y: 1 }, { x: 22, y: 1, h: 2 });
  list.push(MOVE('numpad', '4', 19, 2), MOVE('numpad', '5', 20, 2), MOVE('numpad', '6', 21, 2));
  row(3, 19, 3);
  list.push({ x: 22, y: 3, h: 2, label: 'Invio', scheme: 'numpad', role: 'action' });
  list.push({ x: 19, y: 4, w: 2, label: '0', scheme: 'numpad', role: 'action' });
  list.push({ x: 21, y: 4 });
  return list;
}

const ARROWS: Readonly<Record<Arrow, string>> = {
  up: 'M0-6l6 8H-6z',
  down: 'M0 6l6-8H-6z',
  left: 'M-6 0l8-6V6z',
  right: 'M6 0l-8-6V6z',
};

function shape(key: Key, lift: number): string {
  const g = GAP;
  if (key.isoEnter) {
    const x0 = (key.x + g) * U;
    const x1 = (key.x + 0.25 + g) * U;
    const x2 = (key.x + (key.w ?? 1) - g) * U;
    const y0 = (key.y + g) * U - lift;
    const y1 = (key.y + 1 - g) * U - lift;
    const y2 = (key.y + (key.h ?? 1) - g) * U - lift;
    return `<path d="M${x0} ${y0}H${x2}V${y2}H${x1}V${y1}H${x0}Z" stroke-linejoin="round"/>`;
  }
  const x = (key.x + g) * U;
  const y = (key.y + g) * U - lift;
  const w = ((key.w ?? 1) - g * 2) * U;
  const h = ((key.h ?? 1) - g * 2) * U;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7"/>`;
}

function legend(key: Key): string {
  const w = key.w ?? 1;
  const h = key.h ?? 1;
  const cx = (key.x + (key.isoEnter ? 0.25 + (w - 0.25) / 2 : w / 2)) * U;
  const cy = (key.y + (key.isoEnter ? 1.3 : h / 2)) * U - 3;
  if (key.arrow) return `<path class="key__arrow" d="${ARROWS[key.arrow]}" transform="translate(${cx} ${cy})"/>`;
  if (!key.label) return '';
  const small = key.label.length > 2 ? ' key__label--word' : '';
  return `<text class="key__label${small}" x="${cx}" y="${cy}">${key.label}</text>`;
}

export function keyboardSvg(): string {
  const all = keys();
  const plain = all.filter((key) => !key.scheme);
  const picked = all.filter((key) => key.scheme);
  const width = 23 * U;
  const height = 5 * U;
  const pad = 14;
  return `<svg class="kbd" viewBox="${-pad} ${-pad} ${width + pad * 2} ${height + pad * 2 + 4}" aria-hidden="true" focusable="false">
    <rect class="kbd__case" x="${-pad}" y="${-pad}" width="${width + pad * 2}" height="${height + pad * 2 + 4}" rx="18"/>
    <g class="kbd__plain">${plain.map((key) => shape(key, 0)).join('')}</g>
    ${picked
      .map(
        (key) => `<g class="key key--${key.role}" data-scheme="${key.scheme}">
          <g class="key__side">${shape(key, -4)}</g>
          <g class="key__top">${shape(key, 0)}</g>
          ${legend(key)}
        </g>`,
      )
      .join('')}
  </svg>`;
}

/** Draws the keyboard into `holder` and links it to the scheme list for pointing. */
export function mountKeyboard(section: HTMLElement): void {
  const holder = section.querySelector<HTMLElement>('[data-keyboard]');
  const list = section.querySelector<HTMLElement>('[data-schemes]');
  if (!holder) return;
  holder.innerHTML = keyboardSvg();

  const point = (scheme: string | undefined): void => {
    if (scheme) section.dataset.active = scheme;
    else delete section.dataset.active;
  };
  const schemeOf = (target: EventTarget | null): string | undefined =>
    (target as Element | null)?.closest<HTMLElement | SVGElement>('[data-scheme]')?.dataset.scheme;

  for (const area of [holder, list]) {
    area?.addEventListener('pointerover', (event) => point(schemeOf(event.target)));
    area?.addEventListener('pointerleave', () => point(undefined));
  }
}
