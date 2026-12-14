/**
 * QA on the REAL page: the match rules as the shell shows them. Every rounds-to-win and
 * round-time option of the lobby; the HUD clock, its last seconds, "no limit" and the
 * sudden-death announcement; a draw that gives nobody a point; HUD stars, kit and knock-outs
 * always equal to the state and to getScores(); the banners naming the right winner; CPU
 * opponents chosen in the lobby really in the match.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/qa-rules.mjs --out .shots/qa-shell/rules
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

const match = (participants, roundsToWin, roundSeconds) => ({
  participants,
  arenaId: 'piazza-grande',
  roundsToWin,
  roundSeconds,
});
const human = (slot, device) => ({ kind: 'human', slot, device });
const bot = (slot, difficulty = 'normal') => ({ kind: 'bot', slot, difficulty });
const startMatch = (page, settings, seed) => page.evaluate(([s, n]) => window.__mc.startMatch(s, n), [settings, seed]);
const fastForward = (page, seconds) => page.evaluate((s) => window.__mc.fastForward(s), seconds);

/** What every visible HUD card shows, in participant order. */
const hudCards = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.mc-card:not([hidden])')].map((card) => ({
      tag: card.querySelector('.mc-tag').textContent,
      stars: card.querySelectorAll('.mc-star').length,
      won: card.querySelectorAll('.mc-star.is-won').length,
      kit: [...card.querySelectorAll('.mc-stat__value')].map((value) => Number(value.textContent)),
      out: card.classList.contains('is-out'),
    })),
  );
const timer = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.mc-timer');
    const shown = (selector) => (el.querySelector(selector)?.getClientRects().length ?? 0) > 0;
    return {
      kind: el.dataset.kind,
      clock: shown('.mc-timer__clock') ? el.querySelector('.mc-timer__clock').textContent : null,
      word: shown('.mc-timer__word') ? el.querySelector('.mc-timer__word').textContent : null,
      infinity: shown('.mc-timer__infinity'),
      urgent: el.classList.contains('is-urgent'),
      label: el.getAttribute('aria-label'),
    };
  });

/** The HUD agrees with the round state and with the score of the match. */
async function expectHudInStep(page, what) {
  const [cards, state, scores] = [await hudCards(page), await stateOf(page), await scoresOf(page)];
  assertEqual(
    cards.map((card) => card.won),
    scores,
    `${what}: HUD stars = getScores()`,
  );
  state.players.forEach((player, index) => {
    assertEqual(
      cards[index].kit,
      [player.maxBombs, player.range, player.speedLevel + 1],
      `${what}: kit of player ${index + 1}`,
    );
    assertEqual(cards[index].out, !player.alive, `${what}: knock-out shown for player ${index + 1}`);
  });
}

export default async function rules({ page, shot, wait, log }) {
  const consoleErrors = watchConsole(page);
  await ready(page);
  await wait(400);

  // ── the options of the lobby ──
  await press(page, 'Space');
  await press(page, 'Space');
  await expectScreen(page, 'lobby');
  const value = () => textOf(page, '.mc-lobby__options .mc-row.is-focused .mc-row__value');
  await press(page, 'KeyS');
  const rounds = [];
  for (let i = 0; i < 6; i++) await press(page, 'KeyA');
  for (let i = 0; i < 5; i++) {
    rounds.push(await value());
    await press(page, 'KeyD');
  }
  assertEqual(rounds, ['1', '2', '3', '4', '5'], 'rounds to win offered');
  assertEqual(await value(), '5', 'the rounds stop at five');
  await press(page, 'KeyS');
  const times = [];
  for (let i = 0; i < 6; i++) await press(page, 'KeyA');
  for (let i = 0; i < 5; i++) {
    times.push(await value());
    await press(page, 'KeyD');
  }
  assertEqual(times, ['1:00', '1:30', '2:00', '3:00', 'Senza limite'], 'round lengths offered');

  // ── CPU opponents and difficulty chosen in the lobby reach the match ──
  await press(page, 'Space');
  for (let i = 0; i < 4; i++) await press(page, 'KeyW');
  await press(page, 'KeyD');
  await press(page, 'KeyD');
  assertEqual(await value(), '3', 'three CPU opponents');
  await press(page, 'KeyS');
  await press(page, 'KeyD');
  assertEqual(await value(), 'Difficile', 'hard CPUs');
  assertEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat.is-cpu .mc-seat__keys')].map((el) =>
        el.textContent.trim(),
      ),
    ),
    ['Difficile', 'Difficile', 'Difficile'],
    'the CPU seats show the difficulty',
  );
  await press(page, 'KeyP');
  await expectScreen(page, 'countdown');
  assertEqual(
    (await hudCards(page)).map((card) => card.tag),
    ['G1', 'CPU', 'CPU', 'CPU'],
    'one human and three CPUs in the HUD',
  );
  assertEqual((await stateOf(page)).players.length, 4, 'four automata in the round');
  assertEqual(
    await timer(page),
    { kind: 'unlimited', clock: null, word: null, infinity: true, urgent: false, label: 'Senza limite di tempo' },
    'no limit: the infinity sign',
  );
  assertEqual((await hudCards(page))[0].stars, 5, 'five stars to win');
  await wait(300);
  await shot('01-no-limit-five-rounds');

  // ── a round without a time limit never turns into sudden death ──
  await startMatch(page, match([human(0, 'kb1'), human(1, 'kb2')], 1, 0), 3);
  assertEqual(await fastForward(page, 400), 400 * 60, 'two players standing still: the round goes on');
  assertEqual((await timer(page)).kind, 'unlimited', 'still no clock');
  assert(!(await isShown(page, '.mc-banner')), 'no finale without a time limit');
  assertEqual((await stateOf(page)).collapse.collapsedRings, 0, 'the arena stays whole');

  // ── every rounds-to-win shows its stars; every time limit its clock ──
  for (const target of [1, 2, 3, 4, 5]) {
    await startMatch(page, match([human(0, 'kb1'), bot(1)], target, 60), 1);
    assertEqual(
      (await hudCards(page)).map((card) => [card.stars, card.won]),
      [
        [target, 0],
        [target, 0],
      ],
      `${target} stars, none won`,
    );
  }
  for (const [seconds, text] of [
    [60, '01:00'],
    [90, '01:30'],
    [120, '02:00'],
    [180, '03:00'],
  ]) {
    await startMatch(page, match([human(0, 'kb1'), human(1, 'kb2')], 1, seconds), 5);
    assertEqual(
      await timer(page),
      { kind: 'clock', clock: text, word: null, infinity: false, urgent: false, label: null },
      `clock of a ${seconds} s round`,
    );
  }

  // ── the last seconds, then the finale (two players standing still) ──
  await fastForward(page, 170.5);
  const last = await timer(page);
  assertEqual([last.clock, last.urgent], ['00:10', true], 'ten seconds left: the clock turns urgent');
  await fastForward(page, 9);
  assertEqual((await timer(page)).clock, '00:01', 'one second left');
  await fastForward(page, 0.6);
  const finale = await timer(page);
  assertEqual([finale.kind, finale.word], ['finale', 'FINALE!'], 'time is up: the HUD says FINALE!');
  assert(await isShown(page, '.mc-banner'), 'the sudden-death banner');
  assertEqual(await textOf(page, '.mc-banner'), "FINALE!L'arena crolla!", 'banner text');
  await wait(300);
  await shot('02-finale');

  // ── a draw: both lay a charge and stay on it ──
  await startMatch(page, match([human(0, 'kb1'), human(1, 'kb2')], 2, 90), 7);
  await waitForScreen(page, 'playing', 8000);
  await page.keyboard.down('Space');
  await page.keyboard.down('Enter');
  await wait(80);
  await page.keyboard.up('Space');
  await page.keyboard.up('Enter');
  await waitForScreen(page, 'roundEnd', 9000);
  await waitShown(page, '.mc-result--round:not([hidden])');
  assertEqual((await stateOf(page)).winner, null, 'nobody survived');
  assertEqual(await textOf(page, '.mc-ribbon__text'), 'Pareggio!', 'draw banner');
  assertEqual(await textOf(page, '.mc-result__detail'), 'Nessun punto: si rifà.', 'draw detail');
  assertEqual(await scoresOf(page), [0, 0], 'a draw gives nobody a point');
  await expectHudInStep(page, 'after a draw');
  await wait(300);
  await shot('03-draw');

  // ── a match of three: HUD, banners and the champion always agree with the score ──
  await startMatch(page, match([human(0, 'kb1'), bot(2, 'hard'), bot(3, 'easy')], 2, 60), 21);
  const tags = ['Rosso', 'Giallo', 'Verde'];
  let roundsPlayed = 0;
  for (; roundsPlayed < 10; roundsPlayed++) {
    const where = await waitForScreen(page, ['countdown', 'playing', 'matchEnd'], 12000);
    if (where === 'matchEnd') break;
    await expectHudInStep(page, `start of round ${roundsPlayed + 1}`);
    await fastForward(page, 400);
    const state = await stateOf(page);
    await waitShown(page, '.mc-result--round:not([hidden]), .mc-result--match:not([hidden])');
    await expectHudInStep(page, `end of round ${roundsPlayed + 1}`);
    if ((await page.evaluate(() => window.__mc.getScreen())) === 'matchEnd') {
      roundsPlayed += 1;
      break;
    }
    assertEqual(
      await textOf(page, '.mc-ribbon__text'),
      state.winner === null ? 'Pareggio!' : `Round a ${tags[state.winner]}!`,
      'round banner',
    );
    const boardStars = await page.evaluate(() =>
      [...document.querySelectorAll('.mc-scoreboard .mc-score')].map(
        (row) => row.querySelectorAll('.mc-star.is-won').length,
      ),
    );
    assertEqual(boardStars, await scoresOf(page), 'the round scoreboard agrees with the score');
    await wait(1100);
    await press(page, 'Enter');
  }
  const scores = await scoresOf(page);
  const champion = scores.indexOf(2);
  log(`three-player match: ${roundsPlayed} rounds, scores ${scores}`);
  assert(champion >= 0, `a champion with two rounds (${scores})`);
  assertEqual(
    await textOf(page, '.mc-matchend__title'),
    `${tags[champion]} vince la partita!`,
    'the champion is named',
  );
  const table = await page.evaluate(() =>
    [...document.querySelectorAll('.mc-stats tbody tr')].map((row) => [
      row.querySelector('.mc-stats__name').textContent,
      Number(row.cells[1].textContent),
    ]),
  );
  assertEqual(table[0], [tags[champion], 2], 'the champion heads the table');
  assertEqual(table.map((row) => row[1]).sort(), [...scores].sort(), 'the table lists every score');
  await wait(1200);
  await shot('04-match-end');

  // ── one round to win: the first round with a winner ends the match ──
  await startMatch(page, match([human(0, 'kb1'), bot(1, 'hard')], 1, 60), 9);
  for (let i = 0; i < 6; i++) {
    await waitForScreen(page, ['countdown', 'playing'], 12000);
    await fastForward(page, 400);
    const state = await stateOf(page);
    await waitShown(page, '.mc-result--round:not([hidden]), .mc-result--match:not([hidden])');
    if (state.winner !== null) {
      await expectScreen(page, 'matchEnd');
      assertEqual(
        await textOf(page, '.mc-matchend__title'),
        `${COLOURS[state.winner]} vince la partita!`,
        'one round decides',
      );
      break;
    }
    await expectScreen(page, 'roundEnd');
    await wait(1100);
    await press(page, 'Enter');
  }

  assertEqual(await page.evaluate(() => window.__mc.getErrors()), [], 'no uncaught errors');
  assertEqual(consoleErrors, [], 'no console errors');
}
