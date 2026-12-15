/** Building blocks shared by the screens: buttons, value rows, the logo, the pennant garland. */
import type { SlotLook } from '../../contracts';
import { T } from '../strings';
import { h, setText, svg } from './dom';
import { icon } from './icons';

/** Hands the colours of a seat to the styles of an element and its descendants. */
export function applySeatLook(element: HTMLElement, look: SlotLook): void {
  element.style.setProperty('--seat', look.color);
  element.style.setProperty('--seat-dark', look.dark);
  element.style.setProperty('--seat-light', look.light);
}

export type ButtonVariant = 'plain' | 'primary' | 'danger';

/**
 * A chunky push button. It is never reachable with Tab: the cursor of the
 * screen's focus group decides what is focused.
 */
export function button(label: string, variant: ButtonVariant = 'plain'): HTMLButtonElement {
  return h(
    'button',
    { class: `mc-button mc-button--${variant}`, type: 'button', tabindex: -1 },
    h('span', { class: 'mc-button__label' }, label),
  );
}

export interface ValueRow {
  readonly el: HTMLElement;
  setValue(text: string): void;
  /** Which arrows can still be used; the others are greyed. */
  setArrows(left: boolean, right: boolean): void;
  /** Fills the level meter, 0 … 1 (only for rows created with a meter). */
  setLevel(level: number): void;
}

export interface ValueRowOptions {
  /** Number of pips of a level meter shown next to the value (volumes). */
  readonly meter?: number;
}

/** A labelled value with an arrow on each side: the cursor changes it with left / right, the mouse with the arrows. */
export function valueRow(label: string, onArrow: (delta: -1 | 1) => void, options: ValueRowOptions = {}): ValueRow {
  const value = h('span', { class: 'mc-row__value' });
  const pips = Array.from({ length: options.meter ?? 0 }, () => h('i', { class: 'mc-meter__pip' }));
  const meter = pips.length > 0 ? h('span', { class: 'mc-meter', 'aria-hidden': 'true' }, ...pips) : null;

  function arrow(delta: -1 | 1): HTMLButtonElement {
    const el = h(
      'button',
      {
        class: 'mc-row__arrow',
        type: 'button',
        tabindex: -1,
        'aria-label': delta < 0 ? T.common.previous : T.common.next,
      },
      icon(delta < 0 ? 'arrowLeft' : 'arrowRight'),
    );
    el.addEventListener('click', (event) => {
      // The row itself may react to clicks (toggles): an arrow must not count twice.
      event.stopPropagation();
      if (!el.classList.contains('is-off')) onArrow(delta);
    });
    return el;
  }

  const left = arrow(-1);
  const right = arrow(1);
  const el = h(
    'div',
    { class: 'mc-row' },
    h('span', { class: 'mc-row__label' }, label),
    h('span', { class: 'mc-row__control' }, left, h('span', { class: 'mc-row__display' }, meter, value), right),
  );

  return {
    el,
    setValue: (text) => setText(value, text),
    setArrows(canLeft: boolean, canRight: boolean): void {
      left.classList.toggle('is-off', !canLeft);
      right.classList.toggle('is-off', !canRight);
    },
    setLevel(level: number): void {
      const lit = Math.round(level * pips.length);
      pips.forEach((pip, index) => pip.classList.toggle('is-on', index < lit));
    },
  };
}

export type LogoSize = 'hero' | 'compact';

/** The wordmark: two stacked words and a short fuse burning at the end. */
export function logo(size: LogoSize): HTMLElement {
  const fuse = svg(
    `<svg viewBox="0 0 120 80">
      <path class="mc-logo__rope-edge" d="M6 66C30 72 40 34 60 40s24 18 44-12"/>
      <path class="mc-logo__rope" d="M6 66C30 72 40 34 60 40s24 18 44-12"/>
      <g transform="translate(104 27)">
        <circle r="15" class="mc-logo__glow"/>
        <g class="mc-logo__spark">
          <path d="M0-17l4 10 10-4-4 10 10 4-10 4 4 10-10-4-4 10-4-10-10 4 4-10-10-4 10-4-4-10 10 4z"/>
          <circle r="4.5" class="mc-logo__core"/>
        </g>
      </g>
    </svg>`,
    'mc-logo__fuse',
  );
  return h(
    'div',
    { class: `mc-logo mc-logo--${size}`, role: 'img', 'aria-label': T.gameName },
    h('span', { class: 'mc-logo__word mc-logo__word--top', 'aria-hidden': 'true' }, T.logo.top),
    h('span', { class: 'mc-logo__word mc-logo__word--bottom', 'aria-hidden': 'true' }, T.logo.bottom, fuse),
  );
}

/** A string of festival pennants; purely decorative. */
export function garland(extraClass = ''): HTMLElement {
  return h('div', { class: `mc-garland ${extraClass}`.trim(), 'aria-hidden': 'true' });
}

/**
 * A round badge with the microphone of a player whose voice may be heard; while it is, the
 * badge or one of its ancestors takes is-speaking and the microphone gives way to bars of
 * sound that move (.mc-voice in base.css).
 */
export function voiceBadge(className: string, label: string): HTMLElement {
  return h(
    'span',
    { class: `mc-voice ${className}`, role: 'img', 'aria-label': label, title: label },
    icon('mic', 'mc-icon mc-voice__mic'),
    icon('voice', 'mc-icon mc-voice__bars'),
  );
}

/** A small rounded label for a key or a button name. */
export function keycap(text: string): HTMLElement {
  return h('kbd', { class: 'mc-keycap' }, text);
}
