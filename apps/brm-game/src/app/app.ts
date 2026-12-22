/**
 * The running application: the screens around the 3D view, the routing of every
 * navigation action, and the main loop that drives input, simulation, renderer,
 * audio and the voices of online play. This is the only place where the modules meet.
 */
import {
  AWAITED_PAD,
  GAMEPAD_DEVICES,
  type AudioManager,
  type DebugApi,
  type DeviceId,
  type GameMode,
  type DeviceInfo,
  type GameRenderer,
  type InputManager,
  type MatchSettings,
  type MenuAction,
  type MicProblem,
  type MicState,
  type ScreenId,
  type VoiceChat,
} from '../contracts';
import { INVITE_PARAM, inviteUrl, normalizeRoomCode, type Refusal, type RoomState } from '../net/protocol';
import { openSession, type NetSession, type SessionIntent, type SessionLoss, type SocketFactory } from '../net/session';
import { adventureStage, worldStart } from '../sim/adventure';
import { ARENAS, findArena } from '../sim/arenas';
import { mapIssue } from '../sim/customMaps';
import type { ArenaDef } from '../sim/types';
import { clearStage, loadProgress, saveProgress } from './adventureProgress';
import { createAttract } from './attract';
import type { ErrorLog } from './errors';
import {
  buildMatchSettings,
  createLobby,
  isGamepadDevice,
  lobbyForMode,
  reduceLobby,
  type LobbyAction,
  type LobbyEffect,
  type LobbyResult,
} from './lobby';
import {
  createEditor,
  newMap,
  reduceEditor,
  type EditorAction,
  type EditorEffect,
  type EditorState,
} from './mapEditor';
import { MAX_SAVED_MAPS, dropMap, finalizeMap, loadMaps, newMapId, playableMaps, putMap, saveMaps } from './mapStore';
import { createMatchFlow, type MatchExit, type MatchNotice } from './matchFlow';
import {
  createRoomCursor,
  reduceRoom,
  settleRoomCursor,
  type RoomAction,
  type RoomCursor,
  type RoomView,
  type VoiceView,
} from './room';
import type { BotFactory } from './round';
import { audioVolumes, saveSettings, voiceVolume, type Settings, type SettingsStorage } from './settings';
import { T } from './strings';
import { actionAllowed, frameSeconds } from './timing';
import { h, setVisible } from './ui/dom';
import type { UiFeedback } from './ui/focusGroup';
import { createEditorScreen } from './ui/editorScreen';
import { createHowtoScreen } from './ui/howtoScreen';
import { controlRows, joinDevices } from './ui/keyHints';
import { createLobbyScreen } from './ui/lobbyScreen';
import { createMapsScreen } from './ui/mapsScreen';
import { createMenuScreen } from './ui/menuScreen';
import { createOnlineScreen } from './ui/onlineScreen';
import { createRoomScreen } from './ui/roomScreen';
import { createSettingsScreen } from './ui/settingsScreen';
import { createTitleScreen } from './ui/titleScreen';
import { createToasts } from './ui/toasts';

export interface AppContext {
  /** The interface is built inside this element, which lies over the 3D view. */
  readonly ui: HTMLElement;
  readonly renderer: GameRenderer;
  readonly audio: AudioManager;
  /** The microphone and the voices of an online room. */
  readonly voice: VoiceChat;
  readonly createInputManager: () => InputManager;
  readonly createBot: BotFactory;
  readonly errors: ErrorLog;
  readonly storage: SettingsStorage | null;
  readonly settings: Settings;
  /** Address of the relay of online play (net/protocol.ts, relayUrl). */
  readonly relayUrl: string;
  /** Opens the connection to the relay; the browser's WebSocket when undefined. */
  readonly socketFactory?: SocketFactory;
  /** Frames keep failing: the loop has stopped and the app must be replaced by an error panel. */
  onFatal(message: string): void;
}

export interface RunningApp {
  readonly debug: DebugApi;
  dispose(): void;
}

type MenuScreenId = Extract<
  ScreenId,
  'title' | 'menu' | 'lobby' | 'online' | 'room' | 'maps' | 'editor' | 'howto' | 'settings'
>;

/** After the last change to a map in the editor, the show behind it waits this long before playing it (ms). */
const PREVIEW_DELAY_MS = 450;

/** After this many frames in a row that threw, the game gives up instead of limping on. */
const MAX_BROKEN_FRAMES = 3;

/** Keys that must not count as "any key" on the title: they belong to the browser, or mean "back". */
const NOT_ANY_KEY = /^(Escape|Backspace|Tab|Shift|Control|Alt|AltGraph|Meta|CapsLock|ContextMenu|F\d+)$/;

/** Turns the microphone on and off in a room and during its matches: V, by its position, like the game's keys. */
const MIC_KEY = 'KeyV';

/** A key typed into a text field is text, not a command. */
const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));

/** Everything the app hooks into, undone in reverse order - at dispose time, or when start-up fails half-way. */
interface Cleanup {
  add(undo: () => void): void;
  listen(target: EventTarget, type: string, listener: (event: Event) => void, capture?: boolean): void;
  run(): void;
}

/**
 * The room code of the invitation link the page was opened with ("?stanza=ABCD"), taken off the
 * address so that a reload does not join again.
 */
function takeInvite(): string | null {
  const url = new URL(window.location.href);
  const code = normalizeRoomCode(url.searchParams.get(INVITE_PARAM) ?? '');
  if (url.searchParams.has(INVITE_PARAM)) {
    url.searchParams.delete(INVITE_PARAM);
    window.history.replaceState(window.history.state, '', url.href);
  }
  return code;
}

function createCleanup(): Cleanup {
  const undos: (() => void)[] = [];
  const add = (undo: () => void): void => void undos.push(undo);
  return {
    add,
    listen(target, type, listener, capture = false): void {
      target.addEventListener(type, listener, capture);
      add(() => target.removeEventListener(type, listener, capture));
    },
    run(): void {
      for (let undo = undos.pop(); undo !== undefined; undo = undos.pop()) undo();
    },
  };
}

export function createApp(context: AppContext): RunningApp {
  const cleanup = createCleanup();
  try {
    return { debug: build(context, cleanup), dispose: () => cleanup.run() };
  } catch (error) {
    cleanup.run();
    throw error;
  }
}

function build(context: AppContext, cleanup: Cleanup): DebugApi {
  const { ui, renderer, audio, voice, errors } = context;
  let settings = context.settings;
  audio.setVolumes(audioVolumes(settings));
  voice.setVolume(voiceVolume(settings));

  // ───────────────────────────── first gesture ─────────────────────────────

  // Browsers only let sound start from a real gesture. These listeners are added before the input
  // manager's own, so the audio is already unlocked when the first key press makes its sound.
  let domGestureSeen = false;
  let padGestureSeen = false;
  function onDomGesture(): void {
    // The voices have their own audio, started on the way into a room: a gesture there wakes it
    // up again if the browser put it to sleep.
    if (session !== null) voice.unlock();
    if (domGestureSeen) return;
    domGestureSeen = true;
    audio.unlock();
  }
  /**
   * The best a pad-only player can give. Chromium makes a pad button pushed all the way a user
   * gesture (page visible and focused), which lets the audio start; a stick, a hat or a light
   * touch on a trigger is none. So pads keep trying until the page has had its gesture - where the
   * browser tells (navigator.userActivation); elsewhere the first try is the only one.
   */
  function onPadGesture(): void {
    if (domGestureSeen || padGestureSeen) return;
    audio.unlock();
    padGestureSeen = (navigator.userActivation as UserActivation | undefined)?.hasBeenActive ?? true;
  }
  cleanup.listen(window, 'pointerdown', onDomGesture, true);
  cleanup.listen(window, 'keydown', onDomGesture, true);

  const input = context.createInputManager();
  cleanup.add(() => input.dispose());

  const feedback: UiFeedback = {
    move: () => audio.play('uiMove'),
    confirm: () => audio.play('uiConfirm'),
    back: () => audio.play('uiBack'),
  };

  // ───────────────────────────── screens ─────────────────────────────

  let screen: MenuScreenId = 'title';
  /** How far the adventure has gone on this computer: the worlds that may be chosen as the start. */
  let progress = loadProgress(context.storage);
  let lobby = createLobby('battle', progress.worlds);
  /** The custom maps saved in this browser, and the arenas the Arena row goes through: the catalogue, then those that can be played. */
  let maps: ArenaDef[] = loadMaps(context.storage);
  let arenaList: readonly ArenaDef[] = [...ARENAS, ...playableMaps(maps)];
  /** The map editor, while it is open. */
  let editor: EditorState | null = null;
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  /** The connection to an online room, from "Crea una stanza" or "Entra" until the room is left. */
  let session: NetSession | null = null;
  /** Voice packets sent to the relay and received from it, since the room was entered (debug). */
  let voiceTraffic = { sent: 0, received: 0 };
  /** The microphone as the relay last heard of it from this computer. */
  let micSent = false;
  /** What the screens show of the voices, to touch them only on a change. */
  let shownVoices = '';
  let roomCursor: RoomCursor = createRoomCursor(false);
  /** The room of the invitation link the page was opened with, until the title is left. */
  let invite = takeInvite();
  /** Set while the settings are open: what to do when they are dismissed. */
  let onSettingsClosed: (() => void) | null = null;

  const title = createTitleScreen(() => leaveTitle());
  const menu = createMenuScreen({
    feedback,
    onPlay: () => enterLobby('battle'),
    onAdventure: () => enterLobby('adventure'),
    onOnline: () => enterOnline(),
    onMaps: () => enterMaps(),
    onHowto: () => showScreen('howto'),
    onSettings: () => {
      showScreen('settings');
      openSettings(() => showScreen('menu'));
    },
    onBack: () => showScreen('title'),
  });
  const lobbyScreen = createLobbyScreen({
    arenas: () => arenaList,
    dispatch: (action) => dispatchLobby(action),
    describeDevice: (device) => input.getDevice(device),
  });
  const onlineScreen = createOnlineScreen({
    feedback,
    onCreate: () => openRoom({ type: 'create' }),
    onJoin: (code) => openRoom({ type: 'join', code }),
    onBack: () => {
      closeSession();
      showScreen('menu');
    },
  });
  const roomScreen = createRoomScreen({
    dispatch: (action) => dispatchRoom(action),
    describeDevice: (device) => input.getDevice(device),
    onCopyLink: () => copyRoomLink(),
    onMic: () => toggleMic(),
  });
  const mapsScreen = createMapsScreen({
    feedback,
    onCreate: () => createMap(),
    onOpen: (id) => {
      const map = maps.find((entry) => entry.id === id);
      if (map !== undefined) openEditor(map, true);
    },
    onBack: () => showScreen('menu'),
  });
  const editorScreen = createEditorScreen({ dispatch: (action) => dispatchEditor(action) });
  const howto = createHowtoScreen({ feedback, onBack: () => showScreen('menu') });
  const settingsScreen = createSettingsScreen({
    feedback,
    onChange: applySettings,
    onToggleFullscreen: toggleFullscreen,
    onReset: () => toasts.show(T.settings.resetDone, 'gear'),
    onBack: () => {
      setVisible(settingsScreen.el, false);
      const done = onSettingsClosed;
      onSettingsClosed = null;
      done?.();
    },
  });

  const toasts = createToasts();
  cleanup.add(() => toasts.clear());

  // Bottom to top: the match interface, the menus, and the settings (which also open over a paused match),
  // with the notices above everything.
  const matchLayer = h('div', { class: 'mc-layer' });
  const menuLayer = h(
    'div',
    { class: 'mc-layer' },
    title.el,
    menu.el,
    lobbyScreen.el,
    onlineScreen.el,
    roomScreen.el,
    mapsScreen.el,
    editorScreen.el,
    howto.el,
  );
  const topLayer = h('div', { class: 'mc-layer' }, settingsScreen.el, toasts.el);
  ui.append(matchLayer, menuLayer, topLayer);
  cleanup.add(() => {
    matchLayer.remove();
    menuLayer.remove();
    topLayer.remove();
  });

  const attract = createAttract({ renderer, createBot: context.createBot });
  const matchFlow = createMatchFlow({
    renderer,
    input,
    audio,
    createBot: context.createBot,
    feedback,
    mount: matchLayer,
    openSettings,
    notify: (text) => toasts.show(text, 'online', 'quiet'),
    onMic: () => toggleMic(),
    onExit: enterMenus,
    onStageCleared: (stage) => {
      const next = clearStage(progress, stage);
      if (next === progress) return;
      progress = next;
      saveProgress(context.storage, progress);
      lobby = lobbyForMode(lobby, lobby.mode, progress.worlds);
      lobbyScreen.render(lobby);
    },
  });
  cleanup.add(() => matchFlow.dispose());
  cleanup.add(() => closeSession());

  const selectedArena = (): ArenaDef => arenaList[lobby.arenaIndex] ?? ARENAS[0]!;
  /** The arena shown behind the lobby: the selected one, or the first map of the selected world. */
  const lobbyArena = (): ArenaDef =>
    lobby.mode === 'adventure' ? adventureStage(worldStart(lobby.world)).arena : selectedArena();

  function showScreen(next: MenuScreenId): void {
    screen = next;
    setVisible(title.el, next === 'title');
    setVisible(menu.el, next === 'menu');
    setVisible(lobbyScreen.el, next === 'lobby');
    setVisible(onlineScreen.el, next === 'online');
    if (next !== 'online') onlineScreen.release();
    setVisible(roomScreen.el, next === 'room');
    setVisible(mapsScreen.el, next === 'maps');
    setVisible(editorScreen.el, next === 'editor');
    if (next !== 'editor') closeEditor();
    setVisible(howto.el, next === 'howto');
    // The lobby, the room and the editor have their own lines along the bottom edge, and the how-to its
    // back button in the corner: notices go to the top there.
    toasts.el.classList.toggle(
      'mc-toasts--top',
      next === 'lobby' || next === 'room' || next === 'editor' || next === 'howto',
    );
  }

  function hideMenus(): void {
    for (const el of [
      title.el,
      menu.el,
      lobbyScreen.el,
      onlineScreen.el,
      roomScreen.el,
      mapsScreen.el,
      editorScreen.el,
      howto.el,
      settingsScreen.el,
    ]) {
      setVisible(el, false);
    }
    onlineScreen.release();
    closeEditor();
    toasts.el.classList.remove('mc-toasts--top');
    onSettingsClosed = null;
  }

  function leaveTitle(): void {
    feedback.confirm();
    menu.reset();
    showScreen('menu');
    // Opened with an invitation: straight into that room.
    if (invite !== null) {
      const code = invite;
      invite = null;
      enterOnline(code);
      openRoom({ type: 'join', code });
    }
  }

  /** Opens the lobby, for that mode when the menu says which (Gioca, Avventura); back from a match it stays as it was. */
  function enterLobby(mode?: GameMode): void {
    if (mode !== undefined && (mode !== lobby.mode || progress.worlds !== lobby.worlds)) {
      lobby = lobbyForMode(lobby, mode, progress.worlds);
      lobbyScreen.render(lobby);
      if (!matchFlow.active) attract.show(lobbyArena());
    }
    syncDevices();
    showScreen('lobby');
  }

  /** Back from a match: the show behind the menus starts again. Leaving an online match for the menu leaves its room. */
  function enterMenus(target: MatchExit, notice?: MatchNotice): void {
    audio.playMusic('menu');
    const room = session?.room ?? null;
    if (target === 'room' && room !== null) {
      attract.show(roomArena(room));
      enterRoom();
      if (notice === 'desync') toasts.show(T.online.desync, 'online', 'quiet');
      return;
    }
    closeSession();
    attract.show(lobbyArena());
    if (target === 'lobby') {
      enterLobby();
    } else if (notice === 'lostTrack') {
      enterOnline();
      onlineScreen.setMessage(T.online.lostTrack, 'error');
    } else {
      showScreen('menu');
    }
  }

  function beginMatch(matchSettings: MatchSettings, seed?: number): void {
    // Throws on invalid settings before anything on screen has changed.
    matchFlow.start(matchSettings, seed);
    closeSession();
    attract.stop();
    hideMenus();
  }

  // ───────────────────────────── settings ─────────────────────────────

  function applySettings(next: Settings): void {
    settings = next;
    audio.setVolumes(audioVolumes(next));
    voice.setVolume(voiceVolume(next));
    renderer.setQuality(next.quality);
    renderer.setScreenShake(next.screenShake);
    saveSettings(context.storage, next);
  }

  const fullscreenSupported = document.fullscreenEnabled;
  const isFullscreen = (): boolean => document.fullscreenElement !== null;

  function openSettings(onClose: () => void): void {
    onSettingsClosed = onClose;
    settingsScreen.open(settings);
    settingsScreen.setFullscreen(isFullscreen(), fullscreenSupported);
    settingsScreen.el.classList.toggle('is-over-match', matchFlow.active);
    setVisible(settingsScreen.el, true);
  }

  function toggleFullscreen(): void {
    settingsScreen.setNotice(null);
    const refused = (): void => settingsScreen.setNotice(T.settings.fullscreenDenied);
    try {
      // A press on a gamepad is not a gesture for every browser: the request may well be refused.
      const request = isFullscreen() ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      request.catch(refused);
    } catch {
      refused();
    }
  }

  cleanup.listen(document, 'fullscreenchange', () => settingsScreen.setFullscreen(isFullscreen(), fullscreenSupported));

  // ───────────────────────────── lobby ─────────────────────────────

  function runLobbyEffects(effects: readonly LobbyEffect[]): void {
    for (const effect of effects) {
      if (effect.type === 'sound') {
        audio.play(effect.sound);
      } else if (effect.type === 'exit') {
        showScreen('menu');
      } else {
        audio.play('ready');
        beginMatch(buildMatchSettings(lobby, arenaList));
      }
    }
  }

  function applyLobby(result: LobbyResult, audible: boolean): void {
    const previous = lobby;
    lobby = result.state;
    if (lobby !== previous) {
      lobbyScreen.render(lobby);
      // The show behind the lobby is the preview of the selected arena.
      const shown =
        lobby.mode !== previous.mode ||
        (lobby.mode === 'adventure' ? lobby.world !== previous.world : lobby.arenaIndex !== previous.arenaIndex);
      if (shown && !matchFlow.active) attract.show(lobbyArena());
    }
    if (audible) runLobbyEffects(result.effects);
  }

  function dispatchLobby(action: LobbyAction): void {
    if (screen !== 'lobby' || matchFlow.active) return;
    applyLobby(reduceLobby(lobby, action, arenaList.length), true);
  }

  /** Labels of the pads seen at the last sync; null before the first one (pads already there are no news). */
  let knownPads: ReadonlyMap<DeviceId, string> | null = null;

  /** A notice for every controller that came or went since the last sync. */
  function announcePads(devices: readonly DeviceInfo[]): void {
    const pads = new Map(
      devices.filter((device) => device.kind === 'gamepad').map((device) => [device.id, device.label]),
    );
    if (knownPads !== null) {
      for (const [id, label] of pads) if (!knownPads.has(id)) toasts.show(T.devices.padConnected(label), 'gamepad');
      for (const [id, label] of knownPads)
        if (!pads.has(id)) toasts.show(T.devices.padDisconnected(label), 'gamepad', 'quiet');
    }
    knownPads = pads;
  }

  /** Follows gamepads coming and going and key captions arriving: seats, hints and a running round. */
  function syncDevices(): void {
    const devices = input.listDevices();
    // How an empty pad slot describes itself: the controller someone may still plug in.
    const freePad = GAMEPAD_DEVICES.map((id) => input.getDevice(id)).find((device) => !device.connected) ?? null;
    howto.setDevices(controlRows(devices, freePad, T.devices.anyPad));
    lobbyScreen.setDevices(joinDevices(devices, freePad, T.devices.anyPad));
    roomScreen.setDevices(joinDevices(devices, freePad, T.devices.anyPad));
    announcePads(devices);
    const connected = devices.map((device) => device.id);
    applyLobby(
      reduceLobby(lobby, { type: 'syncDevices', connected }, arenaList.length),
      screen === 'lobby' && !matchFlow.active,
    );
    lobbyScreen.render(lobby);
    if (screen === 'room') dispatchRoom({ type: 'syncDevices', connected });
    matchFlow.syncDevices();
  }

  // ───────────────────────────── online ─────────────────────────────

  const roomArena = (room: RoomState): ArenaDef =>
    room.options.mode === 'adventure'
      ? adventureStage(worldStart(room.options.world)).arena
      : (room.options.map ?? findArena(room.options.arenaId) ?? ARENAS[0]!);

  /**
   * What the Arena row of a room goes through: the catalogue, the host's own custom maps, and
   * always the custom map the room is on - for the others, the only one they have.
   */
  function roomArenas(room: RoomState, host: boolean): ArenaDef[] {
    const list = [...ARENAS, ...(host ? playableMaps(maps) : [])];
    const map = room.options.map;
    if (map !== undefined && !list.some((arena) => arena.id === map.id)) list.push(map);
    return list;
  }

  function enterOnline(code = ''): void {
    onlineScreen.reset(code);
    showScreen('online');
  }

  function closeSession(): void {
    const current = session;
    session = null;
    current?.close();
    endVoices();
  }

  /** Connects to the relay to create a room or to join one; the room screen comes with the relay's welcome. */
  function openRoom(intent: SessionIntent): void {
    closeSession();
    // A press brought the player here: the voices of the room may start.
    voice.unlock();
    voiceTraffic = { sent: 0, received: 0 };
    onlineScreen.setBusy(true);
    onlineScreen.setMessage(T.online.connecting);
    const opened: NetSession = openSession({
      url: context.relayUrl,
      intent,
      socketFactory: context.socketFactory,
      listener: {
        room: (room, previous) => {
          if (session === opened) onRoom(opened, room, previous);
        },
        refused: (reason) => {
          if (session === opened) onRefused(reason);
        },
        gone: (players) => {
          if (session === opened) matchFlow.playersLeft(players);
        },
        lost: (loss) => {
          if (session === opened) onLost(loss);
        },
        voice: (from, frame) => {
          if (session !== opened) return;
          voiceTraffic.received += 1;
          voice.play(from, frame);
        },
      },
    });
    session = opened;
  }

  function onRoom(current: NetSession, room: RoomState, previous: RoomState | null): void {
    const me = current.peer;
    if (me === null) return;
    if (previous === null) {
      roomCursor = createRoomCursor(room.host === me);
      onlineScreen.setBusy(false);
      onlineScreen.setMessage(null);
      attract.show(roomArena(room));
      enterRoom();
      return;
    }
    if (screen !== 'room' || matchFlow.active) return;
    // Somebody sat down or got up, on this computer or another one; a seat that waited for a controller got it.
    const joined = room.seats.some((seat, slot) => {
      const before = previous.seats[slot] ?? null;
      return seat !== null && (before === null || (before.device === AWAITED_PAD && isGamepadDevice(seat.device)));
    });
    const left = room.seats.some((seat, slot) => seat === null && previous.seats[slot] !== null);
    if (joined) audio.play('join');
    else if (left) audio.play('leave');
    if (previous.host !== room.host && room.host === me) toasts.show(T.online.newHost, 'online');
    // Every message of the relay brings a new copy of the map: the show restarts only when the map changes.
    if (
      JSON.stringify(previous.options.map) !== JSON.stringify(room.options.map) ||
      previous.options.arenaId !== room.options.arenaId ||
      previous.options.mode !== room.options.mode ||
      previous.options.world !== room.options.world
    ) {
      attract.show(roomArena(room));
    }
    renderRoom();
  }

  function onRefused(reason: Refusal): void {
    session = null;
    endVoices();
    onlineScreen.setBusy(false);
    onlineScreen.setMessage(T.online.refused[reason], 'error');
    if (screen !== 'online' && !matchFlow.active) showScreen('online');
  }

  function onLost(loss: SessionLoss): void {
    session = null;
    endVoices();
    const message = loss === 'unreachable' ? T.online.unreachable : T.online.lost;
    if (matchFlow.online || screen === 'room') {
      if (matchFlow.active) {
        matchFlow.stop();
        audio.playMusic('menu');
      }
      attract.show(selectedArena());
      enterOnline();
    }
    onlineScreen.setBusy(false);
    onlineScreen.setMessage(message, 'error');
  }

  function roomView(): RoomView | null {
    const room = session?.room ?? null;
    const me = session?.peer ?? null;
    if (room === null || me === null) return null;
    return { room, me, arenas: roomArenas(room, room.host === me), worlds: progress.worlds };
  }

  function renderRoom(): void {
    const view = roomView();
    if (view === null) return;
    roomCursor = settleRoomCursor(view, roomCursor);
    roomScreen.render(view, roomCursor);
  }

  function enterRoom(): void {
    showScreen('room');
    // Seats of pads that went away while the match was on are given back, the hints follow the devices.
    syncDevices();
    renderRoom();
  }

  function leaveRoom(): void {
    closeSession();
    attract.show(selectedArena());
    enterOnline();
    onlineScreen.setMessage(T.online.left);
  }

  function dispatchRoom(action: RoomAction): void {
    const view = roomView();
    if (screen !== 'room' || matchFlow.active || view === null || session === null) return;
    const result = reduceRoom(view, roomCursor, action);
    const moved = result.cursor !== roomCursor;
    roomCursor = result.cursor;
    for (const effect of result.effects) {
      if (effect.type === 'sound') {
        audio.play(effect.sound);
      } else if (effect.type === 'send') {
        session.send(effect.message);
      } else {
        leaveRoom();
        return;
      }
    }
    if (moved) renderRoom();
  }

  function copyRoomLink(): void {
    const code = session?.room?.code;
    if (code === undefined) return;
    const failed = (): void => toasts.show(T.online.room.copyFailed, 'online', 'quiet');
    try {
      // Missing where the page is not a secure origin (http on the local network): the link stays on screen.
      navigator.clipboard
        .writeText(inviteUrl(window.location.href, code))
        .then(() => toasts.show(T.online.room.copied, 'online'), failed);
    } catch {
      failed();
    }
  }

  // ───────────────────────────── custom maps ─────────────────────────────

  /** The saved maps changed: they are stored, and the lobby keeps the arena it had selected when it still exists. */
  function setMaps(next: ArenaDef[]): boolean {
    const selected = selectedArena().id;
    maps = next;
    arenaList = [...ARENAS, ...playableMaps(maps)];
    const arenaIndex = Math.max(
      0,
      arenaList.findIndex((arena) => arena.id === selected),
    );
    if (arenaIndex !== lobby.arenaIndex) lobby = { ...lobby, arenaIndex };
    lobbyScreen.render(lobby);
    mapsScreen.setMaps(maps);
    return saveMaps(context.storage, maps);
  }

  function enterMaps(focusId?: string): void {
    mapsScreen.setMaps(maps);
    mapsScreen.reset(focusId);
    showScreen('maps');
  }

  /** "Mappa N" with the first N no saved map is called. */
  function freshMapName(): string {
    const names = new Set(maps.map((map) => map.name));
    let n = maps.length + 1;
    for (let k = 1; k <= maps.length + 1; k++) {
      if (!names.has(T.maps.defaultName(k))) {
        n = k;
        break;
      }
    }
    return T.maps.defaultName(n);
  }

  function createMap(): void {
    if (maps.length >= MAX_SAVED_MAPS) return;
    openEditor(newMap(newMapId(maps), freshMapName()), false);
  }

  function openEditor(map: ArenaDef, stored: boolean): void {
    editor = createEditor(map, stored);
    editorScreen.render(editor);
    showScreen('editor');
    preview(0);
  }

  /** The editor goes away with its screen: the field lets the keyboard go, the preview waits no more. */
  function closeEditor(): void {
    if (editor === null) return;
    editor = null;
    editorScreen.release();
    if (previewTimer !== null) clearTimeout(previewTimer);
    previewTimer = null;
  }

  /** The show behind the editor plays the map being drawn, once it can be played and the drawing pauses. */
  function preview(delay: number): void {
    if (previewTimer !== null) clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      previewTimer = null;
      if (editor === null || screen !== 'editor' || matchFlow.active || mapIssue(editor.map) !== null) return;
      attract.show(editor.map);
    }, delay);
  }

  /** Keeps a map from the editor; false when it is kept only for this session. */
  function storeMap(draft: ArenaDef): ArenaDef {
    const map = finalizeMap(draft) ?? draft;
    const stored = setMaps(putMap(maps, map));
    toasts.show(stored ? T.maps.saved : T.maps.savedForNow, 'star', stored ? 'good' : 'quiet');
    return map;
  }

  function runEditorEffects(effects: readonly EditorEffect[]): void {
    for (const effect of effects) {
      switch (effect.type) {
        case 'sound':
          audio.play(effect.sound);
          break;
        case 'save':
          storeMap(effect.map);
          break;
        case 'play': {
          const map = storeMap(effect.map);
          const arenaIndex = arenaList.findIndex((arena) => arena.id === map.id);
          if (arenaIndex >= 0) lobby = { ...lobby, arenaIndex };
          attract.show(selectedArena());
          enterLobby();
          return;
        }
        case 'remove':
          setMaps(dropMap(maps, effect.id));
          toasts.show(T.maps.removed, 'close', 'quiet');
          attract.show(selectedArena());
          enterMaps();
          return;
        case 'exit': {
          const id = editor?.map.id;
          attract.show(selectedArena());
          enterMaps(id);
          return;
        }
        case 'focusName':
          editorScreen.focusName();
          break;
      }
    }
  }

  function dispatchEditor(action: EditorAction): void {
    const current = editor;
    if (screen !== 'editor' || current === null || matchFlow.active) return;
    const result = reduceEditor(current, action);
    editor = result.state;
    if (result.state !== current) editorScreen.render(result.state);
    if (result.state.map !== current.map) preview(PREVIEW_DELAY_MS);
    runEditorEffects(result.effects);
  }

  // ───────────────────────────── voices ─────────────────────────────

  /** In a room, or in its match: where the microphone means something. */
  const inRoom = (): boolean =>
    session !== null && session.peer !== null && (matchFlow.active ? matchFlow.online : screen === 'room');

  /** V, the button in the room or the pause menu: the microphone goes on, or off. */
  function toggleMic(): void {
    if (!inRoom()) return;
    if (voice.mic !== 'off') {
      voice.setMic(false);
      return;
    }
    const problem = voice.unavailable;
    if (problem !== null) {
      toasts.show(T.voice.problems[problem], 'micOff', 'quiet');
      return;
    }
    voice.setMic(true);
  }

  function onMicChange(mic: MicState, problem: MicProblem | null): void {
    // Leaving the room turns the microphone off without a word.
    if (session === null) return;
    if (problem !== null) {
      toasts.show(T.voice.problems[problem], 'micOff', 'quiet');
    } else if (mic === 'on') {
      audio.play('uiConfirm');
      toasts.show(T.voice.on, 'mic');
    } else if (mic === 'off') {
      audio.play('uiBack');
      toasts.show(T.voice.off, 'micOff', 'quiet');
    }
  }

  function onVoiceFrame(frame: Float32Array): void {
    if (session === null || session.status !== 'open' || session.peer === null) return;
    session.sendVoice(frame);
    voiceTraffic.sent += 1;
  }

  /** The room is left: the microphone goes off and the voices stop. */
  function endVoices(): void {
    micSent = false;
    voice.setMic(false);
    voice.clear();
  }

  function onMicKey(event: Event): void {
    if (!(event instanceof KeyboardEvent) || event.code !== MIC_KEY || !inRoom()) return;
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || isTyping(event.target)) return;
    event.preventDefault();
    toggleMic();
  }

  /** On every frame: the relay hears of the microphone, the screens show who speaks. */
  function syncVoices(): void {
    const current = session;
    const micOn = voice.mic === 'on';
    if (current !== null && current.status === 'open' && current.peer !== null && micOn !== micSent) {
      current.send({ type: 'mic', on: micOn });
      micSent = micOn;
    }
    const view: VoiceView = {
      mic: voice.mic,
      transmitting: voice.transmitting,
      unavailable: voice.unavailable !== null,
      speaking: voice.speaking(),
    };
    const key = `${view.mic}|${view.transmitting}|${view.unavailable}|${[...view.speaking].sort().join(',')}`;
    if (key === shownVoices) return;
    shownVoices = key;
    roomScreen.setVoices(view);
    matchFlow.setVoices(view);
  }

  cleanup.add(voice.onMicChange(onMicChange));
  cleanup.add(voice.onFrame(onVoiceFrame));
  cleanup.listen(window, 'keydown', onMicKey);

  /** The host started: every computer of the room plays the match the relay announced. */
  function startOnlineMatch(current: NetSession): void {
    const { feed } = current;
    // Whatever is left of a match that is over here.
    while (feed.length > 0 && feed.peek()?.type !== 'match') feed.shift();
    if (feed.peek()?.type !== 'match') return;
    matchFlow.startOnline(current);
    if (!matchFlow.active) return;
    attract.stop();
    hideMenus();
  }

  // ───────────────────────────── screen changes ─────────────────────────────

  const currentScreen = (): ScreenId => (matchFlow.active ? matchFlow.screen() : screen);
  /** "VIA!" comes by itself, not from a press: for the guard, the countdown and the play are one screen. */
  const guardedScreen = (): ScreenId => {
    const current = currentScreen();
    return current === 'playing' ? 'countdown' : current;
  };
  /** The screen the players last saw, and since when (performance.now() milliseconds). */
  let shownScreen: ScreenId = guardedScreen();
  // The first screen was not brought up by a press: nothing to guard against.
  let shownSince = -Infinity;

  /** Notices a new screen: called around every action and on every frame (timers change screens too). */
  function noteScreen(): void {
    const current = guardedScreen();
    if (current === shownScreen) return;
    shownScreen = current;
    shownSince = performance.now();
  }

  /** False for a confirm, start or back that comes too soon after the screen changed (see SCREEN_GUARD_SECONDS). */
  function accepts(action: MenuAction): boolean {
    noteScreen();
    return actionAllowed(action, (performance.now() - shownSince) / 1000);
  }

  // A click that lands right after the screen changed is the second half of the click that changed it.
  cleanup.listen(
    ui,
    'click',
    (event) => {
      if (accepts('confirm')) return;
      event.stopPropagation();
      event.preventDefault();
    },
    true,
  );
  cleanup.listen(ui, 'click', noteScreen);

  // ───────────────────────────── input ─────────────────────────────

  function onMenuAction(action: MenuAction, device: DeviceId): void {
    if (isGamepadDevice(device)) onPadGesture();
    if (!accepts(action)) return;
    routeMenuAction(action, device);
    noteScreen();
  }

  function routeMenuAction(action: MenuAction, device: DeviceId): void {
    if (onSettingsClosed !== null) {
      settingsScreen.handle(action);
    } else if (matchFlow.active) {
      matchFlow.handle(action, device);
    } else if (screen === 'title') {
      if (action !== 'back') leaveTitle();
    } else if (screen === 'menu') {
      menu.handle(action);
    } else if (screen === 'lobby') {
      dispatchLobby({ type: 'menu', action, device });
    } else if (screen === 'online') {
      onlineScreen.handle(action);
    } else if (screen === 'room') {
      dispatchRoom({ type: 'menu', action, device });
    } else if (screen === 'maps') {
      mapsScreen.handle(action);
    } else if (screen === 'editor') {
      dispatchEditor({ type: 'menu', action });
    } else if (screen === 'howto') {
      howto.handle(action);
    }
  }

  /**
   * "Press any key" on the title, for the keys the input manager has no use for. The others have
   * already been handled as actions by the time this listener - the last one on the window - runs.
   */
  function onAnyKey(event: Event): void {
    if (screen !== 'title' || matchFlow.active || !(event instanceof KeyboardEvent)) return;
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || NOT_ANY_KEY.test(event.key)) return;
    if (!accepts('confirm')) return;
    leaveTitle();
    noteScreen();
  }

  /** The same for the pad buttons that mean nothing in menus (Y, the shoulders, the triggers…). */
  function onOtherPadButton(): void {
    onPadGesture();
    if (screen !== 'title' || matchFlow.active || !accepts('confirm')) return;
    leaveTitle();
    noteScreen();
  }

  cleanup.add(input.onMenuAction(onMenuAction));
  cleanup.add(input.onOtherPadButton(onOtherPadButton));
  cleanup.listen(window, 'keydown', onAnyKey);
  cleanup.add(input.onDevicesChanged(syncDevices));
  // Nobody is looking at the round any more: the tab went to the background, or the window lost
  // the focus (keys no longer reach the page). A round result left on screen must not roll on
  // into a round that nobody plays.
  cleanup.listen(document, 'visibilitychange', () => matchFlow.setPageAway(document.hidden));
  cleanup.listen(window, 'blur', () => matchFlow.setPageAway(true));
  cleanup.listen(window, 'focus', () => matchFlow.setPageAway(false));

  // ───────────────────────────── main loop ─────────────────────────────

  let frameRequest = 0;
  let lastFrame = performance.now();
  let brokenFrames = 0;

  function frame(now: number): void {
    if (brokenFrames >= MAX_BROKEN_FRAMES) {
      context.onFatal(errors.list().at(-1) ?? '');
      return;
    }
    frameRequest = requestAnimationFrame(frame);
    // Stays counted when the frame throws: the error itself goes to the console and to the error log.
    brokenFrames += 1;
    const dt = frameSeconds(now, lastFrame);
    lastFrame = now;
    noteScreen();
    input.poll();
    if (session !== null) {
      session.update();
      if (!matchFlow.active) startOnlineMatch(session);
    }
    syncVoices();
    const alpha = matchFlow.active ? matchFlow.update(dt) : attract.update(dt);
    noteScreen();
    renderer.render(alpha, matchFlow.paused ? 0 : dt);
    brokenFrames = 0;
  }

  syncDevices();
  showScreen('title');
  audio.playMusic('menu');
  attract.show(selectedArena());
  frameRequest = requestAnimationFrame(frame);
  cleanup.add(() => cancelAnimationFrame(frameRequest));

  return {
    getScreen: () => (matchFlow.active ? matchFlow.screen() : screen),
    getState: () => matchFlow.state(),
    getScores: () => matchFlow.scores(),
    startMatch: beginMatch,
    fastForward: (seconds) => matchFlow.fastForward(seconds),
    getErrors: () => errors.list(),
    getOnline: () =>
      session === null
        ? null
        : {
            status: session.status,
            peer: session.peer,
            room: session.room,
            ping: session.ping,
            voice: {
              mic: voice.mic,
              transmitting: voice.transmitting,
              speaking: [...voice.speaking()].sort(),
              ...voiceTraffic,
            },
          },
  };
}
