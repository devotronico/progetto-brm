/**
 * The ten worlds of the adventure: a fresh map of the adventure's size (21 x 17)
 * of every theme as the round starts, then the same from the circling attract
 * camera, which shows the surroundings, the sky and the land far below.
 *
 * Optional: ADVENTURE_THEMES=montagna,fiaba limits the themes.
 */
import { open, run, snap } from './lib.mjs';

const ALL = [
  'cimitero',
  'villa',
  'napoli',
  'fiaba',
  'montagna',
  'miniera',
  'deserto',
  'astronave',
  'castello',
  'laboratorio',
];
const THEMES = process.env.ADVENTURE_THEMES?.split(',') ?? ALL;

export default async function (ctx) {
  for (const theme of THEMES) {
    await open(ctx, `theme=${theme}&seed=11&size=21x17`);
    await run(ctx, (s) => s.settle(0.6));
    await snap(ctx, theme);
  }
  for (const theme of THEMES) {
    await open(ctx, `theme=${theme}&seed=11&camera=attract`);
    await run(ctx, (s) => s.settle(4));
    await snap(ctx, `${theme}-attract`);
  }
}
