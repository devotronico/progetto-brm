/**
 * Two computers play a round through the real relay, over real WebSockets: the
 * relay's clock runs fast, the players press at random, and both computers must
 * end the round on the same tick, with the same winner and the same state.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { attachRelay, type RelayEndpoint } from '../../server/attach';
import { createMatch, netMatchSettings, recordRound, roundConfig, type MatchState } from '../../src/app/match';
import { createNetDrivers, stepNetRound, type PlayerDriver } from '../../src/app/round';
import type { DeviceId } from '../../src/contracts';
import { CHECK_TICKS, DEFAULT_ROOM_OPTIONS, IDLE_INPUT, INPUT_CHARGE } from '../../src/net/protocol';
import { openSession, type NetSession } from '../../src/net/session';
import { getArena } from '../../src/sim/arenas';
import { createBot } from '../../src/sim/bot';
import { createGame, hashState } from '../../src/sim/game';
import { seedRng, nextRandom } from '../../src/sim/rng';
import type { GameState } from '../../src/sim/types';

/** The relay's clock runs this many times faster than real time. */
const SPEED = 40;

let server: Server | null = null;
let endpoint: RelayEndpoint | null = null;
const sessions: NetSession[] = [];

afterEach(async () => {
  for (const session of sessions.splice(0)) session.close();
  endpoint?.close();
  endpoint = null;
  await new Promise<void>((resolve) => (server === null ? resolve() : server.close(() => resolve())));
  server = null;
});

async function startRelay(): Promise<string> {
  server = createServer((_, response) => response.end());
  endpoint = attachRelay(server, { ownUpgrades: true, now: () => performance.now() * SPEED });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return `ws://127.0.0.1:${(server.address() as AddressInfo).port}/net`;
}

async function until(condition: () => boolean, what: string, timeout = 10_000): Promise<void> {
  const end = performance.now() + timeout;
  while (!condition()) {
    if (performance.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

interface Ending {
  tick: number;
  winner: number | null;
  hash: string;
}

/** A computer of the room: plays the feed with the game's own simulation, pressing at random. */
function createPlayer(session: NetSession, seed: number) {
  const rng = { rng: seedRng(seed) };
  let match: MatchState | null = null;
  let state: GameState | null = null;
  let drivers: PlayerDriver[] = [];
  let roundNumber = -1;
  const ends: Ending[] = [];
  const isDevice = (device: string): device is DeviceId => device === 'kb1';

  function press(): void {
    if (match === null || state === null || state.phase !== 'playing') return;
    match.settings.participants.forEach((participant, index) => {
      if (participant.kind !== 'human' || nextRandom(rng) > 0.08) return;
      const move = Math.floor(nextRandom(rng) * 5);
      const code = (move === 4 ? IDLE_INPUT : move | (4 << 3)) | (nextRandom(rng) < 0.3 ? INPUT_CHARGE : 0);
      session.send({ type: 'input', round: roundNumber, player: index, code });
    });
  }

  function play(): void {
    for (let entry = session.feed.shift(); entry !== undefined; entry = session.feed.shift()) {
      if (entry.type === 'match') {
        match = createMatch(netMatchSettings(entry.settings, session.peer!, isDevice));
      } else if (entry.type === 'round' && match !== null) {
        roundNumber = entry.round;
        state = createGame(roundConfig(match, getArena(match.settings.arenaId), entry.seed));
        drivers = createNetDrivers(match.settings.participants, entry.seed, createBot);
      } else if (entry.type === 'frame' && state !== null && match !== null && state.phase !== 'over') {
        expect(entry.tick).toBe(state.tick + 1);
        stepNetRound(state, drivers, entry.inputs);
        // The step changed the phase behind the narrowing's back.
        if ((state as GameState).phase === 'over') {
          const end = { tick: state.tick, winner: state.winner, hash: hashState(state) };
          ends.push(end);
          session.send({ type: 'over', round: roundNumber, ...end });
          match = recordRound(match, { winner: state.winner, kills: state.players.map((player) => player.kills) });
        } else if (state.tick % CHECK_TICKS === 0) {
          session.send({ type: 'check', round: roundNumber, tick: state.tick, hash: hashState(state) });
        }
      } else if (entry.type === 'ended') {
        throw new Error(`the match ended: ${entry.reason}`);
      }
    }
    press();
  }

  return { play, ends };
}

describe('online lockstep', () => {
  it('plays the same round on two computers', async () => {
    const url = await startRelay();
    const host = openSession({ url, intent: { type: 'create' }, listener: {} });
    sessions.push(host);
    await until(() => host.room !== null, 'the room');
    const guest = openSession({ url, intent: { type: 'join', code: host.room!.code }, listener: {} });
    sessions.push(guest);
    await until(() => guest.room !== null, 'the guest');

    host.send({ type: 'seat', device: 'kb1' });
    guest.send({ type: 'seat', device: 'kb1' });
    host.send({
      type: 'options',
      options: { ...DEFAULT_ROOM_OPTIONS, cpuCount: 2, difficulty: 'hard', roundsToWin: 1, roundSeconds: 60 },
    });
    await until(() => host.room?.options.cpuCount === 2 && host.room.seats[1] !== null, 'the seats');
    host.send({ type: 'start' });

    const players = [createPlayer(host, 11), createPlayer(guest, 22)];
    const timer = setInterval(() => players.forEach((player) => player.play()), 2);
    try {
      await until(() => players.every((player) => player.ends.length === 1), 'the end of the round', 25_000);
    } finally {
      clearInterval(timer);
    }

    const [first, second] = players.map((player) => player.ends[0]!);
    expect(second).toEqual(first);
    expect(first!.tick).toBeGreaterThan(60);
  }, 30_000);
});
