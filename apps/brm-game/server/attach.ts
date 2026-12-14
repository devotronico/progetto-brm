/**
 * Puts the relay (relay.ts) behind a WebSocket endpoint of an HTTP server: the
 * dev server and the preview of Vite (the relay plugin of vite.config.ts) or the
 * game's own server (main.ts).
 * The endpoint answers on any path ending in "/net" (NET_PATH), so the game finds
 * it next to its page even when served from a sub-folder.
 */
import type { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { MAX_MESSAGE_BYTES, NET_PATH, parseClientMessage } from '../src/net/protocol';
import { createRelay, type Relay, type RelayOptions } from './relay';

/** How often the relay looks for frames that are due; the clock itself is the relay's. */
const PUMP_MS = 4;
/** A connection that does not answer a ping within this long is closed. */
const HEARTBEAT_MS = 10_000;
/** Messages a computer may send: a burst of this many, refilled at this rate per second. */
const MESSAGE_BURST = 600;
const MESSAGES_PER_SECOND = 300;
/** A computer that leaves this much unread is too far behind to keep up: it is dropped. */
const MAX_BUFFERED_BYTES = 1 << 20;

export interface AttachOptions extends RelayOptions {
  /** Close upgrade requests for other paths (the game's own server has nothing else to upgrade). */
  ownUpgrades?: boolean;
}

export interface RelayEndpoint {
  readonly relay: Relay;
  close(): void;
}

interface Connection {
  alive: boolean;
  tokens: number;
  refilledAt: number;
}

const isRelayPath = (url: string | undefined): boolean => {
  try {
    return new URL(url ?? '/', 'http://relay.invalid').pathname.endsWith(`/${NET_PATH}`);
  } catch {
    return false;
  }
};

/** An HTTP server of any kind (Vite's may be HTTP/2): the relay needs its upgrade requests and its closing. */
export type UpgradeSource = EventEmitter;

export function attachRelay(server: UpgradeSource, options: AttachOptions = {}): RelayEndpoint {
  const relay = createRelay(options);
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES, perMessageDeflate: false });
  const connections = new Map<WebSocket, Connection>();
  let pump: ReturnType<typeof setInterval> | null = null;

  const onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    if (!isRelayPath(request.url)) {
      if (options.ownUpgrades === true) socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws, request));
  };

  sockets.on('connection', (ws: WebSocket) => {
    const connection: Connection = { alive: true, tokens: MESSAGE_BURST, refilledAt: performance.now() };
    connections.set(ws, connection);
    pump ??= setInterval(() => relay.pump(), PUMP_MS);

    const peer = relay.connect({
      send(message) {
        if (ws.readyState !== ws.OPEN) return;
        if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
          ws.terminate();
          return;
        }
        ws.send(JSON.stringify(message));
      },
    });

    ws.on('message', (data, isBinary) => {
      const now = performance.now();
      connection.tokens = Math.min(
        MESSAGE_BURST,
        connection.tokens + ((now - connection.refilledAt) / 1000) * MESSAGES_PER_SECOND,
      );
      connection.refilledAt = now;
      if (connection.tokens < 1 || isBinary) return;
      connection.tokens -= 1;
      const message = parseClientMessage(data.toString());
      if (message !== null) peer.receive(message);
    });
    ws.on('pong', () => {
      connection.alive = true;
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      connections.delete(ws);
      peer.leave();
      if (connections.size === 0 && pump !== null) {
        clearInterval(pump);
        pump = null;
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const [ws, connection] of connections) {
      if (!connection.alive) {
        ws.terminate();
        continue;
      }
      connection.alive = false;
      ws.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  server.on('upgrade', onUpgrade);

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    server.off('upgrade', onUpgrade);
    clearInterval(heartbeat);
    if (pump !== null) clearInterval(pump);
    pump = null;
    for (const ws of connections.keys()) ws.terminate();
    sockets.close();
  };
  server.on('close', close);

  return { relay, close };
}
