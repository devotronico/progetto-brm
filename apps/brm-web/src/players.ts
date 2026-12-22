/**
 * Entry of the players' page (giocatori.html): who plays, with which keys, and how to play
 * online. The same design system as the home page, its bar, the example lobby and room, and
 * the drawn keyboard.
 */
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/titan-one/400.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/hero.css';
import './styles/page-head.css';
import './styles/players.css';
import './styles/online.css';
import './styles/closing.css';

import { mountKeyboard } from './players/keyboard';
import { mountBar } from './ui/bar';
import { decorateIcons, decorateSeats } from './ui/decorate';

const bar = document.querySelector<HTMLElement>('[data-bar]');
const cta = document.querySelector<HTMLElement>('[data-hero-cta]');
if (bar && cta) mountBar(bar, cta);

decorateSeats(document);
decorateIcons(document);

const keys = document.querySelector<HTMLElement>('.keys');
if (keys) mountKeyboard(keys);
