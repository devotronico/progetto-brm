/**
 * M2: the menus with keyboard and mouse - how-to, settings applied live and stored,
 * tolerance to corrupt storage, the lobby by mouse, the attract round behind it all.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/menus.mjs --out .shots/app/menus
 */
import {
  SCREEN_GUARD_MS,
  assert,
  assertEqual,
  audioLog,
  expectNoErrors,
  expectScreen,
  isShown,
  press,
  pressTimes,
  ready,
  renderLog,
  soundsPlayed,
  textOf,
} from './lib.mjs';

const STORAGE_KEY = 'miccia-corta.settings.v1';
const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), STORAGE_KEY);
const rowValue = (page, index) =>
  page.evaluate(
    (at) => document.querySelectorAll('.mc-settings .mc-row')[at].querySelector('.mc-row__value').textContent,
    index,
  );
const lastVolumes = async (page) => (await audioLog(page)).filter((entry) => entry.type === 'volumes').at(-1).volumes;

export default async function menus({ page, shot, wait, log }) {
  await ready(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await ready(page);

  // ── attract round behind the title ──
  await wait(700);
  const attract = await renderLog(page);
  assertEqual(attract.cameraMode, 'attract', 'attract camera on the title');
  assertEqual(attract.labels, ['CPU', 'CPU', 'CPU', 'CPU'], 'attract round is CPU only');
  assert(attract.syncTick > 10, 'the attract round is being simulated');
  assertEqual(
    (await audioLog(page)).filter((entry) => entry.type === 'events').length,
    0,
    'no game sound effects in attract mode',
  );
  assertEqual((await audioLog(page)).filter((entry) => entry.type === 'music').at(-1).track, 'menu', 'menu music');
  assertEqual(
    (await audioLog(page)).filter((entry) => entry.type === 'unlock').length,
    0,
    'audio not unlocked before a gesture',
  );

  // ── title → menu by click; the first gesture unlocks the audio ──
  await page.mouse.click(640, 360);
  await expectScreen(page, 'menu');
  // A press that comes right after the screen changed is ignored on purpose (a double press).
  await wait(SCREEN_GUARD_MS);
  assertEqual(
    (await audioLog(page)).filter((entry) => entry.type === 'unlock').length,
    1,
    'audio unlocked by the first gesture',
  );
  assert(
    await page.evaluate(() => document.querySelector('.mc-menu .mc-button').classList.contains('is-focused')),
    'first menu entry focused',
  );

  // ── how to play, reached with the arrow keys ──
  await pressTimes(page, 'ArrowDown', 4);
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Come si gioca', 'cursor moved with the arrows');
  await press(page, 'Enter');
  await expectScreen(page, 'howto');
  await wait(350);
  await shot('01-howto');
  assertEqual(
    await page.evaluate(() => document.querySelectorAll('.mc-legend__row').length),
    15,
    'six pickups and nine enemies in the legend',
  );
  assert((await textOf(page, '.mc-howto__adventure')).startsWith('Avventura'), 'the adventure beside the back button');
  assertEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('.mc-controls__device')].map((device) => device.textContent.trim()),
    ),
    ['Tastiera · WASD', 'Tastiera · Frecce', 'Tastiera · IJKL', 'Tastiera · Tastierino', 'Controller'],
    'the four keyboard schemes listed, and the controllers even before one is plugged in',
  );
  await press(page, 'Escape');
  await expectScreen(page, 'menu');
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Come si gioca', 'the cursor is where it was left');

  // ── settings: keyboard ──
  await press(page, 'KeyS');
  await press(page, 'Space');
  await expectScreen(page, 'settings');
  assertEqual(await rowValue(page, 0), '80', 'default master volume');
  await pressTimes(page, 'KeyA', 3);
  assertEqual(await rowValue(page, 0), '50', 'master volume lowered');
  assertEqual((await lastVolumes(page)).master, 0.5, 'volume applied to the audio manager at once');
  await press(page, 'KeyS');
  await pressTimes(page, 'KeyD', 9);
  assertEqual(await rowValue(page, 1), '100', 'music volume stops at 100');
  await pressTimes(page, 'KeyS', 2);
  assertEqual(await rowValue(page, 3), '100', 'the voices of online play, at full volume by default');
  await pressTimes(page, 'KeyA', 5);
  assertEqual(await rowValue(page, 3), '50', 'voices lowered');
  await press(page, 'KeyS');
  await pressTimes(page, 'KeyA', 2);
  assertEqual(await rowValue(page, 4), 'Bassa', 'quality');
  assertEqual((await renderLog(page)).quality, 'low', 'quality applied to the renderer at once');
  await press(page, 'KeyS');
  await press(page, 'Space');
  assertEqual(await rowValue(page, 5), 'No', 'screen shake toggled with confirm');
  assertEqual((await renderLog(page)).screenShake, false, 'screen shake applied to the renderer at once');
  assertEqual(
    await stored(page),
    {
      version: 1,
      masterVolume: 50,
      musicVolume: 100,
      sfxVolume: 90,
      voiceVolume: 50,
      quality: 'low',
      screenShake: false,
    },
    'settings stored',
  );
  await wait(300);
  await shot('02-settings');

  // ── settings: mouse ──
  await page.click('.mc-settings .mc-row:nth-child(3) .mc-row__arrow:last-child');
  assertEqual(await rowValue(page, 2), '100', 'sfx volume raised with a click on the arrow');
  await page.hover('.mc-settings .mc-row:nth-child(1)');
  assert(
    await page.evaluate(() => document.querySelector('.mc-settings .mc-row').classList.contains('is-focused')),
    'hover moves the focus',
  );

  // ── fullscreen: either the browser grants it, or the refusal is explained ──
  await pressTimes(page, 'KeyS', 6);
  assertEqual(
    await textOf(page, '.mc-settings .mc-row.is-focused .mc-row__label'),
    'Schermo intero',
    'cursor on the fullscreen row',
  );
  await press(page, 'Space', 500);
  const fullscreen = await page.evaluate(() => document.fullscreenElement !== null);
  const notice = await isShown(page, '.mc-settings__notice');
  assert(fullscreen || notice, 'fullscreen entered, or the refusal is explained');
  log(fullscreen ? 'fullscreen: entered by the browser' : 'fullscreen: refused by the browser, notice shown');
  assertEqual(await rowValue(page, 6), fullscreen ? 'Sì' : 'No', 'fullscreen row reflects the real state');
  if (fullscreen) {
    await press(page, 'Space', 500);
    assertEqual(await page.evaluate(() => document.fullscreenElement), null, 'fullscreen left');
    assertEqual(await rowValue(page, 6), 'No', 'fullscreen row back to no');
  }

  // ── settings survive a reload ──
  await page.reload();
  await ready(page);
  assertEqual((await renderLog(page)).quality, 'low', 'stored quality handed to the renderer at start-up');
  assertEqual((await renderLog(page)).screenShake, false, 'stored screen shake handed to the renderer at start-up');
  assertEqual((await lastVolumes(page)).master, 0.5, 'stored volume handed to the audio manager at start-up');

  // ── the reset button, with the mouse: everything applied at once ──
  await press(page, 'Space');
  await expectScreen(page, 'menu');
  await wait(SCREEN_GUARD_MS);
  await page.click('.mc-menu .mc-button:last-child');
  await expectScreen(page, 'settings');
  await wait(SCREEN_GUARD_MS);
  await page.click('.mc-settings .mc-button-row .mc-button:first-child');
  assertEqual((await renderLog(page)).quality, 'high', 'default quality handed to the renderer');
  assertEqual((await renderLog(page)).screenShake, true, 'default screen shake handed to the renderer');
  assertEqual(await lastVolumes(page), { master: 0.8, music: 0.6, sfx: 0.9 }, 'default volumes handed to the audio');
  assertEqual(await rowValue(page, 3), '100', 'the voices at full volume again');
  await expectScreen(page, 'settings');

  // ── corrupt storage falls back to the defaults ──
  await page.evaluate(
    (key) => localStorage.setItem(key, '{"version":1,"masterVolume":"molto","quality":7'),
    STORAGE_KEY,
  );
  await page.reload();
  await ready(page);
  assertEqual((await renderLog(page)).quality, 'high', 'defaults after corrupt storage');
  assertEqual((await lastVolumes(page)).master, 0.8, 'default volume after corrupt storage');
  await page.evaluate(() => localStorage.clear());

  // ── lobby by mouse ──
  await press(page, 'Space');
  await page.click('.mc-menu .mc-button:first-child');
  await expectScreen(page, 'lobby');
  await wait(SCREEN_GUARD_MS);
  const startRounds = (await renderLog(page)).startRound;
  // The arena is the fourth option, after the mode, the CPU opponents and the difficulty.
  await page.click('.mc-lobby__options .mc-row:nth-child(4) .mc-row__arrow:last-child');
  assert((await renderLog(page)).startRound === startRounds + 1, 'changing the arena restarts the preview round');
  const arenaName = await textOf(page, '.mc-arena__name');
  assertEqual(
    await textOf(page, '.mc-lobby__options .mc-row:nth-child(4) .mc-row__value'),
    arenaName,
    'arena row and preview agree',
  );
  await wait(400);
  await shot('03-lobby-empty');
  // The button is greyed out without players: a click on it must not start anything.
  await page.click('.mc-lobby__start', { force: true });
  await expectScreen(page, 'lobby');
  await press(page, 'KeyM');
  assertEqual(
    await page.evaluate(() => document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat.is-human').length),
    1,
    'the IJKL keyboard joined',
  );
  await page.click('.mc-lobby__options .mc-row:nth-child(2) .mc-row__arrow:last-child');
  await page.click('.mc-lobby__options .mc-row:nth-child(2) .mc-row__arrow:last-child');
  assertEqual(await textOf(page, '.mc-lobby__options .mc-row:nth-child(2) .mc-row__value'), '3', 'three CPU opponents');
  await page.click('.mc-seat__leave');
  assertEqual(
    await page.evaluate(() => document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat.is-human').length),
    0,
    'seat freed with a click on the X',
  );
  assert((await soundsPlayed(page)).includes('leave'), 'leave sound');
  await press(page, 'Numpad0');
  await wait(300);
  await shot('04-lobby-numpad');
  await page.click('.mc-lobby__start');
  await expectScreen(page, 'countdown');
  assertEqual((await renderLog(page)).labels, ['G1', 'CPU', 'CPU', 'CPU'], 'one human and three CPUs');
  assert((await soundsPlayed(page)).includes('ready'), 'ready sound at the start of the match');
  await expectNoErrors(page);
}
