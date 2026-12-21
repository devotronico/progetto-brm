import { describe, expect, it } from 'vitest';
import { AWAITED_PAD, SLOT_COUNT } from '../../src/contracts';
import {
  DEFAULT_ROOM_OPTIONS,
  IDLE_INPUT,
  VOICE_FORMAT_MULAW,
  VOICE_PACKET_BYTES,
  decodeInput,
  encodeInput,
  inviteUrl,
  isVoicePacket,
  normalizeRoomCode,
  normalizeRoomOptions,
  parseClientMessage,
  parseRelayedVoice,
  parseServerMessage,
  relayUrl,
  relayedVoice,
  roomCpuLimit,
  roomParticipants,
  roomSeatViews,
  roomStartBlocker,
  type RoomSeat,
} from '../../src/net/protocol';
import { ADVENTURE_STAGES, WORLD_COUNT } from '../../src/sim/adventure';
import type { Dir, PlayerInput } from '../../src/sim/types';

const DIRS: (Dir | null)[] = [null, 0, 1, 2, 3];

const seats = (...devices: (string | null)[]): (RoomSeat | null)[] =>
  Array.from({ length: SLOT_COUNT }, (_, slot) => {
    const device = devices[slot] ?? null;
    return device === null ? null : { peer: `p${slot}`, device };
  });

describe('input codes', () => {
  it('carry every input there is, and nothing else', () => {
    const codes = new Set<number>();
    for (const move of DIRS) {
      for (const alt of DIRS) {
        for (const bomb of [false, true]) {
          const input: PlayerInput = { move, alt, bomb };
          const code = encodeInput(input);
          expect(code).toBeGreaterThanOrEqual(0);
          expect(code).toBeLessThan(128);
          expect(decodeInput(code)).toEqual(input);
          codes.add(code);
        }
      }
    }
    expect(codes.size).toBe(DIRS.length * DIRS.length * 2);
  });

  it('read an input without alt as alt null', () => {
    expect(decodeInput(encodeInput({ move: 2, bomb: false }))).toEqual({ move: 2, alt: null, bomb: false });
    expect(decodeInput(IDLE_INPUT)).toEqual({ move: null, alt: null, bomb: false });
  });
});

describe('room codes', () => {
  it('accept lowercase, spaces and invitation links', () => {
    expect(normalizeRoomCode('abcd')).toBe('ABCD');
    expect(normalizeRoomCode(' x y-z w ')).toBe('XYZW');
    expect(normalizeRoomCode('http://192.168.1.5:3040/?stanza=kpqr')).toBe('KPQR');
    expect(normalizeRoomCode('https://gioco.example/miccia/?debug=1&stanza=MNPQ#x')).toBe('MNPQ');
  });

  it('refuse what cannot be a code', () => {
    expect(normalizeRoomCode('')).toBeNull();
    expect(normalizeRoomCode('ABC')).toBeNull();
    expect(normalizeRoomCode('ABCDE')).toBeNull();
    // I and O are not used: they read like 1 and 0.
    expect(normalizeRoomCode('ABCO')).toBeNull();
    expect(normalizeRoomCode('IBCD')).toBeNull();
  });
});

describe('addresses', () => {
  it('find the relay next to the page', () => {
    expect(relayUrl('http://localhost:3040/?stanza=ABCD')).toBe('ws://localhost:3040/net');
    expect(relayUrl('https://gioco.example/miccia/index.html#x')).toBe('wss://gioco.example/miccia/net');
    expect(relayUrl('http://localhost:3040/dev/app-sandbox.html?debug=1')).toBe('ws://localhost:3040/dev/net');
  });

  it('use the configured relay when there is one', () => {
    expect(relayUrl('https://gioco.example/', 'wss://relay.example/net')).toBe('wss://relay.example/net');
    expect(relayUrl('https://gioco.example/', 'https://relay.example/net')).toBe('wss://relay.example/net');
    expect(relayUrl('https://gioco.example/', '  ')).toBe('wss://gioco.example/net');
  });

  it('build invitation links without the other parameters', () => {
    expect(inviteUrl('http://localhost:3040/?debug=1#top', 'ABCD')).toBe('http://localhost:3040/?stanza=ABCD');
  });
});

describe('rooms', () => {
  it('put CPUs on the first free seats, always leaving one seat for a human', () => {
    const room = { seats: seats(null, 'kb1', null, null), options: { ...DEFAULT_ROOM_OPTIONS, cpuCount: 3 } };
    expect(roomCpuLimit(room.seats)).toBe(3);
    expect(roomSeatViews(room).map((view) => view.kind)).toEqual(['cpu', 'human', 'cpu', 'cpu']);
    expect(roomCpuLimit(seats())).toBe(3);
    expect(roomCpuLimit(seats('kb1', 'kb2', 'pad0'))).toBe(1);
  });

  it('block the start like the lobby on one computer', () => {
    const options = { ...DEFAULT_ROOM_OPTIONS };
    expect(roomStartBlocker({ seats: seats(), options: { ...options, cpuCount: 2 } })).toBe('noHuman');
    expect(roomStartBlocker({ seats: seats('kb1'), options })).toBe('tooFew');
    expect(roomStartBlocker({ seats: seats('kb1'), options: { ...options, cpuCount: 1 } })).toBeNull();
    expect(roomStartBlocker({ seats: seats('kb1', null, 'kb1'), options })).toBeNull();
    // A seat that waits for its controller holds everybody up, on whichever computer it is.
    expect(roomStartBlocker({ seats: seats('kb1', AWAITED_PAD, 'kb1'), options })).toBe('awaitingPad');
    expect(roomStartBlocker({ seats: seats(AWAITED_PAD), options })).toBe('awaitingPad');
  });

  it('turn seats into participants ordered by seat', () => {
    const room = { seats: seats(null, 'kb2', null, 'pad0'), options: { ...DEFAULT_ROOM_OPTIONS, cpuCount: 1 } };
    expect(roomParticipants(room)).toEqual([
      { kind: 'bot', slot: 0, difficulty: 'normal' },
      { kind: 'human', slot: 1, peer: 'p1', device: 'kb2' },
      { kind: 'human', slot: 3, peer: 'p3', device: 'pad0' },
    ]);
  });

  it('in the adventure have no CPUs and start with a single human', () => {
    const options = { ...DEFAULT_ROOM_OPTIONS, mode: 'adventure' as const, cpuCount: 3 };
    const room = { seats: seats(null, 'kb1', null, null), options };
    expect(roomSeatViews(room).map((view) => view.kind)).toEqual(['free', 'human', 'free', 'free']);
    expect(roomParticipants(room)).toEqual([{ kind: 'human', slot: 1, peer: 'p1', device: 'kb1' }]);
    expect(roomStartBlocker(room)).toBeNull();
    expect(roomStartBlocker({ seats: seats(), options })).toBe('noHuman');
    expect(roomStartBlocker({ seats: seats('kb1', AWAITED_PAD), options })).toBe('awaitingPad');
  });

  it('keep only options the game offers', () => {
    const full = seats('kb1', 'kb2', 'kb3');
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, mode: 'adventure', world: 4 }, full)?.world).toBe(4);
    expect(
      normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, mode: 'adventure', world: WORLD_COUNT - 1 }, full)?.world,
    ).toBe(WORLD_COUNT - 1);
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, world: WORLD_COUNT }, full)).toBeNull();
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, world: 1.5 }, full)).toBeNull();
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, cpuCount: 3 }, full)?.cpuCount).toBe(1);
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, arenaId: 'nowhere' }, full)).toBeNull();
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, roundsToWin: 7 }, full)).toBeNull();
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, roundSeconds: 45 }, full)).toBeNull();
    expect(normalizeRoomOptions({ ...DEFAULT_ROOM_OPTIONS, roundSeconds: 0 }, full)?.roundSeconds).toBe(0);
  });
});

describe('messages', () => {
  it('from a computer are read field by field', () => {
    expect(parseClientMessage('{"type":"input","round":1,"player":2,"code":64}')).toEqual({
      type: 'input',
      round: 1,
      player: 2,
      code: 64,
    });
    expect(parseClientMessage('{"type":"input","player":2,"code":64}')).toBeNull();
    expect(parseClientMessage('{"type":"input","round":0,"player":4,"code":1}')).toBeNull();
    expect(parseClientMessage('{"type":"input","round":0,"player":1,"code":128}')).toBeNull();
    expect(parseClientMessage('{"type":"over","round":0,"tick":90,"winner":null,"hash":"0a1b2c3d"}')).toEqual({
      type: 'over',
      round: 0,
      tick: 90,
      winner: null,
      hash: '0a1b2c3d',
    });
    expect(parseClientMessage('{"type":"over","round":0,"tick":90,"winner":1,"hash":"nothex!!"}')).toBeNull();
    const options = {
      mode: 'battle',
      world: 0,
      cpuCount: 1,
      difficulty: 'hard',
      arenaId: 'x',
      roundsToWin: 3,
      roundSeconds: 120,
    };
    expect(parseClientMessage(JSON.stringify({ type: 'options', options }))).toEqual({ type: 'options', options });
    expect(
      parseClientMessage(JSON.stringify({ type: 'options', options: { ...options, difficulty: 'evil' } })),
    ).toBeNull();
    // The mode and the world of the adventure (protocol 6).
    const adventure = { ...options, mode: 'adventure', world: 4 };
    expect(parseClientMessage(JSON.stringify({ type: 'options', options: adventure }))).toEqual({
      type: 'options',
      options: adventure,
    });
    expect(parseClientMessage(JSON.stringify({ type: 'options', options: { ...options, mode: 'party' } }))).toBeNull();
    expect(
      parseClientMessage(JSON.stringify({ type: 'options', options: { ...options, world: WORLD_COUNT } })),
    ).toBeNull();
    const { mode: _mode, ...older } = options;
    expect(parseClientMessage(JSON.stringify({ type: 'options', options: older }))).toBeNull();
    // How a map of the adventure ended.
    const over = { type: 'over', round: 2, tick: 900, winner: null, hash: '0a1b2c3d' };
    expect(parseClientMessage(JSON.stringify({ ...over, outcome: 'cleared' }))).toEqual({
      ...over,
      outcome: 'cleared',
    });
    expect(parseClientMessage(JSON.stringify({ ...over, outcome: 'failed' }))).toEqual({ ...over, outcome: 'failed' });
    expect(parseClientMessage(JSON.stringify({ ...over, outcome: 'won' }))).toBeNull();
    expect(parseClientMessage('{"type":"seat","device":""}')).toBeNull();
    expect(parseClientMessage('{"type":"device","slot":3,"device":"pad"}')).toEqual({
      type: 'device',
      slot: 3,
      device: 'pad',
    });
    expect(parseClientMessage('{"type":"device","slot":4,"device":"kb1"}')).toBeNull();
    expect(parseClientMessage('{"type":"device","slot":0}')).toBeNull();
    expect(parseClientMessage('{"type":"mic","on":true}')).toEqual({ type: 'mic', on: true });
    expect(parseClientMessage('{"type":"mic","on":false}')).toEqual({ type: 'mic', on: false });
    expect(parseClientMessage('{"type":"mic","on":1}')).toBeNull();
    expect(parseClientMessage('{"type":"mic"}')).toBeNull();
    expect(parseClientMessage('{"type":"start","extra":1}')).toEqual({ type: 'start' });
    expect(parseClientMessage('[1,2]')).toBeNull();
    expect(parseClientMessage('not json')).toBeNull();
    expect(parseClientMessage('{"type":"shout"}')).toBeNull();
  });

  it('from the relay are read field by field', () => {
    const room = {
      code: 'ABCD',
      host: 'p1',
      peers: [{ id: 'p1', ping: 12, mic: true }],
      seats: [{ peer: 'p1', device: 'kb1' }, null, null, null],
      options: DEFAULT_ROOM_OPTIONS,
      phase: 'lobby',
    };
    expect(parseServerMessage(JSON.stringify({ type: 'welcome', peer: 'p1', room }))).toEqual({
      type: 'welcome',
      peer: 'p1',
      room,
    });
    expect(parseServerMessage(JSON.stringify({ type: 'room', room: { ...room, seats: [null] } }))).toBeNull();
    // A computer without its microphone is from an older relay.
    expect(
      parseServerMessage(JSON.stringify({ type: 'room', room: { ...room, peers: [{ id: 'p1', ping: 12 }] } })),
    ).toBeNull();
    expect(parseServerMessage('{"type":"frames","round":1,"tick":5,"inputs":[[36,100],[36,36]]}')).toEqual({
      type: 'frames',
      round: 1,
      tick: 5,
      inputs: [
        [36, 100],
        [36, 36],
      ],
    });
    expect(parseServerMessage('{"type":"frames","round":1,"tick":0,"inputs":[]}')).toBeNull();
    expect(parseServerMessage('{"type":"frames","round":1,"tick":1,"inputs":[[36,36,36,36,36]]}')).toBeNull();
    // The map of a round of the adventure.
    expect(parseServerMessage('{"type":"round","round":3,"seed":7,"bots":[1],"stage":14}')).toEqual({
      type: 'round',
      round: 3,
      seed: 7,
      bots: [1],
      stage: 14,
    });
    expect(parseServerMessage('{"type":"round","round":3,"seed":7,"bots":[]}')).toEqual({
      type: 'round',
      round: 3,
      seed: 7,
      bots: [],
    });
    expect(parseServerMessage(`{"type":"round","round":3,"seed":7,"bots":[],"stage":${ADVENTURE_STAGES}}`)).toBeNull();
    expect(parseServerMessage('{"type":"refused","reason":"full"}')).toEqual({ type: 'refused', reason: 'full' });
    expect(parseServerMessage('{"type":"refused","reason":"bored"}')).toBeNull();
    expect(
      parseServerMessage(
        JSON.stringify({
          type: 'match',
          settings: {
            participants: [
              { kind: 'human', slot: 0, peer: 'p1', device: 'kb1' },
              { kind: 'bot', slot: 1, difficulty: 'easy' },
            ],
            mode: 'battle',
            world: 0,
            arenaId: 'piazza',
            roundsToWin: 3,
            roundSeconds: 120,
            difficulty: 'easy',
          },
        }),
      ),
    ).not.toBeNull();
    const adventure = {
      participants: [{ kind: 'human', slot: 0, peer: 'p1', device: 'kb1' }],
      mode: 'adventure',
      world: 2,
      arenaId: 'avventura-3-1',
      roundsToWin: 1,
      roundSeconds: 0,
      difficulty: 'normal',
    };
    expect(parseServerMessage(JSON.stringify({ type: 'match', settings: adventure }))).toEqual({
      type: 'match',
      settings: adventure,
    });
    expect(parseServerMessage(JSON.stringify({ type: 'match', settings: { ...adventure, world: -1 } }))).toBeNull();
  });
});

describe('voice packets', () => {
  const packet = (): Uint8Array => {
    const bytes = Uint8Array.from({ length: VOICE_PACKET_BYTES }, (_, i) => i % 256);
    bytes[0] = VOICE_FORMAT_MULAW;
    return bytes;
  };

  it('are a format byte and a frame of samples', () => {
    expect(isVoicePacket(packet())).toBe(true);
    expect(isVoicePacket(packet().subarray(1))).toBe(false);
    expect(isVoicePacket(new Uint8Array(VOICE_PACKET_BYTES))).toBe(false);
  });

  it('carry who sent them once the relay passes them on', () => {
    const relayed = relayedVoice('p12', packet());
    expect(relayed).toHaveLength(1 + 3 + VOICE_PACKET_BYTES);
    const read = parseRelayedVoice(relayed);
    expect(read?.from).toBe('p12');
    expect(read?.samples).toEqual(packet().subarray(1));
  });

  it('from the relay are read with care', () => {
    const relayed = relayedVoice('p1', packet());
    expect(parseRelayedVoice(relayed.subarray(0, relayed.length - 1))).toBeNull();
    expect(parseRelayedVoice(new Uint8Array(0))).toBeNull();
    expect(parseRelayedVoice(relayedVoice('', packet()))).toBeNull();
    expect(parseRelayedVoice(relayedVoice('p 1', packet()))).toBeNull();
    expect(parseRelayedVoice(relayedVoice('p'.repeat(65), packet()))).toBeNull();
    const unknown = packet();
    unknown[0] = VOICE_FORMAT_MULAW + 1;
    expect(parseRelayedVoice(relayedVoice('p1', unknown))).toBeNull();
  });
});
