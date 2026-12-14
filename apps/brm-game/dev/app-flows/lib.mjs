/**
 * Helpers shared by the app flow scripts. A flow is run by the screenshot harness:
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/<flow>.mjs --out .shots/app/<prefix>
 *
 * and fails (exit code 1) when an assertion throws or the page reports an error.
 */

export function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

export function assertEqual(actual, expected, message) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`Assertion failed: ${message} - expected ${e}, got ${a}`);
}

/** Waits until the debug hook exists (the app has started). */
export async function ready(page) {
  await page.waitForFunction(() => window.__mc !== undefined, undefined, { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
}

export const screenOf = (page) => page.evaluate(() => window.__mc.getScreen());
export const stateOf = (page) => page.evaluate(() => window.__mc.getState());
export const scoresOf = (page) => page.evaluate(() => window.__mc.getScores());
export const errorsOf = (page) => page.evaluate(() => window.__mc.getErrors());
export const audioLog = (page) => page.evaluate(() => window.__audioLog ?? []);
export const renderLog = (page) => page.evaluate(() => window.__renderLog);

export async function expectScreen(page, expected) {
  assertEqual(await screenOf(page), expected, 'screen');
}

export async function waitForScreen(page, expected, timeout = 10000) {
  const wanted = Array.isArray(expected) ? expected : [expected];
  try {
    await page.waitForFunction((list) => list.includes(window.__mc.getScreen()), wanted, { timeout });
  } catch {
    throw new Error(`Timed out waiting for screen ${wanted.join(' / ')}; still on "${await screenOf(page)}"`);
  }
  return screenOf(page);
}

/**
 * A confirm, start or back is ignored for SCREEN_GUARD_SECONDS (src/app/timing.ts) after a
 * screen appears; a flow that changed screen waits this long before acting on the new one.
 */
export const SCREEN_GUARD_MS = 320;

/** The screen as the guard sees it: "VIA!" comes by itself, so countdown and play are one screen. */
const screenOrNull = (page) =>
  page.evaluate(() => {
    const screen = window.__mc?.getScreen() ?? null;
    return screen === 'playing' ? 'countdown' : screen;
  });

/**
 * Presses a key (KeyboardEvent.code) and lets a couple of frames go by - and the screen
 * guard as well when the press changed screen, so that the next press counts.
 */
export async function press(page, code, settle = 70) {
  const before = await screenOrNull(page);
  await page.keyboard.press(code);
  await page.waitForTimeout(settle);
  if (before !== null && (await screenOrNull(page)) !== before) await page.waitForTimeout(SCREEN_GUARD_MS);
}

export async function pressTimes(page, code, times) {
  for (let i = 0; i < times; i++) await press(page, code);
}

/** Names of the one-shot sounds played so far (optionally from a position in the log). */
export async function soundsPlayed(page, from = 0) {
  const log = await audioLog(page);
  return log
    .slice(from)
    .filter((entry) => entry.type === 'play')
    .map((entry) => entry.sound);
}

export async function musicPlayed(page, from = 0) {
  const log = await audioLog(page);
  return log
    .slice(from)
    .filter((entry) => entry.type === 'music')
    .map((entry) => entry.track);
}

/** Text of the first element matching a selector, or null. */
export const textOf = (page, selector) =>
  page.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? null, selector);

/** True when the element exists and is displayed. */
export const isShown = (page, selector) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    return el !== null && el.getClientRects().length > 0;
  }, selector);

/** Fails the flow when the page collected uncaught errors. */
export async function expectNoErrors(page) {
  assertEqual(await errorsOf(page), [], 'uncaught errors');
}

/**
 * Fast-forwards rounds until the match is decided; returns the scores. A round
 * that ends in a draw is simply followed by the next one.
 */
export async function playOutMatch(page, log, maxRounds = 12) {
  for (let round = 0; round < maxRounds; round++) {
    const where = await waitForScreen(page, ['countdown', 'playing', 'matchEnd'], 15000);
    if (where === 'matchEnd') break;
    const ticks = await page.evaluate(() => window.__mc.fastForward(400));
    const state = await stateOf(page);
    log(`round ${round + 1}: ${ticks} ticks, winner ${state.winner}`);
    assertEqual(state.phase, 'over', 'round phase after fast-forward');
    await waitForScreen(page, ['roundEnd', 'matchEnd'], 5000);
    // The result panel comes after a short beat; the next round starts on a confirm or by itself.
    await page.waitForTimeout(1500);
    if ((await screenOf(page)) === 'roundEnd') {
      await page.waitForTimeout(1100);
      await press(page, 'Space');
    }
  }
  await waitForScreen(page, 'matchEnd', 8000);
  return scoresOf(page);
}

/** Collects console errors and uncaught page errors (the harness lists console errors but does not fail on them). */
export function watchConsole(page) {
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

/** Lets the app run `count` animation frames (a controller is only read once per frame). */
export const frames = (page, count = 2) =>
  page.evaluate(
    (left) =>
      new Promise((resolve) => {
        const step = () => (left-- > 0 ? requestAnimationFrame(step) : resolve());
        step();
      }),
    count,
  );

/** Standard-mapping buttons of the fake gamepads. */
export const PAD = { a: 0, b: 1, x: 2, y: 3, start: 9, up: 12, down: 13, left: 14, right: 15 };

/**
 * A generic joypad the browser cannot remap (kind 'generic'), as Chromium reports a cheap
 * USB one: twelve numbered buttons (0-3 the face buttons, 4-7 the shoulders, 8 Select, 9 Start),
 * the stick on axes 0 / 1 and the d-pad as a hat switch on axis 9.
 */
export const GENERIC = { face: [0, 1, 2, 3], shoulder: 5, select: 8, start: 9, hatAxis: 9 };
/** Values of a Chromium hat axis: the four directions, and the value at rest (beyond 1). */
export const HAT = { up: -1, right: -3 / 7, down: 1 / 7, left: 5 / 7, rest: 9 / 7 };
/**
 * An 8BitDo pad in D-input mode (kind 'android'), which the browser cannot remap either: its
 * buttons in the Android order (C and Z left out), the d-pad as a hat switch on axis 9.
 */
export const ANDROID = { a: 0, b: 1, x: 3, y: 4, l1: 6, r1: 7, l2: 8, r2: 9, select: 10, start: 11, hatAxis: 9 };
/**
 * A Switch Pro Controller (kind 'nintendo'): standard mapping, by position, so its letters sit
 * the other way round: B is the bottom button (0), A the right one (1), Y the left one (2).
 */
export const SWITCH = { b: 0, a: 1, y: 2, x: 3, minus: 8, plus: 9, up: 12, down: 13 };

/**
 * Runs in the page before anything else (page.addInitScript): gamepads a flow can plug,
 * unplug and press through window.__pads. A pad is standard unless plugged as 'generic',
 * 'android' (see ANDROID) or 'nintendo' (see SWITCH).
 */
export function installFakePads() {
  const list = [null, null, null, null];
  const button = () => ({ pressed: false, touched: false, value: 0 });
  // A pad the browser cannot remap, with an id as Chromium writes it.
  const unmapped = (index, id, buttons) => ({
    index,
    id,
    connected: true,
    mapping: '',
    timestamp: 0,
    // Axis 9 is the hat switch, at rest (see HAT).
    axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 9 / 7],
    buttons: Array.from({ length: buttons }, button),
    vibrationActuator: null,
  });
  const makePad = (index, kind) => {
    if (kind === 'generic') return unmapped(index, `Fake generic joypad ${index + 1} (Vendor: 0000 Product: 0000)`, 12);
    if (kind === 'android') return unmapped(index, `8BitDo Pro 2 (Vendor: 2dc8 Product: 6006)`, 15);
    return {
      index,
      id:
        kind === 'nintendo' ? 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)' : `Fake pad ${index + 1}`,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: kind === 'nintendo' ? 18 : 17 }, button),
      vibrationActuator: {
        playEffect(type, effect) {
          window.__pads.rumbles.push({ index, type, ...effect });
          return Promise.resolve('complete');
        },
      },
    };
  };
  window.__pads = {
    rumbles: [],
    connect(index, kind = 'standard') {
      list[index] = makePad(index, kind);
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

/** Sets a fake pad button and lets a couple of frames read it. */
export async function padButton(page, index, button, pressed) {
  await page.evaluate(([i, b, on]) => window.__pads.button(i, b, on), [index, button, pressed]);
  await frames(page);
}

/** Press and release of a fake pad button; waits out the screen guard when it changed screen. */
export async function padPress(page, index, button) {
  const before = await screenOrNull(page);
  await padButton(page, index, button, true);
  await padButton(page, index, button, false);
  await frames(page);
  if (before !== null && (await screenOrNull(page)) !== before) await page.waitForTimeout(SCREEN_GUARD_MS);
}

export async function plug(page, index, connected, kind = 'standard') {
  await page.evaluate(
    ([i, on, k]) => (on ? window.__pads.connect(i, k) : window.__pads.disconnect(i)),
    [index, connected, kind],
  );
  await frames(page, 3);
}

/**
 * Pushes the hat switch of a generic fake pad to a position (a HAT value) for a couple of
 * frames and lets it go back to rest; waits out the screen guard when that changed screen.
 */
export async function hatPress(page, index, value) {
  const before = await screenOrNull(page);
  const hat = (v) => page.evaluate(([i, axis, x]) => window.__pads.axis(i, axis, x), [index, GENERIC.hatAxis, v]);
  await hat(value);
  await frames(page);
  await hat(HAT.rest);
  await frames(page);
  if (before !== null && (await screenOrNull(page)) !== before) await page.waitForTimeout(SCREEN_GUARD_MS);
}

/** Waits until a selector is displayed. */
export async function waitShown(page, selector, timeout = 5000) {
  await page.waitForFunction((s) => (document.querySelector(s)?.getClientRects().length ?? 0) > 0, selector, {
    timeout,
  });
}
