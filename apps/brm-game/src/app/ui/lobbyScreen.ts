import { AWAITED_PAD, SLOT_LOOKS, type DeviceId, type DeviceInfo, type SlotLook } from '../../contracts';
import { ADVENTURE_WORLDS } from '../../sim/adventure';
import type { ArenaDef } from '../../sim/types';
import {
  canAdjust,
  isRowEnabled,
  rowInMode,
  seatViews,
  startBlocker,
  type LobbyAction,
  type LobbyRow,
  type LobbyState,
  type OptionRow,
  type SeatView,
} from '../lobby';
import { T, roundTimeLabel } from '../strings';
import { h, replayAnimation, setChildren, setText } from './dom';
import {
  cpuSeat,
  createArenaCard,
  freeSeat,
  humanSeat,
  joinHintItems,
  seatLeaveButton,
  type SeatControls,
} from './seatCards';
import { applySeatLook, button, garland, valueRow, type ValueRow } from './widgets';

export interface LobbyScreenOptions {
  /** The arenas the Arena row goes through, in order: the catalogue, then the custom maps (they change). */
  arenas(): readonly ArenaDef[];
  dispatch(action: LobbyAction): void;
  describeDevice(device: DeviceId): DeviceInfo;
}

export interface LobbyScreen {
  readonly el: HTMLElement;
  render(state: LobbyState): void;
  /** Rebuilds the "how to join" line from the devices that can be used right now. */
  setDevices(devices: readonly DeviceInfo[]): void;
}

const OPTION_ROWS: readonly { row: OptionRow; label: string }[] = [
  { row: 'mode', label: T.lobby.rows.mode },
  { row: 'cpu', label: T.lobby.rows.cpu },
  { row: 'difficulty', label: T.lobby.rows.difficulty },
  { row: 'arena', label: T.lobby.rows.arena },
  { row: 'world', label: T.lobby.rows.world },
  { row: 'rounds', label: T.lobby.rows.rounds },
  { row: 'time', label: T.lobby.rows.time },
];

interface SeatElements {
  readonly el: HTMLElement;
  /** What the seat showed at the last render, to redraw only real changes. */
  shown: string;
  /** Who sat there at the last render - 'free', 'cpu', 'awaiting' or 'human' - to animate an arrival. */
  occupant: string;
}

export function createLobbyScreen(options: LobbyScreenOptions): LobbyScreen {
  const { dispatch, describeDevice } = options;

  const hover = (element: HTMLElement, row: LobbyRow, seat?: number): void => {
    element.addEventListener('pointermove', () => dispatch({ type: 'hover', row, seat }));
  };

  // ───────────────────────────── seats ─────────────────────────────

  const seats: SeatElements[] = SLOT_LOOKS.map((look) => {
    const el = h('div', { class: 'mc-seat' });
    applySeatLook(el, look);
    hover(el, 'seats', look.slot);
    return { el, shown: '', occupant: '' };
  });

  function drawSeat(target: SeatElements, look: SlotLook, view: SeatView, state: LobbyState): void {
    const played = view.kind === 'human' ? view.device : null;
    const device = played === null || played === AWAITED_PAD ? null : describeDevice(played);
    const occupant = played === null ? view.kind : played === AWAITED_PAD ? 'awaiting' : 'human';
    const shown =
      device !== null
        ? `human|${device.id}|${device.label}|${device.moveHint}|${device.bombHint}`
        : `${occupant}|${state.difficulty}`;
    if (shown === target.shown) return;
    // A player sitting down, or the controller the seat waited for; not a player switching controls.
    const arrived = occupant === 'human' && target.occupant !== 'human';
    target.shown = shown;
    target.occupant = occupant;
    target.el.className = `mc-seat is-${view.kind}${occupant === 'awaiting' ? ' is-awaiting' : ''}`;

    if (view.kind === 'human') {
      const leave = seatLeaveButton(() => dispatch({ type: 'freeSeat', seat: look.slot }));
      const controls: SeatControls = {
        change: (delta) => dispatch({ type: 'control', seat: look.slot, delta }),
        hover: () => dispatch({ type: 'hover', row: 'controls', seat: look.slot }),
      };
      setChildren(target.el, ...humanSeat(look, device, controls, leave));
      if (arrived) replayAnimation(target.el, 'is-joining');
    } else if (view.kind === 'cpu') {
      setChildren(target.el, ...cpuSeat(look, state.difficulty));
    } else {
      setChildren(target.el, ...freeSeat());
    }
  }

  // ───────────────────────────── options ─────────────────────────────

  const rows = new Map<OptionRow, ValueRow>(
    OPTION_ROWS.map(({ row, label }) => {
      const widget = valueRow(label, (delta) => dispatch({ type: 'adjust', row, delta }));
      hover(widget.el, row);
      return [row, widget];
    }),
  );

  const arenaCard = createArenaCard();
  const modeNote = h('p', { class: 'mc-lobby__note', hidden: true });

  // ───────────────────────────── start ─────────────────────────────

  const start = button(T.lobby.start, 'primary');
  start.classList.add('mc-lobby__start');
  start.addEventListener('click', () => dispatch({ type: 'requestStart' }));
  hover(start, 'start');
  const status = h('p', { class: 'mc-lobby__status' });
  const joinHints = h('div', { class: 'mc-lobby__join' });
  const navHint = h('p', { class: 'mc-hint' }, T.lobby.navHint);

  const el = h(
    'section',
    { class: 'mc-screen mc-lobby', hidden: true },
    garland('mc-garland--top'),
    h('h2', { class: 'mc-heading mc-heading--light mc-lobby__title' }, T.lobby.title),
    h('div', { class: 'mc-seats' }, ...seats.map((seat) => seat.el)),
    h(
      'div',
      { class: 'mc-lobby__body' },
      h(
        'div',
        { class: 'mc-sheet mc-lobby__options' },
        h('div', { class: 'mc-rows' }, ...OPTION_ROWS.map(({ row }) => rows.get(row)?.el)),
        modeNote,
      ),
      arenaCard.el,
    ),
    h('div', { class: 'mc-lobby__foot' }, start, status),
    h('div', { class: 'mc-lobby__hints' }, joinHints, navHint),
  );

  function optionText(state: LobbyState, row: OptionRow, arenas: readonly ArenaDef[]): string {
    switch (row) {
      case 'mode':
        return T.modes[state.mode];
      case 'world':
        return T.lobby.worldValue(state.world, ADVENTURE_WORLDS[state.world]?.name ?? '');
      case 'cpu':
        return String(state.cpuCount);
      case 'difficulty':
        return T.difficulty[state.difficulty];
      case 'arena':
        return (arenas[state.arenaIndex] ?? arenas[0])?.name ?? '';
      case 'rounds':
        return String(state.roundsToWin);
      case 'time':
        return roundTimeLabel(state.roundSeconds);
    }
  }

  return {
    el,

    render(state: LobbyState): void {
      const arenas = options.arenas();
      const views = seatViews(state);
      seats.forEach((seat, index) => {
        drawSeat(seat, SLOT_LOOKS[index]!, views[index]!, state);
        seat.el.classList.toggle('is-focused', state.row === 'seats' && state.seatCursor === index);
        seat.el
          .querySelector('.mc-seat__controls')
          ?.classList.toggle('is-focused', state.row === 'controls' && state.seatCursor === index);
      });

      for (const { row } of OPTION_ROWS) {
        const widget = rows.get(row);
        if (widget === undefined) continue;
        const enabled = isRowEnabled(state, row);
        widget.setValue(optionText(state, row, arenas));
        widget.setArrows(
          enabled && canAdjust(state, row, -1, arenas.length),
          enabled && canAdjust(state, row, 1, arenas.length),
        );
        widget.el.classList.toggle('is-disabled', !enabled);
        widget.el.classList.toggle('is-focused', state.row === row);
        // The options of the other mode are not there at all.
        widget.el.hidden = !rowInMode(state.mode, row);
      }

      const world = ADVENTURE_WORLDS[state.world];
      const arena = arenas[state.arenaIndex] ?? arenas[0];
      if (state.mode === 'adventure' && world !== undefined) arenaCard.showWorld(world);
      else if (arena !== undefined) arenaCard.show(arena);
      setText(
        modeNote,
        state.mode === 'adventure' ? `${T.lobby.adventureNote} ${T.lobby.worldLocked(state.worlds)}` : '',
      );
      modeNote.hidden = state.mode !== 'adventure';

      const blocker = startBlocker(state);
      start.classList.toggle('is-disabled', blocker !== null);
      start.classList.toggle('is-focused', state.row === 'start');
      start.setAttribute('aria-disabled', String(blocker !== null));
      setText(status, blocker === null ? T.lobby.ready : T.lobby.blockers[blocker]);
      status.classList.toggle('is-ready', blocker === null);
      // On a player's seat, down reaches its controls and the action key gives the seat back:
      // say so where the keys are explained.
      const onPlayer = state.row === 'seats' && (state.seats[state.seatCursor] ?? null) !== null;
      setText(
        navHint,
        state.row === 'controls' ? T.lobby.navHintControls : onPlayer ? T.lobby.navHintSeat : T.lobby.navHint,
      );
    },

    setDevices(devices: readonly DeviceInfo[]): void {
      setChildren(joinHints, ...joinHintItems(devices));
    },
  };
}
