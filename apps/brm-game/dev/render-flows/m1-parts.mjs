/** Milestone 1 check: every kind of object, close up in a small arena. */
import { open, run, snap } from './lib.mjs';

export default async function (ctx) {
  await open(ctx, 'size=9x7&driver=0&round=0');
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 7, 5);
      t.player(0, { x: 1, y: 1, facing: 2 });
      t.player(1, { x: 3, y: 1, facing: 2 });
      t.player(2, { x: 5, y: 1, facing: 2 });
      t.player(3, { x: 7, y: 1, facing: 2 });
      t.crate(1, 3);
      t.crate(3, 3);
      t.bomb(0, 2, 3, { timer: 120 });
      t.bomb(1, 5, 3, { timer: 60, pierce: true });
      t.bomb(2, 7, 3, { timer: 12 });
      ['bomb', 'range', 'speed', 'kick', 'pierce', 'shield'].forEach((kind, i) => t.pickup(kind, 1 + i, 5));
    });
    s.settle(0.5);
  });
  await snap(ctx, 'parts');

  // The same cast seen from behind and from the side.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.player(0, { facing: 0 });
      t.player(1, { facing: 1 });
      t.player(2, { facing: 3 });
      t.player(3, { facing: 0 });
    });
    s.settle(0.5);
  });
  await snap(ctx, 'parts-turned');

  // A blast: both charges on the left go off.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      state.bombs.length = 0;
      for (const p of state.players) p.activeBombs = 0;
      t.bomb(0, 3, 4, { timer: 3, range: 3 });
      t.bomb(3, 6, 2, { timer: 8, range: 2 });
    });
    s.play(0.2);
  });
  await snap(ctx, 'blast');
  await run(ctx, (s) => s.play(0.2));
  await snap(ctx, 'blast-late');
  await run(ctx, (s) => s.play(0.4));
  await snap(ctx, 'blast-after');
}
