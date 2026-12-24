/**
 * The language spoken between the game and its relay server (server/relay.ts),
 * shared by both ends. Every message is a JSON object with a `type`.
 *
 * Online play is deterministic lockstep. The relay keeps the clock of a round: at
 * every tick it sends each computer the same frame - the latest input of every
 * player, a charge press delivered exactly once - and every computer steps the
 * same simulation with it. The rounds stay identical without the game state ever
 * travelling; CPU opponents are worked out by each computer from that same state.
 * The relay only knows rooms, seats, the clock, the score and, in the adventure,
 * the map being played; the rules stay in src/sim. Voices travel apart, in binary messages ("voices", at the end).
 *
 * Plain data and pure functions only: the relay runs this file under Node.
 */
import { MATCH_DEFAULTS } from '../config';
import {
  AWAITED_PAD,
  BOT_DIFFICULTIES,
  GAME_MODES,
  SLOT_COUNT,
  VOICE_FRAME_SAMPLES,
  type BotDifficulty,
  type GameMode,
} from '../contracts';
import { ADVENTURE_STAGES, WORLD_COUNT } from '../sim/adventure';
import { ARENAS } from '../sim/arenas';
import { readPlayableMap } from '../sim/customMaps';
import type { AdventureOutcome, ArenaDef, Dir, PlayerInput } from '../sim/types';

/**
 * Raised whenever a message or the rules change in a way an older game cannot follow.
 * 2: the 'device' message (a player switches controls on a seat) and seats waiting for a controller.
 * 3: voices - the 'mic' message, the microphone of every computer of the room, voice packets.
 * 4: custom maps - the options of a room and the settings of a match may carry the map itself.
 * 5: enemies - a custom map may carry zombies, slimes, mummies, aliens and robots, which every computer of the room simulates.
 * 6: the adventure - the mode and the world of a room, the stage of a round, the outcome of a map.
 * 7: the robot's mine - a robot leaves a mine that goes off when an automaton comes near, instead of a charge with a fuse.
 * 8: Pulcinella - a sixth enemy, with its crates and its firecracker, and its world, Napoli, second of six: the worlds after it moved up.
 * 9: the zombie's acid - it spreads once and stays; a zombie player dies when its time is up, unless a pickup or a zombie cures it.
 * 10: the slime's goo - a whole slime rises out of it after 10 s, unless a blast wipes it first.
 * 11: the ghost - a seventh enemy, which turns see-through once and leaves a soul, and its world, the haunted villa, second of seven: the worlds after it moved up.
 * 12: the vampire - an eighth enemy, with its mist and its bat, and its world, the castle, seventh of eight: the robots' moved up.
 * 13: the snowman - a ninth enemy, with its snowballs, the players they freeze and the ice it leaves, and its world, the snowy mountain, fifth of nine: the worlds after it moved up.
 * 14: the mole - a tenth enemy, which travels under the ground and leaves a hole, and its world, the mine, sixth of ten: the worlds after it moved up.
 * 15: the key - in the adventure a dead automaton leaves a pickup that brings it back to life, once per map.
 */
export const PROTOCOL_VERSION = 15;

/** Path of the relay's WebSocket, next to the game's page ("…/net"). */
export const NET_PATH = 'net';

/** Query parameter of an invitation link: "?stanza=ABCD". */
export const INVITE_PARAM = 'stanza';

export const ROOM_CODE_LENGTH = 4;
/** Letters of a room code: no I and no O, which read like 1 and 0. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Largest message a computer may send to the relay, in bytes: room options with the largest custom map fit. */
export const MAX_MESSAGE_BYTES = 4096;

/** Every this many ticks each computer reports a fingerprint of its state, to catch a divergence early. */
export const CHECK_TICKS = 120;

// ───────────────────────────── inputs ─────────────────────────────

/** A player's input in one number: move in bits 0-2, alt in bits 3-5 (4 = none), the charge press in bit 6. */
const NO_DIR = 4;
export const INPUT_CHARGE = 64;
/** The input of a player who touches nothing. */
export const IDLE_INPUT = NO_DIR | (NO_DIR << 3);

export function encodeInput(input: PlayerInput): number {
  return (input.move ?? NO_DIR) | ((input.alt ?? NO_DIR) << 3) | (input.bomb ? INPUT_CHARGE : 0);
}

const asDir = (bits: number): Dir | null => (bits < NO_DIR ? (bits as Dir) : null);

export function decodeInput(code: number): PlayerInput {
  return { move: asDir(code & 7), alt: asDir((code >> 3) & 7), bomb: (code & INPUT_CHARGE) !== 0 };
}

// ───────────────────────────── rooms ─────────────────────────────

/** The match options of a room, chosen by its host. */
export interface RoomOptions {
  /** Battle or adventure: in the adventure only `world` counts, and no CPU plays. */
  mode: GameMode;
  /** Adventure: the world it starts from (0 to WORLD_COUNT - 1), among those the host has unlocked. */
  world: number;
  cpuCount: number;
  difficulty: BotDifficulty;
  arenaId: string;
  roundsToWin: number;
  roundSeconds: number;
  /**
   * The map itself when the arena is a custom map (src/sim/customMaps.ts) - the host's, which
   * the other computers do not have - whose id is `arenaId`; absent for the catalogue arenas.
   */
  map?: ArenaDef;
}

/**
 * A seat taken by one of the devices of a computer. `device` means something only to that
 * computer, except AWAITED_PAD: the seat waits for a controller, and the room cannot start.
 */
export interface RoomSeat {
  peer: string;
  device: string;
}

export interface RoomPeer {
  id: string;
  /** Round trip to the relay in milliseconds, as that computer last measured it. */
  ping: number | null;
  /** The microphone of that computer is on: the others may hear it. */
  mic: boolean;
}

export type RoomPhase = 'lobby' | 'match';

export interface RoomState {
  code: string;
  /** The computer that chooses the options and starts the match. */
  host: string;
  /** In the order they arrived. */
  peers: RoomPeer[];
  /** One entry per seat (SLOT_COUNT). */
  seats: (RoomSeat | null)[];
  options: RoomOptions;
  phase: RoomPhase;
}

export const DEFAULT_ROOM_OPTIONS: Readonly<RoomOptions> = Object.freeze({
  mode: 'battle',
  world: 0,
  cpuCount: 0,
  difficulty: 'normal',
  arenaId: ARENAS[0]!.id,
  roundsToWin: MATCH_DEFAULTS.roundsToWin,
  roundSeconds: MATCH_DEFAULTS.roundSeconds,
});

export type RoomSeatView = { kind: 'human'; seat: RoomSeat } | { kind: 'cpu' } | { kind: 'free' };

/** Why the host cannot start yet; the same reasons as in the lobby on one computer. */
export type RoomBlocker = 'noHuman' | 'awaitingPad' | 'tooFew';

export function seatedHumans(seats: readonly (RoomSeat | null)[]): number {
  return seats.reduce((count, seat) => count + (seat === null ? 0 : 1), 0);
}

/** CPU opponents the room accepts right now: at least one seat always stays for a human. */
export function roomCpuLimit(seats: readonly (RoomSeat | null)[]): number {
  return Math.min(SLOT_COUNT - 1, SLOT_COUNT - seatedHumans(seats));
}

/** What sits on each seat: humans where they joined, CPUs on the first free seats (none in the adventure). */
export function roomSeatViews(room: Pick<RoomState, 'seats' | 'options'>): RoomSeatView[] {
  let cpus = room.options.mode === 'adventure' ? 0 : Math.min(room.options.cpuCount, roomCpuLimit(room.seats));
  return room.seats.map((seat): RoomSeatView => {
    if (seat !== null) return { kind: 'human', seat };
    if (cpus > 0) {
      cpus -= 1;
      return { kind: 'cpu' };
    }
    return { kind: 'free' };
  });
}

/** As in the lobby: a human, a controller on every seat that waits for one, two participants (one in the adventure). */
export function roomStartBlocker(room: Pick<RoomState, 'seats' | 'options'>): RoomBlocker | null {
  const humans = seatedHumans(room.seats);
  if (humans === 0) return 'noHuman';
  if (room.seats.some((seat) => seat?.device === AWAITED_PAD)) return 'awaitingPad';
  if (room.options.mode === 'adventure') return null;
  if (humans + Math.min(room.options.cpuCount, roomCpuLimit(room.seats)) < 2) return 'tooFew';
  return null;
}

/**
 * The options as the relay keeps them: null when a value is not one the game
 * offers, the CPU count lowered to what the seats leave free.
 */
export function normalizeRoomOptions(options: RoomOptions, seats: readonly (RoomSeat | null)[]): RoomOptions | null {
  if (!BOT_DIFFICULTIES.includes(options.difficulty)) return null;
  if (!GAME_MODES.includes(options.mode) || !isInt(options.world, 0, WORLD_COUNT - 1)) return null;
  const { map, ...rest } = options;
  const custom = map !== undefined && map.id === options.arenaId;
  if (!custom && !ARENAS.some((arena) => arena.id === options.arenaId)) return null;
  if (!(MATCH_DEFAULTS.roundsToWinOptions as readonly number[]).includes(options.roundsToWin)) return null;
  if (!(MATCH_DEFAULTS.roundSecondsOptions as readonly number[]).includes(options.roundSeconds)) return null;
  if (!Number.isInteger(options.cpuCount) || options.cpuCount < 0) return null;
  // A map travels only with the arena it is.
  return { ...rest, ...(custom ? { map } : {}), cpuCount: Math.min(options.cpuCount, roomCpuLimit(seats)) };
}

/** A room code as typed or pasted - an invitation link works too - or null when it cannot be one. */
export function normalizeRoomCode(text: string): string | null {
  const linked = new RegExp(`[?&]${INVITE_PARAM}=([A-Za-z]+)`).exec(text);
  const code = (linked?.[1] ?? text).toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== ROOM_CODE_LENGTH) return null;
  return [...code].every((letter) => ROOM_CODE_ALPHABET.includes(letter)) ? code : null;
}

/** Address of the relay: `configured` when given (VITE_NET_URL), otherwise next to the page. */
export function relayUrl(page: string, configured?: string): string {
  const url = new URL(configured !== undefined && configured.trim() !== '' ? configured.trim() : NET_PATH, page);
  if (url.protocol === 'https:') url.protocol = 'wss:';
  else if (url.protocol === 'http:') url.protocol = 'ws:';
  url.hash = '';
  if (configured === undefined || configured.trim() === '') url.search = '';
  return url.href;
}

/** The page's address with nothing but the invitation to a room. */
export function inviteUrl(page: string, code: string): string {
  const url = new URL(page);
  url.search = '';
  url.hash = '';
  url.searchParams.set(INVITE_PARAM, code);
  return url.href;
}

// ───────────────────────────── matches ─────────────────────────────

export type NetParticipant =
  | { kind: 'human'; slot: number; peer: string; device: string }
  | { kind: 'bot'; slot: number; difficulty: BotDifficulty };

export interface NetMatchSettings {
  mode: GameMode;
  /** Adventure: the world it starts from. */
  world: number;
  participants: NetParticipant[];
  arenaId: string;
  roundsToWin: number;
  roundSeconds: number;
  /** Difficulty of the CPU that takes over the players of a computer that left. */
  difficulty: BotDifficulty;
  /** The custom map of the match, whose id is `arenaId` (see RoomOptions). */
  map?: ArenaDef;
}

/** Participants ordered by seat, ready for a match. */
export function roomParticipants(room: Pick<RoomState, 'seats' | 'options'>): NetParticipant[] {
  return roomSeatViews(room).flatMap((view, slot): NetParticipant[] => {
    if (view.kind === 'human') return [{ kind: 'human', slot, peer: view.seat.peer, device: view.seat.device }];
    if (view.kind === 'cpu') return [{ kind: 'bot', slot, difficulty: room.options.difficulty }];
    return [];
  });
}

// ───────────────────────────── messages ─────────────────────────────

/** Why the relay turned a computer away. */
export type Refusal = 'version' | 'noRoom' | 'full' | 'playing' | 'busy';
/** Why a match stopped before its players chose to leave it: back to the room, or the computers disagreed. */
export type EndReason = 'room' | 'desync';

export type ClientMessage =
  | { type: 'create'; version: number }
  | { type: 'join'; version: number; code: string }
  | { type: 'seat'; device: string }
  /** One of this computer's seats goes on with another of its devices, or waits for a controller (AWAITED_PAD). */
  | { type: 'device'; slot: number; device: string }
  | { type: 'unseat'; slot: number }
  | { type: 'options'; options: RoomOptions }
  | { type: 'start' }
  /** The input of one of this computer's players from now on (`player` is the participant index). */
  | { type: 'input'; round: number; player: number; code: number }
  /** Fingerprint of the state after `tick` (see CHECK_TICKS). */
  | { type: 'check'; round: number; tick: number; hash: string }
  /** The simulation ended the round at `tick`; in the adventure, with the map cleared or lost (`outcome`). */
  | { type: 'over'; round: number; tick: number; winner: number | null; hash: string; outcome?: AdventureOutcome }
  /** "Avanti" on the result of `round`. */
  | { type: 'next'; round: number }
  | { type: 'rematch' }
  | { type: 'toRoom' }
  | { type: 'ping'; id: number; rtt: number | null }
  /** This computer's microphone went on or off. */
  | { type: 'mic'; on: boolean };

export type ServerMessage =
  | { type: 'welcome'; peer: string; room: RoomState }
  | { type: 'refused'; reason: Refusal }
  | { type: 'room'; room: RoomState }
  | { type: 'match'; settings: NetMatchSettings }
  /**
   * Round `round` begins: its countdown starts now. `bots` are the participants whose computer
   * left: in a battle a CPU drives them from this round on, in the adventure they are out.
   * `stage`: in the adventure, the map of the round (src/sim/adventure.ts).
   */
  | { type: 'round'; round: number; seed: number; bots: number[]; stage?: number }
  /** Input frames of `round` from `tick` on, one array of input codes per tick (one code per participant). */
  | { type: 'frames'; round: number; tick: number; inputs: number[][] }
  /** The computer of these participants left: they stand still; from the next round a CPU takes over, or in the adventure they are out. */
  | { type: 'gone'; players: number[] }
  | { type: 'ended'; reason: EndReason }
  | { type: 'pong'; id: number };

// ───────────────────────────── validation ─────────────────────────────

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isInt = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;

const isHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}$/.test(value);

const isPlayer = (value: unknown): value is number => isInt(value, 0, SLOT_COUNT - 1);

const BIG = 2 ** 31 - 1;

function parseJson(text: string): Fields | null {
  try {
    const value: unknown = JSON.parse(text);
    return isFields(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * The custom map that comes with an arena id: undefined when none came, null when the one that
 * came cannot be played or is not that arena.
 */
function asMap(value: unknown, arenaId: string): ArenaDef | null | undefined {
  if (value === undefined) return undefined;
  const map = readPlayableMap(value);
  return map !== null && map.id === arenaId ? map : null;
}

const isMode = (value: unknown): value is GameMode => (GAME_MODES as readonly unknown[]).includes(value);

function asOptions(value: unknown): RoomOptions | null {
  if (!isFields(value)) return null;
  const { mode, world, cpuCount, difficulty, arenaId, roundsToWin, roundSeconds } = value;
  if (!isMode(mode) || !isInt(world, 0, WORLD_COUNT - 1)) return null;
  if (!isInt(cpuCount, 0, SLOT_COUNT) || typeof difficulty !== 'string' || !isText(arenaId, 64)) return null;
  if (!isInt(roundsToWin, 1, 99) || !isInt(roundSeconds, 0, 3600)) return null;
  if (!(BOT_DIFFICULTIES as readonly string[]).includes(difficulty)) return null;
  const map = asMap(value.map, arenaId);
  if (map === null) return null;
  const options: RoomOptions = {
    mode,
    world,
    cpuCount,
    difficulty: difficulty as BotDifficulty,
    arenaId,
    roundsToWin,
    roundSeconds,
  };
  return map === undefined ? options : { ...options, map };
}

/** A message from a computer, checked field by field; null for anything else. */
export function parseClientMessage(text: string): ClientMessage | null {
  const data = parseJson(text);
  if (data === null) return null;
  switch (data.type) {
    case 'create':
      return isInt(data.version, 0, BIG) ? { type: 'create', version: data.version } : null;
    case 'join':
      return isInt(data.version, 0, BIG) && typeof data.code === 'string' && data.code.length <= 16
        ? { type: 'join', version: data.version, code: data.code }
        : null;
    case 'seat':
      return isText(data.device, 16) ? { type: 'seat', device: data.device } : null;
    case 'device':
      return isPlayer(data.slot) && isText(data.device, 16)
        ? { type: 'device', slot: data.slot, device: data.device }
        : null;
    case 'unseat':
      return isPlayer(data.slot) ? { type: 'unseat', slot: data.slot } : null;
    case 'options': {
      const options = asOptions(data.options);
      return options === null ? null : { type: 'options', options };
    }
    case 'start':
    case 'rematch':
    case 'toRoom':
      return { type: data.type };
    case 'input':
      return isInt(data.round, 0, BIG) && isPlayer(data.player) && isInt(data.code, 0, 127)
        ? { type: 'input', round: data.round, player: data.player, code: data.code }
        : null;
    case 'check':
      return isInt(data.round, 0, BIG) && isInt(data.tick, 0, BIG) && isHash(data.hash)
        ? { type: 'check', round: data.round, tick: data.tick, hash: data.hash }
        : null;
    case 'over': {
      if (
        !isInt(data.round, 0, BIG) ||
        !isInt(data.tick, 0, BIG) ||
        !(data.winner === null || isPlayer(data.winner)) ||
        !isHash(data.hash)
      ) {
        return null;
      }
      const over = { type: 'over', round: data.round, tick: data.tick, winner: data.winner, hash: data.hash } as const;
      if (data.outcome === undefined) return over;
      return data.outcome === 'cleared' || data.outcome === 'failed' ? { ...over, outcome: data.outcome } : null;
    }
    case 'next':
      return isInt(data.round, 0, BIG) ? { type: 'next', round: data.round } : null;
    case 'ping':
      return isInt(data.id, 0, BIG) && (data.rtt === null || isInt(data.rtt, 0, 600_000))
        ? { type: 'ping', id: data.id, rtt: data.rtt }
        : null;
    case 'mic':
      return typeof data.on === 'boolean' ? { type: 'mic', on: data.on } : null;
    default:
      return null;
  }
}

function asRoom(value: unknown): RoomState | null {
  if (!isFields(value)) return null;
  const { code, host, peers, seats, options, phase } = value;
  if (!isText(code, 16) || !isText(host, 64) || (phase !== 'lobby' && phase !== 'match')) return null;
  if (!Array.isArray(peers) || !Array.isArray(seats) || seats.length !== SLOT_COUNT) return null;
  const peerList: RoomPeer[] = [];
  for (const peer of peers) {
    if (!isFields(peer) || !isText(peer.id, 64) || !(peer.ping === null || isInt(peer.ping, 0, BIG))) return null;
    if (typeof peer.mic !== 'boolean') return null;
    peerList.push({ id: peer.id, ping: peer.ping, mic: peer.mic });
  }
  const seatList: (RoomSeat | null)[] = [];
  for (const seat of seats) {
    if (seat === null) seatList.push(null);
    else if (isFields(seat) && isText(seat.peer, 64) && isText(seat.device, 16))
      seatList.push({ peer: seat.peer, device: seat.device });
    else return null;
  }
  const roomOptions = asOptions(options);
  if (roomOptions === null) return null;
  return { code, host, peers: peerList, seats: seatList, options: roomOptions, phase };
}

function asParticipant(value: unknown): NetParticipant | null {
  if (!isFields(value) || !isPlayer(value.slot)) return null;
  if (value.kind === 'human' && isText(value.peer, 64) && isText(value.device, 16)) {
    return { kind: 'human', slot: value.slot, peer: value.peer, device: value.device };
  }
  if (value.kind === 'bot' && (BOT_DIFFICULTIES as readonly unknown[]).includes(value.difficulty)) {
    return { kind: 'bot', slot: value.slot, difficulty: value.difficulty as BotDifficulty };
  }
  return null;
}

function asSettings(value: unknown): NetMatchSettings | null {
  if (!isFields(value) || !Array.isArray(value.participants)) return null;
  const { mode, world, arenaId, roundsToWin, roundSeconds, difficulty } = value;
  if (!isMode(mode) || !isInt(world, 0, WORLD_COUNT - 1)) return null;
  if (!isText(arenaId, 64) || !isInt(roundsToWin, 1, 99) || !isInt(roundSeconds, 0, 3600)) return null;
  if (!(BOT_DIFFICULTIES as readonly unknown[]).includes(difficulty)) return null;
  const participants: NetParticipant[] = [];
  for (const entry of value.participants) {
    const participant = asParticipant(entry);
    if (participant === null) return null;
    participants.push(participant);
  }
  if (participants.length < 1 || participants.length > SLOT_COUNT) return null;
  const map = asMap(value.map, arenaId);
  if (map === null) return null;
  const settings: NetMatchSettings = {
    mode,
    world,
    participants,
    arenaId,
    roundsToWin,
    roundSeconds,
    difficulty: difficulty as BotDifficulty,
  };
  return map === undefined ? settings : { ...settings, map };
}

const isPlayerList = (value: unknown): value is number[] => Array.isArray(value) && value.every(isPlayer);

const isFrameList = (value: unknown): value is number[][] =>
  Array.isArray(value) &&
  value.every(
    (frame) => Array.isArray(frame) && frame.length <= SLOT_COUNT && frame.every((code) => isInt(code, 0, 127)),
  );

/** A message from the relay, checked field by field; null for anything else. */
export function parseServerMessage(text: string): ServerMessage | null {
  const data = parseJson(text);
  if (data === null) return null;
  switch (data.type) {
    case 'welcome': {
      const room = asRoom(data.room);
      return room !== null && isText(data.peer, 64) ? { type: 'welcome', peer: data.peer, room } : null;
    }
    case 'refused':
      return data.reason === 'version' ||
        data.reason === 'noRoom' ||
        data.reason === 'full' ||
        data.reason === 'playing' ||
        data.reason === 'busy'
        ? { type: 'refused', reason: data.reason }
        : null;
    case 'room': {
      const room = asRoom(data.room);
      return room === null ? null : { type: 'room', room };
    }
    case 'match': {
      const settings = asSettings(data.settings);
      return settings === null ? null : { type: 'match', settings };
    }
    case 'round': {
      if (!isInt(data.round, 0, BIG) || !isInt(data.seed, 0, 2 ** 32 - 1) || !isPlayerList(data.bots)) return null;
      const round = { type: 'round', round: data.round, seed: data.seed, bots: data.bots } as const;
      if (data.stage === undefined) return round;
      return isInt(data.stage, 0, ADVENTURE_STAGES - 1) ? { ...round, stage: data.stage } : null;
    }
    case 'frames':
      return isInt(data.round, 0, BIG) && isInt(data.tick, 1, BIG) && isFrameList(data.inputs)
        ? { type: 'frames', round: data.round, tick: data.tick, inputs: data.inputs }
        : null;
    case 'gone':
      return isPlayerList(data.players) ? { type: 'gone', players: data.players } : null;
    case 'ended':
      return data.reason === 'room' || data.reason === 'desync' ? { type: 'ended', reason: data.reason } : null;
    case 'pong':
      return isInt(data.id, 0, BIG) ? { type: 'pong', id: data.id } : null;
    default:
      return null;
  }
}

// ───────────────────────────── voices ─────────────────────────────

/**
 * Voices travel apart from the JSON messages, in binary WebSocket messages. While its player
 * speaks, a computer whose microphone is on sends a packet per frame of it (VOICE_FRAME_SAMPLES
 * samples, 20 ms): a format byte, then the samples - VOICE_FORMAT_MULAW, one μ-law byte each
 * (src/net/voice.ts). The relay passes it on to the other computers of the room with the sender
 * in front: the length of its id in one byte, then the id, one byte per character.
 */
export const VOICE_FORMAT_MULAW = 1;
/** Bytes of a voice packet as a computer sends it. */
export const VOICE_PACKET_BYTES = 1 + VOICE_FRAME_SAMPLES;

/** A voice packet the relay passes on: the one format there is, at its size. */
export function isVoicePacket(bytes: Uint8Array): boolean {
  return bytes.length === VOICE_PACKET_BYTES && bytes[0] === VOICE_FORMAT_MULAW;
}

/** Ids are short printable ASCII (the relay's are "p" and a number). */
const isIdByte = (byte: number): boolean => byte > 0x20 && byte < 0x7f;

/** A voice packet with the computer that sent it in front, as the relay passes it on. */
export function relayedVoice(from: string, packet: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(1 + from.length + packet.length);
  bytes[0] = from.length;
  for (let i = 0; i < from.length; i++) bytes[1 + i] = from.charCodeAt(i);
  bytes.set(packet, 1 + from.length);
  return bytes;
}

/** A voice packet from the relay: who sent it, and its samples (μ-law); null for anything else. */
export function parseRelayedVoice(bytes: Uint8Array): { from: string; samples: Uint8Array } | null {
  const length = bytes[0] ?? 0;
  if (length < 1 || length > 64 || bytes.length !== 1 + length + VOICE_PACKET_BYTES) return null;
  const id = bytes.subarray(1, 1 + length);
  if (!id.every(isIdByte)) return null;
  const packet = bytes.subarray(1 + length);
  if (!isVoicePacket(packet)) return null;
  return { from: String.fromCharCode(...id), samples: packet.subarray(1) };
}
