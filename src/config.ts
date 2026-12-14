/**
 * Tuning constants shared by the whole game.
 *
 * The simulation is deterministic and only ever advances in whole ticks, so every
 * duration that the rules depend on is expressed in ticks (integers), never in
 * floating-point seconds.
 */

/** Simulation ticks per second. */
export const TICK_RATE = 60;
/** Length of one simulation tick in seconds. */
export const DT = 1 / TICK_RATE;

export const secondsToTicks = (seconds: number): number => Math.round(seconds * TICK_RATE);
export const ticksToSeconds = (ticks: number): number => ticks / TICK_RATE;

export const SIM = {
  /** Ticks between placing a charge and its detonation (2.4 s). */
  bombFuseTicks: 144,
  /** Ticks a flame stays on a cell — and stays lethal (0.5 s). */
  flameTicks: 30,
  /** A charge touched by a flame detonates exactly this many ticks after the flame appeared. */
  chainTicks: 5,

  /** Walking speed at speed level 0, in tiles per second. */
  baseSpeed: 3.6,
  /** Extra tiles per second for each speed level. */
  speedStep: 0.4,
  maxSpeedLevel: 5,

  startBombs: 1,
  maxBombs: 8,
  startRange: 2,
  maxRange: 9,

  /** Speed of a kicked charge, in tiles per second. */
  bombSlideSpeed: 7.5,

  /** Invulnerability granted when a shield absorbs a blast (1.2 s). */
  shieldInvulnTicks: 72,

  /** Grace period between "at most one player left" and the end of the round (1.5 s). */
  roundEndTicks: 90,

  /** Sudden death: a new ring starts flashing every 8 s … */
  ringIntervalTicks: 480,
  /** … and collapses 3 s after its warning started. */
  ringWarningTicks: 180,
  /** The collapse stops when the shorter side of the surviving area would drop below this. */
  minSafeSize: 3,
  /** After the last ring has had its turn, the round is declared a draw after 20 s. */
  standoffTicks: 1200,
} as const;

/** Pickup kinds, in a stable order (used for loot tables and UI legends). */
export const PICKUP_KINDS = ['bomb', 'range', 'speed', 'kick', 'pierce', 'shield'] as const;
export type PickupKind = (typeof PICKUP_KINDS)[number];

export const LOOT = {
  /** Share of the crates that hide a pickup. */
  crateShare: 0.42,
  /** Relative frequency of each pickup kind among the hidden pickups. */
  weights: { bomb: 30, range: 30, speed: 18, kick: 8, pierce: 6, shield: 8 } as Readonly<Record<PickupKind, number>>,
} as const;

/** Match option defaults and the values offered in the lobby. */
export const MATCH_DEFAULTS = {
  roundsToWin: 3,
  roundsToWinOptions: [1, 2, 3, 4, 5],
  roundSeconds: 120,
  /** 0 means "no time limit" (the arena never collapses). */
  roundSecondsOptions: [60, 90, 120, 180, 0],
} as const;
