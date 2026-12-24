/**
 * The keys of the adventure: the four of them beside the other pickups, each with the
 * colour and the glyph of its seat; an automaton blown up whose key shows up a second
 * later and is collected: it springs up on the key's cell; one swallowed by a hole,
 * which comes back upright; a key destroyed by a blast, in the colour of its seat; and
 * the names of the players, back over the head of whoever came back. Checks the stage
 * against the state.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/keys.mjs --out .shots/keys/stage
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`keys: ${message}`);
}

/** Plays until an event of `type` comes, for at most `steps` sixtieths of a second; null if it does not. */
const until = (ctx, type, steps = 180, tail = 0) =>
  run(
    ctx,
    (s, { type, steps, tail }) => {
      let event = null;
      for (let i = 0; i < steps && !event; i++) event = s.play(1 / 60).find((e) => e.type === type) ?? null;
      if (event && tail > 0) s.play(tail);
      return { event, probe: s.probe(), players: s.state.players };
    },
    { type, steps, tail },
  );

/** The first map of the adventure with nothing on it but walls and players; the generator sleeps. */
const quiet = (s) => {
  s.stage((state, t) => {
    t.clear(1, 1, state.cols - 2, state.rows - 2);
    t.generator({ cooldown: 1_000_000 });
    state.adventure.traps.forEach((_, i) => t.trap(i, { stage: 'idle', timer: 1_000_000 }));
  });
};

/** The first `count` free cells of row `cy`. */
const freeCells = (s, { cy, count }) => {
  const cells = [];
  for (let cx = 1; cx < s.state.cols - 1 && cells.length < count; cx++) {
    if (s.state.grid[cy * s.state.cols + cx] === 0) cells.push({ cx, cy });
  }
  return cells;
};

export default async function (ctx) {
  // The four keys beside the six pickups, close up.
  await open(ctx, 'size=7x7&driver=0&round=0&theme=cimitero');
  const close = await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 5, 5);
      ['bomb', 'range', 'speed', 'kick', 'pierce'].forEach((kind, i) => t.pickup(kind, 1 + i, 5));
      t.key(0, 1, 3);
      t.key(1, 2, 3);
      t.key(2, 4, 3);
      t.key(3, 5, 3);
      t.pickup('shield', 3, 1);
    });
    s.settle(0.8);
    return s.probe();
  });
  const keys = close.pickups.filter((pickup) => pickup.kind === 'revive');
  assert(keys.length === 4 && close.pickups.length === 10, `four keys of ten pickups, found ${keys.length}`);
  assert(keys.map((key) => key.owner).join() === '0,1,2,3', 'one for each player');
  assert(
    close.tags.every((tag) => tag.glyph && !tag.tag),
    'the glyph of the seat above each',
  );
  await snap(ctx, '01-close');

  // Blown up: a second later its key, where it was.
  await open(ctx, 'adventure=0&driver=0&players=3&slots=0,3,1');
  await run(ctx, quiet);
  const [a, , , b] = await run(ctx, freeCells, { cy: 5, count: 5 });
  await run(
    ctx,
    (s, { a, b }) => {
      s.stage((state, t) => {
        t.player(0, { x: b.cx, y: b.cy });
        t.player(1, { x: a.cx, y: a.cy });
        t.bomb(1, a.cx, a.cy, { timer: 6, range: 1 });
      });
      s.settle(0.2);
    },
    { a, b },
  );
  const died = await until(ctx, 'playerDied', 60, 0.15);
  assert(died.event?.player === 1, 'the second player is blown up');
  assert(!died.probe.tags[1].glyph && died.probe.pickups.length === 0, 'nothing of it on stage at first');
  await snap(ctx, '02-blown-up');
  const dropped = await until(ctx, 'pickupSpawned', 90, 0.5);
  assert(dropped.event?.kind === 'revive', 'its key shows up');
  assert(dropped.event.cx === a.cx && dropped.event.cy === a.cy, 'where it was');
  assert(dropped.probe.pickups[0]?.owner === 1, 'the key is its own');
  assert(dropped.probe.tags[1].glyph, 'its glyph above the key');
  await snap(ctx, '03-key');

  // Collected: it springs up.
  await run(ctx, (s, a) => s.stage((state, t) => t.player(0, { x: a.cx, y: a.cy })), a);
  const back = await until(ctx, 'playerRevived', 5);
  assert(back.event?.player === 1 && back.event.by === 0, 'the first player brings it back');
  assert(back.probe.players[1].phase === 'alive', 'on stage again');
  assert(back.probe.pickups.length === 0, 'the key is gone');
  // Out of the way without a new stage, which would clear the effects.
  const rising = await run(
    ctx,
    (s, b) => {
      Object.assign(s.state.players[0], { x: b.cx, y: b.cy });
      s.play(0.16);
      return s.probe();
    },
    b,
  );
  assert(rising.players[1].phase === 'alive', 'springing up');
  await snap(ctx, '04-springs-up');
  const standing = await run(ctx, (s) => {
    s.play(2.5);
    return s.probe();
  });
  assert(standing.players[1].shown && Math.abs(standing.players[1].y) < 0.2, 'standing on the floor');
  assert(standing.tags[1].glyph, 'its glyph over its head again');
  await snap(ctx, '05-standing');

  // Swallowed by a hole: it comes back upright, wherever its fall had got.
  await run(
    ctx,
    (s, b) =>
      s.stage((state, t) => {
        t.player(0, { x: b.cx, y: b.cy, invulnTicks: 0 });
        t.hole(b.cx, b.cy, 30);
      }),
    b,
  );
  const fallen = await until(ctx, 'playerDied', 10, 0.2);
  assert(fallen.event?.cause === 'hole', 'swallowed');
  const second = await until(ctx, 'pickupSpawned', 90, 0.3);
  assert(second.event?.kind === 'revive', 'the key of the first player');
  await run(ctx, (s, at) => s.stage((state, t) => t.player(1, { x: at.cx, y: at.cy })), second.event);
  const again = await until(ctx, 'playerRevived', 5, 1.2);
  assert(again.probe.players[0].phase === 'alive' && Math.abs(again.probe.players[0].y) < 0.2, 'upright again');
  await run(ctx, (s, at) => s.stage((state, t) => t.player(1, { x: at.cx, y: at.cy })), a);
  await run(ctx, (s) => s.settle(0.3));
  await snap(ctx, '06-out-of-the-hole');

  // A key destroyed by a blast.
  await run(
    ctx,
    (s, { a, b }) =>
      s.stage((state, t) => {
        t.player(0, { x: 1, y: 1, invulnTicks: 600 });
        t.player(1, { x: 1, y: 1, invulnTicks: 600 });
        t.key(2, b.cx, b.cy);
        t.bomb(0, a.cx + 1, a.cy, { timer: 20, range: 6, pierce: true });
      }),
    { a, b },
  );
  await run(ctx, (s) => s.settle(0.1));
  const lost = await until(ctx, 'pickupDestroyed', 60, 0.08);
  assert(lost.event?.kind === 'revive', 'the blast destroys the key');
  assert(lost.probe.pickups.length === 0 && !lost.probe.tags[2].glyph, 'and its glyph goes with it');
  await snap(ctx, '07-destroyed');
  const late = await run(ctx, (s) => ({ events: s.play(3).map((e) => e.type), alive: s.state.players[2].alive }));
  assert(!late.events.includes('pickupSpawned') && !late.alive, 'no second key');
  ctx.log('keys flow ok');
}
