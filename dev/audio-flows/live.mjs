/**
 * The real page with real Web Audio: counts AudioContexts and the sources the game
 * creates, to check that audio starts on the first key press (and not before),
 * that menu music, battle music and game sounds play, that nothing runs away,
 * and that one context serves the whole session.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/audio-flows/live.mjs --out .shots/audio/live
 */
export default async function live({ page, wait, log }) {
  await page.addInitScript(() => {
    const Original = window.AudioContext;
    const probe = { contexts: [], oscillators: 0, noises: 0 };
    window.__audioProbe = probe;
    window.AudioContext = class extends Original {
      constructor(...args) {
        super(...args);
        probe.contexts.push(this);
      }
      createOscillator() {
        probe.oscillators += 1;
        return super.createOscillator();
      }
      createBufferSource() {
        probe.noises += 1;
        return super.createBufferSource();
      }
    };
  });
  await page.reload();
  await page.waitForFunction(() => window.__mc !== undefined, null, { timeout: 30_000 });
  await wait(1500);

  const probe = () =>
    page.evaluate(() => {
      const p = window.__audioProbe;
      return {
        contexts: p.contexts.length,
        states: p.contexts.map((c) => c.state),
        sources: p.oscillators + p.noises,
        screen: window.__mc.getScreen(),
        errors: window.__mc.getErrors(),
      };
    });
  const failures = [];
  const expect = (ok, message) => {
    if (!ok) failures.push(message);
    log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
  };

  const idle = await probe();
  expect(idle.contexts === 0, `no AudioContext before the first key press (got ${idle.contexts})`);

  await page.keyboard.press('Space');
  await wait(400);
  const first = await probe();
  expect(first.contexts === 1, `one AudioContext after the first key press (got ${first.contexts})`);
  await wait(2500);
  const menu = await probe();
  expect(menu.states[0] === 'running', `context running in the menu (state ${menu.states[0]})`);
  const menuRate = (menu.sources - first.sources) / 2.5;
  expect(menuRate > 3, `menu music plays: ${menuRate.toFixed(1)} sources/s`);

  await page.evaluate(() =>
    window.__mc.startMatch(
      {
        participants: [
          { kind: 'human', slot: 0, device: 'kb1' },
          { kind: 'bot', slot: 1, difficulty: 'hard' },
          { kind: 'bot', slot: 2, difficulty: 'hard' },
          { kind: 'bot', slot: 3, difficulty: 'hard' },
        ],
        arenaId: 'piazza-grande',
        roundsToWin: 1,
        roundSeconds: 60,
      },
      11,
    ),
  );
  await page.waitForFunction(() => window.__mc.getScreen() === 'playing', null, { timeout: 15_000 });
  const playStart = await probe();
  await page.keyboard.press('Space'); // lay a charge
  await wait(6000);
  const play = await probe();
  const playRate = (play.sources - playStart.sources) / 6;
  expect(playRate > menuRate, `battle music and game sounds play: ${playRate.toFixed(1)} sources/s`);
  expect(playRate < 400, `no runaway scheduling during play (${playRate.toFixed(1)} sources/s)`);

  await page.keyboard.press('Escape');
  await wait(800);
  const paused = await probe();
  expect(paused.screen === 'paused' || paused.screen === 'pause', `Escape pauses the round (screen ${paused.screen})`);
  await page.keyboard.press('Escape');
  await wait(500);

  for (let i = 0; i < 40; i++) {
    const screen = await page.evaluate(() => window.__mc.getScreen());
    if (screen !== 'playing' && screen !== 'paused') break;
    if (screen === 'paused') await page.keyboard.press('Escape');
    await page.evaluate(() => window.__mc.fastForward(3));
    await wait(100);
  }
  await wait(7000);
  const end = await probe();
  expect(end.contexts === 1, `still one AudioContext at the end of the match (got ${end.contexts})`);
  expect(end.errors.length === 0, `no game errors (${JSON.stringify(end.errors)})`);
  log(`final screen ${end.screen}; total sources ${end.sources}`);
  if (failures.length > 0) throw new Error(`${failures.length} audio check(s) failed:\n${failures.join('\n')}`);
}
