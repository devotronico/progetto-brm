import { describe, expect, it } from 'vitest';
import {
  adjustRoomOptions,
  createRoomCursor,
  reduceRoom,
  roomRowEnabled,
  settleRoomCursor,
  type RoomAction,
  type RoomCursor,
  type RoomResult,
  type RoomView,
} from '../../src/app/room';
import { AWAITED_PAD } from '../../src/contracts';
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
      { id: 'host', ping: 10, mic: false },
      { id: 'guest', ping: 20, mic: false },
    ],
    seats,
    options: { ...DEFAULT_ROOM_OPTIONS, ...options },
    phase: 'lobby',
  };
  return { room, me, arenas: ARENAS, worlds: 1 };
}

const sent = (result: RoomResult) =>
  result.effects.flatMap((effect) => (effect.type === 'send' ? [effect.message] : []));

type MenuAction = Extract<RoomAction, { type: 'menu' }>;
const menu = (action: MenuAction): MenuAction => action;

describe('the room', () => {
  it('lets only the host near the options and the start', () => {
    const host = view('host');
    const guest = view('guest');
    const at = createRoomCursor(true);
    expect(roomRowEnabled(host, at, 'arena')).toBe(true);
    expect(roomRowEnabled(host, at, 'start')).toBe(true);
    expect(roomRowEnabled(host, at, 'difficulty')).toBe(false);
    expect(roomRowEnabled(guest, at, 'arena')).toBe(false);
    expect(roomRowEnabled(guest, at, 'start')).toBe(false);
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

describe('the controls of a seat', () => {
  const right = menu({ type: 'menu', action: 'right', device: 'kb1' });
  const left = menu({ type: 'menu', action: 'left', device: 'kb1' });

  it('are reached from the seats of this computer only', () => {
    const guest = view('guest', [seat('host', 'kb1'), seat('guest', 'kb2'), null, null]);
    expect(roomRowEnabled(guest, { row: 'controls', seatCursor: 0 }, 'controls')).toBe(false);
    expect(roomRowEnabled(guest, { row: 'controls', seatCursor: 1 }, 'controls')).toBe(true);
    const down = menu({ type: 'menu', action: 'down', device: 'kb2' });
    expect(reduceRoom(guest, { row: 'seats', seatCursor: 1 }, down).cursor).toEqual({ row: 'controls', seatCursor: 1 });
    // From somebody else's seat a guest has nowhere to go.
    expect(reduceRoom(guest, { row: 'seats', seatCursor: 0 }, down).cursor.row).toBe('seats');
  });

  it("switch to the schemes this computer leaves free, then to a controller - other computers' keyboards do not count", () => {
    const guest = view('guest', [seat('host', 'kb3'), seat('guest', 'kb1'), seat('guest', 'kb2'), null]);
    const cursor: RoomCursor = { row: 'controls', seatCursor: 1 };
    expect(reduceRoom(guest, cursor, right).effects).toEqual([
      { type: 'sound', sound: 'uiMove' },
      { type: 'send', message: { type: 'device', slot: 1, device: 'kb3' } },
    ]);
    expect(sent(reduceRoom(guest, cursor, left))).toEqual([{ type: 'device', slot: 1, device: AWAITED_PAD }]);
    // A controller already there stays the seat's controller.
    const pad = view('guest', [seat('guest', 'pad1'), null, null, null]);
    expect(sent(reduceRoom(pad, { row: 'controls', seatCursor: 0 }, left))).toEqual([
      { type: 'device', slot: 0, device: 'kb4' },
    ]);
  });

  it('follow the mouse arrows, which bring the cursor along', () => {
    const guest = view('guest', [seat('guest', 'pad0'), null, null, null]);
    const result = reduceRoom(guest, createRoomCursor(false), { type: 'control', seat: 0, delta: 1 });
    expect(result.cursor).toEqual({ row: 'controls', seatCursor: 0 });
    expect(sent(result)).toEqual([{ type: 'device', slot: 0, device: 'kb1' }]);
    const theirs = view('guest', [seat('host', 'pad0'), null, null, null]);
    expect(reduceRoom(theirs, createRoomCursor(false), { type: 'control', seat: 0, delta: 1 })).toEqual({
      cursor: createRoomCursor(false),
      effects: [],
    });
  });

  it('give a seat that waits for a controller to the first one of this computer that presses its action button', () => {
    const guest = view('guest', [seat('host', 'kb1'), seat('guest', AWAITED_PAD), null, null]);
    const cursor = createRoomCursor(false);
    const confirm = (device: MenuAction['device']) => menu({ type: 'menu', action: 'confirm', device });
    expect(sent(reduceRoom(guest, cursor, confirm('pad2')))).toEqual([{ type: 'device', slot: 1, device: 'pad2' }]);
    // A keyboard takes a free seat, as before.
    expect(sent(reduceRoom(guest, cursor, confirm('kb2')))).toEqual([{ type: 'seat', device: 'kb2' }]);
    // The waiting seat of another computer is not for this computer's controllers.
    const host = view('host', guest.room.seats);
    expect(sent(reduceRoom(host, createRoomCursor(true), confirm('pad0')))).toEqual([{ type: 'seat', device: 'pad0' }]);
  });

  it('keep a seat that waits for a controller when the devices change', () => {
    const guest = view('guest', [seat('guest', AWAITED_PAD), seat('guest', 'pad3'), null, null]);
    expect(sent(reduceRoom(guest, createRoomCursor(false), { type: 'syncDevices', connected: ['kb1'] }))).toEqual([
      { type: 'unseat', slot: 1 },
    ]);
  });

  it('give the cursor back to the seats when the seat is no longer this computer', () => {
    const gone = view('guest', [seat('host', 'kb1'), null, null, null]);
    expect(settleRoomCursor(gone, { row: 'controls', seatCursor: 0 })).toEqual({ row: 'seats', seatCursor: 0 });
  });
});

describe('the adventure in a room', () => {
  const adventure = (me: string, worlds: number, world = 0): RoomView => ({
    ...view(me, [seat('host', 'kb1'), null, null, null], { mode: 'adventure', world }),
    worlds,
  });

  it('is chosen by the host on the mode row', () => {
    const host = view('host', [seat('host', 'kb1'), null, null, null]);
    const result = reduceRoom(host, { row: 'mode', seatCursor: 0 }, { type: 'menu', action: 'right', device: 'kb1' });
    expect(sent(result)).toEqual([{ type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, mode: 'adventure' } }]);
    expect(roomRowEnabled(view('guest'), { row: 'mode', seatCursor: 0 }, 'mode')).toBe(false);
  });

  it('has the world row instead of the battle options', () => {
    const host = adventure('host', 2);
    const at: RoomCursor = { row: 'world', seatCursor: 0 };
    expect(roomRowEnabled(host, at, 'world')).toBe(true);
    for (const row of ['cpu', 'difficulty', 'arena', 'rounds', 'time'] as const) {
      expect(roomRowEnabled(host, at, row)).toBe(false);
    }
    expect(roomRowEnabled(view('host'), at, 'world')).toBe(false);
  });

  it('starts from the worlds the host has unlocked only', () => {
    expect(adjustRoomOptions(adventure('host', 2), 'world', 1)).toMatchObject({ world: 1 });
    expect(adjustRoomOptions(adventure('host', 2, 1), 'world', 1)).toBeNull();
    expect(adjustRoomOptions(adventure('host', 1), 'world', 1)).toBeNull();
    expect(adjustRoomOptions(adventure('host', 3, 1), 'world', -1)).toMatchObject({ world: 0 });
  });

  it('can be started by a host alone', () => {
    const host = adventure('host', 1);
    const result = reduceRoom(host, { row: 'start', seatCursor: 0 }, { type: 'requestStart' });
    expect(sent(result)).toEqual([{ type: 'start' }]);
  });
});
