/**
 * Entry of the application shell. The modules arrive by injection, so the same
 * app runs on the real renderer / audio (src/main.ts) and on the development
 * fakes (dev/app-sandbox.ts).
 */
import type {
  AudioManager,
  BotController,
  BotDifficulty,
  DebugApi,
  GameRenderer,
  InputManager,
  RendererOptions,
  VoiceChat,
} from '../contracts';
import { relayUrl } from '../net/protocol';
import type { SocketFactory } from '../net/session';
import { createApp, type RunningApp } from './app';
import { createErrorLog, describeError } from './errors';
import { loadSettings, type SettingsStorage } from './settings';
import { createSilentAudio, shieldAudio } from './silentAudio';
import { createSilentVoice, shieldVoice } from './silentVoice';
import { h } from './ui/dom';
import { createErrorPanel, type FailureKind } from './ui/errorPanel';

/** The factories of the other modules, with the signatures of the real ones. */
export interface AppModules {
  createRenderer(container: HTMLElement, options?: RendererOptions): GameRenderer;
  createInputManager(): InputManager;
  createAudioManager(): AudioManager;
  createVoiceChat(): VoiceChat;
  createBot(playerIndex: number, difficulty: BotDifficulty, seed: number): BotController;
  /** Connections to the relay of online play; the browser's WebSocket when left out. */
  socketFactory?: SocketFactory;
}

export interface AppHandle {
  /** Stops the game and releases everything it created. */
  dispose(): void;
}

/** localStorage, or null where the browser denies it (some private modes, sandboxed frames). */
function browserStorage(): SettingsStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The audio manager, or silence: sound failing - at creation or at any later call - never stops the game. */
function createAudio(modules: AppModules): AudioManager {
  let audio: AudioManager;
  try {
    audio = modules.createAudioManager();
  } catch (error) {
    console.warn(`[miccia-corta] audio unavailable, playing without sound: ${describeError(error)}`);
    return createSilentAudio();
  }
  return shieldAudio(audio, (error) =>
    console.warn(`[miccia-corta] audio failed, playing on without sound: ${describeError(error)}`),
  );
}

/** The voice chat, or none: voices failing - at creation or at any later call - never stop the game. */
function createVoice(modules: AppModules): VoiceChat {
  let voice: VoiceChat;
  try {
    voice = modules.createVoiceChat();
  } catch (error) {
    console.warn(`[miccia-corta] voice chat unavailable: ${describeError(error)}`);
    return createSilentVoice();
  }
  return shieldVoice(voice, (error) =>
    console.warn(`[miccia-corta] voice chat failed, playing on without it: ${describeError(error)}`),
  );
}

/** The debug hook of an app that could not start: nothing to drive, but the reason is there to read. */
function inertDebugApi(getErrors: () => string[]): DebugApi {
  return {
    getScreen: () => 'title',
    getState: () => null,
    getScores: () => null,
    startMatch: () => {
      throw new Error('The game is not running');
    },
    fastForward: () => 0,
    getErrors,
    getOnline: () => null,
  };
}

/**
 * Builds the game inside `root` and starts it. Without a renderer there is no
 * game: a full-screen panel explains what went wrong. Without audio the game
 * simply stays silent.
 */
export function startApp(root: HTMLElement, modules: AppModules): AppHandle {
  const debug = new URLSearchParams(window.location.search).get('debug') === '1';
  const errors = createErrorLog(window);
  const stage = h('div', { class: 'mc-stage' });
  const ui = h('div', { class: 'mc-ui' });
  root.classList.add('mc-root');
  root.replaceChildren(stage, ui);

  let renderer: GameRenderer | null = null;
  let audio: AudioManager | null = null;
  let voice: VoiceChat | null = null;
  let app: RunningApp | null = null;

  function release(): void {
    app?.dispose();
    voice?.dispose();
    audio?.dispose();
    renderer?.dispose();
    app = null;
    voice = null;
    audio = null;
    renderer = null;
  }

  /** Replaces whatever is on screen with the error panel. */
  function fail(kind: FailureKind, message: string): void {
    release();
    root.replaceChildren(createErrorPanel(kind, message, () => window.location.reload()));
    if (debug) window.__mc = inertDebugApi(() => errors.list());
  }

  const storage = browserStorage();
  const settings = loadSettings(storage);

  try {
    renderer = modules.createRenderer(stage, { quality: settings.quality, screenShake: settings.screenShake });
  } catch (error) {
    errors.report(error);
    fail('renderer', describeError(error));
  }

  if (renderer !== null) {
    try {
      audio = createAudio(modules);
      voice = createVoice(modules);
      app = createApp({
        ui,
        renderer,
        audio,
        voice,
        createInputManager: modules.createInputManager,
        createBot: modules.createBot,
        errors,
        storage,
        settings,
        // Next to the page, unless the build names a relay elsewhere (VITE_NET_URL).
        relayUrl: relayUrl(window.location.href, import.meta.env.VITE_NET_URL),
        socketFactory: modules.socketFactory,
        onFatal: (message) => fail('runtime', message),
      });
      if (debug) window.__mc = app.debug;
    } catch (error) {
      errors.report(error);
      fail('runtime', describeError(error));
    }
  }

  return {
    dispose(): void {
      release();
      errors.dispose();
      root.replaceChildren();
      root.classList.remove('mc-root');
      if (debug) delete window.__mc;
    },
  };
}
