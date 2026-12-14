/**
 * The real page on a browser without WebGL 2 (getContext('webgl2') answers null,
 * as it does with hardware acceleration off or a blocked GPU): the renderer must
 * refuse with its Italian message, and the page must show it instead of a blank
 * screen. Then the sandbox shows the same message in its own error box.
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/render-flows/no-webgl.mjs --out .shots/qa-stage/nowebgl
 */
const MESSAGE = 'WebGL 2 non è disponibile';

export default async function noWebgl(ctx) {
  const { page } = ctx;
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(type, ...rest) {
      if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') return null;
      return original.call(this, type, ...rest);
    };
  });
  const failures = [];
  for (const path of ['/?debug=1', '/dev/render-sandbox.html']) {
    await page.goto(`${ctx.baseUrl}${path}`, { waitUntil: 'load' });
    await ctx.wait(1500);
    const seen = await page.evaluate(() => ({
      text: document.body.innerText,
      canvases: document.querySelectorAll('canvas').length,
      alert: document.querySelector('[role="alert"]')?.textContent ?? null,
    }));
    ctx.log(`${path}: ${JSON.stringify({ canvases: seen.canvases, alert: seen.alert?.slice(0, 220) ?? null })}`);
    if (!seen.text.includes(MESSAGE)) failures.push(`${path}: the page does not say that WebGL 2 is missing`);
    await ctx.shot(path.includes('sandbox') ? 'sandbox' : 'page');
  }
  if (failures.length > 0) throw new Error(`no-webgl: ${failures.join('; ')}`);
}
