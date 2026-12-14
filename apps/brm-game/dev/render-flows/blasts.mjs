/** Blasts: full size, a chain, a pierce blast through crates, a death, and what is left afterwards. */
import { open, run, snap } from './lib.mjs';

export default async function (ctx) {
  await open(ctx, 'size=13x9&driver=0&round=0');

  // One big blast in the open, from the first frame to the smoke.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 11, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 11, y: 1 });
      t.player(2, { x: 1, y: 7 });
      t.player(3, { x: 11, y: 7 });
      t.crate(3, 3);
      t.crate(9, 5, 'speed');
      t.bomb(1, 5, 3, { timer: 2, range: 5 });
      state.tick = 400;
    });
    s.play(0.05);
  });
  await snap(ctx, 'blast-first-frame');
  await run(ctx, (s) => s.play(0.15));
  await snap(ctx, 'blast-full');
  await run(ctx, (s) => s.play(0.25));
  await snap(ctx, 'blast-ending');
  await run(ctx, (s) => s.play(0.2));
  await snap(ctx, 'blast-smoke');

  // A chain of three charges of different owners.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 11, 7);
      t.bomb(0, 3, 1, { timer: 2, range: 3 });
      t.bomb(2, 5, 1, { timer: 100, range: 3 });
      t.bomb(3, 5, 3, { timer: 100, range: 4 });
      t.bomb(1, 9, 3, { timer: 100, range: 2 });
    });
    s.play(0.22);
  });
  await snap(ctx, 'chain-1');
  await run(ctx, (s) => s.play(0.12));
  await snap(ctx, 'chain-2');

  // A pierce blast through a row of crates, and a plain one stopped by the first crate.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 11, 7);
      for (const cx of [4, 5, 6, 8]) t.crate(cx, 3, cx === 6 ? 'range' : null);
      for (const cx of [4, 5, 6]) t.crate(cx, 5);
      t.bomb(2, 3, 3, { timer: 2, range: 6, pierce: true });
      t.bomb(0, 3, 5, { timer: 2, range: 6 });
    });
    s.play(0.2);
  });
  await snap(ctx, 'pierce');
  await run(ctx, (s) => s.play(0.5));
  await snap(ctx, 'pierce-after');

  // A death: green is caught, blue has a shield.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 11, 7);
      state.pickups.length = 0;
      t.player(3, { x: 6, y: 3, facing: 2 });
      t.player(1, { x: 5, y: 5, facing: 2, shield: true });
      t.bomb(0, 5, 3, { timer: 2, range: 3 });
    });
    s.play(0.1);
  });
  await snap(ctx, 'death-1');
  await run(ctx, (s) => s.play(0.22));
  await snap(ctx, 'death-2');
  await run(ctx, (s) => s.play(0.5));
  await snap(ctx, 'death-3');
}
