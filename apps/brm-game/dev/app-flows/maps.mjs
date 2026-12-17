/**
 * The map editor: from the menu to a new map, drawn with the keyboard and the mouse,
 * spawn points and pickups by hand or by the CPU, zombies and slimes, a problem pointed at on the map,
 * the name, saving, the list of maps, and a match played on the map from the lobby.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/maps.mjs --out .shots/app/maps
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/maps.mjs --out .shots/app/maps-real
 */
import {
  SCREEN_GUARD_MS,
  assert,
  assertEqual,
  expectNoErrors,
  expectScreen,
  press,
  pressTimes,
  ready,
  stateOf,
  textOf,
  waitForScreen,
} from './lib.mjs';

const MAPS_KEY = 'miccia-corta.maps.v1';
const storedMaps = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null')?.maps ?? [], MAPS_KEY);

/** Centre of the cell (cx, cy) of the editor's map, in page pixels. */
const cellCentre = (page, cx, cy) =>
  page.evaluate(
    ([x, y]) => {
      const rect = document.querySelector(`.mc-editor__map [data-cx="${x}"][data-cy="${y}"]`).getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    },
    [cx, cy],
  );

/** What the editor's map shows on a cell: its classes and tokens. */
const cellLook = (page, cx, cy) =>
  page.evaluate(
    ([x, y]) => {
      const cell = document.querySelector(`.mc-editor__map [data-cx="${x}"][data-cy="${y}"]`);
      return {
        classes: [...cell.classList].filter((name) => name !== 'mc-cell').sort(),
        spawn: cell.querySelector('.mc-cell__spawn')?.textContent ?? null,
        pickup: cell.querySelector('.mc-cell__pickup') !== null,
        enemy: cell.querySelector('.mc-cell__enemy') !== null,
      };
    },
    [cx, cy],
  );

const status = (page) => textOf(page, '.mc-editor__status');
const roomArena = (page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('.mc-room .mc-row')]
        .find((row) => row.querySelector('.mc-row__label')?.textContent === 'Arena')
        ?.querySelector('.mc-row__value')?.textContent ?? null,
  );
const rowValue = (page, label) =>
  page.evaluate(
    (wanted) =>
      [...document.querySelectorAll('.mc-editor .mc-row')]
        .find((row) => row.querySelector('.mc-row__label')?.textContent === wanted)
        ?.querySelector('.mc-row__value')?.textContent ?? null,
    label,
  );

async function clickTool(page, name) {
  await page.click(`.mc-editor__tool[title="${name}"]`);
  await page.waitForTimeout(60);
}

async function clickCell(page, cx, cy) {
  const { x, y } = await cellCentre(page, cx, cy);
  await page.mouse.click(x, y);
  await page.waitForTimeout(60);
}

export default async function maps({ page, shot, wait, baseUrl, log }) {
  await ready(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await ready(page);

  // ── menu → Editor di mappe ──
  await press(page, 'Space');
  await expectScreen(page, 'menu');
  await pressTimes(page, 'ArrowDown', 3);
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Editor di mappe', 'fourth menu entry');
  await press(page, 'Enter');
  await expectScreen(page, 'maps');
  assertEqual(await textOf(page, '.mc-maps__note'), 'Nessuna mappa ancora: creane una!', 'empty list');
  await shot('01-maps-empty');

  // ── a new map ──
  await press(page, 'Enter');
  await expectScreen(page, 'editor');
  await wait(400);
  await shot('02-editor-new');
  assertEqual(await rowValue(page, 'Larghezza'), '15 caselle', 'default width');
  assertEqual(await page.evaluate(() => document.querySelector('.mc-editor__name').value), 'Mappa 1', 'default name');
  assertEqual((await cellLook(page, 1, 1)).spawn, '1', 'spawn 1 in the top-left corner');
  assertEqual(await status(page), 'Modifiche da salvare.', 'a new map is not saved yet');

  // ── the keyboard paints with the tool in hand (a wall), at the cursor in the middle ──
  await press(page, 'ArrowRight');
  await press(page, 'Space');
  assert((await cellLook(page, 8, 6)).classes.includes('is-wall'), 'wall painted with the keyboard');

  // ── the mouse: a fixed crate, then a drag of free floor ──
  await clickTool(page, 'Cassa fissa');
  await clickCell(page, 5, 5);
  assert((await cellLook(page, 5, 5)).classes.includes('is-crate'), 'crate painted with a click');
  await clickTool(page, 'Pavimento libero');
  const from = await cellCentre(page, 3, 3);
  const to = await cellCentre(page, 7, 3);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step++) {
    await page.mouse.move(from.x + ((to.x - from.x) * step) / 8, from.y);
    await page.waitForTimeout(20);
  }
  await page.mouse.up();
  for (const cx of [3, 5, 7]) assert((await cellLook(page, cx, 3)).classes.includes('is-free'), `drag painted ${cx},3`);

  // ── a spawn point boxed in by walls: the map says so and points at it ──
  await clickTool(page, 'Muro');
  await clickCell(page, 2, 1);
  await clickCell(page, 1, 2);
  assert((await status(page)).includes('chiuse fra i muri'), `disconnected floor reported: ${await status(page)}`);
  assert((await cellLook(page, 1, 1)).classes.includes('is-problem'), 'the cut-off cell blinks');
  assert(
    await page.evaluate(() =>
      document.querySelector('.mc-editor__buttons .mc-button').classList.contains('is-disabled'),
    ),
    'Salva is off while the map cannot be played',
  );
  await shot('03-editor-problem');
  await clickTool(page, 'Pavimento libero');
  await clickCell(page, 2, 1);
  await clickCell(page, 1, 2);
  assertEqual(await status(page), 'Modifiche da salvare.', 'problem gone');

  // ── panel: spawn points by the CPU, pickups by hand ──
  await press(page, 'Escape');
  assert((await textOf(page, '.mc-hint')) !== null, 'hint shown');
  await clickTool(page, 'Muro'); // brings the cursor to the Strumento row
  await pressTimes(page, 'ArrowUp', 3);
  assertEqual(await textOf(page, '.mc-editor .mc-row.is-focused .mc-row__label'), 'Partenze', 'cursor on Partenze');
  await press(page, 'ArrowRight');
  assertEqual(await rowValue(page, 'Partenze'), 'Sceglie la CPU', 'spawns picked by the CPU');
  assertEqual((await cellLook(page, 1, 1)).spawn, null, 'spawn markers gone');
  await press(page, 'ArrowDown');
  await press(page, 'ArrowRight');
  assertEqual(await rowValue(page, 'Potenziamenti'), 'Li piazzi tu', 'pickups by hand');
  await clickTool(page, 'Scudo di latta');
  await clickCell(page, 3, 3);
  await clickTool(page, 'Molla carica');
  await clickCell(page, 5, 5);
  assert((await cellLook(page, 3, 3)).pickup && (await cellLook(page, 5, 5)).pickup, 'two pickups placed');
  // ── zombies, one per cell: a pickup gives its cell up to one ──
  await clickTool(page, 'Zombie');
  await clickCell(page, 7, 8);
  await clickCell(page, 5, 5);
  assert((await cellLook(page, 7, 8)).enemy, 'zombie placed');
  assert(
    (await cellLook(page, 5, 5)).enemy && !(await cellLook(page, 5, 5)).pickup,
    'the zombie takes the cell of the pickup',
  );
  await clickTool(page, 'Slime');
  await clickCell(page, 9, 7);
  assert((await cellLook(page, 9, 7)).enemy, 'slime placed');
  assert((await textOf(page, '.mc-editor__note')).includes('Nemici: 3 di 12'), 'enemy count shown');
  await clickTool(page, 'Molla carica');
  await clickCell(page, 5, 7);
  // The mirror paints the four reflections.
  await page.evaluate(() => {
    const row = [...document.querySelectorAll('.mc-editor .mc-row')].find(
      (r) => r.querySelector('.mc-row__label')?.textContent === 'Specchio',
    );
    row.querySelectorAll('.mc-row__arrow')[1].click();
  });
  assertEqual(await rowValue(page, 'Specchio'), 'Sì', 'mirror on');
  await clickTool(page, 'Muro');
  await clickCell(page, 5, 3);
  for (const [cx, cy] of [
    [5, 3],
    [9, 3],
    [5, 9],
    [9, 9],
  ]) {
    assert((await cellLook(page, cx, cy)).classes.includes('is-wall'), `mirrored wall at ${cx},${cy}`);
  }

  // ── the name, typed in its field ──
  await page.click('.mc-editor__name', { clickCount: 3 });
  await page.keyboard.type('Isola del Tesoro');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  assertEqual(
    await page.evaluate(() => document.activeElement?.className ?? ''),
    '',
    'the field gives the keyboard back',
  );

  // ── save ──
  log(`before saving: ${await status(page)}`);
  await shot('03b-before-save');
  await page.click('.mc-editor__buttons .mc-button');
  await page.waitForTimeout(150);
  assert((await status(page)).startsWith('Salvata'), `saved: ${await status(page)}`);
  const saved = await storedMaps(page);
  assertEqual(saved.length, 1, 'one map in the storage');
  assertEqual(saved[0].name, 'Isola del Tesoro', 'stored name');
  assertEqual(saved[0].spawnMode, 'auto', 'stored spawn mode');
  assertEqual(saved[0].pickups.length, 2, 'stored pickups');
  assertEqual(
    saved[0].enemies?.map((e) => e.kind),
    ['zombie', 'zombie', 'slime'],
    'stored enemies',
  );
  await wait(900);
  await shot('04-editor-saved');

  // ── back to the list ──
  await press(page, 'Escape');
  await expectScreen(page, 'maps');
  await wait(SCREEN_GUARD_MS);
  assertEqual(await textOf(page, '.mc-maps__entry.is-focused .mc-maps__name'), 'Isola del Tesoro', 'the map is listed');
  await shot('05-maps-list');

  // ── leaving with unsaved changes takes a second press ──
  await press(page, 'Enter');
  await expectScreen(page, 'editor');
  await press(page, 'Space'); // paints a wall at the cursor
  await press(page, 'Escape'); // grid → panel
  await press(page, 'Escape');
  await expectScreen(page, 'editor');
  assert((await status(page)).startsWith('Modifiche non salvate'), 'asks for a second press');
  await press(page, 'Escape');
  await expectScreen(page, 'maps');
  assertEqual((await storedMaps(page))[0].layout, saved[0].layout, 'the unsaved change is gone');

  // ── the lobby offers it after the catalogue: one step left from the first arena ──
  await press(page, 'Escape');
  await expectScreen(page, 'menu');
  await pressTimes(page, 'ArrowUp', 3);
  await press(page, 'Enter');
  await expectScreen(page, 'lobby');
  await press(page, 'ArrowLeft');
  assertEqual(
    await page.evaluate(
      () =>
        [...document.querySelectorAll('.mc-lobby .mc-row')]
          .find((row) => row.querySelector('.mc-row__label')?.textContent === 'Arena')
          ?.querySelector('.mc-row__value')?.textContent,
    ),
    'Isola del Tesoro',
    'custom map in the Arena row',
  );
  assert((await textOf(page, '.mc-arena__blurb')).startsWith('Mappa personalizzata'), 'custom blurb');
  await press(page, 'Space'); // the arrow keys join
  await wait(300);
  await shot('06-lobby');
  await press(page, 'KeyP');
  await waitForScreen(page, ['countdown', 'playing']);
  const state = await stateOf(page);
  assertEqual(state.arenaId, saved[0].id, 'the round is on the custom map');
  assertEqual(state.cols, 15, 'its size');
  assertEqual(state.enemies.length, 3, 'the enemies are in the round');
  log(`spawns: ${JSON.stringify(state.players.map((p) => [p.x, p.y]))}, pickups in sight: ${state.pickups.length}`);
  await wait(1500);
  await shot('07-round');
  const ticks = await page.evaluate(() => window.__mc.fastForward(30));
  assert(ticks > 0, 'the round runs');
  await expectNoErrors(page);

  // ── online: the host picks the map in the room, a computer that does not have it plays it too ──
  await page.reload();
  await ready(page);
  await press(page, 'Space');
  await expectScreen(page, 'menu');
  await pressTimes(page, 'ArrowDown', 2);
  await press(page, 'Enter');
  await expectScreen(page, 'online');
  await press(page, 'Enter');
  await waitForScreen(page, 'room');
  const code = await page.evaluate(() => window.__mc.getOnline().room.code);
  await press(page, 'ArrowLeft'); // the arena row, first in the room: back from the first arena to the map
  assertEqual(await roomArena(page), 'Isola del Tesoro', 'the host picks the map');
  // Another browser, with a storage of its own: the map reaches it only through the room.
  const elsewhere = await page.context().browser().newContext({ viewport: page.viewportSize() });
  try {
    const guest = await elsewhere.newPage();
    await guest.goto(`${baseUrl}/dev/app-sandbox.html?debug=1&stanza=${code}`);
    await ready(guest);
    assertEqual(await storedMaps(guest), [], 'the guest has no maps of its own');
    await guest.waitForTimeout(300);
    await press(guest, 'Space');
    await waitForScreen(guest, 'room');
    await guest.waitForFunction(() => window.__mc.getOnline().room.options.map !== undefined);
    assertEqual(await roomArena(guest), 'Isola del Tesoro', 'the guest sees the map, read-only');
    await press(page, 'Space');
    await press(guest, 'Space');
    await page.waitForFunction(() => window.__mc.getOnline().room.seats.filter(Boolean).length === 2);
    await wait(SCREEN_GUARD_MS);
    await shot('08-room', guest);
    await press(page, 'KeyP');
    await Promise.all([page, guest].map((computer) => waitForScreen(computer, 'playing', 15000)));
    const [hostState, guestState] = await Promise.all([page, guest].map((computer) => stateOf(computer)));
    assertEqual(guestState.arenaId, saved[0].id, 'the guest plays the map');
    assertEqual(
      guestState.players.map((player) => [player.x, player.y]),
      hostState.players.map((player) => [player.x, player.y]),
      'the same spawn points, picked by the CPU on both computers',
    );
    assertEqual(guestState.grid, hostState.grid, 'the same crates');
    // The two computers may be a tick apart: the same zombies, each within a step of the other.
    assertEqual(
      guestState.enemies.map((e) => e.id),
      hostState.enemies.map((e) => e.id),
      'the same zombies',
    );
    for (const [i, e] of guestState.enemies.entries()) {
      const other = hostState.enemies[i];
      assert(Math.abs(e.x - other.x) + Math.abs(e.y - other.y) < 0.5, `zombie ${e.id} in the same place`);
    }
    await wait(800);
    await shot('09-online-round', guest);
    await expectNoErrors(guest);
    assertEqual(await storedMaps(guest), [], 'the guest does not keep the map');
  } finally {
    await elsewhere.close();
  }
  await expectNoErrors(page);
}
