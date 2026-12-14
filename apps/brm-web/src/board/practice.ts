/**
 * The field of the landing page: 11 × 11 cells with the game's notation (see
 * ArenaPlan.layout) plus two marks of the practice field: '*' a charge waiting for its
 * fuse, a lowercase letter a crate hiding that pickup (sim.ts, LOOT_MARKS).
 *
 * The first move is prepared: the charge in the middle has crates on three sides, one of
 * them hiding a pickup, and an open lane downwards, so one tap shows the reach of the
 * blast, crates catching fire and a pickup coming out.
 */
export const PRACTICE_LAYOUT: readonly string[] = [
  '###########',
  '#1-.....-3#',
  '#-#.#.#.#-#',
  '#....r....#',
  '#.#.#-#.#.#',
  '#...+*+...#',
  '#.#.#-#.#.#',
  '#....-....#',
  '#-#.#.#.#-#',
  '#4-.....-2#',
  '###########',
];

/** Lighter than the game's arenas (0.68–0.76): a small field needs room to try things. */
export const PRACTICE_DENSITY = 0.5;

/** Seed of the first round; every new round uses the next one, so the crates move. */
export const FIRST_SEED = 7;
