import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { composePage, DIRECTIONS, PAGES, ROOT } from '../pages/compose.mjs';

const ASSETS = 'assets';
const directions = Object.keys(DIRECTIONS);
const pages = Object.keys(PAGES);
const all = directions.flatMap((direction) => pages.map((page) => [direction, page]));

const ids = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((found) => found[1]);
const links = (html) => [...html.matchAll(/<a\s[^>]*?href="([^"]+)"/g)].map((found) => found[1]);
const compose = (direction, page) => composePage(direction, page, ASSETS);

describe.each(all)('direzione %s, pagina %s', (direction, page) => {
  const html = compose(direction, page);

  it('has no markers or placeholders left', () => {
    expect(html).not.toMatch(/<!-- (parte|fine):/);
    expect(html).not.toMatch(/%[A-Z_]+%/);
  });

  it('is marked with its direction and kept out of search engines', () => {
    expect(html).toContain(`data-direzione="${direction}"`);
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain(`content="${DIRECTIONS[direction].themeColor}"`);
  });

  it('has one h1 and no repeated id', () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    const found = ids(html);
    expect(new Set(found).size).toBe(found.length);
  });

  it('keeps every id and every destination of the current page', () => {
    const current = compose('attuale', page);
    expect(new Set(ids(html))).toEqual(new Set(ids(current)));
    expect(new Set(links(html))).toEqual(new Set(links(current)));
  });

  it('links only to sections and pages that exist', () => {
    for (const link of links(html)) {
      if (link.startsWith('https://')) continue;
      const [file, anchor] = link.replace(/^\.\//, '').split('#');
      const target =
        file === '' && link.startsWith('#') ? page : pages.find((name) => PAGES[name] === (file || 'index.html'));
      expect(target, link).toBeDefined();
      if (anchor) expect(ids(compose(direction, target)), link).toContain(anchor);
    }
  });

  it('uses only pictures and scripts that exist', () => {
    const sources = [...html.matchAll(/\s(?:src|srcset)="([^"]+)"/g)].map((found) => found[1]);
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) {
      const file = source.startsWith(`${ASSETS}/`)
        ? path.join(ROOT, '../brm-web/src', source)
        : path.join(ROOT, source);
      expect(fs.existsSync(file), source).toBe(true);
    }
  });
});
