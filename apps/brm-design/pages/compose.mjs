/**
 * The pages of every design direction, composed from two sources:
 *
 *   src/pages/<page>.html                          the text and structure of brm-web's three
 *                                                  pages, frozen before the redesign, with their
 *                                                  replaceable parts between comments:
 *                                                  <!-- parte:NAME --> … <!-- fine:NAME -->
 *   src/directions/<direction>/parti/<page>.<part>.html
 *   src/directions/<direction>/parti/<part>.html   what a direction puts in place of a part, on
 *                                                  one page or on all of them (page first)
 *
 * Everything else a direction changes is style and script: its entry for a page is
 * src/directions/<direction>/<page>.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The published game: the previews' «Gioca nel browser» opens the real thing. */
const GAME_URL = 'https://brm-game.vercel.app/';

/** Pages of brm-web, by the name of their source, with the file they are served as. */
export const PAGES = { home: 'index.html', giocatori: 'giocatori.html', avventura: 'avventura.html' };

/** Directions, in the order of the previews, with what the browser is told about their colours. */
export const DIRECTIONS = {
  attuale: { themeColor: '#141b3a', scheme: 'dark' },
  manifesto: { themeColor: '#1a1580', scheme: 'light' },
  luminarie: { themeColor: '#1b0d5e', scheme: 'dark' },
  arena: { themeColor: '#cfc6ee', scheme: 'light' },
};

const PART = /<!-- parte:([a-z-]+) -->([\s\S]*?)<!-- fine:\1 -->/g;

function readIfThere(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

/**
 * The HTML of one page of one direction.
 *
 * @param {keyof typeof DIRECTIONS} direction
 * @param {keyof typeof PAGES} page
 * @param {string} assets where the pictures of brm-web are, as the page can reach them
 */
export function composePage(direction, page, assets) {
  const base = fs.readFileSync(path.join(ROOT, 'src/pages', `${page}.html`), 'utf8');
  const parts = path.join(ROOT, 'src/directions', direction, 'parti');
  return base
    .replace(PART, (_, name, original) => {
      const own =
        readIfThere(path.join(parts, `${page}.${name}.html`)) ?? readIfThere(path.join(parts, `${name}.html`));
      return (own ?? original).trim();
    })
    .replace(/(<meta name="theme-color" content=")[^"]*/, (_, start) => start + DIRECTIONS[direction].themeColor)
    .replace(/(<meta name="color-scheme" content=")[^"]*/, (_, start) => start + DIRECTIONS[direction].scheme)
    .replace('</title>', '</title>\n    <meta name="robots" content="noindex" />')
    .replace('<html ', `<html data-direzione="${direction}" `)
    .replace('%INGRESSO%', `/src/directions/${direction}/${page}.ts`)
    .replaceAll('./src/assets/', `${assets}/`)
    .replaceAll('href="%GAME_URL%"', `href="${GAME_URL}" target="_blank" rel="noopener"`)
    .replaceAll('%GAME_URL%', GAME_URL);
}
