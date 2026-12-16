/**
 * The mummies and their spikes: a mummy marching with its eyes aglow next to the
 * automata, its pyramid rising out of the floor as a blast comes and sinking back
 * once the flames are out, a mummy without its power taken out by a blast and
 * leaving spikes, a blast breaking the spikes, and a mummy riding a collapsing
 * slab down. Checks the stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/mummies.mjs --out .shots/qa-stage/mummies
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`mummies: ${message}`);
}

export default async function (ctx) {
  await open(ctx, 'size=11x9&driver=0&round=0');

  const staged = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.mummy(5, 3, { dir: 3, moving: true });
      t.mummy(7, 5, { dir: 2, powerTicks: 400 });
      t.spikes(3, 7);
    });
    s.settle(0.8);
    return s.probe();
  });
  assert(staged.mummies.length === 2, `two mummies on stage, found ${staged.mummies.length}`);
  assert(staged.enemies.length === 0 && staged.slimes.length === 0, 'the mummies stay with the mummies');
  assert(
    staged.mummies.some((m) => m.glow > 0.9) && staged.mummies.some((m) => m.glow < 0.1),
    'one with its eyes aglow, one dull',
  );
  assert(staged.spikes.length === 1, 'one floor of spikes');
  await snap(ctx, 'standing');

  // A blast is coming: up goes the pyramid; the flames pass; down it goes.
  const sheltered = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.mummy(5, 5, { dir: 2 });
      t.bomb(0, 5, 3, { timer: 40, range: 3 });
    });
    const events = s.play(0.3);
    return { sheltered: events.filter((e) => e.type === 'mummySheltered').length, probe: s.probe() };
  });
  assert(sheltered.sheltered === 1, 'the mummy shelters');
  assert(sheltered.probe.mummies[0].cover > 0.95, 'the pyramid is up');
  await snap(ctx, 'pyramid');
  const blasted = await run(ctx, (s) => {
    const events = s.play(0.5);
    return { died: events.filter((e) => e.type === 'enemyDied').length, probe: s.probe() };
  });
  assert(blasted.died === 0, 'the blast does not hurt it');
  await snap(ctx, 'blast');
  const out = await run(ctx, (s) => {
    const events = s.play(1);
    return { out: events.filter((e) => e.type === 'mummyUncovered').length, probe: s.probe() };
  });
  assert(out.out === 1, 'it comes out');
  assert(out.probe.mummies[0].cover < 0.05 && out.probe.mummies[0].glow < 0.1, 'pyramid down, eyes dull');

  // Without its power: a blast takes it, spikes spring up; another blast breaks them.
  const killed = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.mummy(5, 5, { dir: 2, powerTicks: 600 });
      t.bomb(0, 5, 3, { timer: 2, range: 3 });
    });
    const events = s.play(0.9);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.puddle === 'spikes').length, probe: s.probe() };
  });
  assert(killed.died === 1, 'the blast takes the mummy and it leaves spikes');
  assert(killed.probe.mummies.length === 0 && killed.probe.spikes.length === 1, 'spikes on stage');
  await snap(ctx, 'spikes');
  const broken = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.bomb(0, 5, 3, { timer: 2, range: 3 });
    });
    const events = s.play(0.1);
    return {
      cleared: events.filter((e) => e.type === 'puddleCleared' && e.kind === 'spikes').length,
      probe: s.probe(),
    };
  });
  assert(broken.cleared === 1 && broken.probe.spikes.length === 0, 'the blast breaks the spikes');
  await snap(ctx, 'broken');

  const fall = await run(ctx, (s) => {
    s.restart({ roundSeconds: 1 });
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 3, y: 3 });
      t.player(1, { x: 7, y: 5 });
      t.cell(1, 2, 1);
      t.cell(2, 3, 1);
      t.cell(1, 4, 1);
      t.mummy(1, 3, { dir: 2 });
      t.spikes(1, 6);
    });
    const events = s.play(4.05);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.cause === 'fall').length, probe: s.probe() };
  });
  assert(fall.died === 1, 'the collapse takes the mummy');
  assert(
    fall.probe.mummies.some((e) => e.riding),
    'it rides its slab down',
  );
  assert(fall.probe.spikes.length === 0, 'the spikes on the ring are gone');
  await snap(ctx, 'falling');

  // Close up: one with its eyes aglow facing the camera, one under its pyramid.
  await run(ctx, (s) => {
    s.restart({ size: { cols: 7, rows: 7 }, roundSeconds: 0 });
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 1, y: 5 });
      t.mummy(3, 3, { dir: 2 });
      t.mummy(5, 3, { dir: 2, sheltered: true, powerTicks: 800 });
      t.spikes(3, 5);
    });
    s.settle(0.8);
  });
  await snap(ctx, 'close');
}
