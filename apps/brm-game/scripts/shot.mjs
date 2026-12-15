#!/usr/bin/env node
/**
 * Headless browser harness: serves the project with Vite, opens it in the locally
 * installed Chrome (or Edge) and captures screenshots / console errors.
 *
 *   node scripts/shot.mjs --url "/?demo=1" --out .shots/demo --at 1000,4000
 *   node scripts/shot.mjs --url "/" --script scripts/flows/my-flow.mjs
 *   node scripts/shot.mjs --dist --url "/" --out .shots/prod --at 2000
 *
 * Options
 *   --url <path>       Path (+ query) to open, relative to the server root. Default "/".
 *                      In Git Bash write it WITHOUT the leading slash ("?demo=1",
 *                      "dev/page.html"): MSYS rewrites arguments starting with "/".
 *   --out <prefix>     Screenshot file prefix. Default ".shots/shot".
 *   --at <ms,ms,...>   Capture times in ms after page load. Default "1500".
 *   --size <WxH>       Viewport size. Default "1280x720".
 *   --script <file>    ES module whose default export is `async (ctx) => {}` with
 *                      ctx = { page, shot(name[, otherPage]), wait(ms), baseUrl, log(...) }.
 *                      When given, --at is ignored and the script drives the page.
 *   --eval <js>        Expression evaluated in the page after the last capture; its
 *                      JSON result is printed.
 *   --dist             Serve the production build (dist/) instead of the dev server.
 *   --gpu <mode>       "auto" (default), "hardware" or "software" (SwiftShader).
 *   --quiet            Only print the final JSON summary.
 *
 * The browser has a fake microphone, granted without asking: it beeps a few times a second.
 *
 * Exit code: 0 = ok, 1 = uncaught page error / failed request / script failure.
 */
import { createServer, preview } from 'vite';
import { chromium } from 'playwright-core';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const args = { url: '/', out: '.shots/shot', at: '1500', size: '1280x720', gpu: 'auto' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    if (key === 'dist' || key === 'quiet') {
      args[key] = true;
    } else {
      args[key] = argv[++i];
    }
  }
  return args;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function launchBrowser(gpu) {
  const common = [
    '--autoplay-policy=no-user-gesture-required',
    '--mute-audio',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    // The voices of online play: a microphone that beeps, given to every page without a prompt.
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
  ];
  const hardware = ['--enable-gpu', '--use-angle=d3d11'];
  const software = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const modes = gpu === 'hardware' ? [hardware] : gpu === 'software' ? [software] : [hardware, software];
  let lastErr;
  for (const channel of ['chrome', 'msedge']) {
    for (const extra of modes) {
      try {
        const browser = await chromium.launch({ channel, headless: true, args: [...common, ...extra] });
        return { browser, channel, gpuMode: extra === hardware ? 'hardware' : 'software' };
      } catch (err) {
        lastErr = err;
      }
    }
  }
  throw lastErr ?? new Error('No Chrome/Edge installation found');
}

const args = parseArgs(process.argv.slice(2));
const log = (...m) => {
  if (!args.quiet) console.error('[shot]', ...m);
};
const [vw, vh] = String(args.size).split('x').map(Number);
const outPrefix = path.resolve(ROOT, args.out);
fs.mkdirSync(path.dirname(outPrefix), { recursive: true });

const summary = {
  ok: true,
  url: '',
  gpu: '',
  files: [],
  consoleErrors: [],
  consoleWarnings: [],
  pageErrors: [],
  failedRequests: [],
  evalResult: undefined,
};
let server;
let browser;

try {
  const port = await freePort();
  if (args.dist) {
    server = await preview({ root: ROOT, logLevel: 'error', preview: { port, strictPort: true, host: '127.0.0.1' } });
  } else {
    server = await createServer({
      root: ROOT,
      logLevel: 'error',
      cacheDir: path.join(ROOT, 'node_modules', '.vite-shot', String(port)),
      server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null },
    });
    await server.listen();
  }
  const baseUrl = `http://127.0.0.1:${port}`;
  const launched = await launchBrowser(args.gpu);
  browser = launched.browser;
  summary.gpu = `${launched.channel}/${launched.gpuMode}`;
  const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  const page = await context.newPage();

  page.on('console', (msg) => {
    const type = msg.type();
    const text = msg.text();
    if (type === 'error') summary.consoleErrors.push(text);
    else if (type === 'warning') summary.consoleWarnings.push(text);
    else log(`console.${type}:`, text);
  });
  page.on('pageerror', (err) => summary.pageErrors.push(String(err?.stack ?? err)));
  page.on('requestfailed', (req) =>
    summary.failedRequests.push(`${req.url()} — ${req.failure()?.errorText ?? 'failed'}`),
  );
  page.on('response', (res) => {
    if (res.status() >= 400) summary.failedRequests.push(`${res.url()} — HTTP ${res.status()}`);
  });

  // Git Bash (MSYS) rewrites arguments that start with "/" into Windows paths
  // (e.g. "/?demo=1" -> "C:/Program Files/Git/?demo=1"). Undo that, and accept
  // paths written without the leading slash ("?demo=1", "dev/page.html").
  let urlPath = String(args.url).replace(/^[a-zA-Z]:[\\/](?:[^\\/]+[\\/])*?Git[\\/]/, '/');
  if (!/^https?:/.test(urlPath) && !urlPath.startsWith('/')) urlPath = `/${urlPath}`;
  const target = new URL(urlPath, baseUrl).toString();
  summary.url = target;
  log('opening', target, `(${summary.gpu})`);
  await page.goto(target, { waitUntil: 'load', timeout: 60_000 });
  const t0 = Date.now();

  const shot = async (name, target = page) => {
    const file = `${outPrefix}-${name}.png`;
    await target.screenshot({ path: file });
    summary.files.push(file);
    log('saved', file);
    return file;
  };
  const wait = (ms) => page.waitForTimeout(ms);

  if (args.script) {
    const mod = await import(pathToFileURL(path.resolve(ROOT, args.script)).href);
    await mod.default({ page, shot, wait, baseUrl, log });
  } else {
    const times = String(args.at)
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    for (const t of times) {
      const remaining = t - (Date.now() - t0);
      if (remaining > 0) await wait(remaining);
      await shot(String(t));
    }
  }
  if (args.eval) {
    summary.evalResult = await page.evaluate(args.eval);
  }
} catch (err) {
  summary.ok = false;
  summary.pageErrors.push(`[harness] ${String(err?.stack ?? err)}`);
} finally {
  try {
    await browser?.close();
  } catch {
    /* ignore */
  }
  try {
    if (server?.close) await server.close();
    else server?.httpServer?.close();
  } catch {
    /* ignore */
  }
}

if (summary.pageErrors.length || summary.failedRequests.length) summary.ok = false;
console.log(JSON.stringify(summary, null, 2));
process.exit(summary.ok ? 0 : 1);
