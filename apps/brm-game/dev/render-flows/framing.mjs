/**
 * Camera framing.
 *
 * 1. The real page, a CPU match resized while it plays through 16:9, 4:3, 21:9,
 *    800x600 and back: the room the HUD takes at the top is measured at every
 *    size (it is what the app passes as the top view inset), and captured.
 * 2. The sandbox, every arena size (13x11, 15x11, 15x13, 17x13) at every one of
 *    those sizes with that HUD room: the whole arena box inside the free part of
 *    the view and filling it, the glyphs above heads on the northern row and the
 *    name tags at the start clear of the HUD.
 * 3. The attract orbit, the celebration close-up on a winner in a corner, and the
 *    way back to the game view on the next round.
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/framing.mjs --out .shots/qa-stage/framing
 */
import { open, run, snap } from './lib.mjs';

const VIEWS = [
  ['16x9', 1280, 720],
  ['4x3', 1024, 768],
  ['21x9', 2560, 1080],
  ['800x600', 800, 600],
  ['1080p', 1920, 1080],
];
/** Sandbox arena index of each size. */
const SIZES = [
  ['13x11', 1],
  ['15x11', 4],
  ['15x13', 0],
  ['17x13', 2],
];
/** Pixels the arena box may overflow its room by (rounding of the projection). */
const SLACK = 1.5;
/** The arena must fill at least this share of the free room along its tighter side. */
const MIN_FILL = 0.85;
/** Top of the glyph above a head, and top of a name tag (world units above the floor; see actors/tags). */
const GLYPH_TOP = 1.2 + 0.3;
const TAG_TOP = 1.26 + 0.6;

async function realHud(ctx, failures) {
  const { page } = ctx;
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`${ctx.baseUrl}/?debug=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__mc !== undefined, null, { timeout: 30_000 });
  await ctx.wait(500);
  await page.evaluate(() =>
    window.__mc.startMatch(
      {
        participants: [0, 1, 2, 3].map((slot) => ({ kind: 'bot', slot, difficulty: 'normal' })),
        arenaId: 'molo-lungo',
        roundsToWin: 1,
        roundSeconds: 90,
      },
      5,
    ),
  );
  await page.waitForFunction(() => window.__mc.getScreen() === 'playing', null, { timeout: 15_000 });
  const hudTop = {};
  for (const [name, width, height] of [...VIEWS, ['back', 1280, 720]]) {
    await page.setViewportSize({ width, height });
    await ctx.wait(1300);
    const seen = await page.evaluate(() => {
      const hud = document.querySelector('.mc-hud');
      const parent = hud?.parentElement;
      const canvas = document.querySelector('canvas');
      return {
        screen: window.__mc.getScreen(),
        tick: window.__mc.getState()?.tick ?? null,
        hud: hud && parent ? Math.ceil(hud.getBoundingClientRect().bottom - parent.getBoundingClientRect().top) : null,
        canvas: canvas ? [canvas.clientWidth, canvas.clientHeight] : null,
        canvases: document.querySelectorAll('canvas').length,
        errors: window.__mc.getErrors(),
      };
    });
    ctx.log(`real page ${name} ${width}x${height}: ${JSON.stringify(seen)}`);
    if (seen.canvases !== 1 || !seen.canvas || seen.canvas[0] !== width || seen.canvas[1] !== height) {
      failures.push(`real page ${name}: canvas ${JSON.stringify(seen.canvas)} (${seen.canvases} canvases)`);
    }
    if (seen.errors.length > 0) failures.push(`real page ${name}: ${seen.errors.join(' | ')}`);
    hudTop[name] = seen.hud ?? 0;
    await ctx.shot(`real-${name}`);
  }
  return hudTop;
}

/** Runs in the page: the arena box on screen once the camera has settled, plus where the tallest things on the northern row land. */
function measure(s, { arena, top }) {
  s.restart({ arena, size: null, theme: null });
  s.insets({ top, right: 0, bottom: 0, left: 0 });
  s.settle(1.6);
  const frame = s.probe().frame;
  const camera = s.renderer.rig.camera;
  const { cols, rows } = s.state;
  const v = camera.position.clone();
  const highest = (y) => {
    let best = Infinity;
    for (const cx of [1, Math.floor(cols / 2), cols - 2]) {
      v.set(cx - (cols - 1) / 2, y, 1 - (rows - 1) / 2).project(camera);
      best = Math.min(best, ((1 - v.y) / 2) * frame.height);
    }
    return best;
  };
  return { frame, cols, rows, glyph: highest(1.5), tag: highest(1.86) };
}

export default async function framing(ctx) {
  const failures = [];
  const notes = [];
  const hudTop = await realHud(ctx, failures);

  await open(ctx, 'driver=0&round=0');
  for (const [view, width, height] of VIEWS) {
    await ctx.page.setViewportSize({ width, height });
    await ctx.wait(200);
    for (const [size, arena] of SIZES) {
      const top = hudTop[view];
      const m = await run(ctx, measure, { arena, top });
      const { frame: f } = m;
      const room = { width: f.width, height: f.height - top };
      const fill = Math.max((f.right - f.left) / room.width, (f.bottom - f.top) / room.height);
      const line = `${view} ${size} (${m.cols}x${m.rows}, hud ${top}px): box ${f.left.toFixed(0)},${f.top.toFixed(0)} → ${f.right.toFixed(0)},${f.bottom.toFixed(0)} fill ${(fill * 100).toFixed(0)}% glyph top ${m.glyph.toFixed(0)} tag top ${m.tag.toFixed(0)}`;
      ctx.log(line);
      if (f.left < -SLACK || f.right > f.width + SLACK || f.top < top - SLACK || f.bottom > f.height + SLACK)
        failures.push(`${view} ${size}: arena outside its room (${line})`);
      if (fill < MIN_FILL) failures.push(`${view} ${size}: arena fills only ${(fill * 100).toFixed(0)}% of its room`);
      if (m.glyph < top)
        failures.push(`${view} ${size}: glyphs on the northern row go under the HUD (${m.glyph.toFixed(0)} < ${top})`);
      if (m.tag < top)
        notes.push(`${view} ${size}: name tags on the northern row reach under the HUD (${m.tag.toFixed(0)} < ${top})`);
    }
    await snap(ctx, `sandbox-${view}-17x13`);
  }
  for (const note of notes) ctx.log(`note: ${note}`);

  // Attract orbit (a close, low orbit that crops the near corners on purpose): the
  // middle of the arena stays near the middle of the screen and the arena spans it, all the way round.
  for (const [view, width, height] of [VIEWS[0], VIEWS[2], VIEWS[3]]) {
    await ctx.page.setViewportSize({ width, height });
    await ctx.wait(200);
    const orbit = await run(ctx, (s) => {
      s.restart({ arena: 2, size: null, theme: null });
      s.insets(null);
      s.renderer.setCameraMode('attract');
      const camera = s.renderer.rig.camera;
      const v = camera.position.clone();
      const out = [];
      for (let i = 0; i < 8; i++) {
        s.settle(i === 0 ? 2 : 4);
        const f = s.probe().frame;
        v.set(0, 0, 0).project(camera);
        const cover = (Math.min(f.right, f.width) - Math.max(f.left, 0)) / f.width;
        out.push({ cx: +((v.x + 1) / 2).toFixed(2), cy: +((1 - v.y) / 2).toFixed(2), cover: +cover.toFixed(2) });
      }
      return out;
    });
    ctx.log(`attract ${view}: ${JSON.stringify(orbit)}`);
    for (const o of orbit) {
      if (Math.abs(o.cx - 0.5) > 0.15 || Math.abs(o.cy - 0.5) > 0.2 || o.cover < 0.6) {
        failures.push(`attract ${view}: arena off-centre or small ${JSON.stringify(o)}`);
        break;
      }
    }
    await snap(ctx, `attract-${view}`);
  }

  // Celebration close-up on a winner standing in the north-east corner, then the next round frames the arena again.
  await ctx.page.setViewportSize({ width: 1280, height: 720 });
  await ctx.wait(200);
  const party = await run(
    ctx,
    (s, top) => {
      s.restart({ arena: 2, size: null, theme: null });
      s.insets({ top, right: 0, bottom: 0, left: 0 });
      s.renderer.setCameraMode('game');
      s.stage((state, t) => {
        for (const p of state.players)
          if (p.index !== 1) Object.assign(p, { alive: false, deathTick: 0, deathCause: 'blast' });
        t.player(1, { x: state.cols - 2, y: 1 });
      });
      s.settle(1.6);
      s.renderer.celebrate(1);
      const camera = s.renderer.rig.camera;
      const v = camera.position.clone();
      const out = [];
      for (let i = 0; i < 4; i++) {
        s.settle(1);
        const f = s.probe().frame;
        const p = s.probe().players[1];
        v.set(p.x, 0.9, p.z).project(camera);
        out.push({
          x: Math.round(((v.x + 1) / 2) * f.width),
          y: Math.round(((1 - v.y) / 2) * f.height),
          boxWidth: Math.round(f.right - f.left),
        });
      }
      s.restart({ arena: 2, size: null, theme: null });
      s.settle(2);
      const back = s.probe().frame;
      return {
        out,
        back: {
          left: back.left,
          top: back.top,
          right: back.right,
          bottom: back.bottom,
          width: back.width,
          height: back.height,
        },
      };
    },
    hudTop['16x9'],
  );
  ctx.log(`celebrate: ${JSON.stringify(party)}`);
  const last = party.out.at(-1);
  if (last.x < 100 || last.x > 1180 || last.y < hudTop['16x9'] + 40 || last.y > 680)
    failures.push(`celebrate: winner drawn at ${last.x},${last.y}`);
  if (last.boxWidth < 1280 * 1.3)
    failures.push(`celebrate: the camera did not close in (arena ${last.boxWidth}px wide)`);
  const b = party.back;
  if (b.left < -SLACK || b.right > b.width + SLACK || b.top < hudTop['16x9'] - SLACK || b.bottom > b.height + SLACK)
    failures.push(`after celebrate the next round is not framed: ${JSON.stringify(b)}`);
  await snap(ctx, 'after-celebrate');

  if (failures.length > 0) throw new Error(`framing: ${failures.join('; ')}`);
}
