/**
 * The aliens and their portals: an alien standing with its eyes aglow next to
 * one that has spent its teleport, an alien taking aim with its warning beam and
 * shooting an automaton, an alien teleporting away from a blast, an alien without
 * its power taken out by a blast and leaving a portal, an automaton sent through
 * the portal, a blast breaking the portal, and an alien riding a collapsing slab
 * down. Checks the stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/aliens.mjs --out .shots/qa-stage/aliens
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`aliens: ${message}`);
}

export default async function (ctx) {
  await open(ctx, 'size=11x9&driver=0&round=0');

  const staged = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.alien(5, 3, { dir: 3, moving: true });
      t.alien(7, 5, { dir: 2, powerTicks: 400 });
      t.portal(3, 7);
    });
    s.settle(0.8);
    return s.probe();
  });
  assert(staged.aliens.length === 2, `two aliens on stage, found ${staged.aliens.length}`);
  assert(
    staged.enemies.length === 0 && staged.slimes.length === 0 && staged.mummies.length === 0,
    'the aliens stay with the aliens',
  );
  assert(staged.aliens.some((a) => a.glow > 0.9) && staged.aliens.some((a) => a.glow < 0.1), 'one aglow, one dark');
  assert(staged.portals.length === 1, 'one portal');
  await snap(ctx, 'standing');

  // It sees automaton 0 down the row: it stops, aims, shoots.
  const aim = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 3, y: 3 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 7 });
      t.player(3, { x: 9, y: 1 });
      t.alien(7, 3, { dir: 3 });
    });
    const events = s.play(0.3);
    return { aiming: events.filter((e) => e.type === 'alienAiming').length, probe: s.probe() };
  });
  assert(aim.aiming === 1, 'it takes aim');
  assert(aim.probe.aliens[0].aiming, 'the warning beam is on');
  await snap(ctx, 'aim');
  const shot = await run(ctx, (s) => {
    const events = s.play(0.25);
    return {
      hits: events.filter((e) => e.type === 'laserFired' && e.player === 0).length,
      died: events.filter((e) => e.type === 'playerDied' && e.cause === 'laser').length,
      probe: s.probe(),
    };
  });
  assert(shot.hits === 1 && shot.died === 1, 'the shot takes automaton 0 out');
  assert(shot.probe.aliens[0].shot && !shot.probe.aliens[0].aiming, 'the beam of the shot is on');
  await snap(ctx, 'shot');

  // A blast is coming: it teleports away, its eyes go dark.
  const jump = await run(ctx, (s) => {
    s.restart();
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 7 });
      t.player(3, { x: 9, y: 1 });
      t.alien(5, 5, { dir: 2 });
      t.bomb(0, 5, 3, { timer: 40, range: 3 });
    });
    const before = s.probe().aliens[0];
    const events = s.play(0.15);
    const after = s.probe().aliens[0];
    return { jumps: events.filter((e) => e.type === 'alienTeleported').length, before, after };
  });
  assert(jump.jumps === 1, 'it teleports');
  assert(Math.hypot(jump.after.x - jump.before.x, jump.after.z - jump.before.z) > 1.5, 'somewhere else');
  await snap(ctx, 'teleport');
  const dark = await run(ctx, (s) => {
    const events = s.play(1);
    return { died: events.filter((e) => e.type === 'enemyDied').length, probe: s.probe() };
  });
  assert(dark.died === 0 && dark.probe.aliens[0].glow < 0.1, 'it outlives the blast, eyes dark');

  // Without its power: a blast takes it, a portal opens; an automaton goes through; another blast breaks it.
  const killed = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.alien(5, 5, { dir: 2, powerTicks: 600 });
      t.bomb(0, 5, 3, { timer: 2, range: 3 });
    });
    const events = s.play(0.9);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.puddle === 'portal').length, probe: s.probe() };
  });
  assert(killed.died === 1, 'the blast takes the alien and it leaves a portal');
  assert(killed.probe.aliens.length === 0 && killed.probe.portals.length === 1, 'a portal on stage');
  await snap(ctx, 'portal');
  const through = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.player(2, { x: 5, y: 5 });
    });
    const events = s.play(0.1);
    return { jumps: events.filter((e) => e.type === 'playerTeleported' && e.player === 2).length, probe: s.probe() };
  });
  assert(through.jumps === 1, 'automaton 2 goes through the portal');
  await snap(ctx, 'through');
  const broken = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.bomb(0, 5, 3, { timer: 2, range: 3 });
    });
    const events = s.play(0.1);
    return {
      cleared: events.filter((e) => e.type === 'puddleCleared' && e.kind === 'portal').length,
      probe: s.probe(),
    };
  });
  assert(broken.cleared === 1 && broken.probe.portals.length === 0, 'the blast breaks the portal');

  const fall = await run(ctx, (s) => {
    s.restart({ roundSeconds: 1 });
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 3, y: 3 });
      t.player(1, { x: 7, y: 5 });
      t.cell(1, 2, 1);
      t.cell(2, 3, 1);
      t.cell(1, 4, 1);
      t.alien(1, 3, { dir: 2, powerTicks: 900 });
      t.portal(1, 6);
    });
    const events = s.play(4.05);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.cause === 'fall').length, probe: s.probe() };
  });
  assert(fall.died === 1, 'the collapse takes the alien');
  assert(
    fall.probe.aliens.some((e) => e.riding),
    'it rides its slab down',
  );
  assert(fall.probe.portals.length === 0, 'the portals on the ring are gone');
  await snap(ctx, 'falling');

  // Close up: one aglow facing the camera, one aiming to the side, a portal.
  await run(ctx, (s) => {
    s.restart({ size: { cols: 7, rows: 7 }, roundSeconds: 0 });
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 1, y: 5 });
      t.player(1, { x: 5, y: 1 });
      t.alien(3, 3, { dir: 2 });
      t.alien(2, 1, { dir: 1, powerTicks: 800, aimTicks: 20, reloadTicks: 100 });
      t.portal(3, 5);
    });
    s.settle(0.8);
  });
  await snap(ctx, 'close');
}
