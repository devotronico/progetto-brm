/**
 * The game's own server: the built game (dist/) and the relay of online play on one
 * port. Started by `pnpm --filter brm-game serve` (start.mjs), after a build.
 *
 *   PORT       port to listen on (default 3040)
 *   HOST       address to listen on (default: every address of the computer)
 *   RELAY_ONLY "1" to serve only the relay, when the game is published elsewhere
 *              (the game then finds it through VITE_NET_URL)
 *
 * GET /healthz answers 200 in both modes, for the health checks of a host (render.yaml).
 */
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { NET_PATH } from '../src/net/protocol';
import { attachRelay } from './attach';
import { serveStatic } from './static';

const port = Number(process.env.PORT ?? 3040);
const host = process.env.HOST?.trim() || undefined;
const relayOnly = process.env.RELAY_ONLY === '1';

if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`PORT non valida: ${process.env.PORT}`);
  process.exit(1);
}

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const files = relayOnly ? null : serveStatic(dist);
if (files !== null && !existsSync(`${dist}index.html`)) {
  console.warn('Manca la build del gioco (dist/): prima esegui `pnpm build:brm-game`.');
}

/** Answers the health checks of a host: the server is up and the relay with it. */
const HEALTH_PATH = '/healthz';

const isHealthCheck = (url: string | undefined): boolean => {
  try {
    return new URL(url ?? '/', 'http://relay.invalid').pathname === HEALTH_PATH;
  } catch {
    return false;
  }
};

const server = createServer((request, response) => {
  if ((request.method === 'GET' || request.method === 'HEAD') && isHealthCheck(request.url)) {
    response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : 'ok');
    return;
  }
  if (files !== null) return files(request, response);
  response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end('Miccia Corta: qui c’è solo il server delle partite online.');
});
const endpoint = attachRelay(server, { ownUpgrades: true });

server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE' ? `La porta ${port} è già occupata.` : error.message);
  process.exit(1);
});

server.listen(port, host, () => {
  const address = server.address();
  const actual = typeof address === 'object' && address !== null ? address.port : port;
  const lan = Object.values(networkInterfaces())
    .flat()
    .flatMap((entry) => (entry !== undefined && entry.family === 'IPv4' && !entry.internal ? [entry.address] : []));
  const hosts = host === undefined ? ['localhost', ...lan] : [host];
  console.log(relayOnly ? 'Miccia Corta: server delle partite online' : 'Miccia Corta');
  for (const name of hosts) {
    console.log(relayOnly ? `  ws://${name}:${actual}/${NET_PATH}` : `  http://${name}:${actual}/`);
  }
});

let stopping = false;
const stop = (): void => {
  if (stopping) return;
  stopping = true;
  endpoint.close();
  server.close(() => process.exit(0));
  server.closeAllConnections();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
