/**
 * Pulcinella and its tricks: close-ups of the puppet (ambling, running, the
 * firecracker beside it), its marionette walk and its run after an automaton
 * it sees, a crate raised out of the floor in front of a charge about to blow
 * (and burning like any crate), a Pulcinella taken out by a blast (scraps,
 * confetti, its hat flying off) and the firecracker it leaves, the firecracker
 * kicked away and going off, a raised crate in every theme, the puppet booth of
 * Napoli (standing, cracked, in ruins), a Pulcinella riding a collapsing slab
 * down, and the draw calls of six Pulcinellas against six robots. Checks the
 * stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/pulcinella.mjs --out .shots/pulcinella/actors
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`pulcinella: ${message}`);
}

const THEMES = [
  'piazza',
  'giardino',
  'molo',
  'tetti',
  'cimitero',
  'villa',
  'napoli',
  'fiaba',
  'deserto',
  'astronave',
  'laboratorio',
];

export default async function (ctx) {
  // Close up: one facing the camera, one to the side running, a firecracker.
  await open(ctx, 'size=7x7&driver=0&round=0');
  const close = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      t.player(0, { x: 1, y: 5 });
      t.player(1, { x: 5, y: 1 });
      t.player(2, { x: 5, y: 5 });
      t.player(3, { x: 1, y: 1 });
      t.pulcinella(3, 3, { dir: 2 });
      t.pulcinella(2, 1, { dir: 1, chasing: true });
      t.firecracker(4, 4, 90);
    });
    s.settle(0.9);
    return s.probe();
  });
  assert(close.pulcinellas.length === 2, `two Pulcinellas on stage, found ${close.pulcinellas.length}`);
  assert(
    close.enemies.length === 0 && close.robots.length === 0 && close.mummies.length === 0,
    'the Pulcinellas stay with the Pulcinellas',
  );
  const cracker = close.charges.find((c) => c.firecracker);
  assert(cracker && close.charges.length === 1, 'the firecracker is drawn with the charges');
  assert(cracker.fuse < 0.95 && cracker.fuse > 0.3, `its fuse has burnt down a little (${cracker.fuse})`);
  assert(close.mines.length === 0, 'the firecracker is no mine');
  await snap(ctx, '01-close');

  // Walking after the nearest automaton, then running after one it sees.
  await open(ctx, 'size=11x9&driver=0&round=0');
  const walk = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 9, y: 7 });
      t.player(1, { x: 9, y: 6 });
      t.player(2, { x: 8, y: 7 });
      t.player(3, { x: 9, y: 5 });
      t.pulcinella(1, 1, { dir: 1 });
      t.pulcinella(2, 3, { dir: 2 });
    });
    s.play(0.55);
    return s.probe();
  });
  assert(walk.pulcinellas.length === 2 && walk.pulcinellas.every((p) => !p.chasing), 'they amble along');
  await snap(ctx, '02-walk');
  const chase = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 8, y: 3 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 7 });
      t.player(3, { x: 9, y: 1 });
      t.pulcinella(3, 3, { dir: 1 });
    });
    const events = s.play(0.5);
    return { spotted: events.filter((e) => e.type === 'enemySpotted').length, probe: s.probe() };
  });
  assert(chase.spotted >= 1 && chase.probe.pulcinellas[0].chasing, 'it sees automaton 0 and runs');
  await snap(ctx, '03-run');

  // A charge about to blow along its row: up comes a crate between them.
  const raise = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 7 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 1 });
      t.player(3, { x: 9, y: 1 });
      t.pulcinella(4, 3, { dir: 2, crates: 3 });
      t.bomb(0, 7, 3, { timer: 55, range: 3 });
    });
    const before = s.probe().arena.crateSlots;
    const events = s.play(0.1);
    const raised = events.filter((e) => e.type === 'crateRaised');
    s.play(0.08);
    const probe = s.probe();
    return { raised, before, probe, cell: 3 * s.state.cols + 5 };
  });
  assert(raise.raised.length === 1 && raise.raised[0].cx === 5 && raise.raised[0].cy === 3, 'a crate on (5, 3)');
  assert(raise.probe.arena.crates.includes(raise.cell), 'the crate is on stage');
  assert(raise.probe.arena.rising.includes(raise.cell), 'it is coming up out of the floor');
  assert(raise.probe.pulcinellas[0].gesturing, 'Pulcinella conjures it up');
  assert(raise.probe.pulcinellas[0].crates === 2, 'two crates left');
  assert(raise.probe.arena.crateSlots.drawn === raise.before.drawn + 1, 'one more crate slot drawn');
  await snap(ctx, '04-raising');
  const raised = await run(ctx, (s) => {
    s.play(0.55);
    return s.probe();
  });
  assert(raised.arena.rising.length === 0, 'the crate has settled');
  await snap(ctx, '05-raised');
  const burnt = await run(ctx, (s) => {
    const events = s.play(0.3);
    return {
      blasts: events.filter((e) => e.type === 'explosion').length,
      probe: s.probe(),
      cell: 3 * s.state.cols + 5,
    };
  });
  assert(burnt.blasts === 1 && burnt.probe.arena.burning.includes(burnt.cell), 'the raised crate burns like any');
  assert(burnt.probe.pulcinellas.length === 1, 'the crate saved it');
  await snap(ctx, '06-crate-burning');
  const gone = await run(ctx, (s) => {
    s.play(0.7);
    return { probe: s.probe(), cell: 3 * s.state.cols + 5 };
  });
  assert(!gone.probe.arena.crates.includes(gone.cell), 'and burns down');
  // It has crates left: the next charge gets another one, in the slot the burnt crate left.
  const again = await run(ctx, (s) => {
    const before = s.probe().arena.crateSlots;
    s.stage((state, t) => {
      const pulcinella = state.enemies.find((e) => e.kind === 'pulcinella');
      Object.assign(pulcinella, { x: 4, y: 3, moving: false, chasing: false });
      t.bomb(0, 7, 3, { timer: 40, range: 3 });
    });
    s.play(0.1);
    return { before, probe: s.probe() };
  });
  assert(again.probe.arena.rising.length === 1, 'a second crate comes up');
  assert(again.probe.arena.crateSlots.drawn === again.before.drawn, 'in the slot of the burnt one');

  // Taken out by a blast: scraps, confetti, the hat flying off, and the firecracker it leaves.
  const killed = await run(ctx, (s) => {
    s.restart();
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 1, y: 1 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 7 });
      t.player(3, { x: 9, y: 1 });
      t.pulcinella(5, 5, { dir: 2, crates: 0 });
      t.bomb(0, 3, 5, { timer: 2, range: 3 });
    });
    const events = s.play(0.18);
    return {
      died: events.filter((e) => e.type === 'enemyDied' && e.puddle === 'firecracker').length,
      probe: s.probe(),
    };
  });
  assert(killed.died === 1, 'the blast takes it and it leaves its firecracker');
  assert(killed.probe.pulcinellas.length === 0, 'no Pulcinella left');
  assert(killed.probe.hats === 1, 'its hat flies off');
  assert(
    killed.probe.charges.some((c) => c.firecracker),
    'a firecracker on stage',
  );
  await snap(ctx, '07-burst');
  const left = await run(ctx, (s) => {
    s.play(0.9);
    return s.probe();
  });
  assert(left.charges.length === 1 && left.charges[0].firecracker, 'the firecracker stays');
  await snap(ctx, '08-firecracker');

  // Automaton 0 with the kick sends it sliding; it goes off with its crown of stars.
  const kick = await run(ctx, (s) => {
    s.restart();
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      t.player(0, { x: 2, y: 5, kick: true, facing: 1 });
      t.player(1, { x: 9, y: 7 });
      t.player(2, { x: 1, y: 7 });
      t.player(3, { x: 9, y: 1 });
      t.firecracker(3, 5, 70);
    });
    const events = s.play(0.32, [{ move: 1, bomb: false }]);
    return { kicked: events.filter((e) => e.type === 'bombKicked').length, probe: s.probe() };
  });
  assert(kick.kicked === 1, 'the firecracker is kicked');
  await snap(ctx, '09-kicked');
  const fuse = await run(ctx, (s) => {
    s.play(0.5, [{ move: 3, bomb: false }]);
    return s.probe();
  });
  assert(fuse.charges[0]?.fuse < 0.4, `the fuse is nearly gone (${fuse.charges[0]?.fuse})`);
  await snap(ctx, '10-fuse-short');
  const bang = await run(ctx, (s) => {
    let events = [];
    for (let i = 0; i < 90 && !events.some((e) => e.type === 'explosion'); i++) events = s.play(1 / 60);
    s.play(0.12);
    return { blasts: events.filter((e) => e.type === 'explosion' && e.range === 9).length, probe: s.probe() };
  });
  assert(bang.blasts === 1, 'it goes off with the reach of maxed-out gunpowder');
  assert(bang.probe.charges.length === 0, 'the firecracker is gone');
  await snap(ctx, '11-bang');

  // A raised crate looks like the theme's own crate everywhere.
  const themes = [];
  for (const theme of THEMES) {
    await open(ctx, `size=11x9&driver=0&round=0&theme=${theme}`);
    const shown = await run(ctx, (s) => {
      s.stage((state, t) => {
        t.clear(1, 1, 9, 7);
        t.player(0, { x: 1, y: 7 });
        t.player(1, { x: 9, y: 7 });
        t.player(2, { x: 1, y: 1 });
        t.player(3, { x: 9, y: 1 });
        t.pulcinella(4, 3, { dir: 2 });
        t.bomb(0, 7, 3, { timer: 40, range: 3 });
        t.crate(3, 5);
      });
      s.play(0.12);
      const rising = s.probe();
      s.play(0.5);
      return { rising, settled: s.probe(), cell: 3 * s.state.cols + 5 };
    });
    themes.push(theme);
    assert(shown.rising.arena.rising.includes(shown.cell), `${theme}: the crate comes up`);
    assert(shown.settled.arena.crates.includes(shown.cell), `${theme}: the crate stands`);
    if (theme === 'giardino' || theme === 'laboratorio' || theme === 'napoli') await snap(ctx, `12-theme-${theme}`);
  }

  // The puppet booth of Napoli: standing, cracked, in ruins; the map with its Pulcinellas.
  await open(ctx, 'adventure=6&driver=0&players=4&seed=7');
  const booth = await run(ctx, (s) => {
    s.stage((state, t) => t.generator({ cooldown: 30 }));
    s.settle(0.8);
    return s.probe();
  });
  assert(booth.generator?.kind === 'pulcinella' && booth.generator.standing, 'the booth stands');
  assert(booth.pulcinellas.length > 0, 'the map has its Pulcinellas');
  await snap(ctx, '13-napoli');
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
  await snap(ctx, '14-booth-cracked');
  const ruins = await run(ctx, (s) => {
    s.stage((state, t) => t.generator({ hp: 0 }));
    s.settle(0.5);
    return s.probe();
  });
  assert(ruins.generator.rubble && !ruins.generator.standing, 'in ruins');
  await snap(ctx, '15-booth-ruins');

  // A Pulcinella riding a collapsing slab down.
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
      t.pulcinella(1, 3, { dir: 2 });
    });
    const events = s.play(4.05);
    return { died: events.filter((e) => e.type === 'enemyDied' && e.cause === 'fall').length, probe: s.probe() };
  });
  assert(fall.died === 1, 'the collapse takes it');
  assert(
    fall.probe.pulcinellas.some((e) => e.riding),
    'it rides its slab down',
  );
  await snap(ctx, '16-falling');

  // Six Pulcinellas against six robots: what they cost the frame.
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
  const pulcinellas = await cost('pulcinella');
  ctx.log(
    `draw calls / triangles: robots ${robots.drawCalls} / ${robots.triangles}, pulcinellas ${pulcinellas.drawCalls} / ${pulcinellas.triangles}`,
  );
  // One mesh more per puppet than a robot (its hat): one draw call more, two with the shadow pass.
  assert(pulcinellas.drawCalls <= robots.drawCalls + 12, 'no more than a draw call more per Pulcinella and pass');
  await snap(ctx, '17-six');
  ctx.log(`themes checked: ${themes.join(', ')}`);
}
