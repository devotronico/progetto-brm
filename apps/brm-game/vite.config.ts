import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the production build also works from a sub-folder or a static host.
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
