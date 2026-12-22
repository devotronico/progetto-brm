/**
 * The letters of the lamps: a monoline alphabet drawn for this page, with the volutes and the
 * soft joints of the carpenters who build the luminarie. Only the letters the pages need.
 * Each letter is a set of strokes in a box 100 high (y grows downwards) and `w` wide.
 */
export interface Letter {
  readonly w: number;
  readonly strokes: readonly string[];
}

export const LETTERS: Readonly<Record<string, Letter>> = {
  A: { w: 84, strokes: ['M2 100L34 12C37 2 47 2 50 12L82 100', 'M17 66C28 54 38 78 50 66C56 60 62 61 67 66'] },
  C: {
    w: 78,
    strokes: ['M54 30C58 41 77 36 74 20C71 6 56 0 42 0C16 0 4 22 4 50C4 78 16 100 42 100C56 100 69 92 74 78'],
  },
  E: {
    w: 72,
    strokes: [
      'M52 24C58 32 70 26 67 14C64 4 54 0 44 0H24C10 0 4 8 4 20V80C4 92 10 100 24 100H48C58 100 66 95 69 85',
      'M4 50H50',
    ],
  },
  G: {
    w: 82,
    strokes: ['M54 30C58 41 77 36 74 20C71 6 56 0 42 0C16 0 4 22 4 50C4 78 16 100 42 100C62 100 76 88 77 68V56H50'],
  },
  I: { w: 22, strokes: ['M11 0V100'] },
  M: { w: 96, strokes: ['M5 100V16C5 0 21 -2 26 12L48 70L70 12C75 -2 91 0 91 16V100'] },
  N: { w: 86, strokes: ['M5 100V15C5 -1 19 -3 25 9L61 91C67 103 81 101 81 85V0'] },
  O: { w: 86, strokes: ['M43 0C17 0 4 22 4 50C4 78 17 100 43 100C69 100 82 78 82 50C82 22 69 0 43 0Z'] },
  R: {
    w: 84,
    strokes: ['M5 100V0H36C58 0 70 10 70 27C70 44 58 54 36 54H5', 'M38 54C58 60 54 100 74 100C83 100 86 90 78 87'],
  },
  T: { w: 80, strokes: ['M4 20C-2 8 8 0 18 0H62C72 0 82 8 76 20', 'M40 0V100'] },
  U: { w: 82, strokes: ['M4 0V62C4 86 18 100 41 100C64 100 78 86 78 62V0'] },
  V: { w: 84, strokes: ['M2 0L34 88C37 98 47 98 50 88L82 0'] },
};

/** Space between two letters, in the units of the box. */
export const TRACKING = 20;

export function wordWidth(word: string): number {
  return [...word].reduce((sum, mark) => sum + (LETTERS[mark]?.w ?? 0) + TRACKING, -TRACKING);
}
