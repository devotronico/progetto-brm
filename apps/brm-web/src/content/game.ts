/**
 * Facts about the game that the landing page draws or simulates. They are copied
 * from brm-game, never imported: the two apps share no code. Sources, relative to
 * apps/brm-game/src:
 *
 *   RULES, LOOT     config.ts (SIM, LOOT)
 *   PICKUPS         app/strings.ts (T.pickups), app/ui/icons.ts (PICKUP_COLORS)
 *   SEATS           contracts.ts (SLOT_LOOKS)
 *   ARENAS          sim/arenas.ts (ARENAS: id, theme, size, layout)
 *
 * When the game changes one of them, change it here too (apps/brm-web/PRD.md §5).
 * Names and descriptions of the arenas are written in index.html.
 */

/** Simulation ticks per second, as in the game. */
export const TICK_RATE = 60;

/** The rules of a charge's life, in ticks (config.ts → SIM). */
export const RULES = {
  /** From placement to detonation (2.4 s). */
  fuseTicks: 144,
  /** How long a flame stays on a cell, and how long a crate burns (0.5 s). */
  flameTicks: 30,
  /** A charge reached by a flame goes off this many ticks later. */
  chainTicks: 5,
  /** Cells reached in each direction by a blast at the start of a round. */
  range: 2,
  /** Grace period between "at most one automaton left" and the end of the round (1.5 s). */
  roundEndTicks: 90,
  /** Walking speed with no «Molla carica», in cells per second, and what each one adds. */
  baseSpeed: 3.6,
  speedStep: 0.4,
  maxSpeedLevel: 5,
  /** Charges an automaton may have on the field at once, at the start and at most. */
  startBombs: 1,
  maxBombs: 8,
  /** Most cells a blast can reach with «Polvere extra». */
  maxRange: 9,
  /** Invulnerability after a «Scudo di latta» absorbs a blast (1.2 s). */
  shieldInvulnTicks: 72,
} as const;

export const PICKUP_KINDS = ['bomb', 'range', 'speed', 'kick', 'pierce', 'shield'] as const;
export type PickupKind = (typeof PICKUP_KINDS)[number];

/** Share of crates hiding a pickup, and how often each kind appears among them (config.ts → LOOT). */
export const LOOT: { readonly crateShare: number; readonly weights: Readonly<Record<PickupKind, number>> } = {
  crateShare: 0.42,
  weights: { bomb: 30, range: 30, speed: 18, kick: 8, pierce: 6, shield: 8 },
};

export interface PickupInfo {
  readonly name: string;
  readonly effect: string;
  /** Signature colour of the token. */
  readonly color: string;
}

export const PICKUPS: Readonly<Record<PickupKind, PickupInfo>> = {
  bomb: { name: 'Mortaretto in più', effect: 'Un mortaretto in più da piazzare.', color: '#ff5a3c' },
  range: { name: 'Polvere extra', effect: 'Lo scoppio arriva più lontano.', color: '#ffb81f' },
  speed: { name: 'Molla carica', effect: 'Ti muovi più in fretta.', color: '#35b8f2' },
  kick: { name: 'Calcione', effect: 'Cammina contro un mortaretto per farlo scivolare via.', color: '#55c768' },
  pierce: { name: 'Punta di ferro', effect: 'Lo scoppio attraversa le casse.', color: '#b678f0' },
  shield: { name: 'Scudo di latta', effect: 'Assorbe uno scoppio.', color: '#8fa3c4' },
};

export interface SeatLook {
  /** Italian colour name, as the game shows it ("Rosso"). */
  readonly name: string;
  readonly color: string;
  readonly dark: string;
  readonly light: string;
}

/** The four seats; the same colours identify a player everywhere in the game. */
export const SEATS: readonly SeatLook[] = [
  { name: 'Rosso', color: '#f0503c', dark: '#8f2415', light: '#ffb3a6' },
  { name: 'Blu', color: '#3d8bff', dark: '#173f8f', light: '#b5d4ff' },
  { name: 'Giallo', color: '#ffc531', dark: '#96690a', light: '#ffe9a8' },
  { name: 'Verde', color: '#3ecf7a', dark: '#12703a', light: '#b6f2cf' },
];

export type ThemeId = 'piazza' | 'giardino' | 'molo' | 'tetti';

export interface ArenaPlan {
  readonly id: string;
  readonly theme: ThemeId;
  readonly cols: number;
  readonly rows: number;
  /**
   * The game's layout notation: '#' wall, '.' floor that may get a crate,
   * '-' floor that stays free, '+' floor that always starts with a crate,
   * '1'…'4' the spawn points.
   */
  readonly layout: readonly string[];
}

export const ARENAS: readonly ArenaPlan[] = [
  {
    id: 'piazza-grande',
    theme: 'piazza',
    cols: 15,
    rows: 13,
    layout: [
      '###############',
      '#1-.........-3#',
      '#-#.#.###.#.#-#',
      '#.............#',
      '#.##.#...#.##.#',
      '#....#.#.#....#',
      '#.#.........#.#',
      '#....#.#.#....#',
      '#.##.#...#.##.#',
      '#.............#',
      '#-#.#.###.#.#-#',
      '#4-.........-2#',
      '###############',
    ],
  },
  {
    id: 'orto-stretto',
    theme: 'giardino',
    cols: 13,
    rows: 11,
    layout: [
      '#############',
      '#1-.......-3#',
      '#-#.#...#.#-#',
      '#...#.#.#...#',
      '#.#.......#.#',
      '#...##.##...#',
      '#.#.......#.#',
      '#...#.#.#...#',
      '#-#.#...#.#-#',
      '#4-.......-2#',
      '#############',
    ],
  },
  {
    id: 'molo-lungo',
    theme: 'molo',
    cols: 17,
    rows: 13,
    layout: [
      '#################',
      '#1-...........-3#',
      '#-##.#..#..#.##-#',
      '#...............#',
      '#.#.###.#.###.#.#',
      '#.....#...#.....#',
      '#.##.........##.#',
      '#.....#...#.....#',
      '#.#.###.#.###.#.#',
      '#...............#',
      '#-##.#..#..#.##-#',
      '#4-...........-2#',
      '#################',
    ],
  },
  {
    id: 'fontana-vecchia',
    theme: 'piazza',
    cols: 15,
    rows: 13,
    layout: [
      '###############',
      '#1-.........-3#',
      '#-#..#...#..#-#',
      '#..#.......#..#',
      '#...###.###...#',
      '#.#.#.....#.#.#',
      '#......#......#',
      '#.#.#.....#.#.#',
      '#...###.###...#',
      '#..#.......#..#',
      '#-#..#...#..#-#',
      '#4-.........-2#',
      '###############',
    ],
  },
  {
    id: 'tetti-e-comignoli',
    theme: 'tetti',
    cols: 15,
    rows: 11,
    layout: [
      '###############',
      '#1-.........-3#',
      '#-##.#.#.#.##-#',
      '#....#...#....#',
      '#.##...#...##.#',
      '#.#..#...#..#.#',
      '#.##...#...##.#',
      '#....#...#....#',
      '#-##.#.#.#.##-#',
      '#4-.........-2#',
      '###############',
    ],
  },
  {
    id: 'parco-delle-lucciole',
    theme: 'giardino',
    cols: 17,
    rows: 13,
    layout: [
      '#################',
      '#1-...........-3#',
      '#-.###.###.###.-#',
      '#...............#',
      '#.#..#.....#..#.#',
      '#.#..#.#.#.#..#.#',
      '#...............#',
      '#.#..#.#.#.#..#.#',
      '#.#..#.....#..#.#',
      '#...............#',
      '#-.###.###.###.-#',
      '#4-...........-2#',
      '#################',
    ],
  },
];

export function findArena(id: string): ArenaPlan | undefined {
  return ARENAS.find((arena) => arena.id === id);
}
