/**
 * Entry of the players' page (giocatori.html): who plays, with which keys, and how to play
 * online. The example lobby and room, and the drawn keyboard.
 */
import { mountCommon } from './common';
import { mountKeyboard } from './players/keyboard';
import { decorateIcons } from './ui/decorate';
import './styles/players.css';
import './styles/online.css';

decorateIcons(document);

const keys = document.querySelector<HTMLElement>('.keys');
if (keys) mountKeyboard(keys);

mountCommon();
