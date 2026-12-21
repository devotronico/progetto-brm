/**
 * The robots and their missiles: a loaded robot (eye aglow) next to one that is
 * reloading, a robot firing a missile down a row and the missile in flight, the
 * missile going off on an automaton, a robot kicking a charge away, a robot
 * taken out by a blast and the mine it leaves with its circle, an automaton
 * coming near it (the mine on edge) and walking in (it goes off), and a robot
 * riding a collapsing slab down. Checks the stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/robots.mjs --out .shots/qa-stage/robots
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`robots: ${message}`);
}

export default async function (ctx) {
  await open(ctx, 'size=11x9&driver=0&round=0');

  const staged = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.robot(5, 3, { dir: 3, moving: true });
      t.robot(7, 5, { dir: 2, reloadTicks: 400 });
    });
    s.settle(0.8);
    return s.probe();
  });
  assert(staged.robots.length === 2, `two robots on stage, found ${staged.robots.length}`);
  assert(
    staged.enemies.length === 0 &&
      staged.slimes.length === 0 &&
      staged.mummies.length === 0 &&
      staged.aliens.length === 0,
    'the robots stay with the robots',
  );
  assert(staged.robots.some((r) => r.glow > 0.9) && staged.robots.some((r) => r.glow < 0.3), 'one aglow, one dim');
  await snap(ctx, 'standing');

  // It sees automaton 0 down the row: it fires; the missile flies.
  const fired = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 2, y: 3 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 7 });
      t.player(3, { x: 9, y: 1 });
      t.robot(8, 3, { dir: 3 });
    });
    const events = s.play(0.35);
    return { fired: events.filter((e) => e.type === 'missileFired').length, probe: s.probe() };
  });
  assert(fired.fired === 1, 'it fires');
  assert(fired.probe.missiles.length === 1, 'a missile in flight');
  await snap(ctx, 'missile');
  const hit = await run(ctx, (s) => {
    const events = s.play(0.8);
    return {
      blasts: events.filter((e) => e.type === 'explosion' && e.owner === -1).length,
      died: events.filter((e) => e.type === 'playerDied' && e.player === 0).length,
      probe: s.probe(),
    };
  });
  assert(hit.blasts === 1 && hit.died === 1, 'the missile goes off on automaton 0');
  assert(hit.probe.missiles.length === 0, 'the missile is gone');
  await snap(ctx, 'hit');

  // A charge next to it: it kicks it away.
  const kick = await run(ctx, (s) => {
    s.restart();
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.robot(4, 3, { dir: 1, reloadTicks: 300 });
      t.bomb(0, 5, 3, { timer: 120, range: 1 });
    });
    const events = s.play(0.1);
    return { kicks: events.filter((e) => e.type === 'robotKicked').length, probe: s.probe() };
  });
  assert(kick.kicks === 1, 'it kicks the charge');
  assert(kick.probe.robots[0].kicking, 'the kick is on');
  await snap(ctx, 'kick');

  // A blast takes it: it leaves a mine, with its circle on the floor, and no charge drum.
  const killed = await run(ctx, (s) => {
    s.restart();
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.robot(5, 5, { dir: 2, reloadTicks: 600 });
      t.bomb(0, 3, 5, { timer: 2, range: 3 });
    });
    const events = s.play(0.6);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.puddle === 'mine').length, probe: s.probe() };
  });
  assert(killed.died === 1, 'the blast takes the robot and it leaves a mine');
  assert(killed.probe.robots.length === 0, 'no robot left');
  assert(killed.probe.mines.length === 1, 'a mine on stage');
  assert(killed.probe.charges.length === 0, 'the mine is no charge drum');
  const settled = await run(ctx, (s) => {
    s.settle(1);
    return s.probe();
  });
  const mine = settled.mines[0];
  assert(Math.abs(mine.radius - 1.5) < 0.01, `the circle spreads to the radius, found ${mine.radius}`);
  assert(mine.alert < 0.05, 'nobody near: the mine is calm');
  await snap(ctx, 'mine');

  // An automaton comes near: the mine gets on edge; it walks in: off it goes.
  const near = await run(ctx, (s) => {
    s.restart();
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 5, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 7 });
      t.player(3, { x: 9, y: 1 });
      t.mine(5, 5);
    });
    s.play(0.6, [{ move: 2, bomb: false }]);
    return s.probe();
  });
  assert(near.mines.length === 1 && near.mines[0].alert > 0.3, 'the mine is on edge');
  await snap(ctx, 'mine-edge');
  const tripped = await run(ctx, (s) => {
    const events = s.play(0.6, [{ move: 2, bomb: false }]);
    return {
      blasts: events.filter((e) => e.type === 'explosion' && e.owner === -1 && e.range === 9).length,
      probe: s.probe(),
    };
  });
  assert(tripped.blasts === 1, 'the automaton sets the mine off');
  assert(tripped.probe.mines.length === 0, 'the mine is gone');
  await snap(ctx, 'mine-blast');

  const fall = await run(ctx, (s) => {
    s.restart({ roundSeconds: 1 });
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 3, y: 3 });
      t.player(1, { x: 7, y: 5 });
      t.cell(1, 2, 1);
      t.cell(2, 3, 1);
      t.cell(1, 4, 1);
      t.robot(1, 3, { dir: 2, reloadTicks: 900 });
    });
    const events = s.play(4.05);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.cause === 'fall').length, probe: s.probe() };
  });
  assert(fall.died === 1, 'the collapse takes the robot');
  assert(
    fall.probe.robots.some((e) => e.riding),
    'it rides its slab down',
  );
  await snap(ctx, 'falling');

  // Close up: one loaded facing the camera, one reloading to the side, a missile, a robot's mine.
  await run(ctx, (s) => {
    s.restart({ size: { cols: 7, rows: 7 }, roundSeconds: 0 });
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 1, y: 5 });
      t.player(1, { x: 5, y: 1 });
      t.robot(3, 3, { dir: 2 });
      t.robot(2, 1, { dir: 1, reloadTicks: 100 });
      t.missile(4.4, 1, 1);
      t.mine(5, 5);
    });
    s.settle(0.8);
  });
  await snap(ctx, 'close');
}
