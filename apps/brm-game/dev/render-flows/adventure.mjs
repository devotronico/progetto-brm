/**
 * The adventure on stage: for the first map of every world, the traps in their
 * three moments (idle, warning on the exact cells, striking), the enemy
 * generator idle, gathering its next enemy, sending it out, hit and cracked,
 * and destroyed (rubble), and the team cheering a cleared map. Checks the
 * stage against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/adventure.mjs --out .shots/adventure/actors
 *
 * Optional: ADVENTURE_WORLDS=0,3 limits the worlds; ADVENTURE_THEME=piazza forces a theme.
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`adventure: ${message}`);
}

const WORLDS = (process.env.ADVENTURE_WORLDS ?? '0,1,2,3,4,5,6,7,8,9').split(',').map(Number);
const THEME = process.env.ADVENTURE_THEME ? `&theme=${process.env.ADVENTURE_THEME}` : '';

export default async function (ctx) {
  for (const world of WORLDS) {
    const stage = world * 3;
    await open(ctx, `adventure=${stage}&driver=0&players=4&seed=7${THEME}`);

    // Idle: every trap at rest, the generator breathing.
    const idle = await run(ctx, (s) => {
      s.stage((state, t) => {
        t.generator({ cooldown: 250 });
        state.adventure.traps.forEach((_, i) => t.trap(i, { stage: 'idle', timer: 100 }));
      });
      s.settle(0.8);
      return s.probe();
    });
    assert(idle.generator && idle.generator.standing, `world ${world}: the generator stands`);
    assert(idle.traps.length > 0, `world ${world}: the map has traps`);
    assert(
      idle.traps.every((trap) => trap.stage === 'idle' && !trap.striking),
      `world ${world}: idle traps strike nothing`,
    );
    await snap(ctx, `w${world}-1-idle`);

    // Warning on even traps, striking on odd ones.
    const kinds = await run(ctx, (s) => {
      s.stage((state, t) => {
        state.adventure.traps.forEach((trap, i) => {
          const warning = i % 2 === 0;
          t.trap(i, { stage: warning ? 'warning' : 'active', timer: warning ? 15 : 25 });
        });
      });
      s.settle(0.7);
      return s.probe();
    });
    kinds.traps.forEach((trap, i) => {
      if (i % 2 === 0) assert(trap.stage === 'warning' && !trap.striking, `world ${world}: trap ${i} warns`);
      else
        assert(trap.stage === 'active' && trap.striking, `world ${world}: trap ${i} strikes (${JSON.stringify(trap)})`);
      assert(
        trap.cells > 0 || ['rocket', 'fire', 'avalanche', 'cart', 'lance', 'laser'].includes(trap.kind),
        `world ${world}: trap ${i} has cells`,
      );
    });
    await snap(ctx, `w${world}-2-traps`);

    // The generator gathering its next enemy, then sending it out.
    const charged = await run(ctx, (s) => {
      s.stage((state, t) => {
        state.adventure.traps.forEach((_, i) => t.trap(i, { stage: 'idle', timer: 400 }));
        t.generator({ cooldown: 12 });
      });
      s.settle(0.5);
      const before = s.probe().generator;
      const events = s.play(0.3);
      return { before, spawned: events.filter((e) => e.type === 'enemySpawned').length, after: s.probe() };
    });
    assert(
      charged.before.charge > 0.7,
      `world ${world}: the generator glows before an enemy (${charged.before.charge})`,
    );
    assert(charged.spawned === 1, `world ${world}: it sends out one enemy`);
    await snap(ctx, `w${world}-3-spawn`);

    // A blast reaches it: it flinches and cracks.
    const hit = await run(ctx, (s) => {
      s.stage((state, t) => {
        const g = state.adventure.generator;
        state.enemies = [];
        t.clear(g.cx - 2, g.cy - 1, g.cx + 2, g.cy + 2);
        t.generator({ cooldown: 250, hp: g.maxHp });
        t.bomb(0, g.cx, g.cy + 1, { timer: 2, range: 2 });
      });
      const events = s.play(0.12);
      return { hits: events.filter((e) => e.type === 'generatorHit').length, probe: s.probe() };
    });
    assert(hit.hits === 1, `world ${world}: the blast hits the generator`);
    assert(hit.probe.generator.cracks > 0 && hit.probe.generator.standing, `world ${world}: cracked, still standing`);
    await snap(ctx, `w${world}-4-hit`);

    // The last hit: rubble.
    const destroyed = await run(ctx, (s) => {
      s.stage((state, t) => {
        const g = state.adventure.generator;
        state.enemies = [];
        t.clear(g.cx - 2, g.cy - 1, g.cx + 2, g.cy + 2);
        t.generator({ hp: 1 });
        t.bomb(0, g.cx, g.cy + 1, { timer: 2, range: 2 });
      });
      const events = s.play(0.25);
      return { gone: events.filter((e) => e.type === 'generatorDestroyed').length, probe: s.probe() };
    });
    assert(destroyed.gone === 1, `world ${world}: the generator is destroyed`);
    assert(!destroyed.probe.generator.standing && destroyed.probe.generator.rubble, `world ${world}: rubble left`);
    await snap(ctx, `w${world}-5-destroyed`);
  }

  // The team cheering a cleared map.
  await run(ctx, (s) => {
    s.renderer.celebrateTeam([0, 1, 2, 3]);
    s.settle(1.2);
  });
  await snap(ctx, 'cleared');
}
