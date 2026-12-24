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

/** Pickup kinds, in a stable order (used for loot tables and UI legends): what crates hide and custom maps place. */
export const PICKUP_KINDS = ['bomb', 'range', 'speed', 'kick', 'pierce', 'shield'] as const;
export type PickupKind = (typeof PICKUP_KINDS)[number];
/** Every kind that can lie on the floor: in the adventure also the key a dead automaton leaves, which winds it up again. */
export type FloorPickupKind = PickupKind | 'revive';

/** Enemy kinds, in a stable order (the map editor palette, the stored maps). */
export const ENEMY_KINDS = [
  'zombie',
  'ghost',
  'pulcinella',
  'slime',
  'snowman',
  'mole',
  'mummy',
  'alien',
  'vampire',
  'robot',
] as const;
export type EnemyKind = (typeof ENEMY_KINDS)[number];

/** The enemies that custom maps place: creatures with a very simple mind of their own. */
export const ENEMY = {
  zombie: {
    /** Tiles per second while it wanders. */
    speed: 1.3,
    /** Tiles per second while it chases a player it has seen: faster, still slower than a player. */
    chaseSpeed: 2.5,
    /** How many cells far it sees, in a straight line ahead and to its sides. */
    sight: 6,
  },
  ghost: {
    /** Tiles per second while it wanders. */
    speed: 1.3,
    /** Tiles per second while it chases a player it has seen. */
    chaseSpeed: 2.4,
    /** How many cells far it sees automata and charges, ahead and to its sides. */
    sight: 5,
    /**
     * Ticks it stays see-through once it has seen an automaton or a charge (5 s):
     * it walks through charges and crates, and nothing burns it.
     */
    fadeTicks: 300,
    /** Times it can turn see-through in its whole life: a ghost brought back to life does not get them back. */
    fades: 1,
    /** With nobody in sight it goes for the soul of another ghost at most this many steps away. */
    soulSense: 6,
  },
  snowman: {
    /** Tiles per second: it wanders and never chases, it throws snowballs. The slowest of all. */
    speed: 1.2,
    /** How many cells far it sees, ahead and to its sides. */
    sight: 6,
    /** Ticks it stands still winding up, its arm raised, before the throw (0.4 s). */
    aimTicks: 24,
    /** Ticks between the start of one throw and the next (3 s). */
    reloadTicks: 180,
    /** Tiles per second of its snowballs: faster than any automaton but one with every speed pickup. */
    snowballSpeed: 5.5,
    /** Ticks an automaton hit by a snowball stays frozen: it neither moves nor lays charges (1.5 s). */
    freezeTicks: 90,
    /** Ticks after the thaw in which no snowball freezes it again (1.5 s). */
    warmTicks: 90,
  },
  mole: {
    /** Tiles per second above ground: blind, it wanders and never chases. */
    speed: 1.3,
    /** It digs itself in when it can come out by an automaton at most this many steps away, under crates and charges. */
    sense: 12,
    /** Ticks it stands still digging, still in the open, before it is under the ground (0.5 s). */
    digTicks: 30,
    /** Tiles per second under the ground: a little slower than an automaton with no speed pickup, but straight under the crates. */
    underSpeed: 3,
    /** Ticks it looks for a place by the nearest automaton, under the ground, before it settles for the nearest free cell (5 s). */
    underTicks: 300,
    /** Ticks the mound trembles over it before it comes out (1 s): the warning. */
    moundTicks: 60,
    /** Ticks before it can dig again, counted from when it came out, or into being (5 s). */
    powerTicks: 300,
  },
  mummy: {
    /** Tiles per second while it wanders. */
    speed: 1.3,
    /** Tiles per second while it chases a player it has seen. */
    chaseSpeed: 2.4,
    /** How many cells far it sees, ahead and to its sides, like a zombie. */
    sight: 6,
    /** It shelters under its pyramid when a blast would reach it within this many ticks (1 s). */
    shelterLeadTicks: 60,
    /** Ticks before the pyramid can be raised again, counted from when it was raised (15 s). */
    powerTicks: 900,
  },
  alien: {
    /** Tiles per second: it wanders and never chases, it shoots. */
    speed: 1.5,
    /** How many cells far it sees and its laser reaches, ahead and to its sides. */
    sight: 6,
    /** Ticks it stands still aiming, its warning beam on, before the shot (0.5 s). */
    aimTicks: 30,
    /** Ticks between the start of one aim and the next: one shot every 2 s at most. */
    reloadTicks: 120,
    /** It teleports away when a blast would reach it within this many ticks (1 s), like the mummy's pyramid. */
    dodgeLeadTicks: 60,
    /** Ticks before it can teleport again, counted from the jump (15 s). */
    powerTicks: 900,
  },
  vampire: {
    /** Tiles per second while it wanders. */
    speed: 1.3,
    /** Tiles per second while it chases a player it has seen. */
    chaseSpeed: 2.4,
    /** Tiles per second as mist, all the time: a little slower than the vampire in the chase. */
    mistSpeed: 2,
    /** How many cells far it sees, ahead and to its sides, as a bat too. */
    sight: 6,
    /** It turns into mist with a charge at most this many steps away (cells along the grid, walls or not). */
    mistSense: 2,
    /** Ticks it stays mist (5 s): nothing burns it, and it follows the nearest automaton even out of sight. */
    mistTicks: 300,
    /** Ticks before it can turn into mist again, counted from when it did (15 s). */
    powerTicks: 900,
    /** Times a blast turns it into a bat instead of killing it, in its whole life. */
    bats: 1,
    /** Tiles per second of the bat while it wanders. */
    batSpeed: 1.8,
    /** Tiles per second of the bat after an automaton it has seen: the fastest of the enemies on foot or wing, still slower than an automaton. */
    batChaseSpeed: 2.8,
    /** Invulnerability of an automaton the bat has just drained, with the vampire right on top of it (1.2 s). */
    drainGuardTicks: SIM.shieldInvulnTicks,
  },
  robot: {
    /** Tiles per second: it wanders and never chases, it shoots. */
    speed: 1.5,
    /** How many cells far it sees, ahead and to its sides. */
    sight: 6,
    /** It shoots only at an automaton at least this many cells away: closer, its own missile would get it. */
    minRange: 3,
    /** Ticks between two missiles (3 s). */
    reloadTicks: 180,
    /** Tiles per second of its missiles: faster than any automaton. */
    missileSpeed: 6,
    /** Reach of a missile's blast: a charge as laid at the start of the round. */
    missileRange: SIM.startRange,
    /** Reach of the blast of the mine it leaves when it dies: as far as gunpowder gets. */
    mineRange: SIM.maxRange,
    /**
     * Radius of the circle of its mine, in tiles from the centre of its cell: it
     * covers the eight cells around. An automaton that comes into it sets it off.
     */
    mineRadius: 1.5,
  },
  pulcinella: {
    /** Tiles per second while it follows the nearest automaton, wherever it is: it always knows the way. */
    speed: 1.3,
    /** Tiles per second once it sees one close by: it runs after it, still slower than an automaton. */
    chaseSpeed: 2.4,
    /** How many cells far it sees, ahead and to its sides. */
    sight: 5,
    /** It raises a crate when a blast would reach it within this many ticks (1 s), like the mummy's pyramid. */
    guardLeadTicks: 60,
    /**
     * … from a charge at most this many cells away along its row or its column. The
     * crate goes on the cell next to it, towards the charge: a charge right beside
     * it gets it all the same.
     */
    guardReach: 4,
    /** Crates it can raise in its whole life. */
    crates: 1,
    /** Reach of the blast of the firecracker it leaves when it dies: as far as gunpowder gets. */
    firecrackerRange: SIM.maxRange,
  },
  slime: {
    /** Tiles per second, whole or split: it never hurries. */
    speed: 1.3,
  },
  /** An enemy and a player touch when they are closer than this along both axes (tile units). */
  reach: 0.6,
  /**
   * Ticks after which the acid puddle left by a zombie spreads, once, onto the four
   * cells around it (10 s). Acid never dries: it stays until a blast wipes it.
   */
  acidSpreadTicks: 600,
  /**
   * Ticks a player who steps into acid stays a zombie before the acid finishes it
   * off (10 s): it cannot lay charges, the zombies leave it alone and, in a battle,
   * its touch takes out the other automata. A pickup, or the touch of another
   * zombie, makes it itself again.
   */
  zombifyTicks: 600,
  /** Invulnerability of a zombie player cured by the touch of another zombie, so that a zombie does not bite it at once (1.2 s). */
  cureInvulnTicks: SIM.shieldInvulnTicks,
  /**
   * Ticks a slime that has just split, or a vampire that has just turned into a
   * bat, is not hurt by flames: as long as the flames of the blast that did it
   * (SIM.flameTicks), so that it gets away from it.
   */
  splitGuardTicks: 30,
  /** A player on a slime puddle walks at this share of its speed. */
  gooSlow: 0.5,
  /** Ticks after which the hole left by a mole closes up (10 s); a blast makes it cave in before then. */
  holeTicks: 600,
  /** Tiles per second of a player sliding from the ice a snowman left: faster than it can run, a little slower than a kicked charge. */
  iceSlideSpeed: 7,
  /**
   * Ticks after which a whole slime rises out of the puddle a slime left (10 s),
   * as soon as its cell is free; the puddle is gone. A blast wipes it before then.
   */
  gooRiseTicks: 600,
  /**
   * Outside the adventure no slime rises out of a puddle and no ghost comes back to
   * life while the map holds this much (enemyLoad, a whole slime counting for two):
   * twelve whole slimes, as many enemies as a custom map can place. In the adventure
   * the limit is ADVENTURE.maxEnemies.
   */
  maxLoad: 24,
  /** No enemy may start closer than this many steps (walking over floor and crates) to a spawn point. */
  spawnDistance: 4,
} as const;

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

// ───────────────────────────── adventure ─────────────────────────────

/** The traps of the adventure, one kind per world (see ADVENTURE in sim/types.ts). */
export const TRAP_KINDS = [
  'hands',
  'chandelier',
  'rocket',
  'fire',
  'avalanche',
  'cart',
  'sand',
  'beam',
  'lance',
  'laser',
] as const;
export type TrapKind = (typeof TRAP_KINDS)[number];

/** Traps that strike a line of cells from a wall; the others strike their own floor cell. */
export const LINE_TRAPS: readonly TrapKind[] = ['rocket', 'fire', 'avalanche', 'cart', 'lance', 'laser'];

/**
 * The cycle of every trap, in ticks: quiet (`idle`), warning (`warn`, it shows
 * where it will strike) and striking (`active`, lethal to the players on its cells).
 */
export const TRAP: Readonly<Record<TrapKind, { idle: number; warn: number; active: number }>> = {
  /** Cimitero: hands that burst out of a grave. */
  hands: { idle: 150, warn: 60, active: 50 },
  /** Villa: a chandelier that comes down with a crash, then gets hauled up again. */
  chandelier: { idle: 160, warn: 70, active: 45 },
  /** Napoli: a New Year's rocket shot from a launcher in a wall, its sparks raining down the line. */
  rocket: { idle: 165, warn: 60, active: 40 },
  /** Fiaba: a stone dragon that breathes fire from a wall. */
  fire: { idle: 180, warn: 60, active: 45 },
  /** Montagna: the snow piled up on a wall comes down and rolls along the line. */
  avalanche: { idle: 170, warn: 70, active: 45 },
  /** Miniera: a mine cart loaded with ore that shoots out of a tunnel in a wall and runs down its rails. */
  cart: { idle: 160, warn: 65, active: 45 },
  /** Deserto: quicksand that swallows. */
  sand: { idle: 150, warn: 75, active: 50 },
  /** Astronave: a tractor beam that pulls up. */
  beam: { idle: 200, warn: 70, active: 45 },
  /** Castello: a suit of armour in a niche of the wall, its long lance thrust down the line. */
  lance: { idle: 155, warn: 60, active: 40 },
  /** Laboratorio: a laser barrier shot from a wall. */
  laser: { idle: 120, warn: 50, active: 70 },
};

export const ADVENTURE = {
  /** Most enemies on a map at a time; a slime that has not split yet counts for two. */
  maxEnemies: 10,
  /** The enemy generator sends out an enemy at most this often. */
  spawnTicks: secondsToTicks(5),
  /** Cells a line trap reaches at most (it stops before a wall, a crate or the generator). */
  lineLength: 6,
  /** The first strike of a trap comes at least this late, and the traps of a map take turns. */
  trapLeadTicks: 90,
  trapStaggerTicks: 53,
  /**
   * Ticks between the death of an automaton and its key showing up (1 s): the flames
   * that took it, and the charges they set off, are over by then and do not destroy it.
   */
  reviveDropTicks: 60,
  /** Invulnerability of an automaton just wound up again (2 s): time to see where it is and to get away. */
  reviveInvulnTicks: 120,
} as const;
