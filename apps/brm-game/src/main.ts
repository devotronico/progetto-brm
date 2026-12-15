import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/titan-one/400.css';
import './app/styles/index.css';

import { startApp } from './app';
import { createAudioManager } from './audio';
import { createInputManager } from './input';
import { createRenderer } from './render';
import { createBot } from './sim/bot';
import { createVoiceChat } from './voice';

const root = document.getElementById('app');
if (root === null) throw new Error('Missing #app element');

startApp(root, { createRenderer, createInputManager, createAudioManager, createVoiceChat, createBot });
