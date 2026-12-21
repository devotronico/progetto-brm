import { beforeEach, describe, expect, it } from 'vitest';
import { AWAITED_PAD } from '../../src/contracts';
import {
  DEFAULT_ROOM_OPTIONS,
  IDLE_INPUT,
  INPUT_CHARGE,
  PROTOCOL_VERSION,
  ROOM_CODE_ALPHABET,
  VOICE_FORMAT_MULAW,
  VOICE_PACKET_BYTES,
  relayedVoice,
  type ClientMessage,
  type RoomState,
  type ServerMessage,
} from '../../src/net/protocol';
import { COUNTDOWN_MS, NEXT_GUARD_MS, RESULT_MS, createRelay, type Relay, type RelayPeer } from '../../server/relay';
import { ADVENTURE_STAGES, MAPS_PER_WORLD, WORLD_COUNT } from '../../src/sim/adventure';

const TICK_MS = 1000 / 60;
const HASH = '0badc0de';

interface FakePeer {
  readonly peer: RelayPeer;
  readonly inbox: ServerMessage[];
  /** Voice packets of the others, as the relay passed them on. */
  readonly voices: Uint8Array[];
  send(message: ClientMessage): void;
  /** Messages of a type received so far. */
  all<K extends ServerMessage['type']>(type: K): Extract<ServerMessage, { type: K }>[];
  last<K extends ServerMessage['type']>(type: K): Extract<ServerMessage, { type: K }> | undefined;
  room(): RoomState;
}

let time = 0;
let relay: Relay;

function connect(): FakePeer {
  const inbox: ServerMessage[] = [];
  const voices: Uint8Array[] = [];
  const peer = relay.connect({ send: (message) => inbox.push(message), sendVoice: (packet) => voices.push(packet) });
  const all = <K extends ServerMessage['type']>(type: K) =>
    inbox.filter((message): message is Extract<ServerMessage, { type: K }> => message.type === type);
  return {
    peer,
    inbox,
    voices,
    send: (message) => peer.receive(message),
    all,
    last: (type) => all(type).at(-1),
    room() {
      const latest = inbox.findLast((message) => message.type === 'room' || message.type === 'welcome');
      if (latest === undefined || (latest.type !== 'room' && latest.type !== 'welcome')) throw new Error('no room');
      return latest.room;
    },
  };
}

/** Lets `ms` go by, pumping the relay every 4 ms like the real server. */
function wait(ms: number): void {
  const end = time + ms;
  while (time < end) {
    time = Math.min(end, time + 4);
    relay.pump();
  }
}

/** Pumps until `count` frames of the round have reached `peer`. */
function waitForFrames(peer: FakePeer, round: number, count: number): void {
  for (let guard = 0; framesOf(peer, round).length < count; guard++) {
    if (guard > 10_000) throw new Error('no frames');
    time += 1;
    relay.pump();
  }
}

/** Host with a room, guest inside, one keyboard seated each. */
function twoPlayers(): { host: FakePeer; guest: FakePeer; code: string } {
  const host = connect();
  host.send({ type: 'create', version: PROTOCOL_VERSION });
  const code = host.room().code;
  const guest = connect();
  guest.send({ type: 'join', version: PROTOCOL_VERSION, code });
  host.send({ type: 'seat', device: 'kb1' });
  guest.send({ type: 'seat', device: 'kb1' });
  return { host, guest, code };
}

/** All frames of a round received so far, in order. */
function framesOf(peer: FakePeer, round: number): number[][] {
  const frames: number[][] = [];
  for (const message of peer.all('frames')) {
    if (message.round !== round) continue;
    expect(message.tick).toBe(frames.length + 1);
    frames.push(...message.inputs);
  }
  return frames;
}

beforeEach(() => {
  time = 1000;
  let seed = 7;
  relay = createRelay({
    now: () => time,
    random: () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    },
    maxRooms: 3,
  });
});

describe('rooms', () => {
  it('are created with a fresh code and an empty lobby', () => {
    const host = connect();
    host.send({ type: 'create', version: PROTOCOL_VERSION });
    const welcome = host.last('welcome')!;
    expect(welcome.peer).toBe(host.peer.id);
    expect(welcome.room.code).toMatch(new RegExp(`^[${ROOM_CODE_ALPHABET}]{4}$`));
    expect(welcome.room).toMatchObject({ host: host.peer.id, phase: 'lobby', seats: [null, null, null, null] });
    expect(welcome.room.options).toEqual(DEFAULT_ROOM_OPTIONS);
    expect(relay.stats()).toEqual({ rooms: 1, peers: 1 });
  });

  it('turn away other versions, unknown codes and a fifth computer', () => {
    const host = connect();
    host.send({ type: 'create', version: PROTOCOL_VERSION + 1 });
    expect(host.last('refused')?.reason).toBe('version');
    host.send({ type: 'create', version: PROTOCOL_VERSION });
    const code = host.room().code;

    const stranger = connect();
    stranger.send({ type: 'join', version: PROTOCOL_VERSION, code: code === 'ZZZZ' ? 'YYYY' : 'ZZZZ' });
    expect(stranger.last('refused')?.reason).toBe('noRoom');

    for (let i = 0; i < 3; i++) {
      const guest = connect();
      guest.send({ type: 'join', version: PROTOCOL_VERSION, code: code.toLowerCase() });
      expect(guest.last('welcome')?.room.peers).toHaveLength(i + 2);
    }
    expect(host.room().peers).toHaveLength(4);
    const fifth = connect();
    fifth.send({ type: 'join', version: PROTOCOL_VERSION, code: `http://x/?stanza=${code}` });
    expect(fifth.last('refused')?.reason).toBe('full');
  });

  it('refuse new rooms past the limit', () => {
    for (let i = 0; i < 3; i++) connect().send({ type: 'create', version: PROTOCOL_VERSION });
    const late = connect();
    late.send({ type: 'create', version: PROTOCOL_VERSION });
    expect(late.last('refused')?.reason).toBe('busy');
  });

  it('seat devices on the first free seat, once each', () => {
    const { host, guest } = twoPlayers();
    host.send({ type: 'seat', device: 'kb1' });
    host.send({ type: 'seat', device: 'pad0' });
    expect(guest.room().seats).toEqual([
      { peer: host.peer.id, device: 'kb1' },
      { peer: guest.peer.id, device: 'kb1' },
      { peer: host.peer.id, device: 'pad0' },
      null,
    ]);
    // Only the computer of a seat can free it.
    host.send({ type: 'unseat', slot: 1 });
    expect(guest.room().seats[1]).not.toBeNull();
    host.send({ type: 'unseat', slot: 0 });
    expect(guest.room().seats[0]).toBeNull();
    guest.send({ type: 'seat', device: 'kb2' });
    expect(host.room().seats[0]).toEqual({ peer: guest.peer.id, device: 'kb2' });
  });

  it('let a player switch the controls of a seat to another device of the same computer', () => {
    const { host, guest } = twoPlayers();
    host.send({ type: 'seat', device: 'kb2' });
    host.send({ type: 'device', slot: 0, device: 'kb3' });
    expect(guest.room().seats[0]).toEqual({ peer: host.peer.id, device: 'kb3' });
    // A device of the same computer plays one seat only; another computer's keyboard does not count.
    host.send({ type: 'device', slot: 0, device: 'kb2' });
    expect(guest.room().seats[0]?.device).toBe('kb3');
    guest.send({ type: 'device', slot: 1, device: 'kb3' });
    expect(host.room().seats[1]).toEqual({ peer: guest.peer.id, device: 'kb3' });
    // Only the computer of a seat changes it.
    guest.send({ type: 'device', slot: 0, device: 'kb4' });
    expect(guest.room().seats[0]?.device).toBe('kb3');
    // Any number of seats may wait for a controller, and the match waits for them.
    host.send({ type: 'device', slot: 0, device: AWAITED_PAD });
    host.send({ type: 'device', slot: 2, device: AWAITED_PAD });
    expect(guest.room().seats.map((seat) => seat?.device ?? null)).toEqual([AWAITED_PAD, 'kb3', AWAITED_PAD, null]);
    host.send({ type: 'start' });
    expect(host.all('match')).toHaveLength(0);
    host.send({ type: 'device', slot: 0, device: 'pad1' });
    // Two controllers pressing at once for the same seat: the first keeps it.
    host.send({ type: 'device', slot: 0, device: 'pad3' });
    expect(guest.room().seats[0]?.device).toBe('pad1');
    host.send({ type: 'device', slot: 2, device: 'pad0' });
    host.send({ type: 'start' });
    expect(host.last('match')?.settings.participants.map((participant) => participant.slot)).toEqual([0, 1, 2]);
    // No switching once the match is on.
    host.send({ type: 'device', slot: 0, device: 'kb1' });
    expect(guest.room().seats[0]?.device).toBe('pad1');
  });

  it('let only the host choose the options, within what the game offers', () => {
    const { host, guest } = twoPlayers();
    guest.send({ type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, roundsToWin: 5 } });
    expect(host.room().options.roundsToWin).toBe(DEFAULT_ROOM_OPTIONS.roundsToWin);
    host.send({ type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, arenaId: 'atlantide' } });
    expect(host.room().options.arenaId).toBe(DEFAULT_ROOM_OPTIONS.arenaId);
    host.send({ type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, cpuCount: 3, difficulty: 'hard' } });
    expect(guest.room().options).toMatchObject({ cpuCount: 2, difficulty: 'hard' });
    // A new human takes the place of a CPU.
    guest.send({ type: 'seat', device: 'kb2' });
    expect(guest.room().options.cpuCount).toBe(1);
  });

  it('pass the host on, and close when the last computer leaves', () => {
    const { host, guest } = twoPlayers();
    host.peer.leave();
    expect(guest.room().host).toBe(guest.peer.id);
    expect(guest.room().seats.filter((seat) => seat !== null)).toHaveLength(1);
    expect(relay.stats()).toEqual({ rooms: 1, peers: 1 });
    guest.peer.leave();
    expect(relay.stats()).toEqual({ rooms: 0, peers: 0 });
  });

  it('answer pings and tell the room about new round trips', () => {
    const { host, guest } = twoPlayers();
    guest.send({ type: 'ping', id: 9, rtt: null });
    expect(guest.last('pong')).toEqual({ type: 'pong', id: 9 });
    guest.send({ type: 'ping', id: 10, rtt: 40 });
    expect(host.room().peers.find((peer) => peer.id === guest.peer.id)?.ping).toBe(40);
    const before = host.inbox.length;
    guest.send({ type: 'ping', id: 11, rtt: 42 });
    expect(host.inbox.length).toBe(before);
  });
});

describe('matches', () => {
  it('start only from the host, only with someone to play against', () => {
    const host = connect();
    host.send({ type: 'create', version: PROTOCOL_VERSION });
    host.send({ type: 'seat', device: 'kb1' });
    host.send({ type: 'start' });
    expect(host.all('match')).toHaveLength(0);

    const guest = connect();
    guest.send({ type: 'join', version: PROTOCOL_VERSION, code: host.room().code });
    guest.send({ type: 'seat', device: 'pad1' });
    guest.send({ type: 'start' });
    expect(guest.all('match')).toHaveLength(0);

    host.send({ type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, cpuCount: 1, difficulty: 'easy' } });
    host.send({ type: 'start' });
    expect(guest.last('match')?.settings).toEqual({
      participants: [
        { kind: 'human', slot: 0, peer: host.peer.id, device: 'kb1' },
        { kind: 'human', slot: 1, peer: guest.peer.id, device: 'pad1' },
        { kind: 'bot', slot: 2, difficulty: 'easy' },
      ],
      mode: 'battle',
      world: 0,
      arenaId: DEFAULT_ROOM_OPTIONS.arenaId,
      roundsToWin: DEFAULT_ROOM_OPTIONS.roundsToWin,
      roundSeconds: DEFAULT_ROOM_OPTIONS.roundSeconds,
      difficulty: 'easy',
    });
    expect(guest.room().phase).toBe('match');
    expect(guest.last('round')).toMatchObject({ round: 0, bots: [] });
    expect(host.last('round')?.seed).toBe(guest.last('round')?.seed);

    const late = connect();
    late.send({ type: 'join', version: PROTOCOL_VERSION, code: host.room().code });
    expect(late.last('refused')?.reason).toBe('playing');
  });

  it('send the same frames to everybody once the countdown is over', () => {
    const { host, guest } = twoPlayers();
    host.send({ type: 'start' });
    wait(COUNTDOWN_MS - 10);
    expect(host.all('frames')).toHaveLength(0);
    wait(10 + TICK_MS * 9.5);
    const frames = framesOf(host, 0);
    expect(frames).toHaveLength(10);
    expect(framesOf(guest, 0)).toEqual(frames);
    expect(frames.every((frame) => frame.every((code) => code === IDLE_INPUT))).toBe(true);
  });

  it('keep a direction sent just before the first tick, but no charge press', () => {
    const { host } = twoPlayers();
    host.send({ type: 'start' });
    wait(COUNTDOWN_MS - 10);
    host.send({ type: 'input', round: 0, player: 0, code: 1 | INPUT_CHARGE });
    waitForFrames(host, 0, 2);
    expect(framesOf(host, 0).slice(0, 2)).toEqual([
      [1, IDLE_INPUT],
      [1, IDLE_INPUT],
    ]);
  });

  it('hold the latest input of each player and deliver a charge press exactly once', () => {
    const { host, guest } = twoPlayers();
    host.send({ type: 'start' });
    wait(COUNTDOWN_MS);
    const start = framesOf(guest, 0).length;
    host.send({ type: 'input', round: 0, player: 0, code: 1 | INPUT_CHARGE });
    guest.send({ type: 'input', round: 0, player: 1, code: 2 });
    // A computer can only move its own players.
    guest.send({ type: 'input', round: 0, player: 0, code: 3 });
    waitForFrames(guest, 0, start + 3);
    host.send({ type: 'input', round: 0, player: 0, code: IDLE_INPUT });
    waitForFrames(guest, 0, start + 5);
    const frames = framesOf(guest, 0).slice(start, start + 5);
    expect(frames).toEqual([
      [1 | INPUT_CHARGE, 2],
      [1, 2],
      [1, 2],
      [IDLE_INPUT, 2],
      [IDLE_INPUT, 2],
    ]);
  });

  it('keep the score from the reported ends and move on to the next round', () => {
    const { host, guest } = twoPlayers();
    host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 100);
    host.send({ type: 'over', round: 0, tick: 90, winner: 1, hash: HASH });
    guest.send({ type: 'over', round: 0, tick: 90, winner: 1, hash: HASH });
    const sent = framesOf(host, 0).length;
    wait(TICK_MS * 20);
    expect(framesOf(host, 0)).toHaveLength(sent);
    expect(host.all('ended')).toHaveLength(0);

    // "Avanti" counts only once the result has had time to appear.
    guest.send({ type: 'next', round: 0 });
    wait(4);
    expect(host.all('round')).toHaveLength(1);
    wait(NEXT_GUARD_MS);
    guest.send({ type: 'next', round: 0 });
    wait(4);
    expect(host.last('round')?.round).toBe(1);
  });

  it('start the next round by itself after the result', () => {
    const { host } = twoPlayers();
    host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 50);
    host.send({ type: 'over', round: 0, tick: 40, winner: null, hash: HASH });
    wait(RESULT_MS - 10);
    expect(host.all('round')).toHaveLength(1);
    wait(20);
    expect(host.last('round')?.round).toBe(1);
  });

  it('stop the match when the computers disagree', () => {
    const { host, guest } = twoPlayers();
    host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 130);
    host.send({ type: 'check', round: 0, tick: 120, hash: HASH });
    guest.send({ type: 'check', round: 0, tick: 120, hash: 'deadbeef' });
    expect(host.last('ended')?.reason).toBe('desync');
    expect(guest.room().phase).toBe('lobby');
  });

  it('ignore a fingerprint of a tick whose frame has not gone out', () => {
    const { host, guest } = twoPlayers();
    host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 10);
    host.send({ type: 'check', round: 0, tick: 120, hash: HASH });
    wait(TICK_MS * 120);
    guest.send({ type: 'check', round: 0, tick: 120, hash: 'deadbeef' });
    expect(host.all('ended')).toHaveLength(0);
    host.send({ type: 'check', round: 0, tick: 120, hash: HASH });
    expect(host.last('ended')?.reason).toBe('desync');
  });

  it('stop the match when two ends differ, or one is impossible', () => {
    const first = twoPlayers();
    first.host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 100);
    first.host.send({ type: 'over', round: 0, tick: 90, winner: 1, hash: HASH });
    first.guest.send({ type: 'over', round: 0, tick: 90, winner: 0, hash: HASH });
    expect(first.guest.last('ended')?.reason).toBe('desync');

    const second = twoPlayers();
    second.host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 10);
    second.host.send({ type: 'over', round: 0, tick: 500, winner: 0, hash: HASH });
    expect(second.guest.last('ended')?.reason).toBe('desync');
  });

  it('end when somebody has won enough rounds: the host chooses a rematch or the room', () => {
    const { host, guest } = twoPlayers();
    host.send({ type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, roundsToWin: 1 } });
    host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 10);
    host.send({ type: 'over', round: 0, tick: 5, winner: 0, hash: HASH });
    wait(RESULT_MS * 2);
    expect(host.all('round')).toHaveLength(1);

    guest.send({ type: 'rematch' });
    expect(guest.all('match')).toHaveLength(1);
    host.send({ type: 'rematch' });
    expect(guest.all('match')).toHaveLength(2);
    expect(guest.last('round')?.round).toBe(0);

    wait(COUNTDOWN_MS + TICK_MS * 10);
    guest.send({ type: 'over', round: 0, tick: 8, winner: 1, hash: HASH });
    host.send({ type: 'toRoom' });
    expect(guest.last('ended')?.reason).toBe('room');
    expect(guest.room().phase).toBe('lobby');
  });

  it('hand the players of a computer that left to a CPU from the next round', () => {
    const { host, guest } = twoPlayers();
    const third = connect();
    third.send({ type: 'join', version: PROTOCOL_VERSION, code: host.room().code });
    third.send({ type: 'seat', device: 'pad0' });
    host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 5);
    third.send({ type: 'input', round: 0, player: 2, code: 3 });
    wait(TICK_MS * 2);
    expect(framesOf(host, 0).at(-1)).toEqual([IDLE_INPUT, IDLE_INPUT, 3]);

    third.peer.leave();
    expect(host.last('gone')).toEqual({ type: 'gone', players: [2] });
    expect(guest.last('gone')).toEqual({ type: 'gone', players: [2] });
    wait(TICK_MS * 2);
    expect(framesOf(host, 0).at(-1)).toEqual([IDLE_INPUT, IDLE_INPUT, IDLE_INPUT]);

    host.send({ type: 'over', round: 0, tick: 10, winner: 0, hash: HASH });
    wait(RESULT_MS);
    expect(guest.last('round')).toMatchObject({ round: 1, bots: [2] });

    // The host leaves too: the guest becomes the host, the match goes on.
    host.peer.leave();
    expect(guest.last('gone')).toEqual({ type: 'gone', players: [0] });
    expect(guest.room().host).toBe(guest.peer.id);
  });
});

describe('the adventure', () => {
  /** Ends the round in progress the same way on both computers, then lets the result go by. */
  function endRound(host: FakePeer, guest: FakePeer, outcome: 'cleared' | 'failed'): void {
    const round = host.last('round')!.round;
    wait(COUNTDOWN_MS + TICK_MS * 10);
    for (const peer of [host, guest]) peer.send({ type: 'over', round, tick: 5, winner: null, hash: HASH, outcome });
    wait(RESULT_MS);
  }

  function adventure(world = 0): { host: FakePeer; guest: FakePeer } {
    const players = twoPlayers();
    players.host.send({ type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, mode: 'adventure', world, cpuCount: 2 } });
    return players;
  }

  it('starts from the first map of the chosen world, with the humans only', () => {
    const { host, guest } = adventure(2);
    expect(host.room().options).toMatchObject({ mode: 'adventure', world: 2 });
    host.send({ type: 'start' });
    expect(guest.last('match')?.settings).toMatchObject({ mode: 'adventure', world: 2 });
    expect(guest.last('match')?.settings.participants.map((participant) => participant.kind)).toEqual([
      'human',
      'human',
    ]);
    expect(guest.last('round')).toMatchObject({ round: 0, stage: 2 * MAPS_PER_WORLD });
  });

  it('starts with a single human', () => {
    const host = connect();
    host.send({ type: 'create', version: PROTOCOL_VERSION });
    host.send({ type: 'seat', device: 'kb1' });
    host.send({ type: 'options', options: { ...DEFAULT_ROOM_OPTIONS, mode: 'adventure' } });
    host.send({ type: 'start' });
    expect(host.last('match')?.settings.participants).toHaveLength(1);
  });

  it('goes on to the next map once one is cleared, and plays a lost one again', () => {
    const { host, guest } = adventure();
    host.send({ type: 'start' });
    endRound(host, guest, 'cleared');
    expect(guest.last('round')).toMatchObject({ round: 1, stage: 1 });
    endRound(host, guest, 'failed');
    expect(guest.last('round')).toMatchObject({ round: 2, stage: 1 });
    endRound(host, guest, 'cleared');
    expect(guest.last('round')).toMatchObject({ round: 3, stage: 2 });
    expect(guest.all('ended')).toHaveLength(0);
  });

  it('ends once the last map is cleared: the host chooses to start again or the room', () => {
    const { host, guest } = adventure(WORLD_COUNT - 1);
    host.send({ type: 'start' });
    for (let stage = (WORLD_COUNT - 1) * MAPS_PER_WORLD; stage < ADVENTURE_STAGES; stage++) {
      expect(guest.last('round')?.stage).toBe(stage);
      endRound(host, guest, 'cleared');
    }
    // No round after the last map.
    wait(RESULT_MS * 2);
    expect(guest.all('round')).toHaveLength(MAPS_PER_WORLD);
    host.send({ type: 'rematch' });
    expect(guest.all('match')).toHaveLength(2);
    expect(guest.last('round')).toMatchObject({ round: 0, stage: (WORLD_COUNT - 1) * MAPS_PER_WORLD });
  });

  it('stops when an end does not say how the map went, or a battle round says it', () => {
    const first = adventure();
    first.host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 10);
    first.host.send({ type: 'over', round: 0, tick: 5, winner: null, hash: HASH });
    expect(first.guest.last('ended')?.reason).toBe('desync');

    const second = adventure();
    second.host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 10);
    second.host.send({ type: 'over', round: 0, tick: 5, winner: null, hash: HASH, outcome: 'cleared' });
    second.guest.send({ type: 'over', round: 0, tick: 5, winner: null, hash: HASH, outcome: 'failed' });
    expect(second.guest.last('ended')?.reason).toBe('desync');

    const third = twoPlayers();
    third.host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 10);
    third.host.send({ type: 'over', round: 0, tick: 5, winner: 0, hash: HASH, outcome: 'cleared' });
    expect(third.guest.last('ended')?.reason).toBe('desync');
  });

  it('leaves out the players of a computer that left, from the next map', () => {
    const { host, guest } = adventure();
    host.send({ type: 'start' });
    wait(COUNTDOWN_MS + TICK_MS * 5);
    guest.peer.leave();
    expect(host.last('gone')).toEqual({ type: 'gone', players: [1] });
    endRound(host, host, 'cleared');
    expect(host.last('round')).toMatchObject({ round: 1, stage: 1, bots: [1] });
  });
});

/** A voice packet as a computer sends it, every sample the same byte. */
function voicePacket(sample = 0x7f): Uint8Array {
  const packet = new Uint8Array(VOICE_PACKET_BYTES).fill(sample);
  packet[0] = VOICE_FORMAT_MULAW;
  return packet;
}

describe('voices', () => {
  it('tell the room whose microphone is on, during a match too', () => {
    const { host, guest } = twoPlayers();
    const micOf = (peer: FakePeer, of: FakePeer) => peer.room().peers.find((entry) => entry.id === of.peer.id)?.mic;
    expect(micOf(host, guest)).toBe(false);
    guest.send({ type: 'mic', on: true });
    expect(micOf(host, guest)).toBe(true);
    expect(micOf(guest, guest)).toBe(true);
    const before = host.inbox.length;
    guest.send({ type: 'mic', on: true });
    expect(host.inbox.length).toBe(before);

    host.send({ type: 'start' });
    guest.send({ type: 'mic', on: false });
    expect(host.room().phase).toBe('match');
    expect(micOf(host, guest)).toBe(false);
  });

  it('remember a microphone turned on before entering a room', () => {
    const host = connect();
    host.send({ type: 'create', version: PROTOCOL_VERSION });
    const guest = connect();
    guest.send({ type: 'mic', on: true });
    guest.send({ type: 'join', version: PROTOCOL_VERSION, code: host.room().code });
    expect(host.room().peers.find((entry) => entry.id === guest.peer.id)?.mic).toBe(true);
  });

  it('go from a microphone that is on to the other computers of its room, and nowhere else', () => {
    const { host, guest } = twoPlayers();
    const third = connect();
    third.send({ type: 'join', version: PROTOCOL_VERSION, code: host.room().code });
    const stranger = connect();
    stranger.send({ type: 'create', version: PROTOCOL_VERSION });
    stranger.send({ type: 'mic', on: true });

    // Microphone off: nothing goes out.
    guest.peer.voice(voicePacket());
    expect(host.voices).toHaveLength(0);

    guest.send({ type: 'mic', on: true });
    const packet = voicePacket(0x42);
    guest.peer.voice(packet);
    expect(host.voices).toEqual([relayedVoice(guest.peer.id, packet)]);
    expect(third.voices).toEqual([relayedVoice(guest.peer.id, packet)]);
    expect(guest.voices).toHaveLength(0);
    expect(stranger.voices).toHaveLength(0);

    // Another room's voice stays there.
    stranger.peer.voice(voicePacket());
    expect(host.voices).toHaveLength(1);

    // During a match too.
    host.send({ type: 'start' });
    guest.peer.voice(packet);
    expect(host.voices).toHaveLength(2);
  });

  it('pass on nothing but voice packets of the one format there is', () => {
    const { host, guest } = twoPlayers();
    guest.send({ type: 'mic', on: true });
    guest.peer.voice(new Uint8Array(VOICE_PACKET_BYTES - 1).fill(VOICE_FORMAT_MULAW));
    guest.peer.voice(new Uint8Array(VOICE_PACKET_BYTES + 1).fill(VOICE_FORMAT_MULAW));
    const unknown = voicePacket();
    unknown[0] = VOICE_FORMAT_MULAW + 1;
    guest.peer.voice(unknown);
    guest.peer.voice(new Uint8Array(0));
    expect(host.voices).toHaveLength(0);

    guest.peer.leave();
    guest.peer.voice(voicePacket());
    expect(host.voices).toHaveLength(0);
  });
});
