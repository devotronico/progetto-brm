/**
 * The vampires: close-ups of the puppet (gliding with its eyes lit, in the
 * chase, with its power spent, as mist, as a bat), a vampire that comes near a
 * charge, turns into mist, sits out the blast and is flesh again, one hit for
 * the first time that becomes a bat, a bat that drinks the powers of an
 * automaton and is a vampire again, both of them gone for good, the castle with
 * its coffin (standing, cracked, in ruins) and its lances (drawn back, struck),
 * a vampire riding a collapsing slab down, and the draw calls of six vampires,
 * and of six banks of mist, against six robots. Checks the stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/vampires.mjs --out .shots/vampire/actors
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`vampires: ${message}`);
}

export default async function (ctx) {
  // Close up: eyes lit, in the chase, power spent, mist, bat.
  await open(ctx, 'size=7x7&driver=0&round=0&theme=castello');
  const close = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 1, y: 5 });
      t.player(1, { x: 5, y: 1 });
      t.player(2, { x: 5, y: 5 });
      t.player(3, { x: 1, y: 1 });
      t.vampire(3, 4, { dir: 2 });
      t.vampire(3, 2, { dir: 1, chasing: true });
      t.vampire(2, 5, { dir: 2, powerTicks: 400 });
      t.vampire(5, 3, { dir: 2, mistTicks: 200, powerTicks: 800 });
      t.vampire(1, 3, { dir: 2, bat: true, bats: 0 });
    });
    s.settle(0.9);
    return s.probe();
  });
  assert(close.vampires.length === 5, `five vampires on stage, found ${close.vampires.length}`);
  assert(close.enemies.length === 0 && close.ghosts.length === 0, 'the vampires stay with the vampires');
  assert(close.vampires.filter((v) => v.eyes > 0.9).length === 2, 'two of them have their eyes lit');
  const mist = close.vampires.find((v) => v.mist);
  assert(mist && mist.opacity < 0.45, `the mist is see-through (${mist?.opacity})`);
  assert(close.vampires.filter((v) => v.bat).length === 1, 'one is a bat');
  await snap(ctx, '01-close');

  // It walks up to a charge: mist, the blast goes through it, then flesh again.
  await open(ctx, 'size=11x9&driver=0&round=0&theme=castello');
  const misted = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 7 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 1 });
      t.player(3, { x: 9, y: 1 });
      t.vampire(3, 3, { dir: 1 });
      t.bomb(0, 6, 3, { timer: 95, range: 3 });
    });
    let event = null;
    for (let i = 0; i < 40 && !event; i++) event = s.play(1 / 30).find((e) => e.type === 'vampireMisted') ?? null;
    s.play(0.1);
    return { event, probe: s.probe() };
  });
  assert(misted.event, 'it turns into mist near the charge');
  await snap(ctx, '02-misting');
  const blast = await run(ctx, (s) => {
    let blast = null;
    for (let i = 0; i < 60 && !blast; i++) blast = s.play(1 / 30).find((e) => e.type === 'explosion') ?? null;
    s.play(0.1);
    return { blast, probe: s.probe() };
  });
  assert(blast.blast && blast.probe.vampires.length === 1, 'the blast does not hurt the mist');
  assert(blast.probe.vampires[0].mist && !blast.probe.vampires[0].bat, 'still mist');
  await snap(ctx, '03-through-the-blast');
  const flesh = await run(ctx, (s) => {
    let event = null;
    for (let i = 0; i < 200 && !event; i++) {
      s.stage((state, t) => {
        for (let p = 0; p < 4; p++) t.player(p, { invulnTicks: 30 });
      });
      event = s.play(1 / 30).find((e) => e.type === 'vampireReformed') ?? null;
    }
    s.play(0.7);
    return { event, probe: s.probe() };
  });
  assert(flesh.event && !flesh.probe.vampires[0].mist, 'its time is up: flesh again');
  assert(flesh.probe.vampires[0].eyes < 0.1, 'its power is spent: eyes out');
  await snap(ctx, '04-flesh-again');

  // The first blast makes it a bat.
  const field = (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 7 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 1 });
      t.player(3, { x: 9, y: 1 });
      state.enemies.length = 0;
    });
  };
  await run(ctx, field);
  const risen = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.vampire(5, 5, { dir: 2, powerTicks: 500 });
      t.bomb(0, 4, 5, { timer: 3, range: 1 });
    });
    const events = s.play(0.16);
    return { risen: events.filter((e) => e.type === 'batRisen').length, probe: s.probe() };
  });
  assert(risen.risen === 1 && risen.probe.vampires[0].bat, 'the blast makes it a bat');
  await snap(ctx, '05-bat-risen');
  await run(ctx, (s) => s.play(0.9));
  await snap(ctx, '06-bat');

  // The bat touches an automaton: its powers are gone, the bat is a vampire again.
  await run(ctx, field);
  const drained = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.player(0, { x: 5, y: 4, maxBombs: 4, range: 6, speedLevel: 3, shield: true, kick: true });
      t.vampire(5, 2, { dir: 2, bat: true, bats: 0 });
    });
    let event = null;
    for (let i = 0; i < 60 && !event; i++) event = s.play(1 / 30).find((e) => e.type === 'playerDrained') ?? null;
    s.play(0.12);
    return { event, probe: s.probe(), player: s.state.players[0] };
  });
  assert(drained.event && drained.player.alive, 'the touch of the bat does not kill');
  assert(!drained.player.shield && !drained.player.kick && drained.player.maxBombs === 1, 'every power is gone');
  assert(!drained.probe.vampires[0].bat, 'a vampire again');
  await snap(ctx, '07-drained');

  // Gone for good: one that has already been a bat, and a bat.
  await run(ctx, field);
  const gone = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.vampire(3, 5, { dir: 2, powerTicks: 500, bats: 0 });
      t.vampire(7, 5, { dir: 2, bat: true, bats: 0 });
      t.bomb(0, 4, 5, { timer: 3, range: 1 });
      t.bomb(1, 6, 5, { timer: 3, range: 1 });
    });
    const events = s.play(0.14);
    return { died: events.filter((e) => e.type === 'enemyDied').length, probe: s.probe() };
  });
  assert(gone.died === 2 && gone.probe.vampires.length === 0, 'both are gone');
  await snap(ctx, '08-ash');

  // The castle: its coffin standing, cracked, in ruins; its lances drawn back and out.
  await open(ctx, 'adventure=18&driver=0&players=4&seed=7');
  const castle = await run(ctx, (s) => {
    s.stage((state, t) => t.generator({ cooldown: 30 }));
    s.settle(0.8);
    return s.probe();
  });
  assert(castle.generator?.kind === 'vampire' && castle.generator.standing, 'the coffin stands');
  assert(castle.vampires.length > 0, 'the map has its vampires');
  assert(castle.traps.length > 0 && castle.traps.every((trap) => trap.kind === 'lance'), 'and its lances');
  await snap(ctx, '09-castle');
  for (const [name, patch] of [
    ['10-lances-drawn', { stage: 'warning', timer: 10 }],
    ['11-lances-out', { stage: 'active', timer: 30 }],
  ]) {
    const traps = await run(
      ctx,
      (s, patch) => {
        s.stage((state, t) => {
          for (let i = 0; i < state.adventure.traps.length; i++) t.trap(i, patch);
        });
        s.settle(0.3);
        return s.probe().traps;
      },
      patch,
    );
    assert(
      traps.every((trap) => trap.stage === patch.stage && trap.striking === (patch.stage === 'active')),
      `${name}: every lance in its stage`,
    );
    await snap(ctx, name);
  }
  const cracked = await run(ctx, (s) => {
    s.stage((state, t) => {
      for (let i = 0; i < state.adventure.traps.length; i++) t.trap(i, { stage: 'idle', timer: 155 });
      const g = state.adventure.generator;
      t.generator({ hp: 1, cooldown: 250 });
      t.player(0, { x: g.cx, y: g.cy + 1 });
    });
    s.settle(0.7);
    return s.probe();
  });
  assert(cracked.generator.cracks > 0, 'cracked');
  assert(!cracked.traps.some((trap) => trap.striking), 'the lances are back in their niches');
  await snap(ctx, '12-coffin-cracked');
  const ruins = await run(ctx, (s) => {
    s.stage((state, t) => t.generator({ hp: 0 }));
    s.settle(0.5);
    return s.probe();
  });
  assert(ruins.generator.rubble && !ruins.generator.standing, 'in ruins');
  await snap(ctx, '13-coffin-ruins');

  // A vampire riding a collapsing slab down.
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
      t.vampire(1, 3, { dir: 2 });
    });
    const events = s.play(4.05);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.cause === 'fall').length, probe: s.probe() };
  });
  assert(fall.died === 1, 'the collapse takes it, first death or not');
  assert(
    fall.probe.vampires.some((e) => e.riding),
    'it rides its slab down',
  );
  await snap(ctx, '14-falling');

  // Six of them against six robots: what they cost the frame, in flesh and as mist.
  const cost = async (kind, patch = {}) =>
    run(
      ctx,
      (s, { kind, patch }) => {
        s.restart({ size: { cols: 11, rows: 9 }, roundSeconds: 0 });
        s.stage((state, t) => {
          t.clear(1, 1, 9, 7);
          for (let i = 0; i < 6; i++) t[kind](1 + i, 3 + (i % 2) * 2, { dir: 2, reloadTicks: 900, ...patch });
          for (let i = 0; i < 4; i++) t.player(i, { x: 9, y: 1 + i * 2 });
        });
        s.settle(0.3);
        return s.stats();
      },
      { kind, patch },
    );
  const robots = await cost('robot');
  const vampires = await cost('vampire');
  const banks = await cost('vampire', { mistTicks: 200, powerTicks: 800 });
  ctx.log(
    `draw calls / triangles: robots ${robots.drawCalls} / ${robots.triangles}, vampires ${vampires.drawCalls} / ${vampires.triangles}, mist ${banks.drawCalls} / ${banks.triangles}`,
  );
  await snap(ctx, '15-six');
}
