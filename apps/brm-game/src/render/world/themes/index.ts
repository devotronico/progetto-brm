import type { ThemeId } from '../../../sim/types';
import type { KitEnv, ThemeKit } from '../themeKit';
import { createAstronaveKit } from './astronave';
import { createCimiteroKit } from './cimitero';
import { createDesertoKit } from './deserto';
import { createFiabaKit } from './fiaba';
import { createGiardinoKit } from './giardino';
import { createLaboratorioKit } from './laboratorio';
import { createMoloKit } from './molo';
import { createPiazzaKit } from './piazza';
import { createTettiKit } from './tetti';

const FACTORIES: Readonly<Record<ThemeId, (env: KitEnv) => ThemeKit>> = {
  piazza: createPiazzaKit,
  giardino: createGiardinoKit,
  molo: createMoloKit,
  tetti: createTettiKit,
  // The five worlds of the adventure.
  cimitero: createCimiteroKit,
  fiaba: createFiabaKit,
  deserto: createDesertoKit,
  astronave: createAstronaveKit,
  laboratorio: createLaboratorioKit,
};

/** Builds the kit of a theme. Kits are expensive (textures, models): build each one once and keep it. */
export function createThemeKit(id: ThemeId, env: KitEnv): ThemeKit {
  return FACTORIES[id](env);
}
