import type { GameRenderer, RendererOptions } from '../contracts';
import { StageRenderer } from './renderer';

/**
 * Creates the three.js renderer inside `container` (see GameRenderer in contracts.ts).
 * Throws an Error with an Italian message when WebGL 2 is not available.
 */
export function createRenderer(container: HTMLElement, options?: RendererOptions): GameRenderer {
  return new StageRenderer(container, options ?? {});
}
