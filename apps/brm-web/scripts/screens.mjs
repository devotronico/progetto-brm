/**
 * Screenshots of «Miccia Corta» for the landing page, rendered by the game's own
 * renderer sandbox (apps/brm-game/dev/render-sandbox.html, real simulation and
 * real three.js renderer) and saved as WebP in apps/brm-web/src/assets/screens/:
 *
 *   stage-wide.webp     2400x1000  hero: Piazza Grande from the low orbiting camera of
 *                                  the title screen, action in the lower half
 *   stage-square.webp   1200x1200  the same moment, closer, framed for phones
 *   arena-<id>.webp     1600x900   every arena (ids of apps/brm-game/src/sim/arenas.ts)
 *                                  from the game camera, which frames the whole arena
 *
 * Every picture is a real moment of a round. The sandbox's random driver plays a
 * fixed seed (the four automata are invulnerable while it plays, so that all of them
 * are still on stage) and the frame is taken about a fifth of a second after a blast,
 * when the flames show their colour and the debris is in the air. Graphics quality
 * high, screen shake off, no HUD; each picture is drawn 2x larger and scaled down.
 * Same seeds, same moments; the pixels can differ slightly on another GPU.
 *
 * The seeds and ticks below were picked by scanning a few thousand seeded rounds for
 * frames with the four automata apart and in full view, crates blown open, power-ups
 * on the floor and a fresh blast, then by looking at the best ones. To change a
 * picture, change its seed and tick, regenerate it and look at it.
 *
 * Regenerate them all (about 40 seconds), from anywhere in the monorepo:
 *
 *   pnpm --filter brm-web screens
 *
 * which runs `pnpm --filter brm-game shot` with the options below; the same from apps/brm-game:
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script ../brm-web/scripts/screens.mjs
 *
 * Only some of them: add `&only=` and the names to the URL, e.g.
 *   --url "dev/render-sandbox.html?paused=1&only=stage-wide,arena-molo-lungo"
 *
 * A PNG copy of every picture goes to apps/brm-game/.shots/landing/ for review.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(HERE, '../src/assets/screens');
const REVIEW_DIR = path.resolve(HERE, '../../brm-game/.shots/landing');

/** Each picture is rendered this many times larger, then scaled down. */
const SUPERSAMPLE = 2;
/** Ticks drawn frame by frame before the picture (the rest is simulated without drawing). */
const LEAD_TICKS = 150;

/** An arena from the game camera, at the tick `tick` of the round played with `seed`. */
const arenaShot = (arena, seed, tick) => ({
  name: `arena-${arena}`,
  size: [1600, 900],
  arena,
  seed,
  tick,
  camera: 'game',
});

/**
 * name: file name without extension; size: pixels of the WebP; arena: id; seed and
 * tick: the moment; camera: 'game' or 'attract', the latter with the orbit angle
 * (radians, 0 = from the south side) and a zoom; quality: of the WebP.
 */
const SHOTS = [
  {
    name: 'stage-wide',
    size: [2400, 1000],
    arena: 'piazza-grande',
    seed: 666,
    tick: 2395,
    camera: 'attract',
    orbit: 0.3,
    quality: 0.86,
  },
  {
    name: 'stage-square',
    size: [1200, 1200],
    arena: 'piazza-grande',
    seed: 666,
    tick: 2395,
    camera: 'attract',
    orbit: 0.15,
    zoom: 1.3,
    quality: 0.86,
  },
  arenaShot('piazza-grande', 18, 1646),
  arenaShot('orto-stretto', 78, 1319),
  arenaShot('molo-lungo', 105, 2367),
  arenaShot('fontana-vecchia', 109, 1696),
  arenaShot('tetti-e-comignoli', 370, 2322),
  // The lawn and the flower beds are full of detail: a lower quality keeps the file as light as the others.
  { ...arenaShot('parco-delle-lucciole', 50, 1649), quality: 0.78 },
].map((shot) => ({ quality: 0.82, zoom: 1, ...shot }));

/** Runs in the page: a new round in the arena of the picture, without a time limit. */
function begin(s, shot) {
  const arena = s.arenas.findIndex((a) => a.id === shot.arena);
  if (arena < 0) throw new Error(`unknown arena ${shot.arena}`);
  s.paused = true;
  s.driver = true;
  s.restart({ arena, seed: shot.seed, theme: null, size: null, players: 4, slots: [0, 1, 2, 3], roundSeconds: 0 });
}

/**
 * Runs in the page, in a later task than begin() (two round set-ups in the same
 * task make the browser log WebGL warnings): plays the round up to the moment and
 * draws it. Returns what is on stage, for the log.
 */
function compose(s, shot) {
  // The driver is not careful enough to keep four automata alive for half a minute.
  for (const p of s.state.players) p.invulnTicks = 1e9;
  s.step(Math.max(0, shot.tick - shot.lead - 1));
  // Rebuilds the scene from the state: drops the effects left over by the ticks that
  // were not drawn, and the shields picked up so far (the bubble hides the automaton).
  s.stage((state) => {
    for (const p of state.players) p.shield = false;
  });
  s.play(shot.lead / 60);
  // Back to mortal for the last tick: an invulnerable automaton flickers.
  for (const p of s.state.players) p.invulnTicks = 0;
  s.play(1 / 60);
  // The attract camera keeps orbiting while the round plays: it is put back at the chosen angle.
  const rig = s.renderer.rig;
  if (shot.camera === 'attract') rig.orbit = shot.orbit;
  rig.camera.zoom = shot.zoom;
  rig.camera.updateProjectionMatrix();
  s.renderer.render(1, 0);
  const st = s.state;
  return {
    tick: st.tick,
    alive: st.players.filter((p) => p.alive).length,
    shields: st.players.filter((p) => p.shield).length,
    flames: st.flames.length,
    charges: st.bombs.length,
    pickups: st.pickups.map((k) => k.kind).join(','),
    crates: st.grid.filter((c) => c === 2).length,
  };
}

/** Runs in the page right after compose(): the canvas scaled down to the picture, as WebP and PNG data URLs. */
function encode(s, { width, height, quality }) {
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  // Same task as the last render: the drawing buffer still holds the frame.
  s.renderer.render(1, 0);
  g.drawImage(s.renderer.canvas, 0, 0, width, height);
  return { webp: out.toDataURL('image/webp', quality), png: out.toDataURL('image/png') };
}

/** Calls `fn(window.__sandbox, arg)` in the page. */
function inPage(page, fn, arg) {
  return page.evaluate(`(${fn.toString()})(window.__sandbox, ${JSON.stringify(arg)})`);
}

function bytesOf(dataUrl, type) {
  const prefix = `data:${type};base64,`;
  if (!dataUrl.startsWith(prefix)) throw new Error(`the browser did not encode ${type}`);
  return Buffer.from(dataUrl.slice(prefix.length), 'base64');
}

export default async function screens(ctx) {
  const { page, log } = ctx;
  const only = new URL(page.url()).searchParams.get('only');
  const wanted = only ? only.split(',').map((n) => n.trim()) : null;
  const shots = SHOTS.filter((shot) => !wanted || wanted.includes(shot.name));
  if (wanted) {
    const unknown = wanted.filter((n) => !SHOTS.some((shot) => shot.name === n));
    if (unknown.length > 0) throw new Error(`unknown picture(s): ${unknown.join(', ')}`);
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(REVIEW_DIR, { recursive: true });

  for (const shot of shots) {
    const [width, height] = shot.size;
    // A fresh page for every picture: nothing carries over from the previous one.
    await page.setViewportSize({ width: width * SUPERSAMPLE, height: height * SUPERSAMPLE });
    await page.goto(`${ctx.baseUrl}/dev/render-sandbox.html?paused=1&quality=high&shake=0&camera=${shot.camera}`, {
      waitUntil: 'load',
    });
    await page.waitForFunction(() => !!window.__sandbox, null, { timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    await inPage(page, begin, shot);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const seen = await inPage(page, compose, { lead: LEAD_TICKS, ...shot });
    const encoded = await inPage(page, encode, { width, height, quality: shot.quality });
    const webp = bytesOf(encoded.webp, 'image/webp');
    const file = path.join(OUT_DIR, `${shot.name}.webp`);
    fs.writeFileSync(file, webp);
    fs.writeFileSync(path.join(REVIEW_DIR, `${shot.name}.png`), bytesOf(encoded.png, 'image/png'));
    log(`${shot.name}: ${width}x${height}, ${(webp.length / 1024).toFixed(0)} KB, ${JSON.stringify(seen)}`);
  }
}
