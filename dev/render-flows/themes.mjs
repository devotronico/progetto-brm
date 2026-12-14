/** A fresh arena of every theme, as the round starts. */
import { open, run, snap } from './lib.mjs';

const THEMES = ['piazza', 'giardino', 'molo', 'tetti'];

export default async function (ctx) {
  for (const theme of THEMES) {
    await open(ctx, `theme=${theme}&seed=11`);
    await run(ctx, (s) => s.settle(0.6));
    await snap(ctx, theme);
  }
}
