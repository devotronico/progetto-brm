/**
 * The lobby ("Chi gioca?") as a reducer: seats, CPU opponents, match options and
 * the shared cursor. The screen (ui/lobbyScreen.ts) only draws the state and
 * turns input into actions; sounds and navigation come back as effects.
 */
import { MATCH_DEFAULTS } from '../config';
import {
  BOT_DIFFICULTIES,
  KEYBOARD_DEVICES,
  SLOT_COUNT,
  type BotDifficulty,
  type DeviceId,
  type MatchSettings,
  type MenuAction,
  type Participant,
  type SoundName,
} from '../contracts';
import type { ArenaDef } from '../sim/types';
import { stepFocus } from './focus';

/** Rows the cursor goes through, top to bottom. */
export const LOBBY_ROWS = ['seats', 'cpu', 'difficulty', 'arena', 'rounds', 'time', 'start'] as const;
export type LobbyRow = (typeof LOBBY_ROWS)[number];
/** Rows that hold a value changed with left / right. */
export type OptionRow = Exclude<LobbyRow, 'seats' | 'start'>;

/** At least one seat is always left for a human. */
export const MAX_CPUS = SLOT_COUNT - 1;

export interface LobbyState {
  /** Device of the human on each seat, or null. */
  readonly seats: readonly (DeviceId | null)[];
  /** CPU opponents; never more than the seats the humans leave free. */
  readonly cpuCount: number;
  readonly difficulty: BotDifficulty;
  /** Index into the arena catalogue. */
  readonly arenaIndex: number;
  readonly roundsToWin: number;
  readonly roundSeconds: number;
  /** Row the cursor is on. */
  readonly row: LobbyRow;
  /** Seat the cursor is on while it is in the seat row. */
  readonly seatCursor: number;
}

export type LobbyAction =
  /** A navigation action from a keyboard scheme or a gamepad. */
  | { type: 'menu'; action: MenuAction; device: DeviceId }
  /** Mouse: one of the arrows of an option row. */
  | { type: 'adjust'; row: OptionRow; delta: -1 | 1 }
  /** Mouse: the X of a human seat. */
  | { type: 'freeSeat'; seat: number }
  /** Mouse: the start button. */
  | { type: 'requestStart' }
  /** Mouse: the pointer is over a row (and a seat, in the seat row). */
  | { type: 'hover'; row: LobbyRow; seat?: number }
  /** The set of connected devices changed: seats of devices that are gone become free. */
  | { type: 'syncDevices'; connected: readonly DeviceId[] };

export type LobbyEffect =
  | { type: 'sound'; sound: SoundName }
  /** Start the match with buildMatchSettings(). */
  | { type: 'start' }
  /** Leave the lobby for the menu. */
  | { type: 'exit' };

export interface LobbyResult {
  state: LobbyState;
  effects: LobbyEffect[];
}

export type SeatView = { kind: 'human'; device: DeviceId } | { kind: 'cpu' } | { kind: 'free' };

/** Why the match cannot start yet. */
export type StartBlocker = 'noHuman' | 'tooFew';

const isKeyboard = (device: DeviceId): boolean => (KEYBOARD_DEVICES as readonly DeviceId[]).includes(device);

export function createLobby(): LobbyState {
  return {
    seats: new Array<DeviceId | null>(SLOT_COUNT).fill(null),
    cpuCount: 1,
    difficulty: 'normal',
    arenaIndex: 0,
    roundsToWin: MATCH_DEFAULTS.roundsToWin,
    roundSeconds: MATCH_DEFAULTS.roundSeconds,
    // Never on the start button: a player who joins with the action key must not start the match by pressing it twice.
    row: 'arena',
    seatCursor: 0,
  };
}

export function humanCount(state: LobbyState): number {
  return state.seats.reduce((count, device) => count + (device === null ? 0 : 1), 0);
}

/** Highest CPU count the row accepts right now. */
export function cpuLimit(state: LobbyState): number {
  return Math.min(MAX_CPUS, SLOT_COUNT - humanCount(state));
}

/** What sits on each seat: humans where they joined, CPUs on the first free seats. */
export function seatViews(state: LobbyState): SeatView[] {
  let cpus = Math.min(state.cpuCount, cpuLimit(state));
  return state.seats.map((device): SeatView => {
    if (device !== null) return { kind: 'human', device };
    if (cpus > 0) {
      cpus -= 1;
      return { kind: 'cpu' };
    }
    return { kind: 'free' };
  });
}

/** A match needs at least one human and at least two participants. */
export function startBlocker(state: LobbyState): StartBlocker | null {
  const humans = humanCount(state);
  if (humans === 0) return 'noHuman';
  if (humans + Math.min(state.cpuCount, cpuLimit(state)) < 2) return 'tooFew';
  return null;
}

/** The difficulty means nothing without CPU opponents: its row is greyed and skipped by the cursor. */
export function isRowEnabled(state: LobbyState, row: LobbyRow): boolean {
  return row !== 'difficulty' || state.cpuCount > 0;
}

/** Participants ordered by seat, ready for a match. */
export function buildMatchSettings(state: LobbyState, arenas: readonly ArenaDef[]): MatchSettings {
  const participants = seatViews(state).flatMap((seat, slot): Participant[] => {
    if (seat.kind === 'human') return [{ kind: 'human', slot, device: seat.device }];
    if (seat.kind === 'cpu') return [{ kind: 'bot', slot, difficulty: state.difficulty }];
    return [];
  });
  const arena = arenas[state.arenaIndex] ?? arenas[0];
  if (arena === undefined) throw new Error('The arena catalogue is empty');
  return { participants, arenaId: arena.id, roundsToWin: state.roundsToWin, roundSeconds: state.roundSeconds };
}

// ───────────────────────────── values ─────────────────────────────

/** The neighbour of `current` in a list of options; stops at the ends. */
export function stepOption<V>(options: readonly V[], current: V, delta: -1 | 1): V {
  const at = Math.max(0, options.indexOf(current));
  return options[Math.min(options.length - 1, Math.max(0, at + delta))] ?? current;
}

/**
 * The state after one step of an option row. Returns the same object when the
 * value is already at that end. The arena catalogue wraps around.
 */
function adjustOption(state: LobbyState, row: OptionRow, delta: -1 | 1, arenaCount: number): LobbyState {
  switch (row) {
    case 'cpu': {
      const cpuCount = Math.min(cpuLimit(state), Math.max(0, state.cpuCount + delta));
      return cpuCount === state.cpuCount ? state : { ...state, cpuCount };
    }
    case 'difficulty': {
      if (!isRowEnabled(state, 'difficulty')) return state;
      const difficulty = stepOption(BOT_DIFFICULTIES, state.difficulty, delta);
      return difficulty === state.difficulty ? state : { ...state, difficulty };
    }
    case 'arena': {
      if (arenaCount < 2) return state;
      return { ...state, arenaIndex: (((state.arenaIndex + delta) % arenaCount) + arenaCount) % arenaCount };
    }
    case 'rounds': {
      const roundsToWin = stepOption(MATCH_DEFAULTS.roundsToWinOptions, state.roundsToWin, delta);
      return roundsToWin === state.roundsToWin ? state : { ...state, roundsToWin };
    }
    case 'time': {
      const roundSeconds = stepOption(MATCH_DEFAULTS.roundSecondsOptions, state.roundSeconds, delta);
      return roundSeconds === state.roundSeconds ? state : { ...state, roundSeconds };
    }
  }
}

/** Can the value of this row still move that way? (Drives the greyed arrows.) */
export function canAdjust(state: LobbyState, row: OptionRow, delta: -1 | 1, arenaCount: number): boolean {
  return adjustOption(state, row, delta, arenaCount) !== state;
}

// ───────────────────────────── reducer ─────────────────────────────

const sound = (name: SoundName): LobbyEffect => ({ type: 'sound', sound: name });
const unchanged = (state: LobbyState): LobbyResult => ({ state, effects: [] });

/** Re-establishes the invariants after seats or values changed. */
function settle(state: LobbyState, arenaCount: number): LobbyState {
  const cpuCount = Math.min(state.cpuCount, cpuLimit(state));
  const arenaIndex = Math.min(Math.max(0, arenaCount - 1), Math.max(0, state.arenaIndex));
  const next =
    cpuCount === state.cpuCount && arenaIndex === state.arenaIndex ? state : { ...state, cpuCount, arenaIndex };
  // The cursor cannot stay on a row that has just been greyed.
  return isRowEnabled(next, next.row) ? next : { ...next, row: 'cpu' };
}

function withSeat(state: LobbyState, seat: number, device: DeviceId | null): LobbyState {
  return { ...state, seats: state.seats.map((current, index) => (index === seat ? device : current)) };
}

function moveCursor(state: LobbyState, delta: -1 | 1): LobbyResult {
  const enabled = LOBBY_ROWS.map((row) => isRowEnabled(state, row));
  const row = LOBBY_ROWS[stepFocus(enabled, LOBBY_ROWS.indexOf(state.row), delta, true)]!;
  return row === state.row ? unchanged(state) : { state: { ...state, row }, effects: [sound('uiMove')] };
}

function moveSideways(state: LobbyState, delta: -1 | 1, arenaCount: number): LobbyResult {
  if (state.row === 'start') return unchanged(state);
  if (state.row === 'seats') {
    const seatCursor = Math.min(SLOT_COUNT - 1, Math.max(0, state.seatCursor + delta));
    return seatCursor === state.seatCursor
      ? unchanged(state)
      : { state: { ...state, seatCursor }, effects: [sound('uiMove')] };
  }
  const next = adjustOption(state, state.row, delta, arenaCount);
  return next === state ? unchanged(state) : { state: settle(next, arenaCount), effects: [sound('uiMove')] };
}

function join(state: LobbyState, device: DeviceId, arenaCount: number): LobbyResult {
  const seat = state.seats.indexOf(null);
  if (seat < 0) return unchanged(state);
  return { state: settle(withSeat(state, seat, device), arenaCount), effects: [sound('join')] };
}

function leave(state: LobbyState, seat: number): LobbyResult {
  if (state.seats[seat] === null || state.seats[seat] === undefined) return unchanged(state);
  return { state: withSeat(state, seat, null), effects: [sound('leave')] };
}

function start(state: LobbyState): LobbyResult {
  return startBlocker(state) === null ? { state, effects: [{ type: 'start' }] } : unchanged(state);
}

/**
 * May this device start the match? Seated devices may. Escape, P and Pause
 * belong to the keyboard as a whole (the input layer credits them to one
 * scheme), so any keyboard may as long as a keyboard player is seated.
 */
function mayStart(state: LobbyState, device: DeviceId): boolean {
  if (state.seats.includes(device)) return true;
  return isKeyboard(device) && state.seats.some((seated) => seated !== null && isKeyboard(seated));
}

function reduceMenu(state: LobbyState, action: MenuAction, device: DeviceId, arenaCount: number): LobbyResult {
  const seat = state.seats.indexOf(device);
  switch (action) {
    case 'up':
      return moveCursor(state, -1);
    case 'down':
      return moveCursor(state, 1);
    case 'left':
      return moveSideways(state, -1, arenaCount);
    case 'right':
      return moveSideways(state, 1, arenaCount);
    case 'confirm':
      if (seat < 0) return join(state, device, arenaCount);
      if (state.row === 'start') return start(state);
      if (state.row === 'seats') return leave(state, state.seatCursor);
      return unchanged(state);
    case 'start':
      return mayStart(state, device) ? start(state) : unchanged(state);
    case 'back':
      // A pad has its own back button, so it first gives the seat back; the keyboard's Escape is nobody's.
      if (seat >= 0 && !isKeyboard(device)) return leave(state, seat);
      return { state, effects: [sound('uiBack'), { type: 'exit' }] };
  }
}

export function reduceLobby(state: LobbyState, action: LobbyAction, arenaCount: number): LobbyResult {
  switch (action.type) {
    case 'menu':
      return reduceMenu(state, action.action, action.device, arenaCount);
    case 'adjust': {
      if (!isRowEnabled(state, action.row)) return unchanged(state);
      const focused: LobbyState = state.row === action.row ? state : { ...state, row: action.row };
      const next = adjustOption(focused, action.row, action.delta, arenaCount);
      if (next === focused) return { state: focused, effects: [] };
      return { state: settle(next, arenaCount), effects: [sound('uiMove')] };
    }
    case 'freeSeat':
      return leave(state, action.seat);
    case 'requestStart':
      return start(state);
    case 'hover': {
      if (!isRowEnabled(state, action.row)) return unchanged(state);
      const seatCursor = action.row === 'seats' && action.seat !== undefined ? action.seat : state.seatCursor;
      if (action.row === state.row && seatCursor === state.seatCursor) return unchanged(state);
      return { state: { ...state, row: action.row, seatCursor }, effects: [sound('uiMove')] };
    }
    case 'syncDevices': {
      const present = (device: DeviceId | null): boolean => device === null || action.connected.includes(device);
      const lost = !state.seats.every(present);
      const seated = lost ? { ...state, seats: state.seats.map((device) => (present(device) ? device : null)) } : state;
      return { state: settle(seated, arenaCount), effects: lost ? [sound('leave')] : [] };
    }
  }
}
