import { onceInView } from '../../shared/view';
import './avventura.css';
import { mountCommon } from './comune';
import { register } from './registro';

mountCommon();
onceInView(document.querySelectorAll('.world__shot, .enemy__shot'), (shot) => register(shot as HTMLElement));
