/**
 * The ghosts and their souls: close-ups of the puppet (drifting, wailing after
 * an automaton, see-through), a ghost that sees a charge, fades and crosses it
 * and a crate, the flicker of its last moments and the cloth back again, a ghost
 * taken out by a blast (rags, mist) and the soul it leaves, a ghost that brings
 * another back, a soul shattered by a blast, the haunted villa with its mirror
 * (standing, cracked, in ruins) and its chandelier (creaking, crashed), a ghost
 * riding a collapsing slab down, and the draw calls of six ghosts against six
 * robots. Checks the stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/ghosts.mjs --out .shots/ghost/actors
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`ghosts: ${message}`);
}

export default async function (ctx) {
  // Close up: one facing the camera, one in the chase, one see-through, a soul.
  await open(ctx, 'size=7x7&driver=0&round=0&theme=villa');
  const close = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 1, y: 5 });
      t.player(1, { x: 5, y: 1 });
      t.player(2, { x: 5, y: 5 });
      t.player(3, { x: 1, y: 1 });
      t.ghost(3, 4, { dir: 2 });
      t.ghost(2, 2, { dir: 1, chasing: true });
      t.ghost(4, 3, { dir: 2, fadeTicks: 200, fades: 0 });
      t.soul(1, 3);
    });
    s.settle(0.9);
    return s.probe();
  });
  assert(close.ghosts.length === 3, `three ghosts on stage, found ${close.ghosts.length}`);
  assert(close.enemies.length === 0 && close.slimes.length === 0, 'the ghosts stay with the ghosts');
  assert(close.souls.length === 1, 'a soul on stage');
  const faded = close.ghosts.find((g) => g.faded);
  assert(faded && faded.opacity < 0.45, `the see-through one is see-through (${faded?.opacity})`);
  assert(
    close.ghosts.filter((g) => !g.faded).every((g) => g.opacity > 0.9),
    'the others are not',
  );
  await snap(ctx, '01-close');

  // It sees a charge down its lane, fades and drifts through it and through a crate.
  await open(ctx, 'size=11x9&driver=0&round=0&theme=villa');
  const fade = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 7 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 1 });
      t.player(3, { x: 9, y: 1 });
      t.crate(6, 3);
      t.ghost(2, 3, { dir: 1 });
      t.bomb(0, 5, 3, { timer: 5000 });
    });
    const events = s.play(0.25);
    return { fades: events.filter((e) => e.type === 'ghostFaded').length, probe: s.probe() };
  });
  assert(fade.fades === 1, 'it sees the charge and fades');
  await snap(ctx, '02-fading');
  const cross = await run(ctx, (s) => {
    s.play(2.7);
    return { probe: s.probe(), ghost: s.state.enemies[0] };
  });
  assert(cross.ghost.x > 5.2 && cross.ghost.x < 6.8, `it is crossing the crate (${cross.ghost.x})`);
  assert(cross.probe.ghosts[0].faded, 'still see-through');
  await snap(ctx, '03-through-the-crate');
  const back = await run(ctx, (s) => {
    const events = s.play(2.6);
    return { solid: events.filter((e) => e.type === 'ghostSolid').length, probe: s.probe() };
  });
  assert(back.solid === 1 && !back.probe.ghosts[0].faded, 'its time is up: solid again');
  await snap(ctx, '04-solid-again');

  // A blast takes one out: rags, mist and its soul; then a second ghost brings it back.
  const killed = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 7 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 1 });
      t.player(3, { x: 9, y: 1 });
      t.ghost(5, 5, { dir: 2, fades: 0 });
      t.bomb(0, 4, 5, { timer: 3, range: 1 });
    });
    const events = s.play(0.14);
    return { died: events.find((e) => e.type === 'enemyDied'), probe: s.probe() };
  });
  assert(killed.died?.puddle === 'soul', 'the blast takes it, its soul stays');
  assert(killed.probe.ghosts.length === 0 && killed.probe.souls.length === 1, 'the soul is on stage');
  await snap(ctx, '05-burst');
  await run(ctx, (s) => s.play(0.9));
  await snap(ctx, '06-soul');
  const revived = await run(ctx, (s) => {
    const soul = s.state.souls[0];
    s.stage((state, t) => {
      t.ghost(soul.cx + 1, soul.cy, { dir: 3, fades: 0 });
    });
    let event = null;
    for (let i = 0; i < 60 && !event; i++) event = s.play(1 / 30).find((e) => e.type === 'ghostRevived') ?? null;
    s.play(0.12);
    return { event, probe: s.probe() };
  });
  assert(revived.event, 'the other ghost touches the soul');
  assert(revived.probe.ghosts.length === 2 && revived.probe.souls.length === 0, 'two ghosts, no soul');
  await snap(ctx, '07-revived');

  // A soul shattered by a blast.
  const shattered = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.soul(5, 5);
      t.soul(3, 5);
      t.bomb(0, 4, 5, { timer: 3, range: 1 });
    });
    const events = s.play(0.12);
    return { cleared: events.filter((e) => e.type === 'puddleCleared' && e.kind === 'soul').length, probe: s.probe() };
  });
  assert(shattered.cleared === 2 && shattered.probe.souls.length === 0, 'both souls are gone');
  await snap(ctx, '08-shattered');

  // The villa: its mirror standing, cracked, in ruins; its chandelier creaking and down.
  await open(ctx, 'adventure=3&driver=0&players=4&seed=7');
  const mirror = await run(ctx, (s) => {
    s.stage((state, t) => t.generator({ cooldown: 30 }));
    s.settle(0.8);
    return s.probe();
  });
  assert(mirror.generator?.kind === 'ghost' && mirror.generator.standing, 'the mirror stands');
  assert(mirror.ghosts.length > 0, 'the map has its ghosts');
  assert(
    mirror.traps.some((trap) => trap.kind === 'chandelier'),
    'and its chandeliers',
  );
  await snap(ctx, '09-villa');
  for (const [name, patch] of [
    ['10-chandelier-warning', { stage: 'warning', timer: 14 }],
    ['11-chandelier-down', { stage: 'active', timer: 30 }],
  ]) {
    const trap = await run(
      ctx,
      (s, patch) => {
        s.stage((state, t) => {
          const i = state.adventure.traps.findIndex((trap) => trap.kind === 'chandelier');
          const { cx, cy } = state.adventure.traps[i];
          t.trap(i, { ...patch, cells: [{ cx, cy }] });
          t.player(0, { x: cx, y: cy + 2 });
        });
        s.settle(0.4);
        return s.probe().traps.find((trap) => trap.kind === 'chandelier' && trap.stage === patch.stage);
      },
      patch,
    );
    assert(trap, `${name}: in its stage`);
    assert(patch.stage === 'active' ? trap.striking : trap.rise > 0.15 && !trap.striking, `${name}: rise ${trap.rise}`);
    await snap(ctx, name);
  }
  const cracked = await run(ctx, (s) => {
    s.stage((state, t) => {
      const g = state.adventure.generator;
      t.generator({ hp: 1, cooldown: 250 });
      t.player(0, { x: g.cx, y: g.cy + 1 });
    });
    s.settle(0.5);
    return s.probe();
  });
  assert(cracked.generator.cracks > 0, 'cracked');
  await snap(ctx, '12-mirror-cracked');
  const ruins = await run(ctx, (s) => {
    s.stage((state, t) => t.generator({ hp: 0 }));
    s.settle(0.5);
    return s.probe();
  });
  assert(ruins.generator.rubble && !ruins.generator.standing, 'in ruins');
  await snap(ctx, '13-mirror-ruins');

  // A ghost riding a collapsing slab down.
  await open(ctx, 'size=11x9&driver=0');
  const fall = await run(ctx, (s) => {
    s.restart({ roundSeconds: 1 });
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 3, y: 3 });
      t.player(1, { x: 7, y: 5 });
      t.cell(1, 2, 1);
      t.cell(2, 3, 1);
      t.cell(1, 4, 1);
      t.ghost(1, 3, { dir: 2 });
    });
    const events = s.play(4.05);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.cause === 'fall').length, probe: s.probe() };
  });
  assert(fall.died === 1 && fall.probe.souls.length === 0, 'the collapse takes it, with no soul left');
  assert(
    fall.probe.ghosts.some((e) => e.riding),
    'it rides its slab down',
  );
  await snap(ctx, '14-falling');

  // Six ghosts against six robots: what they cost the frame.
  const cost = async (kind) =>
    run(
      ctx,
      (s, kind) => {
        s.restart({ size: { cols: 11, rows: 9 }, roundSeconds: 0 });
        s.stage((state, t) => {
          t.clear(1, 1, 9, 7);
          for (let i = 0; i < 6; i++) t[kind](1 + i, 3 + (i % 2) * 2, { dir: 2, reloadTicks: 900 });
          for (let i = 0; i < 4; i++) t.player(i, { x: 9, y: 1 + i * 2 });
        });
        s.settle(0.3);
        return s.stats();
      },
      kind,
    );
  const robots = await cost('robot');
  const ghosts = await cost('ghost');
  ctx.log(
    `draw calls / triangles: robots ${robots.drawCalls} / ${robots.triangles}, ghosts ${ghosts.drawCalls} / ${ghosts.triangles}`,
  );
  assert(ghosts.drawCalls <= robots.drawCalls + 6, 'a ghost costs no more than a robot');
  await snap(ctx, '15-six');
}
