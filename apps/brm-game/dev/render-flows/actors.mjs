/** Players, charges and pickups up close: name tags, the four seats, shield, kick, every pickup kind. */
import { open, run, snap } from './lib.mjs';

export default async function (ctx) {
  // Round start with name tags, as the players begin to move.
  await open(ctx, 'seed=4');
  await run(ctx, (s) => s.play(0.9));
  await snap(ctx, 'round-start');

  // The four seats side by side, facing the camera, then walking.
  await open(ctx, 'size=9x7&driver=0&round=0');
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 7, 5);
      [0, 1, 2, 3].forEach((i) => t.player(i, { x: 2 + i * 1, y: 3, facing: 2 }));
      state.tick = 400;
    });
    s.settle(0.6);
  });
  await snap(ctx, 'seats');
  await run(ctx, (s) =>
    s.play(0.35, [
      { move: 2, bomb: false },
      { move: 2, bomb: false },
      { move: 2, bomb: false },
      { move: 2, bomb: false },
    ]),
  );
  await snap(ctx, 'seats-walking');

  // Every pickup kind on the floor, a shielded player, a pierce charge and a plain one.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 7, 5);
      ['bomb', 'range', 'speed', 'kick', 'pierce', 'shield'].forEach((kind, i) => t.pickup(kind, 1 + i, 5));
      t.player(0, { x: 1, y: 3, facing: 1, shield: true });
      t.player(1, { x: 3, y: 3, facing: 2, shield: true });
      t.player(2, { x: 5, y: 1, facing: 2 });
      t.player(3, { x: 7, y: 3, facing: 3 });
      t.bomb(2, 5, 3, { timer: 110, pierce: true });
      t.bomb(3, 7, 1, { timer: 90 });
    });
    s.settle(0.7);
  });
  await snap(ctx, 'pickups-shield');

  // Collecting a pickup: red walks onto the first two.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      state.bombs.length = 0;
      t.player(0, { x: 1, y: 4, facing: 2, shield: false });
    });
    s.play(0.36, [{ move: 2, bomb: false }]);
  });
  await snap(ctx, 'pickup-collected');

  // Laying a charge (squash), then a kick: blue's charge sent sliding by red.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 7, 5);
      t.player(0, { x: 1, y: 3, facing: 1, kick: true, shield: false });
      t.player(1, { x: 5, y: 5, facing: 2, shield: false });
      t.player(2, { x: 7, y: 1, facing: 2 });
      t.player(3, { x: 7, y: 5, facing: 3 });
      t.bomb(1, 2, 3, { timer: 130 });
    });
    s.play(0.1, [null, { move: null, bomb: true }]);
  });
  await snap(ctx, 'charge-laid');
  await run(ctx, (s) => s.play(0.42, [{ move: 1, bomb: false }]));
  await snap(ctx, 'kick-slide');
  await run(ctx, (s) => s.play(0.4, [{ move: 1, bomb: false }]));
  await snap(ctx, 'kick-stopped');

  // A charge about to blow: swollen and white.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      state.bombs.length = 0;
      t.bomb(1, 3, 3, { timer: 30 });
      t.bomb(2, 5, 3, { timer: 5 });
      t.bomb(3, 4, 5, { timer: 60, pierce: true });
    });
    s.play(0.05);
  });
  await snap(ctx, 'charge-about-to-blow');
}
