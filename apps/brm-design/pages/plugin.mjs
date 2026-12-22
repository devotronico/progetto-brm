/**
 * Serves and builds the pages of compose.mjs, which exist on disk only as pieces:
 * /<direction>/index.html, /<direction>/giocatori.html, /<direction>/avventura.html.
 */
import path from 'node:path';
import { composePage, DIRECTIONS, PAGES, ROOT } from './compose.mjs';

const ASSETS = path.resolve(ROOT, '../brm-web/src/assets');
const slashes = (file) => file.replaceAll('\\', '/');

/** Every page as [file relative to the app, direction, page]. */
const ALL = Object.keys(DIRECTIONS).flatMap((direction) =>
  Object.entries(PAGES).map(([page, file]) => [`${direction}/${file}`, direction, page]),
);

/** Inputs for the build, next to the shell's own index.html. */
export const pageInputs = Object.fromEntries(
  ALL.map(([file, direction, page]) => [`${direction}-${page}`, slashes(path.join(ROOT, file))]),
);

/** @returns {import('vite').Plugin} */
export function directionPages() {
  const byId = new Map(ALL.map(([file, ...names]) => [slashes(path.join(ROOT, file)), names]));
  return {
    name: 'brm-design:pages',
    enforce: 'pre',
    // ───────────── build: virtual .html files at the place they will have in dist/ ─────────────
    resolveId(id) {
      const file = slashes(id);
      return byId.has(file) ? file : null;
    },
    load(id) {
      const names = byId.get(slashes(id));
      if (!names) return null;
      return composePage(names[0], names[1], slashes(path.relative(path.dirname(id), ASSETS)));
    },
    // ───────────── dev server ─────────────
    configureServer(server) {
      const byUrl = new Map(ALL.map(([file, ...names]) => [`/${file}`, names]));
      server.middlewares.use(async (request, response, next) => {
        const pathname = (request.originalUrl ?? '/').split(/[?#]/)[0];
        const names = byUrl.get(pathname.endsWith('/') ? `${pathname}index.html` : pathname);
        if (!names) return next();
        try {
          const html = composePage(names[0], names[1], `/@fs/${slashes(ASSETS).replace(/^\//, '')}`);
          response.setHeader('Content-Type', 'text/html');
          response.end(await server.transformIndexHtml(pathname, html));
        } catch (error) {
          next(error);
        }
      });
      // The pieces are not modules of any page: a change reloads whatever is open.
      const pieces = [slashes(path.join(ROOT, 'src/pages')), slashes(path.join(ROOT, 'src/directions'))];
      server.watcher.on('change', (file) => {
        if (file.endsWith('.html') && pieces.some((folder) => slashes(file).startsWith(folder))) {
          server.ws.send({ type: 'full-reload' });
        }
      });
    },
  };
}
