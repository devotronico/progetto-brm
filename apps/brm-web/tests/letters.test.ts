import { describe, expect, it } from 'vitest';
import adventure from '../avventura.html?raw';
import players from '../giocatori.html?raw';
import home from '../index.html?raw';
import { HIGH, LETTERS, measure } from '../src/hero/letters';

/** The narrowest window the pages are made for, in CSS px, and the smallest crate of NameBoard. */
const NARROWEST = 320;
const CRATE = 12;

const PAGES = { home, players, adventure };
const attribute = (html: string, name: string): string | undefined => new RegExp(`${name}="([^"]+)"`).exec(html)?.[1];

describe('the letters of the names', () => {
  it.each(Object.entries(LETTERS))('%s is a grid of crates', (_, rows) => {
    expect(rows).toHaveLength(HIGH);
    expect(new Set(rows.map((row) => row.length)).size).toBe(1);
    expect(rows.join('')).toMatch(/^[#.]+$/);
  });

  it('measures a word with one free column between its letters', () => {
    expect(measure('I')).toBe(1);
    expect(measure('CIA')).toBe(4 + 1 + 1 + 1 + 4);
  });
});

describe.each(Object.entries(PAGES))('the name of the page «%s»', (_, html) => {
  const wide = attribute(html, 'data-board') ?? '';
  const narrow = attribute(html, 'data-board-narrow') ?? wide;
  const title = /<h1 class="logo">([^<]+)<\/h1>/.exec(html)?.[1] ?? '';

  it('is the title of the page, whatever the lines it is split in', () => {
    const plain = (text: string): string => text.replaceAll(' ', '').toUpperCase();
    expect(title).not.toBe('');
    expect(plain(wide)).toBe(plain(title));
    expect(plain(narrow)).toBe(plain(title));
  });

  it('has a drawing for every letter', () => {
    for (const mark of wide.replaceAll(' ', '')) expect(LETTERS, mark).toHaveProperty(mark);
  });

  it('fits the narrowest window with readable crates', () => {
    // A free column on each side.
    const columns = Math.ceil(NARROWEST / CRATE);
    for (const line of narrow.split(' ')) expect(measure(line) + 2).toBeLessThanOrEqual(columns);
  });
});
