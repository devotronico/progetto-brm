import { mountPath } from './adventure/path';
import { mountArenas } from './arenas/tabs';
import { mountField, type RuleId } from './board/view';
import { mountCommon } from './common';
import { decoratePickups } from './ui/decorate';
import './styles/field.css';
import './styles/play.css';
import './styles/teaser.css';
import './styles/arenas.css';
import './styles/route.css';

/** How long a rule of the list stays lit after the field has shown it, in ms. */
const RULE_GLOW = 1600;

function mountPractice(): void {
  const container = document.querySelector<HTMLElement>('[data-field]');
  const status = document.querySelector<HTMLElement>('[data-field-status]');
  const restart = document.querySelector<HTMLButtonElement>('[data-field-restart]');
  if (!container || !status) return;

  const timers = new Map<Element, number>();
  const rules = new Map<string, HTMLElement>();
  document.querySelectorAll<HTMLElement>('[data-rules] [data-rule]').forEach((item) => {
    rules.set(item.dataset.rule ?? '', item);
  });

  const field = mountField(container, 'campo-titolo', 'campo-aiuto', {
    say(message) {
      status.textContent = message;
    },
    rule(rule: RuleId) {
      const item = rules.get(rule);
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

function boot(): void {
  mountPractice();
  decoratePickups(document);

  const arenas = document.querySelector<HTMLElement>('[data-arenas]');
  if (arenas) mountArenas(arenas);

  mountPath();
  mountCommon();
}

boot();
