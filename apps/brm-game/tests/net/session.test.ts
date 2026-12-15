import { describe, expect, it } from 'vitest';
import { VOICE_FRAME_SAMPLES } from '../../src/contracts';
import {
  DEFAULT_ROOM_OPTIONS,
  PROTOCOL_VERSION,
  VOICE_FORMAT_MULAW,
  VOICE_PACKET_BYTES,
  relayedVoice,
  type RoomState,
  type ServerMessage,
} from '../../src/net/protocol';
import {
  PING_EVERY_MS,
  createQueue,
  openSession,
  type SessionListener,
  type SessionOptions,
  type SocketHandlers,
} from '../../src/net/session';

const room = (patch: Partial<RoomState> = {}): RoomState => ({
  code: 'KPQR',
  host: 'p1',
  peers: [{ id: 'p1', ping: null, mic: false }],
  seats: [null, null, null, null],
  options: { ...DEFAULT_ROOM_OPTIONS },
  phase: 'lobby',
  ...patch,
});

/** A session on a socket driven by hand. */
function fakeSession(listener: SessionListener = {}, intent: SessionOptions['intent'] = { type: 'create' }) {
  let handlers: SocketHandlers | null = null;
  let closed = false;
  let time = 0;
  const sent: unknown[] = [];
  const binary: Uint8Array[] = [];
  const session = openSession({
    url: 'ws://relay.test/net',
    intent,
    listener,
    now: () => time,
    socketFactory: (_, given) => {
      handlers = given;
      return {
        send: (text) => sent.push(JSON.parse(text)),
        sendBinary: (bytes) => binary.push(bytes),
        close: () => (closed = true),
      };
    },
  });
  return {
    session,
    sent,
    binary,
    open: () => handlers!.open(),
    receiveBinary: (bytes: Uint8Array) => handlers!.binary(bytes),
    receive: (message: ServerMessage | string) =>
      handlers!.message(typeof message === 'string' ? message : JSON.stringify(message)),
    drop: () => handlers!.close(),
    isClosed: () => closed,
    advance: (ms: number) => (time += ms),
  };
}

describe('the session', () => {
  it('asks for a room once the connection is open', () => {
    const fake = fakeSession({}, { type: 'join', code: 'KPQR' });
    expect(fake.session.status).toBe('connecting');
    expect(fake.sent).toEqual([]);
    fake.open();
    expect(fake.session.status).toBe('open');
    expect(fake.sent).toEqual([{ type: 'join', version: PROTOCOL_VERSION, code: 'KPQR' }]);
  });

  it('follows the room and knows who the host is', () => {
    const seen: [RoomState, RoomState | null][] = [];
    const fake = fakeSession({ room: (next, previous) => seen.push([next, previous]) });
    fake.open();
    fake.receive({ type: 'welcome', peer: 'p1', room: room() });
    expect(fake.session.peer).toBe('p1');
    expect(fake.session.isHost()).toBe(true);
    fake.receive({ type: 'room', room: room({ host: 'p2' }) });
    expect(fake.session.isHost()).toBe(false);
    expect(seen.map(([next, previous]) => [next.host, previous?.host ?? null])).toEqual([
      ['p1', null],
      ['p2', 'p1'],
    ]);
  });

  it('queues the match tick by tick and ignores what it cannot read', () => {
    const fake = fakeSession();
    fake.open();
    fake.receive({ type: 'welcome', peer: 'p1', room: room() });
    fake.receive({ type: 'round', round: 0, seed: 42, bots: [] });
    fake.receive({
      type: 'frames',
      round: 0,
      tick: 1,
      inputs: [
        [36, 36],
        [1, 36],
      ],
    });
    fake.receive('{"type":"frames","round":0,"tick":3,"inputs":"nope"}');
    fake.receive('not json');
    fake.receive({ type: 'ended', reason: 'room' });
    const entries = [];
    for (let entry = fake.session.feed.shift(); entry !== undefined; entry = fake.session.feed.shift()) {
      entries.push(entry);
    }
    expect(entries).toEqual([
      { type: 'round', round: 0, seed: 42, bots: [] },
      { type: 'frame', round: 0, tick: 1, inputs: [36, 36] },
      { type: 'frame', round: 0, tick: 2, inputs: [1, 36] },
      { type: 'ended', reason: 'room' },
    ]);
  });

  it('closes when the relay turns it away', () => {
    const reasons: string[] = [];
    const losses: string[] = [];
    const fake = fakeSession({ refused: (reason) => reasons.push(reason), lost: (loss) => losses.push(loss) });
    fake.open();
    fake.receive({ type: 'refused', reason: 'full' });
    fake.drop();
    expect(reasons).toEqual(['full']);
    expect(losses).toEqual([]);
    expect(fake.session.status).toBe('closed');
    expect(fake.isClosed()).toBe(true);
  });

  it('tells an unreachable relay from a broken connection, and says nothing when it leaves by itself', () => {
    const losses: string[] = [];
    const never = fakeSession({ lost: (loss) => losses.push(loss) });
    never.drop();
    const broken = fakeSession({ lost: (loss) => losses.push(loss) });
    broken.open();
    broken.drop();
    const left = fakeSession({ lost: (loss) => losses.push(loss) });
    left.open();
    left.session.close();
    left.drop();
    expect(losses).toEqual(['unreachable', 'lost']);
  });

  it('measures the round trip and reports it with the next ping', () => {
    const fake = fakeSession();
    fake.open();
    fake.session.update();
    // No ping before being in a room.
    expect(fake.sent).toHaveLength(1);
    fake.receive({ type: 'welcome', peer: 'p1', room: room() });
    fake.session.update();
    expect(fake.sent.at(-1)).toEqual({ type: 'ping', id: 1, rtt: null });
    fake.advance(35);
    fake.receive({ type: 'pong', id: 1 });
    expect(fake.session.ping).toBe(35);
    // Not again until PING_EVERY_MS have gone by.
    fake.session.update();
    expect(fake.sent).toHaveLength(2);
    fake.advance(PING_EVERY_MS);
    fake.session.update();
    expect(fake.sent.at(-1)).toEqual({ type: 'ping', id: 2, rtt: 35 });
  });
});

describe('voices', () => {
  const tone = Float32Array.from({ length: VOICE_FRAME_SAMPLES }, (_, i) => 0.5 * Math.sin(i / 3));

  it('go out once the session is in a room, a packet per frame', () => {
    const fake = fakeSession();
    fake.session.sendVoice(tone);
    fake.open();
    fake.session.sendVoice(tone);
    expect(fake.binary).toHaveLength(0);
    fake.receive({ type: 'welcome', peer: 'p1', room: room() });
    fake.session.sendVoice(tone);
    expect(fake.binary).toHaveLength(1);
    expect(fake.binary[0]).toHaveLength(VOICE_PACKET_BYTES);
    expect(fake.binary[0]![0]).toBe(VOICE_FORMAT_MULAW);
    fake.session.close();
    fake.session.sendVoice(tone);
    expect(fake.binary).toHaveLength(1);
  });

  it('of the others come in as frames, with who sent them', () => {
    const heard: [string, Float32Array][] = [];
    const fake = fakeSession({ voice: (from, frame) => heard.push([from, frame]) });
    const outgoing = fakeSession();
    outgoing.open();
    outgoing.receive({ type: 'welcome', peer: 'p2', room: room() });
    outgoing.session.sendVoice(tone);
    const packet = outgoing.binary[0]!;

    fake.open();
    // Not in a room yet: nobody to hear.
    fake.receiveBinary(relayedVoice('p2', packet));
    fake.receive({ type: 'welcome', peer: 'p1', room: room() });
    fake.receiveBinary(relayedVoice('p2', packet));
    // Its own voice, anything else: ignored.
    fake.receiveBinary(relayedVoice('p1', packet));
    fake.receiveBinary(packet);
    fake.receiveBinary(new Uint8Array([2, 0x70, 0x32]));
    expect(heard.map(([from]) => from)).toEqual(['p2']);
    const frame = heard[0]![1];
    expect(frame).toHaveLength(VOICE_FRAME_SAMPLES);
    for (let i = 0; i < VOICE_FRAME_SAMPLES; i++) expect(Math.abs(frame[i]! - tone[i]!)).toBeLessThan(0.02);
  });
});

describe('the queue', () => {
  it('is first in, first out, with a look ahead', () => {
    const queue = createQueue<number>();
    for (let i = 0; i < 2000; i++) queue.push(i);
    expect(queue.peek(5)).toBe(5);
    for (let i = 0; i < 1500; i++) expect(queue.shift()).toBe(i);
    expect(queue.length).toBe(500);
    expect(queue.peek()).toBe(1500);
    queue.push(2000);
    expect(queue.peek(500)).toBe(2000);
    queue.clear();
    expect(queue.shift()).toBeUndefined();
  });
});
