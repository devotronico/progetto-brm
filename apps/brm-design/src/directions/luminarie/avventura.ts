import { worldPicture } from '../../shared/screens';
import './avventura.css';
import { frameAll, mountCommon, mountRoute, ownColors } from './comune';

mountRoute(worldPicture);
frameAll('.world__shot', 'portal', (shot) => ownColors(shot, '--enemy'));
frameAll('.enemy__shot', 'arch', (shot) => ownColors(shot, '--enemy'));
mountCommon();
