/**
 * A list of controls with one cursor, driven by navigation actions and by the
 * mouse alike. The input layer cancels the browser's own key handling, so the
 * "focus" here is ours: a class on the element, not document.activeElement.
 */
import type { MenuAction } from '../../contracts';
import { interpretAction, settleFocus, stepFocus, type FocusOrientation } from '../focus';

/** Interface sounds, so that every list answers the same way. */
export interface UiFeedback {
  move(): void;
  confirm(): void;
  back(): void;
}

export interface FocusItem {
  /** Element that shows the focus ring and takes hover and click. */
  readonly el: HTMLElement;
  /** Disabled items are greyed and skipped by the cursor. Default: always enabled. */
  readonly enabled?: () => boolean;
  /** Confirm, or a click on the element. */
  readonly activate?: () => void;
  /** Left / right in a vertical list. Returns true when the value changed. */
  readonly adjust?: (delta: -1 | 1) => boolean;
}

export interface FocusGroupOptions {
  readonly items: readonly FocusItem[];
  readonly orientation: FocusOrientation;
  readonly feedback: UiFeedback;
  /** Does the cursor go round at the ends? Default true. */
  readonly wrap?: boolean;
  readonly onBack?: () => void;
}

export interface FocusGroup {
  /** Index of the focused item, or -1 when nothing can take the focus. */
  readonly index: number;
  /** Applies a navigation action from any device. */
  handle(action: MenuAction): void;
  /** Puts the cursor on `preferred` (or the closest enabled item) and refreshes the disabled states. */
  reset(preferred?: number): void;
  /** Call after something changed what is enabled. */
  refresh(): void;
}

const FOCUSED = 'is-focused';
const DISABLED = 'is-disabled';

export function createFocusGroup(options: FocusGroupOptions): FocusGroup {
  const { items, orientation, feedback } = options;
  const wrap = options.wrap ?? true;
  let index = -1;

  const enabledList = (): boolean[] => items.map((item) => item.enabled?.() ?? true);

  function paint(): void {
    items.forEach((item, at) => {
      const enabled = item.enabled?.() ?? true;
      item.el.classList.toggle(FOCUSED, at === index);
      item.el.classList.toggle(DISABLED, !enabled);
      item.el.setAttribute('aria-disabled', String(!enabled));
    });
  }

  function focus(next: number, audible: boolean): void {
    if (next === index) return;
    index = next;
    paint();
    if (audible) feedback.move();
  }

  function activate(at: number): void {
    const item = items[at];
    if (item === undefined || item.activate === undefined || !(item.enabled?.() ?? true)) return;
    feedback.confirm();
    item.activate();
  }

  items.forEach((item, at) => {
    item.el.addEventListener('pointermove', () => {
      if (item.enabled?.() ?? true) focus(at, true);
    });
    item.el.addEventListener('click', () => {
      if (!(item.enabled?.() ?? true)) return;
      focus(at, false);
      activate(at);
    });
  });

  return {
    get index(): number {
      return index;
    },

    handle(action: MenuAction): void {
      const intent = interpretAction(action, orientation);
      switch (intent.type) {
        case 'move':
          if (index >= 0) focus(stepFocus(enabledList(), index, intent.delta, wrap), true);
          break;
        case 'adjust':
          if (items[index]?.adjust?.(intent.delta) === true) feedback.move();
          break;
        case 'activate':
          activate(index);
          break;
        case 'back':
          if (options.onBack !== undefined) {
            feedback.back();
            options.onBack();
          }
          break;
      }
    },

    reset(preferred = 0): void {
      index = settleFocus(enabledList(), preferred);
      paint();
    },

    refresh(): void {
      index = settleFocus(enabledList(), Math.max(0, index));
      paint();
    },
  };
}
