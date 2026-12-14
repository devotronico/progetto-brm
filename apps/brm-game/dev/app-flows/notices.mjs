/**
 * The notices of controllers coming and going, on the REAL page: on the title, the menu, the
 * how-to, the settings, the lobby, in play and in the pause, they never cover any text or key.
 * In the lobby, whose bottom edge says how to join, they hang from the top, two at most.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/notices.mjs --out .shots/app/notices
 *   (also with --size 1024x600)
 */
import {
  SCREEN_GUARD_MS,
  assertEqual,
  installFakePads,
  plug,
  press,
  ready,
  screenOf,
  waitForScreen,
  watchConsole,
} from './lib.mjs';

/** The notices on screen, and every piece of text or key they cover. */
const notices = (page) =>
  page.evaluate(() => {
    const shown = [...document.querySelectorAll('.mc-toast')].filter((toast) => toast.getClientRects().length > 0);
    const texts = [...document.querySelectorAll('body *')].filter(
      (el) =>
        !el.closest('.mc-toasts') &&
        el.getClientRects().length > 0 &&
        getComputedStyle(el).visibility !== 'hidden' &&
        (el.matches('.mc-keycap, .mc-button') ||
          [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim() !== '')),
    );
    const covered = [];
    for (const toast of shown) {
      const t = toast.getBoundingClientRect();
      for (const el of texts) {
        const b = el.getBoundingClientRect();
        if (b.right > t.left && b.left < t.right && b.bottom > t.top && b.top < t.bottom)
          covered.push(`${toast.textContent.trim()} over "${el.textContent.trim().slice(0, 40)}"`);
      }
    }
    return { shown: shown.map((toast) => toast.textContent.trim()), covered };
  });

export default async function noticesFlow({ page, shot, wait, log }) {
  await page.addInitScript(installFakePads);
  await page.reload();
  const consoleErrors = watchConsole(page);
  await ready(page);
  await wait(500);

  const check = async (name, expected) => {
    await wait(320);
    const found = await notices(page);
    log(`${name}: ${JSON.stringify(found)}`);
    assertEqual(found.covered, [], `${name}: the notices cover nothing`);
    if (expected !== undefined) assertEqual(found.shown, expected, `${name}: the notices shown`);
    await shot(name);
  };
  const gone = () =>
    page.waitForFunction(() => document.querySelectorAll('.mc-toast').length === 0, undefined, { timeout: 6000 });

  await plug(page, 0, true, 'generic');
  await plug(page, 1, true);
  await check('01-title', ['Controller 1 collegato', 'Controller 2 collegato']);
  await gone();

  await press(page, 'Space');
  assertEqual(await screenOf(page), 'menu', 'screen');
  await plug(page, 2, true);
  await check('02-menu');
  await gone();

  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  await press(page, 'Enter');
  assertEqual(await screenOf(page), 'howto', 'screen');
  await plug(page, 2, false);
  await check('03-howto');
  await gone();
  await press(page, 'Escape');

  await press(page, 'ArrowDown');
  await press(page, 'Enter');
  assertEqual(await screenOf(page), 'settings', 'screen');
  await plug(page, 2, true);
  await check('04-settings');
  await gone();
  await press(page, 'Escape');
  await wait(SCREEN_GUARD_MS);

  await press(page, 'ArrowUp');
  await press(page, 'ArrowUp');
  await press(page, 'ArrowUp');
  await press(page, 'Enter');
  assertEqual(await screenOf(page), 'lobby', 'screen');
  await plug(page, 2, false);
  await plug(page, 1, false);
  await plug(page, 0, false);
  // Only the newest two fit above the seats.
  await check('05-lobby-three-notices', ['Controller 2 scollegato', 'Controller 1 scollegato']);
  await gone();
  // The controller that comes is listed last on the bottom line: its notice stays clear of it.
  await plug(page, 0, true);
  await check('06-lobby-one-pad', ['Controller 1 collegato']);
  await gone();

  await press(page, 'Space');
  await press(page, 'Enter');
  await press(page, 'KeyM');
  await press(page, 'Numpad0');
  await press(page, 'KeyP');
  await waitForScreen(page, 'playing', 9000);
  await plug(page, 1, true, 'generic');
  await plug(page, 2, true);
  await check('07-playing', ['Controller 2 collegato', 'Controller 3 collegato']);
  await press(page, 'Escape');
  await check('08-paused');

  assertEqual(await page.evaluate(() => window.__mc.getErrors()), [], 'no uncaught errors');
  assertEqual(consoleErrors, [], 'no console errors');
}
