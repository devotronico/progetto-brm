/**
 * Smoke test of the real page (real renderer, real audio): walks from the title into a
 * round and reports what it finds instead of asserting, since the other modules may
 * still be on their way.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/app-flows/real.mjs --out .shots/app/real
 */
import { press, ready } from './lib.mjs';

export default async function real({ page, shot, wait, log }) {
  await ready(page);
  const report = async (label) => {
    const facts = await page.evaluate(() => ({
      screen: window.__mc.getScreen(),
      errors: window.__mc.getErrors(),
      canvases: document.querySelectorAll('canvas').length,
      errorPanel: document.querySelector('.mc-error') !== null,
      tick: window.__mc.getState()?.tick ?? null,
    }));
    log(`${label}: ${JSON.stringify(facts)}`);
    return facts;
  };

  await wait(2500);
  const start = await report('title');
  await shot('01-title');
  if (start.errorPanel) return;

  await press(page, 'Space');
  await wait(600);
  await shot('02-menu');
  await press(page, 'Space');
  await wait(600);
  await press(page, 'Space');
  await wait(900);
  await report('lobby');
  await shot('03-lobby');

  await press(page, 'KeyP');
  await wait(1500);
  await report('countdown');
  await shot('04-countdown');
  await wait(3500);
  await page.keyboard.down('KeyD');
  await wait(500);
  await page.keyboard.up('KeyD');
  await press(page, 'Space');
  await wait(1200);
  await report('playing');
  await shot('05-playing');

  const ticks = await page.evaluate(() => window.__mc.fastForward(20));
  await wait(800);
  log(`fast-forward: ${ticks} ticks`);
  await report('after fast-forward');
  await shot('06-later');

  await press(page, 'Escape');
  await wait(600);
  await report('paused');
  await shot('07-paused');
}
