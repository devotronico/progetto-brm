import { mountArenas } from 'brm-web/src/arenas/tabs';
import { decoratePickups } from 'brm-web/src/ui/decorate';
import { mountPractice } from '../../shared/practice';
import { mountCommon } from './comune';
import './home.css';
import { mountPath } from './percorso';

mountPractice();
decoratePickups(document);
const arenas = document.querySelector<HTMLElement>('[data-arenas]');
if (arenas) mountArenas(arenas);
mountPath();
mountCommon();
