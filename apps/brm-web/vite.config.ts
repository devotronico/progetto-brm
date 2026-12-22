import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Where the "Gioca nel browser" links lead when VITE_GAME_URL is not set: the game's dev server. */
const DEV_GAME_URL = 'http://localhost:3040/';

/**
 * Writes the address of the game into every `%GAME_URL%` of the pages, in the dev server
 * and in the build alike. The value comes from VITE_GAME_URL (environment or
 * .env files of this app, see .env.example); a value that is not an absolute URL stops
 * the build instead of producing broken links.
 */
function gameUrl(): Plugin {
  let url = DEV_GAME_URL;
  return {
    name: 'brm-web:game-url',
    configResolved(config) {
      const value: unknown = config.env.VITE_GAME_URL;
      if (typeof value !== 'string' || value.trim() === '') return;
      try {
        url = new URL(value.trim()).href;
      } catch {
        throw new Error(`VITE_GAME_URL is not an absolute URL: "${value}"`);
      }
    },
    // A function, so that "$&" and the like in the address are not replacement patterns;
    // escaped, because the address goes into an href attribute.
    transformIndexHtml: (html) =>
      html.replaceAll('%GAME_URL%', () => url.replaceAll('&', '&amp;').replaceAll('"', '&quot;')),
  };
}

export default defineConfig({
  // Relative base, like brm-game: the build also works from a sub-folder or a static host.
  base: './',
  plugins: [gameUrl()],
  build: {
    target: 'es2022',
    // Three pages: the home page, the players' page and the adventure page (relative to the app
    // folder, where Vite runs).
    rolldownOptions: {
      input: {
        main: 'index.html',
        giocatori: 'giocatori.html',
        avventura: 'avventura.html',
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
