/**
 * "What the player sees is what the simulation says", checked on the scene
 * objects tick by tick (StageRenderer.probe()), with a few captures:
 *  - flames: the drawn cells are exactly the lethal cells of state.flames, on every tick;
 *  - crates: standing / burning exactly as long as the state says, then the loot appears;
 *  - charges: on their cell, pierce marked, flashing before they blow, a kicked one sliding where the state says;
 *  - shield, the flicker of the invulnerability after it breaks, a dead automaton gone;
 *  - sudden death: the warned ring for all of its ticks, collapsed cells never standing as floor,
 *    the automata on them shown falling;
 *  - interpolation: a walking automaton and a sliding charge move by even steps at 144, 75 and 50 fps,
 *    and nothing rubber-bands when a round starts.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/truth.mjs --out .shots/qa-stage/truth
 */
import { open, run, snap } from './lib.mjs';

function check(ctx, failures, name, result) {
  const problems = result.problems ?? [];
  ctx.log(`${problems.length === 0 ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(result.facts ?? {})}`);
  for (const p of problems.slice(0, 6)) ctx.log(`       ${p}`);
  if (problems.length > 0) failures.push(`${name}: ${problems.length} problem(s), first: ${problems[0]}`);
}

export default async function truth(ctx) {
  const failures = [];
  await open(ctx, 'size=13x9&driver=0&round=0');

  // ── Blasts: a chain, a pierce charge through crates with loot, a plain one stopped by a crate. ──
  check(
    ctx,
    failures,
    'flames, crates and loot tick by tick',
    await run(ctx, (s) => {
      s.stage((state, t) => {
        t.clear(1, 1, 11, 7);
        t.player(0, { x: 1, y: 7 });
        t.player(1, { x: 11, y: 7 });
        t.player(2, { x: 1, y: 1, shield: true });
        t.player(3, { x: 11, y: 1 });
        t.bomb(0, 3, 3, { timer: 30, range: 3 });
        t.bomb(1, 5, 3, { timer: 200, range: 2 });
        t.bomb(2, 5, 5, { timer: 200, range: 4, pierce: true });
        for (const cx of [7, 8, 9]) t.crate(cx, 5, cx === 8 ? 'range' : cx === 9 ? 'kick' : null);
        t.crate(7, 3, 'bomb');
        t.crate(9, 3);
        t.bomb(3, 8, 3, { timer: 80, range: 2 });
        t.pickup('speed', 3, 7);
      });
      const { cols } = s.state;
      const problems = [];
      const sorted = (list) => [...list].sort((a, b) => a - b).join(',');
      let flameTicks = 0;
      let maxFlames = 0;
      let crateFireTicks = 0;
      let lootSeen = 0;
      for (let k = 0; k < 150; k++) {
        s.step(1);
        s.settle(1 / 60);
        const state = s.state;
        const probe = s.probe();
        const lethal = sorted(state.flames.map((f) => f.cy * cols + f.cx));
        const drawn = sorted(probe.flames);
        if (lethal !== drawn) problems.push(`tick ${state.tick}: flames drawn [${drawn}] but lethal [${lethal}]`);
        if (state.flames.length > 0) flameTicks += 1;
        maxFlames = Math.max(maxFlames, state.flames.length);
        const crates = sorted(state.grid.flatMap((c, i) => (c === 2 ? [i] : [])));
        if (crates !== sorted(probe.arena.crates))
          problems.push(`tick ${state.tick}: crates drawn [${sorted(probe.arena.crates)}] but in the grid [${crates}]`);
        const burning = sorted(state.burning.map((b) => b.cy * cols + b.cx));
        if (burning !== sorted(probe.arena.burning))
          problems.push(`tick ${state.tick}: burning drawn [${sorted(probe.arena.burning)}] but [${burning}]`);
        if (state.burning.length > 0) crateFireTicks += 1;
        const pickups = sorted(state.pickups.map((p) => p.id));
        if (pickups !== sorted(probe.pickups.map((p) => p.id)))
          problems.push(
            `tick ${state.tick}: pickups drawn [${sorted(probe.pickups.map((p) => p.id))}] but [${pickups}]`,
          );
        lootSeen = Math.max(lootSeen, state.pickups.length);
        for (const bomb of state.bombs) {
          const view = probe.charges.find((c) => c.id === bomb.id);
          if (!view) {
            problems.push(`tick ${state.tick}: charge ${bomb.id} not drawn`);
            continue;
          }
          const dx = Math.abs(view.x - (bomb.x - (cols - 1) / 2));
          const dz = Math.abs(view.z - (bomb.y - (state.rows - 1) / 2));
          if (dx > 1e-6 || dz > 1e-6)
            problems.push(`tick ${state.tick}: charge ${bomb.id} drawn ${dx.toFixed(3)},${dz.toFixed(3)} off its cell`);
          if (view.pierce !== bomb.pierce)
            problems.push(`tick ${state.tick}: charge ${bomb.id} pierce mark ${view.pierce}`);
          if (bomb.timer < 8 && view.flash <= 0)
            problems.push(`tick ${state.tick}: charge ${bomb.id} not flashing ${bomb.timer} ticks before going off`);
        }
        if (probe.charges.length !== state.bombs.length)
          problems.push(
            `tick ${state.tick}: ${probe.charges.length} charges drawn, ${state.bombs.length} in the state`,
          );
        const shield = probe.players[2];
        if (state.players[2].shield !== shield.shield)
          problems.push(`tick ${state.tick}: shield bubble ${shield.shield}, state ${state.players[2].shield}`);
      }
      return {
        problems,
        facts: { flameTicks, maxFlames, crateFireTicks, lootSeen, pickupsAtEnd: s.state.pickups.map((p) => p.kind) },
      };
    }),
  );
  await snap(ctx, 'after-blasts');

  // ── The flash of a charge about to blow, and the pierce mark, side by side. ──
  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 11, 7);
      t.bomb(0, 4, 4, { timer: 140, range: 2 });
      t.bomb(1, 6, 4, { timer: 30, range: 2, pierce: true });
      t.bomb(2, 8, 4, { timer: 7, range: 2 });
    });
    s.step(1);
    s.settle(0.05);
  });
  await snap(ctx, 'charges-fuse');

  // ── A kicked charge slides where the state says, frame by frame at 144 fps. ──
  check(
    ctx,
    failures,
    'kicked charge',
    await run(ctx, (s) => {
      s.stage((state, t) => {
        t.clear(1, 1, 11, 7);
        t.player(0, { x: 2, y: 3, kick: true, facing: 1 });
        t.bomb(1, 3, 3, { timer: 140 });
      });
      const problems = [];
      const frames = s.display(220, 144, [{ move: 1, bomb: false }]);
      const bombId = s.state.bombs[0]?.id;
      const xs = frames.map((f) => f.charges.find((c) => c.id === bombId)?.x ?? NaN);
      // Steps between frames while it slides: even, never backwards, never a jump.
      const steps = [];
      for (let i = 1; i < xs.length; i++) steps.push(xs[i] - xs[i - 1]);
      const moving = steps.filter((d) => d > 1e-6);
      const expected = 7.5 / 144;
      for (const [i, d] of steps.entries()) {
        if (d < -1e-6) problems.push(`frame ${i}: the charge went back by ${(-d).toFixed(4)}`);
        if (d > expected * 1.6)
          problems.push(`frame ${i}: the charge jumped ${d.toFixed(4)} (expected ${expected.toFixed(4)})`);
      }
      const bomb = s.state.bombs[0];
      const endX = bomb.x - (s.state.cols - 1) / 2;
      if (Math.abs(xs[xs.length - 1] - endX) > 1e-6)
        problems.push(`rests drawn at ${xs[xs.length - 1]} but the state says ${endX}`);
      if (bomb.slideDir !== null) problems.push('still sliding after 220 frames');
      return {
        problems,
        facts: {
          from: xs[0],
          to: xs[xs.length - 1],
          restsOn: bomb.x,
          movingFrames: moving.length,
          meanStep: +(moving.reduce((a, b) => a + b, 0) / Math.max(1, moving.length)).toFixed(4),
          expected: +expected.toFixed(4),
        },
      };
    }),
  );

  // ── A walking automaton: even steps at 144, 75 and 50 fps; no snap at tick boundaries. ──
  for (const fps of [144, 75, 50]) {
    check(
      ctx,
      failures,
      `walk at ${fps} fps`,
      await run(
        ctx,
        (s, fps) => {
          s.stage((state, t) => {
            t.clear(1, 1, 11, 7);
            t.player(0, { x: 1, y: 3, facing: 1 });
          });
          const problems = [];
          const frames = s.display(Math.round(fps * 1.4), fps, [{ move: 1, bomb: false }]);
          const xs = frames.map((f) => f.players[0].x);
          const expected = 3.6 / fps;
          let worst = 0;
          // From the second frame after it starts moving (the first one only covers part of a frame).
          const start = xs.findIndex((x) => x > xs[0] + 1e-6);
          for (let i = Math.max(1, start + 2); i < xs.length; i++) {
            const d = xs[i] - xs[i - 1];
            if (d < -1e-6) problems.push(`frame ${i}: walked back by ${(-d).toFixed(4)}`);
            worst = Math.max(worst, Math.abs(d - expected) / expected);
          }
          if (start < 0) problems.push('the automaton never moved');
          if (worst > 0.05) problems.push(`uneven steps: worst deviation ${(worst * 100).toFixed(1)}% of a frame step`);
          return {
            problems,
            facts: {
              frames: xs.length,
              from: +xs[0].toFixed(3),
              to: +xs[xs.length - 1].toFixed(3),
              worstDeviation: +(worst * 100).toFixed(2) + '%',
            },
          };
        },
        fps,
      ),
    );
  }

  // ── New round: the automata appear on their spawn from the first frame (no sliding over from the old spot). ──
  check(
    ctx,
    failures,
    'round start without rubber-banding',
    await run(ctx, (s) => {
      s.stage((state, t) => {
        t.clear(1, 1, 11, 7);
        t.player(0, { x: 6, y: 4 });
      });
      s.display(30, 144, [{ move: 1, bomb: false }]);
      s.restart({ seed: 33 });
      const problems = [];
      const frames = s.display(5, 144, []);
      const { cols, rows } = s.state;
      for (const [i, f] of frames.entries()) {
        for (const [k, p] of s.state.players.entries()) {
          const dx = Math.abs(f.players[k].x - (p.x - (cols - 1) / 2));
          const dz = Math.abs(f.players[k].z - (p.y - (rows - 1) / 2));
          if (dx > 1e-6 || dz > 1e-6)
            problems.push(`frame ${i}: player ${k} drawn ${dx.toFixed(3)},${dz.toFixed(3)} away from its spawn`);
        }
      }
      return { problems, facts: { frames: frames.length } };
    }),
  );

  // ── Shield breaks: bubble gone, the automaton flickers for the invulnerability, then stays. A death removes it. ──
  check(
    ctx,
    failures,
    'shield, invulnerability, death',
    await run(ctx, (s) => {
      s.restart({ seed: 7 });
      s.stage((state, t) => {
        t.clear(1, 1, 11, 7);
        t.player(1, { x: 5, y: 5, shield: true });
        t.player(3, { x: 7, y: 3 });
        t.bomb(0, 5, 3, { timer: 3, range: 3 });
      });
      const problems = [];
      let hiddenFrames = 0;
      let shownFrames = 0;
      let invulnTicks = 0;
      for (let k = 0; k < 110; k++) {
        s.step(1);
        s.settle(1 / 60);
        const p = s.state.players[1];
        const view = s.probe().players[1];
        if (!p.alive) problems.push('the shielded automaton died');
        if (p.invulnTicks > 0) {
          invulnTicks += 1;
          if (view.shown) shownFrames += 1;
          else hiddenFrames += 1;
        } else if (k > 5 && !view.shown) problems.push(`tick ${s.state.tick}: hidden with no invulnerability left`);
        if (view.shield !== p.shield)
          problems.push(`tick ${s.state.tick}: bubble ${view.shield} but shield ${p.shield}`);
      }
      if (hiddenFrames < 6 || shownFrames < 6)
        problems.push(`no visible flicker during the invulnerability (${shownFrames} shown, ${hiddenFrames} hidden)`);
      const dead = s.state.players[3];
      const deadView = s.probe().players[3];
      if (dead.alive) problems.push('the automaton in the blast survived');
      if (deadView.shown || deadView.phase !== 'gone')
        problems.push(`a dead automaton is still on stage (${JSON.stringify(deadView)})`);
      return { problems, facts: { invulnTicks, shownFrames, hiddenFrames, dead: deadView.phase } };
    }),
  );

  // ── Sudden death: the warning covers the ring for all of its ticks; collapsed cells never stand as floor. ──
  await open(ctx, 'size=13x11&driver=0&round=1&seed=9');
  check(
    ctx,
    failures,
    'ring warning and collapse',
    await run(ctx, (s) => {
      s.stage((state, t) => {
        t.player(0, { x: 1, y: 1 });
        t.player(1, { x: 3, y: 5 });
        t.player(2, { x: 11, y: 9 });
        t.player(3, { x: 6, y: 5 });
      });
      const problems = [];
      const { cols, rows } = s.state;
      const ring = (i, k) => {
        const cx = i % cols;
        const cy = (i - cx) / cols;
        return (
          cx > 0 &&
          cy > 0 &&
          cx < cols - 1 &&
          cy < rows - 1 &&
          Math.min(cx - 1, cy - 1, cols - 2 - cx, rows - 2 - cy) === k
        );
      };
      let warnTicks = 0;
      let longestWait = 0;
      const waiting = new Map();
      let fallers = 0;
      for (let k = 0; k < 60 * 12 && s.state.collapse.collapsedRings < 2; k++) {
        s.step(1);
        s.settle(1 / 60);
        const state = s.state;
        const probe = s.probe();
        const w = state.collapse.warningRing;
        if (w >= 0) {
          warnTicks += 1;
          const expected = state.grid
            .flatMap((c, i) => (c !== 3 && ring(i, w) ? [i] : []))
            .sort((a, b) => a - b)
            .join(',');
          const shown = [...probe.arena.warned].sort((a, b) => a - b).join(',');
          if (expected !== shown)
            problems.push(`tick ${state.tick}: warned cells [${shown}] but the ring is [${expected}]`);
        }
        const standing = new Set([...probe.arena.doomed, ...probe.arena.dropping]);
        for (const [i, c] of state.grid.entries()) {
          if (c !== 3 || i % cols === 0 || i % cols === cols - 1 || i < cols || i >= cols * (rows - 1)) continue;
          if (probe.arena.doomed.includes(i)) {
            const n = (waiting.get(i) ?? 0) + 1;
            waiting.set(i, n);
            longestWait = Math.max(longestWait, n);
          }
          if (!standing.has(i) && probe.arena.crates.includes(i))
            problems.push(`tick ${state.tick}: a crate still stands on pit ${i}`);
        }
        for (const [n, p] of state.players.entries()) {
          if (p.alive || p.deathCause !== 'fall' || p.deathTick !== state.tick) continue;
          fallers += 1;
          const view = probe.players[n];
          if (view.phase !== 'falling' || !view.shown)
            problems.push(`tick ${state.tick}: player ${n} fell but is drawn ${JSON.stringify(view)}`);
        }
      }
      if (warnTicks < 2 * 180) problems.push(`only ${warnTicks} ticks of warning for two rings`);
      // A collapsed slab may wait for the wave at most a quarter of a second.
      if (longestWait > 16) problems.push(`a collapsed slab stood waiting for ${longestWait} frames`);
      return {
        problems,
        facts: { warnTicks, longestWaitFrames: longestWait, fallers, rings: s.state.collapse.collapsedRings },
      };
    }),
  );
  // The first frames after the second collapse, and a moment later.
  await run(ctx, (s) => s.settle(0.05));
  await snap(ctx, 'collapse-at-once');
  await run(ctx, (s) => s.settle(0.3));
  await snap(ctx, 'collapse-later');

  if (failures.length > 0) throw new Error(`truth: ${failures.length} check(s) failed:\n  ${failures.join('\n  ')}`);
}
