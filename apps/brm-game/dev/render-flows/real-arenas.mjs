/**
 * The real page, every arena: a whole four-CPU match (one round) with an early
 * sudden death, captured during the ring warning, right after the collapse and
 * at the celebration. Fails on any page error, console error or debug-hook error.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/render-flows/real-arenas.mjs --out .shots/qa-stage/arenas
 *
 * ARENAS=piazza-grande,molo-lungo limits the run to some arenas.
 */
const ALL = [
  'piazza-grande',
  'orto-stretto',
  'molo-lungo',
  'fontana-vecchia',
  'tetti-e-comignoli',
  'parco-delle-lucciole',
];
const ROUND_SECONDS = 6;

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

export default async function realArenas({ page, shot, wait, log }) {
  const arenas = process.env.ARENAS ? process.env.ARENAS.split(',') : ALL;
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.waitForFunction(() => window.__mc !== undefined, null, { timeout: 30_000 });
  await wait(800);

  const facts = () =>
    page.evaluate(() => {
      const s = window.__mc.getState();
      return {
        screen: window.__mc.getScreen(),
        tick: s?.tick ?? null,
        roundTicks: s?.roundTicks ?? null,
        phase: s?.phase ?? null,
        alive: s ? s.players.filter((p) => p.alive).length : null,
        deaths: s ? s.players.filter((p) => !p.alive).map((p) => p.deathCause) : null,
        bombs: s?.bombs.length ?? null,
        flames: s?.flames.length ?? null,
        collapse: s ? { ...s.collapse } : null,
        pits: s ? s.grid.filter((c) => c === 3).length : null,
        canvases: document.querySelectorAll('canvas').length,
        errors: window.__mc.getErrors(),
      };
    });
  const forward = (seconds) => page.evaluate((s) => window.__mc.fastForward(s), seconds);

  for (const [n, arenaId] of arenas.entries()) {
    await page.evaluate(
      ([arena, seed, seconds]) =>
        window.__mc.startMatch(
          {
            participants: [
              { kind: 'bot', slot: 0, difficulty: 'hard' },
              { kind: 'bot', slot: 1, difficulty: 'normal' },
              { kind: 'bot', slot: 2, difficulty: 'easy' },
              { kind: 'bot', slot: 3, difficulty: 'normal' },
            ],
            arenaId: arena,
            roundsToWin: 1,
            roundSeconds: seconds,
          },
          seed,
        ),
      [arenaId, 101 + n, ROUND_SECONDS],
    );
    await wait(300);
    let f = await facts();
    assert(f.roundTicks === ROUND_SECONDS * 60, `${arenaId}: round started (${JSON.stringify(f)})`);

    // Half a second into the first warning, then let the page draw it live for a moment.
    await forward(Math.max(0, (f.roundTicks + 30 - f.tick) / 60));
    await wait(350);
    f = await facts();
    log(`${arenaId} warning: ${JSON.stringify({ tick: f.tick, alive: f.alive, collapse: f.collapse })}`);
    if (f.phase === 'playing' && f.collapse.warningRing >= 0) await shot(`${arenaId}-warning`);

    // Right after the first collapse.
    for (let i = 0; i < 20 && f.phase === 'playing' && f.collapse.collapsedRings === 0; i++) {
      await forward(0.25);
      f = await facts();
    }
    await wait(450);
    f = await facts();
    log(
      `${arenaId} collapse: ${JSON.stringify({ tick: f.tick, alive: f.alive, pits: f.pits, deaths: f.deaths, collapse: f.collapse })}`,
    );
    await shot(`${arenaId}-collapse`);

    // To the end of the round, drawing a frame now and then.
    for (let i = 0; i < 120; i++) {
      f = await facts();
      if (f.phase !== 'playing' || f.screen !== 'playing') break;
      await forward(1);
      await wait(30);
    }
    await wait(1600);
    f = await facts();
    log(
      `${arenaId} end: ${JSON.stringify({ screen: f.screen, tick: f.tick, phase: f.phase, alive: f.alive, deaths: f.deaths, rings: f.collapse?.collapsedRings })}`,
    );
    await shot(`${arenaId}-end`);
    assert(f.errors.length === 0, `${arenaId}: no errors on the debug hook (${f.errors.join(' | ')})`);
    assert(consoleErrors.length === 0, `${arenaId}: no console errors (${consoleErrors.join(' | ')})`);
    assert(f.canvases === 1, `${arenaId}: exactly one canvas (${f.canvases})`);
    // Back to the title before the next arena.
    await wait(5000);
  }
}
