/**
 * The room of an online match as a reducer, like the lobby of one computer
 * (lobby.ts) with the same rows and keys. The cursor belongs to this computer; the
 * seats and the options belong to the relay: what a press changes goes out as a
 * message (effect 'send') and comes back with the next state of the room. Only the
 * computer that created the room - its host - changes the options and starts.
 */
import { MATCH_DEFAULTS } from '../config';
import {
  AWAITED_PAD,
  BOT_DIFFICULTIES,
  GAME_MODES,
  type DeviceId,
  type MenuAction,
  type MicState,
  type SeatDevice,
  type SoundName,
} from '../contracts';
import { roomCpuLimit, roomStartBlocker, type ClientMessage, type RoomOptions, type RoomState } from '../net/protocol';
import type { ArenaDef } from '../sim/types';
import { stepFocus } from './focus';
import {
  LOBBY_ROWS,
  isGamepadDevice,
  isKeyboardDevice,
  isSeatDevice,
  rowInMode,
  stepOption,
  stepSeatDevice,
  type LobbyRow,
  type OptionRow,
} from './lobby';

/** Where this computer's cursor is. */
export interface RoomCursor {
  readonly row: LobbyRow;
  /** Seat the cursor is on while it is in the seat row, or whose controls it is on. */
  readonly seatCursor: number;
}

/** What the reducer reads: the room as the relay last sent it, and who this computer is. */
export interface RoomView {
  readonly room: RoomState;
  readonly me: string;
  /**
   * The arenas the Arena row goes through: the catalogue, then - for the host - its own custom
   * maps; the custom map of the room is always among them.
   */
  readonly arenas: readonly ArenaDef[];
  /** The worlds of the adventure this computer has unlocked: the host may start from any of them. */
  readonly worlds: number;
}

/** The voices of the room, as the room screen and the match show them (VoiceChat in contracts.ts). */
export interface VoiceView {
  readonly mic: MicState;
  /** This computer's microphone hears its player: the voice goes out. */
  readonly transmitting: boolean;
  /** The microphone cannot work on this page. */
  readonly unavailable: boolean;
  /** The other computers heard right now. */
  readonly speaking: ReadonlySet<string>;
}

export type RoomAction =
  /** A navigation action from a keyboard scheme or a gamepad. */
  | { type: 'menu'; action: MenuAction; device: DeviceId }
  /** Mouse: one of the arrows of an option row. */
  | { type: 'adjust'; row: OptionRow; delta: -1 | 1 }
  /** Mouse: one of the arrows of the controls of a seat of this computer. */
  | { type: 'control'; seat: number; delta: -1 | 1 }
  /** Mouse: the X of a seat of this computer. */
  | { type: 'freeSeat'; seat: number }
  /** Mouse: the start button. */
  | { type: 'requestStart' }
  /** Mouse: the pointer is over a row (and a seat, in the seat and controls rows). */
  | { type: 'hover'; row: LobbyRow; seat?: number }
  /** The set of connected devices changed: the seats of devices that are gone are given back. */
  | { type: 'syncDevices'; connected: readonly DeviceId[] };

export type RoomEffect =
  | { type: 'sound'; sound: SoundName }
  | { type: 'send'; message: ClientMessage }
  /** Leave the room. */
  | { type: 'exit' };

export interface RoomResult {
  cursor: RoomCursor;
  effects: RoomEffect[];
}

export const isRoomHost = (view: RoomView): boolean => view.room.host === view.me;

/** Like the lobby, the host's cursor never starts on the start button. */
export function createRoomCursor(host: boolean): RoomCursor {
  return { row: host ? 'arena' : 'seats', seatCursor: 0 };
}

/** Is the seat one of this computer's? */
export const isLocalSeat = (view: RoomView, slot: number): boolean => view.room.seats[slot]?.peer === view.me;

/**
 * The options belong to the host, each mode has its own, and the difficulty means nothing
 * without CPU opponents.
 */
function optionEnabled(view: RoomView, row: OptionRow): boolean {
  const { options } = view.room;
  return isRoomHost(view) && rowInMode(options.mode, row) && (row !== 'difficulty' || options.cpuCount > 0);
}

/**
 * Can this computer's cursor go on the row? The seats are everybody's, the controls
 * only on a seat of this computer, the options and the start the host's.
 */
export function roomRowEnabled(view: RoomView, cursor: RoomCursor, row: LobbyRow): boolean {
  switch (row) {
    case 'seats':
      return true;
    case 'controls':
      return isLocalSeat(view, cursor.seatCursor);
    case 'start':
      return isRoomHost(view);
    default:
      return optionEnabled(view, row);
  }
}

/** The seat of a device of this computer, or -1. */
export function localSeat(view: RoomView, device: SeatDevice): number {
  return view.room.seats.findIndex((seat) => seat !== null && seat.peer === view.me && seat.device === device);
}

/** The options after one step of a row, or null when the value is already at that end. The arenas wrap around. */
export function adjustRoomOptions(view: RoomView, row: OptionRow, delta: -1 | 1): RoomOptions | null {
  const { options, seats } = view.room;
  switch (row) {
    case 'mode': {
      const mode = stepOption(GAME_MODES, options.mode, delta);
      return mode === options.mode ? null : { ...options, mode };
    }
    case 'world': {
      const world = Math.min(Math.max(1, view.worlds) - 1, Math.max(0, options.world + delta));
      return world === options.world ? null : { ...options, world };
    }
    case 'cpu': {
      const cpuCount = Math.min(roomCpuLimit(seats), Math.max(0, options.cpuCount + delta));
      return cpuCount === options.cpuCount ? null : { ...options, cpuCount };
    }
    case 'difficulty': {
      if (options.cpuCount === 0) return null;
      const difficulty = stepOption(BOT_DIFFICULTIES, options.difficulty, delta);
      return difficulty === options.difficulty ? null : { ...options, difficulty };
    }
    case 'arena': {
      const count = view.arenas.length;
      if (count < 2) return null;
      const at = Math.max(
        0,
        view.arenas.findIndex((arena) => arena.id === options.arenaId),
      );
      const arena = view.arenas[(((at + delta) % count) + count) % count]!;
      // A custom map travels with the options: the other computers do not have it.
      const { map: _previous, ...rest } = options;
      return arena.custom === true ? { ...rest, arenaId: arena.id, map: arena } : { ...rest, arenaId: arena.id };
    }
    case 'rounds': {
      const roundsToWin = stepOption(MATCH_DEFAULTS.roundsToWinOptions, options.roundsToWin, delta);
      return roundsToWin === options.roundsToWin ? null : { ...options, roundsToWin };
    }
    case 'time': {
      const roundSeconds = stepOption(MATCH_DEFAULTS.roundSecondsOptions, options.roundSeconds, delta);
      return roundSeconds === options.roundSeconds ? null : { ...options, roundSeconds };
    }
  }
}

/** Can the host still move this value that way? (Drives the greyed arrows.) */
export function canAdjustRoom(view: RoomView, row: OptionRow, delta: -1 | 1): boolean {
  return optionEnabled(view, row) && adjustRoomOptions(view, row, delta) !== null;
}

// ───────────────────────────── reducer ─────────────────────────────

const sound = (name: SoundName): RoomEffect => ({ type: 'sound', sound: name });
const send = (message: ClientMessage): RoomEffect => ({ type: 'send', message });
const unchanged = (cursor: RoomCursor): RoomResult => ({ cursor, effects: [] });

/**
 * A cursor on a row this computer can no longer use goes back to the seats: the room
 * changed hands, or the seat whose controls it was on is no longer this computer's.
 */
export function settleRoomCursor(view: RoomView, cursor: RoomCursor): RoomCursor {
  return roomRowEnabled(view, cursor, cursor.row) ? cursor : { ...cursor, row: 'seats' };
}

function moveCursor(view: RoomView, cursor: RoomCursor, delta: -1 | 1): RoomResult {
  const enabled = LOBBY_ROWS.map((row) => roomRowEnabled(view, cursor, row));
  const row = LOBBY_ROWS[stepFocus(enabled, LOBBY_ROWS.indexOf(cursor.row), delta, true)]!;
  return row === cursor.row ? unchanged(cursor) : { cursor: { ...cursor, row }, effects: [sound('uiMove')] };
}

function adjust(view: RoomView, cursor: RoomCursor, row: OptionRow, delta: -1 | 1): RoomResult {
  const options = adjustRoomOptions(view, row, delta);
  if (options === null) return unchanged(cursor);
  return { cursor, effects: [sound('uiMove'), send({ type: 'options', options })] };
}

/** A player of this computer switches controls (stepSeatDevice); the relay keeps the seat and tells everybody. */
function changeControl(view: RoomView, cursor: RoomCursor, slot: number, delta: -1 | 1): RoomResult {
  const seat = view.room.seats[slot];
  if (seat === null || seat === undefined || seat.peer !== view.me || !isSeatDevice(seat.device)) {
    return unchanged(cursor);
  }
  const others = view.room.seats.flatMap((other, index) =>
    other !== null && index !== slot && other.peer === view.me ? [other.device] : [],
  );
  const device = stepSeatDevice(seat.device, others, delta);
  if (device === seat.device) return unchanged(cursor);
  return { cursor, effects: [sound('uiMove'), send({ type: 'device', slot, device })] };
}

function moveSideways(view: RoomView, cursor: RoomCursor, delta: -1 | 1): RoomResult {
  if (cursor.row === 'start') return unchanged(cursor);
  if (cursor.row === 'seats') {
    const seatCursor = Math.min(view.room.seats.length - 1, Math.max(0, cursor.seatCursor + delta));
    return seatCursor === cursor.seatCursor
      ? unchanged(cursor)
      : { cursor: { ...cursor, seatCursor }, effects: [sound('uiMove')] };
  }
  if (cursor.row === 'controls') return changeControl(view, cursor, cursor.seatCursor, delta);
  return adjust(view, cursor, cursor.row, delta);
}

/**
 * The relay seats the device and tells everybody; the sound comes with that news. A
 * controller goes to a seat of this computer that waits for one, if there is any.
 */
function join(view: RoomView, cursor: RoomCursor, device: DeviceId): RoomResult {
  const awaiting = isGamepadDevice(device) ? localSeat(view, AWAITED_PAD) : -1;
  if (awaiting >= 0) return { cursor, effects: [send({ type: 'device', slot: awaiting, device })] };
  if (!view.room.seats.includes(null)) return unchanged(cursor);
  return { cursor, effects: [send({ type: 'seat', device })] };
}

function unseat(view: RoomView, cursor: RoomCursor, slot: number): RoomResult {
  if (view.room.seats[slot]?.peer !== view.me) return unchanged(cursor);
  return { cursor, effects: [send({ type: 'unseat', slot })] };
}

function start(view: RoomView, cursor: RoomCursor): RoomResult {
  if (!isRoomHost(view) || roomStartBlocker(view.room) !== null) return unchanged(cursor);
  return { cursor, effects: [send({ type: 'start' })] };
}

/** As in the lobby: a seated device of the host may start; Esc, P and Pause count for any keyboard of a seated keyboard player. */
function mayStart(view: RoomView, device: DeviceId): boolean {
  if (localSeat(view, device) >= 0) return true;
  return (
    isKeyboardDevice(device) &&
    view.room.seats.some((seat) => seat !== null && seat.peer === view.me && isKeyboardDevice(seat.device))
  );
}

function reduceMenu(view: RoomView, cursor: RoomCursor, action: MenuAction, device: DeviceId): RoomResult {
  const seat = localSeat(view, device);
  switch (action) {
    case 'up':
      return moveCursor(view, cursor, -1);
    case 'down':
      return moveCursor(view, cursor, 1);
    case 'left':
      return moveSideways(view, cursor, -1);
    case 'right':
      return moveSideways(view, cursor, 1);
    case 'confirm':
      if (seat < 0) return join(view, cursor, device);
      if (cursor.row === 'start') return start(view, cursor);
      if (cursor.row === 'seats') return unseat(view, cursor, cursor.seatCursor);
      return unchanged(cursor);
    case 'start':
      return mayStart(view, device) ? start(view, cursor) : unchanged(cursor);
    case 'back':
      // A pad first gives its seat back; the keyboard's Escape leaves the room.
      if (seat >= 0 && !isKeyboardDevice(device)) return unseat(view, cursor, seat);
      return { cursor, effects: [sound('uiBack'), { type: 'exit' }] };
  }
}

export function reduceRoom(view: RoomView, previous: RoomCursor, action: RoomAction): RoomResult {
  const cursor = settleRoomCursor(view, previous);
  switch (action.type) {
    case 'menu':
      return reduceMenu(view, cursor, action.action, action.device);
    case 'adjust': {
      if (!optionEnabled(view, action.row)) return unchanged(cursor);
      const focused: RoomCursor = cursor.row === action.row ? cursor : { ...cursor, row: action.row };
      return adjust(view, focused, action.row, action.delta);
    }
    case 'control': {
      // Like the arrows of an option row, these bring the cursor along.
      const focused: RoomCursor = { row: 'controls', seatCursor: action.seat };
      if (!roomRowEnabled(view, focused, 'controls')) return unchanged(cursor);
      return changeControl(view, focused, action.seat, action.delta);
    }
    case 'freeSeat':
      return unseat(view, cursor, action.seat);
    case 'requestStart':
      return start(view, cursor);
    case 'hover': {
      const onSeat = action.row === 'seats' || action.row === 'controls';
      const seatCursor = onSeat && action.seat !== undefined ? action.seat : cursor.seatCursor;
      const target: RoomCursor = { row: action.row, seatCursor };
      if (!roomRowEnabled(view, target, action.row)) return unchanged(cursor);
      if (action.row === cursor.row && seatCursor === cursor.seatCursor) return unchanged(cursor);
      return { cursor: target, effects: [sound('uiMove')] };
    }
    case 'syncDevices': {
      // A seat that waits for a controller has no device to lose.
      const effects = view.room.seats.flatMap((seat, slot): RoomEffect[] =>
        seat !== null &&
        seat.peer === view.me &&
        seat.device !== AWAITED_PAD &&
        !(action.connected as readonly string[]).includes(seat.device)
          ? [send({ type: 'unseat', slot })]
          : [],
      );
      return { cursor, effects };
    }
  }
}
