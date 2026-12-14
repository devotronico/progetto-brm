/**
 * Real page, real renderer: one short match driven through the debug hook, with captures of
 * mid-round action, the sudden-death warning and collapse, the round end and the match end.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/real-match.mjs --out .shots/app/real-match
 *
 * Set ARENA (index into the catalogue order used below) to try another arena.
 */
const ARENAS = [
  'piazza-grande',
  'orto-stretto',
  'molo-lungo',
  'fontana-vecchia',
  'tetti-e-comignoli',
  'parco-delle-lucciole',
];

export default async function realMatch({ page, shot, wait, log }) {
  const arenaId = ARENAS[Number(process.env.ARENA ?? 2)] ?? ARENAS[0];
  await page.waitForFunction(() => window.__mc !== undefined, null, { timeout: 30_000 });
  await wait(1500);
  await page.keyboard.press('Space');
  await wait(400);

  await page.evaluate((arena) => {
    window.__mc.startMatch(
      {
        participants: [
          { kind: 'human', slot: 0, device: 'kb1' },
          { kind: 'bot', slot: 1, difficulty: 'normal' },
          { kind: 'bot', slot: 2, difficulty: 'hard' },
          { kind: 'bot', slot: 3, difficulty: 'easy' },
        ],
        arenaId: arena,
        roundsToWin: 1,
        roundSeconds: 60,
      },
      7,
    );
  }, arenaId);

  const facts = () =>
    page.evaluate(() => {
      const s = window.__mc.getState();
      return {
        screen: window.__mc.getScreen(),
        tick: s?.tick ?? null,
        phase: s?.phase ?? null,
        alive: s ? s.players.filter((p) => p.alive).length : null,
        bombs: s?.bombs.length ?? null,
        flames: s?.flames.length ?? null,
        warningRing: s?.collapse.warningRing ?? null,
        collapsed: s?.collapse.collapsedRings ?? null,
        errors: window.__mc.getErrors(),
      };
    });
  const forward = (seconds) => page.evaluate((s) => window.__mc.fastForward(s), seconds);

  await wait(1200);
  await shot('01-countdown');
  await page.waitForFunction(() => window.__mc.getScreen() === 'playing', null, { timeout: 15_000 });

  // Make the human useful for the camera: lay a charge and step aside.
  await page.keyboard.press('Space');
  await page.keyboard.down('KeyD');
  await wait(450);
  await page.keyboard.up('KeyD');
  await page.keyboard.down('KeyS');
  await wait(450);
  await page.keyboard.up('KeyS');
  await wait(1300);
  await shot('02-first-blast');
  log(`first blast: ${JSON.stringify(await facts())}`);

  // Look for a frame with several flames on screen.
  for (let i = 0; i < 40; i++) {
    await forward(0.5);
    const f = await facts();
    if (f.phase !== 'playing' || (f.flames ?? 0) >= 6) break;
  }
  await wait(150);
  await shot('03-action');
  log(`action: ${JSON.stringify(await facts())}`);

  // Sudden death: warning, then collapse (only if the round is still running).
  let f = await facts();
  if (f.phase === 'playing') {
    const toWarning = Math.max(0, (60 * 60 + 90 - f.tick) / 60);
    await forward(toWarning);
    await wait(400);
    await shot('04-ring-warning');
    log(`warning: ${JSON.stringify(await facts())}`);
    await forward(1.6);
    await wait(250);
    await shot('05-ring-collapse');
    log(`collapse: ${JSON.stringify(await facts())}`);
  }

  for (let i = 0; i < 60; i++) {
    f = await facts();
    if (f.phase === 'over' || f.screen !== 'playing') break;
    await forward(2);
  }
  await wait(1800);
  await shot('06-round-end');
  log(`round end: ${JSON.stringify(await facts())}`);
  await wait(6500);
  await shot('07-match-end');
  log(`match end: ${JSON.stringify(await facts())}`);
}
