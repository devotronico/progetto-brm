/**
 * The in-match HUD: one card per participant (seat colour, tag, rounds won, kit,
 * online the voice of whoever speaks) and the round timer in the middle. Built
 * once; a match only re-labels the cards.
 */
import { SLOT_COUNT, SLOT_LOOKS } from '../../contracts';
import type { GameState, PlayerState } from '../../sim/types';
import { participantTag, type MatchState } from '../match';
import { T } from '../strings';
import { timerView } from '../timing';
import { h, replayAnimation, setChildren, setText, setVisible } from './dom';
import { PICKUP_COLORS, icon, portrait } from './icons';
import { applySeatLook, voiceBadge } from './widgets';

export interface Hud {
  readonly el: HTMLElement;
  /** Labels the cards for the participants of a match and clears the score. */
  setMatch(match: MatchState): void;
  /** Rounds won so far, index-aligned with the participants. */
  setScores(scores: readonly number[]): void;
  /** Kit, knock-outs and timer after a simulation step. */
  update(state: GameState): void;
  /** Online: the participants whose player is heard right now, index-aligned with the participants. */
  setSpeaking(speaking: readonly boolean[]): void;
  setVisible(visible: boolean): void;
  /** CSS pixels the HUD covers at the top of its container (0 while hidden). */
  coveredTop(): number;
}

/** With more rounds than this to win, the score is a number instead of a row of stars. */
const MAX_STARS = 6;

type Badge = 'kick' | 'pierce' | 'shield';
const BADGES: readonly Badge[] = ['kick', 'pierce', 'shield'];

interface Kit {
  bombs: number;
  range: number;
  speed: number;
  kick: boolean;
  pierce: boolean;
  shield: boolean;
  alive: boolean;
}

interface Card {
  readonly el: HTMLElement;
  readonly face: HTMLElement;
  readonly tag: HTMLElement;
  readonly score: HTMLElement;
  readonly bombs: HTMLElement;
  readonly range: HTMLElement;
  readonly speed: HTMLElement;
  readonly badges: Readonly<Record<Badge, HTMLElement>>;
  readonly voice: HTMLElement;
  /** What the card shows now; null until the first update of a round. */
  kit: Kit | null;
}

function stat(kind: 'bomb' | 'range' | 'speed', label: string): { el: HTMLElement; value: HTMLElement } {
  const value = h('b', { class: 'mc-stat__value' });
  const el = h('span', { class: 'mc-stat', title: label }, icon(kind), value);
  el.style.setProperty('--token', PICKUP_COLORS[kind]);
  return { el, value };
}

function createCard(): Card {
  const face = h('div', { class: 'mc-card__face' });
  const tag = h('span', { class: 'mc-tag' });
  const score = h('span', { class: 'mc-card__score' });
  const bombs = stat('bomb', T.hud.charges);
  const range = stat('range', T.hud.range);
  const speed = stat('speed', T.hud.speed);
  const badges = Object.fromEntries(
    BADGES.map((kind) => {
      const badge = h('span', { class: 'mc-badge', title: T.pickups[kind].name, hidden: true }, icon(kind));
      badge.style.setProperty('--token', PICKUP_COLORS[kind]);
      return [kind, badge];
    }),
  ) as Record<Badge, HTMLElement>;
  const voice = voiceBadge('mc-card__voice', T.voice.speaking);
  voice.hidden = true;
  const el = h(
    'div',
    { class: 'mc-card', hidden: true },
    face,
    h(
      'div',
      { class: 'mc-card__body' },
      h('div', { class: 'mc-card__top' }, tag, score),
      h('div', { class: 'mc-card__kit' }, bombs.el, range.el, speed.el, ...BADGES.map((kind) => badges[kind])),
    ),
    h('span', { class: 'mc-card__ko', 'aria-hidden': 'true' }, T.hud.knockedOut),
    voice,
  );
  return { el, face, tag, score, bombs: bombs.value, range: range.value, speed: speed.value, badges, voice, kit: null };
}

function kitOf(player: PlayerState): Kit {
  return {
    bombs: player.maxBombs,
    range: player.range,
    // Shown from 1, like the other two numbers.
    speed: player.speedLevel + 1,
    kick: player.kick,
    pierce: player.pierce,
    shield: player.shield,
    alive: player.alive,
  };
}

/** Writes a kit number; a number that grew gets a little bump. */
function showNumber(element: HTMLElement, value: number, previous: number | undefined): void {
  if (value === previous) return;
  setText(element, String(value));
  if (previous !== undefined && value > previous) replayAnimation(element, 'is-bumping');
}

export function createHud(): Hud {
  const cards = Array.from({ length: SLOT_COUNT }, createCard);
  const left = h('div', { class: 'mc-hud__side mc-hud__side--left' });
  const right = h('div', { class: 'mc-hud__side mc-hud__side--right' });
  // "mm:ss" in fixed cells, so the clock does not wobble as the digits change.
  const timerCells = Array.from('00:00', (mark) =>
    h('span', { class: mark === ':' ? 'mc-timer__cell mc-timer__cell--colon' : 'mc-timer__cell' }, mark),
  );
  const timer = h(
    'div',
    { class: 'mc-timer', role: 'timer' },
    h('span', { class: 'mc-timer__clock' }, ...timerCells),
    h('span', { class: 'mc-timer__word' }, T.hud.finale),
    icon('infinity', 'mc-icon mc-timer__infinity'),
  );
  const el = h('div', { class: 'mc-hud', hidden: true }, left, timer, right);

  let count = 0;
  let roundsToWin = 1;
  let shownTimer = '';

  function showScore(card: Card, won: number): void {
    card.score.setAttribute('aria-label', T.hud.roundsWon(won, roundsToWin));
    if (roundsToWin > MAX_STARS) {
      setChildren(card.score, icon('star', 'mc-icon mc-star is-won'), h('b', {}, `${won}/${roundsToWin}`));
      return;
    }
    const stars = Array.from({ length: roundsToWin }, (_, index) => {
      const star = icon('star', 'mc-icon mc-star');
      star.classList.toggle('is-won', index < won);
      return star;
    });
    setChildren(card.score, ...stars);
  }

  function showTimer(state: GameState): void {
    const view = timerView(state.roundTicks, state.tick);
    const key = view.kind === 'clock' ? `${view.text}${view.urgent ? '!' : ''}` : view.kind;
    if (key === shownTimer) return;
    shownTimer = key;
    timer.dataset.kind = view.kind;
    timer.classList.toggle('is-urgent', view.kind === 'clock' && view.urgent);
    if (view.kind === 'unlimited') timer.setAttribute('aria-label', T.hud.noLimit);
    else timer.removeAttribute('aria-label');
    if (view.kind === 'clock') timerCells.forEach((cell, index) => setText(cell, view.text[index] ?? ''));
  }

  return {
    el,

    setMatch(match: MatchState): void {
      const { participants } = match.settings;
      count = participants.length;
      roundsToWin = match.settings.roundsToWin;
      shownTimer = '';
      const leftCount = Math.ceil(count / 2);
      cards.forEach((card, index) => {
        const participant = participants[index];
        setVisible(card.el, participant !== undefined);
        if (participant === undefined) return;
        const look = SLOT_LOOKS[participant.slot] ?? SLOT_LOOKS[0]!;
        applySeatLook(card.el, look);
        setChildren(card.face, portrait(look, participant.kind === 'bot' ? 'cpu' : 'human'));
        setText(card.tag, participantTag(participant));
        card.kit = null;
        card.el.classList.remove('is-out', 'is-speaking');
        card.voice.hidden = true;
        (index < leftCount ? left : right).append(card.el);
        showScore(card, match.scores[index] ?? 0);
      });
    },

    setScores(scores: readonly number[]): void {
      for (let index = 0; index < count; index++) showScore(cards[index]!, scores[index] ?? 0);
    },

    update(state: GameState): void {
      state.players.forEach((player, index) => {
        const card = cards[index];
        if (card === undefined) return;
        const kit = kitOf(player);
        const previous = card.kit;
        showNumber(card.bombs, kit.bombs, previous?.bombs);
        showNumber(card.range, kit.range, previous?.range);
        showNumber(card.speed, kit.speed, previous?.speed);
        for (const badge of BADGES) {
          if (kit[badge] === previous?.[badge]) continue;
          setVisible(card.badges[badge], kit[badge]);
          if (kit[badge] && previous !== null) replayAnimation(card.badges[badge], 'is-bumping');
        }
        if (kit.alive !== previous?.alive) card.el.classList.toggle('is-out', !kit.alive);
        card.kit = kit;
      });
      showTimer(state);
    },

    setSpeaking(speaking: readonly boolean[]): void {
      cards.forEach((card, index) => {
        const heard = index < count && speaking[index] === true;
        if (heard === !card.voice.hidden) return;
        card.voice.hidden = !heard;
        card.el.classList.toggle('is-speaking', heard);
      });
    },

    setVisible: (visible) => setVisible(el, visible),

    coveredTop(): number {
      const parent = el.parentElement;
      if (el.hidden || parent === null) return 0;
      return Math.max(0, Math.ceil(el.getBoundingClientRect().bottom - parent.getBoundingClientRect().top));
    },
  };
}
