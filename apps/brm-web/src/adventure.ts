/**
 * Entry of the adventure page (avventura.html): the path of the nine worlds under the name,
 * then the sections of the adventure, which need no script.
 */
import { mountPath } from './adventure/path';
import { mountCommon } from './common';
import './styles/route.css';
import './styles/adventure.css';
import './styles/enemies.css';

mountPath();
mountCommon();
