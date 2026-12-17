/**
 * Pads that browsers read their own way, on the REAL page: a Switch Pro (standard mapping, its
 * letters the other way round), an 8BitDo in D-input mode (buttons in the Android order) and a
 * generic joypad, all at once. Each is read by its letters - the Switch's A confirms and its B
 * goes back, the 8BitDo's Select goes back and its Start pauses while its R2 does not - the
 * hints name what each one carries, and the how-to sheet still fits a row for every kind, with two
 * kinds and with three.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/pad-models.mjs --out .shots/app/pad-models
 */
import {
  ANDROID,
  SCREEN_GUARD_MS,
  SWITCH,
  assert,
  assertEqual,
  expectScreen,
  installFakePads,
  padPress,
  plug,
  ready,
  textOf,
  waitForScreen,
  watchConsole,
} from './lib.mjs';

const focusedButton = (page) => textOf(page, '.mc-menu .mc-button.is-focused');
const humans = (page) =>
  page.evaluate(() => document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat.is-human').length);
const joinItems = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-lobby__join-item')].map((item) => [
      item.querySelector('span')?.textContent.trim(),
      item.querySelector('.mc-keycap')?.textContent.trim(),
    ]),
  );
const controlRows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.mc-controls__row')].map((row) => [
      row.querySelector('.mc-controls__device')?.textContent.trim(),
      ...[...row.querySelectorAll('.mc-keycap')].map((key) => key.textContent.trim()),
    ]),
  );

/** The how-to sheet, Indietro included, fits the 16:9 viewport without scrolling. */
async function expectSheetFits(page, log, rows) {
  const fit = await page.evaluate(() => {
    const screen = document.querySelector('.mc-howto');
    const sheet = document.querySelector('.mc-howto__sheet').getBoundingClientRect();
    return {
      scrollH: screen.scrollHeight,
      clientH: screen.clientHeight,
      top: Math.round(sheet.top),
      bottom: Math.round(sheet.bottom),
      vh: innerHeight,
    };
  });
  log(`how-to with ${rows} rows: ${JSON.stringify(fit)}`);
  assert(
    fit.scrollH <= fit.clientH && fit.top >= 0 && fit.bottom <= fit.vh,
    `the how-to sheet fits ${rows} rows (${JSON.stringify(fit)})`,
  );
}

export default async function padModels({ page, shot, wait, log }) {
  await page.addInitScript(installFakePads);
  await page.reload();
  const consoleErrors = watchConsole(page);
  await ready(page);
  await wait(400);

  // ── a Switch Pro: its B (the bottom button) does not leave the title, its A (the right one) does ──
  await plug(page, 0, true, 'nintendo');
  await padPress(page, 0, SWITCH.b);
  await expectScreen(page, 'title');
  await padPress(page, 0, SWITCH.a);
  await expectScreen(page, 'menu');
  await padPress(page, 0, SWITCH.b);
  await expectScreen(page, 'title');
  await padPress(page, 0, SWITCH.a);
  await expectScreen(page, 'menu');

  // ── an 8BitDo comes too: the how-to has a row for each kind, packed tighter, and still fits ──
  await plug(page, 1, true, 'android');
  await padPress(page, 0, SWITCH.down);
  await padPress(page, 0, SWITCH.down);
  await padPress(page, 0, SWITCH.down);
  await padPress(page, 0, SWITCH.down);
  assertEqual(await focusedButton(page), 'Come si gioca', 'the Switch d-pad moves the cursor');
  await padPress(page, 0, SWITCH.a);
  await expectScreen(page, 'howto');
  assertEqual(
    (await controlRows(page)).slice(4),
    [
      ['Controller', 'Levetta / Croce', 'A / ✕'],
      ['Controller 2', 'Levetta / Croce', 'A / B / X / Y'],
    ],
    'one row for the Switch and the controllers to come, one for the 8BitDo',
  );
  await expectSheetFits(page, log, 6);

  // ── and a generic joypad, plugged in on the how-to: its row appears, and the sheet still fits ──
  await plug(page, 2, true, 'generic');
  assertEqual(
    (await controlRows(page)).slice(4),
    [
      ['Controller', 'Levetta / Croce', 'A / ✕'],
      ['Controller 2', 'Levetta / Croce', 'A / B / X / Y'],
      ['Controller 3', 'Levetta / Croce', 'Pulsanti 1–4'],
    ],
    'one row for the Switch and the controllers to come, one for the 8BitDo, one for the generic joypad',
  );
  await expectSheetFits(page, log, 7);
  await wait(350);
  await shot('01-howto-three-kinds');
  await padPress(page, 1, ANDROID.select);
  await expectScreen(page, 'menu');

  // ── the lobby names what each one carries; the 8BitDo joins with Y, the Switch with A ──
  await padPress(page, 0, SWITCH.up);
  await padPress(page, 0, SWITCH.up);
  await padPress(page, 0, SWITCH.up);
  await padPress(page, 0, SWITCH.up);
  await padPress(page, 0, SWITCH.a);
  await expectScreen(page, 'lobby');
  assertEqual(
    (await joinItems(page)).slice(4),
    [
      ['Controller 1', 'A / ✕'],
      ['Controller 2', 'A / B / X / Y'],
      ['Controller 3', 'Pulsanti 1–4'],
    ],
    'the join line',
  );
  await padPress(page, 1, ANDROID.y);
  assertEqual(await humans(page), 1, 'the 8BitDo joined with Y');
  await padPress(page, 0, SWITCH.a);
  assertEqual(await humans(page), 2, 'the Switch joined with A');
  await padPress(page, 0, SWITCH.b);
  assertEqual(await humans(page), 1, 'its B gave the seat back');
  await expectScreen(page, 'lobby');
  await padPress(page, 0, SWITCH.a);
  assertEqual(await humans(page), 2, 'and A takes one again');
  await wait(350);
  await shot('02-lobby');

  // ── the 8BitDo's Start starts the match; in the round its R2 and Select do not pause, Start does ──
  await padPress(page, 1, ANDROID.start);
  await expectScreen(page, 'countdown');
  await waitForScreen(page, 'playing', 8000);
  await padPress(page, 1, ANDROID.r2);
  await padPress(page, 1, ANDROID.select);
  await expectScreen(page, 'playing');
  await padPress(page, 1, ANDROID.start);
  await expectScreen(page, 'paused');
  await wait(SCREEN_GUARD_MS);
  await padPress(page, 1, ANDROID.select);
  await expectScreen(page, 'playing');
  // The Switch pauses with +, and its B resumes.
  await padPress(page, 0, SWITCH.plus);
  await expectScreen(page, 'paused');
  await wait(SCREEN_GUARD_MS);
  await padPress(page, 0, SWITCH.b);
  await expectScreen(page, 'playing');

  assertEqual(await page.evaluate(() => window.__mc.getErrors()), [], 'no uncaught errors');
  assertEqual(consoleErrors, [], 'no console errors');
}
