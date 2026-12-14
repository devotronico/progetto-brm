/**
 * Rounds restart cleanly: GPU resources (renderer.info.memory) and scene objects
 * stay flat across ten rounds of the same arena, across a second tour of every
 * arena, and across dispose() + createRenderer(); exactly one canvas; nothing of
 * the previous round left visible on stage.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/memory.mjs --out .shots/qa-stage/memory
 */
import { open, run, snap } from './lib.mjs';

export default async function memory(ctx) {
  const failures = [];
  await open(ctx, 'quality=high&seed=7');

  const result = await run(ctx, (s) => {
    const sample = () => {
      const stats = s.stats();
      const probe = s.probe();
      return {
        geometries: stats.geometries,
        textures: stats.textures,
        programs: stats.programs,
        objects: probe.objects,
        visible: probe.visible,
        canvases: document.querySelectorAll('canvas').length,
      };
    };
    // Ten rounds of the same arena and seed, each one busy for a moment (charges, blasts, effects).
    const same = [];
    for (let i = 0; i < 10; i++) {
      s.restart({ arena: 0, seed: 7, theme: null, size: null });
      s.driver = true;
      s.play(2);
      s.restart({ arena: 0, seed: 7 });
      s.settle(0.1);
      same.push(sample());
    }
    // Two tours of every arena.
    const tours = [[], []];
    for (const tour of tours) {
      for (let a = 0; a < s.arenas.length; a++) {
        s.restart({ arena: a, seed: 40 + a });
        s.play(1.5);
        s.restart({ arena: a, seed: 40 + a });
        s.settle(0.1);
        tour.push(sample());
      }
    }
    // Back to the first arena after the tours, then a brand new renderer on the same round.
    s.restart({ arena: 0, seed: 7 });
    s.settle(0.1);
    const reused = sample();
    const fresh = [];
    for (let i = 0; i < 5; i++) {
      s.recreate();
      s.restart({ arena: 0, seed: 7 });
      s.settle(0.1);
      fresh.push(sample());
    }
    return { same, tours, reused, fresh };
  });

  const keys = ['geometries', 'textures', 'objects', 'visible'];
  const flat = (list, from, label) => {
    for (let i = from + 1; i < list.length; i++) {
      for (const key of keys) {
        if (list[i][key] !== list[from][key])
          failures.push(`${label}: ${key} ${list[from][key]} -> ${list[i][key]} (step ${i})`);
      }
    }
  };
  ctx.log(
    `same arena, 10 rounds: ${result.same.map((r) => `${r.geometries}g/${r.textures}t/${r.programs}p/${r.objects}o/${r.visible}v`).join(' ')}`,
  );
  flat(result.same, 1, 'same arena');
  for (const [t, tour] of result.tours.entries()) {
    ctx.log(
      `tour ${t + 1}: ${tour.map((r) => `${r.geometries}g/${r.textures}t/${r.programs}p/${r.objects}o/${r.visible}v`).join(' ')}`,
    );
  }
  // The first tour builds the kit of each theme once (kept for the life of the renderer); the second adds nothing.
  const lastOfFirst = result.tours[0][result.tours[0].length - 1];
  for (const [a, r] of result.tours[1].entries()) {
    for (const key of ['geometries', 'textures']) {
      if (r[key] !== lastOfFirst[key])
        failures.push(`arena ${a} on the second tour: ${key} ${lastOfFirst[key]} -> ${r[key]}`);
    }
    for (const key of ['objects', 'visible']) {
      if (r[key] !== result.tours[0][a][key])
        failures.push(`arena ${a} on the second tour: ${key} ${result.tours[0][a][key]} -> ${r[key]}`);
    }
  }
  ctx.log(`first arena again: ${JSON.stringify(result.reused)}`);
  ctx.log(
    `dispose + create x5: ${result.fresh.map((r) => `${r.geometries}g/${r.textures}t/${r.programs}p/${r.objects}o/${r.visible}v/${r.canvases}c`).join(' ')}`,
  );
  flat(result.fresh, 0, 'dispose + create');
  for (const r of [...result.same, ...result.fresh]) {
    if (r.canvases !== 1) failures.push(`${r.canvases} canvases on the page`);
  }
  // A renderer that played every arena shows the same objects as a fresh one on the same round.
  if (result.reused.visible !== result.fresh[0].visible) {
    failures.push(
      `visible objects after the tours ${result.reused.visible}, on a fresh renderer ${result.fresh[0].visible}`,
    );
  }
  await snap(ctx, 'fresh');

  if (failures.length > 0)
    throw new Error(`memory: ${failures.length} problem(s):\n  ${failures.slice(0, 12).join('\n  ')}`);
}
