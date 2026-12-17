/**
 * M3: every screen once, with a screenshot of each and a check that nothing sticks out of
 * the window or gets cut. Run it at each supported size:
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/tour.mjs --size 1024x600 --out .shots/app/tour-1024x600
 *   (also 1280x720, 1920x1080, 2560x1080)
 */
import {
  assert,
  assertEqual,
  expectNoErrors,
  expectScreen,
  playOutMatch,
  press,
  pressTimes,
  ready,
  renderLog,
  stateOf,
  textOf,
  waitForScreen,
} from './lib.mjs';

/** Fails when part of the interface is outside the window, or a box clips what it holds. */
async function expectTidy(page, label) {
  const problems = await page.evaluate(() => {
    const found = new Set();
    const width = window.innerWidth;
    const height = window.innerHeight;
    for (const el of document.querySelectorAll('.mc-ui *')) {
      // Decorations (garlands, the fuse of the logo) are allowed to bleed off the edges.
      if (!(el instanceof HTMLElement) || el.closest('[aria-hidden="true"]') !== null) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden') continue;
      const name = el.className.toString().split(' ')[0] || el.tagName.toLowerCase();
      if (rect.left < -1 || rect.top < -1 || rect.right > width + 1 || rect.bottom > height + 1) {
        found.add(
          `${name} is outside the window (${Math.round(rect.left)},${Math.round(rect.top)} to ${Math.round(rect.right)},${Math.round(rect.bottom)})`,
        );
      }
      if (style.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) found.add(`${name} clips its content`);
      if (style.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 1)
        found.add(`${name} clips its content vertically`);
    }
    return [...found].slice(0, 10);
  });
  assertEqual(problems, [], `${label}: layout`);
}

export default async function tour({ page, shot, wait, log }) {
  await ready(page);
  const visit = async (name, settle = 700) => {
    await wait(settle);
    await expectTidy(page, name);
    await shot(name);
  };

  await visit('01-title', 1400);

  await press(page, 'Space');
  await expectScreen(page, 'menu');
  await visit('02-menu');

  await pressTimes(page, 'KeyS', 3);
  await press(page, 'Space');
  await expectScreen(page, 'maps');
  await visit('03-maps');
  await press(page, 'Space');
  await expectScreen(page, 'editor');
  await visit('03-editor');
  // A new map is not saved: back to the options, then two presses to leave.
  await pressTimes(page, 'Escape', 3);
  await expectScreen(page, 'maps');
  await press(page, 'Escape');
  await expectScreen(page, 'menu');

  await press(page, 'KeyS');
  await press(page, 'Space');
  await expectScreen(page, 'howto');
  await visit('03-howto');
  await press(page, 'Escape');

  await press(page, 'KeyS');
  await press(page, 'Space');
  await expectScreen(page, 'settings');
  await visit('04-settings');
  await press(page, 'Escape');

  await pressTimes(page, 'KeyW', 5);
  await press(page, 'Space');
  await expectScreen(page, 'lobby');
  await press(page, 'Space');
  await press(page, 'Enter');
  await pressTimes(page, 'KeyW', 2);
  await press(page, 'KeyD');
  await pressTimes(page, 'KeyS', 2);
  await visit('05-lobby');
  // On a player's seat the hint says how to give it back; below the seat are its controls.
  await pressTimes(page, 'KeyW', 5);
  assertEqual(
    await textOf(page, '.mc-lobby__hints .mc-hint'),
    'Direzioni: sposta il cursore · Giù: cambia i comandi · Tasto azione: libera il posto · Esc o Select: indietro',
    'seat hint',
  );
  await visit('05-lobby-seat', 250);
  // The seat waiting for a controller, then the longest name of a scheme, then back to WASD.
  await press(page, 'KeyS');
  await press(page, 'KeyA');
  await visit('05-lobby-awaiting', 250);
  await press(page, 'KeyA');
  assertEqual(
    await textOf(page, '.mc-lobby:not(.mc-room) .mc-seat__control'),
    'Tastiera · Tastierino',
    'the longest scheme name',
  );
  await visit('05-lobby-controls', 250);
  await pressTimes(page, 'KeyD', 2);
  assertEqual(await textOf(page, '.mc-lobby:not(.mc-room) .mc-seat__control'), 'Tastiera · WASD', 'back to WASD');
  await pressTimes(page, 'KeyS', 4);

  await press(page, 'KeyP');
  await expectScreen(page, 'countdown');
  await wait(1100);
  await expectTidy(page, 'countdown');
  await shot('06-countdown');

  await waitForScreen(page, 'playing');
  await page.evaluate(() => window.__mc.fastForward(25));
  log(`after 25 s: ${(await stateOf(page)).players.filter((player) => player.alive).length} players alive`);
  if ((await stateOf(page)).phase === 'playing') {
    await visit('07-playing', 500);

    // The window changes size in the middle of a round: the interface and the view insets follow.
    const size = page.viewportSize();
    const insetBefore = (await renderLog(page)).insets.top;
    await page.setViewportSize({ width: Math.round(size.width * 0.85), height: Math.round(size.height * 0.85) });
    await wait(300);
    await expectTidy(page, 'playing in a smaller window');
    // The HUD scales with the window down to its minimum type size (10px), and below 800px its
    // cards may go on two rows: either way the inset follows the HUD.
    const insetSmaller = (await renderLog(page)).insets.top;
    const hudBottom = await page.evaluate(() =>
      Math.ceil(document.querySelector('.mc-hud').getBoundingClientRect().bottom),
    );
    assertEqual(
      insetSmaller,
      hudBottom,
      `the HUD inset follows the HUD in a smaller window (${insetBefore} then ${insetSmaller})`,
    );
    await page.setViewportSize(size);
    await wait(300);
    assertEqual((await renderLog(page)).insets.top, insetBefore, 'and comes back with it');

    await press(page, 'Escape');
    await expectScreen(page, 'paused');
    await visit('08-paused', 500);
    await pressTimes(page, 'KeyS', 2);
    await press(page, 'Space');
    await visit('09-abandon', 500);
    await press(page, 'Escape');
    await press(page, 'Escape');
    await expectScreen(page, 'playing');
  }

  await page.evaluate(() => window.__mc.fastForward(400));
  await waitForScreen(page, ['roundEnd', 'matchEnd']);
  await page.waitForFunction(
    () => document.querySelector('.mc-result--round')?.getClientRects().length > 0,
    undefined,
    { timeout: 4000 },
  );
  await visit('10-round-end', 900);

  await wait(300);
  await press(page, 'Space');
  await playOutMatch(page, log);
  await visit('11-match-end', 1500);
  await expectNoErrors(page);
}
