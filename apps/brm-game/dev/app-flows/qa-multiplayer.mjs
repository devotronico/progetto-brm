/**
 * QA on the REAL page: local multiplayer for real. Too few participants are explained and
 * refused; four keyboard schemes join with their own action key and can leave; in play each
 * key set moves and arms only its own automaton, also with every set held at the same time;
 * a (fake) gamepad sits at a mixed table with keyboards and a CPU, steers its own automaton,
 * and pulling it out mid-match pauses with a message until it is back.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/qa-multiplayer.mjs --out .shots/qa-shell/multi
 */
import {
  PAD,
  assert,
  assertEqual,
  expectScreen,
  frames,
  installFakePads,
  isShown,
  padButton,
  padPress,
  plug,
  press,
  ready,
  stateOf,
  textOf,
  waitForScreen,
  watchConsole,
} from './lib.mjs';

/** Movement keys of each scheme by direction (0 up, 1 right, 2 down, 3 left) and its action key. */
const SCHEMES = [
  { move: ['KeyW', 'KeyD', 'KeyS', 'KeyA'], action: 'Space' },
  { move: ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'], action: 'Enter' },
  { move: ['KeyI', 'KeyL', 'KeyK', 'KeyJ'], action: 'KeyM' },
  { move: ['Numpad8', 'Numpad6', 'Numpad5', 'Numpad4'], action: 'Numpad0' },
];
const PAD_DIRECTION = [PAD.up, PAD.right, PAD.down, PAD.left];
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

const humans = (page) =>
  page.evaluate(() => document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat.is-human').length);
const status = (page) => textOf(page, '.mc-lobby__status');
const focusedRow = (page) => textOf(page, '.mc-lobby__options .mc-row.is-focused .mc-row__label');
const seatDevices = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat')].map(
      (seat) => seat.querySelector('.mc-seat__device')?.textContent.trim() ?? null,
    ),
  );
const positions = async (page) => (await stateOf(page)).players.map((player) => [player.x, player.y]);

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

/** Did the player travel at least a third of a cell in that direction? */
function movedToward(before, after, dir) {
  return (after[0] - before[0]) * DX[dir] + (after[1] - before[1]) * DY[dir] > 0.3;
}

const still = (before, after) => before[0] === after[0] && before[1] === after[1];

export default async function multiplayer({ page, shot, wait, log }) {
  await page.addInitScript(installFakePads);
  await page.reload();
  const consoleErrors = watchConsole(page);
  await ready(page);
  await wait(400);

  // ── a controller alone reaches every screen and gets back from each ──
  await plug(page, 0, true);
  await padPress(page, 0, PAD.a);
  await expectScreen(page, 'menu');
  await padPress(page, 0, PAD.down);
  await padPress(page, 0, PAD.down);
  await padPress(page, 0, PAD.down);
  await padPress(page, 0, PAD.down);
  await padPress(page, 0, PAD.a);
  await expectScreen(page, 'howto');
  await padPress(page, 0, PAD.b);
  await expectScreen(page, 'menu');
  await padPress(page, 0, PAD.down);
  await padPress(page, 0, PAD.a);
  await expectScreen(page, 'settings');
  await padPress(page, 0, PAD.b);
  await expectScreen(page, 'menu');
  await padPress(page, 0, PAD.b);
  await expectScreen(page, 'title');
  await padPress(page, 0, PAD.start);
  await expectScreen(page, 'menu');
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Gioca', 'the menu opens on Gioca again');
  await padPress(page, 0, PAD.a);
  await expectScreen(page, 'lobby');
  await padPress(page, 0, PAD.a);
  assertEqual(await humans(page), 1, 'the controller joined');
  await padPress(page, 0, PAD.b);
  assertEqual(await humans(page), 0, 'B gives the seat back first');
  await expectScreen(page, 'lobby');
  await padPress(page, 0, PAD.b);
  await expectScreen(page, 'menu');
  await plug(page, 0, false);

  await press(page, 'Space');
  await expectScreen(page, 'lobby');

  // ── fewer than two participants: explained, and the start is refused ──
  assertEqual(await status(page), 'Serve almeno un giocatore: premi il tuo tasto azione per entrare.', 'nobody seated');
  await press(page, 'KeyP');
  await expectScreen(page, 'lobby');
  await press(page, 'Space');
  await press(page, 'ArrowUp');
  await press(page, 'ArrowUp');
  assertEqual(await focusedRow(page), 'Avversari CPU', 'cursor on the CPU row');
  await press(page, 'ArrowLeft');
  assertEqual(
    await status(page),
    'Servono almeno due partecipanti: aggiungi una CPU o fai entrare un amico.',
    'alone without CPU',
  );
  assert(
    await page.evaluate(() => document.querySelector('.mc-lobby__start').classList.contains('is-disabled')),
    'INIZIA! is greyed',
  );
  await press(page, 'KeyP');
  await press(page, 'Space');
  await expectScreen(page, 'lobby');

  // ── four keyboards join with their own action keys ──
  await press(page, 'Enter');
  await press(page, 'KeyM');
  await press(page, 'Numpad0');
  assertEqual(await humans(page), 4, 'four keyboard players');
  assertEqual(
    await seatDevices(page),
    ['Tastiera · WASD', 'Tastiera · Frecce', 'Tastiera · IJKL', 'Tastiera · Tastierino'],
    'each seat shows its scheme',
  );
  assertEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat')].map((seat) =>
        [...seat.querySelectorAll('.mc-seat__keys .mc-keycap')].map((key) => key.textContent.trim()),
      ),
    ),
    [
      ['W A S D', 'Spazio'],
      ['Frecce', 'Invio / Maiusc dx'],
      ['I J K L', 'M / N'],
      ['8 4 5 6', '0 / Invio'],
    ],
    'each seat shows its keys, without repeating the cluster its name gives',
  );

  // ── a fifth device finds no seat ──
  await plug(page, 0, true);
  await padPress(page, 0, PAD.a);
  assertEqual(await humans(page), 4, 'a controller cannot take a fifth seat');

  // ── IJKL leaves (cursor on its seat, its own action key) and comes back ──
  await press(page, 'KeyI');
  assertEqual(await focusedRow(page), 'Modalità', 'up from the CPU row: the mode');
  await press(page, 'KeyI');
  assertEqual(
    await page.evaluate(() => document.querySelector('.mc-seat__controls.is-focused') !== null),
    true,
    'cursor on the controls of the seat above',
  );
  await press(page, 'KeyI');
  assertEqual(
    await page.evaluate(() => document.querySelector('.mc-seat.is-focused') !== null),
    true,
    'cursor on the seats',
  );
  await press(page, 'KeyL');
  await press(page, 'KeyL');
  await press(page, 'KeyM');
  assertEqual(await humans(page), 3, 'IJKL left its seat');
  assertEqual((await seatDevices(page))[2], null, 'seat 3 is free again');
  await press(page, 'KeyM');
  assertEqual((await seatDevices(page))[2], 'Tastiera · IJKL', 'IJKL is back on seat 3');
  await wait(300);
  await shot('01-four-keyboards');

  // ── play: each key set moves only its own automaton ──
  await press(page, 'KeyP');
  await expectScreen(page, 'countdown');
  await waitForScreen(page, 'playing', 8000);
  assertEqual((await stateOf(page)).players.length, 4, 'four automata');
  for (let index = 0; index < 4; index++) {
    const state = await stateOf(page);
    const dir = openDirection(state, index);
    const before = await positions(page);
    const key = SCHEMES[index].move[dir];
    await page.keyboard.down(key);
    await wait(350);
    await page.keyboard.up(key);
    await wait(120);
    const after = await positions(page);
    assert(
      movedToward(before[index], after[index], dir),
      `${key} moved player ${index + 1} (${before[index]} → ${after[index]})`,
    );
    for (let other = 0; other < 4; other++) {
      if (other !== index) assert(still(before[other], after[other]), `${key} did not move player ${other + 1}`);
    }
  }

  // ── all four held at the same time ──
  {
    const state = await stateOf(page);
    const dirs = [0, 1, 2, 3].map((index) => openDirection(state, index));
    const before = await positions(page);
    const keys = dirs.map((dir, index) => SCHEMES[index].move[dir]);
    for (const key of keys) await page.keyboard.down(key);
    await wait(400);
    for (const key of keys) await page.keyboard.up(key);
    await wait(120);
    const after = await positions(page);
    dirs.forEach((dir, index) =>
      assert(
        movedToward(before[index], after[index], dir),
        `player ${index + 1} moved while all keys were held (${keys})`,
      ),
    );
    log(`held together: ${keys.join(' + ')}`);
  }

  // ── each action key arms only its own automaton, all pressed together ──
  for (const scheme of SCHEMES) await page.keyboard.down(scheme.action);
  await wait(60);
  for (const scheme of SCHEMES) await page.keyboard.up(scheme.action);
  await wait(60);
  const owners = (await stateOf(page)).bombs.map((bomb) => bomb.owner).sort();
  assertEqual(owners, [0, 1, 2, 3], 'one charge per player');
  await expectScreen(page, 'playing');
  await wait(200);
  await shot('02-four-charges');

  // ── back to the lobby; make room for a controller next to two keyboards and a CPU ──
  await press(page, 'Escape');
  await expectScreen(page, 'paused');
  await press(page, 'ArrowUp');
  await press(page, 'Enter');
  await press(page, 'ArrowRight');
  await press(page, 'Enter');
  await expectScreen(page, 'lobby');
  const focusedSeat = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat')].findIndex((seat) =>
        seat.classList.contains('is-focused'),
      ),
    );
  assertEqual(await focusedSeat(), 2, 'the lobby kept its cursor on seat 3');
  // A seated player's action key frees the seat under the cursor.
  await press(page, 'Space');
  await press(page, 'ArrowRight');
  await press(page, 'Space');
  assertEqual(await humans(page), 2, 'two keyboards left');
  await padPress(page, 0, PAD.a);
  assertEqual((await seatDevices(page))[2], 'Controller 1', 'the controller sits on seat 3');
  // Down from the seats: the mode, then the CPU row.
  await padPress(page, 0, PAD.down);
  await padPress(page, 0, PAD.down);
  assertEqual(await focusedRow(page), 'Avversari CPU', 'the controller moves the shared cursor');
  await padPress(page, 0, PAD.right);
  assertEqual(await textOf(page, '.mc-lobby__options .mc-row.is-focused .mc-row__value'), '1', 'one CPU');
  assert(
    await page.evaluate(() =>
      document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat')[3].classList.contains('is-cpu'),
    ),
    'the CPU takes seat 4',
  );
  await wait(300);
  await shot('03-mixed-table');
  await padPress(page, 0, PAD.start);
  await expectScreen(page, 'countdown');
  assertEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('.mc-card:not([hidden]) .mc-tag')].map((tag) => tag.textContent),
    ),
    ['G1', 'G2', 'G3', 'CPU'],
    'HUD of a mixed table',
  );
  await waitForScreen(page, 'playing', 8000);

  // ── the controller steers its own automaton ──
  {
    const state = await stateOf(page);
    const dir = openDirection(state, 2);
    const before = await positions(page);
    await padButton(page, 0, PAD_DIRECTION[dir], true);
    await wait(350);
    await padButton(page, 0, PAD_DIRECTION[dir], false);
    await frames(page, 4);
    const after = await positions(page);
    assert(movedToward(before[2], after[2], dir), `the controller moved player 3 (${before[2]} → ${after[2]})`);
    assert(still(before[0], after[0]) && still(before[1], after[1]), 'the keyboard players stood still');
    await padPress(page, 0, PAD.x);
    assert(
      (await stateOf(page)).bombs.some((bomb) => bomb.owner === 2),
      'X lays a charge too',
    );
  }

  // ── the controller is pulled out mid-match: pause with a message, back when it is ──
  await plug(page, 0, false);
  await expectScreen(page, 'paused');
  const note = await textOf(page, '.mc-pause__note');
  assertEqual(
    note,
    'Controller di G3 (Giallo) scollegato: ricollegalo per continuare.',
    'the pause says whose controller is missing',
  );
  const tick = (await stateOf(page)).tick;
  await wait(400);
  assertEqual((await stateOf(page)).tick, tick, 'the round waits');
  await shot('04-controller-lost');
  await plug(page, 0, true);
  assert(!(await isShown(page, '.mc-pause__note')), 'the message goes away when the controller is back');
  await expectScreen(page, 'paused');
  await padPress(page, 0, PAD.a);
  await expectScreen(page, 'playing');

  // ── B, right next to the charge buttons, does not stop the round for everyone; Start pauses, B resumes ──
  await padPress(page, 0, PAD.b);
  await expectScreen(page, 'playing');
  await padPress(page, 0, PAD.start);
  await expectScreen(page, 'paused');
  await padPress(page, 0, PAD.b);
  await expectScreen(page, 'playing');

  assertEqual(await page.evaluate(() => window.__mc.getErrors()), [], 'no uncaught errors');
  assertEqual(consoleErrors, [], 'no console errors');
}
