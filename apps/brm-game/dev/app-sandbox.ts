/**
 * The app shell on development fakes: a 2D canvas renderer and a silent audio
 * manager that logs its calls; real input, real voice chat and real bots (each
 * one noted on window.__botLog).
 *
 *   dev/app-sandbox.html?debug=1                 the debug hook (window.__mc), as in the real page
 *   …?fail=renderer | fail=audio | fail=voice    the factory throws, to see how the app copes
 *   …?renderer=real | audio=real                 swap a fake for the real module
 */
import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/titan-one/400.css';
import '../src/app/styles/index.css';

import { startApp, type AppModules } from '../src/app';
import { createInputManager } from '../src/input';
import { createBot } from '../src/sim/bot';
import { createVoiceChat } from '../src/voice';
import { createCanvasRenderer } from './fakes/canvasRenderer';
import { createLogAudio } from './fakes/logAudio';

const params = new URLSearchParams(window.location.search);
const failing = params.get('fail');

function broken(what: string): () => never {
  return () => {
    throw new Error(`${what} non disponibile (errore simulato)`);
  };
}

const createRenderer: AppModules['createRenderer'] =
  failing === 'renderer'
    ? broken('WebGL')
    : params.get('renderer') === 'real'
      ? (await import('../src/render')).createRenderer
      : createCanvasRenderer;

const createAudioManager: AppModules['createAudioManager'] =
  failing === 'audio'
    ? broken('AudioContext')
    : params.get('audio') === 'real'
      ? (await import('../src/audio')).createAudioManager
      : createLogAudio;

const createVoice: AppModules['createVoiceChat'] = failing === 'voice' ? broken('Chat vocale') : createVoiceChat;

declare global {
  interface Window {
    /** Every CPU controller the app asked for: which player, how strong. */
    __botLog?: { index: number; difficulty: string }[];
  }
}

/** The real bots, with a note of each one created (the attract round's too). */
const loggedBot: AppModules['createBot'] = (index, difficulty, seed) => {
  (window.__botLog ??= []).push({ index, difficulty });
  return createBot(index, difficulty, seed);
};

const root = document.getElementById('app');
if (root === null) throw new Error('Missing #app element');

startApp(root, {
  createRenderer,
  createInputManager,
  createAudioManager,
  createVoiceChat: createVoice,
  createBot: loggedBot,
});
