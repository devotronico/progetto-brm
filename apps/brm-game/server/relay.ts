/**
 * The relay of online play: rooms of up to four computers, and the clock of their
 * rounds. It never runs the rules. During a round it stamps every player's latest
 * input with the tick it applies to and sends each computer the same frames
 * (src/net/protocol.ts); the computers step identical simulations and report how
 * the round ended, which also keeps the score here - or, in the adventure, the map
 * the next round is played on. A computer that falls behind
 * never holds the others up: the clock does not wait, the late one catches up.
 * Voices go through too, from a computer whose microphone is on to the others of
 * its room, and the relay never looks inside them.
 *
 * Pure logic: the connections arrive as PeerLinks and time from `now()`, so the
 * same code runs behind the WebSocket server (attach.ts) and in the tests.
 */
import { COUNTDOWN, ROUND_END } from '../src/app/timing';
import { TICK_RATE } from '../src/config';
import { AWAITED_PAD, GAMEPAD_DEVICES, SLOT_COUNT } from '../src/contracts';
import { ADVENTURE_STAGES, worldStart } from '../src/sim/adventure';
import type { AdventureOutcome } from '../src/sim/types';
import {
  CHECK_TICKS,
  DEFAULT_ROOM_OPTIONS,
  IDLE_INPUT,
  INPUT_CHARGE,
  PROTOCOL_VERSION,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  isVoicePacket,
  normalizeRoomCode,
  normalizeRoomOptions,
  relayedVoice,
  roomParticipants,
  roomStartBlocker,
  type ClientMessage,
  type EndReason,
  type NetMatchSettings,
  type RoomOptions,
  type RoomSeat,
  type RoomState,
  type ServerMessage,
} from '../src/net/protocol';

/** From the start of a round to its first tick: the countdown every computer shows. */
export const COUNTDOWN_MS = (COUNTDOWN.leadIn + COUNTDOWN.count * COUNTDOWN.beat) * 1000;
/** From the end of a round to the next one, unless somebody presses "Avanti" first. */
export const RESULT_MS = (ROUND_END.beat + ROUND_END.autoContinue) * 1000;
/** "Avanti" counts only once the result has been up for a moment, as on one computer. */
export const NEXT_GUARD_MS = (ROUND_END.beat + ROUND_END.confirmGuard) * 1000;

const TICK_MS = 1000 / TICK_RATE;
/** After a stall the relay catches up over a few pumps instead of sending one huge message. */
const MAX_FRAMES_PER_SEND = 30;
/** Fingerprints older than this are forgotten. */
const CHECK_MEMORY_TICKS = CHECK_TICKS * 8;
/** A change of ping smaller than this is not worth telling the room about. */
const PING_NEWS_MS = 8;
/** The devices of a seat are plain text for the relay; these are the controllers. */
const GAMEPADS: readonly string[] = GAMEPAD_DEVICES;

/** One computer's connection, as the relay sees it. */
export interface PeerLink {
  send(message: ServerMessage): void;
  /** A voice packet of another computer of the room (protocol.ts, relayedVoice); it may be dropped. */
  sendVoice(packet: Uint8Array): void;
}

export interface RelayOptions {
  /** Milliseconds from any fixed origin. Default: performance.now(). */
  now?: () => number;
  /** A float in [0, 1), for room codes and round seeds. Default: crypto.getRandomValues. */
  random?: () => number;
  /** Rooms open at the same time; past this, new rooms are refused as 'busy'. Default 1000. */
  maxRooms?: number;
}

/** A connected computer: its messages go in, and leave() when the connection is gone. */
export interface RelayPeer {
  readonly id: string;
  receive(message: ClientMessage): void;
  /** A voice packet of this computer (protocol.ts, "voices"). */
  voice(packet: Uint8Array): void;
  leave(): void;
}

export interface Relay {
  connect(link: PeerLink): RelayPeer;
  /** Sends the frames that are due and starts the rounds whose time has come. Call every few milliseconds. */
  pump(): void;
  stats(): { rooms: number; peers: number };
}

interface Peer {
  readonly id: string;
  readonly link: PeerLink;
  room: Room | null;
  ping: number | null;
  mic: boolean;
}

/**
 * countdown → playing → result → countdown … until somebody has won enough rounds (in the
 * adventure: until the last map is cleared): then 'over', where the host chooses between a
 * rematch and the room.
 */
type MatchPhase = 'countdown' | 'playing' | 'result' | 'over';

interface MatchRun {
  readonly settings: NetMatchSettings;
  readonly scores: number[];
  /**
   * Participants whose computer left: they stand still, and from the next round a CPU drives
   * them - in the adventure they are out.
   */
  readonly bots: Set<number>;
  /** Adventure: the stage of the round being played, or of the next one once a map is cleared. */
  stage: number;
  round: number;
  phase: MatchPhase;
  /** When tick 1 of the round is due. */
  startAt: number;
  /** The last tick whose frame went out. */
  lastTick: number;
  /** Latest input of each participant, without the charge press. */
  readonly held: number[];
  /** A charge press waiting for the next frame: it goes out exactly once. */
  readonly charge: boolean[];
  /** How the round ended, as first reported; the later reports must agree. */
  end: {
    readonly tick: number;
    readonly winner: number | null;
    readonly hash: string;
    readonly outcome: AdventureOutcome | null;
    readonly at: number;
  } | null;
  /** When the next round starts (phase 'result'). */
  nextAt: number;
  /** Fingerprints of the round's states by tick, as first reported. */
  readonly checks: Map<number, string>;
}

interface Room {
  readonly code: string;
  readonly peers: Peer[];
  host: Peer;
  readonly seats: (RoomSeat | null)[];
  options: RoomOptions;
  match: MatchRun | null;
}

function cryptoRandom(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! / 0x1_0000_0000;
}

export function createRelay(options: RelayOptions = {}): Relay {
  const now = options.now ?? (() => performance.now());
  const random = options.random ?? cryptoRandom;
  const maxRooms = options.maxRooms ?? 1000;
  const rooms = new Map<string, Room>();
  let peerCount = 0;
  let lastPeerId = 0;

  // ───────────────────────────── messages ─────────────────────────────

  function view(room: Room): RoomState {
    return {
      code: room.code,
      host: room.host.id,
      peers: room.peers.map((peer) => ({ id: peer.id, ping: peer.ping, mic: peer.mic })),
      seats: room.seats.map((seat) => (seat === null ? null : { ...seat })),
      options: { ...room.options },
      phase: room.match === null ? 'lobby' : 'match',
    };
  }

  function broadcast(room: Room, message: ServerMessage): void {
    for (const peer of room.peers) peer.link.send(message);
  }

  const broadcastRoom = (room: Room): void => broadcast(room, { type: 'room', room: view(room) });

  function newCode(): string | null {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!rooms.has(code)) return code;
    }
    return null;
  }

  // ───────────────────────────── rooms ─────────────────────────────

  function create(peer: Peer, version: number): void {
    if (peer.room !== null) return;
    if (version !== PROTOCOL_VERSION) return peer.link.send({ type: 'refused', reason: 'version' });
    const code = rooms.size < maxRooms ? newCode() : null;
    if (code === null) return peer.link.send({ type: 'refused', reason: 'busy' });
    const room: Room = {
      code,
      peers: [peer],
      host: peer,
      seats: new Array<RoomSeat | null>(SLOT_COUNT).fill(null),
      options: { ...DEFAULT_ROOM_OPTIONS },
      match: null,
    };
    rooms.set(code, room);
    peer.room = room;
    peer.link.send({ type: 'welcome', peer: peer.id, room: view(room) });
  }

  function join(peer: Peer, version: number, typed: string): void {
    if (peer.room !== null) return;
    if (version !== PROTOCOL_VERSION) return peer.link.send({ type: 'refused', reason: 'version' });
    const code = normalizeRoomCode(typed);
    const room = code === null ? undefined : rooms.get(code);
    if (room === undefined) return peer.link.send({ type: 'refused', reason: 'noRoom' });
    if (room.peers.length >= SLOT_COUNT) return peer.link.send({ type: 'refused', reason: 'full' });
    if (room.match !== null) return peer.link.send({ type: 'refused', reason: 'playing' });
    room.peers.push(peer);
    peer.room = room;
    peer.link.send({ type: 'welcome', peer: peer.id, room: view(room) });
    for (const other of room.peers) {
      if (other !== peer) other.link.send({ type: 'room', room: view(room) });
    }
  }

  /** Keeps the CPU count within what the seats leave free. */
  function settle(room: Room): void {
    room.options = normalizeRoomOptions(room.options, room.seats) ?? room.options;
  }

  function seat(peer: Peer, room: Room, device: string): void {
    if (room.match !== null) return;
    if (room.seats.some((taken) => taken !== null && taken.peer === peer.id && taken.device === device)) return;
    const free = room.seats.indexOf(null);
    if (free < 0) return;
    room.seats[free] = { peer: peer.id, device };
    settle(room);
    broadcastRoom(room);
  }

  function unseat(peer: Peer, room: Room, slot: number): void {
    if (room.match !== null || room.seats[slot]?.peer !== peer.id) return;
    room.seats[slot] = null;
    broadcastRoom(room);
  }

  /** The player of a seat switches controls: the seat stays, with another device of the same computer. */
  function switchDevice(peer: Peer, room: Room, slot: number, device: string): void {
    const seat = room.seats[slot];
    if (room.match !== null || seat?.peer !== peer.id || seat.device === device) return;
    // A device plays one seat only; any number of seats may wait for a controller.
    const taken = room.seats.some((other) => other !== null && other.peer === peer.id && other.device === device);
    if (taken && device !== AWAITED_PAD) return;
    // A controller only takes a seat that waits for one: of two pressing at once, the first keeps it.
    if (GAMEPADS.includes(device) && seat.device !== AWAITED_PAD) return;
    room.seats[slot] = { peer: peer.id, device };
    broadcastRoom(room);
  }

  function setOptions(peer: Peer, room: Room, wanted: RoomOptions): void {
    if (room.match !== null || peer !== room.host) return;
    const options = normalizeRoomOptions(wanted, room.seats);
    if (options === null) return;
    room.options = options;
    broadcastRoom(room);
  }

  function leave(peer: Peer): void {
    const room = peer.room;
    if (room === null) return;
    peer.room = null;
    room.peers.splice(room.peers.indexOf(peer), 1);
    room.seats.forEach((taken, slot) => {
      if (taken?.peer === peer.id) room.seats[slot] = null;
    });
    if (room.peers.length === 0) {
      rooms.delete(room.code);
      return;
    }
    if (room.host === peer) room.host = room.peers[0]!;
    const run = room.match;
    if (run !== null) {
      const players = run.settings.participants.flatMap((participant, index) =>
        participant.kind === 'human' && participant.peer === peer.id && !run.bots.has(index) ? [index] : [],
      );
      for (const index of players) {
        run.bots.add(index);
        run.held[index] = IDLE_INPUT;
        run.charge[index] = false;
      }
      if (players.length > 0) broadcast(room, { type: 'gone', players });
    }
    settle(room);
    broadcastRoom(room);
  }

  // ───────────────────────────── matches ─────────────────────────────

  function startMatch(room: Room): boolean {
    if (roomStartBlocker(room) !== null) return false;
    const participants = roomParticipants(room);
    const { mode, world } = room.options;
    const settings: NetMatchSettings = {
      mode,
      world,
      participants,
      arenaId: room.options.arenaId,
      roundsToWin: room.options.roundsToWin,
      roundSeconds: room.options.roundSeconds,
      difficulty: room.options.difficulty,
      // A custom map is the host's: every computer gets it with the match.
      ...(room.options.map === undefined ? {} : { map: room.options.map }),
    };
    room.match = {
      settings,
      scores: participants.map(() => 0),
      bots: new Set(),
      stage: mode === 'adventure' ? worldStart(world) : 0,
      round: 0,
      phase: 'countdown',
      startAt: 0,
      lastTick: 0,
      held: participants.map(() => IDLE_INPUT),
      charge: participants.map(() => false),
      end: null,
      nextAt: 0,
      checks: new Map(),
    };
    broadcast(room, { type: 'match', settings });
    broadcastRoom(room);
    startRound(room, room.match, 0);
    return true;
  }

  function startRound(room: Room, run: MatchRun, round: number): void {
    run.round = round;
    run.phase = 'countdown';
    run.startAt = now() + COUNTDOWN_MS;
    run.lastTick = 0;
    run.held.fill(IDLE_INPUT);
    run.charge.fill(false);
    run.end = null;
    run.checks.clear();
    const seed = Math.floor(random() * 0x1_0000_0000);
    const bots = [...run.bots].sort((a, b) => a - b);
    const adventure = run.settings.mode === 'adventure';
    broadcast(room, { type: 'round', round, seed, bots, ...(adventure ? { stage: run.stage } : {}) });
  }

  function endMatch(room: Room, reason: EndReason): void {
    room.match = null;
    broadcast(room, { type: 'ended', reason });
    settle(room);
    broadcastRoom(room);
  }

  function input(peer: Peer, run: MatchRun, round: number, player: number, code: number): void {
    if (round !== run.round || (run.phase !== 'countdown' && run.phase !== 'playing') || run.bots.has(player)) return;
    const participant = run.settings.participants[player];
    if (participant?.kind !== 'human' || participant.peer !== peer.id) return;
    run.held[player] = code & ~INPUT_CHARGE;
    // A charge press counts from the first tick, as after "VIA!" on one computer. A computer whose
    // countdown ended a little before the relay's loses no direction that is held down.
    if ((code & INPUT_CHARGE) !== 0 && now() >= run.startAt) run.charge[player] = true;
  }

  function check(room: Room, run: MatchRun, round: number, tick: number, hash: string): void {
    // A computer can only fingerprint a tick whose frame has gone out: any other is not genuine.
    if (round !== run.round || run.phase === 'over' || tick > run.lastTick) return;
    const known = run.checks.get(tick);
    if (known === undefined) {
      run.checks.set(tick, hash);
      for (const old of run.checks.keys()) if (old < tick - CHECK_MEMORY_TICKS) run.checks.delete(old);
    } else if (known !== hash) {
      endMatch(room, 'desync');
    }
  }

  function over(
    room: Room,
    run: MatchRun,
    round: number,
    tick: number,
    winner: number | null,
    hash: string,
    outcome: AdventureOutcome | null,
  ): void {
    if (round !== run.round) return;
    if (run.end !== null) {
      // Every computer must have ended the round at the same tick, the same way.
      const { end } = run;
      if (end.tick !== tick || end.winner !== winner || end.hash !== hash || end.outcome !== outcome) {
        endMatch(room, 'desync');
      }
      return;
    }
    const adventure = run.settings.mode === 'adventure';
    // A map of the adventure ends cleared or lost, with no winner; a round of a battle has no outcome.
    const fits = adventure ? outcome !== null && winner === null : outcome === null;
    if (run.phase !== 'playing' || tick > run.lastTick || !fits || (winner !== null && winner >= run.scores.length)) {
      // An end the frames sent so far cannot have produced.
      endMatch(room, 'desync');
      return;
    }
    run.end = { tick, winner, hash, outcome, at: now() };
    if (winner !== null) run.scores[winner] = (run.scores[winner] ?? 0) + 1;
    if (outcome === 'cleared') run.stage += 1;
    const done = adventure
      ? run.stage >= ADVENTURE_STAGES
      : winner !== null && run.scores[winner]! >= run.settings.roundsToWin;
    if (done) {
      run.phase = 'over';
    } else {
      run.phase = 'result';
      run.nextAt = run.end.at + RESULT_MS;
    }
  }

  function next(run: MatchRun, round: number): void {
    if (run.phase !== 'result' || round !== run.round || run.end === null) return;
    if (now() >= run.end.at + NEXT_GUARD_MS) run.nextAt = Math.min(run.nextAt, now());
  }

  /** Frames up to `upTo`: every participant's latest input, each pending charge press in the first one. */
  function sendFrames(room: Room, run: MatchRun, upTo: number): void {
    const from = run.lastTick + 1;
    const inputs: number[][] = [];
    for (let tick = from; tick <= upTo; tick++) {
      inputs.push(
        run.settings.participants.map((participant, index) => {
          if (participant.kind === 'bot' || run.bots.has(index)) return IDLE_INPUT;
          const code = run.held[index]! | (run.charge[index] ? INPUT_CHARGE : 0);
          run.charge[index] = false;
          return code;
        }),
      );
    }
    run.lastTick = upTo;
    broadcast(room, { type: 'frames', round: run.round, tick: from, inputs });
  }

  function pumpRoom(room: Room, run: MatchRun, time: number): void {
    if (run.phase === 'countdown' || run.phase === 'playing') {
      if (time < run.startAt) return;
      run.phase = 'playing';
      const due = Math.floor((time - run.startAt) / TICK_MS) + 1;
      if (due > run.lastTick) sendFrames(room, run, Math.min(due, run.lastTick + MAX_FRAMES_PER_SEND));
    } else if (run.phase === 'result' && time >= run.nextAt) {
      startRound(room, run, run.round + 1);
    }
  }

  // ───────────────────────────── voices ─────────────────────────────

  /** The microphone is everybody's business, during a match too: the room hears about it at once. */
  function setMic(peer: Peer, on: boolean): void {
    if (peer.mic === on) return;
    peer.mic = on;
    if (peer.room !== null) broadcastRoom(peer.room);
  }

  function voice(peer: Peer, packet: Uint8Array): void {
    const room = peer.room;
    if (room === null || !peer.mic || room.peers.length < 2 || !isVoicePacket(packet)) return;
    const relayed = relayedVoice(peer.id, packet);
    for (const other of room.peers) if (other !== peer) other.link.sendVoice(relayed);
  }

  // ───────────────────────────── peers ─────────────────────────────

  function receive(peer: Peer, message: ClientMessage): void {
    if (message.type === 'ping') {
      const news = message.rtt !== null && (peer.ping === null || Math.abs(message.rtt - peer.ping) >= PING_NEWS_MS);
      peer.ping = message.rtt;
      peer.link.send({ type: 'pong', id: message.id });
      if (news && peer.room !== null && peer.room.match === null) broadcastRoom(peer.room);
      return;
    }
    if (message.type === 'mic') return setMic(peer, message.on);
    if (message.type === 'create') return create(peer, message.version);
    if (message.type === 'join') return join(peer, message.version, message.code);
    const room = peer.room;
    if (room === null) return;
    const run = room.match;
    switch (message.type) {
      case 'seat':
        return seat(peer, room, message.device);
      case 'device':
        return switchDevice(peer, room, message.slot, message.device);
      case 'unseat':
        return unseat(peer, room, message.slot);
      case 'options':
        return setOptions(peer, room, message.options);
      case 'start':
        if (run === null && peer === room.host) startMatch(room);
        return;
      case 'input':
        if (run !== null) input(peer, run, message.round, message.player, message.code);
        return;
      case 'check':
        if (run !== null) check(room, run, message.round, message.tick, message.hash);
        return;
      case 'over':
        if (run !== null) {
          over(room, run, message.round, message.tick, message.winner, message.hash, message.outcome ?? null);
        }
        return;
      case 'next':
        if (run !== null) next(run, message.round);
        return;
      case 'rematch':
        // Same seats, same options; if somebody left and the match cannot start, everybody goes back to the room.
        if (run?.phase === 'over' && peer === room.host && !startMatch(room)) endMatch(room, 'room');
        return;
      case 'toRoom':
        if (run?.phase === 'over' && peer === room.host) endMatch(room, 'room');
        return;
    }
  }

  return {
    connect(link: PeerLink): RelayPeer {
      lastPeerId += 1;
      peerCount += 1;
      const peer: Peer = { id: `p${lastPeerId}`, link, room: null, ping: null, mic: false };
      let connected = true;
      return {
        id: peer.id,
        receive(message: ClientMessage): void {
          if (connected) receive(peer, message);
        },
        voice(packet: Uint8Array): void {
          if (connected) voice(peer, packet);
        },
        leave(): void {
          if (!connected) return;
          connected = false;
          peerCount -= 1;
          leave(peer);
        },
      };
    },

    pump(): void {
      const time = now();
      for (const room of rooms.values()) {
        if (room.match !== null) pumpRoom(room, room.match, time);
      }
    },

    stats: () => ({ rooms: rooms.size, peers: peerCount }),
  };
}
