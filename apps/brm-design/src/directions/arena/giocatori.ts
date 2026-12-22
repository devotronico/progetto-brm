import { mountKeyboard } from 'brm-web/src/players/keyboard';
import { decorateIcons } from 'brm-web/src/ui/decorate';
import { decorateSeats } from '../../shared/seats';
import { mountCommon } from './comune';
import './giocatori.css';

decorateSeats(document);
decorateIcons(document);
const keys = document.querySelector<HTMLElement>('.keys');
if (keys) mountKeyboard(keys);
mountCommon();
