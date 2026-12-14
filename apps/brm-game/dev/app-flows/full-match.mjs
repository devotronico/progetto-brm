/**
 * M1 end to end: title → menu → lobby (two keyboards join, options) → countdown →
 * play (move, lay a charge, pause) → rounds → match end → rematch → abandon → lobby → menu.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/full-match.mjs --out .shots/app/match
 */
import {
  assert,
  assertEqual,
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

export default async function fullMatch({ page, shot, wait, log }) {
  await ready(page);
  await expectScreen(page, 'title');
  await wait(600);
  await shot('01-title');

  // Title → menu → lobby.
  await press(page, 'Space');
  await expectScreen(page, 'menu');
  await wait(300);
  await shot('02-menu');
  await press(page, 'Space');
  await expectScreen(page, 'lobby');
  assertEqual(
    await page.evaluate(() => document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat.is-human').length),
    0,
    'nobody seated yet',
  );
  assert(
    await page.evaluate(() => document.querySelector('.mc-lobby__start').classList.contains('is-disabled')),
    'start disabled without humans',
  );

  // Two keyboard players join; the default CPU stays.
  await press(page, 'Space');
  await press(page, 'Enter');
  assertEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat')].map(
        (seat) => seat.className.match(/is-(human|cpu|free)/)?.[1],
      ),
    ),
    ['human', 'human', 'cpu', 'free'],
    'seats',
  );
  assert((await soundsPlayed(page)).filter((sound) => sound === 'join').length === 2, 'two join sounds');

  // The cursor starts on the arena row: one row down is "rounds to win"; take it to 1.
  await press(page, 'KeyS');
  await pressTimes(page, 'KeyA', 2);
  assertEqual(await textOf(page, '.mc-lobby__options .mc-row.is-focused .mc-row__value'), '1', 'rounds to win');
  await wait(300);
  await shot('03-lobby');

  // P starts the match from anywhere.
  const startedAt = (await soundsPlayed(page)).length;
  await press(page, 'KeyP');
  await expectScreen(page, 'countdown');
  assert(await isShown(page, '.mc-hud'), 'HUD visible');
  assertEqual((await renderLog(page)).cameraMode, 'game', 'camera mode in a match');
  assertEqual((await renderLog(page)).labels, ['G1', 'G2', 'CPU'], 'labels given to the renderer');
  assert((await renderLog(page)).insets.top > 20, 'the HUD reports its height as a view inset');
  const frozen = await stateOf(page);
  assertEqual(frozen.tick, 0, 'simulation frozen during the countdown');
  await wait(1700);
  await shot('04-countdown');
  await waitForScreen(page, 'playing');
  await wait(250);
  await shot('05-go');
  const sinceStart = (await soundsPlayed(page)).slice(startedAt);
  assertEqual(sinceStart.filter((sound) => sound === 'countdown').length, 3, 'three countdown beeps');
  assert(sinceStart.includes('go'), 'go sound');
  assert((await musicPlayed(page)).includes('battle'), 'battle music');

  // Player 1 (WASD, spawns top-left) walks right and lays a charge.
  await page.keyboard.down('KeyD');
  await wait(450);
  await page.keyboard.up('KeyD');
  await press(page, 'Space');
  await wait(120);
  const playing = await stateOf(page);
  assert(playing.players[0].x > 1.5, `player 1 moved right (x = ${playing.players[0].x})`);
  assert(
    playing.bombs.some((bomb) => bomb.owner === 0),
    'player 1 laid a charge',
  );
  await shot('06-playing');

  // Pause freezes the simulation; Escape resumes.
  await press(page, 'Escape');
  await expectScreen(page, 'paused');
  const pausedTick = (await stateOf(page)).tick;
  await wait(400);
  assertEqual((await stateOf(page)).tick, pausedTick, 'tick frozen while paused');
  await shot('07-paused');
  await press(page, 'Escape');
  await expectScreen(page, 'playing');
  await wait(200);
  assert((await stateOf(page)).tick > pausedTick, 'tick advances after resuming');

  // Play the match out (one round to win; draws are replayed).
  const scores = await playOutMatch(page, log);
  log('final scores', JSON.stringify(scores));
  assertEqual(scores.filter((score) => score === 1).length, 1, 'exactly one winner with one round');
  assert((await soundsPlayed(page)).includes('matchWin'), 'matchWin jingle');
  assert((await renderLog(page)).celebrate.length >= 1, 'renderer.celebrate called');
  await wait(900);
  await shot('08-match-end');
  assert((await textOf(page, '.mc-matchend__title')).endsWith('vince la partita!'), 'match end title');

  // Rematch with the same settings, then abandon from the pause menu.
  await wait(400);
  await press(page, 'Space');
  await expectScreen(page, 'countdown');
  assertEqual(await scoresOf(page), [0, 0, 0], 'rematch starts from zero');
  await press(page, 'Escape');
  await expectScreen(page, 'paused');
  await pressTimes(page, 'KeyS', 2);
  await press(page, 'Space');
  assert(await isShown(page, '.mc-pause__sheet--confirm'), 'confirmation asked before abandoning');
  await wait(300);
  await shot('09-abandon');
  await press(page, 'KeyD');
  await press(page, 'Space');
  await expectScreen(page, 'lobby');
  assertEqual(
    await page.evaluate(() => document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat.is-human').length),
    2,
    'seats kept after the match',
  );
  assertEqual((await renderLog(page)).cameraMode, 'attract', 'attract camera back in the menus');
  assertEqual(await stateOf(page), null, 'no round state outside a match');
  assertEqual(await scoresOf(page), null, 'no scores outside a match');

  await press(page, 'Escape');
  await expectScreen(page, 'menu');
  const render = await renderLog(page);
  assertEqual(render.created, 1, 'the renderer is created once');
  await expectNoErrors(page);
}
