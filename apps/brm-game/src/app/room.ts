/**
 * The room of an online match as a reducer, like the lobby of one computer
 * (lobby.ts) with the same rows and keys. The cursor belongs to this computer; the
 * seats and the options belong to the relay: what a press changes goes out as a
 * message (effect 'send') and comes back with the next state of the room. Only the
 * computer that created the room - its host - changes the options and starts.
 */
import { MATCH_DEFAULTS } from '../config';
import { BOT_DIFFICULTIES, KEYBOARD_DEVICES, type DeviceId, type MenuAction, type SoundName } from '../contracts';
import { roomCpuLimit, roomStartBlocker, type ClientMessage, type RoomOptions, type RoomState } from '../net/protocol';
import type { ArenaDef } from '../sim/types';
import { stepFocus } from './focus';
import { LOBBY_ROWS, stepOption, type LobbyRow, type OptionRow } from './lobby';

/** Where this computer's cursor is. */
export interface RoomCursor {
  readonly row: LobbyRow;
  /** Seat the cursor is on while it is in the seat row. */
  readonly seatCursor: number;
}

/** What the reducer reads: the room as the relay last sent it, and who this computer is. */
export interface RoomView {
  readonly room: RoomState;
  readonly me: string;
  readonly arenas: readonly ArenaDef[];
}

export type RoomAction =
  /** A navigation action from a keyboard scheme or a gamepad. */
  | { type: 'menu'; action: MenuAction; device: DeviceId }
  /** Mouse: one of the arrows of an option row. */
  | { type: 'adjust'; row: OptionRow; delta: -1 | 1 }
  /** Mouse: the X of a seat of this computer. */
  | { type: 'freeSeat'; seat: number }
  /** Mouse: the start button. */
  | { type: 'requestStart' }
  /** Mouse: the pointer is over a row (and a seat, in the seat row). */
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

const isKeyboard = (device: DeviceId): boolean => (KEYBOARD_DEVICES as readonly DeviceId[]).includes(device);

export const isRoomHost = (view: RoomView): boolean => view.room.host === view.me;

/** Like the lobby, the host's cursor never starts on the start button. */
export function createRoomCursor(host: boolean): RoomCursor {
  return { row: host ? 'arena' : 'seats', seatCursor: 0 };
}

/** The options and the start belong to the host: for the others only the seats can be chosen. */
export function roomRowEnabled(view: RoomView, row: LobbyRow): boolean {
  if (row === 'seats') return true;
  if (!isRoomHost(view)) return false;
  return row !== 'difficulty' || view.room.options.cpuCount > 0;
}

/** The seat of a device of this computer, or -1. */
export function localSeat(view: RoomView, device: DeviceId): number {
  return view.room.seats.findIndex((seat) => seat !== null && seat.peer === view.me && seat.device === device);
}

/** The options after one step of a row, or null when the value is already at that end. The arenas wrap around. */
export function adjustRoomOptions(view: RoomView, row: OptionRow, delta: -1 | 1): RoomOptions | null {
  const { options, seats } = view.room;
  switch (row) {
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
      return { ...options, arenaId: arena.id };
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
  return roomRowEnabled(view, row) && adjustRoomOptions(view, row, delta) !== null;
}

// ───────────────────────────── reducer ─────────────────────────────

const sound = (name: SoundName): RoomEffect => ({ type: 'sound', sound: name });
const send = (message: ClientMessage): RoomEffect => ({ type: 'send', message });
const unchanged = (cursor: RoomCursor): RoomResult => ({ cursor, effects: [] });

/** A cursor on a row this computer can no longer use (the room changed hands) goes back to the seats. */
export function settleRoomCursor(view: RoomView, cursor: RoomCursor): RoomCursor {
  return roomRowEnabled(view, cursor.row) ? cursor : { ...cursor, row: 'seats' };
}

function moveCursor(view: RoomView, cursor: RoomCursor, delta: -1 | 1): RoomResult {
  const enabled = LOBBY_ROWS.map((row) => roomRowEnabled(view, row));
  const row = LOBBY_ROWS[stepFocus(enabled, LOBBY_ROWS.indexOf(cursor.row), delta, true)]!;
  return row === cursor.row ? unchanged(cursor) : { cursor: { ...cursor, row }, effects: [sound('uiMove')] };
}

function adjust(view: RoomView, cursor: RoomCursor, row: OptionRow, delta: -1 | 1): RoomResult {
  const options = adjustRoomOptions(view, row, delta);
  if (options === null) return unchanged(cursor);
  return { cursor, effects: [sound('uiMove'), send({ type: 'options', options })] };
}

function moveSideways(view: RoomView, cursor: RoomCursor, delta: -1 | 1): RoomResult {
  if (cursor.row === 'start') return unchanged(cursor);
  if (cursor.row === 'seats') {
    const seatCursor = Math.min(view.room.seats.length - 1, Math.max(0, cursor.seatCursor + delta));
    return seatCursor === cursor.seatCursor
      ? unchanged(cursor)
      : { cursor: { ...cursor, seatCursor }, effects: [sound('uiMove')] };
  }
  return adjust(view, cursor, cursor.row, delta);
}

/** The relay seats the device and tells everybody; the sound comes with that news. */
function join(view: RoomView, cursor: RoomCursor, device: DeviceId): RoomResult {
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
    isKeyboard(device) &&
    view.room.seats.some((seat) => seat !== null && seat.peer === view.me && isKeyboard(seat.device as DeviceId))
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
      if (seat >= 0 && !isKeyboard(device)) return unseat(view, cursor, seat);
      return { cursor, effects: [sound('uiBack'), { type: 'exit' }] };
  }
}

export function reduceRoom(view: RoomView, previous: RoomCursor, action: RoomAction): RoomResult {
  const cursor = settleRoomCursor(view, previous);
  switch (action.type) {
    case 'menu':
      return reduceMenu(view, cursor, action.action, action.device);
    case 'adjust': {
      if (!roomRowEnabled(view, action.row)) return unchanged(cursor);
      const focused: RoomCursor = cursor.row === action.row ? cursor : { ...cursor, row: action.row };
      return adjust(view, focused, action.row, action.delta);
    }
    case 'freeSeat':
      return unseat(view, cursor, action.seat);
    case 'requestStart':
      return start(view, cursor);
    case 'hover': {
      if (!roomRowEnabled(view, action.row)) return unchanged(cursor);
      const seatCursor = action.row === 'seats' && action.seat !== undefined ? action.seat : cursor.seatCursor;
      if (action.row === cursor.row && seatCursor === cursor.seatCursor) return unchanged(cursor);
      return { cursor: { ...cursor, row: action.row, seatCursor }, effects: [sound('uiMove')] };
    }
    case 'syncDevices': {
      const effects = view.room.seats.flatMap((seat, slot): RoomEffect[] =>
        seat !== null && seat.peer === view.me && !(action.connected as readonly string[]).includes(seat.device)
          ? [send({ type: 'unseat', slot })]
          : [],
      );
      return { cursor, effects };
    }
  }
}
