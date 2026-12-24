/**
 * The adventure: menu → "Avventura" → lobby set for it (world row, no CPU) → two keyboards →
 * the first map (its label, the goal on the HUD, the music of the world) → a player knocked out by its
 * own blast, its key on its card and on the floor, the other one brings it back → both players lay a
 * charge and stay on it, knocked out by their own blasts: the map starts again → a map cleared (by hand, through the debug hook): the next one →
 * the last world cleared: the end of the adventure, the worlds unlocked in the lobby.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/adventure.mjs --out .shots/app/adventure
 */
import {
  assert,
  assertEqual,
  expectNoErrors,
  expectScreen,
  isShown,
  musicPlayed,
  press,
  ready,
  renderLog,
  soundsPlayed,
  stateOf,
  textOf,
  waitForScreen,
} from './lib.mjs';

const rowValue = (page, label) =>
  page.evaluate((wanted) => {
    const row = [...document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-row')].find(
      (element) => !element.hidden && element.querySelector('.mc-row__label')?.textContent === wanted,
    );
    return row?.querySelector('.mc-row__value')?.textContent ?? null;
  }, label);

const shownRows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-row')]
      .filter((row) => !row.hidden)
      .map((row) => row.querySelector('.mc-row__label')?.textContent),
  );

/** Debug: the map is cleared at the next tick - no enemy left, the generator down. */
const clearMap = (page) =>
  page.evaluate(() => {
    const state = window.__mc.getState();
    state.enemies = [];
    state.adventure.generator.hp = 0;
    state.adventure.generator.cooldown = 0;
  });

/** Waits for the result of the map and for "Avanti" to accept a press. */
async function waitForResult(page, wait) {
  await waitForScreen(page, ['roundEnd', 'matchEnd'], 20000);
  await page.waitForFunction(
    () => !document.querySelector('.mc-result--round')?.hidden || !document.querySelector('.mc-result--match')?.hidden,
  );
  await wait(900);
}

export default async function adventure({ page, shot, wait, log }) {
  await ready(page);
  await page.evaluate(() => localStorage.removeItem('miccia-corta.adventure.v6'));
  await press(page, 'Space');
  await expectScreen(page, 'menu');
  await press(page, 'ArrowDown');
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Avventura', 'second menu entry');
  await wait(200);
  await shot('01-menu');
  await press(page, 'Space');
  await expectScreen(page, 'lobby');

  // The lobby of the adventure: its mode, the world, nothing of the battle.
  assertEqual(await shownRows(page), ['Modalità', 'Mondo di partenza'], 'rows of the adventure');
  assertEqual(await rowValue(page, 'Modalità'), 'Avventura', 'mode');
  assertEqual(await rowValue(page, 'Mondo di partenza'), '1 · Il Cimitero', 'world');
  assertEqual(await textOf(page, '.mc-lobby:not(.mc-room) .mc-arena__name'), 'Il Cimitero', 'world card');
  await press(page, 'Space');
  await press(page, 'Enter');
  assertEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('.mc-lobby:not(.mc-room) .mc-seat')].map(
        (seat) => seat.className.match(/is-(human|cpu|free)/)?.[1],
      ),
    ),
    ['human', 'human', 'free', 'free'],
    'no CPU in the adventure',
  );
  // Locked worlds cannot be chosen.
  await press(page, 'KeyD');
  assertEqual(await rowValue(page, 'Mondo di partenza'), '1 · Il Cimitero', 'world 2 is locked');
  await wait(300);
  await shot('02-lobby');

  // The first map.
  const startedAt = (await soundsPlayed(page)).length;
  await press(page, 'KeyP');
  await expectScreen(page, 'countdown');
  assertEqual(await textOf(page, '.mc-count__round'), 'Mondo 1 · Mappa 1', 'stage label');
  assertEqual(await textOf(page, '.mc-count__detail'), 'Il cancello arrugginito', 'map name');
  assert(await isShown(page, '.mc-goal'), 'goal on the HUD');
  assert(!(await isShown(page, '.mc-timer')), 'no timer in the adventure');
  assertEqual(await textOf(page, '.mc-goal__stage'), '1-1', 'goal stage');
  await wait(1200);
  await shot('03-countdown');
  await waitForScreen(page, 'playing');
  assert((await musicPlayed(page)).includes('cimitero'), 'the music of the world');
  const first = await stateOf(page);
  assertEqual(first.adventure.generator.hp, first.adventure.generator.maxHp, 'generator whole');
  await wait(400);
  await shot('04-playing');

  // The second player lays a charge and stays on it: out, with its key on its card until somebody collects it.
  const keysShown = () =>
    page.evaluate(() => [...document.querySelectorAll('.mc-card__key')].map((key) => key.checkVisibility()));
  assertEqual(await keysShown(), [false, false], 'no key while everybody is alive');
  // The first one goes out of its reach.
  await page.evaluate(() => {
    const state = window.__mc.getState();
    const other = state.players[1];
    const cell = state.grid.findIndex((value, i) => {
      const cx = i % state.cols;
      const cy = (i - cx) / state.cols;
      return value === 0 && Math.abs(cx - other.x) > 2 && Math.abs(cy - other.y) > 2;
    });
    Object.assign(state.players[0], { x: cell % state.cols, y: Math.floor(cell / state.cols) });
  });
  await press(page, 'Enter');
  await page.waitForFunction(() => window.__mc.getState().players[1].alive === false, undefined, { timeout: 8000 });
  await page.waitForFunction(() => window.__mc.getState().pickups.some((pickup) => pickup.kind === 'revive'));
  await wait(150);
  assertEqual(await keysShown(), [false, true], 'the key on the card of the player who is out');
  await shot('04b-key');
  await page.evaluate(() => {
    const state = window.__mc.getState();
    const key = state.pickups.find((pickup) => pickup.kind === 'revive');
    Object.assign(state.players[0], { x: key.cx, y: key.cy });
  });
  await page.waitForFunction(() => window.__mc.getState().players[1].alive);
  await wait(150);
  assertEqual(await keysShown(), [false, false], 'back to life: no key any more');
  assertEqual((await stateOf(page)).players[1].canRevive, false, 'only once per map');
  await shot('04c-revived');

  // Both lay a charge and stay on it: their own blasts knock them out (friendly fire, as in the battle),
  // and the map starts again.
  await press(page, 'Space');
  await press(page, 'Enter');
  await waitForResult(page, wait);
  assertEqual(
    (await stateOf(page)).players.map((player) => player.alive),
    [false, false],
    'everybody knocked out',
  );
  assertEqual(await textOf(page, '.mc-result--round .mc-ribbon__text'), 'Tutti KO!', 'map lost');
  assert((await textOf(page, '.mc-result--round .mc-result__detail')).includes('tentativo n. 2'), 'second try');
  assert((await soundsPlayed(page)).slice(startedAt).includes('draw'), 'the sound of a lost map');
  await shot('05-failed');
  await press(page, 'Space');
  await waitForScreen(page, 'countdown');
  assertEqual(await textOf(page, '.mc-count__round'), 'Mondo 1 · Mappa 1', 'same map again');

  // Cleared: the team cheers, the next map comes.
  await waitForScreen(page, 'playing');
  await clearMap(page);
  await waitForResult(page, wait);
  assertEqual(await textOf(page, '.mc-result--round .mc-ribbon__text'), 'Mappa superata!', 'map cleared');
  assert(
    (await textOf(page, '.mc-result--round .mc-result__detail')).includes('Il viale delle lapidi'),
    'the next map is announced',
  );
  assertEqual((await renderLog(page)).celebrateTeam.length, 1, 'the team celebrates');
  await shot('06-cleared');
  await press(page, 'Space');
  await waitForScreen(page, 'countdown');
  assertEqual(await textOf(page, '.mc-count__round'), 'Mondo 1 · Mappa 2', 'second map');
  await wait(1200);
  await shot('07-second-map');

  // The last world, cleared map after map: the end of the adventure.
  await page.evaluate(() =>
    window.__mc.startMatch({
      participants: [
        { kind: 'human', slot: 0, device: 'kb1' },
        { kind: 'human', slot: 1, device: 'kb2' },
      ],
      arenaId: 'avventura-10-1',
      roundsToWin: 1,
      roundSeconds: 0,
      adventure: { startStage: 27 },
    }),
  );
  for (let map = 1; map <= 3; map++) {
    await waitForScreen(page, 'countdown');
    assertEqual(await textOf(page, '.mc-count__round'), `Mondo 10 · Mappa ${map}`, `world 10, map ${map}`);
    await waitForScreen(page, 'playing');
    assert((await musicPlayed(page)).includes('laboratorio'), 'the music of the last world');
    if (map === 3) await shot('08-last-map');
    await clearMap(page);
    await waitForResult(page, wait);
    if (map < 3) await press(page, 'Space');
  }
  await expectScreen(page, 'matchEnd');
  assertEqual(await textOf(page, '.mc-matchend__title'), 'Avventura completata!', 'adventure won');
  assertEqual(await textOf(page, '.mc-result--match .mc-button.is-focused'), 'Ricomincia', 'start again');
  assert((await soundsPlayed(page)).includes('matchWin'), 'the jingle of the end');
  const progress = await page.evaluate(() => JSON.parse(localStorage.getItem('miccia-corta.adventure.v6')));
  assertEqual(progress, { worlds: 10, completed: true }, 'progress stored');
  await wait(600);
  await shot('09-complete');

  // Back to the lobby: every world can be chosen now.
  await press(page, 'KeyD');
  await press(page, 'Space');
  await expectScreen(page, 'lobby');
  assertEqual(await rowValue(page, 'Mondo di partenza'), '10 · Il Laboratorio', 'the last world unlocked');
  await press(page, 'KeyA');
  assertEqual(await rowValue(page, 'Mondo di partenza'), '9 · Il Castello del Vampiro', 'any world');
  await shot('10-lobby-unlocked');
  await expectNoErrors(page);
  log('adventure flow ok');
}
