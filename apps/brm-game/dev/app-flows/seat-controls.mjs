/**
 * Each player chooses how to play before the match. In the lobby the arrows of a seat go round
 * the keyboard schemes the other seats leave free and a controller, from any device or with the
 * mouse; a seat set to "Controller" waits for the first controller without a seat that presses
 * its action button, and holds the start until then; in the match each automaton answers to the
 * device its seat ended with, and to no other. In an online room the same arrows ask the relay,
 * which tells the other computer, and a controller of this computer fills the seat that waits.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/seat-controls.mjs --out .shots/app/seat-controls
 */
import {
  PAD,
  assert,
  assertEqual,
  audioLog,
  expectNoErrors,
  expectScreen,
  installFakePads,
  padButton,
  padPress,
  plug,
  press,
  ready,
  soundsPlayed,
  stateOf,
  textOf,
  waitForScreen,
  watchConsole,
} from './lib.mjs';

const LOBBY = '.mc-lobby:not(.mc-room)';
const ROOM = '.mc-room';
const AWAITING = 'attende';

/** What each seat shows: its controls, AWAITING while it waits for a controller, «In rete», CPU or null. */
const seats = (page, scope = LOBBY) =>
  page.evaluate(
    ([root, awaiting]) =>
      [...document.querySelectorAll(`${root} .mc-seat`)].map((seat) => {
        if (seat.classList.contains('is-awaiting')) return awaiting;
        if (seat.classList.contains('is-remote')) return 'In rete';
        if (seat.classList.contains('is-human')) return seat.querySelector('.mc-seat__control')?.textContent.trim();
        return seat.classList.contains('is-cpu') ? 'CPU' : null;
      }),
    [scope, AWAITING],
  );
/** The seat whose controls the cursor is on, or -1. */
const controlsFocus = (page, scope = LOBBY) =>
  page.evaluate(
    (root) =>
      [...document.querySelectorAll(`${root} .mc-seat`)].findIndex(
        (seat) => seat.querySelector('.mc-seat__controls.is-focused') !== null,
      ),
    scope,
  );
const hint = (page, scope = LOBBY) => textOf(page, `${scope} .mc-lobby__hints .mc-hint`);
const status = (page, scope = LOBBY) => textOf(page, `${scope} .mc-lobby__status`);
const startDisabled = (page, scope = LOBBY) =>
  page.evaluate((root) => document.querySelector(`${root} .mc-lobby__start`).classList.contains('is-disabled'), scope);
const seatKeys = (page, index) =>
  page.evaluate(
    ([root, i]) =>
      [...document.querySelectorAll(`${root} .mc-seat`)[i].querySelectorAll('.mc-seat__keys .mc-keycap')].map((key) =>
        key.textContent.trim(),
      ),
    [LOBBY, index],
  );
const roomDevices = (page) =>
  page.evaluate(() => window.__mc.getOnline().room.seats.map((seat) => (seat === null ? null : seat.device)));

const BLOCKED = "Un posto aspetta un controller: chi l'ha scelto prema il tasto azione del controller.";

async function waitFor(page, check, arg, what, timeout = 10000) {
  try {
    await page.waitForFunction(check, arg, { timeout, polling: 50 });
  } catch {
    throw new Error(`Timed out waiting for ${what}`);
  }
}

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const PAD_DIRECTION = [PAD.up, PAD.right, PAD.down, PAD.left];
const NUMPAD = ['Numpad8', 'Numpad6', 'Numpad5', 'Numpad4'];
const WASD = ['KeyW', 'KeyD', 'KeyS', 'KeyA'];
const ARROWS = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];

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

const positions = async (page) => (await stateOf(page)).players.map((player) => [player.x, player.y]);
const moved = (before, after) => before[0] !== after[0] || before[1] !== after[1];

/**
 * Holds a direction for a moment, by key or by pad button, and says which of the human
 * players moved (the CPUs walk by themselves).
 */
async function whoMoves(page, humans, hold, release) {
  const before = await positions(page);
  await hold();
  await page.waitForTimeout(350);
  await release();
  await page.waitForTimeout(150);
  const after = await positions(page);
  return humans.filter((index) => moved(before[index], after[index]));
}

/** Holds a direction of a fake pad (see whoMoves). */
const padMoves = (page, humans, index, dir) =>
  whoMoves(
    page,
    humans,
    () => padButton(page, index, PAD_DIRECTION[dir], true),
    () => padButton(page, index, PAD_DIRECTION[dir], false),
  );

/** Holds a key (see whoMoves). */
const keyMoves = (page, humans, key) =>
  whoMoves(
    page,
    humans,
    () => page.keyboard.down(key),
    () => page.keyboard.up(key),
  );

export default async function seatControls({ page, shot, wait, baseUrl, log }) {
  await page.addInitScript(installFakePads);
  await page.reload();
  const consoleErrors = watchConsole(page);
  await ready(page);
  await wait(300);

  // ── three keyboards sit down; the CPU takes the fourth seat ──
  await press(page, 'Enter');
  await press(page, 'Enter');
  await expectScreen(page, 'lobby');
  await press(page, 'Space');
  await press(page, 'Enter');
  await press(page, 'KeyM');
  assertEqual(
    await seats(page),
    ['Tastiera · WASD', 'Tastiera · Frecce', 'Tastiera · IJKL', 'CPU'],
    'three keyboards and a CPU',
  );

  // ── the controls are the row under a player's seat ──
  await press(page, 'KeyW');
  await press(page, 'KeyW');
  await press(page, 'KeyW');
  await press(page, 'KeyW');
  assertEqual(await controlsFocus(page), 0, 'up from the mode: the controls of the seat under the cursor');
  assertEqual(
    await hint(page),
    'Sinistra / destra: cambia i comandi · Su / giù: sposta il cursore · Esc o Select: indietro',
    'the hint of the controls',
  );
  await press(page, 'KeyW');
  assertEqual(await controlsFocus(page), -1, 'up again: the seats');
  assertEqual(
    await hint(page),
    'Direzioni: sposta il cursore · Giù: cambia i comandi · Tasto azione: libera il posto · Esc o Select: indietro',
    'the hint of a player seat',
  );
  await press(page, 'KeyS');
  assertEqual(await controlsFocus(page), 0, 'down: the controls again');

  // ── WASD goes round what is left: Tastierino, a controller, WASD again ──
  let from = (await audioLog(page)).length;
  await press(page, 'KeyD');
  assertEqual((await seats(page))[0], 'Tastiera · Tastierino', 'Frecce and IJKL belong to other seats');
  assertEqual(await seatKeys(page, 0), ['8 4 5 6', '0 / Invio'], 'the keys of the new scheme');
  assertEqual(await soundsPlayed(page, from), ['uiMove'], 'a switch sounds like a move');
  await press(page, 'KeyD');
  assertEqual((await seats(page))[0], AWAITING, 'then a controller: the seat waits for one');
  assertEqual(
    await textOf(page, `${LOBBY} .mc-seat__await`),
    'Premi il tasto azione del tuo controller',
    'the seat says what to press',
  );
  assertEqual(await status(page), BLOCKED, 'the status says why the match waits');
  assert(await startDisabled(page), 'INIZIA! is greyed');
  await press(page, 'KeyP');
  await expectScreen(page, 'lobby');
  await press(page, 'KeyD');
  assertEqual((await seats(page))[0], 'Tastiera · WASD', 'round again to WASD');
  await press(page, 'KeyA');
  assertEqual((await seats(page))[0], AWAITING, 'and back to the controller');
  await wait(300);
  await shot('01-awaiting');

  // ── the first controller that presses its action button takes the seat that waits ──
  await plug(page, 0, true);
  from = (await audioLog(page)).length;
  await padPress(page, 0, PAD.a);
  assertEqual(
    await seats(page),
    ['Controller 1', 'Tastiera · Frecce', 'Tastiera · IJKL', 'CPU'],
    'the controller sits where it was awaited, not on a free seat',
  );
  assert((await soundsPlayed(page, from)).includes('join'), 'it sounds like a player sitting down');
  assert(!(await startDisabled(page)), 'INIZIA! is back');

  // ── the mouse: the arrows of a seat bring the cursor along ──
  from = (await audioLog(page)).length;
  await page.locator(`${LOBBY} .mc-seat`).nth(1).locator('.mc-seat__arrow').nth(1).click();
  assertEqual((await seats(page))[1], 'Tastiera · Tastierino', 'Frecce becomes Tastierino');
  assertEqual(await controlsFocus(page), 1, 'the cursor on the controls of that seat');
  const clicked = await soundsPlayed(page, from);
  assert(clicked.length > 0 && clicked.every((sound) => sound === 'uiMove'), `moves only (${clicked})`);
  await wait(300);
  await shot('02-switched');

  // ── in the match each automaton answers to its seat's device, and to no other ──
  await padPress(page, 0, PAD.start);
  await expectScreen(page, 'countdown');
  await waitForScreen(page, 'playing', 8000);
  const humans = [0, 1, 2];
  assertEqual((await stateOf(page)).players.length, 4, 'four automata');
  assertEqual(await padMoves(page, humans, 0, openDirection(await stateOf(page), 0)), [0], 'the controller moves G1');
  assertEqual(
    await keyMoves(page, humans, NUMPAD[openDirection(await stateOf(page), 1)]),
    [1],
    'the numeric keypad moves G2',
  );
  assertEqual(
    await keyMoves(page, humans, WASD[openDirection(await stateOf(page), 0)]),
    [],
    'WASD, left, moves nobody',
  );
  assertEqual(
    await keyMoves(page, humans, ARROWS[openDirection(await stateOf(page), 1)]),
    [],
    'the arrows, left, move nobody',
  );
  await shot('03-playing');

  // ── back to the menu: leave the match, then the lobby ──
  await press(page, 'Escape');
  await expectScreen(page, 'paused');
  await press(page, 'ArrowUp');
  await press(page, 'Enter');
  await press(page, 'ArrowRight');
  await press(page, 'Enter');
  await expectScreen(page, 'lobby');
  await press(page, 'Escape');
  await expectScreen(page, 'menu');

  // ── online: the host creates a room and the guest comes in by the link ──
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await expectScreen(page, 'online');
  await press(page, 'Enter');
  await waitForScreen(page, 'room');
  const code = (await page.evaluate(() => window.__mc.getOnline())).room.code;
  const guest = await page.context().newPage();
  const guestErrors = watchConsole(guest);
  await guest.goto(`${baseUrl}/dev/app-sandbox.html?debug=1&stanza=${code}`);
  await ready(guest);
  await guest.waitForTimeout(300);
  await press(guest, 'Space');
  await waitForScreen(guest, 'room');
  await press(page, 'Space');
  await press(guest, 'Space');
  await waitFor(
    page,
    () => window.__mc.getOnline().room.seats.filter(Boolean).length === 2,
    undefined,
    'two seats taken',
  );
  assertEqual(
    await seats(page, ROOM),
    ['Tastiera · WASD', 'In rete', null, null],
    'the host sees its seat and the guest',
  );

  // ── the host's arrows: up from the options to its own controls ──
  await press(page, 'KeyW');
  await press(page, 'KeyW');
  await press(page, 'KeyW');
  assertEqual(await controlsFocus(page, ROOM), 0, 'the controls of the host seat');
  assertEqual(
    await hint(page, ROOM),
    'Sinistra / destra: cambia i comandi · Su / giù: sposta il cursore · Esc o Select: esci dalla stanza',
    'the hint of the controls in the room',
  );
  const expected = ['kb2', 'kb3', 'kb4', 'pad'];
  for (const device of expected) {
    await press(page, 'KeyD');
    await waitFor(guest, (wanted) => window.__mc.getOnline().room.seats[0]?.device === wanted, device, `${device}`);
  }
  assertEqual(await roomDevices(guest), ['pad', 'kb1', null, null], 'the guest hears of each switch');
  assertEqual(await seats(page, ROOM), [AWAITING, 'In rete', null, null], 'the host seat waits for a controller');
  assertEqual(await status(page, ROOM), BLOCKED, 'the host is told why it cannot start');
  assertEqual(await status(guest, ROOM), BLOCKED, 'so is the guest');
  await press(page, 'KeyP');
  assertEqual(await page.evaluate(() => window.__mc.getScreen()), 'room', 'no start while a seat waits');
  await wait(300);
  await shot('04-room-awaiting');

  // ── a controller of the host fills it; then the host starts with that controller ──
  from = (await audioLog(page)).length;
  await padPress(page, 0, PAD.a);
  await waitFor(guest, () => window.__mc.getOnline().room.seats[0]?.device === 'pad0', undefined, 'the controller');
  assertEqual(await seats(page, ROOM), ['Controller 1', 'In rete', null, null], 'the controller on the host seat');
  assert((await soundsPlayed(page, from)).includes('join'), 'the arrival sounds');
  await wait(300);
  await shot('05-room-controller');
  await padPress(page, 0, PAD.start);
  await Promise.all([waitForScreen(page, 'playing', 15000), waitForScreen(guest, 'playing', 15000)]);
  assertEqual(
    await padMoves(page, [0, 1], 0, openDirection(await stateOf(page), 0)),
    [0],
    'online, the controller moves the host automaton',
  );
  log(`room ${code}: the match is played with the controller chosen on the host seat`);

  assertEqual(guestErrors, [], 'guest: no errors');
  await guest.close();
  assertEqual(consoleErrors, [], 'host: no errors');
  await expectNoErrors(page);
}
