/**
 * M2: gamepads (faked through navigator.getGamepads) - navigation, joining and leaving the
 * lobby, a seat lost with its controller, the automatic pauses, the knock-out rumble,
 * the round result with its guard and its automatic continue.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/devices.mjs --out .shots/app/devices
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
  ready,
  renderLog,
  screenOf,
  soundsPlayed,
  stateOf,
  textOf,
  waitForScreen,
} from './lib.mjs';

const BUTTON = { a: 0, b: 1, y: 3, start: 9, up: 12, down: 13, left: 14, right: 15 };

/** Runs in the page before anything else: gamepads the flow can plug, unplug and press. */
function installFakePads() {
  const list = [null, null, null, null];
  const makePad = (index) => ({
    index,
    id: `Fake pad ${index + 1}`,
    connected: true,
    mapping: 'standard',
    timestamp: 0,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    vibrationActuator: {
      playEffect(type, effect) {
        window.__pads.rumbles.push({ index, type, ...effect });
        return Promise.resolve('complete');
      },
    },
  });
  window.__pads = {
    rumbles: [],
    connect(index) {
      list[index] = makePad(index);
      window.dispatchEvent(new Event('gamepadconnected'));
    },
    disconnect(index) {
      list[index] = null;
      window.dispatchEvent(new Event('gamepaddisconnected'));
    },
    button(index, button, pressed) {
      list[index].buttons[button] = { pressed, touched: pressed, value: pressed ? 1 : 0 };
    },
    axis(index, axis, value) {
      list[index].axes[axis] = value;
    },
  };
  Object.defineProperty(navigator, 'getGamepads', { value: () => list, configurable: true });
}

/** Lets the app run `count` frames: a controller is only read once per frame. */
const frames = (page, count = 2) =>
  page.evaluate(
    (left) =>
      new Promise((resolve) => {
        const step = () => (left-- > 0 ? requestAnimationFrame(step) : resolve());
        step();
      }),
    count,
  );

/**
 * Holds a button for a couple of frames, however long those take, then lets it go; when that
 * changed screen, waits out the screen guard so that the next press counts.
 */
async function padPress(page, index, button) {
  const before = await screenOf(page);
  await page.evaluate(([i, b]) => window.__pads.button(i, b, true), [index, button]);
  await frames(page);
  await page.evaluate(([i, b]) => window.__pads.button(i, b, false), [index, button]);
  await frames(page, 3);
  const after = await screenOf(page);
  if (after !== before && !(before === 'countdown' && after === 'playing')) await page.waitForTimeout(SCREEN_GUARD_MS);
}

async function plug(page, index, connected) {
  await page.evaluate(([i, on]) => (on ? window.__pads.connect(i) : window.__pads.disconnect(i)), [index, connected]);
  await frames(page, 3);
}

const humans = (page) =>
  page.evaluate(() => document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat.is-human').length);
const joinHints = (page) =>
  page.evaluate(() => document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-lobby__join-item').length);
const focusedRow = (page) => textOf(page, '.mc-lobby__options .mc-row.is-focused .mc-row__label');
const count = async (page, type) => (await audioLog(page)).filter((entry) => entry.type === type).length;

async function setHidden(page, hidden) {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { get: () => value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await page.waitForTimeout(80);
}

/** Ends the running round at once and waits for its result panel. */
async function finishRound(page) {
  await page.evaluate(() => window.__mc.fastForward(400));
  assertEqual((await stateOf(page)).phase, 'over', 'round over after the fast-forward');
  await expectScreen(page, 'roundEnd');
  await page.waitForFunction(
    () => document.querySelector('.mc-result--round')?.getClientRects().length > 0,
    undefined,
    { timeout: 4000 },
  );
}

export default async function devices({ page, shot, wait, log }) {
  await page.addInitScript(installFakePads);
  await page.reload();
  await ready(page);

  // ── a controller opens the game - with any button, here Y, which means nothing in menus - and moves through the menu ──
  await plug(page, 0, true);
  await padPress(page, 0, BUTTON.y);
  await expectScreen(page, 'menu');
  assertEqual(await count(page, 'unlock'), 1, 'the first controller press unlocks the audio');
  await padPress(page, 0, BUTTON.down);
  await padPress(page, 0, BUTTON.down);
  await padPress(page, 0, BUTTON.down);
  await padPress(page, 0, BUTTON.down);
  await padPress(page, 0, BUTTON.down);
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Impostazioni', 'd-pad moves the cursor');
  await page.evaluate(() => window.__pads.axis(0, 1, -1));
  await frames(page);
  await page.evaluate(() => window.__pads.axis(0, 1, 0));
  await frames(page);
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Come si gioca', 'the stick moves the cursor');
  await padPress(page, 0, BUTTON.b);
  await expectScreen(page, 'title');
  await padPress(page, 0, BUTTON.start);
  await expectScreen(page, 'menu');
  await padPress(page, 0, BUTTON.a);
  await expectScreen(page, 'lobby');

  // ── joining and leaving ──
  assertEqual(await joinHints(page), 5, 'four keyboards and one controller can join');
  await padPress(page, 0, BUTTON.a);
  assertEqual(await humans(page), 1, 'controller 1 joined');
  await plug(page, 1, true);
  assertEqual(await joinHints(page), 6, 'the second controller is listed as soon as it is plugged');
  await padPress(page, 1, BUTTON.a);
  await press(page, 'Space');
  assertEqual(await humans(page), 3, 'two controllers and a keyboard are seated');
  await wait(350);
  await shot('01-lobby-pads');

  const beforeUnplug = (await audioLog(page)).length;
  await plug(page, 1, false);
  assertEqual(await humans(page), 2, 'a seated controller that disconnects loses its seat');
  assert((await soundsPlayed(page, beforeUnplug)).includes('leave'), 'leave sound for the lost seat');
  assertEqual(await joinHints(page), 5, 'the unplugged controller is no longer listed');
  await plug(page, 1, true);
  await padPress(page, 1, BUTTON.a);
  assertEqual(await humans(page), 3, 'it can join again');

  await padPress(page, 0, BUTTON.b);
  assertEqual(await humans(page), 2, 'B frees the seat of a seated controller');
  await expectScreen(page, 'lobby');
  await padPress(page, 0, BUTTON.a);
  assertEqual(await humans(page), 3, 'and A takes it back');

  // ── shared cursor ──
  assertEqual(await focusedRow(page), 'Arena', 'cursor starts on the arena row');
  await padPress(page, 1, BUTTON.down);
  assertEqual(await focusedRow(page), 'Round da vincere', 'any controller moves the shared cursor');
  await padPress(page, 0, BUTTON.left);
  assertEqual(await textOf(page, '.mc-lobby__options .mc-row.is-focused .mc-row__value'), '2', 'left lowers the value');
  await padPress(page, 0, BUTTON.a);
  assertEqual(
    await textOf(page, '.mc-lobby__options .mc-row.is-focused .mc-row__value'),
    '2',
    'confirm leaves a value row alone',
  );
  await expectScreen(page, 'lobby');
  await padPress(page, 1, BUTTON.right);
  await padPress(page, 1, BUTTON.right);
  assertEqual(await textOf(page, '.mc-lobby__options .mc-row.is-focused .mc-row__value'), '4', 'right raises it');

  // ── start from a seated controller ──
  await padPress(page, 1, BUTTON.start);
  await expectScreen(page, 'countdown');
  assertEqual((await renderLog(page)).labels, ['G1', 'G2', 'G3', 'CPU'], 'players in seat order');

  // ── a seated controller disappears: automatic pause that says whose ──
  await plug(page, 1, false);
  await expectScreen(page, 'paused');
  const note = await textOf(page, '.mc-pause__note');
  assert(
    note !== null && note.includes('G2') && note.includes('Blu'),
    `the pause names the player without a controller (got "${note}")`,
  );
  assert(
    (await audioLog(page)).some((entry) => entry.type === 'paused' && entry.paused === true),
    'audio paused',
  );
  await wait(350);
  await shot('02-pad-lost');
  await plug(page, 1, true);
  assert(!(await isShown(page, '.mc-pause__note')), 'the note goes away when the controller is back');
  await expectScreen(page, 'paused');
  await padPress(page, 0, BUTTON.a);
  assert(['countdown', 'playing'].includes(await screenOf(page)), 'resumed with the controller');

  // ── the tab goes to the background: automatic pause ──
  await setHidden(page, true);
  await expectScreen(page, 'paused');
  await setHidden(page, false);
  await expectScreen(page, 'paused');
  // A press in the very moment the game paused by itself would not undo the pause.
  await wait(SCREEN_GUARD_MS);
  await padPress(page, 1, BUTTON.start);
  assert(['countdown', 'playing'].includes(await screenOf(page)), 'resumed with Start');

  // ── knock-out: the controller of the victim rumbles ──
  await waitForScreen(page, 'playing');
  await wait(200);
  await padPress(page, 0, BUTTON.a);
  assert(
    (await stateOf(page)).bombs.some((bomb) => bomb.owner === 0),
    'controller 1 laid a charge',
  );
  await page.waitForFunction(() => window.__mc.getState()?.players[0].alive === false, undefined, { timeout: 9000 });
  await wait(150);
  const rumbles = await page.evaluate(() => window.__pads.rumbles);
  assertEqual(rumbles.length, 1, 'one rumble');
  assertEqual(
    [rumbles[0].index, rumbles[0].duration],
    [0, 450],
    'the rumble goes to the controller of the knocked-out player',
  );
  assert(
    await page.evaluate(() => document.querySelectorAll('.mc-card.is-out').length === 1),
    'the HUD shows the knock-out',
  );
  await shot('03-knocked-out');

  // ── round result: a confirm pressed too early is ignored, then it moves on ──
  const beforeEnd = (await audioLog(page)).length;
  await finishRound(page);
  const first = await stateOf(page);
  log(`round 1 winner: ${first.winner}`);
  assert(
    (await soundsPlayed(page, beforeEnd)).includes(first.winner === null ? 'draw' : 'roundWin'),
    'round result sound',
  );
  assert((await renderLog(page)).celebrate.length === 1, 'the renderer celebrates the winner');
  await press(page, 'Space', 40);
  await expectScreen(page, 'roundEnd');
  await wait(700);
  await shot('04-round-end');
  await wait(450);
  await padPress(page, 0, BUTTON.a);
  await expectScreen(page, 'countdown');

  // ── and it moves on by itself after a few seconds ──
  await finishRound(page);
  const shownAt = Date.now();
  const next = await waitForScreen(page, ['countdown', 'matchEnd'], 9000);
  const waited = Date.now() - shownAt;
  log(`after round 2: ${next} in ${waited} ms`);
  assertEqual(next, 'countdown', 'the next round starts by itself');
  assert(waited > 3500 && waited < 7000, `automatic continue after about five seconds (${waited} ms)`);
  await expectNoErrors(page);
}
