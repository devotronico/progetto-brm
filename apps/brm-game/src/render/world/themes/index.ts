import type { ThemeId } from '../../../sim/types';
import type { KitEnv, ThemeKit } from '../themeKit';
import { createAstronaveKit } from './astronave';
import { createCastelloKit } from './castello';
import { createCimiteroKit } from './cimitero';
import { createDesertoKit } from './deserto';
import { createFiabaKit } from './fiaba';
import { createGiardinoKit } from './giardino';
import { createLaboratorioKit } from './laboratorio';
import { createMoloKit } from './molo';
import { createMinieraKit } from './miniera';
import { createMontagnaKit } from './montagna';
import { createNapoliKit } from './napoli';
import { createPiazzaKit } from './piazza';
import { createTettiKit } from './tetti';
import { createVillaKit } from './villa';

const FACTORIES: Readonly<Record<ThemeId, (env: KitEnv) => ThemeKit>> = {
  piazza: createPiazzaKit,
  giardino: createGiardinoKit,
  molo: createMoloKit,
  tetti: createTettiKit,
  // The ten worlds of the adventure.
  cimitero: createCimiteroKit,
  villa: createVillaKit,
  napoli: createNapoliKit,
  fiaba: createFiabaKit,
  montagna: createMontagnaKit,
  miniera: createMinieraKit,
  deserto: createDesertoKit,
  astronave: createAstronaveKit,
  castello: createCastelloKit,
  laboratorio: createLaboratorioKit,
};

/** Builds the kit of a theme. Kits are expensive (textures, models): build each one once and keep it. */
export function createThemeKit(id: ThemeId, env: KitEnv): ThemeKit {
  return FACTORIES[id](env);
}
