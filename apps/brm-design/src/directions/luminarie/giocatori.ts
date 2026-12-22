import { mountKeyboard } from 'brm-web/src/players/keyboard';
import { decorateIcons } from 'brm-web/src/ui/decorate';
import { decorateSeats } from '../../shared/seats';
import { frameAll, mountCommon, ownColors } from './comune';
import './giocatori.css';

decorateSeats(document);
decorateIcons(document);
const keys = document.querySelector<HTMLElement>('.keys');
if (keys) mountKeyboard(keys);
frameAll('.seats .seat:not(.seat--free)', 'portal', (seat) => ownColors(seat, '--seat'));
frameAll('.room', 'rect');
frameAll('.voice__badge', 'ring');
mountCommon();
