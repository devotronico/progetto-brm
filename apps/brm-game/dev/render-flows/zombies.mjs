/**
 * The zombies and their acid: a wandering zombie and a chasing one next to the
 * automata, a blast that bursts one and leaves its puddle, the puddle swelling
 * and spreading onto the floor around it, an automaton turned zombie by the acid
 * and finished off by it, one cured by a pickup, and a zombie riding a collapsing
 * slab down. Checks the stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/zombies.mjs --out .shots/qa-stage/zombies
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`zombies: ${message}`);
}

export default async function (ctx) {
  await open(ctx, 'size=11x9&driver=0&round=0');

  const staged = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 2, y: 3 });
      t.player(1, { x: 8, y: 7 });
      t.zombie(5, 3, { dir: 3, chasing: true, moving: true, targetX: 2, targetY: 3 });
      t.zombie(7, 5, { dir: 1, moving: true });
      t.acid(3, 5, 400);
    });
    s.settle(0.8);
    return s.probe();
  });
  await snap(ctx, 'standing');

  assert(staged.enemies.length === 2, `two zombies on stage, found ${staged.enemies.length}`);
  assert(staged.acid.length === 1, 'one puddle on stage');

  await run(ctx, (s) => s.play(0.6));
  await snap(ctx, 'walking');

  const burst = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.zombie(5, 5, { dir: 1 });
      t.bomb(0, 5, 3, { timer: 2 });
    });
    const events = s.play(0.25);
    return { died: events.filter((e) => e.type === 'enemyDied').length, probe: s.probe() };
  });
  assert(burst.died === 1, `the blast kills the zombie (${burst.died})`);
  assert(burst.probe.enemies.length === 0, 'the zombie leaves the stage');
  assert(burst.probe.acid.length === 1, 'it leaves a puddle');
  await snap(ctx, 'burst');
  await run(ctx, (s) => s.play(0.8));
  await snap(ctx, 'puddle');

  // About to spread: it swells and boils; then it spills over onto the floor around it, not onto the wall.
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.cell(5, 4, 1);
      t.acid(5, 5, 40);
    });
    s.play(0.35);
  });
  await snap(ctx, 'swelling');
  const spread = await run(ctx, (s) => {
    const events = s.play(0.5);
    return { spread: events.filter((e) => e.type === 'acidSpread').length, probe: s.probe() };
  });
  assert(spread.spread === 1, `the puddle spreads (${spread.spread})`);
  assert(spread.probe.acid.length === 4, `onto the three floor cells around it (${spread.probe.acid.length} puddles)`);
  await snap(ctx, 'spread');
  const stays = await run(ctx, (s) => {
    s.play(2);
    return s.probe();
  });
  assert(stays.acid.length === 4, 'the acid stays on the floor');

  const fall = await run(ctx, (s) => {
    s.restart({ roundSeconds: 1 });
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 3, y: 3 });
      t.player(1, { x: 7, y: 5 });
      t.cell(1, 2, 1);
      t.cell(2, 3, 1);
      t.cell(1, 4, 1);
      t.zombie(1, 3, { dir: 2 });
    });
    const events = s.play(4.05);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.cause === 'fall').length, probe: s.probe() };
  });
  assert(fall.died === 1, 'the collapse takes the zombie');
  assert(
    fall.probe.enemies.some((e) => e.riding),
    'it rides its slab down',
  );
  await snap(ctx, 'falling');

  // An automaton walks into acid: green tin, red eyes, arms out; then the acid finishes it off.
  const turned = await run(ctx, (s) => {
    s.restart({ size: { cols: 7, rows: 7 }, roundSeconds: 0 });
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 3, y: 1, facing: 2 });
      t.player(1, { x: 5, y: 5 });
      t.acid(3, 2);
    });
    const events = s.play(0.5, [{ move: 2, alt: null, bomb: false }]);
    s.play(0.4);
    return { turned: events.filter((e) => e.type === 'playerZombified').length, probe: s.probe() };
  });
  assert(turned.turned === 1, 'the acid turns the automaton');
  assert(turned.probe.players[0].zombie > 0.9, `it looks like a zombie (${turned.probe.players[0].zombie})`);
  await snap(ctx, 'turned');
  const doomed = await run(ctx, (s) => {
    s.stage((state) => {
      state.players[0].zombieTicks = 2;
    });
    const events = s.play(0.6);
    return {
      died: events.filter((e) => e.type === 'playerDied' && e.cause === 'acid').length,
      probe: s.probe(),
    };
  });
  assert(doomed.died === 1, 'its time up, the acid finishes it off');
  assert(doomed.probe.players[0].phase === 'gone', 'it leaves the stage');

  // A zombie automaton walks over a pickup and is itself again.
  const cured = await run(ctx, (s) => {
    s.restart({ size: { cols: 7, rows: 7 }, roundSeconds: 0 });
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 3, y: 1, facing: 2, zombieTicks: 400 });
      t.player(1, { x: 5, y: 5 });
      t.pickup('speed', 3, 3);
    });
    const events = s.play(0.8, [{ move: 2, alt: null, bomb: false }]);
    s.play(0.5);
    return { cured: events.filter((e) => e.type === 'playerCured').length, probe: s.probe() };
  });
  assert(cured.cured === 1, 'the pickup cures it');
  assert(cured.probe.players[0].zombie < 0.05, `it looks like itself again (${cured.probe.players[0].zombie})`);

  // Close up: one wandering, one chasing (red eyes), facing the camera.
  await run(ctx, (s) => {
    s.restart({ size: { cols: 7, rows: 7 }, roundSeconds: 0 });
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 1, y: 5 });
      t.zombie(3, 3, { dir: 2 });
      t.zombie(5, 3, { dir: 2, chasing: true });
    });
    s.settle(0.8);
  });
  await snap(ctx, 'close');
}
