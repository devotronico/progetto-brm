/** The letters of the pages' names, one character per crate. A new name may need new ones. */
export const LETTERS: Readonly<Record<string, readonly string[]>> = {
  A: ['####', '#..#', '####', '#..#', '#..#'],
  C: ['####', '#...', '#...', '#...', '####'],
  E: ['###', '#..', '##.', '#..', '###'],
  G: ['####', '#...', '#.##', '#..#', '####'],
  I: ['#', '#', '#', '#', '#'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  O: ['####', '#..#', '#..#', '#..#', '####'],
  R: ['####', '#..#', '###.', '#..#', '#..#'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#..#', '#..#', '#..#', '#..#', '####'],
  V: ['#...#', '#...#', '#...#', '.#.#.', '..#..'],
};
/** Rows of a letter. */
export const HIGH = 5;

/** How many columns a word takes. */
export const measure = (word: string): number =>
  [...word].reduce((sum, mark) => sum + (LETTERS[mark]?.[0]?.length ?? 0) + 1, -1);
