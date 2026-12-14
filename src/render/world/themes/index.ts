import type { ThemeId } from '../../../sim/types';
import type { KitEnv, ThemeKit } from '../themeKit';
import { createGiardinoKit } from './giardino';
import { createMoloKit } from './molo';
import { createPiazzaKit } from './piazza';
import { createTettiKit } from './tetti';

const FACTORIES: Readonly<Record<ThemeId, (env: KitEnv) => ThemeKit>> = {
  piazza: createPiazzaKit,
  giardino: createGiardinoKit,
  molo: createMoloKit,
  tetti: createTettiKit,
};

/** Builds the kit of a theme. Kits are expensive (textures, models): build each one once and keep it. */
export function createThemeKit(id: ThemeId, env: KitEnv): ThemeKit {
  return FACTORIES[id](env);
}
