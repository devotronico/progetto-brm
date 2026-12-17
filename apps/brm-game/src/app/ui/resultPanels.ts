/**
 * The result of a round (banner + scoreboard) and of the whole match (winner, stats, what next);
 * in the adventure, the result of a map (cleared or lost, and what comes next) and of the whole
 * adventure (the team, the enemies defeated, the hits on the generators).
 */
import { SLOT_LOOKS, type MenuAction, type Participant, type SlotLook } from '../../contracts';
import { ADVENTURE_WORLDS, MAPS_PER_WORLD, adventureStage } from '../../sim/adventure';
import { participantTag, playedStage, standings, type MatchState } from '../match';
import { T } from '../strings';
import { h, replayAnimation, setChildren, setText, setVisible } from './dom';
import { createFocusGroup, type UiFeedback } from './focusGroup';
import { ENEMY_COLORS, icon, portrait } from './icons';
import { applySeatLook, button, garland } from './widgets';

export interface ResultPanelsOptions {
  readonly feedback: UiFeedback;
  /** "Avanti" was clicked on the round result. */
  onNext(): void;
  onRematch(): void;
  onLobby(): void;
  onMenu(): void;
}

/** Who chooses what comes after a match: anybody on one computer; online, the computer that created the room. */
export type MatchRole = 'local' | 'host' | 'guest';

export interface ResultPanels {
  readonly el: HTMLElement;
  /** Result of the round that has just been recorded in `match`. */
  showRound(match: MatchState): void;
  /** How much of the wait before the next round has passed, 0 … 1. */
  setRoundProgress(fraction: number): void;
  showMatch(match: MatchState, champion: number, role?: MatchRole): void;
  /** Adventure: result of the map that has just been recorded in `match`. */
  showStage(match: MatchState): void;
  /** Adventure: every map cleared. */
  showAdventureEnd(match: MatchState, role?: MatchRole): void;
  /** Online, the room may change hands while the match result is up. */
  setRole(role: MatchRole): void;
  /** Navigation on the match result (Rivincita or Ricomincia / Sala d'attesa / Menu). */
  handleMatch(action: MenuAction): void;
  hide(): void;
}

const lookOf = (participant: Participant): SlotLook => SLOT_LOOKS[participant.slot] ?? SLOT_LOOKS[0]!;

function face(participant: Participant, className: string): HTMLElement {
  return h('span', { class: className }, portrait(lookOf(participant), participant.kind === 'bot' ? 'cpu' : 'human'));
}

/** One line of the round scoreboard; the star that was just won pops in. */
function scoreRow(match: MatchState, index: number): HTMLElement {
  const participant = match.settings.participants[index]!;
  const won = match.scores[index] ?? 0;
  const justWon = match.lastWinner === index;
  const stars = Array.from({ length: match.settings.roundsToWin }, (_, at) => {
    const star = icon('star', 'mc-icon mc-star');
    star.classList.toggle('is-won', at < won);
    star.classList.toggle('is-new', justWon && at === won - 1);
    return star;
  });
  const row = h(
    'li',
    { class: `mc-score${justWon ? ' is-winner' : ''}` },
    face(participant, 'mc-score__face'),
    h(
      'div',
      { class: 'mc-score__body' },
      h(
        'div',
        { class: 'mc-score__who' },
        h('span', { class: 'mc-tag' }, participantTag(participant)),
        h('span', { class: 'mc-score__name' }, lookOf(participant).name),
      ),
      h('span', { class: 'mc-score__stars', 'aria-label': T.hud.roundsWon(won, match.settings.roundsToWin) }, ...stars),
    ),
  );
  applySeatLook(row, lookOf(participant));
  return row;
}

/** One line of the scoreboard of a map: who, and the enemies they defeated so far in the adventure. */
function teamRow(match: MatchState, index: number): HTMLElement {
  const participant = match.settings.participants[index]!;
  const run = match.adventure!;
  // The enemies of the world just played.
  const enemy = ADVENTURE_WORLDS[playedStage(match)?.world ?? 0]?.enemy ?? 'zombie';
  const enemyIcon = icon(enemy, 'mc-icon mc-score__enemy');
  enemyIcon.style.color = ENEMY_COLORS[enemy];
  const out = run.out.includes(index);
  const row = h(
    'li',
    { class: `mc-score${out ? ' is-out' : ''}` },
    face(participant, 'mc-score__face'),
    h(
      'div',
      { class: 'mc-score__body' },
      h(
        'div',
        { class: 'mc-score__who' },
        h('span', { class: 'mc-tag' }, participantTag(participant)),
        h('span', { class: 'mc-score__name' }, lookOf(participant).name),
      ),
      h('span', { class: 'mc-score__tally' }, enemyIcon, T.adventure.defeated(run.enemies[index] ?? 0)),
    ),
  );
  applySeatLook(row, lookOf(participant));
  return row;
}

function statsRow(match: MatchState, index: number, champion: number | null): HTMLElement {
  const participant = match.settings.participants[index]!;
  const run = match.adventure;
  const first = run === null ? (match.scores[index] ?? 0) : (run.enemies[index] ?? 0);
  const second = run === null ? (match.knockouts[index] ?? 0) : (run.strikes[index] ?? 0);
  const row = h(
    'tr',
    { class: index === champion ? 'is-winner' : '' },
    h(
      'th',
      { scope: 'row' },
      face(participant, 'mc-stats__face'),
      h('span', { class: 'mc-tag' }, participantTag(participant)),
      h('span', { class: 'mc-stats__name' }, lookOf(participant).name),
    ),
    h('td', {}, String(first)),
    h('td', {}, String(second)),
  );
  applySeatLook(row, lookOf(participant));
  return row;
}

export function createResultPanels(options: ResultPanelsOptions): ResultPanels {
  // ───────────────────────────── round ─────────────────────────────
  const ribbonText = h('span', { class: 'mc-ribbon__text' });
  const ribbon = h('div', { class: 'mc-ribbon' }, ribbonText);
  const roundDetail = h('p', { class: 'mc-result__detail' });
  const scoreboard = h('ul', { class: 'mc-scoreboard' });
  const progress = h('i', { class: 'mc-progress__bar' });
  const next = button(T.round.next, 'primary');
  next.classList.add('mc-result__next', 'is-focused');
  next.append(h('span', { class: 'mc-progress', 'aria-hidden': 'true' }, progress));
  next.addEventListener('click', options.onNext);
  const roundPanel = h(
    'div',
    { class: 'mc-overlay mc-result mc-result--round', hidden: true },
    ribbon,
    h('div', { class: 'mc-sheet mc-result__board' }, scoreboard, roundDetail, next),
  );

  // ───────────────────────────── match ─────────────────────────────
  const championFace = h('div', { class: 'mc-matchend__face' });
  const championTitle = h('h2', { class: 'mc-heading mc-matchend__title' });
  const crown = h('span', { class: 'mc-matchend__crown' }, T.matchEnd.subtitle);
  const firstColumn = h('th', { scope: 'col' }, T.matchEnd.rounds);
  const secondColumn = h('th', { scope: 'col' }, T.matchEnd.knockouts);
  const statsBody = h('tbody');
  const rematch = button(T.matchEnd.rematch, 'primary');
  const rematchLabel = rematch.querySelector('.mc-button__label');
  const lobby = button(T.matchEnd.lobby);
  const menu = button(T.matchEnd.menu);
  const lobbyLabel = lobby.querySelector('.mc-button__label');
  const hostNote = h('p', { class: 'mc-matchend__note', hidden: true }, T.matchEnd.hostChooses);
  let role: MatchRole = 'local';
  const chooses = (): boolean => role !== 'guest';
  const matchSheet = h(
    'div',
    { class: 'mc-sheet mc-matchend' },
    garland('mc-garland--sheet'),
    h(
      'div',
      { class: 'mc-matchend__winner' },
      championFace,
      h('div', { class: 'mc-matchend__words' }, crown, championTitle),
    ),
    h('table', { class: 'mc-stats' }, h('thead', {}, h('tr', {}, h('th', {}), firstColumn, secondColumn)), statsBody),
    h('div', { class: 'mc-button-row' }, rematch, lobby, menu),
    hostNote,
  );
  const matchPanel = h('div', { class: 'mc-overlay mc-result mc-result--match', hidden: true }, matchSheet);

  const matchGroup = createFocusGroup({
    orientation: 'horizontal',
    feedback: options.feedback,
    items: [
      { el: rematch, enabled: chooses, activate: options.onRematch },
      { el: lobby, enabled: chooses, activate: options.onLobby },
      { el: menu, activate: options.onMenu },
    ],
  });

  function applyRole(next: MatchRole): void {
    role = next;
    if (lobbyLabel !== null) setText(lobbyLabel, role === 'local' ? T.matchEnd.lobby : T.matchEnd.room);
    setVisible(hostNote, role === 'guest');
  }

  /** The words of the match result: the battle's or the adventure's. */
  function labelMatch(adventure: boolean): void {
    setText(crown, adventure ? T.adventure.completeSubtitle : T.matchEnd.subtitle);
    setText(firstColumn, adventure ? T.adventure.statsEnemies : T.matchEnd.rounds);
    setText(secondColumn, adventure ? T.adventure.statsStrikes : T.matchEnd.knockouts);
    if (rematchLabel !== null) setText(rematchLabel, adventure ? T.adventure.restart : T.matchEnd.rematch);
    matchSheet.classList.toggle('is-adventure', adventure);
  }

  function showMatchPanel(): void {
    matchGroup.reset(0);
    setVisible(roundPanel, false);
    setVisible(matchPanel, true);
  }

  const el = h('div', { class: 'mc-results' }, roundPanel, matchPanel);

  return {
    el,

    showRound(match: MatchState): void {
      const { participants, roundsToWin } = match.settings;
      const winner = match.lastWinner === null ? undefined : participants[match.lastWinner];
      roundPanel.classList.toggle('is-draw', winner === undefined);
      if (winner !== undefined) applySeatLook(roundPanel, lookOf(winner));
      roundPanel.classList.remove('is-cleared');
      setText(ribbonText, winner === undefined ? T.round.draw : T.round.wonBy(lookOf(winner).name));
      setText(roundDetail, winner === undefined ? T.round.drawDetail : T.round.scoreDetail(roundsToWin));
      setChildren(scoreboard, ...participants.map((_, index) => scoreRow(match, index)));
      progress.style.transform = 'scaleX(0)';
      setVisible(matchPanel, false);
      setVisible(roundPanel, true);
      replayAnimation(ribbon, 'is-showing');
    },

    setRoundProgress(fraction: number): void {
      progress.style.transform = `scaleX(${Math.min(1, Math.max(0, fraction)).toFixed(3)})`;
    },

    showMatch(match: MatchState, champion: number, matchRole: MatchRole = 'local'): void {
      applyRole(matchRole);
      labelMatch(false);
      const winner = match.settings.participants[champion]!;
      const look = lookOf(winner);
      applySeatLook(matchSheet, look);
      setChildren(championFace, portrait(look, winner.kind === 'bot' ? 'cpu' : 'human'));
      setText(championTitle, T.matchEnd.wonBy(look.name));
      setChildren(statsBody, ...standings(match).map((index) => statsRow(match, index, champion)));
      showMatchPanel();
    },

    showStage(match: MatchState): void {
      const run = match.adventure;
      const played = playedStage(match);
      if (run === null || played === null) return;
      const cleared = run.lastOutcome === 'cleared';
      const worldDone = cleared && played.map === MAPS_PER_WORLD - 1;
      roundPanel.classList.toggle('is-draw', !cleared);
      roundPanel.classList.toggle('is-cleared', cleared);
      setText(
        ribbonText,
        !cleared
          ? T.adventure.failed
          : worldDone
            ? T.adventure.worldCleared(ADVENTURE_WORLDS[played.world]?.name ?? '')
            : T.adventure.cleared,
      );
      if (cleared) {
        const next = adventureStage(run.stage);
        setText(roundDetail, T.adventure.clearedDetail(next.world, next.map, next.arena.name));
      } else {
        setText(roundDetail, T.adventure.failedDetail(run.tries));
      }
      setChildren(scoreboard, ...match.settings.participants.map((_, index) => teamRow(match, index)));
      progress.style.transform = 'scaleX(0)';
      setVisible(matchPanel, false);
      setVisible(roundPanel, true);
      replayAnimation(ribbon, 'is-showing');
    },

    showAdventureEnd(match: MatchState, matchRole: MatchRole = 'local'): void {
      applyRole(matchRole);
      labelMatch(true);
      const first = match.settings.participants[0];
      if (first !== undefined) applySeatLook(matchSheet, lookOf(first));
      setChildren(championFace, icon('star', 'mc-icon mc-matchend__trophy'));
      setText(championTitle, T.adventure.completeTitle);
      setChildren(statsBody, ...standings(match).map((index) => statsRow(match, index, null)));
      showMatchPanel();
    },

    handleMatch: (action) => matchGroup.handle(action),

    setRole(next: MatchRole): void {
      if (next === role) return;
      applyRole(next);
      matchGroup.refresh();
    },

    hide(): void {
      setVisible(roundPanel, false);
      setVisible(matchPanel, false);
    },
  };
}
