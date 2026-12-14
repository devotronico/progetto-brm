/**
 * Helpers shared by the capture scripts of the renderer. Each script is run with
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --out .shots/render/<name> --script dev/render-flows/<name>.mjs
 * and drives the page through `window.__sandbox` (see dev/render-sandbox.ts).
 */

/** Opens the sandbox with the given query string and waits until it is ready to be driven. */
export async function open(ctx, query = '') {
  const params = query ? `paused=1&${query}` : 'paused=1';
  await ctx.page.goto(`${ctx.baseUrl}/dev/render-sandbox.html?${params}`, { waitUntil: 'load' });
  await ready(ctx);
}

export async function ready(ctx) {
  await ctx.page.waitForFunction(() => !!window.__sandbox, null, { timeout: 30_000 });
  await ctx.page.evaluate(() => document.fonts.ready);
}

/** Lets the browser present the frame that was just drawn, then captures it. */
export async function snap(ctx, name) {
  await ctx.page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return ctx.shot(name);
}

/** Runs a function inside the page with the sandbox as its first argument. */
export function run(ctx, fn, arg) {
  return ctx.page.evaluate(`(${fn.toString()})(window.__sandbox, ${JSON.stringify(arg ?? null)})`);
}
