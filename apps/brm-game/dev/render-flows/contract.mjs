/**
 * Contract checks: a mid-round state with pits and a dead player, view insets,
 * resizing, pixel-ratio caps, context loss (with its notice), restarts without
 * leaks and dispose(). Fails on the first broken promise.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/contract.mjs --out .shots/qa-stage/contract
 */
import { open, run, snap } from './lib.mjs';

function assert(condition, message) {
  if (!condition) throw new Error(`contract: ${message}`);
}

export default async function (ctx) {
  await open(ctx, 'size=11x9&driver=0&round=0');

  await run(ctx, (s) => {
    s.stage((state, t) => {
      t.clear(1, 1, 9, 7);
      for (const [cx, cy] of [
        [3, 3],
        [4, 3],
        [5, 3],
        [5, 5],
        [7, 1],
        [1, 7],
        [9, 7],
      ])
        t.cell(cx, cy, 3);
      t.crate(3, 5);
      t.crate(7, 5, 'range');
      state.burning.push({ cx: 7, cy: 5, timer: 20 });
      t.player(1, { alive: false, deathTick: 0, deathCause: 'blast' });
      t.player(0, { x: 2, y: 3 });
      t.bomb(0, 6, 3, { timer: 100 });
      t.pickup('shield', 4, 5);
      state.flames.push({ cx: 1, cy: 5, timer: 25, owner: 2 }, { cx: 2, cy: 5, timer: 25, owner: 2 });
    });
    s.settle(0.4);
  });
  await snap(ctx, 'pits');

  await run(ctx, (s) => {
    s.insets({ top: 96, right: 300, bottom: 30, left: 0 });
    s.settle(2);
  });
  await snap(ctx, 'insets');
  await run(ctx, (s) => {
    s.insets({ top: 0, right: 0, bottom: 260, left: 420 });
    s.settle(2);
  });
  await snap(ctx, 'insets-2');
  await run(ctx, (s) => {
    s.insets(null);
    s.settle(2);
  });

  for (const [width, height] of [
    [1024, 768],
    [2560, 1080],
    [720, 900],
    [1280, 720],
  ]) {
    await ctx.page.setViewportSize({ width, height });
    await ctx.wait(250);
    const size = await run(ctx, (s) => [
      s.renderer.canvas.width,
      s.renderer.canvas.height,
      s.renderer.canvas.clientWidth,
      s.renderer.canvas.clientHeight,
    ]);
    ctx.log(`viewport ${width}x${height} -> canvas ${JSON.stringify(size)}`);
    assert(
      size[2] === width && size[3] === height && size[0] === width && size[1] === height,
      `canvas follows a ${width}x${height} viewport: ${size}`,
    );
    await snap(ctx, `size-${width}x${height}`);
  }

  // Pixel ratio caps: low 1, medium 1.5, high 2.
  const caps = await run(ctx, (s) => {
    Object.defineProperty(window, 'devicePixelRatio', { get: () => 3, configurable: true });
    const out = {};
    for (const quality of ['low', 'medium', 'high']) {
      s.renderer.setQuality(quality);
      s.settle(0.05);
      out[quality] = s.renderer.canvas.width / s.renderer.canvas.clientWidth;
    }
    Object.defineProperty(window, 'devicePixelRatio', { get: () => 1, configurable: true });
    s.renderer.setQuality('medium');
    s.settle(0.05);
    out.back = s.renderer.canvas.width / s.renderer.canvas.clientWidth;
    return out;
  });
  ctx.log(`pixel ratio by quality: ${JSON.stringify(caps)}`);
  assert(
    caps.low === 1 && caps.medium === 1.5 && caps.high === 2 && caps.back === 1,
    `pixel ratio caps ${JSON.stringify(caps)}`,
  );

  // Context loss and restore.
  await run(ctx, (s) => {
    const gl = s.renderer.canvas.getContext('webgl2');
    window.__lose = gl.getExtension('WEBGL_lose_context');
    window.__lose.loseContext();
  });
  await ctx.wait(300);
  await run(ctx, (s) => s.settle(0.2));
  const notice = () =>
    ctx.page.evaluate(() => {
      const el = document.querySelector('[data-mc-graphics-lost]');
      return el
        ? { text: el.textContent, role: el.getAttribute('role'), shown: el.getBoundingClientRect().width > 0 }
        : null;
    });
  const lost = await notice();
  ctx.log(`context lost notice: ${JSON.stringify(lost)}`);
  assert(
    lost && lost.shown && lost.role === 'alert' && lost.text.includes('Grafica 3D interrotta'),
    'a notice explains the lost graphics',
  );
  await snap(ctx, 'context-lost');
  await run(ctx, () => window.__lose.restoreContext());
  await ctx.wait(500);
  await run(ctx, (s) => s.settle(0.2));
  assert((await notice()) === null, 'the notice goes away once the graphics are back');
  const drawn = await run(ctx, (s) => {
    s.settle(1 / 60);
    const gl = s.renderer.canvas.getContext('webgl2');
    const pixel = new Uint8Array(4);
    gl.readPixels(
      Math.floor(gl.drawingBufferWidth / 2),
      Math.floor(gl.drawingBufferHeight / 2),
      1,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixel,
    );
    return Array.from(pixel);
  });
  ctx.log(`centre pixel after restore: ${drawn}`);
  assert(drawn[0] + drawn[1] + drawn[2] > 60, 'the stage is drawn again after the restore');
  await snap(ctx, 'context-restored');

  // Many rounds in a row: resource counts must stay flat. The first pass builds
  // what is made on first use (theme kits, loot, blasts); the second must add nothing.
  const leak = await run(ctx, (s) => {
    const themes = ['piazza', 'giardino', 'molo', 'tetti'];
    const pass = () => {
      for (let i = 0; i < 12; i++) {
        s.restart({ theme: themes[i % 4], seed: 20 + i, size: i % 3 === 0 ? { cols: 9, rows: 9 } : null });
        s.driver = true;
        s.play(1.5);
      }
      s.restart({ theme: 'tetti', size: null, seed: 1 });
      s.driver = false;
      s.play(0.5);
      return s.stats();
    };
    const before = pass();
    return { before, after: pass() };
  });
  ctx.log(`restart leak check: ${JSON.stringify(leak)}`);
  assert(
    leak.after.geometries === leak.before.geometries && leak.after.textures === leak.before.textures,
    'restarts keep geometries and textures flat',
  );

  const disposed = await run(ctx, (s) => {
    s.renderer.dispose();
    s.renderer.dispose();
    s.renderer.render(1, 0.016);
    s.renderer.syncTick(s.state, []);
    s.renderer.startRound(s.state, s.info);
    s.renderer.celebrate(null);
    s.renderer.celebrateTeam([0]);
    s.renderer.setQuality('high');
    return { canvases: document.querySelectorAll('canvas').length, stats: s.stats() };
  });
  ctx.log(`after dispose: ${JSON.stringify(disposed)}`);
  assert(disposed.canvases === 0, 'dispose() removes the canvas');
  assert((await notice()) === null, 'no notice left after dispose()');
  await ctx.wait(200);
}
