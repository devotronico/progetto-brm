import { describe, expect, it } from 'vitest';
import { LOOT, RULES, findArena } from '../src/content/game';
import { botMove, dangerMap } from '../src/board/bot';
import {
  NO_INPUT,
  TILE,
  aliveCount,
  chargeAt,
  createField,
  isBusy,
  lootQuota,
  placeCharge,
  speedOf,
  standingCell,
  stepField,
  type Dir,
  type Field,
  type FieldEvent,
} from '../src/board/sim';
import { FIRST_SEED, PLAYER_SEAT, PRACTICE_DENSITY, PRACTICE_LAYOUT } from '../src/board/practice';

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

  it('places a hand-filled crate', () => {
    const field = createField(['#####', '#r--#', '#####'], NO_CRATES);
    expect(field.tiles[at(field, 1, 1)]).toBe(TILE.Crate);
    expect(field.loot[at(field, 1, 1)]).toBe('range');
    expect(field.charges).toEqual([]);
  });

  it('rejects broken layouts', () => {
    expect(() => createField(['###', '#-#', '##'], NO_CRATES)).toThrow();
    expect(() => createField(['###', '---', '###'], NO_CRATES)).toThrow();
    expect(() => createField(['###', '#x#', '###'], NO_CRATES)).toThrow();
    expect(() => createField(['###', '#*#', '###'], NO_CRATES)).toThrow();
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
  it('starts with four automata in the corners, the visitor on Rosso, and no charge', () => {
    const field = createField(PRACTICE_LAYOUT, {
      crateDensity: PRACTICE_DENSITY,
      seed: FIRST_SEED,
      player: PLAYER_SEAT,
    });
    expect(field.player).toBe(0);
    expect(field.automata.map((a) => a.cell)).toEqual([
      at(field, 1, 1),
      at(field, 9, 9),
      at(field, 9, 1),
      at(field, 1, 9),
    ]);
    expect(field.charges).toEqual([]);
    expect(field.loot[at(field, 5, 5)]).toBe('range');
  });

  it('leaves every automaton a way out of its corner', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const field = createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed });
      for (const automaton of field.automata) {
        const free = [-field.cols, 1, field.cols, -1]
          .map((d) => automaton.cell + d)
          .filter((cell) => field.tiles[cell] === TILE.Floor);
        expect(free.length).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe('charges and blasts', () => {
  it('goes off exactly when the fuse has burnt', () => {
    const field = createField(OPEN, NO_CRATES);
    expect(placeCharge(field, at(field, 4, 4))).toBe('placed');
    expect(chargeAt(field, at(field, 4, 4))).toMatchObject({ owner: -1, range: RULES.range, timer: RULES.fuseTicks });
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
});

describe('placeCharge', () => {
  it('says why a cell is refused', () => {
    const field = createField(['#######', '#1-+--#', '#-r---#', '#######'], NO_CRATES);
    expect(placeCharge(field, -1)).toBe('outside');
    expect(placeCharge(field, field.tiles.length)).toBe('outside');
    expect(placeCharge(field, 2.5)).toBe('outside');
    expect(placeCharge(field, at(field, 0, 0))).toBe('wall');
    expect(placeCharge(field, at(field, 3, 1))).toBe('crate');
    expect(placeCharge(field, at(field, 2, 2))).toBe('crate');
    expect(placeCharge(field, at(field, 4, 1))).toBe('placed');
    expect(placeCharge(field, at(field, 4, 1))).toBe('charge');
  });

  it('refuses a pickup cell to a charge placed by nobody', () => {
    const field = createField(['######', '#-r--#', '######'], NO_CRATES);
    placeCharge(field, at(field, 4, 1));
    run(field, RULES.fuseTicks + RULES.flameTicks);
    expect(field.pickups[at(field, 2, 1)]).toBe('range');
    expect(placeCharge(field, at(field, 2, 1))).toBe('pickup');
  });

  it('lets an automaton keep as many charges on the field as it has', () => {
    const field = createField(['#########', '#1------#', '#-------#', '#------2#', '#########'], NO_CRATES);
    const rosso = field.automata[0]!;
    expect(placeCharge(field, at(field, 1, 1), 0)).toBe('placed');
    expect(placeCharge(field, at(field, 3, 1), 0)).toBe('limit');
    rosso.bombs = 2;
    expect(placeCharge(field, at(field, 3, 1), 0)).toBe('placed');
    expect(chargeAt(field, at(field, 1, 1))).toMatchObject({ owner: 0, passThrough: [0] });
    expect(chargeAt(field, at(field, 3, 1))?.passThrough).toEqual([]);
    rosso.alive = false;
    expect(placeCharge(field, at(field, 5, 1), 0)).toBe('out');
  });

  it('gives a charge the reach and the piercing of its automaton', () => {
    const field = createField(['#########', '#1-+-+--#', '#-------#', '#------2#', '#########'], NO_CRATES);
    const rosso = field.automata[0]!;
    rosso.range = 6;
    rosso.pierce = true;
    placeCharge(field, at(field, 1, 1), 0);
    const blast = run(field, RULES.fuseTicks).find((event) => event.type === 'exploded');
    expect(blast).toMatchObject({
      arms: [[], [2, 3, 4, 5, 6, 7].map((x) => at(field, x, 1)), [at(field, 1, 2), at(field, 1, 3)], []],
    });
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
    const field = createField(['#######', '#1---2#', '#######'], NO_CRATES);
    placeCharge(field, at(field, 3, 1));
    run(field, RULES.fuseTicks);
    expect(aliveCount(field)).toBe(0);
    expect(run(field, RULES.roundEndTicks)).toContainEqual({ type: 'roundOver', winner: null });
  });

  it('stops being busy once the round is over, even with a charge still lit', () => {
    const field = createField(['#######', '#1---2#', '#######'], NO_CRATES);
    placeCharge(field, at(field, 3, 1));
    run(field, RULES.fuseTicks + RULES.flameTicks);
    expect(field.phase).toBe('ending');
    // Its fuse is longer than the grace period: it never goes off.
    expect(placeCharge(field, at(field, 2, 1))).toBe('placed');
    run(field, RULES.roundEndTicks);
    expect(field.phase).toBe('over');
    expect(field.charges).toHaveLength(1);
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

describe('walking', () => {
  /** Rosso alone with Blu, on an open floor; the visitor drives Rosso. */
  const ROOM = ['#########', '#1------#', '#-#-#-#-#', '#------2#', '#########'];
  const drive = (field: Field, move: Dir | null, ticks: number, bomb = false): FieldEvent[] => {
    const events: FieldEvent[] = [];
    for (let i = 0; i < ticks; i++) events.push(...stepField(field, { move, bomb: bomb && i === 0 }));
    return events;
  };
  const perCell = Math.ceil(1 / (RULES.baseSpeed / 60));

  it('walks one cell in 1/baseSpeed seconds, and stands on the nearer cell meanwhile', () => {
    const field = createField(ROOM, { ...NO_CRATES, player: 0 });
    const rosso = field.automata[0]!;
    drive(field, 1, 8);
    expect(rosso.target).toBe(at(field, 2, 1));
    expect(standingCell(rosso)).toBe(at(field, 1, 1));
    drive(field, 1, 1);
    expect(standingCell(rosso)).toBe(at(field, 2, 1));
    drive(field, 1, perCell - 9);
    expect(rosso.cell).toBe(at(field, 2, 1));
    expect(rosso.target).toBe(at(field, 3, 1));
  });

  it('stops half-way when the key is released, and can turn back', () => {
    const field = createField(ROOM, { ...NO_CRATES, player: 0 });
    const rosso = field.automata[0]!;
    drive(field, 1, 5);
    drive(field, null, 30);
    expect(rosso.progress).toBeCloseTo(5 * speedOf(rosso));
    drive(field, 3, perCell);
    expect(rosso).toMatchObject({ cell: at(field, 1, 1), target: null });
  });

  it('turns at the nearer cell centre, then takes the side lane', () => {
    const field = createField(ROOM, { ...NO_CRATES, player: 0 });
    const rosso = field.automata[0]!;
    drive(field, 1, 5);
    drive(field, 2, perCell * 3);
    expect(rosso).toMatchObject({ cell: at(field, 1, 3), target: null });
  });

  it('is stopped by walls, crates and charges, but walks off its own charge', () => {
    const field = createField(['#######', '#1-+--#', '#-----#', '#----2#', '#######'], { ...NO_CRATES, player: 0 });
    const rosso = field.automata[0]!;
    drive(field, 0, 10);
    expect(rosso).toMatchObject({ cell: at(field, 1, 1), target: null });
    drive(field, 1, perCell * 3);
    expect(rosso).toMatchObject({ cell: at(field, 2, 1), target: null });
    const placed = drive(field, 2, perCell, true);
    expect(placed).toContainEqual({ type: 'placed', cell: at(field, 2, 1), seat: 0 });
    expect(rosso.cell).toBe(at(field, 2, 2));
    expect(chargeAt(field, at(field, 2, 1))?.passThrough).toEqual([]);
    drive(field, 0, perCell);
    expect(rosso).toMatchObject({ cell: at(field, 2, 2), target: null });
  });

  it('says why the bomb button did nothing', () => {
    const field = createField(ROOM, { ...NO_CRATES, player: 0 });
    drive(field, null, 1, true);
    expect(drive(field, null, 1, true)).toContainEqual({
      type: 'refused',
      cell: at(field, 1, 1),
      seat: 0,
      reason: 'charge',
    });
  });

  it('collects a pickup by walking on it', () => {
    const field = createField(['#######', '#1-b--#', '#-----#', '#----2#', '#######'], { ...NO_CRATES, player: 0 });
    placeCharge(field, at(field, 5, 1));
    run(field, RULES.fuseTicks + RULES.flameTicks);
    expect(field.pickups[at(field, 3, 1)]).toBe('bomb');
    const events = drive(field, 1, perCell * 2);
    expect(events).toContainEqual({ type: 'collected', cell: at(field, 3, 1), kind: 'bomb', seat: 0 });
    expect(field.automata[0]!.bombs).toBe(RULES.startBombs + 1);
    expect(field.pickups[at(field, 3, 1)]).toBeNull();
  });

  it('loses the shield instead of the round, once', () => {
    const field = createField(ROOM, NO_CRATES);
    const rosso = field.automata[0]!;
    rosso.shield = true;
    placeCharge(field, at(field, 3, 1));
    expect(run(field, RULES.fuseTicks)).toContainEqual({ type: 'shieldLost', seat: 0, cell: at(field, 1, 1) });
    expect(rosso.alive).toBe(true);
    run(field, RULES.flameTicks);
    placeCharge(field, at(field, 3, 1));
    run(field, RULES.fuseTicks);
    expect(rosso.alive).toBe(false);
  });

  it("ends the round when the visitor's automaton is out, even with others standing", () => {
    const field = createField(['#########', '#1-----3#', '#-------#', '#4-----2#', '#########'], {
      ...NO_CRATES,
      player: 0,
    });
    placeCharge(field, at(field, 3, 1));
    run(field, RULES.fuseTicks);
    expect(aliveCount(field)).toBe(3);
    expect(field.phase).toBe('ending');
    expect(run(field, RULES.roundEndTicks)).toContainEqual({ type: 'roundOver', winner: null });
  });
});

describe('the computer players', () => {
  const practice = (seed: number): Field =>
    createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed, player: PLAYER_SEAT });

  /** Plays a round with the visitor standing still; returns its events. */
  function play(field: Field, limit = 60 * 120): FieldEvent[] {
    const events: FieldEvent[] = [];
    for (let i = 0; i < limit && field.phase !== 'over'; i++) events.push(...stepField(field, NO_INPUT, botMove));
    return events;
  }

  it('sees the reach of every charge, and when its flames will come', () => {
    const field = createField(['#########', '#-------#', '#-------#', '#########'], NO_CRATES);
    placeCharge(field, at(field, 2, 1));
    run(field, 40);
    placeCharge(field, at(field, 4, 1));
    const danger = dangerMap(field);
    expect(danger[at(field, 1, 1)]).toBe(RULES.fuseTicks - 40);
    // The second charge goes off with the first one, as a chain.
    expect(danger[at(field, 6, 1)]).toBe(RULES.fuseTicks - 40 + RULES.chainTicks);
    expect(danger[at(field, 7, 1)]).toBe(Infinity);
  });

  it('walk, place charges and break crates', () => {
    const field = practice(FIRST_SEED);
    const events = play(field, 60 * 20);
    const placed = events.filter((event) => event.type === 'placed');
    expect(new Set(placed.map((event) => event.type === 'placed' && event.seat)).size).toBeGreaterThanOrEqual(2);
    expect(events.some((event) => event.type === 'crateDestroyed')).toBe(true);
    const start = practice(FIRST_SEED).automata.map((automaton) => automaton.cell);
    expect(
      field.automata.slice(1).filter((automaton) => automaton.cell !== start[automaton.seat]).length,
    ).toBeGreaterThan(0);
  });

  it('are knocked out by the others more often than by their own charges', () => {
    let own = 0;
    let others = 0;
    for (let seed = 1; seed <= 20; seed++) {
      // Four computer players, nobody driven by the visitor.
      const field = createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed });
      const owners = new Map<number, number>();
      const blasts: { tick: number; seat: number; cells: number[] }[] = [];
      for (let tick = 0; tick < 60 * 60 && field.phase !== 'over'; tick++) {
        for (const event of stepField(field, NO_INPUT, botMove)) {
          if (event.type === 'placed') owners.set(event.cell, event.seat);
          if (event.type === 'exploded') {
            blasts.push({ tick, seat: owners.get(event.cell) ?? -1, cells: [event.cell, ...event.arms.flat()] });
          }
          if (event.type === 'knockedOut') {
            const by = blasts.filter((b) => b.tick > tick - RULES.flameTicks && b.cells.includes(event.cell));
            if (by.every((b) => b.seat === event.seat)) own += 1;
            else others += 1;
          }
        }
      }
    }
    expect(own).toBeLessThan(others);
  });

  it('play the same round for the same seed and the same moves', () => {
    const a = practice(11);
    const b = practice(11);
    const ea = play(a, 60 * 15);
    const eb = play(b, 60 * 15);
    expect(eb).toEqual(ea);
    expect(b.automata).toEqual(a.automata);
  });

  it('finish a round against a visitor who stands still', () => {
    let finished = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const field = practice(seed);
      play(field);
      if (field.phase === 'over') finished += 1;
    }
    // Rosso stands still here: sooner or later the others catch Rosso out.
    expect(finished).toBe(10);
  });
});
