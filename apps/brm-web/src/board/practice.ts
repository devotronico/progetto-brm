/**
 * The field of the landing page: 11 × 11 cells with the game's notation (see
 * ArenaPlan.layout) plus the crate marks of the practice field (a lowercase letter is a
 * crate hiding that pickup, sim.ts LOOT_MARKS).
 *
 * The visitor drives Rosso, top left; the computer drives Blu, Giallo and Verde in the
 * other corners. A crate in the middle hides «Polvere extra», worth the walk.
 */
export const PRACTICE_LAYOUT: readonly string[] = [
  '###########',
  '#1-.....-3#',
  '#-#.#.#.#-#',
  '#.........#',
  '#.#.#.#.#.#',
  '#....r....#',
  '#.#.#.#.#.#',
  '#.........#',
  '#-#.#.#.#-#',
  '#4-.....-2#',
  '###########',
];

/** Lighter than the game's arenas (0.68–0.76): a small field needs room to move. */
export const PRACTICE_DENSITY = 0.5;

/** Seed of the first round; every new round uses the next one, so the crates move. */
export const FIRST_SEED = 7;

/** The seat the visitor drives: Rosso, as G1 in the game. */
export const PLAYER_SEAT = 0;
