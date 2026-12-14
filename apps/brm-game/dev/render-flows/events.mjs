/**
 * Every kind of GameEvent goes through the renderer at least once (staged
 * situations plus an unattended round down to its end), with frames drawn in
 * between. Fails when a kind is never seen or anything throws.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/events.mjs --out .shots/qa-stage/events
 */
import { open, run, snap } from './lib.mjs';

const KINDS = [
  'bombPlaced',
  'bombKicked',
  'bombStopped',
  'explosion',
  'crateIgnited',
  'crateDestroyed',
  'pickupSpawned',
  'pickupCollected',
  'pickupDestroyed',
  'shieldBroken',
  'playerDied',
  'suddenDeathStarted',
  'ringWarning',
  'ringCollapsed',
  'roundEnding',
  'roundOver',
];

export default async function events(ctx) {
  const seen = {};
  const count = (list) => {
    for (const type of list) seen[type] = (seen[type] ?? 0) + 1;
  };

  await open(ctx, 'size=13x9&driver=0&round=0');
  // Lay a charge, kick it away, let it stop; a shield breaks, a pickup is collected and one is blown up.
  count(
    await run(ctx, (s) => {
      s.stage((state, t) => {
        t.clear(1, 1, 11, 7);
        t.player(0, { x: 2, y: 1, kick: true, facing: 1 });
        t.player(1, { x: 1, y: 5, shield: true });
        t.player(2, { x: 9, y: 7 });
        t.player(3, { x: 11, y: 7 });
        t.bomb(3, 3, 1, { timer: 200 });
        t.bomb(3, 1, 3, { timer: 40, range: 3 });
        t.pickup('range', 10, 7);
        t.pickup('speed', 3, 3);
        t.crate(5, 7, 'shield');
      });
      const types = [];
      const push = (list) => types.push(...list.map((e) => e.type));
      push(s.play(0.2, [{ move: 1, bomb: false }, null, { move: 1, bomb: false }, { move: 3, bomb: true }]));
      push(s.play(2.5, []));
      return types;
    }),
  );
  await snap(ctx, 'staged');
  // A crate with loot burns down next to a charge, the loot appears and a later blast destroys it.
  count(
    await run(ctx, (s) => {
      s.stage((state, t) => {
        t.clear(1, 1, 11, 7);
        t.crate(5, 3, 'bomb');
        t.bomb(0, 3, 3, { timer: 5, range: 2 });
        t.bomb(1, 7, 3, { timer: 120, range: 3 });
      });
      const types = [];
      for (const e of s.play(3, [])) types.push(e.type);
      return types;
    }),
  );
  // An unattended round with an early sudden death, down to its end.
  await open(ctx, 'round=4&seed=12');
  const round = await run(ctx, (s) => {
    const types = [];
    for (let k = 0; k < 120 && s.state.phase !== 'over'; k++) {
      for (const e of s.play(0.5)) types.push(e.type);
    }
    return { types, phase: s.state.phase, tick: s.state.tick, winner: s.state.winner };
  });
  count(round.types);
  ctx.log(`unattended round: phase ${round.phase} at tick ${round.tick}, winner ${round.winner}`);
  await run(ctx, (s) => {
    s.renderer.celebrate(s.state.winner);
    s.settle(1.2);
  });
  await snap(ctx, 'round-over');

  ctx.log(`events seen: ${JSON.stringify(seen)}`);
  const missing = KINDS.filter((kind) => !seen[kind]);
  if (missing.length > 0) throw new Error(`events never exercised: ${missing.join(', ')}`);
}
