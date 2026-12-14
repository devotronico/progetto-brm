/** The same busy moment at every quality level. */
import { open, run, snap } from './lib.mjs';

export default async function (ctx) {
  for (const quality of ['low', 'medium', 'high']) {
    await open(ctx, `size=13x9&driver=0&round=0&quality=${quality}`);
    await run(ctx, (s) => {
      s.stage((state, t) => {
        t.clear(1, 1, 11, 7);
        t.player(0, { x: 1, y: 1, facing: 2 });
        t.player(1, { x: 9, y: 1, facing: 2, shield: true });
        t.player(2, { x: 2, y: 7, facing: 1 });
        t.player(3, { x: 11, y: 7, facing: 3 });
        for (const cx of [7, 8, 9]) t.crate(cx, 5);
        t.crate(3, 5, 'bomb');
        ['bomb', 'range', 'speed', 'kick', 'pierce', 'shield'].forEach((kind, i) => t.pickup(kind, 5 + i, 7));
        t.bomb(0, 3, 3, { timer: 2, range: 4 });
        t.bomb(3, 9, 3, { timer: 9, range: 2 });
        t.bomb(2, 5, 1, { timer: 70 });
        t.bomb(1, 11, 5, { timer: 120, pierce: true });
        state.tick = 400;
      });
      s.play(0.22);
    });
    await snap(ctx, quality);
  }
  // Switching quality at run time, both ways.
  await run(ctx, (s) => {
    s.renderer.setQuality('low');
    s.play(0.1);
    s.renderer.setQuality('high');
    s.play(0.6);
    s.renderer.setQuality('medium');
    s.play(0.2);
  });
  await snap(ctx, 'switched');
}
