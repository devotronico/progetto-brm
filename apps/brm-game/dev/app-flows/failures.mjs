/**
 * M2: missing modules - without a renderer the game explains itself and stops,
 * without audio it plays on in silence.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/failures.mjs --out .shots/app/failures
 */
import {
  assert,
  assertEqual,
  errorsOf,
  expectScreen,
  isShown,
  playOutMatch,
  press,
  ready,
  renderLog,
  textOf,
  waitForScreen,
} from './lib.mjs';

export default async function failures({ page, shot, wait, baseUrl, log }) {
  // ── no renderer: a friendly panel, nothing else ──
  await page.goto(`${baseUrl}/dev/app-sandbox.html?debug=1&fail=renderer`);
  await ready(page);
  assert(await isShown(page, '.mc-error'), 'error panel shown');
  const panel = await textOf(page, '.mc-error');
  assert(panel.includes('WebGL non disponibile'), `the panel carries the reason (${panel})`);
  assertEqual(await page.evaluate(() => document.querySelectorAll('canvas').length), 0, 'no canvas');
  assertEqual(
    await page.evaluate(() => document.querySelectorAll('.mc-screen').length),
    0,
    'no game interface behind the panel',
  );
  assert(
    (await errorsOf(page)).some((text) => text.includes('WebGL non disponibile')),
    'the reason is in the error log',
  );
  await press(page, 'Space');
  await press(page, 'Enter');
  assert(await isShown(page, '.mc-error'), 'key presses do not bring a dead game back');
  await wait(300);
  await shot('01-no-renderer');

  // ── no audio: the whole game still works ──
  await page.goto(`${baseUrl}/dev/app-sandbox.html?debug=1&fail=audio`);
  await ready(page);
  await expectScreen(page, 'title');
  assertEqual(await page.evaluate(() => window.__audioLog), undefined, 'the logging audio manager was never created');
  await press(page, 'Space');
  await press(page, 'Space');
  await expectScreen(page, 'lobby');
  await press(page, 'Space');
  await press(page, 'KeyP');
  await waitForScreen(page, 'countdown');
  await waitForScreen(page, 'playing');
  await press(page, 'Escape');
  await expectScreen(page, 'paused');
  await press(page, 'Escape');
  await expectScreen(page, 'playing');
  await page.evaluate(() =>
    window.__mc.startMatch({
      participants: [
        { kind: 'human', slot: 0, device: 'kb1' },
        { kind: 'bot', slot: 1, difficulty: 'hard' },
      ],
      arenaId: 'orto-stretto',
      roundsToWin: 1,
      roundSeconds: 60,
    }),
  );
  await playOutMatch(page, log);
  assertEqual((await renderLog(page)).created, 1, 'the renderer is alive and well');
  assertEqual(await errorsOf(page), [], 'a missing audio manager is not an error for the game');
}
