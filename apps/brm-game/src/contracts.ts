/**
 * Contracts between the modules of the game. Every module is built against
 * these interfaces only:
 *
 *   src/sim      deterministic rules (types.ts, game.ts, arenas.ts, bot.ts)
 *   src/render   three.js presentation          → createRenderer()
 *   src/input    keyboards + gamepads           → createInputManager()
 *   src/audio    Web Audio sound and music      → createAudioManager()
 *   src/voice    microphone and voices online   → createVoiceChat()
 *   src/app      screens, match flow, main loop (the only place that wires modules together)
 */
import type { RoomState } from './net/protocol';
import type { ArenaDef, GameEvent, GameState, PlayerInput } from './sim/types';

// ───────────────────────────── seats ─────────────────────────────

/** Number of seats in the lobby (= maximum players in a round). */
export const SLOT_COUNT = 4;

export interface SlotLook {
  /** Seat index 0–3. */
  slot: number;
  /** Italian colour name used in the UI ("Rosso"). */
  name: string;
  /** Main body colour, "#rrggbb". */
  color: string;
  /** Darker shade for outlines / shadows. */
  dark: string;
  /** Lighter shade for highlights / glows. */
  light: string;
}

/** Look of each seat. The same colours identify a player in 3D, HUD and menus. */
export const SLOT_LOOKS: readonly SlotLook[] = [
  { slot: 0, name: 'Rosso', color: '#f0503c', dark: '#8f2415', light: '#ffb3a6' },
  { slot: 1, name: 'Blu', color: '#3d8bff', dark: '#173f8f', light: '#b5d4ff' },
  { slot: 2, name: 'Giallo', color: '#ffc531', dark: '#96690a', light: '#ffe9a8' },
  { slot: 3, name: 'Verde', color: '#3ecf7a', dark: '#12703a', light: '#b6f2cf' },
];

// ───────────────────────────── renderer ─────────────────────────────

export type GraphicsQuality = 'low' | 'medium' | 'high';

/** 'game' frames the whole arena; 'attract' slowly orbits it (title screen / menus). */
export type CameraMode = 'game' | 'attract';

export interface RoundRenderInfo {
  arena: ArenaDef;
  /** Index-aligned with `GameState.players`. */
  players: readonly {
    slot: number;
    /** Short tag shown above the character at round start ("G1", "CPU"). */
    label: string;
    isBot: boolean;
  }[];
}

/** Screen-space margins (CSS px) covered by the HUD: the arena must stay inside what is left. */
export interface ViewInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface RendererOptions {
  quality?: GraphicsQuality;
  screenShake?: boolean;
}

/**
 * 3D presentation of a round.
 *
 * Usage by the app:
 *   const r = createRenderer(container);           // appends its own <canvas>, follows the container size
 *   r.startRound(state, info);                     // (re)build the scene for a new round
 *   every sim tick:      r.syncTick(state, events) // right after stepGame()
 *   every animation frame: r.render(alpha, dt)
 *
 * The entity lists in the state (players, bombs, flames, pickups, grid) are the
 * source of truth: the renderer reconciles its objects with them by id / cell on
 * every syncTick. Events only drive one-shot effects (blasts, debris, sparks…).
 */
export interface GameRenderer {
  /** The canvas created by the renderer (already attached to the container). */
  readonly canvas: HTMLCanvasElement;
  setQuality(quality: GraphicsQuality): void;
  setScreenShake(enabled: boolean): void;
  setViewInsets(insets: ViewInsets): void;
  setCameraMode(mode: CameraMode): void;
  /** Builds the scene for a new round from its initial state. Clears any previous round. */
  startRound(state: GameState, info: RoundRenderInfo): void;
  /** Call once after every sim step with the state after the step and the events of that step. */
  syncTick(state: GameState, events: readonly GameEvent[]): void;
  /**
   * Draws a frame. `alpha` ∈ [0, 1) is how far the frame is between the previous
   * and the latest sim tick (for interpolation); `dt` is the real time in seconds
   * since the previous frame (0 while paused: effects freeze).
   */
  render(alpha: number, dt: number): void;
  /** Round finished: celebrate that player (index in state.players), or null for a draw. */
  celebrate(winner: number | null): void;
  /**
   * A map of the adventure was cleared: the listed players (indexes in
   * state.players, the living ones) cheer together; the view stays wide and the
   * lights stay up.
   */
  celebrateTeam(players: readonly number[]): void;
  /** Releases every GPU resource and removes the canvas. */
  dispose(): void;
}

// ───────────────────────────── input ─────────────────────────────

export type KeyboardDeviceId = 'kb1' | 'kb2' | 'kb3' | 'kb4';
export type GamepadDeviceId = 'pad0' | 'pad1' | 'pad2' | 'pad3';
export type DeviceId = KeyboardDeviceId | GamepadDeviceId;
export const KEYBOARD_DEVICES: readonly KeyboardDeviceId[] = ['kb1', 'kb2', 'kb3', 'kb4'];
export const GAMEPAD_DEVICES: readonly GamepadDeviceId[] = ['pad0', 'pad1', 'pad2', 'pad3'];

/**
 * Device-independent navigation actions.
 *  - up / down / left / right: the movement controls of any device (auto-repeat while held)
 *  - confirm: the device's action ("bomb") control
 *  - back: Escape / Backspace, gamepad B (by its letter, on Nintendo pads too) or Select (Select alone
 *    on a pad without the standard mapping). It pauses a round only from a keyboard: on a pad it sits
 *    right next to the charge button.
 *  - start: KeyP / Pause, gamepad Start (pause toggle during a round). Enter is not
 *    "start": it is the action key of the arrow-keys scheme, so there it means confirm.
 */
export type MenuAction = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'start';

export interface DeviceInfo {
  id: DeviceId;
  kind: 'keyboard' | 'gamepad';
  /** Short Italian name: "Tastiera · WASD", "Controller 1". */
  label: string;
  /** Human-readable movement control, e.g. "W A S D", "Frecce", "Levetta / Croce". */
  moveHint: string;
  /** Human-readable action control, e.g. "Spazio", "Invio", "A / ✕". */
  bombHint: string;
  /** Keyboards are always connected; gamepads only while plugged in. */
  connected: boolean;
}

export interface InputManager {
  /** Call once per animation frame, before sampling (polls gamepads, updates auto-repeat). */
  poll(): void;
  /**
   * Input of a device for one sim tick. `bomb` is edge-triggered and latched: a
   * press is reported by exactly one `sample()` call (the first after the press),
   * even if the press and release both happened between two ticks.
   * `move` is the most recently pressed direction still held; `alt` the most
   * recent held direction on the other axis (or null).
   */
  sample(device: DeviceId): PlayerInput;
  /** Info for one device (available even when a gamepad is not connected). */
  getDevice(device: DeviceId): DeviceInfo;
  /** All four keyboard schemes plus the currently connected gamepads. */
  listDevices(): DeviceInfo[];
  /** Navigation actions from any device. Returns an unsubscribe function. */
  onMenuAction(listener: (action: MenuAction, device: DeviceId) => void): () => void;
  /**
   * A gamepad button without a menu meaning went down (anything but the d-pad and the confirm, back
   * and start buttons): the pads' "any key", for "press a button" prompts. Delivered by poll(), after
   * the menu actions of the same poll. Returns an unsubscribe function.
   */
  onOtherPadButton(listener: (device: GamepadDeviceId) => void): () => void;
  /** Fires when a gamepad connects or disconnects. Returns an unsubscribe function. */
  onDevicesChanged(listener: () => void): () => void;
  /** Forgets every held key and pending press (call when a round starts / resumes). */
  reset(): void;
  /** Short vibration on a gamepad; no-op for keyboards or unsupported pads. */
  rumble(device: DeviceId, strength: number, durationMs: number): void;
  dispose(): void;
}

// ───────────────────────────── audio ─────────────────────────────

/** One track per world of the adventure, named after its theme (src/sim/adventure.ts). */
export const WORLD_TRACKS = [
  'cimitero',
  'villa',
  'napoli',
  'fiaba',
  'montagna',
  'miniera',
  'deserto',
  'astronave',
  'castello',
  'laboratorio',
] as const;

/** The menu, the battle and 'finale', its sudden-death variation, then the tracks of the worlds. */
export type MusicTrack = 'menu' | 'battle' | 'finale' | (typeof WORLD_TRACKS)[number];

export type SoundName =
  | 'uiMove'
  | 'uiConfirm'
  | 'uiBack'
  | 'join'
  | 'leave'
  | 'ready'
  | 'countdown'
  | 'go'
  | 'pause'
  | 'roundWin'
  | 'draw'
  | 'matchWin';

export interface AudioVolumes {
  /** All values 0..1. */
  master: number;
  music: number;
  sfx: number;
}

export interface AudioManager {
  /** Creates / resumes the AudioContext. Call from user-gesture handlers; safe to call repeatedly. */
  unlock(): void;
  setVolumes(volumes: AudioVolumes): void;
  /** Cross-fades to a track; null fades the music out. Calling it with the current track is a no-op. */
  playMusic(track: MusicTrack | null): void;
  /** One-shot interface / jingle sound. */
  play(sound: SoundName): void;
  /** Turns the events of one sim tick into positional sound effects. */
  handleGameEvents(events: readonly GameEvent[], state: GameState): void;
  /** Ducks the music and silences looping effects while the game is paused. */
  setPaused(paused: boolean): void;
  dispose(): void;
}

// ───────────────────────────── voice ─────────────────────────────

/** Voices are mono frames of VOICE_FRAME_SAMPLES samples at VOICE_SAMPLE_RATE (20 ms), floats in [-1, 1]. */
export const VOICE_SAMPLE_RATE = 16000;
export const VOICE_FRAME_SAMPLES = 320;

/** This computer's microphone: off, waiting for the browser (and the player's permission), or listening. */
export type MicState = 'off' | 'starting' | 'on';

/**
 * Why the microphone did not start, or went off by itself: the player or the system refused it,
 * there is none, the page may not use one (only a secure page may: HTTPS or localhost), the
 * browser cannot capture, it was unplugged, or anything else (another program holds it).
 */
export type MicProblem = 'denied' | 'missing' | 'insecure' | 'unsupported' | 'lost' | 'failed';

/**
 * Voice chat of an online room: this computer's microphone and the voices of the other
 * computers. Frames go out and come in as plain samples (VOICE_FRAME_SAMPLES at
 * VOICE_SAMPLE_RATE); how they travel is the business of src/net.
 *
 * Usage by the app:
 *   voice.setMic(true)                      // a press of the player: the browser may ask first
 *   voice.onFrame(frame => send(frame))     // frames come only while the player speaks
 *   voice.play(peer, frame)                 // a frame of another computer arrived
 *   every animation frame: voice.speaking() // who is heard right now
 */
export interface VoiceChat {
  /** Why the microphone can never start here ('insecure', 'unsupported'), or null when it can. */
  readonly unavailable: MicProblem | null;
  readonly mic: MicState;
  /** The microphone is on and hears the player speak: frames are going out. */
  readonly transmitting: boolean;
  /** Creates or resumes the audio of the voices. Call from user gestures; safe to call repeatedly. */
  unlock(): void;
  /** Turns the microphone on - the browser may ask the player first - or off. Reported by onMicChange. */
  setMic(on: boolean): void;
  /** The microphone changed state; `problem` says why it did not start, or went off by itself. */
  onMicChange(listener: (mic: MicState, problem: MicProblem | null) => void): () => void;
  /** A frame of this computer's voice, while the player speaks. Returns an unsubscribe function. */
  onFrame(listener: (frame: Float32Array) => void): () => void;
  /** Plays a frame of another computer's voice, after the ones it sent before. */
  play(from: string, frame: Float32Array): void;
  /** The other computers whose voice is playing right now. */
  speaking(): ReadonlySet<string>;
  /** Volume of the voices, 0 … 1. */
  setVolume(volume: number): void;
  /** Stops and forgets every voice (the room was left). The microphone is not touched. */
  clear(): void;
  dispose(): void;
}

// ───────────────────────────── bots ─────────────────────────────

export type BotDifficulty = 'easy' | 'normal' | 'hard';
export const BOT_DIFFICULTIES: readonly BotDifficulty[] = ['easy', 'normal', 'hard'];

export interface BotController {
  /**
   * Decides the input of its player for the next tick. Called once per sim tick,
   * before stepGame(). Must not modify the state.
   */
  update(state: GameState): PlayerInput;
}

// ───────────────────────────── match setup ─────────────────────────────

/**
 * The device of a seat whose player chose to play with a controller that has not pressed its
 * action button yet: the next controller without a seat that does takes the seat. The match
 * cannot start while a seat waits (lobby and online room alike).
 */
export const AWAITED_PAD = 'pad';
/** What a seat of the lobby or of an online room is played with. */
export type SeatDevice = DeviceId | typeof AWAITED_PAD;

/**
 * Who plays on a seat: a human on one of this computer's devices, a CPU, or - in an
 * online match - a human on another computer, whose inputs arrive through the relay.
 */
export type Participant =
  | { kind: 'human'; slot: number; device: DeviceId }
  | { kind: 'bot'; slot: number; difficulty: BotDifficulty }
  | { kind: 'remote'; slot: number };

/**
 * The two ways of playing: the battle (every automaton for itself, rounds to win)
 * and the adventure (up to four humans together through the five worlds of
 * src/sim/adventure.ts).
 */
export type GameMode = 'battle' | 'adventure';
export const GAME_MODES: readonly GameMode[] = ['battle', 'adventure'];

export interface MatchSettings {
  participants: Participant[];
  /** In the adventure, the arena of the stage it starts from. */
  arenaId: string;
  /** The arena itself when it is a custom map (src/sim/customMaps.ts), whose id is `arenaId`. */
  arena?: ArenaDef;
  /** Rounds a player must win to take the match (1 in the adventure). */
  roundsToWin: number;
  /** Seconds before sudden death; 0 = no limit (always 0 in the adventure). */
  roundSeconds: number;
  /**
   * The adventure: the stage it starts from (src/sim/adventure.ts, the first map of
   * a world). Absent in a battle. Only humans take part (no CPU).
   */
  adventure?: { startStage: number };
}

// ───────────────────────────── debug hook ─────────────────────────────

export type ScreenId =
  | 'title'
  | 'menu'
  | 'lobby'
  | 'online'
  | 'room'
  | 'maps'
  | 'editor'
  | 'howto'
  | 'settings'
  | 'countdown'
  | 'playing'
  | 'paused'
  | 'roundEnd'
  | 'matchEnd';

/** Online play as the debug hook shows it. */
export interface OnlineDebugInfo {
  status: 'connecting' | 'open' | 'closed';
  /** This computer's id in the room, once inside. */
  peer: string | null;
  room: RoomState | null;
  /** Latest round trip to the relay, in milliseconds. */
  ping: number | null;
  /** The voice chat of the room. */
  voice: {
    mic: MicState;
    /** This computer's microphone hears the player speak. */
    transmitting: boolean;
    /** The other computers heard right now. */
    speaking: string[];
    /** Voice packets sent to the relay and received from it since the room was entered. */
    sent: number;
    received: number;
  };
}

/**
 * Automation hook exposed as `window.__mc` when the page is opened with `?debug=1`.
 * Used by the headless smoke tests (scripts/shot.mjs) — not by the game itself.
 */
export interface DebugApi {
  getScreen(): ScreenId;
  /** State of the round in progress, or null outside a round. */
  getState(): GameState | null;
  /** Current match score: rounds won per participant (index-aligned with settings.participants). */
  getScores(): number[] | null;
  /** Starts a match immediately, skipping menus. `seed` makes the first round reproducible. */
  startMatch(settings: MatchSettings, seed?: number): void;
  /**
   * Synchronously simulates up to `seconds` of the current round (bots think,
   * humans stand still), stopping early when the round is over. Returns the
   * number of ticks simulated.
   */
  fastForward(seconds: number): number;
  /** Messages of uncaught errors seen since load. */
  getErrors(): string[];
  /** The connection to an online room, or null when there is none. */
  getOnline(): OnlineDebugInfo | null;
}

declare global {
  interface Window {
    __mc?: DebugApi;
  }
}
