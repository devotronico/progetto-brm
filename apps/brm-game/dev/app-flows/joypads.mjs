/**
 * Joypads on the REAL page, with a fake generic USB joypad that the browser cannot remap
 * (numbered buttons, d-pad as a hat switch on axis 9) next to a standard controller: the
 * game says controllers are welcome before any is plugged in, a notice greets each one
 * that comes or goes, any button leaves the title, the hat drives menus and the automaton,
 * any face button joins and lays charges, Select goes back without stopping a round and
 * Start pauses.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/joypads.mjs --out .shots/app/joypads
 */
import {
  GENERIC,
  HAT,
  PAD,
  SCREEN_GUARD_MS,
  assert,
  assertEqual,
  expectScreen,
  frames,
  hatPress,
  installFakePads,
  isShown,
  padPress,
  plug,
  press,
  ready,
  stateOf,
  textOf,
  waitForScreen,
  watchConsole,
} from './lib.mjs';

const HAT_BY_DIR = [HAT.up, HAT.right, HAT.down, HAT.left];
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

const toasts = (page) =>
  page.evaluate(() => [...document.querySelectorAll('.mc-toast')].map((toast) => toast.textContent.trim()));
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

/** A direction in which the player can walk at least one cell right now. */
function openDirection(state, index) {
  const player = state.players[index];
  const cx = Math.round(player.x);
  const cy = Math.round(player.y);
  for (let dir = 0; dir < 4; dir++) {
    const x = cx + DX[dir];
    const y = cy + DY[dir];
    const free =
      state.grid[y * state.cols + x] === 0 &&
      !state.bombs.some((bomb) => Math.round(bomb.x) === x && Math.round(bomb.y) === y);
    if (free) return dir;
  }
  throw new Error(`player ${index} is boxed in at ${cx},${cy}`);
}

export default async function joypads({ page, shot, wait, log }) {
  await page.addInitScript(installFakePads);
  await page.reload();
  const consoleErrors = watchConsole(page);
  await ready(page);
  await wait(400);

  // ── before any controller: the game says they are welcome ──
  assertEqual(
    await textOf(page, '.mc-title__players'),
    'Da 1 a 4 giocatori, sullo stesso schermo o in rete, con tastiera o controller',
    'the title mentions controllers',
  );

  // ── a generic joypad comes: a notice, and a shoulder button leaves the title ──
  await plug(page, 0, true, 'generic');
  assertEqual(await toasts(page), ['Controller 1 collegato'], 'a notice greets the controller');
  await wait(350);
  await shot('01-title-notice');
  await padPress(page, 0, GENERIC.shoulder);
  await expectScreen(page, 'menu');

  // ── the hat drives the menu ──
  assertEqual(await focusedButton(page), 'Gioca', 'the menu opens on Gioca');
  await hatPress(page, 0, HAT.down);
  assertEqual(await focusedButton(page), 'Avventura', 'hat down moves the cursor');
  await hatPress(page, 0, HAT.down);
  await hatPress(page, 0, HAT.down);
  await hatPress(page, 0, HAT.down);
  assertEqual(await focusedButton(page), 'Come si gioca', 'and on');
  await hatPress(page, 0, HAT.down);
  await hatPress(page, 0, HAT.up);
  assertEqual(await focusedButton(page), 'Come si gioca', 'hat up moves it back');

  // ── how to play: every way of playing, this joypad with its own controls ──
  await padPress(page, 0, GENERIC.face[3]);
  await expectScreen(page, 'howto');
  assertEqual(
    await controlRows(page),
    [
      ['Tastiera · WASD', 'W A S D', 'Spazio'],
      ['Tastiera · Frecce', 'Frecce', 'Invio / Maiusc dx'],
      ['Tastiera · IJKL', 'I J K L', 'M / N'],
      ['Tastiera · Tastierino', '8 4 5 6', '0 / Invio'],
      ['Controller', 'Levetta / Croce', 'A / ✕'],
      ['Controller 1', 'Levetta / Croce', 'Pulsanti 1–4'],
    ],
    'controls of the keyboards, of the controllers to come and of the generic joypad',
  );
  await wait(350);
  await shot('02-howto-generic');
  await padPress(page, 0, GENERIC.select);
  await expectScreen(page, 'menu');

  // ── the lobby: the generic joypad joins with any face button ──
  await hatPress(page, 0, HAT.up);
  await hatPress(page, 0, HAT.up);
  await hatPress(page, 0, HAT.up);
  await hatPress(page, 0, HAT.up);
  assertEqual(await focusedButton(page), 'Gioca', 'back on Gioca');
  await padPress(page, 0, GENERIC.face[1]);
  await expectScreen(page, 'lobby');
  const items = await joinItems(page);
  assertEqual(items.at(-1), ['Controller 1', 'Pulsanti 1–4'], 'the join line says how the joypad joins');
  assertEqual(items.length, 5, 'four keyboards and the joypad, and no stand-in while a controller is plugged');
  await padPress(page, 0, GENERIC.face[2]);
  assertEqual(await humans(page), 1, 'the joypad joined');

  // ── a standard controller comes too: notice, and it joins with A ──
  await plug(page, 1, true);
  assert((await toasts(page)).includes('Controller 2 collegato'), 'a notice for the second controller');
  await padPress(page, 1, PAD.a);
  assertEqual(await humans(page), 2, 'the standard controller joined');
  await wait(350);
  await shot('03-lobby-two-pads');

  // ── Start on the joypad starts the match ──
  await padPress(page, 0, GENERIC.start);
  await expectScreen(page, 'countdown');
  await waitForScreen(page, 'playing', 8000);
  await wait(200);

  // ── the hat steers the automaton, a face button lays a charge ──
  {
    const state = await stateOf(page);
    const dir = openDirection(state, 0);
    const before = state.players[0];
    await page.evaluate(([axis, value]) => window.__pads.axis(0, axis, value), [GENERIC.hatAxis, HAT_BY_DIR[dir]]);
    await wait(350);
    await page.evaluate(([axis, value]) => window.__pads.axis(0, axis, value), [GENERIC.hatAxis, HAT.rest]);
    await frames(page, 4);
    const after = (await stateOf(page)).players[0];
    const moved = (after.x - before.x) * DX[dir] + (after.y - before.y) * DY[dir];
    log(`hat ${dir}: moved ${moved.toFixed(2)} cells`);
    assert(moved > 0.3, `the hat moved player 1 (${before.x},${before.y} → ${after.x},${after.y})`);
  }
  await padPress(page, 0, GENERIC.face[0]);
  assert(
    (await stateOf(page)).bombs.some((bomb) => bomb.owner === 0),
    'a face button lays a charge',
  );
  await wait(150);
  await shot('04-playing');

  // ── Select and B do not stop the round; Start does, and Select resumes ──
  await padPress(page, 0, GENERIC.select);
  await expectScreen(page, 'playing');
  await padPress(page, 1, PAD.b);
  await expectScreen(page, 'playing');
  await padPress(page, 0, GENERIC.start);
  await expectScreen(page, 'paused');
  await wait(SCREEN_GUARD_MS);
  await padPress(page, 0, GENERIC.select);
  await expectScreen(page, 'playing');

  // ── the joypad is pulled out: notice, and the round waits for it ──
  await plug(page, 0, false);
  await expectScreen(page, 'paused');
  assert((await toasts(page)).includes('Controller 1 scollegato'), 'a notice says the controller is gone');
  assert(await isShown(page, '.mc-pause__note'), 'the pause says whose controller is missing');
  await wait(350);
  await shot('05-unplugged');
  await plug(page, 0, true, 'generic');
  assert(!(await isShown(page, '.mc-pause__note')), 'the note goes away when it is back');
  await wait(SCREEN_GUARD_MS);
  // Its hat, seen at rest again, still works: down the pause menu and back up.
  await hatPress(page, 0, HAT.down);
  await hatPress(page, 0, HAT.up);
  await padPress(page, 0, GENERIC.start);
  await expectScreen(page, 'playing');

  // ── notices go away by themselves ──
  await page.waitForFunction(() => document.querySelectorAll('.mc-toast').length === 0, undefined, { timeout: 6000 });

  // ── a keyboard still pauses with Esc ──
  await press(page, 'Escape');
  await expectScreen(page, 'paused');

  assertEqual(await page.evaluate(() => window.__mc.getErrors()), [], 'no uncaught errors');
  assertEqual(consoleErrors, [], 'no console errors');
}
