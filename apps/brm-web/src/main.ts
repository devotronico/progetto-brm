import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/titan-one/400.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/hero.css';
import './styles/play.css';
import './styles/players.css';
import './styles/online.css';
import './styles/arenas.css';
import './styles/adventure.css';
import './styles/closing.css';

import { mountArenas } from './arenas/tabs';
import { mountField, type RuleId } from './board/view';
import { mountHero } from './hero/hero';
import { mountKeyboard } from './players/keyboard';
import { mountBar } from './ui/bar';
import { decorateIcons, decoratePickups, decorateSeats } from './ui/decorate';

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
  const hero = document.querySelector<HTMLElement>('[data-hero]');
  if (hero) mountHero(hero);

  const bar = document.querySelector<HTMLElement>('[data-bar]');
  const cta = document.querySelector<HTMLElement>('[data-hero-cta]');
  if (bar && cta) mountBar(bar, cta);

  mountPractice();
  decoratePickups(document);
  decorateSeats(document);
  decorateIcons(document);

  const keys = document.querySelector<HTMLElement>('.keys');
  if (keys) mountKeyboard(keys);

  const arenas = document.querySelector<HTMLElement>('[data-arenas]');
  if (arenas) mountArenas(arenas);
}

boot();
