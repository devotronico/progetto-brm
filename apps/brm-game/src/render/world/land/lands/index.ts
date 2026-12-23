import type { ThemeId } from '../../../../sim/types';
import type { Land } from '../types';
import { ASTRONAVE } from './astronave';
import { CASTELLO } from './castello';
import { CIMITERO } from './cimitero';
import { DESERTO } from './deserto';
import { FIABA } from './fiaba';
import { GIARDINO } from './giardino';
import { LABORATORIO } from './laboratorio';
import { MINIERA } from './miniera';
import { MOLO } from './molo';
import { MONTAGNA } from './montagna';
import { NAPOLI } from './napoli';
import { PIAZZA } from './piazza';
import { TETTI } from './tetti';
import { VILLA } from './villa';

/** The land of every theme. */
export const LANDS: Readonly<Record<ThemeId, Land>> = {
  piazza: PIAZZA,
  giardino: GIARDINO,
  molo: MOLO,
  tetti: TETTI,
  cimitero: CIMITERO,
  villa: VILLA,
  napoli: NAPOLI,
  fiaba: FIABA,
  montagna: MONTAGNA,
  miniera: MINIERA,
  deserto: DESERTO,
  astronave: ASTRONAVE,
  castello: CASTELLO,
  laboratorio: LABORATORIO,
};
