/**
 * What is announced over the arena during a round: the round number (in the
 * adventure, the world and the map with its name), the countdown, "VIA!" and the sudden-death banner. Its timers run on the game's
 * clock (update), so they freeze with the pause.
 */
import { T } from '../strings';
import { COUNTDOWN, FINALE_BANNER_SECONDS } from '../timing';
import { h, replayAnimation, setText, setVisible } from './dom';

export interface StageOverlay {
  readonly el: HTMLElement;
  /** Start of a round: shows its label and, below, an optional line (the name of a map); the number comes with showCount(). */
  showRound(label: string, detail?: string): void;
  showCount(value: number): void;
  /** "VIA!" - stays up briefly while the round is already running. */
  showGo(): void;
  /** The sudden-death banner. */
  showFinale(): void;
  /** Advances the timers by `dt` seconds of unpaused time. */
  update(dt: number): void;
  /** Removes everything at once. */
  clear(): void;
}

export function createStageOverlay(): StageOverlay {
  const round = h('span', { class: 'mc-count__round' });
  const detail = h('span', { class: 'mc-count__detail', hidden: true });
  const number = h('span', { class: 'mc-count__number' });
  const count = h('div', { class: 'mc-count', hidden: true, 'aria-live': 'assertive' }, round, detail, number);
  const banner = h(
    'div',
    { class: 'mc-banner', hidden: true, role: 'status' },
    h('strong', { class: 'mc-banner__title' }, T.round.suddenDeath),
    h('span', { class: 'mc-banner__detail' }, T.round.suddenDeathDetail),
  );
  const el = h('div', { class: 'mc-stage-overlay' }, count, banner);

  let goLeft = 0;
  let bannerLeft = 0;

  function announce(text: string, isGo: boolean): void {
    setText(number, text);
    count.classList.toggle('is-go', isGo);
    setVisible(count, true);
    replayAnimation(number, 'is-popping');
  }

  return {
    el,

    showRound(label: string, line?: string): void {
      goLeft = 0;
      setText(round, label);
      setText(detail, line ?? '');
      detail.hidden = line === undefined;
      setText(number, '');
      count.classList.remove('is-go');
      number.classList.remove('is-popping');
      setVisible(count, true);
    },

    showCount: (value) => announce(String(value), false),

    showGo(): void {
      announce(T.round.go, true);
      goLeft = COUNTDOWN.goHold;
    },

    showFinale(): void {
      bannerLeft = FINALE_BANNER_SECONDS;
      setVisible(banner, true);
      replayAnimation(banner, 'is-showing');
    },

    update(dt: number): void {
      if (goLeft > 0) {
        goLeft -= dt;
        if (goLeft <= 0) setVisible(count, false);
      }
      if (bannerLeft > 0) {
        bannerLeft -= dt;
        if (bannerLeft <= 0) setVisible(banner, false);
      }
    },

    clear(): void {
      goLeft = 0;
      bannerLeft = 0;
      setVisible(count, false);
      setVisible(banner, false);
    },
  };
}
