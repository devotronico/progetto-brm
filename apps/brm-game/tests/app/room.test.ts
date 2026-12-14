import { describe, expect, it } from 'vitest';
import {
  adjustRoomOptions,
  createRoomCursor,
  reduceRoom,
  roomRowEnabled,
  type RoomAction,
  type RoomCursor,
  type RoomResult,
  type RoomView,
} from '../../src/app/room';
import { DEFAULT_ROOM_OPTIONS, type RoomOptions, type RoomSeat, type RoomState } from '../../src/net/protocol';
import { ARENAS } from '../../src/sim/arenas';

const seat = (peer: string, device: string): RoomSeat => ({ peer, device });

function view(
  me: string,
  seats: (RoomSeat | null)[] = [null, null, null, null],
  options: Partial<RoomOptions> = {},
): RoomView {
  const room: RoomState = {
    code: 'KPQR',
    host: 'host',
    peers: [
      { id: 'host', ping: 10 },
      { id: 'guest', ping: 20 },
    ],
    seats,
    options: { ...DEFAULT_ROOM_OPTIONS, ...options },
    phase: 'lobby',
  };
  return { room, me, arenas: ARENAS };
}

const sent = (result: RoomResult) =>
  result.effects.flatMap((effect) => (effect.type === 'send' ? [effect.message] : []));

type MenuAction = Extract<RoomAction, { type: 'menu' }>;
const menu = (action: MenuAction): MenuAction => action;

describe('the room', () => {
  it('lets only the host near the options and the start', () => {
    const host = view('host');
    const guest = view('guest');
    expect(roomRowEnabled(host, 'arena')).toBe(true);
    expect(roomRowEnabled(host, 'start')).toBe(true);
    expect(roomRowEnabled(host, 'difficulty')).toBe(false);
    expect(roomRowEnabled(guest, 'arena')).toBe(false);
    expect(roomRowEnabled(guest, 'start')).toBe(false);
    expect(createRoomCursor(true).row).toBe('arena');
    expect(createRoomCursor(false).row).toBe('seats');
    // A guest's cursor has nowhere else to go.
    const moved = reduceRoom(guest, createRoomCursor(false), menu({ type: 'menu', action: 'down', device: 'kb1' }));
    expect(moved.cursor.row).toBe('seats');
    expect(reduceRoom(guest, createRoomCursor(false), { type: 'adjust', row: 'cpu', delta: 1 }).effects).toEqual([]);
  });

  it('sends the host options, one step at a time', () => {
    const host = view('host', [seat('host', 'kb1'), null, null, null]);
    const cursor: RoomCursor = { row: 'cpu', seatCursor: 0 };
    const result = reduceRoom(host, cursor, menu({ type: 'menu', action: 'right', device: 'kb1' }));
    expect(result.effects).toEqual([
      { type: 'sound', sound: 'uiMove' },
      { type: 'send', message: { type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, cpuCount: 1 } } },
    ]);
    // Already at the end: nothing to send.
    expect(reduceRoom(host, cursor, menu({ type: 'menu', action: 'left', device: 'kb1' })).effects).toEqual([]);
  });

  it('goes round the arenas and stops the other values at their ends', () => {
    const host = view('host', undefined, { arenaId: ARENAS[0]!.id, roundsToWin: 5 });
    expect(adjustRoomOptions(host, 'arena', -1)?.arenaId).toBe(ARENAS.at(-1)!.id);
    expect(adjustRoomOptions(host, 'rounds', 1)).toBeNull();
    expect(adjustRoomOptions(host, 'difficulty', 1)).toBeNull();
    expect(adjustRoomOptions(view('host', undefined, { cpuCount: 1 }), 'difficulty', 1)?.difficulty).toBe('hard');
  });

  it('seats a device of this computer, and gives back only its own seats', () => {
    const guest = view('guest', [seat('host', 'kb1'), seat('guest', 'pad0'), null, null]);
    const cursor: RoomCursor = { row: 'seats', seatCursor: 0 };
    expect(sent(reduceRoom(guest, cursor, menu({ type: 'menu', action: 'confirm', device: 'kb2' })))).toEqual([
      { type: 'seat', device: 'kb2' },
    ]);
    // The cursor on somebody else's seat: nothing happens.
    expect(sent(reduceRoom(guest, cursor, menu({ type: 'menu', action: 'confirm', device: 'pad0' })))).toEqual([]);
    expect(
      sent(
        reduceRoom(guest, { row: 'seats', seatCursor: 1 }, menu({ type: 'menu', action: 'confirm', device: 'pad0' })),
      ),
    ).toEqual([{ type: 'unseat', slot: 1 }]);
    expect(sent(reduceRoom(guest, cursor, { type: 'freeSeat', seat: 0 }))).toEqual([]);
    // A pad's back gives its seat back; the keyboard's Escape leaves the room.
    expect(sent(reduceRoom(guest, cursor, menu({ type: 'menu', action: 'back', device: 'pad0' })))).toEqual([
      { type: 'unseat', slot: 1 },
    ]);
    expect(reduceRoom(guest, cursor, menu({ type: 'menu', action: 'back', device: 'kb1' })).effects).toEqual([
      { type: 'sound', sound: 'uiBack' },
      { type: 'exit' },
    ]);
  });

  it('starts only from the host, only when the match can be played', () => {
    const alone = view('host', [seat('host', 'kb1'), null, null, null]);
    const ready = view('host', [seat('host', 'kb1'), seat('guest', 'kb1'), null, null]);
    const start = menu({ type: 'menu', action: 'start', device: 'kb1' });
    expect(sent(reduceRoom(alone, createRoomCursor(true), start))).toEqual([]);
    expect(sent(reduceRoom(ready, createRoomCursor(true), start))).toEqual([{ type: 'start' }]);
    // Escape, P and Pause belong to the keyboard as a whole.
    expect(sent(reduceRoom(ready, createRoomCursor(true), { ...start, device: 'kb3' }))).toEqual([{ type: 'start' }]);
    expect(sent(reduceRoom(ready, createRoomCursor(true), { ...start, device: 'pad1' }))).toEqual([]);
    const guest = view('guest', ready.room.seats);
    expect(sent(reduceRoom(guest, createRoomCursor(false), start))).toEqual([]);
    expect(sent(reduceRoom(guest, createRoomCursor(false), { type: 'requestStart' }))).toEqual([]);
  });

  it('gives back the seats of devices that went away', () => {
    const guest = view('guest', [seat('guest', 'pad1'), seat('host', 'pad1'), seat('guest', 'kb1'), null]);
    expect(
      sent(reduceRoom(guest, createRoomCursor(false), { type: 'syncDevices', connected: ['kb1', 'kb2'] })),
    ).toEqual([{ type: 'unseat', slot: 0 }]);
  });

  it('moves the cursor off the rows of a host that is no longer this computer', () => {
    const guest = view('guest', [seat('guest', 'kb1'), null, null, null]);
    const result = reduceRoom(guest, { row: 'arena', seatCursor: 0 }, { type: 'hover', row: 'seats', seat: 2 });
    expect(result.cursor).toEqual({ row: 'seats', seatCursor: 2 });
  });
});
