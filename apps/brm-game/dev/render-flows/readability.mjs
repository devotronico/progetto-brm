/**
 * Readability at game distance, on the real arena of every theme with the HUD
 * room left at the top: the four automata (one shielded, one blinking after a
 * broken shield, one just knocked out), all six pickups, a plain and a pierce
 * charge, flames, a burning crate, crates, walls and collapsed cells side by side.
 * Every automaton in play carries its seat glyph (the cue that does not rely on
 * colour), the knocked-out one is gone, the shield shows. Before that, the name
 * tags over a round start as the app plays it. One more capture through a
 * deuteranopia filter (colour-blind players).
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/readability.mjs --out .shots/qa-stage/read
 */
import { open, run, snap } from './lib.mjs';

const THEMES = [
  ['piazza', 0],
  ['giardino', 1],
  ['molo', 2],
  ['tetti', 4],
];

/** Builds the line-up on whatever layout the arena has. Runs in the page. */
function lineUp(s) {
  s.stage((state, t) => {
    const { cols, rows } = state;
    t.clear(1, 1, cols - 2, rows - 2);
    state.tick = 600;
    const free = (cy) => {
      const cells = [];
      for (let cx = 1; cx < cols - 1; cx++) if (state.grid[cy * cols + cx] === 0) cells.push(cx);
      return cells;
    };
    const pick = (cells, n) => {
      const step = Math.max(1, Math.floor(cells.length / n));
      return Array.from({ length: n }, (_, i) => cells[Math.min(cells.length - 1, i * step)]);
    };
    // Row 1: the four automata.
    const top = pick(
      free(1).filter((cx) => cx > 1 && cx < cols - 2),
      4,
    );
    top.forEach((cx, i) => t.player(i, { x: cx, y: 1, facing: 2 }));
    t.player(1, { shield: true });
    t.player(2, { invulnTicks: 593 });
    // Row 3: all six pickups.
    const kinds = ['bomb', 'range', 'speed', 'kick', 'pierce', 'shield'];
    pick(free(3), 6).forEach((cx, i) => t.pickup(kinds[i], cx, 3));
    // Row 5: charges, flames, a burning crate.
    const mid = free(5);
    t.bomb(0, mid[0], 5, { timer: 120 });
    t.bomb(3, mid[1], 5, { timer: 30, pierce: true });
    const fire = mid.slice(3, 7);
    for (const cx of fire) state.flames.push({ cx, cy: 5, timer: 20, owner: 1 });
    const burn = mid[mid.length - 1];
    t.crate(burn, 5);
    state.burning.push({ cx: burn, cy: 5, timer: 18 });
    state.flames.push({ cx: burn, cy: 5, timer: 18, owner: 2 });
    // Row 7: crates; row rows-2: collapsed cells next to floor.
    for (const cx of pick(free(7), 5)) t.crate(cx, 7);
    for (const cx of free(rows - 2).slice(0, 4)) t.cell(cx, rows - 2, 3);
  });
  // Knock one automaton out by a flame on its cell, then let the pops settle.
  s.state.flames.push({ cx: Math.round(s.state.players[3].x), cy: 1, timer: 4, owner: 0 });
  s.step(1);
  s.settle(0.9);
  return {
    alive: s.state.players.map((p) => p.alive),
    probe: s.probe().players.map((p) => ({ shown: p.shown, phase: p.phase, shield: p.shield })),
    glyphs: s.probe().tags.map((t) => t.glyph),
  };
}

/**
 * Name tags over a round start as the app plays it: up and readable through the
 * countdown (the round does not tick yet and the app renders with alpha 0), gone
 * by the earliest possible blast (a charge laid on tick 0 blows on tick
 * bombFuseTicks), then only the seat glyph stays above every head.
 */
async function nameTags(ctx, failures) {
  await open(ctx, `arena=0&driver=0&round=0&seed=3`);
  const seen = await run(ctx, (s) => {
    const look = (when) => {
      const tags = s.probe().tags;
      return {
        when,
        tick: s.state.tick,
        tags: tags.filter((t) => t.tag).length,
        glyphs: tags.filter((t) => t.glyph).length,
      };
    };
    const out = [];
    for (let i = 0; i < 60; i++) s.renderer.render(0, 1 / 60);
    out.push(look('countdown'));
    s.step(90);
    s.renderer.render(0, 1 / 60);
    out.push(look('early'));
    s.step(144 - 90);
    s.renderer.render(0, 1 / 60);
    out.push(look('first blast'));
    s.step(300);
    s.renderer.render(0.5, 1 / 60);
    out.push(look('later'));
    return out;
  });
  ctx.log(`name tags: ${JSON.stringify(seen)}`);
  const [countdown, early, blast, later] = seen;
  if (countdown.tags !== 4 || countdown.glyphs !== 0)
    failures.push(`countdown shows ${countdown.tags} tags, ${countdown.glyphs} glyphs`);
  if (early.tags !== 4) failures.push(`tick ${early.tick} shows ${early.tags} tags`);
  if (blast.tags !== 0 || blast.glyphs !== 4)
    failures.push(`first possible blast (tick ${blast.tick}) shows ${blast.tags} tags, ${blast.glyphs} glyphs`);
  if (later.tags !== 0 || later.glyphs !== 4)
    failures.push(`tick ${later.tick} shows ${later.tags} tags, ${later.glyphs} glyphs`);
}

export default async function readability(ctx) {
  const failures = [];
  await nameTags(ctx, failures);
  for (const [theme, arena] of THEMES) {
    await open(ctx, `arena=${arena}&driver=0&round=0&seed=3`);
    const facts = await run(
      ctx,
      (s, src) => {
        s.insets({ top: 92, right: 0, bottom: 0, left: 0 });
        return new Function('s', `return (${src})(s)`)(s);
      },
      lineUp.toString(),
    );
    ctx.log(`${theme}: ${JSON.stringify(facts)}`);
    // The seat glyph (the cue that does not rely on colour) is above every automaton in play, and only there.
    facts.alive.forEach((alive, i) => {
      if (facts.glyphs[i] !== alive)
        failures.push(`${theme}: player ${i} ${alive ? 'alive without' : 'out but still with'} its seat glyph`);
    });
    if (facts.probe[3].shown) failures.push(`${theme}: the knocked-out automaton is still on stage`);
    if (!facts.probe[1].shield) failures.push(`${theme}: no shield bubble`);
    await snap(ctx, theme);
  }
  if (failures.length > 0) throw new Error(`readability: ${failures.join('; ')}`);
  // Deuteranopia (Machado et al. 2009, full severity) over the canvas of the first theme.
  await open(ctx, `arena=0&driver=0&round=0&seed=3`);
  await run(
    ctx,
    (s, src) => {
      s.insets({ top: 92, right: 0, bottom: 0, left: 0 });
      new Function('s', `return (${src})(s)`)(s);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '0');
      svg.setAttribute('height', '0');
      svg.innerHTML =
        '<filter id="deutan"><feColorMatrix type="matrix" values="0.367 0.861 -0.228 0 0  0.280 0.673 0.047 0 0  -0.012 0.043 0.969 0 0  0 0 0 1 0"/></filter>';
      document.body.appendChild(svg);
      s.renderer.canvas.style.filter = 'url(#deutan)';
    },
    lineUp.toString(),
  );
  await snap(ctx, 'piazza-deuteranopia');
}
