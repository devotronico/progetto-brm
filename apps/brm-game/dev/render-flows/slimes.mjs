/**
 * The slimes and their goo: whole and split slimes next to the automata, a blast
 * that splits one (both halves on stage, smaller), a second one that bursts the
 * halves into goo, a puddle that swells and gives a whole slime back, growing out of it,
 * a blast that wipes goo and acid, an automaton squelching into it, and a slime
 * riding a collapsing slab down. Checks the stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/slimes.mjs --out .shots/qa-stage/slimes
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`slimes: ${message}`);
}

export default async function (ctx) {
  await open(ctx, 'size=11x9&driver=0&round=0');

  const staged = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 2, y: 3 });
      t.player(1, { x: 8, y: 7 });
      t.slime(5, 3, { dir: 3, moving: true });
      t.slime(7, 5, { dir: 1, moving: true, split: true });
      t.zombie(3, 5, { dir: 1 });
      t.goo(3, 7);
      t.goo(4, 7);
    });
    s.settle(0.8);
    return s.probe();
  });
  assert(staged.slimes.length === 2, `two slimes on stage, found ${staged.slimes.length}`);
  assert(staged.enemies.length === 1, 'the zombie stays with the zombies');
  assert(staged.goo.length === 2, 'two goo puddles');
  await snap(ctx, 'standing');
  await run(ctx, (s) => s.play(0.6));
  await snap(ctx, 'hopping');

  const split = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.slime(5, 5, { dir: 1 });
      t.bomb(0, 5, 3, { timer: 2 });
    });
    const events = s.play(0.25);
    return { split: events.filter((e) => e.type === 'enemySplit').length, probe: s.probe() };
  });
  assert(split.split === 1, `the blast splits the slime (${split.split})`);
  assert(split.probe.slimes.length === 2, 'both halves on stage');
  await snap(ctx, 'split');
  const halves = await run(ctx, (s) => {
    s.play(0.9);
    return s.probe();
  });
  assert(
    halves.slimes.every((h) => h.split && h.size < 0.8),
    'the halves are smaller',
  );
  await snap(ctx, 'halves');

  const burst = await run(ctx, (s) => {
    s.stage((state, t) => {
      for (const e of state.enemies) e.guardTicks = 0;
      for (const e of state.enemies) t.bomb(0, Math.round(e.x), Math.round(e.y), { timer: 2, range: 1 });
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
    });
    const events = s.play(0.3);
    return {
      died: events.filter((e) => e.type === 'enemyDied' && e.puddle === 'goo').length,
      probe: s.probe(),
    };
  });
  assert(burst.died === 2, `both halves burst into goo (${burst.died})`);
  assert(burst.probe.slimes.length === 0, 'no slime left');
  assert(burst.probe.goo.length === 2, 'two goo puddles');
  await run(ctx, (s) => s.play(0.6));
  await snap(ctx, 'goo');

  // Its time nearly up, a puddle swells and bubbles; then a whole slime grows out of it and the puddle is gone.
  const swelling = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.goo(5, 4, 70);
      t.goo(3, 4);
    });
    s.play(0.9);
    return s.probe();
  });
  assert(swelling.goo.length === 2, 'two goo puddles');
  assert(
    swelling.goo.some((g) => g.cx === 5 && g.timer > 0 && g.timer < 20),
    `the puddle counts down (${swelling.goo.map((g) => g.timer).join(', ')})`,
  );
  await snap(ctx, 'swelling');
  const rising = await run(ctx, (s) => {
    const events = s.play(0.4);
    return { risen: events.filter((e) => e.type === 'slimeRisen').length, probe: s.probe() };
  });
  assert(rising.risen === 1, `a slime rises (${rising.risen})`);
  assert(rising.probe.goo.length === 1, 'its puddle is gone, the other stays');
  assert(
    rising.probe.slimes.length === 1 && !rising.probe.slimes[0].split && rising.probe.slimes[0].size < 0.95,
    `a whole slime, still growing (${rising.probe.slimes.map((e) => e.size.toFixed(2)).join(', ')})`,
  );
  await snap(ctx, 'rising');
  const risen = await run(ctx, (s) => {
    s.play(0.8);
    return s.probe();
  });
  assert(
    risen.slimes.length === 1 && risen.slimes[0].size > 1,
    `grown whole (${risen.slimes.map((e) => e.size.toFixed(2)).join(', ')})`,
  );
  await snap(ctx, 'risen');

  // A blast wipes the puddles it reaches: goo and acid alike.
  const wiped = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.goo(4, 5);
      t.goo(5, 3);
      t.acid(6, 5);
      t.goo(9, 3);
      t.bomb(0, 5, 5, { timer: 2, range: 2 });
    });
    const events = s.play(0.1);
    return { cleared: events.filter((e) => e.type === 'puddleCleared').length, probe: s.probe() };
  });
  assert(wiped.cleared === 3, `the blast wipes three puddles (${wiped.cleared})`);
  assert(wiped.probe.goo.length === 1 && wiped.probe.acid.length === 0, 'only the goo out of reach is left');
  await snap(ctx, 'wiped');

  const squelch = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.goo(4, 3);
      t.goo(5, 3);
      t.player(0, { x: 3, y: 3 });
    });
    const events = s.play(1, [{ move: 1, alt: null, bomb: false }]);
    return events.filter((e) => e.type === 'playerSlowed').length;
  });
  assert(squelch === 1, 'the automaton squelches into the goo');
  await snap(ctx, 'slowed');

  const fall = await run(ctx, (s) => {
    s.restart({ roundSeconds: 1 });
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 3, y: 3 });
      t.player(1, { x: 7, y: 5 });
      t.cell(1, 2, 1);
      t.cell(2, 3, 1);
      t.cell(1, 4, 1);
      t.slime(1, 3, { dir: 2 });
      t.goo(1, 6);
    });
    const events = s.play(4.05);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.cause === 'fall').length, probe: s.probe() };
  });
  assert(fall.died === 1, 'the collapse takes the slime');
  assert(
    fall.probe.slimes.some((e) => e.riding),
    'it rides its slab down',
  );
  assert(fall.probe.goo.length === 0, 'the goo on the ring is gone');
  await snap(ctx, 'falling');

  // Close up: a whole slime and a half, facing the camera.
  await run(ctx, (s) => {
    s.restart({ size: { cols: 7, rows: 7 }, roundSeconds: 0 });
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 1, y: 5 });
      t.slime(3, 3, { dir: 2 });
      t.slime(5, 3, { dir: 2, split: true });
      t.goo(3, 4);
    });
    s.settle(0.8);
  });
  await snap(ctx, 'close');
}
