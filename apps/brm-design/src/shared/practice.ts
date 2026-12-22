/** The practice field of «Come si gioca» with its status line, its restart and the rules it lights. */
import { mountField, type RuleId } from 'brm-web/src/board/view';

/** How long a rule of the list stays lit after the field has shown it, in ms. */
const RULE_GLOW = 1600;

export function mountPractice(): void {
  const container = document.querySelector<HTMLElement>('[data-field]');
  const status = document.querySelector<HTMLElement>('[data-field-status]');
  const restart = document.querySelector<HTMLButtonElement>('[data-field-restart]');
  if (!container || !status) return;

  const timers = new Map<Element, number>();
  const field = mountField(container, 'campo-titolo', 'campo-aiuto', {
    say(message) {
      status.textContent = message;
    },
    rule(rule: RuleId) {
      const item = document.querySelector<HTMLElement>(`[data-rules] [data-rule="${rule}"]`);
      if (!item) return;
      item.classList.add('is-lit');
      window.clearTimeout(timers.get(item));
      timers.set(
        item,
        window.setTimeout(() => item.classList.remove('is-lit'), RULE_GLOW),
      );
    },
    started() {
      if (restart) restart.hidden = false;
    },
  });
  restart?.addEventListener('click', () => field.restart());
}
