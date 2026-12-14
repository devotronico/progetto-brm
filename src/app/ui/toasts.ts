/** Short notices in a corner of the screen ("Controller 2 collegato"), over every screen and every match. */
import { h } from './dom';
import { icon, type IconName } from './icons';

/** How long a notice stays up, in milliseconds. */
export const TOAST_MS = 3200;
/** Older notices make way once this many are up. */
const MAX_TOASTS = 3;

export type ToastTone = 'good' | 'quiet';

export interface Toasts {
  readonly el: HTMLElement;
  show(text: string, iconName: IconName, tone?: ToastTone): void;
  /** Takes every notice down and cancels their timers. */
  clear(): void;
}

export function createToasts(): Toasts {
  const el = h('div', { class: 'mc-toasts', role: 'status', 'aria-live': 'polite' });
  const timers = new Set<ReturnType<typeof setTimeout>>();

  return {
    el,

    show(text: string, iconName: IconName, tone: ToastTone = 'good'): void {
      const toast = h('div', { class: `mc-toast mc-toast--${tone}` }, icon(iconName), h('span', {}, text));
      el.append(toast);
      while (el.childElementCount > MAX_TOASTS) el.firstElementChild?.remove();
      const timer = setTimeout(() => {
        timers.delete(timer);
        toast.remove();
      }, TOAST_MS);
      timers.add(timer);
    },

    clear(): void {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      el.replaceChildren();
    },
  };
}
