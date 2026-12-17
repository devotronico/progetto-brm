import { AWAITED_PAD, SLOT_LOOKS, type DeviceId, type DeviceInfo, type SlotLook } from '../../contracts';
import { inviteUrl, roomSeatViews, roomStartBlocker, type RoomSeatView } from '../../net/protocol';
import { ADVENTURE_WORLDS } from '../../sim/adventure';
import { isSeatDevice, rowInMode, type LobbyRow, type OptionRow } from '../lobby';
import {
  canAdjustRoom,
  isRoomHost,
  roomRowEnabled,
  type RoomAction,
  type RoomCursor,
  type RoomView,
  type VoiceView,
} from '../room';
import { T, roundTimeLabel } from '../strings';
import { h, replayAnimation, setChildren, setText, setVisible } from './dom';
import { icon, type IconName } from './icons';
import {
  cpuSeat,
  createArenaCard,
  freeSeat,
  humanSeat,
  joinHintItems,
  remoteSeat,
  seatLeaveButton,
  type SeatControls,
} from './seatCards';
import { applySeatLook, button, garland, keycap, valueRow, type ValueRow } from './widgets';

export interface RoomScreenOptions {
  dispatch(action: RoomAction): void;
  describeDevice(device: DeviceId): DeviceInfo;
  /** "Copia link" was clicked. */
  onCopyLink(): void;
  /** The microphone button was clicked. */
  onMic(): void;
}

export interface RoomScreen {
  readonly el: HTMLElement;
  render(view: RoomView, cursor: RoomCursor): void;
  /** Rebuilds the "how to join" line from the devices that can be used right now. */
  setDevices(devices: readonly DeviceInfo[]): void;
  /** This computer's microphone, and who is heard right now. */
  setVoices(voices: VoiceView): void;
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
  /** Who sat there at the last render, to animate a new arrival. */
  occupant: string;
  /** The other computer whose player sits there, to show when its voice is heard. */
  peer: string | null;
}

/**
 * The room of an online match: its code and link for the others, the four seats -
 * players of this computer, players of the other computers, CPUs - and the match
 * options, which only the computer that created the room can change.
 */
export function createRoomScreen(options: RoomScreenOptions): RoomScreen {
  const { dispatch, describeDevice } = options;

  const hover = (element: HTMLElement, row: LobbyRow, seat?: number): void => {
    element.addEventListener('pointermove', () => dispatch({ type: 'hover', row, seat }));
  };

  // ───────────────────────────── head ─────────────────────────────

  const code = h('strong', { class: 'mc-room__code', 'aria-label': T.online.room.code });
  const link = h('span', { class: 'mc-room__link' });
  const copy = button(T.online.room.copy);
  copy.classList.add('mc-room__copy');
  copy.addEventListener('click', () => options.onCopyLink());
  const computers = h('span', { class: 'mc-room__computers' });
  const chooser = h('span', { class: 'mc-room__chooser' });

  // The microphone: off until the player turns it on, with V or with a click.
  const micIcon = h('span', { class: 'mc-room__mic-icon' });
  const micState = h('span', { class: 'mc-room__mic-state' });
  const mic = h(
    'button',
    {
      class: 'mc-button mc-room__mic',
      type: 'button',
      tabindex: -1,
      'aria-pressed': 'false',
      title: T.voice.keyHint,
    },
    micIcon,
    h('span', { class: 'mc-room__mic-text' }, h('span', { class: 'mc-room__mic-label' }, T.voice.mic), micState),
    keycap(T.voice.key),
  );
  mic.addEventListener('click', () => options.onMic());
  let voices: VoiceView = { mic: 'off', transmitting: false, unavailable: false, speaking: new Set() };
  let shownMicIcon: IconName | null = null;

  // ───────────────────────────── seats ─────────────────────────────

  const seats: SeatElements[] = SLOT_LOOKS.map((look) => {
    const el = h('div', { class: 'mc-seat' });
    applySeatLook(el, look);
    hover(el, 'seats', look.slot);
    return { el, shown: '', occupant: '', peer: null };
  });

  function drawSeat(target: SeatElements, look: SlotLook, seatView: RoomSeatView, view: RoomView): void {
    const { room, me } = view;
    let shown: string;
    let occupant = '';
    let draw: () => HTMLElement[];
    target.peer = null;
    if (seatView.kind === 'human') {
      const { peer, device } = seatView.seat;
      // A player switching controls has not just arrived; the controller a seat waited for has.
      occupant = device === AWAITED_PAD ? `${peer}|awaiting` : peer;
      if (peer === me && isSeatDevice(device)) {
        const info = device === AWAITED_PAD ? null : describeDevice(device);
        shown = info === null ? 'here|awaiting' : `here|${info.id}|${info.label}|${info.moveHint}|${info.bombHint}`;
        const controls: SeatControls = {
          change: (delta) => dispatch({ type: 'control', seat: look.slot, delta }),
          hover: () => dispatch({ type: 'hover', row: 'controls', seat: look.slot }),
        };
        draw = () =>
          humanSeat(
            look,
            info,
            controls,
            seatLeaveButton(() => dispatch({ type: 'freeSeat', seat: look.slot })),
          );
      } else {
        const entry = room.peers.find((other) => other.id === peer);
        const ping = entry?.ping ?? null;
        const heard = entry?.mic ?? false;
        target.peer = peer;
        shown = `remote|${occupant}|${ping}|${heard}`;
        draw = () => remoteSeat(look, ping, heard);
      }
    } else if (seatView.kind === 'cpu') {
      shown = `cpu|${room.options.difficulty}`;
      draw = () => cpuSeat(look, room.options.difficulty);
    } else {
      shown = 'free';
      draw = () => freeSeat();
    }
    if (shown === target.shown) return;
    const arrived = occupant !== '' && !occupant.endsWith('|awaiting') && occupant !== target.occupant;
    target.shown = shown;
    target.occupant = occupant;
    const remote = seatView.kind === 'human' && !shown.startsWith('here|');
    const awaiting = shown === 'here|awaiting';
    target.el.className = `mc-seat is-${seatView.kind}${remote ? ' is-remote' : ''}${awaiting ? ' is-awaiting' : ''}`;
    setChildren(target.el, ...draw());
    if (arrived) replayAnimation(target.el, 'is-joining');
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
  const modeNote = h('p', { class: 'mc-lobby__note', hidden: true }, T.lobby.adventureNote);

  // ───────────────────────────── start ─────────────────────────────

  const start = button(T.lobby.start, 'primary');
  start.classList.add('mc-lobby__start');
  start.addEventListener('click', () => dispatch({ type: 'requestStart' }));
  hover(start, 'start');
  const status = h('p', { class: 'mc-lobby__status' });
  const joinHints = h('div', { class: 'mc-lobby__join' });
  const navHint = h('p', { class: 'mc-hint' }, T.online.room.navHint);

  const el = h(
    'section',
    { class: 'mc-screen mc-lobby mc-room', hidden: true },
    garland('mc-garland--top'),
    h(
      'header',
      { class: 'mc-room__head' },
      h(
        'div',
        { class: 'mc-room__badge' },
        h('h2', { class: 'mc-heading mc-heading--light mc-room__title' }, T.online.room.title),
        code,
      ),
      mic,
      h(
        'div',
        { class: 'mc-room__share' },
        h('div', { class: 'mc-room__share-link' }, icon('online'), link, copy),
        h('p', { class: 'mc-room__facts' }, computers, chooser),
      ),
    ),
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

  function paintVoices(): void {
    const { mic: state, transmitting, unavailable, speaking } = voices;
    mic.classList.toggle('is-on', state === 'on');
    mic.classList.toggle('is-starting', state === 'starting');
    mic.classList.toggle('is-live', state === 'on' && transmitting);
    mic.classList.toggle('is-unavailable', unavailable && state === 'off');
    mic.setAttribute('aria-pressed', String(state !== 'off'));
    const shownIcon: IconName = state === 'off' ? 'micOff' : transmitting ? 'voice' : 'mic';
    if (shownIcon !== shownMicIcon) {
      shownMicIcon = shownIcon;
      setChildren(micIcon, icon(shownIcon));
    }
    setText(micState, state === 'on' ? T.common.on : state === 'starting' ? T.voice.starting : T.common.off);
    for (const seat of seats) {
      seat.el.classList.toggle('is-speaking', seat.peer !== null && speaking.has(seat.peer));
    }
  }

  function optionText(view: RoomView, row: OptionRow): string {
    const { options: values } = view.room;
    switch (row) {
      case 'mode':
        return T.modes[values.mode];
      case 'world':
        return T.lobby.worldValue(values.world, ADVENTURE_WORLDS[values.world]?.name ?? '');
      case 'cpu':
        return String(values.cpuCount);
      case 'difficulty':
        return T.difficulty[values.difficulty];
      case 'arena':
        return view.arenas.find((arena) => arena.id === values.arenaId)?.name ?? '';
      case 'rounds':
        return String(values.roundsToWin);
      case 'time':
        return roundTimeLabel(values.roundSeconds);
    }
  }

  return {
    el,

    render(view: RoomView, cursor: RoomCursor): void {
      const { room, me } = view;
      const host = isRoomHost(view);
      setText(code, room.code);
      setText(link, inviteUrl(window.location.href, room.code));
      setText(computers, T.online.room.computers(room.peers.length));
      setText(chooser, host ? T.online.room.youChoose : T.online.room.hostChooses);
      el.classList.toggle('is-host', host);

      const seatViews = roomSeatViews(room);
      seats.forEach((seat, index) => {
        drawSeat(seat, SLOT_LOOKS[index]!, seatViews[index]!, view);
        seat.el.classList.toggle('is-focused', cursor.row === 'seats' && cursor.seatCursor === index);
        seat.el
          .querySelector('.mc-seat__controls')
          ?.classList.toggle('is-focused', cursor.row === 'controls' && cursor.seatCursor === index);
      });
      paintVoices();

      for (const { row } of OPTION_ROWS) {
        const widget = rows.get(row);
        if (widget === undefined) continue;
        widget.setValue(optionText(view, row));
        widget.setArrows(canAdjustRoom(view, row, -1), canAdjustRoom(view, row, 1));
        // Greyed only when the host could not use it either; for the others the values are just shown.
        widget.el.classList.toggle('is-disabled', row === 'difficulty' && room.options.cpuCount === 0);
        widget.el.classList.toggle('is-readonly', !host);
        widget.el.classList.toggle('is-focused', cursor.row === row && roomRowEnabled(view, cursor, row));
        // The options of the other mode are not there at all.
        widget.el.hidden = !rowInMode(room.options.mode, row);
      }

      const adventure = room.options.mode === 'adventure';
      const world = ADVENTURE_WORLDS[room.options.world];
      const arena = view.arenas.find((entry) => entry.id === room.options.arenaId) ?? view.arenas[0];
      if (adventure && world !== undefined) arenaCard.showWorld(world);
      else if (arena !== undefined) arenaCard.show(arena);
      modeNote.hidden = !adventure;

      const blocker = roomStartBlocker(room);
      setVisible(start, host);
      start.classList.toggle('is-disabled', blocker !== null);
      start.classList.toggle('is-focused', cursor.row === 'start');
      start.setAttribute('aria-disabled', String(blocker !== null));
      const ready = host ? T.online.room.startHint : T.online.room.waiting;
      setText(status, blocker === null ? ready : T.lobby.blockers[blocker]);
      status.classList.toggle('is-ready', blocker === null);
      const seat = room.seats[cursor.seatCursor] ?? null;
      const onOwnSeat = seat !== null && seat.peer === me;
      setText(
        navHint,
        cursor.row === 'controls' && onOwnSeat
          ? T.online.room.navHintControls
          : cursor.row === 'seats' && onOwnSeat
            ? T.online.room.navHintSeat
            : T.online.room.navHint,
      );
    },

    setDevices(devices: readonly DeviceInfo[]): void {
      setChildren(joinHints, ...joinHintItems(devices));
    },

    setVoices(next: VoiceView): void {
      voices = next;
      paintVoices();
    },
  };
}
