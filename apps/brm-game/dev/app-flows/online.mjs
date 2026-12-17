/**
 * Online play, on two computers played by two pages of the same browser, through the relay of
 * the dev server: the host creates a room, the guest comes in by the invitation link, each seats
 * a keyboard, the host adds a CPU and starts; a third computer is turned away while the match is
 * on; both pages play the same match tick by tick and end it with the same state; the host takes
 * everybody back to the room; in the next match the guest's page closes, the host is told and
 * plays on, the pause menu does not stop the match, and leaving it closes the room.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/online.mjs --out .shots/app/online
 */
import {
  SCREEN_GUARD_MS,
  assert,
  assertEqual,
  expectNoErrors,
  expectScreen,
  isShown,
  press,
  pressTimes,
  ready,
  screenOf,
  stateOf,
  textOf,
  waitForScreen,
  watchConsole,
} from './lib.mjs';

const onlineOf = (page) => page.evaluate(() => window.__mc.getOnline());
const toasts = (page) =>
  page.evaluate(() => [...document.querySelectorAll('.mc-toast')].map((toast) => toast.textContent.trim()));
const roomSeats = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.mc-room .mc-seat')].map((seat) =>
      [...seat.classList].filter((name) => name.startsWith('is-') && name !== 'is-focused' && name !== 'is-joining'),
    ),
  );
const focusedRow = (page) => textOf(page, '.mc-room .mc-row.is-focused .mc-row__label');
const focusedValue = (page) => textOf(page, '.mc-room .mc-row.is-focused .mc-row__value');

async function waitFor(page, check, what, timeout = 10000) {
  try {
    await page.waitForFunction(check, undefined, { timeout, polling: 50 });
  } catch {
    throw new Error(`Timed out waiting for ${what}`);
  }
}

/** A second computer: another page of the browser, opened on the game. */
async function openComputer(page, baseUrl, query) {
  const other = await page.context().newPage();
  const errors = watchConsole(other);
  await other.goto(`${baseUrl}/dev/app-sandbox.html?debug=1${query}`);
  await ready(other);
  await other.waitForTimeout(300);
  return { page: other, errors };
}

/** Both computers play the round out: each lays a charge where it stands and waits for the end. */
async function playRound(pages, log) {
  await Promise.all(pages.map((page) => waitForScreen(page, 'playing', 15000)));
  await Promise.all(pages.map((page) => press(page, 'Space')));
  await Promise.all(pages.map((page) => waitForScreen(page, ['roundEnd', 'matchEnd'], 90000)));
  const states = await Promise.all(pages.map((page) => stateOf(page)));
  log(
    `round over at tick ${states[0].tick} (${states.map((state) => state.tick).join(' / ')}), winner ${states[0].winner}`,
  );
  assertEqual(states[1], states[0], 'both computers end the round in the same state');
  // The result comes after a short beat: the round's, or the match's.
  await pages[0].waitForTimeout(1500);
  return screenOf(pages[0]);
}

export default async function online({ page, shot, wait, baseUrl, log }) {
  const hostErrors = watchConsole(page);
  await ready(page);
  await wait(300);

  // ── the host: menu → "Gioca online" → create a room ──
  await press(page, 'Space');
  await expectScreen(page, 'menu');
  await pressTimes(page, 'ArrowDown', 2);
  assertEqual(await textOf(page, '.mc-menu .mc-button.is-focused'), 'Gioca online', 'the third entry');
  await press(page, 'Enter');
  await expectScreen(page, 'online');
  assertEqual(await textOf(page, '.mc-online .mc-button.is-focused'), 'Crea una stanza', 'the cursor on create');
  await shot('01-online');
  // A code that is not a code is explained here, without asking the relay.
  await press(page, 'ArrowDown');
  assert(await page.evaluate(() => document.activeElement?.classList.contains('mc-online__input')), 'field focused');
  await page.keyboard.type('ab1');
  await page.keyboard.press('Enter');
  assertEqual(await textOf(page, '.mc-online__message'), 'Il codice è di 4 lettere, per esempio KPQR.', 'bad code');
  await page.keyboard.press('ArrowUp');
  assert(await page.evaluate(() => document.activeElement?.tagName !== 'INPUT'), 'the field lets the keyboard go');
  await press(page, 'Enter');
  await waitForScreen(page, 'room');
  const hostView = await onlineOf(page);
  assertEqual(hostView.status, 'open', 'connected');
  const code = hostView.room.code;
  assert(/^[A-Z]{4}$/.test(code), `a room code (${code})`);
  assertEqual(await textOf(page, '.mc-room__code'), code, 'the code on screen');
  assert((await textOf(page, '.mc-room__link')).endsWith(`?stanza=${code}`), 'the invitation link on screen');
  assertEqual(await focusedRow(page), 'Arena', 'the host starts on the options');
  // The invitation link goes to the clipboard.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl });
  await page.click('.mc-room__copy');
  await waitFor(page, () => document.querySelector('.mc-toast') !== null, 'the copy notice');
  assertEqual(
    await page.evaluate(() => navigator.clipboard.readText()),
    await textOf(page, '.mc-room__link'),
    'the link copied',
  );

  // ── the guest comes in by the invitation link ──
  const guest = await openComputer(page, baseUrl, `&stanza=${code}`);
  assertEqual(await guest.page.evaluate(() => window.location.search), '?debug=1', 'the code is taken off the address');
  await press(guest.page, 'Space');
  await waitForScreen(guest.page, 'room');
  const guestView = await onlineOf(guest.page);
  assertEqual(guestView.room.code, code, 'the same room');
  assert(guestView.peer !== hostView.peer, 'another computer');
  await waitFor(page, () => window.__mc.getOnline().room.peers.length === 2, 'the host to see the guest');
  assertEqual(await textOf(page, '.mc-room__computers'), '2 computer nella stanza', 'two computers');
  assertEqual(
    await textOf(guest.page, '.mc-room__chooser'),
    'Le opzioni le sceglie chi ha creato la stanza',
    'who chooses',
  );
  assert(!(await isShown(guest.page, '.mc-room .mc-lobby__start')), 'no start button for the guest');

  // ── a keyboard each; the host adds a CPU and one round is enough ──
  await press(page, 'Space');
  await press(guest.page, 'Space');
  await waitFor(page, () => window.__mc.getOnline().room.seats.filter(Boolean).length === 2, 'two seats taken');
  await press(page, 'KeyW');
  assertEqual(await focusedRow(page), 'Avversari CPU', 'the difficulty row is skipped without CPUs');
  await press(page, 'KeyD');
  await pressTimes(page, 'KeyS', 3);
  assertEqual(await focusedRow(page), 'Round da vincere', 'down to the rounds');
  await pressTimes(page, 'KeyA', 2);
  assertEqual(await focusedValue(page), '1', 'one round to win');
  await waitFor(
    guest.page,
    () => window.__mc.getOnline().room.options.roundsToWin === 1,
    'the options to reach the guest',
  );
  await wait(400);
  assertEqual(await roomSeats(page), [['is-human'], ['is-human', 'is-remote'], ['is-cpu'], ['is-free']], 'host seats');
  assertEqual(
    await roomSeats(guest.page),
    [['is-human', 'is-remote'], ['is-human'], ['is-cpu'], ['is-free']],
    'guest seats',
  );
  assertEqual(
    await textOf(guest.page, '.mc-room .mc-lobby__status'),
    'Pronti: si aspetta il via di chi ha creato la stanza.',
    'guest waits',
  );
  assert(
    await guest.page.evaluate(() => document.querySelectorAll('.mc-room .mc-row.is-readonly').length === 7),
    'the guest only reads the options',
  );
  await shot('02-room-host');
  await shot('03-room-guest', guest.page);
  // The guest's start is not a start.
  await press(guest.page, 'KeyP');
  assertEqual(await screenOf(guest.page), 'room', 'the guest cannot start');

  // ── the host starts: both computers count down ──
  await press(page, 'KeyP');
  await Promise.all([waitForScreen(page, 'countdown'), waitForScreen(guest.page, 'countdown')]);

  // ── a third computer is turned away while the match is on ──
  const late = await openComputer(page, baseUrl, '');
  await press(late.page, 'Space');
  await pressTimes(late.page, 'ArrowDown', 2);
  await press(late.page, 'Enter');
  await expectScreen(late.page, 'online');
  await press(late.page, 'ArrowDown');
  await late.page.keyboard.type(code.toLowerCase());
  await late.page.keyboard.press('Enter');
  await waitFor(late.page, () => document.querySelector('.mc-online__message.is-error') !== null, 'the refusal');
  assertEqual(
    await textOf(late.page, '.mc-online__message'),
    'In questa stanza si sta già giocando: riprova a fine partita.',
    'refused while playing',
  );
  await shot('04-refused', late.page);
  assertEqual(late.errors, [], 'third computer: no errors');
  await late.page.close();

  // ── the match, on both computers at once ──
  await Promise.all([waitForScreen(page, 'playing', 15000), waitForScreen(guest.page, 'playing', 15000)]);
  await wait(500);
  await shot('05-playing-host');
  let end = 'roundEnd';
  for (let round = 0; round < 6 && end === 'roundEnd'; round++) {
    end = await playRound([page, guest.page], log);
    if (end === 'roundEnd') {
      // Both say they are ready for the next round.
      await wait(2600);
      await press(page, 'Space');
      await press(guest.page, 'Space');
    }
  }
  assertEqual(end, 'matchEnd', 'the match is decided');
  await waitForScreen(guest.page, 'matchEnd');
  const scores = await page.evaluate(() => window.__mc.getScores());
  assertEqual(await guest.page.evaluate(() => window.__mc.getScores()), scores, 'the same scores');
  await wait(900);
  await shot('06-results-host');
  assert(await isShown(guest.page, '.mc-matchend__note'), 'the guest is told who chooses');
  assertEqual(
    await guest.page.evaluate(() =>
      [...document.querySelectorAll('.mc-matchend .mc-button')].map((button) =>
        button.classList.contains('is-disabled'),
      ),
    ),
    [true, true, false],
    'the guest can only leave',
  );
  assertEqual(await textOf(page, '.mc-matchend .mc-button:nth-child(2)'), 'Stanza', 'back to the room, not the lobby');
  await shot('07-results-guest', guest.page);

  // ── the host takes everybody back to the room ──
  await press(page, 'KeyD');
  await press(page, 'Space');
  await Promise.all([waitForScreen(page, 'room'), waitForScreen(guest.page, 'room')]);
  assertEqual((await onlineOf(page)).room.seats.filter(Boolean).length, 2, 'the seats are kept for the next match');

  // ── next match: the guest's page goes away; the host is told and plays on ──
  await wait(SCREEN_GUARD_MS);
  await press(page, 'KeyP');
  await Promise.all([waitForScreen(page, 'countdown'), waitForScreen(guest.page, 'countdown')]);
  assertEqual(guest.errors, [], 'guest: no errors');
  await guest.page.close();
  await waitFor(page, () => window.__mc.getOnline().room.peers.length === 1, 'the host to see the guest go');
  await waitFor(
    page,
    () => [...document.querySelectorAll('.mc-toast')].some((toast) => toast.textContent.includes('ha lasciato')),
    'the notice',
  );
  log('notices:', JSON.stringify(await toasts(page)));
  await waitForScreen(page, 'playing', 15000);

  // ── the pause menu does not stop an online match ──
  await press(page, 'Escape');
  await expectScreen(page, 'paused');
  const before = (await stateOf(page)).tick;
  await wait(500);
  assert((await stateOf(page)).tick > before + 15, 'the match goes on under the pause menu');
  assert(
    (await textOf(page, '.mc-pause')).includes('Online la partita non si ferma'),
    'the pause says the match goes on',
  );
  await shot('08-paused-online');
  const entries = await page.evaluate(() =>
    [...document.querySelectorAll('.mc-pause__list .mc-button:not([hidden])')].map((entry) => entry.textContent.trim()),
  );
  assertEqual(
    entries.slice(0, 2),
    ['Riprendi', 'Accendi il microfono'],
    'online, the pause menu offers the microphone',
  );
  assertEqual(entries.length, 4, 'four entries');
  await pressTimes(page, 'KeyS', 3);
  await press(page, 'Space');
  assertEqual(
    await textOf(page, '.mc-pause__sheet--confirm .mc-pause__detail'),
    'Uscirai dalla stanza: al tuo posto giocherà una CPU.',
    'leaving explained',
  );
  await press(page, 'KeyD');
  await press(page, 'Space');
  await waitForScreen(page, 'menu');
  assertEqual(await onlineOf(page), null, 'out of the room');
  assertEqual(hostErrors, [], 'host: no errors');
  await expectNoErrors(page);
}
