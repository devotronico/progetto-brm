/**
 * QA of what the screens look like, on the sandbox (same DOM as the real page): on every
 * screen the focus is visible, text on its panel meets WCAG AA contrast, and with
 * prefers-reduced-motion the CSS animations stop; the HUD reports the strip it covers for
 * every arena and window size; the show behind the menus never leaks sound or rounds.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/qa-screens.mjs --out .shots/qa-shell/screens
 */
import {
  assert,
  assertEqual,
  audioLog,
  expectNoErrors,
  expectScreen,
  playOutMatch,
  press,
  pressTimes,
  ready,
  renderLog,
  waitForScreen,
  waitShown,
} from './lib.mjs';

const ARENAS = [
  'piazza-grande',
  'orto-stretto',
  'molo-lungo',
  'fontana-vecchia',
  'tetti-e-comignoli',
  'parco-delle-lucciole',
];
const FOUR = [
  { kind: 'human', slot: 0, device: 'kb1' },
  { kind: 'human', slot: 1, device: 'kb2' },
  { kind: 'bot', slot: 2, difficulty: 'easy' },
  { kind: 'bot', slot: 3, difficulty: 'easy' },
];

/**
 * Text that fails WCAG AA against the panel it sits on (4.5:1, or 3:1 for large text).
 * The panel is the nearest ancestor with a background colour or gradient; every colour of a
 * gradient counts, so the worst spot decides. Text straight over the 3D view has no panel
 * and is not judged here; greyed-out controls are exempt.
 */
function contrastProblems() {
  const parse = (text) => {
    const match = /rgba?\(([^)]+)\)/.exec(text);
    if (match === null) return null;
    const [r, g, b, a = 1] = match[1]
      .split(/[ ,/]+/)
      .filter(Boolean)
      .map(Number);
    return [r, g, b, a];
  };
  const channel = (value) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const over = (top, bottom) => top.slice(0, 3).map((value, i) => value * top[3] + bottom[i] * (1 - top[3]));
  /** Colours an element paints behind its text, or null when it paints nothing solid. */
  const paints = (el) => {
    const style = getComputedStyle(el);
    const colours = [];
    const fill = parse(style.backgroundColor);
    for (const stop of style.backgroundImage.matchAll(/rgba?\([^)]+\)/g)) {
      const colour = parse(stop[0]);
      if (colour !== null && colour[3] >= 0.99) colours.push(colour);
    }
    if (fill !== null && fill[3] >= 0.99) colours.push(fill);
    return colours.length > 0 ? colours : null;
  };
  const problems = [];
  for (const el of document.querySelectorAll('.mc-ui *, .mc-error *')) {
    const own = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim() !== '');
    if (!own || el.getClientRects().length === 0) continue;
    if (el.closest('.is-disabled, [aria-disabled="true"], [aria-hidden="true"]') !== null) continue;
    let panel = null;
    for (let at = el; at !== null && panel === null; at = at.parentElement) panel = paints(at);
    if (panel === null) continue;
    const style = getComputedStyle(el);
    // Lettering with a solid outline (ribbons, countdown, logo) reads through its fill or its outline.
    const outlined =
      parseFloat(style.webkitTextStrokeWidth) >= 1.5 && (parse(style.webkitTextStrokeColor)?.[3] ?? 0) >= 0.99;
    const inks = outlined ? [parse(style.color), parse(style.webkitTextStrokeColor)] : [parse(style.color)];
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const needed = large ? 3 : 4.5;
    const worst = Math.min(...panel.map((bg) => Math.max(...inks.map((ink) => ratio(over(ink, bg), bg)))));
    if (worst < needed)
      problems.push(`"${el.textContent.trim().slice(0, 40)}" ${worst.toFixed(2)}:1 (needs ${needed})`);
  }
  return [...new Set(problems)].slice(0, 12);
}

/** The cursor of the screen in front: exactly one focused control, with a ring or a fill that tells it apart. */
function focusProblems() {
  const focused = [...document.querySelectorAll('.is-focused')].filter((el) => el.getClientRects().length > 0);
  if (focused.length !== 1) return [`${focused.length} focused controls on screen`];
  const el = focused[0];
  const style = getComputedStyle(el);
  const ring =
    style.outlineStyle !== 'none' &&
    !/rgba\([^)]*,\s*0\)$/.test(style.outlineColor) &&
    parseFloat(style.outlineWidth) >= 2;
  return ring
    ? []
    : [
        `the focus on "${el.textContent.trim().slice(0, 30)}" has no visible ring (${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor})`,
      ];
}

/** The focus check, given the ring's fade-in (a CSS transition) time to finish even on a busy machine. */
async function expectFocus(page, label) {
  try {
    await page
      .waitForFunction(`(${focusProblems.toString()})().length === 0`, undefined, { timeout: 1500, polling: 100 })
      .catch(() => undefined);
  } finally {
    assertEqual(await page.evaluate(focusProblems), [], `${label}: focus`);
  }
}

export default async function screens({ page, shot, wait, log }) {
  await ready(page);
  await wait(500);
  const check = async (label) => {
    await wait(350);
    assertEqual(await page.evaluate(contrastProblems), [], `${label}: contrast`);
    await expectFocus(page, label);
  };

  // ── every screen with a cursor ──
  assertEqual(await page.evaluate(contrastProblems), [], 'title: contrast');
  await press(page, 'Space');
  await check('menu');
  await pressTimes(page, 'KeyS', 2);
  await press(page, 'Space');
  await expectScreen(page, 'online');
  await check('online');
  await press(page, 'Escape');
  await press(page, 'KeyS');
  await press(page, 'Space');
  await expectScreen(page, 'maps');
  await check('maps');
  await press(page, 'Space');
  await expectScreen(page, 'editor');
  // The editor opens on the map, whose cursor is a cell: the options come with back.
  await press(page, 'Escape');
  await check('editor');
  // A new map is not saved: leaving takes a second press.
  await press(page, 'Escape');
  await press(page, 'Escape');
  await expectScreen(page, 'maps');
  await press(page, 'Escape');
  await press(page, 'KeyS');
  await press(page, 'Space');
  await expectScreen(page, 'howto');
  await check('how-to');
  await press(page, 'Escape');
  await press(page, 'KeyS');
  await press(page, 'Space');
  await expectScreen(page, 'settings');
  await check('settings');
  // The other six rows, then the two buttons.
  for (let row = 0; row < 8; row++) {
    await press(page, 'KeyS', 220);
    await expectFocus(page, `settings row ${row + 2}`);
  }
  await press(page, 'Escape');
  await pressTimes(page, 'KeyW', 5);
  await press(page, 'Space');
  await expectScreen(page, 'lobby');
  await check('empty lobby');
  await press(page, 'Space');
  await press(page, 'Enter');
  // All the way round, through the controls under the first seat and the mode, back to the arena.
  for (let row = 0; row < 9; row++) {
    await press(page, 'KeyS', 220);
    await expectFocus(page, `lobby row ${row}`);
  }
  await check('lobby with players');

  // ── the CPU opponents chosen in the lobby are the ones that play ──
  await press(page, 'KeyW');
  await press(page, 'KeyD');
  await press(page, 'KeyW');
  await press(page, 'KeyD');
  const botsBefore = await page.evaluate(() => window.__botLog.length);
  await press(page, 'KeyP');
  await waitForScreen(page, 'playing');
  assertEqual(
    await page.evaluate((from) => window.__botLog.slice(from), botsBefore),
    [
      { index: 2, difficulty: 'hard' },
      { index: 3, difficulty: 'hard' },
    ],
    'two hard CPUs, as chosen, play the match',
  );
  await press(page, 'Escape');
  await check('pause');
  await pressTimes(page, 'KeyS', 2);
  await press(page, 'Space');
  await check('abandon question');
  await press(page, 'Escape');
  await press(page, 'Escape');
  await page.evaluate(() => window.__mc.fastForward(400));
  await waitShown(page, '.mc-result--round:not([hidden]), .mc-result--match:not([hidden])');
  await wait(1200);
  assertEqual(await page.evaluate(contrastProblems), [], 'round or match result: contrast');
  await page.evaluate(
    (participants) =>
      window.__mc.startMatch({ participants, arenaId: 'piazza-grande', roundsToWin: 1, roundSeconds: 60 }),
    FOUR,
  );
  await playOutMatch(page, log);
  await wait(1200);
  await check('match end');

  // ── reduced motion: the CSS animations stop ──
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const durations = await page.evaluate(
    () =>
      [...document.querySelectorAll('.mc-ui *')]
        .filter((el) => el.getClientRects().length > 0)
        .map((el) =>
          getComputedStyle(el)
            .animationDuration.split(',')
            .map((value) => parseFloat(value) * (value.trim().endsWith('ms') ? 0.001 : 1)),
        )
        .flat()
        .filter((seconds) => seconds > 0.001).length,
  );
  assertEqual(durations, 0, 'no running CSS animation with reduced motion');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // ── the HUD tells the renderer the strip it covers, for every arena and window size ──
  for (const [width, height] of [
    [1280, 720],
    [800, 600],
    [1920, 1080],
    [1024, 576],
  ]) {
    await page.setViewportSize({ width, height });
    for (const arenaId of ARENAS) {
      await page.evaluate(
        ([participants, id]) => window.__mc.startMatch({ participants, arenaId: id, roundsToWin: 3, roundSeconds: 60 }),
        [FOUR, arenaId],
      );
      await wait(120);
      const facts = await page.evaluate(() => ({
        inset: window.__renderLog.insets.top,
        hudBottom: Math.ceil(document.querySelector('.mc-hud').getBoundingClientRect().bottom),
        arena: window.__renderLog.arenaId,
      }));
      assertEqual(facts.arena, arenaId, 'the round is on that arena');
      assert(
        facts.inset >= facts.hudBottom,
        `${width}x${height} ${arenaId}: inset ${facts.inset} covers the HUD down to ${facts.hudBottom}`,
      );
    }
  }

  // ── the most crowded HUD (five stars, every badge, big numbers) in every window, down to
  //    a browser snapped to half a laptop screen: inside the window, round badges, arena clear ──
  await page.evaluate(
    (participants) =>
      window.__mc.startMatch({ participants, arenaId: 'piazza-grande', roundsToWin: 5, roundSeconds: 180 }),
    FOUR,
  );
  await waitForScreen(page, 'playing', 8000);
  await page.evaluate(() => {
    // Debug only: the live state, as if everybody had picked up everything.
    for (const player of window.__mc.getState().players)
      Object.assign(player, { kick: true, pierce: true, shield: true, maxBombs: 8, range: 9, speedLevel: 4 });
  });
  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
    [1024, 576],
    [800, 600],
    [683, 700],
    [640, 480],
  ]) {
    await page.setViewportSize({ width, height });
    await wait(250);
    const hudFacts = await page.evaluate(() => {
      const outside = [...document.querySelectorAll('.mc-hud *')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1);
      });
      const badges = [...document.querySelectorAll('.mc-badge:not([hidden])')].map((el) => el.getBoundingClientRect());
      return {
        outside: outside.map((el) => el.className.toString().split(' ')[0]).slice(0, 5),
        badges: badges.length,
        oval: badges.filter((r) => Math.abs(r.width - r.height) > 0.5).length,
        spill: [...document.querySelectorAll('.mc-card')].filter(
          (card) =>
            card.querySelector('.mc-card__kit').getBoundingClientRect().right > card.getBoundingClientRect().right,
        ).length,
        inset: window.__renderLog.insets.top,
        hudBottom: Math.ceil(document.querySelector('.mc-hud').getBoundingClientRect().bottom),
      };
    });
    assertEqual(hudFacts.outside, [], `${width}x${height}: every part of the crowded HUD is inside the window`);
    assertEqual(
      [hudFacts.badges, hudFacts.oval, hudFacts.spill],
      [12, 0, 0],
      `${width}x${height}: 12 round badges, inside their cards`,
    );
    assert(
      hudFacts.inset >= hudFacts.hudBottom,
      `${width}x${height}: the inset ${hudFacts.inset} follows the crowded HUD down to ${hudFacts.hudBottom}`,
    );
    if (width === 683) await shot('hud-crowded-683x700');
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  // ── back to the menus: the show behind them is silent and only one round at a time ──
  await page.evaluate(() =>
    window.__mc.startMatch({
      participants: [
        { kind: 'human', slot: 0, device: 'kb1' },
        { kind: 'bot', slot: 1, difficulty: 'easy' },
      ],
      arenaId: 'orto-stretto',
      roundsToWin: 1,
      roundSeconds: 60,
    }),
  );
  await playOutMatch(page, log);
  await wait(1100);
  await press(page, 'KeyD');
  await press(page, 'KeyD');
  const before = await renderLog(page);
  await press(page, 'Space');
  await expectScreen(page, 'menu');
  const shownAt = (await audioLog(page)).length;
  await wait(1500);
  const after = await renderLog(page);
  assertEqual(after.startRound - before.startRound, 1, 'one attract round starts behind the menu');
  assertEqual(after.cameraMode, 'attract', 'with the attract camera');
  assert(after.syncTick > before.syncTick, 'and it is being played');
  const heard = (await audioLog(page))
    .slice(shownAt)
    .filter((entry) => entry.type === 'events' || entry.type === 'play');
  assertEqual(heard, [], 'the attract round is never heard');
  await expectNoErrors(page);
}
