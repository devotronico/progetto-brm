/**
 * The voices of online play, on two computers played by two pages of the same browser, whose
 * fake microphone beeps a few times a second (scripts/shot.mjs): V does nothing outside a room;
 * in the room the host turns the microphone on with V, and the guest sees it and hears the beeps
 * on the host's seat; the guest turns its own on with the button; in the match the HUD shows who
 * is heard and the pause menu turns the microphone off; leaving the room turns it off, and the
 * next room starts with it off. Last, a computer without voices says so when V is pressed.
 *
 *   node scripts/shot.mjs --url "dev/app-sandbox.html?debug=1" --script dev/app-flows/voice.mjs --out .shots/app/voice
 */
import {
  SCREEN_GUARD_MS,
  assert,
  assertEqual,
  expectNoErrors,
  expectScreen,
  press,
  ready,
  screenOf,
  textOf,
  waitForScreen,
  watchConsole,
} from './lib.mjs';

const onlineOf = (page) => page.evaluate(() => window.__mc.getOnline());
const toasts = (page) =>
  page.evaluate(() => [...document.querySelectorAll('.mc-toast')].map((toast) => toast.textContent.trim()));
const micButton = (page) =>
  page.evaluate(() => {
    const button = document.querySelector('.mc-room__mic');
    return {
      state: button.querySelector('.mc-room__mic-state').textContent,
      pressed: button.getAttribute('aria-pressed'),
      classes: [...button.classList].filter((name) => name.startsWith('is-')),
    };
  });

async function waitFor(page, check, what, arg, timeout = 10000) {
  try {
    await page.waitForFunction(check, arg, { timeout, polling: 20 });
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

/** From the title screen or the menu to a new room of this computer. */
async function createRoom(page) {
  if ((await screenOf(page)) === 'title') await press(page, 'Space');
  await expectScreen(page, 'menu');
  const focused = () => textOf(page, '.mc-menu .mc-button.is-focused');
  for (let step = 0; step < 6 && (await focused()) !== 'Gioca online'; step++) await press(page, 'ArrowDown');
  assertEqual(await focused(), 'Gioca online', 'the online entry');
  await press(page, 'Enter');
  await expectScreen(page, 'online');
  await press(page, 'Enter');
  await waitForScreen(page, 'room');
  return onlineOf(page);
}

export default async function voice({ page, shot, wait, baseUrl, log }) {
  const hostErrors = watchConsole(page);
  await ready(page);
  await wait(300);

  // ── outside a room, V is just a key ──
  await press(page, 'Space');
  await expectScreen(page, 'menu');
  await press(page, 'KeyV');
  await wait(200);
  assertEqual(await toasts(page), [], 'no microphone in the menu');

  // ── the host's room: the microphone starts off ──
  const hostView = await createRoom(page);
  const host = hostView.peer;
  assertEqual(hostView.voice.mic, 'off', 'off on the way in');
  assertEqual(await micButton(page), { state: 'Spento', pressed: 'false', classes: [] }, 'the button says off');

  const guest = await openComputer(page, baseUrl, `&stanza=${hostView.room.code}`);
  await press(guest.page, 'Space');
  await waitForScreen(guest.page, 'room');
  const guestPeer = (await onlineOf(guest.page)).peer;
  // A keyboard each, so each has a seat the other sees.
  await press(page, 'Space');
  await press(guest.page, 'Space');
  await waitFor(page, () => window.__mc.getOnline().room.seats.filter(Boolean).length === 2, 'two seats taken');

  // ── V: the host's microphone goes on, and the guest sees it ──
  await press(page, 'KeyV');
  await waitFor(page, () => window.__mc.getOnline().voice.mic === 'on', 'the microphone to start');
  assert(
    (await toasts(page)).some((text) => text.startsWith('Microfono attivo')),
    `the host is told (${JSON.stringify(await toasts(page))})`,
  );
  // The screens follow the microphone on the next frame.
  await waitFor(
    page,
    () => document.querySelector('.mc-room__mic-state')?.textContent === 'Attivo',
    'the button to say on',
  );
  const button = await micButton(page);
  assertEqual([button.state, button.pressed], ['Attivo', 'true'], 'the button says on');
  assert(button.classes.includes('is-on'), 'the button lights up');
  await waitFor(
    guest.page,
    (peer) => window.__mc.getOnline().room.peers.find((entry) => entry.id === peer)?.mic === true,
    "the guest to see the host's microphone",
    host,
  );
  await waitFor(guest.page, () => document.querySelector('.mc-room .mc-seat__voice') !== null, 'the badge');

  // ── the beeps go out, and the guest hears them on the host's seat ──
  await waitFor(page, () => window.__mc.getOnline().voice.sent > 0, 'the first voice packet', undefined, 15000);
  await waitFor(
    guest.page,
    (peer) => window.__mc.getOnline().voice.speaking.includes(peer),
    'the host to be heard',
    host,
    15000,
  );
  await waitFor(guest.page, () => document.querySelector('.mc-room .mc-seat.is-speaking') !== null, 'the seat');
  await shot('01-room-guest-hears', guest.page);
  const traffic = await Promise.all([onlineOf(page), onlineOf(guest.page)]);
  log(`host sent ${traffic[0].voice.sent}, guest received ${traffic[1].voice.received}`);
  assert(traffic[1].voice.received > 0, 'packets arrive');
  assert(traffic[1].voice.received <= traffic[0].voice.sent, 'no more than were sent');
  assertEqual(traffic[0].voice.speaking, [], 'the host does not hear itself');
  await waitFor(page, () => window.__mc.getOnline().voice.transmitting, 'the host to be transmitting');
  await waitFor(page, () => document.querySelector('.mc-room__mic.is-live') !== null, 'the button to come alive');
  await shot('02-room-host-speaks');

  // ── the guest turns its own on with the button ──
  await guest.page.click('.mc-room__mic');
  await waitFor(guest.page, () => window.__mc.getOnline().voice.mic === 'on', "the guest's microphone");
  await waitFor(
    page,
    (peer) => window.__mc.getOnline().room.peers.find((entry) => entry.id === peer)?.mic === true,
    "the host to see the guest's microphone",
    guestPeer,
  );
  await waitFor(
    page,
    (peer) => window.__mc.getOnline().voice.speaking.includes(peer),
    'the guest to be heard',
    guestPeer,
    15000,
  );

  // ── in the match: the HUD shows who is heard ──
  await wait(SCREEN_GUARD_MS);
  await press(page, 'KeyP');
  await Promise.all([waitForScreen(page, 'playing', 15000), waitForScreen(guest.page, 'playing', 15000)]);
  // The guest's HUD: the host's card (the first) comes alive with the beeps.
  await waitFor(
    guest.page,
    () => {
      const cards = [...document.querySelectorAll('.mc-card:not([hidden])')];
      return cards.length === 2 && cards[0].classList.contains('is-speaking');
    },
    "the host's card to speak",
    undefined,
    15000,
  );
  await shot('03-match-guest-hears', guest.page);
  assertEqual((await onlineOf(guest.page)).voice.mic, 'on', 'the microphone stays on into the match');

  // ── the pause menu turns the host's microphone off ──
  await press(page, 'Escape');
  await expectScreen(page, 'paused');
  await press(page, 'KeyS');
  assertEqual(await textOf(page, '.mc-pause .mc-button.is-focused'), 'Spegni il microfono', 'the entry says off');
  await shot('04-pause-mic');
  await press(page, 'Space');
  await waitFor(page, () => window.__mc.getOnline().voice.mic === 'off', 'the microphone to go off');
  // The screens follow the microphone on the next frame.
  await waitFor(
    page,
    () => document.querySelector('.mc-pause .mc-button.is-focused')?.textContent.trim() === 'Accendi il microfono',
    'the entry to say on',
  );
  assert(
    (await toasts(page)).some((text) => text === 'Microfono spento.'),
    `the host is told (${JSON.stringify(await toasts(page))})`,
  );
  await waitFor(
    guest.page,
    (peer) => window.__mc.getOnline().room.peers.find((entry) => entry.id === peer)?.mic === false,
    'the guest to see it off',
    host,
  );
  const sent = (await onlineOf(page)).voice.sent;
  await wait(600);
  assertEqual((await onlineOf(page)).voice.sent, sent, 'nothing goes out with the microphone off');
  await press(page, 'Escape');
  await waitForScreen(page, 'playing');

  // ── the guest leaves: its microphone goes off with the room ──
  await press(guest.page, 'Escape');
  await expectScreen(guest.page, 'paused');
  // Resume, microphone, settings, leave.
  for (let step = 0; step < 3; step++) await press(guest.page, 'KeyS');
  await press(guest.page, 'Space');
  await press(guest.page, 'KeyD');
  await press(guest.page, 'Space');
  await waitForScreen(guest.page, 'menu');
  assertEqual(await onlineOf(guest.page), null, 'the guest is out');
  await waitFor(page, () => window.__mc.getOnline().room.peers.length === 1, 'the host to see the guest go');
  // Back in a new room, the microphone is off until asked again.
  assertEqual((await createRoom(guest.page)).voice.mic, 'off', 'a new room starts with the microphone off');
  assertEqual((await micButton(guest.page)).state, 'Spento', 'and says so');
  assertEqual(guest.errors, [], 'guest: no errors');
  await expectNoErrors(guest.page);
  await guest.page.close();

  // ── a computer without voices says so ──
  const mute = await openComputer(page, baseUrl, '&fail=voice');
  await createRoom(mute.page);
  await press(mute.page, 'KeyV');
  await waitFor(mute.page, () => document.querySelector('.mc-toast') !== null, 'the notice');
  assertEqual(await toasts(mute.page), ['Questo browser non può usare il microfono.'], 'why there is no microphone');
  await waitFor(mute.page, () => document.querySelector('.mc-room__mic.is-unavailable') !== null, 'the grey button');
  assertEqual(
    await micButton(mute.page),
    { state: 'Spento', pressed: 'false', classes: ['is-unavailable'] },
    'the button greys out',
  );
  await shot('05-no-voices', mute.page);
  assertEqual(mute.errors, [], 'no errors: the failure is a warning');
  await mute.page.close();

  assertEqual(hostErrors, [], 'host: no errors');
  await expectNoErrors(page);
}
