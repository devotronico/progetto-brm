/** The real simulation with the random driver: a few moments of an unattended round, up to sudden death. */
import { open, run, snap } from './lib.mjs';

export default async function (ctx) {
  await open(ctx, 'round=14&seed=5');
  for (const [name, seconds] of [
    ['04s', 4],
    ['08s', 4],
    ['12s', 4],
    ['16s', 4],
    ['19s', 3],
    ['23s', 4],
    ['30s', 7],
  ]) {
    const info = await run(
      ctx,
      (s, t) => {
        s.play(t);
        return {
          tick: s.state.tick,
          phase: s.state.phase,
          alive: s.state.players.filter((p) => p.alive).length,
          ring: s.state.ring,
        };
      },
      seconds,
    );
    ctx.log(`${name}: ${JSON.stringify(info)}`);
    await snap(ctx, name);
  }
}
