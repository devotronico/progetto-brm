import { SLOT_LOOKS, type DeviceId, type DeviceInfo, type SlotLook } from '../../contracts';
import type { ArenaDef } from '../../sim/types';
import {
  canAdjust,
  isRowEnabled,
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
import { icon, portrait } from './icons';
import { deviceKeys, joinControl } from './keyHints';
import { miniMap } from './miniMap';
import { applySeatLook, button, garland, keycap, valueRow, type ValueRow } from './widgets';

export interface LobbyScreenOptions {
  /** The arena catalogue, in the order the Arena row goes through it. */
  readonly arenas: readonly ArenaDef[];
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
  { row: 'cpu', label: T.lobby.rows.cpu },
  { row: 'difficulty', label: T.lobby.rows.difficulty },
  { row: 'arena', label: T.lobby.rows.arena },
  { row: 'rounds', label: T.lobby.rows.rounds },
  { row: 'time', label: T.lobby.rows.time },
];

interface SeatElements {
  readonly el: HTMLElement;
  /** What the seat showed at the last render, to redraw (and animate) only real changes. */
  shown: string;
}

export function createLobbyScreen(options: LobbyScreenOptions): LobbyScreen {
  const { arenas, dispatch, describeDevice } = options;

  const hover = (element: HTMLElement, row: LobbyRow, seat?: number): void => {
    element.addEventListener('pointermove', () => dispatch({ type: 'hover', row, seat }));
  };

  // ───────────────────────────── seats ─────────────────────────────

  const seats: SeatElements[] = SLOT_LOOKS.map((look) => {
    const el = h('div', { class: 'mc-seat' });
    applySeatLook(el, look);
    hover(el, 'seats', look.slot);
    return { el, shown: '' };
  });

  function leaveButton(seat: number): HTMLButtonElement {
    const el = h(
      'button',
      { class: 'mc-seat__leave', type: 'button', tabindex: -1, 'aria-label': T.lobby.seatLeave },
      icon('close'),
    );
    el.addEventListener('click', () => dispatch({ type: 'freeSeat', seat }));
    return el;
  }

  function drawSeat(target: SeatElements, look: SlotLook, view: SeatView, state: LobbyState): void {
    const device = view.kind === 'human' ? describeDevice(view.device) : null;
    const shown =
      device !== null
        ? `human|${device.id}|${device.label}|${device.moveHint}|${device.bombHint}`
        : `${view.kind}|${state.difficulty}`;
    if (shown === target.shown) return;
    const joined = device !== null && !target.shown.startsWith(`human|${device.id}|`);
    target.shown = shown;
    target.el.className = `mc-seat is-${view.kind}`;

    if (device !== null) {
      const keys = deviceKeys(device);
      setChildren(
        target.el,
        h('div', { class: 'mc-seat__face' }, portrait(look, 'human')),
        h(
          'div',
          { class: 'mc-seat__info' },
          h(
            'div',
            { class: 'mc-seat__title' },
            h('span', { class: 'mc-tag' }, T.tags.human(look.slot)),
            h('span', { class: 'mc-seat__name' }, look.name),
          ),
          h(
            'div',
            { class: 'mc-seat__device' },
            icon(device.kind === 'gamepad' ? 'gamepad' : 'keyboard'),
            device.label,
          ),
          h('div', { class: 'mc-seat__keys' }, h('span', {}, T.lobby.move), keycap(keys.move)),
          h('div', { class: 'mc-seat__keys' }, h('span', {}, T.lobby.action), keycap(keys.action)),
        ),
        leaveButton(look.slot),
      );
      if (joined) replayAnimation(target.el, 'is-joining');
    } else if (view.kind === 'cpu') {
      setChildren(
        target.el,
        h('div', { class: 'mc-seat__face' }, portrait(look, 'cpu')),
        h(
          'div',
          { class: 'mc-seat__info' },
          h(
            'div',
            { class: 'mc-seat__title' },
            h('span', { class: 'mc-tag' }, T.tags.cpu),
            h('span', { class: 'mc-seat__name' }, look.name),
          ),
          h('div', { class: 'mc-seat__device' }, icon('gear'), T.lobby.seatCpuHint),
          h('div', { class: 'mc-seat__keys' }, h('span', {}, T.difficulty[state.difficulty])),
        ),
      );
    } else {
      setChildren(
        target.el,
        h('div', { class: 'mc-seat__face mc-seat__face--empty' }, h('span', {}, '+')),
        h(
          'div',
          { class: 'mc-seat__info' },
          h('div', { class: 'mc-seat__title' }, h('span', { class: 'mc-seat__name' }, T.lobby.seatFree)),
          h('div', { class: 'mc-seat__invite' }, T.lobby.seatFreeHint),
        ),
      );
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

  const arenaName = h('strong', { class: 'mc-arena__name' });
  const arenaBlurb = h('p', { class: 'mc-arena__blurb' });
  const arenaSize = h('span', { class: 'mc-arena__size' });
  const arenaMap = h('div', { class: 'mc-arena__map' });
  const maps = new Map<string, SVGSVGElement>();
  let shownArena: ArenaDef | null = null;

  function drawArena(arena: ArenaDef): void {
    if (arena === shownArena) return;
    shownArena = arena;
    let map = maps.get(arena.id);
    if (map === undefined) {
      map = miniMap(arena);
      maps.set(arena.id, map);
    }
    setChildren(arenaMap, map);
    setText(arenaName, arena.name);
    setText(arenaBlurb, arena.blurb);
    setText(arenaSize, T.lobby.arenaSize(arena.cols, arena.rows));
  }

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
      ),
      h(
        'div',
        { class: 'mc-sheet mc-arena' },
        arenaMap,
        h('div', { class: 'mc-arena__text' }, arenaName, arenaSize, arenaBlurb),
      ),
    ),
    h('div', { class: 'mc-lobby__foot' }, start, status),
    h('div', { class: 'mc-lobby__hints' }, joinHints, navHint),
  );

  function optionText(state: LobbyState, row: OptionRow): string {
    switch (row) {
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
      const views = seatViews(state);
      seats.forEach((seat, index) => {
        drawSeat(seat, SLOT_LOOKS[index]!, views[index]!, state);
        seat.el.classList.toggle('is-focused', state.row === 'seats' && state.seatCursor === index);
      });

      for (const { row } of OPTION_ROWS) {
        const widget = rows.get(row);
        if (widget === undefined) continue;
        const enabled = isRowEnabled(state, row);
        widget.setValue(optionText(state, row));
        widget.setArrows(
          enabled && canAdjust(state, row, -1, arenas.length),
          enabled && canAdjust(state, row, 1, arenas.length),
        );
        widget.el.classList.toggle('is-disabled', !enabled);
        widget.el.classList.toggle('is-focused', state.row === row);
      }

      const arena = arenas[state.arenaIndex] ?? arenas[0];
      if (arena !== undefined) drawArena(arena);

      const blocker = startBlocker(state);
      start.classList.toggle('is-disabled', blocker !== null);
      start.classList.toggle('is-focused', state.row === 'start');
      start.setAttribute('aria-disabled', String(blocker !== null));
      setText(status, blocker === null ? T.lobby.ready : T.lobby.blockers[blocker]);
      status.classList.toggle('is-ready', blocker === null);
      // On a player's seat, the action key gives the seat back: say so where the keys are explained.
      const onPlayer = state.row === 'seats' && (state.seats[state.seatCursor] ?? null) !== null;
      setText(navHint, onPlayer ? T.lobby.navHintSeat : T.lobby.navHint);
    },

    setDevices(devices: readonly DeviceInfo[]): void {
      setChildren(
        joinHints,
        h('span', { class: 'mc-lobby__join-title' }, T.lobby.joinTitle),
        ...devices.map((device) =>
          h(
            'span',
            { class: 'mc-lobby__join-item' },
            icon(device.kind === 'gamepad' ? 'gamepad' : 'keyboard'),
            h('span', {}, device.label),
            keycap(joinControl(device)),
          ),
        ),
      );
    },
  };
}
