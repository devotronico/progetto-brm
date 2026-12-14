import type { HttpServer, Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

type RelayModule = typeof import('./server/attach');

/**
 * The relay of online play (server/attach.ts) on the dev server and on the preview,
 * on the game's own port. Node loads it by itself, through server/hooks.mjs, rather
 * than inside the bundle of this config.
 */
function relayPlugin(): Plugin {
  const fromHere = (path: string): string => new URL(path, import.meta.url).href;
  async function attach(httpServer: HttpServer, report: (message: string) => void): Promise<void> {
    try {
      await import(/* @vite-ignore */ fromHere('./server/hooks.mjs'));
      const { attachRelay } = (await import(/* @vite-ignore */ fromHere('./server/attach.ts'))) as RelayModule;
      attachRelay(httpServer);
    } catch (error) {
      report(`[brm-game] online play unavailable, the relay did not start: ${String(error)}`);
    }
  }
  return {
    name: 'brm-game:relay',
    async configureServer(server) {
      // No HTTP server of its own in middleware mode (Vitest): nothing to attach to.
      if (server.httpServer !== null) await attach(server.httpServer, (message) => server.config.logger.error(message));
    },
    async configurePreviewServer(server) {
      await attach(server.httpServer, (message) => server.config.logger.error(message));
    },
  };
}

export default defineConfig({
  // Relative base so the production build also works from a sub-folder or a static host.
  base: './',
  plugins: [relayPlugin()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
