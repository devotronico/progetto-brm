/**
 * This computer's connection to the relay of online play (server/relay.ts). It
 * keeps the latest state of the room and queues what a match is made of - its
 * start, the start of each round, the input frames, its end - for the match flow
 * to play in order, at its own pace. Voices come and go through it too.
 */
import { decodeVoice, encodeVoice } from './voice';
import {
  PROTOCOL_VERSION,
  parseRelayedVoice,
  parseServerMessage,
  type ClientMessage,
  type EndReason,
  type NetMatchSettings,
  type Refusal,
  type RoomState,
} from './protocol';

// ───────────────────────────── sockets ─────────────────────────────

export interface SocketHandlers {
  open(): void;
  message(text: string): void;
  /** A binary message: a voice packet. */
  binary(bytes: Uint8Array): void;
  /** The connection closed, or could not be made. */
  close(): void;
}

export interface NetSocket {
  send(text: string): void;
  sendBinary(bytes: Uint8Array<ArrayBuffer>): void;
  close(): void;
}

/** Opens a connection to `url`; the browser's WebSocket by default (socketFactory). */
export type SocketFactory = (url: string, handlers: SocketHandlers) => NetSocket;

/** The WebSocket of the browser (Node has the same one). */
export const webSocketFactory: SocketFactory = (url, handlers) => {
  let socket: WebSocket;
  try {
    socket = new WebSocket(url);
  } catch {
    queueMicrotask(() => handlers.close());
    return { send: () => undefined, sendBinary: () => undefined, close: () => undefined };
  }
  socket.binaryType = 'arraybuffer';
  socket.onopen = () => handlers.open();
  socket.onmessage = (event: MessageEvent) => {
    if (typeof event.data === 'string') handlers.message(event.data);
    else if (event.data instanceof ArrayBuffer) handlers.binary(new Uint8Array(event.data));
  };
  // An error is always followed by close.
  socket.onclose = () => handlers.close();
  return {
    send(text) {
      if (socket.readyState === WebSocket.OPEN) socket.send(text);
    },
    sendBinary(bytes) {
      if (socket.readyState === WebSocket.OPEN) socket.send(bytes);
    },
    close() {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.close();
    },
  };
};

// ───────────────────────────── queue ─────────────────────────────

/** First in, first out, with a look at what is coming. */
export interface Queue<T> {
  readonly length: number;
  /** The entry `offset` places from the front, without taking it. */
  peek(offset?: number): T | undefined;
  push(item: T): void;
  shift(): T | undefined;
  clear(): void;
}

export function createQueue<T>(): Queue<T> {
  let items: T[] = [];
  let head = 0;
  return {
    get length(): number {
      return items.length - head;
    },
    peek: (offset = 0) => items[head + offset],
    push(item: T): void {
      items.push(item);
    },
    shift(): T | undefined {
      if (head >= items.length) return undefined;
      const item = items[head];
      head += 1;
      // Drop what was read once it is most of the array.
      if (head > 512 && head * 2 > items.length) {
        items = items.slice(head);
        head = 0;
      }
      return item;
    },
    clear(): void {
      items = [];
      head = 0;
    },
  };
}

// ───────────────────────────── session ─────────────────────────────

export type FeedEntry =
  | { type: 'match'; settings: NetMatchSettings }
  /** `stage`: in the adventure, the map of the round. */
  | { type: 'round'; round: number; seed: number; bots: number[]; stage?: number }
  /** The input codes of one tick, one per participant. */
  | { type: 'frame'; round: number; tick: number; inputs: number[] }
  | { type: 'ended'; reason: EndReason };

export type SessionStatus = 'connecting' | 'open' | 'closed';

/** Why the connection is gone: the relay could not be reached, or the connection broke. */
export type SessionLoss = 'unreachable' | 'lost';

export type SessionIntent = { type: 'create' } | { type: 'join'; code: string };

export interface SessionListener {
  /** The room changed; `previous` is null on entering it. */
  room?(room: RoomState, previous: RoomState | null): void;
  /** The relay turned this computer away; the session is closed. */
  refused?(reason: Refusal): void;
  /** The computer of these participants left the match. */
  gone?(players: number[]): void;
  /** The connection is gone (not after close()). */
  lost?(loss: SessionLoss): void;
  /** A frame of the voice of another computer of the room (contracts.ts, VoiceChat). */
  voice?(from: string, frame: Float32Array): void;
}

export interface SessionOptions {
  /** Address of the relay (protocol.ts, relayUrl). */
  readonly url: string;
  readonly intent: SessionIntent;
  readonly listener: SessionListener;
  /** Default: the browser's WebSocket. */
  readonly socketFactory?: SocketFactory;
  /** Milliseconds, for the round trip. Default: performance.now(). */
  readonly now?: () => number;
}

export interface NetSession {
  readonly status: SessionStatus;
  /** This computer, as the relay calls it; null until it is in a room. */
  readonly peer: string | null;
  readonly room: RoomState | null;
  /** Latest round trip to the relay, in milliseconds. */
  readonly ping: number | null;
  /** What the match flow plays, oldest first. */
  readonly feed: Queue<FeedEntry>;
  isHost(): boolean;
  send(message: ClientMessage): void;
  /** Sends a frame of this computer's voice to the others of the room (once in it). */
  sendVoice(frame: Float32Array): void;
  /** Call on every frame: keeps the round trip measured. */
  update(): void;
  /** Leaves the room. */
  close(): void;
}

/** How often the round trip is measured. */
export const PING_EVERY_MS = 2000;

export function openSession(options: SessionOptions): NetSession {
  const { listener } = options;
  const now = options.now ?? (() => performance.now());
  const feed = createQueue<FeedEntry>();
  let status: SessionStatus = 'connecting';
  let opened = false;
  let peer: string | null = null;
  let room: RoomState | null = null;
  let ping: number | null = null;
  let pingId = 0;
  let pingSentAt: number | null = null;
  let lastPing = -Infinity;

  function send(message: ClientMessage): void {
    if (status === 'open') socket.send(JSON.stringify(message));
  }

  function shut(): void {
    if (status === 'closed') return;
    status = 'closed';
    socket.close();
  }

  function setRoom(next: RoomState): void {
    const previous = room;
    room = next;
    listener.room?.(next, previous);
  }

  function receive(text: string): void {
    const message = parseServerMessage(text);
    if (message === null) return;
    switch (message.type) {
      case 'welcome':
        peer = message.peer;
        setRoom(message.room);
        return;
      case 'room':
        setRoom(message.room);
        return;
      case 'refused':
        shut();
        listener.refused?.(message.reason);
        return;
      case 'match':
        feed.push({ type: 'match', settings: message.settings });
        return;
      case 'round':
        feed.push({
          type: 'round',
          round: message.round,
          seed: message.seed,
          bots: message.bots,
          ...(message.stage === undefined ? {} : { stage: message.stage }),
        });
        return;
      case 'frames':
        message.inputs.forEach((inputs, offset) =>
          feed.push({ type: 'frame', round: message.round, tick: message.tick + offset, inputs }),
        );
        return;
      case 'ended':
        feed.push({ type: 'ended', reason: message.reason });
        return;
      case 'gone':
        listener.gone?.(message.players);
        return;
      case 'pong':
        if (message.id === pingId && pingSentAt !== null) {
          ping = Math.max(0, Math.round(now() - pingSentAt));
          pingSentAt = null;
        }
        return;
    }
  }

  const socket = (options.socketFactory ?? webSocketFactory)(options.url, {
    open() {
      if (status !== 'connecting') return;
      status = 'open';
      opened = true;
      const { intent } = options;
      send(
        intent.type === 'create'
          ? { type: 'create', version: PROTOCOL_VERSION }
          : { type: 'join', version: PROTOCOL_VERSION, code: intent.code },
      );
    },
    message(text) {
      if (status === 'open') receive(text);
    },
    binary(bytes) {
      if (status !== 'open' || peer === null) return;
      const voice = parseRelayedVoice(bytes);
      if (voice !== null && voice.from !== peer) listener.voice?.(voice.from, decodeVoice(voice.samples));
    },
    close() {
      if (status === 'closed') return;
      status = 'closed';
      listener.lost?.(opened ? 'lost' : 'unreachable');
    },
  });

  return {
    get status(): SessionStatus {
      return status;
    },
    get peer(): string | null {
      return peer;
    },
    get room(): RoomState | null {
      return room;
    },
    get ping(): number | null {
      return ping;
    },
    feed,
    isHost: () => peer !== null && room?.host === peer,
    send,

    sendVoice(frame: Float32Array): void {
      if (status === 'open' && peer !== null) socket.sendBinary(encodeVoice(frame));
    },

    update(): void {
      const time = now();
      if (status !== 'open' || peer === null || time - lastPing < PING_EVERY_MS) return;
      lastPing = time;
      pingId += 1;
      pingSentAt = time;
      send({ type: 'ping', id: pingId, rtt: ping });
    },

    close(): void {
      shut();
      feed.clear();
    },
  };
}
