/**
 * The snowmen: close-ups of the puppet (hopping with its eyes lit, packing a
 * snowball, throwing it, with nothing to throw), a snowball in flight that freezes
 * an automaton, the block of ice and its breaking, one that bursts on a wall and
 * one that a flame melts, an automaton sliding over the ice, a snowman blown up and
 * the slab it leaves, the slab melted by a blast, the mountain with its igloo
 * (standing, cracked, in ruins) and its avalanches (swelling, running, settled), a
 * snowman riding a collapsing slab down, and the draw calls of six snowmen against
 * six robots. Checks the stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/snowmen.mjs --out .shots/snowman/actors
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`snowmen: ${message}`);
}

/** Plays until an event of `type` comes, for at most `steps` thirtieths of a second; null if it does not. */
const until = (ctx, type, steps = 90, tail = 0) =>
  run(
    ctx,
    (s, { type, steps, tail }) => {
      let event = null;
      for (let i = 0; i < steps && !event; i++) event = s.play(1 / 30).find((e) => e.type === type) ?? null;
      if (event && tail > 0) s.play(tail);
      return { event, probe: s.probe(), players: s.state.players };
    },
    { type, steps, tail },
  );

const field = (s) => {
  s.stage((state, t) => {
    t.clear(1, 1, 9, 7);
    t.player(0, { x: 1, y: 7 });
    t.player(1, { x: 9, y: 7 });
    t.player(2, { x: 1, y: 1 });
    t.player(3, { x: 9, y: 1 });
    state.enemies.length = 0;
    state.ice.length = 0;
  });
};

export default async function (ctx) {
  // Close up: ready, winding up, spent, from the front and from the side; a slab, an automaton in the ice.
  await open(ctx, 'size=7x7&driver=0&round=0&theme=montagna');
  const close = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 1, y: 5 });
      t.player(1, { x: 5, y: 3, frozenTicks: 80 });
      t.player(2, { x: 5, y: 5 });
      t.player(3, { x: 1, y: 1 });
      t.snowman(3, 4, { dir: 2 });
      t.snowman(1, 3, { dir: 1, aimTicks: 6 });
      t.snowman(3, 2, { dir: 2, reloadTicks: 170 });
      t.snowman(5, 1, { dir: 3, reloadTicks: 170 });
      t.ice(3, 5);
      t.ice(4, 5);
    });
    s.settle(0.7);
    return s.probe();
  });
  assert(close.snowmen.length === 4, `four snowmen on stage, found ${close.snowmen.length}`);
  assert(close.enemies.length === 0 && close.vampires.length === 0, 'the snowmen stay with the snowmen');
  assert(close.snowmen.filter((s) => s.eyes > 0.9).length === 2, 'two of them have their eyes lit');
  assert(close.snowmen.filter((s) => s.armed).length === 1, 'one has a snowball in its hand');
  assert(close.ice.length === 2, 'two slabs of ice');
  assert(close.players.filter((p) => p.ice).length === 1, 'one automaton in the ice');
  await snap(ctx, '01-close');

  // It sees somebody, packs a snowball and throws it; the automaton is frozen, then the ice breaks.
  await open(ctx, 'size=11x9&driver=0&round=0&theme=montagna');
  await run(ctx, field);
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.player(0, { x: 8, y: 3 });
      t.snowman(3, 3, { dir: 1 });
    });
  });
  const aim = await until(ctx, 'snowmanAiming', 60, 0.3);
  assert(aim.event && aim.probe.snowmen[0].armed, 'it aims with a snowball in its hand');
  await snap(ctx, '02-aiming');
  const thrown = await until(ctx, 'snowballThrown', 60, 0.2);
  assert(thrown.event && thrown.probe.snowballs.length === 1, 'the snowball flies');
  await snap(ctx, '03-snowball');
  const frozen = await until(ctx, 'playerFrozen', 90, 0.1);
  assert(frozen.event && frozen.probe.players[0].ice, 'it freezes the automaton');
  assert(frozen.probe.snowballs.length === 0, 'the snowball is gone');
  await snap(ctx, '04-frozen');
  const thawed = await until(ctx, 'playerThawed', 90, 0.06);
  assert(thawed.event && !thawed.probe.players[0].ice, 'the ice breaks');
  await snap(ctx, '05-thawed');

  // One bursts on the wall, one is melted by a flame.
  await run(ctx, field);
  await run(ctx, (s) => {
    s.stage((state, t) => {
      state.snowballs.push({ id: state.nextId++, x: 7.4, y: 3, dir: 1 });
      state.snowballs.push({ id: state.nextId++, x: 3, y: 5, dir: 1 });
      t.bomb(1, 6, 5, { timer: 12, range: 2 });
    });
  });
  const burst = await until(ctx, 'snowballBurst', 60, 0.05);
  assert(burst.event, 'a snowball bursts');
  await snap(ctx, '06-burst');
  const second = await until(ctx, 'snowballBurst', 60, 0.05);
  assert(second.event && burst.event.melted !== second.event.melted, 'one on the wall, one in the flames');
  await snap(ctx, '07-other-burst');

  // Sliding: over two slabs in a row, up to the wall.
  await run(ctx, field);
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.player(0, { x: 2, y: 3 });
      t.ice(3, 3);
      t.ice(6, 3);
    });
  });
  const slip = await run(ctx, (s) => {
    const right = [{ move: 1, bomb: false }, null, null, null];
    let event = null;
    for (let i = 0; i < 60 && !event; i++) {
      event = s.play(1 / 60, right).find((e) => e.type === 'playerSlipped') ?? null;
    }
    s.play(0.28);
    return { event, probe: s.probe(), sliding: s.state.players[0].slideDir };
  });
  assert(slip.event && slip.sliding !== null, 'it slides');
  assert(slip.probe.players[0].slide > 0.6, `and looks like it (${slip.probe.players[0].slide})`);
  await snap(ctx, '08-sliding');
  const stopped = await run(ctx, (s) => {
    s.play(1.4);
    return { x: s.state.players[0].x, sliding: s.state.players[0].slideDir, slide: s.probe().players[0].slide };
  });
  assert(stopped.sliding === null && Math.abs(stopped.x - 9) < 0.01, `it stops at the wall (${stopped.x})`);
  assert(stopped.slide < 0.1, 'and stands up again');

  // A blast takes a snowman to pieces and leaves its ice; the next one melts the ice.
  await run(ctx, field);
  const gone = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.snowman(5, 3, { dir: 2, reloadTicks: 100 });
      t.bomb(0, 4, 3, { timer: 3, range: 1 });
    });
    const events = s.play(0.16);
    return { died: events.filter((e) => e.type === 'enemyDied').length, probe: s.probe() };
  });
  assert(gone.died === 1 && gone.probe.snowmen.length === 0, 'one blast is enough');
  await snap(ctx, '09-to-pieces');
  const slab = await run(ctx, (s) => {
    s.play(1.2);
    return s.probe();
  });
  assert(slab.ice.length === 1, 'it leaves a slab of ice');
  await snap(ctx, '10-ice');
  const melted = await run(ctx, (s) => {
    s.stage((state, t) => t.bomb(0, 4, 3, { timer: 3, range: 1 }));
    const events = s.play(0.18);
    return { cleared: events.filter((e) => e.type === 'puddleCleared').length, probe: s.probe() };
  });
  assert(melted.cleared === 1 && melted.probe.ice.length === 0, 'a blast melts it');
  await snap(ctx, '11-ice-melted');

  // The mountain: its igloo standing, cracked, in ruins; its avalanches at every moment.
  await open(ctx, 'adventure=12&driver=0&players=4&seed=7');
  const mountain = await run(ctx, (s) => {
    s.stage((state, t) => t.generator({ cooldown: 30 }));
    s.settle(0.8);
    return s.probe();
  });
  assert(mountain.generator?.kind === 'snowman' && mountain.generator.standing, 'the igloo stands');
  assert(mountain.snowmen.length > 0, 'the map has its snowmen');
  assert(mountain.traps.length > 0 && mountain.traps.every((trap) => trap.kind === 'avalanche'), 'and its avalanches');
  await snap(ctx, '12-mountain');
  for (const [name, patch, seconds] of [
    ['13-avalanche-swelling', { stage: 'warning', timer: 6 }, 0.4],
    ['14-avalanche-running', { stage: 'active', timer: 40 }, 0.1],
    ['15-avalanche-down', { stage: 'active', timer: 30 }, 0.4],
  ]) {
    const traps = await run(
      ctx,
      (s, { patch, seconds }) => {
        s.stage((state, t) => {
          for (let i = 0; i < state.adventure.traps.length; i++) t.trap(i, patch);
        });
        s.settle(seconds);
        return s.probe().traps;
      },
      { patch, seconds },
    );
    assert(
      traps.every((trap) => trap.stage === patch.stage && trap.striking === (patch.stage === 'active')),
      `${name}: every avalanche in its stage`,
    );
    await snap(ctx, name);
  }
  const cracked = await run(ctx, (s) => {
    s.stage((state, t) => {
      for (let i = 0; i < state.adventure.traps.length; i++) t.trap(i, { stage: 'idle', timer: 165 });
      const g = state.adventure.generator;
      t.generator({ hp: 1, cooldown: 250 });
      t.player(0, { x: g.cx, y: g.cy + 1 });
    });
    s.settle(0.7);
    return s.probe();
  });
  assert(cracked.generator.cracks > 0, 'cracked');
  assert(!cracked.traps.some((trap) => trap.striking), 'the avalanches have settled');
  await snap(ctx, '16-igloo-cracked');
  const ruins = await run(ctx, (s) => {
    s.stage((state, t) => t.generator({ hp: 0 }));
    s.settle(0.5);
    return s.probe();
  });
  assert(ruins.generator.rubble && !ruins.generator.standing, 'in ruins');
  await snap(ctx, '17-igloo-ruins');

  // A snowman riding a collapsing slab down, and a slab of ice that goes with its floor.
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
      t.snowman(1, 3, { dir: 2 });
    });
    const events = s.play(4.05);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.cause === 'fall').length, probe: s.probe() };
  });
  assert(fall.died === 1, 'the collapse takes it');
  assert(fall.probe.ice.length === 0, 'and it leaves no ice in the pit');
  assert(
    fall.probe.snowmen.some((e) => e.riding),
    'it rides its slab down',
  );
  await snap(ctx, '18-falling');

  // Six of them against six robots: what they cost the frame.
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
  const snowmen = await cost('snowman');
  ctx.log(
    `draw calls / triangles: robots ${robots.drawCalls} / ${robots.triangles}, snowmen ${snowmen.drawCalls} / ${snowmen.triangles}`,
  );
  await snap(ctx, '19-six');
}
