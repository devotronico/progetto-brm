/**
 * Starts the game's own server (main.ts) with plain Node, which runs its
 * TypeScript through hooks.mjs.
 */
import './hooks.mjs';

await import('./main.ts');
