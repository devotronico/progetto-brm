/**
 * Flashes and shake stay moderate, and calm down when the browser asks for reduced motion:
 *  - the sudden-death warning (a large area) never flashes more than three times a second,
 *    and with reduced motion it heats up without blinking at all;
 *  - the shake of a big blast is kept to a fraction with reduced motion, and is gone when switched off.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/motion.mjs --out .shots/qa-stage/motion
 */
import { open, run, snap } from './lib.mjs';

/** Heat of the warned ring on every frame of its warning, plus the shake after a big blast. Runs in the page. */
function measure(s) {
  s.restart({ seed: 9 });
  const heat = [];
  for (let k = 0; k < 60 * 6 && s.state.collapse.collapsedRings === 0; k++) {
    s.play(1 / 60);
    if (s.state.collapse.warningRing >= 0) heat.push(s.probe().arena.warnHeat);
  }
  s.stage((state, t) => {
    t.clear(1, 1, state.cols - 2, state.rows - 2);
    for (const p of state.players) t.player(p.index, { x: 3, y: 3 });
    t.bomb(0, 6, 5, { timer: 2, range: 6 });
    t.bomb(1, 4, 5, { timer: 3, range: 6 });
  });
  let shake = 0;
  for (let k = 0; k < 10; k++) {
    s.play(1 / 60);
    shake = Math.max(shake, s.probe().motion.shake);
  }
  return { heat, shake, calm: s.probe().motion.calm };
}

/** Number of flashes (the heat rising through the middle of its range) in the busiest second. */
function flashesPerSecond(heat) {
  const lo = Math.min(...heat);
  const hi = Math.max(...heat);
  const mid = (lo + hi) / 2;
  const rises = [];
  for (let i = 1; i < heat.length; i++) if (heat[i - 1] < mid && heat[i] >= mid) rises.push(i);
  let most = 0;
  for (const start of rises) most = Math.max(most, rises.filter((r) => r >= start && r < start + 60).length);
  return { flashes: rises.length, busiestSecond: most };
}

export default async function motion(ctx) {
  const failures = [];
  await open(ctx, 'size=13x11&driver=0&round=1');
  const normal = await run(ctx, (s, src) => new Function('s', `return (${src})(s)`)(s), measure.toString());
  const nf = flashesPerSecond(normal.heat);
  ctx.log(
    `normal: ${normal.heat.length} warning frames, ${nf.flashes} flashes, at most ${nf.busiestSecond} in a second; blast shake ${normal.shake.toFixed(2)}`,
  );
  if (normal.heat.length !== 180) failures.push(`the warning lasted ${normal.heat.length} frames instead of 180`);
  if (nf.busiestSecond > 3) failures.push(`the warning flashed ${nf.busiestSecond} times in one second`);
  if (nf.flashes < 4) failures.push(`the warning hardly blinks (${nf.flashes} flashes)`);
  const tail = normal.heat.slice(-24);
  if (Math.min(...tail) < 0.85)
    failures.push(`the end of the warning is not a steady glow (min heat ${Math.min(...tail).toFixed(2)})`);
  if (normal.calm) failures.push('reduced motion is on without being asked for');

  await ctx.page.emulateMedia({ reducedMotion: 'reduce' });
  await open(ctx, 'size=13x11&driver=0&round=1');
  const calm = await run(ctx, (s, src) => new Function('s', `return (${src})(s)`)(s), measure.toString());

  let drops = 0;
  for (let i = 1; i < calm.heat.length; i++) if (calm.heat[i] < calm.heat[i - 1] - 1e-6) drops += 1;
  ctx.log(
    `reduced motion: calm=${calm.calm}, heat ${calm.heat[0]?.toFixed(2)} -> ${calm.heat[calm.heat.length - 1]?.toFixed(2)}, ${drops} drops; blast shake ${calm.shake.toFixed(2)}`,
  );
  if (!calm.calm) failures.push('the renderer did not notice the reduced-motion preference');
  if (drops > 0) failures.push(`the warning still blinks with reduced motion (${drops} drops)`);
  if (calm.shake > 0.35 + 1e-6) failures.push(`blast shake ${calm.shake.toFixed(2)} with reduced motion`);
  if (!(calm.shake < normal.shake)) failures.push('the shake is not reduced');
  await snap(ctx, 'calm');

  // The preference can change while the game runs.
  await ctx.page.emulateMedia({ reducedMotion: 'no-preference' });
  // The media query reports the change with an event of its own: let it arrive.
  await ctx.wait(200);
  const back = await run(ctx, (s) => s.probe().motion.calm);
  if (back) failures.push('the renderer did not notice the preference going away');
  // Shake switched off in the settings: none at all.
  await open(ctx, 'size=13x11&driver=0&round=1&shake=0');
  const off = await run(ctx, (s, src) => new Function('s', `return (${src})(s)`)(s), measure.toString());
  ctx.log(`shake off: blast shake ${off.shake.toFixed(2)}`);
  if (off.shake !== 0) failures.push(`shake ${off.shake} with the shake switched off`);

  if (failures.length > 0) throw new Error(`motion: ${failures.join('; ')}`);
}
