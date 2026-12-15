/**
 * M2: what happens inside and around the rounds - the debug hook, the finale, a draw, the
 * settings opened from the pause, the ways out of a finished match, every keyboard scheme
 * in the menus, and nothing piling up after several matches.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/rounds.mjs --out .shots/app/rounds
 */
import {
  assert,
  assertEqual,
  audioLog,
  expectNoErrors,
  expectScreen,
  isShown,
  musicPlayed,
  playOutMatch,
  press,
  pressTimes,
  ready,
  renderLog,
  scoresOf,
  soundsPlayed,
  stateOf,
  textOf,
  waitForScreen,
} from './lib.mjs';

const duel = (roundSeconds, roundsToWin = 2) => ({
  participants: [
    { kind: 'human', slot: 0, device: 'kb1' },
    { kind: 'human', slot: 1, device: 'kb2' },
  ],
  arenaId: 'piazza-grande',
  roundsToWin,
  roundSeconds,
});

const versusCpu = (roundsToWin) => ({
  participants: [
    { kind: 'human', slot: 0, device: 'kb1' },
    { kind: 'bot', slot: 2, difficulty: 'hard' },
  ],
  arenaId: 'orto-stretto',
  roundsToWin,
  roundSeconds: 60,
});

const startMatch = (page, settings, seed) => page.evaluate(([s, n]) => window.__mc.startMatch(s, n), [settings, seed]);
const fastForward = (page, seconds) => page.evaluate((s) => window.__mc.fastForward(s), seconds);
const timerKind = (page) => page.evaluate(() => document.querySelector('.mc-timer').dataset.kind);
const eventBatches = async (page) => (await audioLog(page)).filter((entry) => entry.type === 'events').length;
const nodeCount = (page) => page.evaluate(() => document.querySelectorAll('*').length);

export default async function rounds({ page, shot, wait, log }) {
  await ready(page);

  // ── "press any key": also one the game has no use for, but not the keys that mean "back" ──
  await press(page, 'Escape');
  await expectScreen(page, 'title');
  await press(page, 'KeyQ');
  await expectScreen(page, 'menu');
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Gioca', 'the cursor waits on the first entry');
  await press(page, 'Escape');
  await expectScreen(page, 'title');

  // ── every keyboard scheme moves through the menus ──
  await press(page, 'Enter');
  await expectScreen(page, 'menu');
  await press(page, 'KeyK');
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Gioca online', 'IJKL moves the cursor');
  await press(page, 'Numpad5');
  assertEqual(
    await textOf(page, '.mc-menu .mc-button.is-focused'),
    'Editor di mappe',
    'the numeric pad moves the cursor',
  );
  await press(page, 'ArrowUp');
  await press(page, 'KeyW');
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Gioca', 'arrows and WASD move it back');
  await press(page, 'Numpad0');
  await expectScreen(page, 'lobby');
  assertEqual(
    await page.evaluate(() => document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat.is-human').length),
    0,
    'opening the lobby seats nobody',
  );
  await press(page, 'Backspace');
  await expectScreen(page, 'menu');

  // ── attract mode makes no game sound ──
  await wait(1200);
  assertEqual(await eventBatches(page), 0, 'the attract round is never heard');

  // ── debug hook: a seed fixes the round ──
  await startMatch(page, duel(60), 42);
  await expectScreen(page, 'countdown');
  const firstDeal = JSON.stringify(await stateOf(page));
  assertEqual((await renderLog(page)).cameraMode, 'game', 'game camera');
  await startMatch(page, duel(60), 42);
  assertEqual(JSON.stringify(await stateOf(page)), firstDeal, 'same seed, same round');
  await startMatch(page, duel(60), 43);
  assert(JSON.stringify(await stateOf(page)) !== firstDeal, 'another seed, another round');
  assertEqual(await scoresOf(page), [0, 0], 'scores start from zero');
  const invalid = await page.evaluate(() => {
    try {
      window.__mc.startMatch({ participants: [], arenaId: 'piazza-grande', roundsToWin: 1, roundSeconds: 60 });
      return 'accepted';
    } catch (error) {
      return String(error);
    }
  });
  assert(invalid.includes('Invalid match settings'), `invalid settings are refused (${invalid})`);
  await expectScreen(page, 'countdown');

  // ── the last seconds, then the finale ──
  // Measured inside one evaluate: once the round runs, the next animation frame steps it as well.
  const [ran, synced] = await page.evaluate(() => {
    const before = window.__renderLog.syncTick;
    const ticks = window.__mc.fastForward(51);
    return [ticks, window.__renderLog.syncTick - before];
  });
  assertEqual(ran, 51 * 60, 'fast-forward runs the ticks it was asked for');
  assertEqual(synced, 51 * 60, 'the renderer followed every tick');
  await expectScreen(page, 'playing');
  assertEqual(await textOf(page, '.mc-timer__clock'), '00:09', 'nine seconds left');
  assert(
    await page.evaluate(() => document.querySelector('.mc-timer').classList.contains('is-urgent')),
    'the timer turns urgent',
  );
  await wait(250);
  await shot('01-last-seconds');
  const beforeFinale = (await audioLog(page)).length;
  await fastForward(page, 9.2);
  assertEqual(await timerKind(page), 'finale', 'the timer announces the finale');
  assertEqual((await musicPlayed(page, beforeFinale)).at(-1), 'finale', 'finale music');
  assert(await isShown(page, '.mc-banner'), 'finale banner');
  assertEqual(await textOf(page, '.mc-banner__title'), 'FINALE!', 'banner text');
  await wait(450);
  await shot('02-finale');
  await wait(3000);
  assert(!(await isShown(page, '.mc-banner')), 'the banner goes away by itself');
  assertEqual((await eventBatches(page)) > 0, true, 'game events reach the audio during a match');

  // ── a draw: both lay a charge and stay on it ──
  await startMatch(page, duel(0), 7);
  await waitForScreen(page, 'playing');
  assertEqual(await timerKind(page), 'unlimited', 'no clock without a time limit');
  await wait(150);
  const beforeDraw = (await audioLog(page)).length;
  await page.keyboard.down('Space');
  await page.keyboard.down('Enter');
  await wait(80);
  await page.keyboard.up('Space');
  await page.keyboard.up('Enter');
  await shot('03-no-limit');
  await waitForScreen(page, 'roundEnd', 9000);
  await page.waitForFunction(
    () => document.querySelector('.mc-result--round')?.getClientRects().length > 0,
    undefined,
    { timeout: 4000 },
  );
  assertEqual((await stateOf(page)).winner, null, 'nobody survived');
  assertEqual(await textOf(page, '.mc-ribbon__text'), 'Pareggio!', 'draw banner');
  assert((await soundsPlayed(page, beforeDraw)).includes('draw'), 'draw sound');
  assertEqual(await scoresOf(page), [0, 0], 'a draw gives no point');
  assertEqual((await renderLog(page)).celebrate.at(-1), null, 'the renderer is told nobody won');
  await wait(600);
  await shot('04-draw');

  // ── the settings, opened from the pause ──
  await wait(600);
  await press(page, 'Enter');
  await expectScreen(page, 'countdown');
  await press(page, 'KeyP');
  await expectScreen(page, 'paused');
  const frozen = (await renderLog(page)).frozenFrames;
  await wait(200);
  assert((await renderLog(page)).frozenFrames > frozen, 'a paused round is still drawn, with time standing still');
  await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await expectScreen(page, 'settings');
  // Master, music, effects and voices, then the quality.
  await pressTimes(page, 'ArrowDown', 4);
  await press(page, 'ArrowLeft');
  assertEqual((await renderLog(page)).quality, 'medium', 'quality changed while a match is paused');
  await wait(300);
  await shot('05-settings-in-pause');
  await press(page, 'ArrowRight');
  await press(page, 'Escape');
  await expectScreen(page, 'paused');
  assert(await isShown(page, '.mc-pause__sheet'), 'back on the pause menu');
  await press(page, 'Escape');
  await expectScreen(page, 'countdown');
  assert(
    (await audioLog(page)).some((entry) => entry.type === 'paused' && entry.paused === false),
    'audio resumed',
  );

  // ── the ways out of a finished match ──
  await startMatch(page, versusCpu(2), 11);
  assertEqual((await renderLog(page)).labels, ['G1', 'CPU'], 'a human against the CPU');
  const scores = await playOutMatch(page, log);
  assert(Math.max(...scores) === 2, `somebody won two rounds (${scores})`);
  await wait(1300);
  await shot('06-match-end');
  await press(page, 'ArrowRight');
  await press(page, 'Enter');
  await expectScreen(page, 'lobby');
  assertEqual((await renderLog(page)).cameraMode, 'attract', 'the show is back behind the lobby');
  assertEqual((await musicPlayed(page)).at(-1), 'menu', 'menu music is back');
  assertEqual(await stateOf(page), null, 'no match state outside a match');

  // ── nothing piles up: the same match twice leaves the same interface behind ──
  const quickMatch = async (seed) => {
    await startMatch(page, versusCpu(1), seed);
    await playOutMatch(page, log);
    await wait(1100);
    await press(page, 'KeyD');
    await press(page, 'KeyD');
    assertEqual(await textOf(page, '.mc-result--match .mc-button.is-focused'), 'Menu', 'cursor on the last button');
    await press(page, 'Space');
    await expectScreen(page, 'menu');
    return nodeCount(page);
  };
  const nodesAfterOne = await quickMatch(5);
  assertEqual(await quickMatch(6), nodesAfterOne, 'the interface does not grow from one match to the next');
  const session = await renderLog(page);
  assertEqual([session.created, session.disposed], [1, 0], 'one renderer for the whole session');
  assertEqual(await page.evaluate(() => document.querySelectorAll('canvas').length), 1, 'one canvas');
  await expectNoErrors(page);
}
