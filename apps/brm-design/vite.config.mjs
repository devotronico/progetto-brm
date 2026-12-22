import { defineConfig } from 'vitest/config';
import { directionPages, pageInputs } from './pages/plugin.mjs';

export default defineConfig({
  // Relative base, like the other apps: the build also works from a sub-folder.
  base: './',
  plugins: [directionPages()],
  build: {
    target: 'es2022',
    // The shell with the previews, then three pages for each of the four directions.
    rolldownOptions: { input: { anteprime: 'index.html', ...pageInputs } },
  },
  test: {
    include: ['tests/**/*.test.mjs'],
    environment: 'node',
  },
});
