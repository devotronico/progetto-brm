import { beforeEach, describe, expect, it } from 'vitest';
import { buildMatchSettings, createLobby } from '../../src/app/lobby';
import { PICKUP_KINDS } from '../../src/config';
import { newMap, paintCell, setSpawnMode } from '../../src/app/mapEditor';
import { finalizeMap } from '../../src/app/mapStore';
import { reduceRoom, type RoomView } from '../../src/app/room';
import {
  DEFAULT_ROOM_OPTIONS,
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  normalizeRoomOptions,
  parseClientMessage,
  parseServerMessage,
  type ClientMessage,
  type RoomState,
  type ServerMessage,
} from '../../src/net/protocol';
import { createRelay, type Relay } from '../../server/relay';
import { ARENAS } from '../../src/sim/arenas';
import { MAP_LIMITS } from '../../src/sim/customMaps';
import type { ArenaDef } from '../../src/sim/types';

const MAP = finalizeMap(newMap('mappa-net1', 'Isola'))!;

/** The biggest map there can be: widest, tallest, every pickup and every zombie placed, the longest name. */
function biggestMap(): ArenaDef {
  let map = setSpawnMode(newMap('mappa-0123456789abcdef', 'W'.repeat(MAP_LIMITS.maxName)), 'auto');
  map = { ...map, cols: MAP_LIMITS.maxCols, rows: MAP_LIMITS.maxRows, lootMode: 'placed' };
  map = {
    ...map,
    layout: Array.from({ length: map.rows }, (_, cy) =>
      Array.from({ length: map.cols }, (_, cx) =>
        cx === 0 || cy === 0 || cx === map.cols - 1 || cy === map.rows - 1 ? '#' : '-',
      ).join(''),
    ),
  };
  const kinds = PICKUP_KINDS;
  for (let i = 0; map.pickups!.length < MAP_LIMITS.maxPickups; i++) {
    map = paintCell(map, 10 + (i % 10), 10 + Math.floor(i / 10), kinds[i % kinds.length]!);
  }
  for (let i = 0; i < MAP_LIMITS.maxEnemies; i++) map = paintCell(map, 2 + i, 2, 'zombie');
  return finalizeMap(map)!;
}

describe('a custom map online', () => {
  it('travels in the room options, only with its own arena id', () => {
    const options = { ...DEFAULT_ROOM_OPTIONS, arenaId: MAP.id, map: MAP };
    const read = parseClientMessage(JSON.stringify({ type: 'options', options }));
    expect(read).toEqual({ type: 'options', options });
    expect(parseClientMessage(JSON.stringify({ type: 'options', options: { ...options, arenaId: 'piazza' } }))).toBe(
      null,
    );
    // A map that cannot be played is refused as a whole.
    const boxed = { ...MAP, layout: MAP.layout.map((row, cy) => (cy === 1 ? '#'.repeat(row.length) : row)) };
    expect(parseClientMessage(JSON.stringify({ type: 'options', options: { ...options, map: boxed } }))).toBeNull();
  });

  it('travels with its zombies', () => {
    const zombies = finalizeMap(paintCell(newMap('mappa-net2', 'Cimitero'), 7, 5, 'zombie'))!;
    expect(zombies.enemies).toHaveLength(1);
    const options = { ...DEFAULT_ROOM_OPTIONS, arenaId: zombies.id, map: zombies };
    expect(parseClientMessage(JSON.stringify({ type: 'options', options }))).toEqual({ type: 'options', options });
  });

  it('is dropped by the room options when the arena is another one', () => {
    const seats = [{ peer: 'p1', device: 'kb1' }, null, null, null];
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, arenaId: MAP.id, map: MAP }, seats)?.map).toEqual(MAP);
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, arenaId: 'piazza', map: MAP }, seats)?.map).toBeUndefined();
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, arenaId: MAP.id }, seats)).toBeNull();
  });

  it('fits in one message even at its biggest', () => {
    const map = biggestMap();
    expect(map.pickups).toHaveLength(MAP_LIMITS.maxPickups);
    expect(map.enemies).toHaveLength(MAP_LIMITS.maxEnemies);
    const message = JSON.stringify({ type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, arenaId: map.id, map } });
    expect(new TextEncoder().encode(message).length).toBeLessThan(MAX_MESSAGE_BYTES);
    expect(parseClientMessage(message)).not.toBeNull();
  });

  it('is chosen in the room by the host and goes with the options', () => {
    const room: RoomState = {
      code: 'KPQR',
      host: 'host',
      peers: [{ id: 'host', ping: 10, mic: false }],
      seats: [{ peer: 'host', device: 'kb1' }, null, null, null],
      options: { ...DEFAULT_ROOM_OPTIONS, arenaId: ARENAS.at(-1)!.id },
      phase: 'lobby',
    };
    const view: RoomView = { room, me: 'host', arenas: [...ARENAS, MAP], worlds: 1 };
    const result = reduceRoom(view, { row: 'arena', seatCursor: 0 }, { type: 'adjust', row: 'arena', delta: 1 });
    const sent = result.effects.flatMap((effect) => (effect.type === 'send' ? [effect.message] : []));
    expect(sent).toEqual([{ type: 'options', options: { ...room.options, arenaId: MAP.id, map: MAP } }]);
    // Going on to the next arena leaves the map behind.
    const next = reduceRoom(
      { ...view, room: { ...room, options: { ...room.options, arenaId: MAP.id, map: MAP } } },
      { row: 'arena', seatCursor: 0 },
      { type: 'adjust', row: 'arena', delta: 1 },
    );
    const options = next.effects.flatMap((effect) => (effect.type === 'send' ? [effect.message] : []));
    expect(options).toEqual([{ type: 'options', options: { ...room.options, arenaId: ARENAS[0]!.id } }]);
  });
});

describe('the relay', () => {
  let relay: Relay;
  beforeEach(() => {
    relay = createRelay({ now: () => 1000, random: () => 0.5, maxRooms: 3 });
  });

  function connect(): { send(message: ClientMessage): void; inbox: ServerMessage[] } {
    const inbox: ServerMessage[] = [];
    const peer = relay.connect({ send: (message) => inbox.push(message), sendVoice: () => {} });
    return { send: (message) => peer.receive(message), inbox };
  }

  it('hands the map to every computer in the room and in the match settings', () => {
    const host = connect();
    host.send({ type: 'create', version: PROTOCOL_VERSION });
    const welcome = host.inbox.find((message) => message.type === 'welcome');
    if (welcome?.type !== 'welcome') throw new Error('no welcome');
    const guest = connect();
    guest.send({ type: 'join', version: PROTOCOL_VERSION, code: welcome.room.code });
    host.send({ type: 'seat', device: 'kb1' });
    guest.send({ type: 'seat', device: 'kb1' });
    host.send({ type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, arenaId: MAP.id, map: MAP } });
    const room = guest.inbox.findLast((message) => message.type === 'room');
    expect(room?.type === 'room' && room.room.options.map).toEqual(MAP);
    host.send({ type: 'start' });
    const match = guest.inbox.find((message) => message.type === 'match');
    if (match?.type !== 'match') throw new Error('no match');
    expect(match.settings).toMatchObject({ arenaId: MAP.id, map: MAP });
    // As it reaches the other computers, the message is read back whole.
    expect(parseServerMessage(JSON.stringify(match))).toEqual(match);
  });
});

describe('the lobby', () => {
  it('puts a custom map in the match settings, and a catalogue arena only by id', () => {
    const arenas = [...ARENAS, MAP];
    const lobby = createLobby();
    expect(buildMatchSettings({ ...lobby, arenaIndex: arenas.length - 1 }, arenas)).toMatchObject({
      arenaId: MAP.id,
      arena: MAP,
    });
    expect(buildMatchSettings(lobby, arenas).arena).toBeUndefined();
  });
});
