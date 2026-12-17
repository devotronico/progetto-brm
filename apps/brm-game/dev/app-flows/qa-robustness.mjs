/**
 * QA on the REAL page: what a careless world does to the game. The window losing the focus
 * or the tab going to the background pauses; a long stall of the main thread is not made up
 * with a burst of ticks; double presses and two devices pressing at once never skip a screen,
 * undo a pause or start two matches; WebGL or audio failing at start-up; and no debug hook
 * without ?debug=1.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/qa-robustness.mjs --out .shots/qa-shell/robust
 */
import {
  PAD,
  SCREEN_GUARD_MS,
  assert,
  assertEqual,
  expectScreen,
  frames,
  installFakePads,
  playOutMatch,
  plug,
  press,
  ready,
  scoresOf,
  stateOf,
  textOf,
  waitForScreen,
  waitShown,
  watchConsole,
} from './lib.mjs';

const duel = {
  participants: [
    { kind: 'human', slot: 0, device: 'kb1' },
    { kind: 'human', slot: 1, device: 'pad0' },
    { kind: 'bot', slot: 2, difficulty: 'normal' },
  ],
  arenaId: 'orto-stretto',
  roundsToWin: 1,
  roundSeconds: 60,
};

const startMatch = (page, settings, seed) => page.evaluate(([s, n]) => window.__mc.startMatch(s, n), [settings, seed]);
const screen = (page) => page.evaluate(() => window.__mc.getScreen());
/** Two keys pressed back to back, well inside one frame of each other. */
const doublePress = (page, first, second = first) =>
  page.evaluate(
    ([a, b]) => {
      for (const code of [a, b]) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true }));
      }
    },
    [first, second],
  );
/** Both pads press Start on the same frame. */
async function padsStartTogether(page) {
  await page.evaluate(
    ([b]) => {
      window.__pads.button(0, b, true);
      window.__pads.button(1, b, true);
    },
    [PAD.start],
  );
  await frames(page, 2);
  await page.evaluate(
    ([b]) => {
      window.__pads.button(0, b, false);
      window.__pads.button(1, b, false);
    },
    [PAD.start],
  );
  await frames(page, 2);
}

/** A fresh page of the same site, with an init script; returns it once loaded. */
async function freshPage(page, baseUrl, path, init) {
  const other = await page.context().newPage();
  const errors = watchConsole(other);
  if (init !== undefined) await other.addInitScript(init);
  await other.goto(`${baseUrl}/${path}`);
  return { other, errors };
}

export default async function robustness({ page, shot, wait, baseUrl, log }) {
  await page.addInitScript(installFakePads);
  await page.reload();
  const consoleErrors = watchConsole(page);
  await ready(page);
  await plug(page, 0, true);
  await plug(page, 1, true);
  await wait(SCREEN_GUARD_MS);

  // ── double presses never skip a screen ──
  await doublePress(page, 'Space');
  await wait(SCREEN_GUARD_MS);
  await expectScreen(page, 'menu');
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  await doublePress(page, 'Enter');
  await wait(SCREEN_GUARD_MS);
  await expectScreen(page, 'howto');
  await doublePress(page, 'Escape');
  await wait(SCREEN_GUARD_MS);
  await expectScreen(page, 'menu');
  await press(page, 'ArrowUp');
  await page.mouse.dblclick(640, 360);
  await wait(SCREEN_GUARD_MS);
  assert(['menu', 'lobby', 'maps', 'howto', 'settings'].includes(await screen(page)), 'a double click is not an error');

  // ── two devices start the match on the same frame: one match, not paused ──
  await startMatch(page, duel, 4);
  await playOutMatch(page, log);
  await wait(1200);
  await padsStartTogether(page);
  await expectScreen(page, 'countdown');
  assertEqual(await scoresOf(page), [0, 0, 0], 'Rivincita started one fresh match');
  await wait(SCREEN_GUARD_MS);
  await doublePress(page, 'KeyP');
  await expectScreen(page, 'paused');
  await wait(SCREEN_GUARD_MS);
  await padsStartTogether(page);
  await expectScreen(page, 'countdown');
  await wait(SCREEN_GUARD_MS);

  // ── the window loses the focus, the tab goes to the background: the round pauses ──
  await waitForScreen(page, 'playing', 8000);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expectScreen(page, 'paused');
  await wait(SCREEN_GUARD_MS);
  await press(page, 'Escape');
  await expectScreen(page, 'playing');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expectScreen(page, 'paused');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait(SCREEN_GUARD_MS);
  await expectScreen(page, 'paused');
  await press(page, 'KeyP');
  await expectScreen(page, 'playing');

  // ── a long stall of the main thread is not made up with a burst of ticks ──
  const stall = await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          const before = window.__mc.getState().tick;
          const until = performance.now() + 1500;
          while (performance.now() < until) {
            /* the page is frozen */
          }
          requestAnimationFrame(() => {
            requestAnimationFrame(() => resolve({ before, after: window.__mc.getState().tick }));
          });
        });
      }),
  );
  log(`stall of 1.5 s: ${stall.after - stall.before} ticks`);
  assert(stall.after - stall.before <= 10, `a 1.5 s stall runs a handful of ticks, not ${stall.after - stall.before}`);

  // ── the window changes size during the round: HUD and pause stay usable ──
  for (const [width, height] of [
    [1920, 1080],
    [1024, 576],
    [800, 600],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await wait(250);
    const layout = await page.evaluate(() => {
      const inside = (el) => {
        const r = el.getBoundingClientRect();
        return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
      };
      const boxes = [...document.querySelectorAll('.mc-card:not([hidden]), .mc-timer')].map((el) =>
        el.getBoundingClientRect(),
      );
      const overlap = boxes.some((a, i) =>
        boxes.some(
          (b, j) =>
            j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1,
        ),
      );
      return {
        hudInside: [...document.querySelectorAll('.mc-card:not([hidden]), .mc-timer')].every(inside),
        overlap,
        hudBottom: Math.round(document.querySelector('.mc-hud').getBoundingClientRect().bottom),
      };
    });
    assert(layout.hudInside, `${width}x${height}: the HUD is inside the window`);
    assert(!layout.overlap, `${width}x${height}: HUD cards and timer do not overlap`);
    await press(page, 'Escape');
    await expectScreen(page, 'paused');
    const sheet = await page.evaluate(() => {
      const r = document.querySelector('.mc-pause__sheet:not([hidden])').getBoundingClientRect();
      return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
    });
    assert(sheet, `${width}x${height}: the pause menu fits the window`);
    await shot(`01-pause-${width}x${height}`);
    await press(page, 'Escape');
    await expectScreen(page, 'playing');
    log(`${width}x${height}: HUD bottom at ${layout.hudBottom}px`);
  }

  // ── the window loses the focus on a round result: the next round waits for the players ──
  const longer = { ...duel, roundsToWin: 3 };
  const toRoundResult = async () => {
    await waitForScreen(page, ['countdown', 'playing'], 8000);
    await page.evaluate(() => window.__mc.fastForward(400));
    await waitForScreen(page, 'roundEnd', 5000);
    await waitShown(page, '.mc-result--round');
  };
  await startMatch(page, longer, 4);
  await toRoundResult();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await waitForScreen(page, 'paused', 9000);
  assert((await stateOf(page)).tick === 0, 'the round that rolled on by itself waits at its very start');
  await wait(SCREEN_GUARD_MS);
  await press(page, 'Escape');
  await expectScreen(page, 'countdown');
  // Back before the result runs out: the next round starts as usual.
  await toRoundResult();
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
  });
  await waitForScreen(page, 'countdown', 9000);
  await waitForScreen(page, 'playing', 8000);
  log(`a blur on the round result: the next round started paused; blur and focus back: it started as usual`);

  assertEqual(await page.evaluate(() => window.__mc.getErrors()), [], 'no uncaught errors');
  assertEqual(consoleErrors, [], 'no console errors');

  // ── WebGL cannot start: an Italian panel with a focused reload button, and nothing else ──
  {
    const { other, errors } = await freshPage(page, baseUrl, '?debug=1', () => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/i.test(type) ? null : original.call(this, type, ...rest);
      };
    });
    await waitShown(other, '.mc-error', 15000);
    assertEqual(await textOf(other, '.mc-error h1'), 'La festa non parte', 'error title');
    assertEqual(
      await textOf(other, '.mc-error__detail'),
      'Non è stato possibile avviare la grafica 3D.',
      'error detail',
    );
    const facts = await other.evaluate(() => ({
      focused: document.activeElement?.textContent ?? null,
      screens: document.querySelectorAll('.mc-screen').length,
      canvases: document.querySelectorAll('canvas').length,
      lang: document.documentElement.lang,
    }));
    assertEqual(
      facts,
      { focused: 'Ricarica', screens: 0, canvases: 0, lang: 'it' },
      'only the panel, its button focused',
    );
    log(`webgl failure message: ${await textOf(other, '.mc-error__message')}`);
    await other.screenshot({ path: '.shots/qa-shell/robust-02-no-webgl.png' });
    assertEqual(errors, [], 'the failure is explained, not thrown');
    await other.close();
  }

  // ── no Web Audio at all: the game plays in silence ──
  {
    const { other, errors } = await freshPage(page, baseUrl, '?debug=1', () => {
      window.AudioContext = function () {
        throw new Error('AudioContext non disponibile');
      };
      window.webkitAudioContext = undefined;
    });
    await ready(other);
    await press(other, 'Space');
    await press(other, 'Space');
    await press(other, 'Space');
    await press(other, 'KeyP');
    await waitForScreen(other, 'playing', 8000);
    await other.keyboard.press('Space');
    await other.waitForTimeout(200);
    assert(
      (await stateOf(other)).bombs.some((bomb) => bomb.owner === 0),
      'a charge is laid without audio',
    );
    assertEqual(await other.evaluate(() => window.__mc.getErrors()), [], 'no errors without audio');
    assertEqual(errors, [], 'no console errors without audio');
    await other.close();
  }

  // ── Web Audio that breaks half-way through its set-up: still nothing in the way ──
  {
    const { other, errors } = await freshPage(page, baseUrl, '?debug=1', () => {
      AudioContext.prototype.createDynamicsCompressor = function () {
        throw new Error('audio rotto (simulato)');
      };
    });
    await ready(other);
    await press(other, 'Space');
    await press(other, 'Space');
    await press(other, 'Space');
    await press(other, 'KeyP');
    await waitForScreen(other, 'playing', 8000);
    await press(other, 'Escape');
    await expectScreen(other, 'paused');
    assertEqual(
      await other.evaluate(() => window.__mc.getErrors()),
      [],
      'a broken audio set-up is not an error for the game',
    );
    assertEqual(errors, [], 'no console errors with a broken audio set-up');
    await other.close();
  }

  // ── without ?debug=1 nothing of the debug hook exists ──
  {
    const { other, errors } = await freshPage(page, baseUrl, '');
    await other.waitForFunction(() => document.querySelector('.mc-title') !== null, undefined, { timeout: 15000 });
    await other.waitForTimeout(500);
    // three.js registers its own revision as window.__THREE__; nothing else may be there.
    const globals = await other.evaluate(() => ({
      mc: '__mc' in window ? typeof window.__mc : 'absent',
      underscored: Object.keys(window).filter((key) => key.startsWith('__') && key !== '__THREE__'),
    }));
    assertEqual(globals, { mc: 'absent', underscored: [] }, 'no debug globals');
    assertEqual(errors, [], 'no console errors without debug');
    await other.close();
  }
}
