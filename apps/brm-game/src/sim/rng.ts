/**
 * Tiny seedable PRNG (mulberry32). The state is a single uint32 kept in a plain
 * object field so it can live inside the JSON-serialisable game state.
 */

export interface RngHolder {
  rng: number;
}

/** Turns any number into a valid initial PRNG state. */
export function seedRng(seed: number): number {
  return (Math.floor(Number.isFinite(seed) ? seed : 0) ^ 0x9e3779b9) >>> 0;
}

/** Advances the generator and returns a float in [0, 1). */
export function nextRandom(holder: RngHolder): number {
  holder.rng = (holder.rng + 0x6d2b79f5) >>> 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Integer in [0, n). */
export function randomInt(holder: RngHolder, n: number): number {
  return Math.floor(nextRandom(holder) * n);
}

/** In-place Fisher–Yates shuffle; returns the same array. */
export function shuffle<T>(holder: RngHolder, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(holder, i + 1);
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}
