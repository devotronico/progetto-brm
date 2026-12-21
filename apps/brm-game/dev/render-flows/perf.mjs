/**
 * Frame cost of a busy four-player moment: the largest arena, the four automata
 * in their corners and waves of charges going off in the middle (dozens of
 * flame cells at once, crates catching fire at the edges), at 1280x720 and
 * 1920x1080 on every quality level.
 *
 * "frame" is tick + render with the GPU forced to finish (a pixel is read back),
 * so it is the whole cost of one frame; "cpu" is the same without waiting for the
 * GPU. Percentiles over 240 frames, after one wave of warm-up. "cold" is the worst
 * frame of the very first wave on a fresh page, one second into the round (the
 * first charge and the first blast of a session: shader compiles would show here).
 *
 *   node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1" --script dev/render-flows/perf.mjs --out .shots/qa-stage/perf
 *
 * PERF_SIZES=1280x720 and PERF_QUALITY=high limit the run; PERF_ARENA picks the arena (default 5).
 */
import { open, run, snap } from './lib.mjs';

const SIZES = (process.env.PERF_SIZES ?? '1280x720,1920x1080').split(',');
const QUALITIES = (process.env.PERF_QUALITY ?? 'low,medium,high').split(',');
const ARENA = Number(process.env.PERF_ARENA ?? 5);

/** Installs the scene: players in the corners, the middle cleared of crates. Runs in the page. */
function setup(s) {
  s.stage((state, t) => {
    const { cols, rows } = state;
    t.player(0, { x: 1, y: 1, facing: 2 });
    t.player(1, { x: cols - 2, y: 1, facing: 2 });
    t.player(2, { x: 1, y: rows - 2, facing: 2 });
    t.player(3, { x: cols - 2, y: rows - 2, facing: 2 });
    t.clear(3, 3, cols - 4, rows - 4);
  });
}

/** Measures `waves` waves of charges in the middle; returns frame times and what the stage held. Runs in the page. */
function storm(s, { waves, sync }) {
  const times = [];
  const calls = [];
  const triangles = [];
  let flames = 0;
  for (let w = 0; w < waves; w++) {
    const state = s.state;
    const { cols } = state;
    let k = 0;
    for (let y = 3; y <= state.rows - 4; y += 2) {
      for (let x = 3; x <= cols - 4; x += 2) {
        if (state.grid[y * cols + x] !== 0 || state.bombs.some((b) => b.x === x && b.y === y)) continue;
        const owner = k % 4;
        const timer = 4 + ((k * 11) % 48);
        state.bombs.push({
          id: state.nextId++,
          owner,
          x,
          y,
          slideDir: null,
          timer,
          fuseTicks: 144,
          placedTick: state.tick - (144 - timer),
          range: 4,
          pierce: k % 5 === 0,
          passThrough: [],
          mine: false,
        });
        state.players[owner].activeBombs += 1;
        k += 1;
      }
    }
    for (let chunk = 0; chunk < 4; chunk++) {
      times.push(...s.samples(15, sync));
      const stats = s.stats();
      calls.push(stats.drawCalls);
      triangles.push(stats.triangles);
      flames = Math.max(flames, s.state.flames.length);
    }
  }
  return { times, calls, triangles, flames, alive: s.state.players.filter((p) => p.alive).length };
}

const pct = (list, p) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};
const avg = (list) => list.reduce((a, b) => a + b, 0) / list.length;

const REPEATS = Number(process.env.PERF_REPEATS ?? 3);
const median = (list) => pct(list, 50);

export default async function perf(ctx) {
  const runs = new Map();
  // The configurations are interleaved and repeated: the GPU may be shared with other programs.
  for (let rep = 0; rep < REPEATS; rep++) {
    for (const size of SIZES) {
      const [width, height] = size.split('x').map(Number);
      await ctx.page.setViewportSize({ width, height });
      for (const quality of QUALITIES) {
        await open(ctx, `arena=${ARENA}&seed=6&round=0&driver=0&quality=${quality}`);
        const r = await run(
          ctx,
          (s, a) => {
            const setupFn = new Function('s', `(${a.setup})(s)`);
            const stormFn = new Function('s', 'o', `return (${a.storm})(s, o)`);
            setupFn(s);
            // One second of the round before the first wave (a real round has a three-second countdown).
            s.samples(60, true);
            const cold = stormFn(s, { waves: 1, sync: true });
            const frame = stormFn(s, { waves: 4, sync: true });
            const cpu = stormFn(s, { waves: 2, sync: false });
            return {
              cold: Math.max(...cold.times),
              frame,
              cpu,
              canvas: [s.renderer.canvas.width, s.renderer.canvas.height],
            };
          },
          { setup: setup.toString(), storm: storm.toString() },
        );
        const key = `${size} ${quality}`;
        if (!runs.has(key)) runs.set(key, []);
        runs.get(key).push({
          canvas: r.canvas.join('x'),
          p50: pct(r.frame.times, 50),
          p95: pct(r.frame.times, 95),
          max: Math.max(...r.frame.times),
          cpuP50: pct(r.cpu.times, 50),
          cpuP95: pct(r.cpu.times, 95),
          cold: r.cold,
          calls: Math.round(avg(r.frame.calls)),
          trianglesK: Math.round(avg(r.frame.triangles) / 1000),
          flames: r.frame.flames,
          alive: r.frame.alive,
        });
        if (rep === 0 && size === SIZES[0]) await snap(ctx, `${quality}-${size}`);
      }
    }
  }
  const f = (n) => n.toFixed(1).padStart(5);
  ctx.log(
    `median of ${REPEATS} runs (best p95 in brackets), ms; draw calls and triangles per frame; most flame cells at once`,
  );
  ctx.log('size       quality   p50   p95  (best)   max   cpu50 cpu95  cold  calls tris(k) flames');
  for (const [key, list] of runs) {
    const [size, quality] = key.split(' ');
    const m = (field) => median(list.map((x) => x[field]));
    ctx.log(
      `${size.padEnd(10)} ${quality.padEnd(8)} ${f(m('p50'))} ${f(m('p95'))} (${f(Math.min(...list.map((x) => x.p95)))}) ${f(m('max'))}   ${f(m('cpuP50'))} ${f(m('cpuP95'))} ${f(m('cold'))}  ${String(list[0].calls).padStart(5)} ${String(list[0].trianglesK).padStart(7)} ${String(list[0].flames).padStart(6)}`,
    );
  }
}
