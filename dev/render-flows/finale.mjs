/** Sudden death (warning, collapse, a fall), the two endings and the attract camera. */
import { open, run, snap } from './lib.mjs';

export default async function (ctx) {
  // Sudden death starts one second in; nobody moves, so the corner players go down with the first ring.
  await open(ctx, 'driver=0&round=1&seed=9');
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.bomb(0, 1, 3, { timer: 400 });
      t.pickup('speed', 3, 1);
      t.pickup('kick', 1, 5);
      t.player(1, { x: 7, y: 5 });
      t.player(3, { x: 6, y: 7 });
    });
    s.play(1.6);
  });
  await snap(ctx, 'warning-early');
  await run(ctx, (s) => s.play(2.2));
  await snap(ctx, 'warning-late');
  await run(ctx, (s) => s.play(0.45));
  await snap(ctx, 'collapse-1');
  await run(ctx, (s) => s.play(0.3));
  await snap(ctx, 'collapse-2');
  await run(ctx, (s) => s.play(0.4));
  await snap(ctx, 'collapse-3');
  await run(ctx, (s) => s.play(1.6));
  await snap(ctx, 'collapse-after');
  await run(ctx, (s) => s.play(8.2));
  await snap(ctx, 'second-ring');

  // A winner: yellow is the last one standing.
  await open(ctx, 'driver=0&round=0&seed=3');
  await run(ctx, (s) => {
    s.play(0.5);
    s.stage((state, t) => {
      t.clear(5, 4, 9, 8);
      t.player(2, { x: 7, y: 6, facing: 2 });
      for (const i of [0, 1, 3]) t.player(i, { alive: false, deathTick: state.tick, deathCause: 'blast' });
      state.phase = 'over';
      state.winner = 2;
      state.tick = 900;
    });
    s.renderer.celebrate(2);
    s.settle(1.2);
  });
  await snap(ctx, 'celebrate-winner-1');
  await run(ctx, (s) => s.settle(1.6));
  await snap(ctx, 'celebrate-winner-2');
  await run(ctx, (s) => s.settle(0.33));
  await snap(ctx, 'celebrate-winner-3');

  // A draw: nobody left, the view stays wide and subdued.
  await open(ctx, 'driver=0&round=0&seed=3');
  await run(ctx, (s) => {
    s.play(0.5);
    s.stage((state, t) => {
      for (const i of [0, 1, 2, 3]) t.player(i, { alive: false, deathTick: state.tick, deathCause: 'blast' });
      state.phase = 'over';
      state.tick = 900;
    });
    s.renderer.celebrate(null);
    s.settle(2.5);
  });
  await snap(ctx, 'celebrate-draw');

  // The attract camera on a round in progress.
  await open(ctx, 'camera=attract&seed=8&arena=1');
  await run(ctx, (s) => s.play(6));
  await snap(ctx, 'attract-1');
  await run(ctx, (s) => s.play(9));
  await snap(ctx, 'attract-2');
  await run(ctx, (s) => {
    s.renderer.setCameraMode('game');
    s.play(0.7);
  });
  await snap(ctx, 'attract-to-game');
}
