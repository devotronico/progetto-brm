/**
 * Entry of the players' page (giocatori.html): who plays, with which keys, and how to play
 * online. The same design system as the home page, its bar, the example lobby and room, and
 * the drawn keyboard.
 */
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/titan-one/400.css';
import './tokens.css';
import './base.css';
import './hero.css';
import './page-head.css';
import './players.css';
import './online.css';
import './closing.css';

import { mountKeyboard } from 'brm-web/src/players/keyboard';
import { decorateIcons } from 'brm-web/src/ui/decorate';
import { decorateSeats } from '../../shared/seats';

decorateSeats(document);
decorateIcons(document);

const keys = document.querySelector<HTMLElement>('.keys');
if (keys) mountKeyboard(keys);
