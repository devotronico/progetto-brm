/**
 * QA on the REAL page (three.js renderer, Web Audio): the whole journey by keyboard, every
 * scheme taking a turn - title → menu → how-to → settings → lobby → countdown → play → every
 * way of pausing and resuming → the abandon dialog → round end → next round → match end →
 * rematch (scores reset) → abandon → lobby → menu → title, without a single error and without
 * a single request to another host (the fonts are bundled).
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/qa-journey.mjs --out .shots/qa-shell/journey
 */
import {
  assert,
  assertEqual,
  expectScreen,
  isShown,
  press,
  ready,
  scoresOf,
  stateOf,
  textOf,
  waitForScreen,
  waitShown,
  watchConsole,
} from './lib.mjs';

const COLOURS = ['Rosso', 'Blu', 'Giallo', 'Verde'];

const focused = (page, scope) => textOf(page, `${scope} .mc-button.is-focused`);
const focusedRow = (page) => textOf(page, '.mc-lobby__options .mc-row.is-focused .mc-row__label');
const focusedValue = (page) => textOf(page, '.mc-lobby__options .mc-row.is-focused .mc-row__value');
const humans = (page) =>
  page.evaluate(() => document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat.is-human').length);
/** Stars lit on each visible HUD card, in participant order. */
const hudStars = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.mc-card:not([hidden])')].map(
      (card) => card.querySelectorAll('.mc-star.is-won').length,
    ),
  );

export default async function journey({ page, shot, wait, baseUrl, log }) {
  const consoleErrors = watchConsole(page);
  const foreign = [];
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(baseUrl) && !/^(data|blob):/.test(url)) foreign.push(url);
  });
  await page.reload();
  await ready(page);
  await wait(600);
  assertEqual(
    await page.evaluate(() => ({
      lang: document.documentElement.lang,
      title: document.title,
      viewport: document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? null,
      charset: document.characterSet,
      icon: document.querySelector('link[rel~="icon"]')?.getAttribute('href')?.slice(0, 5) ?? null,
    })),
    {
      lang: 'it',
      title: 'Miccia Corta',
      viewport: 'width=device-width, initial-scale=1.0',
      charset: 'UTF-8',
      icon: 'data:',
    },
    'the page says it is Italian, has a title, a viewport and its own icon',
  );
  await expectScreen(page, 'title');
  assert(await isShown(page, '.mc-title__prompt'), 'the title invites to press a key');

  // ── title → menu (Space), how-to (arrows + Enter) and back (Escape) ──
  await press(page, 'Space');
  await expectScreen(page, 'menu');
  assertEqual(await focused(page, '.mc-menu'), 'Gioca', 'the menu opens on Gioca');
  await press(page, 'ArrowDown');
  assertEqual(await focused(page, '.mc-menu'), 'Avventura', 'arrows move the cursor');
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await expectScreen(page, 'howto');
  await press(page, 'Escape');
  await expectScreen(page, 'menu');

  // ── settings (IJKL + M) and back (Backspace) ──
  await press(page, 'KeyK');
  assertEqual(await focused(page, '.mc-menu'), 'Impostazioni', 'IJKL moves the cursor');
  await press(page, 'KeyM');
  await expectScreen(page, 'settings');
  await press(page, 'Backspace');
  await expectScreen(page, 'menu');

  // ── lobby (numeric keypad): one keyboard joins against the default CPU ──
  for (let step = 0; step < 5; step++) await press(page, 'Numpad8');
  assertEqual(await focused(page, '.mc-menu'), 'Gioca', 'the keypad moves the cursor');
  await press(page, 'Numpad0');
  await expectScreen(page, 'lobby');
  assertEqual(await humans(page), 0, 'nobody is seated by opening the lobby');
  await press(page, 'Space');
  assertEqual(await humans(page), 1, 'WASD joined with Space');
  assert((await textOf(page, '.mc-lobby__status')).startsWith('Tutto pronto'), 'the lobby says it is ready');
  assertEqual(await focusedRow(page), 'Arena', 'the cursor waits on the arena row');
  await press(page, 'KeyS');
  await press(page, 'KeyA');
  assertEqual(await focusedValue(page), '2', 'two rounds to win');
  await press(page, 'KeyS');
  assertEqual(await focusedValue(page), '2:00', 'two minutes per round');
  await wait(300);
  await shot('01-lobby');

  // ── start (P) → countdown → play ──
  await press(page, 'KeyP');
  await expectScreen(page, 'countdown');
  assert(await isShown(page, '.mc-hud'), 'the HUD is up');
  assertEqual(
    await page.evaluate(() => document.querySelectorAll('.mc-card:not([hidden])').length),
    2,
    'one HUD card per participant',
  );
  assertEqual(await textOf(page, '.mc-timer__clock'), '02:00', 'the clock starts at two minutes');
  assertEqual(await hudStars(page), [0, 0], 'no star yet');
  await waitForScreen(page, 'playing', 8000);

  // ── every way to pause and resume ──
  await press(page, 'Escape');
  await expectScreen(page, 'paused');
  assertEqual(await focused(page, '.mc-pause'), 'Riprendi', 'the pause opens on Riprendi');
  const frozenTick = (await stateOf(page)).tick;
  await wait(500);
  assertEqual((await stateOf(page)).tick, frozenTick, 'the round stands still while paused');
  await press(page, 'Escape');
  await expectScreen(page, 'playing');
  await press(page, 'KeyP');
  await expectScreen(page, 'paused');
  await press(page, 'Space');
  await expectScreen(page, 'playing');
  assert(!(await stateOf(page)).bombs.some((bomb) => bomb.owner === 0), 'the Space that chose Riprendi laid no charge');

  // ── the abandon dialog: opened, cancelled with back, then the pause key resumes ──
  await press(page, 'KeyP');
  await expectScreen(page, 'paused');
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  assertEqual(await focused(page, '.mc-pause'), 'Abbandona la partita', 'cursor on abandon');
  await press(page, 'Enter');
  assert(await isShown(page, '.mc-pause__sheet--confirm'), 'the abandon question is asked');
  assertEqual(await focused(page, '.mc-pause__sheet--confirm'), 'No, si continua', 'the safe answer is preselected');
  await wait(250);
  await shot('02-abandon-question');
  await press(page, 'Escape');
  assert(!(await isShown(page, '.mc-pause__sheet--confirm')), 'back closes the question');
  await expectScreen(page, 'paused');
  await press(page, 'KeyP');
  await expectScreen(page, 'playing');

  // ── rounds until the match is decided; the HUD stars follow the score ──
  const participants = ['Rosso', 'Blu'];
  for (let round = 1; round <= 9; round++) {
    const where = await waitForScreen(page, ['countdown', 'playing', 'matchEnd'], 12000);
    if (where === 'matchEnd') break;
    await page.evaluate(() => window.__mc.fastForward(400));
    const state = await stateOf(page);
    assertEqual(state.phase, 'over', `round ${round} is over`);
    await waitShown(page, '.mc-result--round:not([hidden]), .mc-result--match:not([hidden])', 5000);
    const scores = await scoresOf(page);
    assertEqual(await hudStars(page), scores, `HUD stars after round ${round}`);
    if ((await page.evaluate(() => window.__mc.getScreen())) === 'matchEnd') break;
    const ribbon = await textOf(page, '.mc-ribbon__text');
    const expected = state.winner === null ? 'Pareggio!' : `Round a ${participants[state.winner]}!`;
    assertEqual(ribbon, expected, `round ${round} banner names the winner`);
    log(`round ${round}: winner ${state.winner}, scores ${scores}`);
    if (round === 1) {
      await wait(300);
      await shot('03-round-end');
    }
    await wait(1100);
    await press(page, 'Space');
    await expectScreen(page, 'countdown');
  }

  // ── match end: the right champion, the guard, then a rematch from zero ──
  await expectScreen(page, 'matchEnd');
  const final = await scoresOf(page);
  const champion = final.findIndex((score) => score === 2);
  assert(champion >= 0, `somebody won two rounds (${final})`);
  assertEqual(
    await textOf(page, '.mc-matchend__title'),
    `${COLOURS[champion]} vince la partita!`,
    'the match winner is named',
  );
  assertEqual(
    await textOf(page, '.mc-stats tbody tr.is-winner .mc-stats__name'),
    COLOURS[champion],
    'the champion leads the table',
  );
  await press(page, 'Space', 80);
  await expectScreen(page, 'matchEnd');
  await wait(1100);
  await shot('04-match-end');
  assertEqual(await focused(page, '.mc-result--match'), 'Rivincita', 'the cursor waits on Rivincita');
  await press(page, 'Space');
  await expectScreen(page, 'countdown');
  assertEqual(await scoresOf(page), [0, 0], 'the rematch starts from zero');
  assertEqual(await hudStars(page), [0, 0], 'and so does the HUD');
  assertEqual((await stateOf(page)).tick, 0, 'a fresh round');

  // ── abandon for real: back to the lobby, which kept its players and options ──
  await waitForScreen(page, 'playing', 8000);
  await press(page, 'Escape');
  await expectScreen(page, 'paused');
  await press(page, 'ArrowUp');
  assertEqual(await focused(page, '.mc-pause'), 'Abbandona la partita', 'the pause list wraps around');
  await press(page, 'Enter');
  await press(page, 'ArrowRight');
  assertEqual(await focused(page, '.mc-pause__sheet--confirm'), 'Sì, abbandona', 'cursor on yes');
  await press(page, 'Enter');
  await expectScreen(page, 'lobby');
  assertEqual(await stateOf(page), null, 'no round outside a match');
  assertEqual(await scoresOf(page), null, 'no score outside a match');
  assertEqual(await humans(page), 1, 'the lobby kept its player');
  assert(!(await isShown(page, '.mc-hud')), 'the HUD is gone');

  // ── and all the way back ──
  await press(page, 'Escape');
  await expectScreen(page, 'menu');
  await press(page, 'Escape');
  await expectScreen(page, 'title');

  assertEqual(await page.evaluate(() => window.__mc.getErrors()), [], 'no uncaught errors');
  assertEqual(consoleErrors, [], 'no console errors');
  assertEqual(foreign, [], 'no request to another host');
}
