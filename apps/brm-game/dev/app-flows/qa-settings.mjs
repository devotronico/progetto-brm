/**
 * QA on the REAL page: the settings. Changed by keyboard, stored at once, back after a
 * reload; the button that puts the defaults back, which leaves the maps and the adventure
 * alone; corrupt, outdated or nonsensical stored data falls back field by field; a browser
 * that denies the storage, or whose storage is full, still runs the game and the settings.
 * (That volumes and quality reach the audio manager and the renderer at once is asserted on
 * the recording fakes of the sandbox: dev/app-flows/menus.mjs.)
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/qa-settings.mjs --out .shots/qa-shell/settings
 */
import { assertEqual, expectScreen, press, pressTimes, ready, textOf, waitForScreen, watchConsole } from './lib.mjs';

const KEY = 'miccia-corta.settings.v1';
const DEFAULTS = ['80', '60', '90', '100', 'Alta', 'Sì'];

const values = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.mc-settings .mc-row .mc-row__value')].slice(0, 6).map((el) => el.textContent),
  );
const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), KEY);

/** From a fresh load: title → menu → settings. */
async function openSettings(page) {
  await ready(page);
  await page.waitForTimeout(300);
  await press(page, 'Space');
  await expectScreen(page, 'menu');
  await pressTimes(page, 'KeyS', 5);
  await press(page, 'Space');
  await expectScreen(page, 'settings');
}

async function reloadWith(page, text) {
  await page.evaluate(
    ([key, value]) => (value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value)),
    [KEY, text],
  );
  await page.reload();
  await openSettings(page);
}

export default async function settings({ page, shot, wait, baseUrl, log }) {
  const consoleErrors = watchConsole(page);
  await ready(page);
  await reloadWith(page, null);
  assertEqual(await values(page), DEFAULTS, 'defaults on a first visit');

  // ── every row by keyboard, stored at once ──
  await pressTimes(page, 'KeyA', 2);
  await press(page, 'KeyS');
  await pressTimes(page, 'KeyA', 2);
  await press(page, 'KeyS');
  await pressTimes(page, 'KeyD', 3);
  await press(page, 'KeyS');
  await pressTimes(page, 'KeyA', 4);
  await press(page, 'KeyS');
  await press(page, 'KeyA');
  await press(page, 'KeyS');
  await press(page, 'Space');
  assertEqual(await values(page), ['60', '40', '100', '60', 'Media', 'No'], 'new values shown');
  assertEqual(
    await stored(page),
    {
      version: 1,
      masterVolume: 60,
      musicVolume: 40,
      sfxVolume: 100,
      voiceVolume: 60,
      quality: 'medium',
      screenShake: false,
    },
    'stored at once',
  );
  await wait(250);
  await shot('01-changed');
  await press(page, 'Escape');
  await expectScreen(page, 'menu');

  // ── back after a reload ──
  await page.reload();
  await openSettings(page);
  assertEqual(await values(page), ['60', '40', '100', '60', 'Media', 'No'], 'the settings survive a reload');

  // ── the defaults back with the button, and nothing else touched ──
  const others = { 'miccia-corta.adventure.v5': '{"worlds":4,"completed":false}', 'miccia-corta.maps.v1': 'mappe' };
  await page.evaluate((entries) => Object.assign(localStorage, entries), others);
  const focused = () => textOf(page, '.mc-settings .mc-button.is-focused');
  await pressTimes(page, 'KeyS', 7);
  assertEqual(await focused(), 'Ripristina impostazioni', 'the reset button under the rows');
  await press(page, 'KeyD');
  assertEqual(await focused(), 'Indietro', 'right goes to the button beside');
  await press(page, 'KeyA');
  assertEqual(await focused(), 'Ripristina impostazioni', 'and left comes back');
  await press(page, 'Space');
  assertEqual(await values(page), DEFAULTS, 'the defaults are back');
  assertEqual(
    await stored(page),
    {
      version: 1,
      masterVolume: 80,
      musicVolume: 60,
      sfxVolume: 90,
      voiceVolume: 100,
      quality: 'high',
      screenShake: true,
    },
    'the defaults stored at once',
  );
  assertEqual(await textOf(page, '.mc-toast'), 'Impostazioni predefinite ripristinate', 'a notice says so');
  await expectScreen(page, 'settings');
  assertEqual(
    await page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), Object.keys(others)),
    Object.values(others),
    'maps and adventure untouched',
  );
  await wait(300);
  await shot('02-reset');
  await page.evaluate((keys) => keys.forEach((key) => localStorage.removeItem(key)), Object.keys(others));

  // ── broken data ──
  await reloadWith(page, '{"version":1,"masterVol');
  assertEqual(await values(page), DEFAULTS, 'malformed JSON: defaults');
  await reloadWith(
    page,
    '{"version":0,"masterVolume":10,"musicVolume":10,"sfxVolume":10,"quality":"low","screenShake":false}',
  );
  assertEqual(await values(page), DEFAULTS, 'an older format: defaults');
  await reloadWith(
    page,
    '{"version":1,"masterVolume":1000,"musicVolume":-5,"sfxVolume":"forte","voiceVolume":"alto","quality":"ultra","screenShake":"si","extra":true}',
  );
  assertEqual(await values(page), ['100', '0', '90', '100', 'Alta', 'Sì'], 'nonsense repaired field by field');
  await reloadWith(
    page,
    '{"version":1,"masterVolume":30,"musicVolume":20,"sfxVolume":10,"quality":"low","screenShake":false}',
  );
  assertEqual(
    await values(page),
    ['30', '20', '10', '100', 'Bassa', 'No'],
    'settings stored before the voices keep their values, the voices at full volume',
  );
  await reloadWith(page, '[1,2,3]');
  assertEqual(await values(page), DEFAULTS, 'not an object: defaults');
  await reloadWith(page, 'null');
  assertEqual(await values(page), DEFAULTS, 'null: defaults');
  await press(page, 'KeyD');
  assertEqual((await stored(page)).masterVolume, 90, 'a repaired entry is stored again on the next change');

  // ── the browser denies the storage altogether ──
  {
    const other = await page.context().newPage();
    const errors = watchConsole(other);
    await other.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Accesso negato', 'SecurityError');
        },
      });
    });
    await other.goto(`${baseUrl}/?debug=1`);
    await openSettings(other);
    assertEqual(await values(other), DEFAULTS, 'no storage: defaults');
    await press(other, 'KeyA');
    assertEqual((await values(other))[0], '70', 'the settings still work for the session');
    await press(other, 'Escape');
    await pressTimes(other, 'KeyW', 5);
    await press(other, 'Space');
    await expectScreen(other, 'lobby');
    await press(other, 'Space');
    await press(other, 'KeyP');
    await waitForScreen(other, 'countdown');
    assertEqual(await other.evaluate(() => window.__mc.getErrors()), [], 'no storage is no error');
    assertEqual(errors, [], 'no console errors without storage');
    await other.close();
  }

  // ── the storage is full ──
  {
    const other = await page.context().newPage();
    const errors = watchConsole(other);
    await other.addInitScript(() => {
      Storage.prototype.setItem = function () {
        throw new DOMException('Spazio esaurito', 'QuotaExceededError');
      };
    });
    await other.goto(`${baseUrl}/?debug=1`);
    await openSettings(other);
    await press(other, 'KeyS');
    await press(other, 'KeyA');
    assertEqual((await values(other))[1], '50', 'a change applies even when it cannot be stored');
    assertEqual(await other.evaluate(() => window.__mc.getErrors()), [], 'a full storage is no error');
    assertEqual(errors, [], 'no console errors with a full storage');
    await other.close();
  }

  await page.evaluate((key) => localStorage.removeItem(key), KEY);
  assertEqual(await page.evaluate(() => window.__mc.getErrors()), [], 'no uncaught errors');
  assertEqual(consoleErrors, [], 'no console errors');
}
