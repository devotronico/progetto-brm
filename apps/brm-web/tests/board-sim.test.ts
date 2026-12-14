import { describe, expect, it } from 'vitest';
import { LOOT, RULES, findArena } from '../src/content/game';
import {
  MAX_LIT,
  TILE,
  aliveCount,
  chargeAt,
  createField,
  isBusy,
  lootQuota,
  placeCharge,
  stepField,
  type Field,
  type FieldEvent,
} from '../src/board/sim';
import { FIRST_SEED, PRACTICE_DENSITY, PRACTICE_LAYOUT } from '../src/board/practice';

const NO_CRATES = { crateDensity: 0, seed: 1 };

/** 9 × 9, open floor, no automata: the field never ends a round. */
const OPEN = ['#########', ...Array.from({ length: 7 }, () => '#-------#'), '#########'];

const at = (field: Field, x: number, y: number): number => y * field.cols + x;

/** Steps `ticks` times and returns every event, in order. */
function run(field: Field, ticks: number): FieldEvent[] {
  const events: FieldEvent[] = [];
  for (let i = 0; i < ticks; i++) events.push(...stepField(field));
  return events;
}

/** Steps until an event of `type` shows up and returns the number of ticks it took. */
function ticksUntil(field: Field, type: FieldEvent['type'], limit = 1000): number {
  for (let tick = 1; tick <= limit; tick++) {
    if (stepField(field).some((event) => event.type === type)) return tick;
  }
  throw new Error(`No '${type}' event within ${limit} ticks`);
}

describe('createField', () => {
  it('reads walls, spawns and fixed crates from the layout', () => {
    const field = createField(['#######', '#1-+-2#', '#######'], NO_CRATES);
    expect(field.cols).toBe(7);
    expect(field.rows).toBe(3);
    expect(field.tiles[at(field, 0, 0)]).toBe(TILE.Wall);
    expect(field.tiles[at(field, 3, 1)]).toBe(TILE.Crate);
    expect(field.automata.map((a) => [a.seat, a.cell])).toEqual([
      [0, at(field, 1, 1)],
      [1, at(field, 5, 1)],
    ]);
  });

  it('never puts a crate on a spawn, next to a spawn or on a "-" cell', () => {
    const field = createField(['#######', '#1...-#', '#+....#', '#######'], { crateDensity: 1, seed: 3 });
    expect(field.tiles[at(field, 1, 1)]).toBe(TILE.Floor);
    expect(field.tiles[at(field, 2, 1)]).toBe(TILE.Floor);
    // Not even a crate the layout asks for, as in the game.
    expect(field.tiles[at(field, 1, 2)]).toBe(TILE.Floor);
    expect(field.tiles[at(field, 5, 1)]).toBe(TILE.Floor);
    expect(field.tiles[at(field, 3, 1)]).toBe(TILE.Crate);
    expect(field.tiles[at(field, 2, 2)]).toBe(TILE.Crate);
  });

  it('places a hand-filled crate and a charge waiting for its fuse', () => {
    const field = createField(['#####', '#r*-#', '#####'], NO_CRATES);
    expect(field.tiles[at(field, 1, 1)]).toBe(TILE.Crate);
    expect(field.loot[at(field, 1, 1)]).toBe('range');
    const charge = chargeAt(field, at(field, 2, 1));
    expect(charge).toMatchObject({ lit: false, timer: RULES.fuseTicks });
  });

  it('rejects broken layouts', () => {
    expect(() => createField(['###', '#-#', '##'], NO_CRATES)).toThrow();
    expect(() => createField(['###', '---', '###'], NO_CRATES)).toThrow();
    expect(() => createField(['###', '#x#', '###'], NO_CRATES)).toThrow();
  });

  it('gives the same field for the same seed', () => {
    const a = createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed: FIRST_SEED });
    const b = createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed: FIRST_SEED });
    expect(b.tiles).toEqual(a.tiles);
    expect(b.loot).toEqual(a.loot);
  });

  it('hides a pickup in the share of crates the game uses', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const field = createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed });
      const crates = field.tiles.filter((tile) => tile === TILE.Crate).length;
      const hidden = field.loot.filter((kind) => kind !== null).length;
      expect(hidden).toBe(Math.round(crates * LOOT.crateShare));
      field.loot.forEach((kind, cell) => {
        if (kind) expect(field.tiles[cell]).toBe(TILE.Crate);
      });
    }
  });

  it("makes the game's crates and loot for an arena of the game", () => {
    // Expected values printed by the game's createGame (apps/brm-game/src/sim/game.ts) for
    // Orto Stretto, seed 2026, with its crate density 0.72 (apps/brm-game/src/sim/arenas.ts).
    const arena = findArena('orto-stretto')!;
    const field = createField(arena.layout, { crateDensity: 0.72, seed: 2026 });
    expect(field.tiles.flatMap((tile, cell) => (tile === TILE.Crate ? [cell] : []))).toEqual([
      16, 18, 19, 20, 22, 31, 32, 33, 35, 40, 42, 46, 53, 55, 56, 57, 58, 59, 60, 61, 63, 67, 68, 71, 75, 76, 79, 81,
      82, 83, 84, 85, 92, 94, 96, 98, 100, 102, 111, 120, 122, 123, 124, 125, 126,
    ]);
    expect(field.loot.flatMap((kind, cell) => (kind ? [[cell, kind]] : []))).toEqual([
      [18, 'range'],
      [20, 'kick'],
      [31, 'bomb'],
      [32, 'range'],
      [33, 'bomb'],
      [35, 'range'],
      [53, 'pierce'],
      [58, 'range'],
      [60, 'range'],
      [75, 'shield'],
      [76, 'kick'],
      [83, 'speed'],
      [92, 'bomb'],
      [94, 'range'],
      [98, 'speed'],
      [100, 'bomb'],
      [122, 'bomb'],
      [123, 'speed'],
      [126, 'bomb'],
    ]);
  });
});

describe('lootQuota', () => {
  it('splits the pickups by weight, largest remainder first', () => {
    const count = (kinds: string[], kind: string): number => kinds.filter((k) => k === kind).length;
    const fifty = lootQuota(50);
    expect(fifty).toHaveLength(50);
    expect(['bomb', 'range', 'speed', 'kick', 'pierce', 'shield'].map((k) => count(fifty, k))).toEqual([
      15, 15, 9, 4, 3, 4,
    ]);
    expect(lootQuota(7)).toEqual(['bomb', 'bomb', 'range', 'range', 'speed', 'kick', 'shield']);
    expect(lootQuota(0)).toEqual([]);
  });
});

describe('the practice field', () => {
  it('starts with a charge in the middle, three crates around it and four automata', () => {
    const field = createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed: FIRST_SEED });
    expect(chargeAt(field, at(field, 5, 5))?.lit).toBe(false);
    expect(field.tiles[at(field, 4, 5)]).toBe(TILE.Crate);
    expect(field.tiles[at(field, 6, 5)]).toBe(TILE.Crate);
    expect(field.loot[at(field, 5, 3)]).toBe('range');
    expect(field.automata).toHaveLength(4);
  });

  it('shows the whole rule set with the first tap', () => {
    const field = createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed: FIRST_SEED });
    expect(placeCharge(field, at(field, 5, 5))).toBe('lit');
    const events = run(field, RULES.fuseTicks + RULES.flameTicks);
    const blast = events.find((event) => event.type === 'exploded');
    expect(blast).toMatchObject({
      cell: at(field, 5, 5),
      arms: [
        [at(field, 5, 4), at(field, 5, 3)],
        [at(field, 6, 5)],
        [at(field, 5, 6), at(field, 5, 7)],
        [at(field, 4, 5)],
      ],
    });
    expect(events.filter((event) => event.type === 'crateIgnited')).toHaveLength(3);
    expect(events).toContainEqual({ type: 'pickupSpawned', cell: at(field, 5, 3), kind: 'range' });
    expect(aliveCount(field)).toBe(4);
  });
});

describe('charges and blasts', () => {
  it('goes off exactly when the fuse has burnt', () => {
    const field = createField(OPEN, NO_CRATES);
    expect(placeCharge(field, at(field, 4, 4))).toBe('placed');
    expect(ticksUntil(field, 'exploded')).toBe(RULES.fuseTicks);
  });

  it('reaches `range` cells in each direction and leaves the flames for flameTicks', () => {
    const field = createField(OPEN, NO_CRATES);
    placeCharge(field, at(field, 4, 4));
    run(field, RULES.fuseTicks);
    const lit = field.flames.flatMap((ticks, cell) => (ticks > 0 ? [cell] : []));
    expect(lit.sort((a, b) => a - b)).toEqual(
      [
        at(field, 4, 2),
        at(field, 4, 3),
        at(field, 2, 4),
        at(field, 3, 4),
        at(field, 4, 4),
        at(field, 5, 4),
        at(field, 6, 4),
        at(field, 4, 5),
        at(field, 4, 6),
      ].sort((a, b) => a - b),
    );
    run(field, RULES.flameTicks - 1);
    expect(field.flames.some((ticks) => ticks > 0)).toBe(true);
    run(field, 1);
    expect(field.flames.every((ticks) => ticks === 0)).toBe(true);
    expect(isBusy(field)).toBe(false);
  });

  it('stops at walls without a flame', () => {
    const field = createField(['#####', '#---#', '#-#-#', '#---#', '#####'], NO_CRATES);
    placeCharge(field, at(field, 2, 1));
    const blast = run(field, RULES.fuseTicks).find((event) => event.type === 'exploded');
    expect(blast).toMatchObject({ arms: [[], [at(field, 3, 1)], [], [at(field, 1, 1)]] });
    expect(field.flames[at(field, 2, 2)]).toBe(0);
  });

  it('sets a crate on fire, stops there, and drops its pickup when it has burnt', () => {
    const field = createField(['#######', '#--b--#', '#######'], NO_CRATES);
    placeCharge(field, at(field, 1, 1));
    const events = run(field, RULES.fuseTicks);
    expect(events).toContainEqual({ type: 'crateIgnited', cell: at(field, 3, 1) });
    expect(field.flames[at(field, 4, 1)]).toBe(0);
    expect(field.tiles[at(field, 3, 1)]).toBe(TILE.Crate);
    const later = run(field, RULES.flameTicks);
    expect(later).toContainEqual({ type: 'crateDestroyed', cell: at(field, 3, 1) });
    expect(later).toContainEqual({ type: 'pickupSpawned', cell: at(field, 3, 1), kind: 'bomb' });
    expect(field.tiles[at(field, 3, 1)]).toBe(TILE.Floor);
    expect(field.pickups[at(field, 3, 1)]).toBe('bomb');
  });

  it('does not catch a crate that is already burning, and still stops there', () => {
    const field = createField(['#########', '#---+---#', '#########'], NO_CRATES);
    placeCharge(field, at(field, 3, 1));
    run(field, 10);
    placeCharge(field, at(field, 6, 1));
    const first = run(field, RULES.fuseTicks - 10);
    expect(first.filter((event) => event.type === 'crateIgnited')).toHaveLength(1);
    const second = run(field, 10);
    expect(second.filter((event) => event.type === 'crateIgnited')).toHaveLength(0);
    expect(second.find((event) => event.type === 'exploded')).toMatchObject({
      cell: at(field, 6, 1),
      arms: [[], [at(field, 7, 1)], [], [at(field, 5, 1)]],
    });
  });

  it('destroys a pickup lying in the way', () => {
    const field = createField(['#######', '#-r---#', '#######'], NO_CRATES);
    placeCharge(field, at(field, 3, 1));
    run(field, RULES.fuseTicks + RULES.flameTicks);
    expect(field.pickups[at(field, 2, 1)]).toBe('range');
    placeCharge(field, at(field, 4, 1));
    const events = run(field, RULES.fuseTicks);
    expect(events).toContainEqual({ type: 'pickupDestroyed', cell: at(field, 2, 1), kind: 'range' });
    expect(field.pickups[at(field, 2, 1)]).toBeNull();
  });

  it('sets off another charge in the way chainTicks later', () => {
    const field = createField(OPEN, NO_CRATES);
    placeCharge(field, at(field, 2, 4));
    run(field, 60);
    placeCharge(field, at(field, 4, 4));
    const first = ticksUntil(field, 'exploded');
    expect(first).toBe(RULES.fuseTicks - 60);
    expect(chargeAt(field, at(field, 4, 4))).toBeDefined();
    const events: FieldEvent[] = [];
    let ticks = 0;
    while (!events.some((event) => event.type === 'exploded')) {
      events.push(...stepField(field));
      ticks += 1;
    }
    expect(ticks).toBe(RULES.chainTicks);
    expect(events.find((event) => event.type === 'exploded')).toMatchObject({ cell: at(field, 4, 4), chained: true });
  });

  it('lights a waiting charge when a flame reaches it', () => {
    const field = createField(['#######', '#-*---#', '#######'], NO_CRATES);
    run(field, RULES.fuseTicks * 2);
    expect(chargeAt(field, at(field, 2, 1))?.lit).toBe(false);
    placeCharge(field, at(field, 4, 1));
    run(field, RULES.fuseTicks + RULES.chainTicks);
    expect(chargeAt(field, at(field, 2, 1))).toBeUndefined();
  });
});

describe('placeCharge', () => {
  it('says why a cell is refused', () => {
    const field = createField(['#######', '#1-+*-#', '#-r---#', '#######'], NO_CRATES);
    expect(placeCharge(field, -1)).toBe('outside');
    expect(placeCharge(field, field.tiles.length)).toBe('outside');
    expect(placeCharge(field, 2.5)).toBe('outside');
    expect(placeCharge(field, at(field, 0, 0))).toBe('wall');
    expect(placeCharge(field, at(field, 3, 1))).toBe('crate');
    expect(placeCharge(field, at(field, 2, 2))).toBe('crate');
    expect(placeCharge(field, at(field, 1, 1))).toBe('automaton');
    expect(placeCharge(field, at(field, 4, 1))).toBe('lit');
    expect(placeCharge(field, at(field, 4, 1))).toBe('charge');
  });

  it('refuses a pickup cell', () => {
    const field = createField(['######', '#-r--#', '######'], NO_CRATES);
    placeCharge(field, at(field, 4, 1));
    run(field, RULES.fuseTicks + RULES.flameTicks);
    expect(field.pickups[at(field, 2, 1)]).toBe('range');
    expect(placeCharge(field, at(field, 2, 1))).toBe('pickup');
  });

  it(`keeps at most ${MAX_LIT} charges lit`, () => {
    const field = createField(OPEN, NO_CRATES);
    for (let i = 0; i < MAX_LIT; i++) expect(placeCharge(field, at(field, 1 + i * 2, 1))).toBe('placed');
    expect(placeCharge(field, at(field, 1, 7))).toBe('limit');
    run(field, RULES.fuseTicks);
    expect(placeCharge(field, at(field, 1, 7))).toBe('placed');
  });

  it(`does not light a waiting charge past ${MAX_LIT} lit ones`, () => {
    const field = createField(['#########', '#---*---#', ...OPEN.slice(2)], NO_CRATES);
    for (let i = 0; i < MAX_LIT; i++) expect(placeCharge(field, at(field, 1 + i * 2, 4))).toBe('placed');
    expect(placeCharge(field, at(field, 4, 1))).toBe('limit');
    expect(chargeAt(field, at(field, 4, 1))?.lit).toBe(false);
    run(field, RULES.fuseTicks);
    expect(placeCharge(field, at(field, 4, 1))).toBe('lit');
  });
});

describe('the end of a round', () => {
  /** Rosso and Verde on the left, Giallo and Blu on the right. */
  const ARENA = ['#########', '#1-----3#', '#-------#', '#4-----2#', '#########'];

  it('crowns the last automaton standing after roundEndTicks', () => {
    const field = createField(ARENA, NO_CRATES);
    placeCharge(field, at(field, 1, 2));
    const knocked = run(field, RULES.fuseTicks).filter((event) => event.type === 'knockedOut');
    expect(knocked.map((event) => event.type === 'knockedOut' && event.seat).sort()).toEqual([0, 3]);
    expect(field.phase).toBe('playing');
    placeCharge(field, at(field, 6, 3));
    run(field, RULES.fuseTicks);
    expect(aliveCount(field)).toBe(1);
    expect(field.phase).toBe('ending');
    const end = run(field, RULES.roundEndTicks);
    expect(end).toContainEqual({ type: 'roundOver', winner: 2 });
    expect(field.phase).toBe('over');
    expect(placeCharge(field, at(field, 4, 2))).toBe('over');
    expect(stepField(field)).toEqual([]);
  });

  it('is a draw when nobody is left standing', () => {
    const field = createField(['#######', '#1-*-2#', '#######'], NO_CRATES);
    placeCharge(field, at(field, 3, 1));
    run(field, RULES.fuseTicks);
    expect(aliveCount(field)).toBe(0);
    expect(run(field, RULES.roundEndTicks)).toContainEqual({ type: 'roundOver', winner: null });
  });

  it('stops being busy once the round is over, even with a charge still lit', () => {
    const field = createField(['#######', '#1-*-2#', '#######'], NO_CRATES);
    placeCharge(field, at(field, 3, 1));
    run(field, RULES.fuseTicks + RULES.flameTicks);
    expect(field.phase).toBe('ending');
    // Its fuse is longer than the grace period: it never goes off.
    expect(placeCharge(field, at(field, 2, 1))).toBe('placed');
    run(field, RULES.roundEndTicks);
    expect(field.phase).toBe('over');
    expect(field.charges.some((charge) => charge.lit)).toBe(true);
    expect(isBusy(field)).toBe(false);
  });

  it('can still turn a win into a draw during the grace period', () => {
    const field = createField(['#########', '#1-----2#', '#########'], NO_CRATES);
    placeCharge(field, at(field, 2, 1));
    run(field, 30);
    placeCharge(field, at(field, 6, 1));
    run(field, RULES.fuseTicks - 30);
    expect(field.phase).toBe('ending');
    run(field, RULES.roundEndTicks);
    expect(field.winner).toBeNull();
  });
});
