/**
 * The moles: close-ups of the puppet (wandering with its lamp lit, digging itself in,
 * with its lamp out, under its mound) and of a hole; a mole that feels an automaton,
 * digs, vanishes, raises its mound and bursts out; an automaton swallowed by a hole,
 * a hole that closes and one that a blast makes cave in; a mole blown up; the mine
 * with its shaft (standing, cracked, in ruins) and its carts (rumbling, running,
 * hauled back); a mole riding a collapsing slab down, and the draw calls of six
 * moles against six robots. Checks the stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/moles.mjs --out .shots/mole/actors
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`moles: ${message}`);
}

/** Plays until an event of `type` comes, for at most `steps` sixtieths of a second; null if it does not. */
const until = (ctx, type, steps = 180, tail = 0) =>
  run(
    ctx,
    (s, { type, steps, tail }) => {
      let event = null;
      for (let i = 0; i < steps && !event; i++) event = s.play(1 / 60).find((e) => e.type === type) ?? null;
      if (event && tail > 0) s.play(tail);
      return { event, probe: s.probe(), holes: s.state.holes.length };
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
    state.holes.length = 0;
  });
};

export default async function (ctx) {
  // Close up: ready, digging, spent, from the front and from the side; under a mound; a hole; one unseen.
  await open(ctx, 'size=7x7&driver=0&round=0&theme=miniera');
  const close = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 1, y: 5 });
      t.player(1, { x: 5, y: 3 });
      t.player(2, { x: 5, y: 5 });
      t.player(3, { x: 1, y: 1 });
      t.mole(3, 4, { dir: 2 });
      t.mole(1, 3, { dir: 1, aimTicks: 12 });
      t.mole(3, 2, { dir: 2, powerTicks: 170 });
      t.mole(5, 1, { dir: 3, powerTicks: 170 });
      t.mole(3, 1, { dir: 2, underTicks: 100, moundTicks: 14 });
      t.mole(4, 5, { dir: 2, underTicks: 100 });
      t.hole(3, 5);
      t.hole(4, 3);
    });
    s.settle(0.7);
    return s.probe();
  });
  assert(close.moles.length === 6, `six moles, found ${close.moles.length}`);
  assert(close.enemies.length === 0 && close.snowmen.length === 0, 'the moles stay with the moles');
  assert(close.moles.filter((m) => m.shown).length === 4, 'four of them above the ground');
  assert(close.moles.filter((m) => m.lamp > 0.9 && m.shown).length === 2, 'two of those with their lamp lit');
  assert(close.moles.filter((m) => m.mound > 0.5).length === 2, 'a heap where one digs and where one comes out');
  assert(close.moles.filter((m) => !m.shown && m.mound === 0).length === 1, 'and one that nothing gives away');
  assert(close.holes.length === 2, 'two holes');
  await snap(ctx, '01-close');

  // It feels somebody behind the crates, digs, vanishes, raises its mound and bursts out.
  await open(ctx, 'size=11x9&driver=0&round=0&theme=miniera');
  await run(ctx, field);
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.player(0, { x: 8, y: 3 });
      t.player(2, { x: 9, y: 3 });
      for (let y = 1; y <= 5; y++) t.cell(5, y, 2);
      t.mole(4, 3, { dir: 1 });
    });
  });
  const digging = await until(ctx, 'moleDigging', 90, 0.3);
  assert(digging.event && digging.probe.moles[0].mound > 0.3, 'it digs, throwing up a heap');
  await snap(ctx, '02-digging');
  const dived = await until(ctx, 'moleDived', 60, 0.45);
  assert(dived.event && !dived.probe.moles[0].shown, 'it is gone');
  await snap(ctx, '03-under');
  const mound = await until(ctx, 'moleMound', 240, 0.7);
  assert(mound.event && mound.probe.moles[0].mound > 0.7 && !mound.probe.moles[0].shown, 'a mound trembles');
  assert(mound.event.cx > 5, 'on the other side of the crates');
  await snap(ctx, '04-mound');
  await run(ctx, (s) => s.stage((state, t) => t.player(0, { x: 9, y: 5 })));
  const out = await until(ctx, 'moleSurfaced', 60, 0.12);
  assert(out.event && out.probe.moles[0].shown, 'it bursts out');
  await snap(ctx, '05-out');
  const calm = await run(ctx, (s) => {
    s.play(0.6);
    return s.probe().moles[0];
  });
  assert(calm.shown && calm.mound === 0 && calm.lamp < 0.2, `it stands there, its lamp out (${JSON.stringify(calm)})`);
  await snap(ctx, '06-spent');

  // An automaton walks into a hole.
  await run(ctx, field);
  const fallen = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.player(0, { x: 4, y: 3 });
      t.hole(5, 3);
    });
    const right = [{ move: 1, bomb: false }, null, null, null];
    let event = null;
    for (let i = 0; i < 60 && !event; i++) {
      event = s.play(1 / 60, right).find((e) => e.type === 'playerDied') ?? null;
    }
    s.play(0.3);
    return { event, probe: s.probe() };
  });
  assert(fallen.event?.cause === 'hole', 'it falls in');
  assert(fallen.probe.players[0].phase === 'falling' && fallen.probe.players[0].y < -0.1, 'and sinks');
  await snap(ctx, '07-swallowed');
  const swallowed = await run(ctx, (s) => {
    s.play(0.5);
    return s.probe();
  });
  assert(!swallowed.players[0].shown, 'gone down the hole');

  // A hole closes by itself; a blast makes another one cave in.
  await run(ctx, field);
  await run(ctx, (s) =>
    s.stage((state, t) => {
      t.hole(3, 3, 24);
      t.hole(7, 3);
      t.bomb(1, 6, 3, { timer: 40, range: 1 });
    }),
  );
  const closed = await until(ctx, 'holeClosed', 60, 0.05);
  assert(closed.event && closed.probe.holes.length === 1, 'the old hole closes');
  await snap(ctx, '08-hole-closed');
  const caved = await until(ctx, 'puddleCleared', 60, 0.08);
  assert(caved.event?.kind === 'hole' && caved.probe.holes.length === 0, 'the blast fills the other');
  await snap(ctx, '09-hole-blown');

  // A blast takes a mole, which leaves its hole.
  await run(ctx, field);
  const gone = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.mole(5, 3, { dir: 2, powerTicks: 200 });
      t.bomb(0, 4, 3, { timer: 3, range: 1 });
    });
    const events = s.play(0.16);
    return { died: events.filter((e) => e.type === 'enemyDied').length, probe: s.probe() };
  });
  assert(gone.died === 1 && gone.probe.moles.length === 0, 'one blast is enough');
  await snap(ctx, '10-blown-up');
  const hole = await run(ctx, (s) => {
    s.play(1.2);
    return s.probe();
  });
  assert(hole.holes.length === 1, 'it leaves a hole');
  await snap(ctx, '11-hole');

  // The mine: its shaft standing, cracked, in ruins; its carts at every moment.
  await open(ctx, 'adventure=15&driver=0&players=4&seed=7');
  const mine = await run(ctx, (s) => {
    s.stage((state, t) => t.generator({ cooldown: 30 }));
    s.settle(0.8);
    return s.probe();
  });
  assert(mine.generator?.kind === 'mole' && mine.generator.standing, 'the shaft stands');
  assert(mine.moles.length > 0, 'the map has its moles');
  assert(mine.traps.length > 0 && mine.traps.every((trap) => trap.kind === 'cart'), 'and its carts');
  await snap(ctx, '12-mine');
  for (const [name, patch, seconds] of [
    ['13-cart-rumbling', { stage: 'warning', timer: 6 }, 0.4],
    ['14-cart-running', { stage: 'active', timer: 40 }, 0.1],
    ['15-cart-out', { stage: 'active', timer: 30 }, 0.4],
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
      `${name}: every cart in its stage`,
    );
    await snap(ctx, name);
  }
  const cracked = await run(ctx, (s) => {
    s.stage((state, t) => {
      for (let i = 0; i < state.adventure.traps.length; i++) t.trap(i, { stage: 'idle', timer: 150 });
      const g = state.adventure.generator;
      t.generator({ hp: 1, cooldown: 250 });
      t.player(0, { x: g.cx, y: g.cy + 1 });
    });
    s.settle(0.7);
    return s.probe();
  });
  assert(cracked.generator.cracks > 0, 'cracked');
  assert(!cracked.traps.some((trap) => trap.striking), 'the carts are back in their tunnels');
  await snap(ctx, '16-shaft-cracked');
  const ruins = await run(ctx, (s) => {
    s.stage((state, t) => t.generator({ hp: 0 }));
    s.settle(0.5);
    return s.probe();
  });
  assert(ruins.generator.rubble && !ruins.generator.standing, 'in ruins');
  await snap(ctx, '17-shaft-ruins');

  // A mole riding a collapsing slab down, and a hole that goes with its floor.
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
      t.mole(1, 3, { dir: 2, powerTicks: 600 });
      t.hole(1, 5);
    });
    const events = s.play(4.05);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.cause === 'fall').length, probe: s.probe() };
  });
  assert(fall.died === 1, 'the collapse takes it');
  assert(fall.probe.holes.length === 0, 'and the hole with it');
  assert(
    fall.probe.moles.some((e) => e.riding),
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
          for (let i = 0; i < 6; i++) t[kind](1 + i, 3 + (i % 2) * 2, { dir: 2, reloadTicks: 900, powerTicks: 900 });
          for (let i = 0; i < 4; i++) t.player(i, { x: 9, y: 1 + i * 2 });
        });
        s.settle(0.3);
        return s.stats();
      },
      kind,
    );
  const robots = await cost('robot');
  const moles = await cost('mole');
  ctx.log(
    `draw calls / triangles: robots ${robots.drawCalls} / ${robots.triangles}, moles ${moles.drawCalls} / ${moles.triangles}`,
  );
  await snap(ctx, '19-six');
}
