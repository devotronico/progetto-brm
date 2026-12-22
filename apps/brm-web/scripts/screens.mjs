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
 *   enemy-<kind>.webp   800x600    every enemy of the custom maps (kinds of ENEMY_KINDS in
 *                                  apps/brm-game/src/config.ts) in close-up, with what it
 *                                  leaves behind on the floor next to it
 *   world-<n>.webp      1600x900   a map of every world of the adventure (n = 1-10, worlds of
 *                                  apps/brm-game/src/sim/adventure.ts) from the game camera,
 *                                  with its enemy generator, its enemies and its traps
 *
 * Stage, arenas and worlds are real moments of a round. The sandbox's random driver plays a
 * fixed seed (the four automata are invulnerable while it plays, so that all of them
 * are still on stage) and the frame is taken about a fifth of a second after a blast,
 * when the flames show their colour and the debris is in the air. Graphics quality
 * high, screen shake off, no HUD; each picture is drawn 2x larger and scaled down.
 * Same seeds, same moments; the pixels can differ slightly on another GPU.
 *
 * In the worlds some traps are set by hand before the moment, so that the picture
 * shows them warning (on the cells they will strike) and striking.
 *
 * The enemies are staged instead: Piazza Grande with the crates around the scene
 * cleared, the enemy (and its puddle, soul, ice, portal, mine or firecracker) put down by hand,
 * the four automata in the corners out of the picture, and the camera of the winner's close-up
 * (CameraRig.celebrate) brought onto the scene and zoomed in. Nothing is simulated:
 * only the visuals run, so the enemy idles or walks on the spot.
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
/** Seconds of visuals before an enemy picture: the close-up camera eases in over 2.2 s. */
const ENEMY_SETTLE = 3;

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
 * A map of the adventure from the game camera: `world` 1-10 and `map` 1-3 of that world,
 * at the tick `tick` of the round played with `seed`. `warn` and `strike` list the traps
 * (indices in the map) shown warning and striking in the picture.
 */
const worldShot = (world, map, seed, tick, warn = [], strike = []) => ({
  name: `world-${world}`,
  size: [1600, 900],
  arena: null,
  adventure: (world - 1) * 3 + (map - 1),
  seed,
  tick,
  camera: 'game',
  traps: { warn, strike },
});

/**
 * An enemy in close-up on Piazza Grande. `cast` lists calls to the stage tools of the
 * sandbox (dev/render-sandbox.ts, StageTools) as [tool, ...arguments]; `focus` is the
 * point the camera looks at, in cells (x, y), and `zoom` how close it gets.
 */
const enemyShot = (kind, cast, focus, zoom = 2.3) => ({
  name: `enemy-${kind}`,
  size: [800, 600],
  arena: 'piazza-grande',
  seed: 1,
  tick: 0,
  camera: 'game',
  zoom,
  enemy: { cast, focus, clear: [4, 1, 10, 5] },
});

/**
 * name: file name without extension; size: pixels of the WebP; arena: id; seed and
 * tick: the moment; camera: 'game' or 'attract', the latter with the orbit angle
 * (radians, 0 = from the south side) and a zoom; quality: of the WebP; enemy: a
 * staged close-up instead of a moment of the round (enemyShot); adventure: a stage of
 * the adventure (0-29) played instead of the arena, with `traps` (worldShot).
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
  worldShot(1, 1, 7, 900, [0, 3], [1]),
  worldShot(2, 1, 172, 1100, [0, 3], [1]),
  worldShot(3, 1, 7, 900, [0, 3], [1]),
  worldShot(4, 1, 7, 900, [0, 3], [1]),
  worldShot(5, 1, 4415, 1261, [0, 3], [1]),
  worldShot(6, 1, 85, 1483, [0, 3], [1]),
  worldShot(7, 1, 7, 900, [0, 3], [1]),
  worldShot(8, 1, 7, 900, [0, 3], [1]),
  worldShot(9, 1, 59, 1277, [0, 3], [1]),
  worldShot(10, 1, 7, 900, [0, 3], [1]),
  // Headings: 0 up, 1 right, 2 down (towards the camera), 3 left.
  enemyShot(
    'zombie',
    [
      ['zombie', 7, 3, { dir: 2, moving: true }],
      ['acid', 8, 3, 540],
    ],
    [7.5, 3.3],
  ),
  // Solid, see-through, and the soul of a third one.
  enemyShot(
    'ghost',
    [
      ['ghost', 6, 3, { dir: 2, moving: true }],
      ['ghost', 8, 3, { dir: 2, moving: true, fadeTicks: 300, fades: 0 }],
      ['soul', 7, 3],
    ],
    [7, 3.2],
    2.1,
  ),
  enemyShot(
    'pulcinella',
    [
      ['pulcinella', 7, 3, { dir: 2, moving: true }],
      ['firecracker', 8, 3],
    ],
    [7.5, 3.4],
  ),
  enemyShot(
    'slime',
    [
      ['slime', 7, 3, { dir: 2, moving: true }],
      ['goo', 8, 4],
      ['goo', 8, 3],
    ],
    [7.5, 3.4],
  ),
  enemyShot(
    'mummy',
    [
      ['mummy', 6, 3, { dir: 2, moving: true }],
      ['mummy', 8, 3, { dir: 2, sheltered: true, powerTicks: 800 }],
      ['spikes', 7, 3],
    ],
    [7, 3.2],
    2.1,
  ),
  enemyShot(
    'alien',
    [
      ['alien', 7, 3, { dir: 2 }],
      ['portal', 8, 4],
    ],
    [7.5, 3.5],
  ),
  // Its arm drawn back with a snowball in it, an automaton shut in ice, and the slab another one left.
  enemyShot(
    'snowman',
    [
      ['snowman', 7, 3, { dir: 2, aimTicks: 6 }],
      ['ice', 6, 3],
      ['player', 0, { x: 8, y: 3, facing: 2, frozenTicks: 80 }],
    ],
    [7, 3.2],
    2.1,
  ),
  // Its lamp lit, ready to dig; the mound of another one about to come out, and the hole a third one left.
  enemyShot(
    'mole',
    [
      ['mole', 7, 3, { dir: 2, moving: true }],
      ['mole', 8, 3, { dir: 2, underTicks: 100, moundTicks: 8 }],
      ['hole', 6, 3],
    ],
    [7, 3.2],
    2.1,
  ),
  // Flesh, its eyes lit by the power of the mist; mist; and the bat a blast turns it into.
  enemyShot(
    'vampire',
    [
      ['vampire', 7, 3, { dir: 2, moving: true }],
      ['vampire', 8, 3, { dir: 2, moving: true, mistTicks: 200, powerTicks: 800 }],
      ['vampire', 6, 3, { dir: 2, moving: true, bat: true, bats: 0 }],
    ],
    [7, 3.2],
    2.1,
  ),
  enemyShot(
    'robot',
    [
      ['robot', 6, 4, { dir: 2 }],
      ['mine', 8, 3],
    ],
    [7.2, 3.6],
    2.1,
  ),
].map((shot) => ({ quality: 0.82, zoom: 1, ...shot }));

/** Runs in the page: a new round in the arena (or adventure map) of the picture, without a time limit. */
function begin(s, shot) {
  const adventure = shot.adventure ?? null;
  const arena = adventure === null ? s.arenas.findIndex((a) => a.id === shot.arena) : 0;
  if (arena < 0) throw new Error(`unknown arena ${shot.arena}`);
  s.paused = true;
  s.driver = true;
  s.restart({
    arena,
    adventure,
    seed: shot.seed,
    theme: null,
    size: null,
    players: 4,
    slots: [0, 1, 2, 3],
    roundSeconds: 0,
  });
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
  // In a world, the chosen traps are set so that after the lead ticks they still warn or strike.
  s.stage((state, t) => {
    for (const p of state.players) p.shield = false;
    if (!shot.traps) return;
    state.adventure.traps.forEach((_, i) => {
      if (shot.traps.warn.includes(i)) t.trap(i, { stage: 'warning', timer: shot.lead + 20 });
      else if (shot.traps.strike.includes(i)) t.trap(i, { stage: 'active', timer: shot.lead + 20 });
      else t.trap(i, { stage: 'idle', timer: shot.lead + 200 });
    });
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
    ...(st.adventure
      ? { enemies: st.enemies.length, traps: st.adventure.traps.map((trap) => trap.stage[0]).join('') }
      : {}),
    alive: st.players.filter((p) => p.alive).length,
    shields: st.players.filter((p) => p.shield).length,
    flames: st.flames.length,
    charges: st.bombs.length,
    pickups: st.pickups.map((k) => k.kind).join(','),
    crates: st.grid.filter((c) => c === 2).length,
  };
}

/**
 * Runs in the page, in a later task than begin(), instead of compose(): stages the
 * enemy picture and draws it. Returns what is on stage, for the log.
 */
function composeEnemy(s, shot) {
  const { cast, focus, clear } = shot.enemy;
  s.driver = false;
  s.stage((state, t) => {
    t.clear(...clear);
    const corners = [
      [1, 11],
      [13, 11],
      [1, 1],
      [13, 1],
    ];
    state.players.forEach((p, i) => t.player(i, { x: corners[i][0], y: corners[i][1] }));
    for (const [tool, ...args] of cast) t[tool](...args);
    // An automaton in the picture: past the seconds in which the name tags hang over the heads.
    if (cast.some(([tool]) => tool === 'player')) state.tick = 600;
  });
  const st = s.state;
  const rig = s.renderer.rig;
  rig.celebrate(focus[0] - (st.cols - 1) / 2, 0.55, focus[1] - (st.rows - 1) / 2);
  s.settle(shot.settle);
  rig.camera.zoom = shot.zoom;
  rig.camera.updateProjectionMatrix();
  s.renderer.render(1, 0);
  const probe = s.probe();
  return {
    enemies: st.enemies.map((e) => e.kind).join(','),
    acid: st.acid.length,
    goo: st.goo.length,
    souls: st.souls.length,
    ice: st.ice.length,
    spikes: st.spikes.length,
    portals: st.portals.length,
    mines: probe ? probe.mines.length : null,
  };
}

/** Runs in the page right after compose() or composeEnemy(): the canvas scaled down to the picture, as WebP and PNG data URLs. */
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
    const seen = shot.enemy
      ? await inPage(page, composeEnemy, { settle: ENEMY_SETTLE, ...shot })
      : await inPage(page, compose, { lead: LEAD_TICKS, ...shot });
    const encoded = await inPage(page, encode, { width, height, quality: shot.quality });
    const webp = bytesOf(encoded.webp, 'image/webp');
    const file = path.join(OUT_DIR, `${shot.name}.webp`);
    fs.writeFileSync(file, webp);
    fs.writeFileSync(path.join(REVIEW_DIR, `${shot.name}.png`), bytesOf(encoded.png, 'image/png'));
    log(`${shot.name}: ${width}x${height}, ${(webp.length / 1024).toFixed(0)} KB, ${JSON.stringify(seen)}`);
  }
}
