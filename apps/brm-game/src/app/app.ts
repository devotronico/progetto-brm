/**
 * The running application: the screens around the 3D view, the routing of every
 * navigation action, and the main loop that drives input, simulation, renderer
 * and audio. This is the only place where the modules meet.
 */
import {
  GAMEPAD_DEVICES,
  type AudioManager,
  type DebugApi,
  type DeviceId,
  type DeviceInfo,
  type GameRenderer,
  type InputManager,
  type MatchSettings,
  type MenuAction,
  type ScreenId,
} from '../contracts';
import { ARENAS } from '../sim/arenas';
import type { ArenaDef } from '../sim/types';
import { createAttract } from './attract';
import type { ErrorLog } from './errors';
import {
  buildMatchSettings,
  createLobby,
  reduceLobby,
  type LobbyAction,
  type LobbyEffect,
  type LobbyResult,
} from './lobby';
import { createMatchFlow, type MatchExit } from './matchFlow';
import type { BotFactory } from './round';
import { audioVolumes, saveSettings, type Settings, type SettingsStorage } from './settings';
import { T } from './strings';
import { actionAllowed, frameSeconds } from './timing';
import { h, setVisible } from './ui/dom';
import type { UiFeedback } from './ui/focusGroup';
import { createHowtoScreen } from './ui/howtoScreen';
import { controlRows, joinDevices } from './ui/keyHints';
import { createLobbyScreen } from './ui/lobbyScreen';
import { createMenuScreen } from './ui/menuScreen';
import { createSettingsScreen } from './ui/settingsScreen';
import { createTitleScreen } from './ui/titleScreen';
import { createToasts } from './ui/toasts';

export interface AppContext {
  /** The interface is built inside this element, which lies over the 3D view. */
  readonly ui: HTMLElement;
  readonly renderer: GameRenderer;
  readonly audio: AudioManager;
  readonly createInputManager: () => InputManager;
  readonly createBot: BotFactory;
  readonly errors: ErrorLog;
  readonly storage: SettingsStorage | null;
  readonly settings: Settings;
  /** Frames keep failing: the loop has stopped and the app must be replaced by an error panel. */
  onFatal(message: string): void;
}

export interface RunningApp {
  readonly debug: DebugApi;
  dispose(): void;
}

type MenuScreenId = Extract<ScreenId, 'title' | 'menu' | 'lobby' | 'howto' | 'settings'>;

/** After this many frames in a row that threw, the game gives up instead of limping on. */
const MAX_BROKEN_FRAMES = 3;

const isGamepad = (device: DeviceId): boolean => (GAMEPAD_DEVICES as readonly DeviceId[]).includes(device);

/** Keys that must not count as "any key" on the title: they belong to the browser, or mean "back". */
const NOT_ANY_KEY = /^(Escape|Backspace|Tab|Shift|Control|Alt|AltGraph|Meta|CapsLock|ContextMenu|F\d+)$/;

/** Everything the app hooks into, undone in reverse order - at dispose time, or when start-up fails half-way. */
interface Cleanup {
  add(undo: () => void): void;
  listen(target: EventTarget, type: string, listener: (event: Event) => void, capture?: boolean): void;
  run(): void;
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
  const { ui, renderer, audio, errors } = context;
  let settings = context.settings;
  audio.setVolumes(audioVolumes(settings));

  // ───────────────────────────── first gesture ─────────────────────────────

  // Browsers only let sound start from a real gesture. These listeners are added before the input
  // manager's own, so the audio is already unlocked when the first key press makes its sound.
  let domGestureSeen = false;
  let padGestureSeen = false;
  function onDomGesture(): void {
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
  let lobby = createLobby();
  /** Set while the settings are open: what to do when they are dismissed. */
  let onSettingsClosed: (() => void) | null = null;

  const title = createTitleScreen(() => leaveTitle());
  const menu = createMenuScreen({
    feedback,
    onPlay: () => enterLobby(),
    onHowto: () => showScreen('howto'),
    onSettings: () => {
      showScreen('settings');
      openSettings(() => showScreen('menu'));
    },
    onBack: () => showScreen('title'),
  });
  const lobbyScreen = createLobbyScreen({
    arenas: ARENAS,
    dispatch: (action) => dispatchLobby(action),
    describeDevice: (device) => input.getDevice(device),
  });
  const howto = createHowtoScreen({ feedback, onBack: () => showScreen('menu') });
  const settingsScreen = createSettingsScreen({
    feedback,
    onChange: applySettings,
    onToggleFullscreen: toggleFullscreen,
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
  const menuLayer = h('div', { class: 'mc-layer' }, title.el, menu.el, lobbyScreen.el, howto.el);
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
    onExit: enterMenus,
  });
  cleanup.add(() => matchFlow.dispose());

  const selectedArena = (): ArenaDef => ARENAS[lobby.arenaIndex] ?? ARENAS[0]!;

  function showScreen(next: MenuScreenId): void {
    screen = next;
    setVisible(title.el, next === 'title');
    setVisible(menu.el, next === 'menu');
    setVisible(lobbyScreen.el, next === 'lobby');
    setVisible(howto.el, next === 'howto');
    // The lobby explains how to join along its bottom edge, the controllers last: notices go to the top there.
    toasts.el.classList.toggle('mc-toasts--top', next === 'lobby');
  }

  function hideMenus(): void {
    for (const el of [title.el, menu.el, lobbyScreen.el, howto.el, settingsScreen.el]) setVisible(el, false);
    toasts.el.classList.remove('mc-toasts--top');
    onSettingsClosed = null;
  }

  function leaveTitle(): void {
    feedback.confirm();
    menu.reset();
    showScreen('menu');
  }

  function enterLobby(): void {
    syncDevices();
    showScreen('lobby');
  }

  /** Back from a match: the show behind the menus starts again. */
  function enterMenus(target: MatchExit): void {
    audio.playMusic('menu');
    attract.show(selectedArena());
    if (target === 'lobby') enterLobby();
    else showScreen('menu');
  }

  function beginMatch(matchSettings: MatchSettings, seed?: number): void {
    // Throws on invalid settings before anything on screen has changed.
    matchFlow.start(matchSettings, seed);
    attract.stop();
    hideMenus();
  }

  // ───────────────────────────── settings ─────────────────────────────

  function applySettings(next: Settings): void {
    settings = next;
    audio.setVolumes(audioVolumes(next));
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
        beginMatch(buildMatchSettings(lobby, ARENAS));
      }
    }
  }

  function applyLobby(result: LobbyResult, audible: boolean): void {
    const previous = lobby;
    lobby = result.state;
    if (lobby !== previous) {
      lobbyScreen.render(lobby);
      // The show behind the lobby is the preview of the selected arena.
      if (lobby.arenaIndex !== previous.arenaIndex && !matchFlow.active) attract.show(selectedArena());
    }
    if (audible) runLobbyEffects(result.effects);
  }

  function dispatchLobby(action: LobbyAction): void {
    if (screen !== 'lobby' || matchFlow.active) return;
    applyLobby(reduceLobby(lobby, action, ARENAS.length), true);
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
    announcePads(devices);
    const connected = devices.map((device) => device.id);
    applyLobby(
      reduceLobby(lobby, { type: 'syncDevices', connected }, ARENAS.length),
      screen === 'lobby' && !matchFlow.active,
    );
    lobbyScreen.render(lobby);
    matchFlow.syncDevices();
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
    if (isGamepad(device)) onPadGesture();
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
  };
}
