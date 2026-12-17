/**
 * The lobby ("Chi gioca?") as a reducer: seats and the controls of their players,
 * the mode (battle or adventure), CPU opponents, match options and the shared cursor. The screen (ui/lobbyScreen.ts)
 * only draws the state and turns input into actions; sounds and navigation come
 * back as effects.
 */
import { MATCH_DEFAULTS } from '../config';
import {
  AWAITED_PAD,
  BOT_DIFFICULTIES,
  GAMEPAD_DEVICES,
  KEYBOARD_DEVICES,
  SLOT_COUNT,
  GAME_MODES,
  type BotDifficulty,
  type DeviceId,
  type GameMode,
  type MatchSettings,
  type MenuAction,
  type Participant,
  type SeatDevice,
  type SoundName,
} from '../contracts';
import { WORLD_COUNT, adventureStage, worldStart } from '../sim/adventure';
import type { ArenaDef } from '../sim/types';
import { stepFocus } from './focus';

/**
 * Rows the cursor goes through, top to bottom. 'controls' are the arrows of the seat
 * under the seat cursor - the way its player plays - and exist only on a player's seat.
 * The battle has no 'world'; the adventure has 'world' instead of 'cpu' … 'time'.
 */
export const LOBBY_ROWS = [
  'seats',
  'controls',
  'mode',
  'cpu',
  'difficulty',
  'arena',
  'world',
  'rounds',
  'time',
  'start',
] as const;
export type LobbyRow = (typeof LOBBY_ROWS)[number];
/** Rows of the options sheet, whose value changes with left / right. */
export type OptionRow = Exclude<LobbyRow, 'seats' | 'controls' | 'start'>;

/** The rows of the battle only. */
const BATTLE_ROWS: readonly LobbyRow[] = ['cpu', 'difficulty', 'arena', 'rounds', 'time'];

/** Does this row belong to the mode? The seats, the controls, the mode and the start are in both. */
export function rowInMode(mode: GameMode, row: LobbyRow): boolean {
  if (row === 'world') return mode === 'adventure';
  return mode === 'battle' || !BATTLE_ROWS.includes(row);
}

/** At least one seat is always left for a human. */
export const MAX_CPUS = SLOT_COUNT - 1;

export const isKeyboardDevice = (device: string): boolean => (KEYBOARD_DEVICES as readonly string[]).includes(device);
export const isGamepadDevice = (device: string): boolean => (GAMEPAD_DEVICES as readonly string[]).includes(device);
/** A device as a seat of an online room carries it: plain text, from the relay. */
export const isSeatDevice = (device: string): device is SeatDevice =>
  device === AWAITED_PAD || isKeyboardDevice(device) || isGamepadDevice(device);

/**
 * The way of playing a seat switches to with its arrows. They go round the four
 * keyboard schemes and then a controller, skipping the schemes the other seats of
 * this computer (`others`) play with. A seat that has a controller keeps it there;
 * any other seat waits for one (AWAITED_PAD). Returns `current` when there is
 * nothing else to choose.
 */
export function stepSeatDevice(current: SeatDevice, others: readonly string[], delta: -1 | 1): SeatDevice {
  const schemes = KEYBOARD_DEVICES.filter((scheme) => scheme === current || !others.includes(scheme));
  const choices: readonly SeatDevice[] = [...schemes, isKeyboardDevice(current) ? AWAITED_PAD : current];
  const at = choices.indexOf(current);
  return choices[(at + delta + choices.length) % choices.length] ?? current;
}

export interface LobbyState {
  /** Device of the human on each seat (AWAITED_PAD while it waits for a controller), or null. */
  readonly seats: readonly (SeatDevice | null)[];
  readonly mode: GameMode;
  /** Adventure: the world it starts from (from 0), one of the first `worlds`. */
  readonly world: number;
  /** Adventure: worlds unlocked so far (1 … WORLD_COUNT). */
  readonly worlds: number;
  /** CPU opponents; never more than the seats the humans leave free. */
  readonly cpuCount: number;
  readonly difficulty: BotDifficulty;
  /** Index into the list of arenas the Arena row goes through: the catalogue, then the custom maps. */
  readonly arenaIndex: number;
  readonly roundsToWin: number;
  readonly roundSeconds: number;
  /** Row the cursor is on. */
  readonly row: LobbyRow;
  /** Seat the cursor is on while it is in the seat row, or whose controls it is on. */
  readonly seatCursor: number;
}

export type LobbyAction =
  /** A navigation action from a keyboard scheme or a gamepad. */
  | { type: 'menu'; action: MenuAction; device: DeviceId }
  /** Mouse: one of the arrows of an option row. */
  | { type: 'adjust'; row: OptionRow; delta: -1 | 1 }
  /** Mouse: one of the arrows of the controls of a human seat. */
  | { type: 'control'; seat: number; delta: -1 | 1 }
  /** Mouse: the X of a human seat. */
  | { type: 'freeSeat'; seat: number }
  /** Mouse: the start button. */
  | { type: 'requestStart' }
  /** Mouse: the pointer is over a row (and a seat, in the seat and controls rows). */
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

export type SeatView = { kind: 'human'; device: SeatDevice } | { kind: 'cpu' } | { kind: 'free' };

/** Why the match cannot start yet. */
export type StartBlocker = 'noHuman' | 'awaitingPad' | 'tooFew';

/**
 * A fresh lobby for that mode. `worlds`: the worlds of the adventure unlocked so far
 * (adventureProgress.ts); the world row starts on the last of them.
 */
export function createLobby(mode: GameMode = 'battle', worlds = 1): LobbyState {
  const unlocked = Math.min(WORLD_COUNT, Math.max(1, Math.floor(worlds)));
  return {
    seats: new Array<DeviceId | null>(SLOT_COUNT).fill(null),
    mode,
    world: unlocked - 1,
    worlds: unlocked,
    cpuCount: 1,
    difficulty: 'normal',
    arenaIndex: 0,
    roundsToWin: MATCH_DEFAULTS.roundsToWin,
    roundSeconds: MATCH_DEFAULTS.roundSeconds,
    // Never on the start button: a player who joins with the action key must not start the match by pressing it twice.
    row: mode === 'adventure' ? 'world' : 'arena',
    seatCursor: 0,
  };
}

/**
 * The lobby as the menu opens it for a mode (Gioca, Avventura), with the worlds unlocked so far: the
 * players stay seated. The world row follows a newly unlocked world; the cursor goes to the
 * first option of the mode when its row is not there.
 */
export function lobbyForMode(state: LobbyState, mode: GameMode, worlds: number): LobbyState {
  const unlocked = Math.min(WORLD_COUNT, Math.max(1, Math.floor(worlds)));
  const world = unlocked > state.worlds ? unlocked - 1 : Math.min(state.world, unlocked - 1);
  const next = { ...state, mode, world, worlds: unlocked };
  return rowInMode(mode, next.row) ? next : { ...next, row: mode === 'adventure' ? 'world' : 'arena' };
}

export function humanCount(state: LobbyState): number {
  return state.seats.reduce((count, device) => count + (device === null ? 0 : 1), 0);
}

/** Highest CPU count the row accepts right now. */
export function cpuLimit(state: LobbyState): number {
  return Math.min(MAX_CPUS, SLOT_COUNT - humanCount(state));
}

/** What sits on each seat: humans where they joined, CPUs on the first free seats (none in the adventure). */
export function seatViews(state: LobbyState): SeatView[] {
  let cpus = state.mode === 'adventure' ? 0 : Math.min(state.cpuCount, cpuLimit(state));
  return state.seats.map((device): SeatView => {
    if (device !== null) return { kind: 'human', device };
    if (cpus > 0) {
      cpus -= 1;
      return { kind: 'cpu' };
    }
    return { kind: 'free' };
  });
}

/**
 * A match needs at least one human, a controller on every seat that waits for one, and at
 * least two participants - the adventure, one.
 */
export function startBlocker(state: LobbyState): StartBlocker | null {
  const humans = humanCount(state);
  if (humans === 0) return 'noHuman';
  if (state.seats.includes(AWAITED_PAD)) return 'awaitingPad';
  if (state.mode === 'adventure') return null;
  if (humans + Math.min(state.cpuCount, cpuLimit(state)) < 2) return 'tooFew';
  return null;
}

/**
 * The difficulty means nothing without CPU opponents, the controls belong to a
 * player's seat, and each mode has its own options: rows that do not apply are
 * skipped by the cursor (the difficulty is also greyed, the rows of the other
 * mode hidden).
 */
export function isRowEnabled(state: LobbyState, row: LobbyRow): boolean {
  if (!rowInMode(state.mode, row)) return false;
  if (row === 'controls') return (state.seats[state.seatCursor] ?? null) !== null;
  return row !== 'difficulty' || state.cpuCount > 0;
}

/**
 * Participants ordered by seat, ready for a match. A seat still waiting for its controller has none yet.
 * `arenas` is the list the Arena row goes through: the catalogue, then the custom maps.
 */
export function buildMatchSettings(state: LobbyState, arenas: readonly ArenaDef[]): MatchSettings {
  const participants = seatViews(state).flatMap((seat, slot): Participant[] => {
    if (seat.kind === 'human') return seat.device === AWAITED_PAD ? [] : [{ kind: 'human', slot, device: seat.device }];
    if (seat.kind === 'cpu') return [{ kind: 'bot', slot, difficulty: state.difficulty }];
    return [];
  });
  if (state.mode === 'adventure') {
    const startStage = worldStart(state.world);
    const arenaId = adventureStage(startStage).arena.id;
    return { participants, arenaId, roundsToWin: 1, roundSeconds: 0, adventure: { startStage } };
  }
  const arena = arenas[state.arenaIndex] ?? arenas[0];
  if (arena === undefined) throw new Error('The arena catalogue is empty');
  const { roundsToWin, roundSeconds } = state;
  // A custom map goes with the settings: the match does not find it in the catalogue.
  return { participants, arenaId: arena.id, roundsToWin, roundSeconds, ...(arena.custom === true ? { arena } : {}) };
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
    case 'mode': {
      const mode = stepOption(GAME_MODES, state.mode, delta);
      return mode === state.mode ? state : { ...state, mode };
    }
    case 'world': {
      const world = Math.min(state.worlds - 1, Math.max(0, state.world + delta));
      return world === state.world ? state : { ...state, world };
    }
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
  if (isRowEnabled(next, next.row)) return next;
  // The cursor cannot stay on a row that no longer applies: it goes up to the nearest one that does,
  // the seat or the CPU count.
  const above = LOBBY_ROWS.slice(0, LOBBY_ROWS.indexOf(next.row)).findLast((row) => isRowEnabled(next, row));
  return { ...next, row: above ?? 'seats' };
}

function withSeat(state: LobbyState, seat: number, device: SeatDevice | null): LobbyState {
  return { ...state, seats: state.seats.map((current, index) => (index === seat ? device : current)) };
}

/** The player of a seat switches to the next or the previous way of playing (stepSeatDevice). */
function changeControl(state: LobbyState, seat: number, delta: -1 | 1): LobbyResult {
  const current = state.seats[seat] ?? null;
  if (current === null) return unchanged(state);
  const others = state.seats.flatMap((device, index) => (device === null || index === seat ? [] : [device]));
  const device = stepSeatDevice(current, others, delta);
  return device === current ? unchanged(state) : { state: withSeat(state, seat, device), effects: [sound('uiMove')] };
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
  if (state.row === 'controls') return changeControl(state, state.seatCursor, delta);
  const next = adjustOption(state, state.row, delta, arenaCount);
  return next === state ? unchanged(state) : { state: settle(next, arenaCount), effects: [sound('uiMove')] };
}

/**
 * A controller takes the first seat that waits for one; any other device, or a controller
 * nobody waits for, the first free seat.
 */
function join(state: LobbyState, device: DeviceId, arenaCount: number): LobbyResult {
  const awaiting = isGamepadDevice(device) ? state.seats.indexOf(AWAITED_PAD) : -1;
  const seat = awaiting >= 0 ? awaiting : state.seats.indexOf(null);
  if (seat < 0) return unchanged(state);
  return { state: settle(withSeat(state, seat, device), arenaCount), effects: [sound('join')] };
}

function leave(state: LobbyState, seat: number, arenaCount: number): LobbyResult {
  if (state.seats[seat] === null || state.seats[seat] === undefined) return unchanged(state);
  return { state: settle(withSeat(state, seat, null), arenaCount), effects: [sound('leave')] };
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
  return isKeyboardDevice(device) && state.seats.some((seated) => seated !== null && isKeyboardDevice(seated));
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
      if (state.row === 'seats') return leave(state, state.seatCursor, arenaCount);
      return unchanged(state);
    case 'start':
      return mayStart(state, device) ? start(state) : unchanged(state);
    case 'back':
      // A pad has its own back button, so it first gives the seat back; the keyboard's Escape is nobody's.
      if (seat >= 0 && !isKeyboardDevice(device)) return leave(state, seat, arenaCount);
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
    case 'control': {
      // Like the arrows of an option row, these bring the cursor along.
      const focused: LobbyState =
        state.row === 'controls' && state.seatCursor === action.seat
          ? state
          : { ...state, row: 'controls', seatCursor: action.seat };
      if (!isRowEnabled(focused, 'controls')) return unchanged(state);
      return changeControl(focused, action.seat, action.delta);
    }
    case 'freeSeat':
      return leave(state, action.seat, arenaCount);
    case 'requestStart':
      return start(state);
    case 'hover': {
      const onSeat = action.row === 'seats' || action.row === 'controls';
      const seatCursor = onSeat && action.seat !== undefined ? action.seat : state.seatCursor;
      const target: LobbyState = { ...state, row: action.row, seatCursor };
      if (!isRowEnabled(target, action.row)) return unchanged(state);
      if (action.row === state.row && seatCursor === state.seatCursor) return unchanged(state);
      return { state: target, effects: [sound('uiMove')] };
    }
    case 'syncDevices': {
      // A seat that waits for a controller has no device to lose.
      const present = (device: SeatDevice | null): boolean =>
        device === null || device === AWAITED_PAD || action.connected.includes(device);
      const lost = !state.seats.every(present);
      const seated = lost ? { ...state, seats: state.seats.map((device) => (present(device) ? device : null)) } : state;
      return { state: settle(seated, arenaCount), effects: lost ? [sound('leave')] : [] };
    }
  }
}
