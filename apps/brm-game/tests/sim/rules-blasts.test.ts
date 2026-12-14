/**
 * RULES · explosion of a charge: reach, walls, crates, pierce, pickups, pits and
 * the life of a flame (see the header of src/sim/types.ts).
 */
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/config';
import { CELL, DIR, type GameState } from '../../src/sim/types';
import {
  FIELD,
  burningAt,
  cell,
  cellAt,
  cellKeys,
  chargeById,
  crossCells,
  dropPickup,
  eventsOf,
  flameAt,
  go,
  newGame,
  only,
  pickupAt,
  player,
  run,
  runTo,
  setCell,
  setCrate,
  stageCharge,
  step,
  teleport,
  theEvent,
  ticksToCover,
  walkStep,
  type Logged,
} from './helpers';

/** Stages a charge of `owner` that goes off on the very next step and returns the events of that step. */
function detonate(
  s: GameState,
  owner: number,
  cx: number,
  cy: number,
  overrides: { range?: number; pierce?: boolean } = {},
): Logged[] {
  stageCharge(s, owner, cx, cy, { ...overrides, timer: 1 });
  return step(s);
}

describe('blasts · reach', () => {
  for (const range of new Set([1, SIM.startRange, 4, SIM.maxRange])) {
    it(`a range-${range} blast covers its own cell and up to ${range} cells in each direction`, () => {
      const s = newGame(FIELD);
      const events = detonate(s, 0, 6, 5, { range });
      // Free cells between (6,5) and the border wall, indexed by Dir.
      const room = [5 - 1, FIELD.cols - 2 - 6, FIELD.rows - 2 - 5, 6 - 1];
      const reach = room.map((free) => Math.min(range, free));

      expect(events.map((e) => e.type)).toEqual(['explosion']);
      const explosion = theEvent(events, 'explosion');
      expect(explosion.reach).toEqual(reach);
      expect(explosion.cells[0]).toEqual(cell(6, 5));
      expect(cellKeys(explosion.cells)).toEqual(cellKeys(crossCells(6, 5, reach)));

      expect(cellKeys(s.flames)).toEqual(cellKeys(crossCells(6, 5, reach)));
      expect(s.flames.every((f) => f.timer === SIM.flameTicks && f.owner === 0)).toBe(true);
    });
  }

  it('removes the charge and gives the slot back to its owner', () => {
    const s = newGame(FIELD);
    const charge = stageCharge(s, 1, 6, 5, { timer: 1 });
    expect(player(s, 1).activeBombs).toBe(1);
    step(s);
    expect(chargeById(s, charge.id)).toBeUndefined();
    expect(s.bombs).toEqual([]);
    expect(player(s, 1).activeBombs).toBe(0);
    expect(player(s, 0).activeBombs).toBe(0);
  });

  it('walls stop the blast and receive no flame', () => {
    const s = newGame(FIELD);
    setCell(s, 6, 3, CELL.Wall);
    setCell(s, 7, 5, CELL.Wall);
    const explosion = theEvent(detonate(s, 0, 6, 5, { range: 4 }), 'explosion');

    expect(explosion.reach).toEqual([1, 0, 4, 4]);
    expect(cellKeys(s.flames)).toEqual(cellKeys(crossCells(6, 5, [1, 0, 4, 4])));
    expect(flameAt(s, 6, 3)).toBeUndefined();
    expect(flameAt(s, 6, 2)).toBeUndefined();
    expect(flameAt(s, 8, 5)).toBeUndefined();
    expect([cellAt(s, 6, 3), cellAt(s, 7, 5)]).toEqual([CELL.Wall, CELL.Wall]);
  });

  it('never leaves the grid or touches the border wall', () => {
    const s = newGame(FIELD);
    // (11,1) is the top-right corner of the floor: border above and to the right.
    const explosion = theEvent(detonate(s, 0, 11, 1, { range: 3 }), 'explosion');
    expect(explosion.reach).toEqual([0, 0, 3, 3]);
    expect(cellKeys(s.flames)).toEqual(cellKeys(crossCells(11, 1, [0, 0, 3, 3])));
    expect(s.grid.filter((c) => c === CELL.Wall)).toHaveLength(2 * FIELD.cols + 2 * (FIELD.rows - 2));
  });

  it('reports owner, range, pierce, reach and flame cells of an uneven blast', () => {
    const s = newGame(FIELD);
    setCell(s, 6, 4, CELL.Wall); // up: nothing
    setCrate(s, 6, 7); // down: one floor cell, then the crate
    const neighbour = stageCharge(s, 1, 5, 5); // left: another charge right beside
    const charge = stageCharge(s, 0, 6, 5, { range: 3, timer: 1 });

    const events = step(s);
    const explosion = theEvent(events, 'explosion');
    expect(explosion).toEqual({
      type: 'explosion',
      tick: s.tick,
      bombId: charge.id,
      owner: 0,
      cx: 6,
      cy: 5,
      range: 3,
      pierce: false,
      reach: [0, 3, 2, 1],
      cells: expect.any(Array),
    });
    expect(explosion.cells[0]).toEqual(cell(6, 5));
    expect(cellKeys(explosion.cells)).toEqual(
      cellKeys([cell(6, 5), cell(7, 5), cell(8, 5), cell(9, 5), cell(6, 6), cell(6, 7), cell(5, 5)]),
    );
    expect(cellKeys(s.flames)).toEqual(cellKeys(explosion.cells));
    expect(eventsOf(events, 'crateIgnited')).toEqual([{ type: 'crateIgnited', tick: s.tick, cx: 6, cy: 7 }]);
    // The neighbouring charge took a flame and stopped the blast, but has not gone off yet.
    expect(chargeById(s, neighbour.id)).toBeDefined();
    expect(flameAt(s, 4, 5)).toBeUndefined();
  });

  it('a charge in the way takes a flame and shields what lies behind it', () => {
    const s = newGame(FIELD);
    stageCharge(s, 1, 8, 5);
    const behind = dropPickup(s, 'bomb', 9, 5);
    const explosion = theEvent(detonate(s, 0, 6, 5, { range: 4 }), 'explosion');
    expect(explosion.reach[DIR.Right]).toBe(2);
    expect(flameAt(s, 8, 5)).toBeDefined();
    expect(flameAt(s, 9, 5)).toBeUndefined();
    expect(s.pickups).toEqual([behind]);
  });
});

describe('blasts · crates', () => {
  it('a crate catches fire, takes a flame and stops the blast', () => {
    const s = newGame(FIELD);
    setCrate(s, 8, 5);
    setCrate(s, 9, 5);
    const events = detonate(s, 0, 6, 5, { range: 4 });

    expect(theEvent(events, 'explosion').reach[DIR.Right]).toBe(2);
    expect(eventsOf(events, 'crateIgnited')).toEqual([{ type: 'crateIgnited', tick: s.tick, cx: 8, cy: 5 }]);
    expect(flameAt(s, 7, 5)).toBeDefined();
    expect(flameAt(s, 8, 5)).toEqual({ cx: 8, cy: 5, timer: SIM.flameTicks, owner: 0 });
    expect(flameAt(s, 9, 5)).toBeUndefined();
    expect(s.burning).toEqual([{ cx: 8, cy: 5, timer: SIM.flameTicks }]);
    expect([cellAt(s, 8, 5), cellAt(s, 9, 5)]).toEqual([CELL.Crate, CELL.Crate]);
  });

  it('a burning crate stays a crate for flameTicks ticks and is gone on the tick after', () => {
    const s = newGame(FIELD);
    setCrate(s, 8, 5);
    detonate(s, 0, 6, 5, { range: 2 });
    const ignited = s.tick;

    for (let t = ignited; t < ignited + SIM.flameTicks; t++) {
      // State after tick t.
      expect(cellAt(s, 8, 5)).toBe(CELL.Crate);
      expect(burningAt(s, 8, 5)?.timer).toBe(SIM.flameTicks - (t - ignited));
      const events = step(s);
      const gone = t === ignited + SIM.flameTicks - 1;
      expect(events).toEqual(gone ? [{ type: 'crateDestroyed', tick: ignited + SIM.flameTicks, cx: 8, cy: 5 }] : []);
    }
    expect(cellAt(s, 8, 5)).toBe(CELL.Empty);
    expect(s.burning).toEqual([]);
    expect(s.flames).toEqual([]);
    expect(s.pickups).toEqual([]);
  });

  it('a burning crate keeps blocking players until it is gone', () => {
    const s = newGame(FIELD);
    setCrate(s, 8, 5);
    detonate(s, 0, 6, 5, { range: 2 });
    const ignited = s.tick;
    const p = teleport(s, 1, 9, 5);

    // Movement (tick order 2) comes before the crate falls apart (tick order 5).
    runTo(s, ignited + SIM.flameTicks, only(1, go(DIR.Left)));
    expect(p.x).toBe(9);
    expect(p.moving).toBe(false);
    expect(cellAt(s, 8, 5)).toBe(CELL.Empty);

    step(s, only(1, go(DIR.Left)));
    expect(p.x).toBeCloseTo(9 - walkStep(), 9);
    run(s, ticksToCover(1, walkStep()), only(1, go(DIR.Left)));
    expect(p.x).toBeLessThan(8);
    expect(p.alive).toBe(true);
  });

  it('a crate that is already burning takes no new flame, is not lit again and still stops the blast', () => {
    const s = newGame(FIELD);
    setCrate(s, 8, 5);
    detonate(s, 0, 6, 5, { range: 2 });
    const ignited = s.tick;
    run(s, 10);

    const events = detonate(s, 1, 10, 5, { range: 3 });
    expect(s.tick).toBe(ignited + 11);
    const second = theEvent(events, 'explosion');
    expect(second.reach[DIR.Left]).toBe(1);
    expect(cellKeys(second.cells)).not.toContain('8,5');
    expect(cellKeys(second.cells)).not.toContain('7,5');
    expect(eventsOf(events, 'crateIgnited')).toEqual([]);

    // Flame and fire of the first blast are untouched: same owner, same time left.
    expect(flameAt(s, 9, 5)).toEqual({ cx: 9, cy: 5, timer: SIM.flameTicks, owner: 1 });
    expect(flameAt(s, 8, 5)).toEqual({ cx: 8, cy: 5, timer: SIM.flameTicks - 11, owner: 0 });
    expect(flameAt(s, 7, 5)).toEqual({ cx: 7, cy: 5, timer: SIM.flameTicks - 11, owner: 0 });
    expect(s.burning).toEqual([{ cx: 8, cy: 5, timer: SIM.flameTicks - 11 }]);

    const log = runTo(s, ignited + SIM.flameTicks);
    expect(eventsOf(log, 'crateDestroyed').map((e) => e.tick)).toEqual([ignited + SIM.flameTicks]);
    expect(cellAt(s, 8, 5)).toBe(CELL.Empty);
  });

  it('two blasts of the same tick light a crate only once', () => {
    const s = newGame(FIELD);
    setCrate(s, 8, 5, 'bomb');
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });
    stageCharge(s, 1, 10, 5, { range: 2, timer: 1 });
    const events = step(s);
    expect(eventsOf(events, 'explosion')).toHaveLength(2);
    expect(eventsOf(events, 'crateIgnited')).toHaveLength(1);
    expect(s.burning).toEqual([{ cx: 8, cy: 5, timer: SIM.flameTicks }]);
    expect(s.flames.filter((f) => f.cx === 8 && f.cy === 5)).toEqual([
      { cx: 8, cy: 5, timer: SIM.flameTicks, owner: 0 },
    ]);
    const log = run(s, SIM.flameTicks);
    expect(eventsOf(log, 'pickupSpawned')).toHaveLength(1);
  });
});

describe('blasts · loot', () => {
  it('reveals the hidden pickup when the crate is gone, untouched by the blast that burnt the crate', () => {
    const s = newGame(FIELD);
    setCrate(s, 8, 5, 'range');
    detonate(s, 0, 6, 5, { range: 4 });
    const ignited = s.tick;

    expect(runTo(s, ignited + SIM.flameTicks - 1)).toEqual([]);
    expect(s.pickups).toEqual([]);
    expect(s.loot[5 * s.cols + 8]).toBe('range');

    const id = s.nextId;
    const events = step(s);
    const tick = ignited + SIM.flameTicks;
    expect(events).toHaveLength(2);
    expect(eventsOf(events, 'crateDestroyed')).toEqual([{ type: 'crateDestroyed', tick, cx: 8, cy: 5 }]);
    expect(eventsOf(events, 'pickupSpawned')).toEqual([
      { type: 'pickupSpawned', tick, pickupId: id, kind: 'range', cx: 8, cy: 5 },
    ]);
    expect(s.pickups).toEqual([{ id, kind: 'range', cx: 8, cy: 5, spawnTick: tick }]);
    expect(s.loot[5 * s.cols + 8]).toBeNull();
    expect(flameAt(s, 8, 5)).toBeUndefined();

    expect(run(s, 2 * SIM.flameTicks)).toEqual([]);
    expect(s.pickups).toHaveLength(1);
  });

  it('the revealed pickup can then be collected', () => {
    const s = newGame(FIELD);
    setCrate(s, 8, 5, 'range');
    detonate(s, 0, 6, 5, { range: 4 });
    const p = teleport(s, 1, 9, 5);
    const log = run(s, SIM.flameTicks + ticksToCover(1, walkStep()) + 2, only(1, go(DIR.Left)));
    expect(eventsOf(log, 'pickupCollected')).toMatchObject([{ kind: 'range', player: 1, cx: 8, cy: 5 }]);
    expect(p.range).toBe(SIM.startRange + 1);
    expect(p.alive).toBe(true);
    expect(s.pickups).toEqual([]);
  });

  it('a crate without loot reveals nothing', () => {
    const s = newGame(FIELD);
    setCrate(s, 8, 5);
    detonate(s, 0, 6, 5, { range: 4 });
    const log = run(s, SIM.flameTicks + 5);
    expect(log.map((e) => e.type)).toEqual(['crateDestroyed']);
    expect(s.pickups).toEqual([]);
  });

  it('another blast arriving on the reveal tick destroys the fresh pickup', () => {
    const s = newGame(FIELD);
    setCrate(s, 8, 5, 'kick');
    detonate(s, 0, 6, 5, { range: 2 });
    const reveal = s.tick + SIM.flameTicks;
    // The crate is gone (tick order 5) before this charge goes off (tick order 6) on the same tick.
    stageCharge(s, 1, 10, 5, { range: 3, timer: SIM.flameTicks });

    const log = runTo(s, reveal);
    expect(eventsOf(log, 'pickupSpawned').map((e) => e.tick)).toEqual([reveal]);
    expect(eventsOf(log, 'pickupDestroyed')).toMatchObject([{ tick: reveal, kind: 'kick', cx: 8, cy: 5 }]);
    expect(s.pickups).toEqual([]);
    expect(flameAt(s, 8, 5)).toEqual({ cx: 8, cy: 5, timer: SIM.flameTicks, owner: 1 });
    expect(flameAt(s, 7, 5)).toEqual({ cx: 7, cy: 5, timer: SIM.flameTicks, owner: 1 });
  });

  it('one tick earlier the burning crate still shields the loot', () => {
    const s = newGame(FIELD);
    setCrate(s, 8, 5, 'kick');
    detonate(s, 0, 6, 5, { range: 2 });
    const reveal = s.tick + SIM.flameTicks;
    stageCharge(s, 1, 10, 5, { range: 3, timer: SIM.flameTicks - 1 });

    const log = runTo(s, reveal);
    expect(eventsOf(log, 'pickupDestroyed')).toEqual([]);
    expect(pickupAt(s, 8, 5)).toMatchObject({ kind: 'kick', spawnTick: reveal });
    expect(flameAt(s, 8, 5)).toBeUndefined();
    expect(flameAt(s, 9, 5)).toMatchObject({ owner: 1 });
  });
});

describe('blasts · pierce', () => {
  it('a piercing blast carries on through crates and lights every crate within range', () => {
    const s = newGame(FIELD);
    setCrate(s, 7, 5);
    setCrate(s, 8, 5);
    setCrate(s, 10, 5);
    const events = detonate(s, 0, 6, 5, { range: 3, pierce: true });

    const explosion = theEvent(events, 'explosion');
    expect(explosion.pierce).toBe(true);
    expect(explosion.reach[DIR.Right]).toBe(3);
    expect(cellKeys(eventsOf(events, 'crateIgnited'))).toEqual(cellKeys([cell(7, 5), cell(8, 5)]));
    expect(cellKeys(s.burning)).toEqual(cellKeys([cell(7, 5), cell(8, 5)]));
    expect([flameAt(s, 7, 5), flameAt(s, 8, 5), flameAt(s, 9, 5)].every((f) => f !== undefined)).toBe(true);
    // The third crate is one cell beyond the range.
    expect(flameAt(s, 10, 5)).toBeUndefined();
    expect([cellAt(s, 7, 5), cellAt(s, 8, 5), cellAt(s, 10, 5)]).toEqual([CELL.Crate, CELL.Crate, CELL.Crate]);

    run(s, SIM.flameTicks);
    expect([cellAt(s, 7, 5), cellAt(s, 8, 5), cellAt(s, 10, 5)]).toEqual([CELL.Empty, CELL.Empty, CELL.Crate]);
  });

  it('without pierce the same blast stops at the first crate', () => {
    const s = newGame(FIELD);
    setCrate(s, 7, 5);
    setCrate(s, 8, 5);
    const events = detonate(s, 0, 6, 5, { range: 3 });
    expect(theEvent(events, 'explosion').reach[DIR.Right]).toBe(1);
    expect(cellKeys(s.burning)).toEqual(['7,5']);
    expect(flameAt(s, 8, 5)).toBeUndefined();
  });

  it('walls and other charges still stop a piercing blast', () => {
    const s = newGame(FIELD);
    setCell(s, 8, 5, CELL.Wall);
    setCrate(s, 9, 5);
    stageCharge(s, 1, 6, 7);
    setCrate(s, 6, 8);
    const explosion = theEvent(detonate(s, 0, 6, 5, { range: 4, pierce: true }), 'explosion');
    expect(explosion.reach[DIR.Right]).toBe(1);
    expect(explosion.reach[DIR.Down]).toBe(2);
    expect(flameAt(s, 9, 5)).toBeUndefined();
    expect(flameAt(s, 6, 7)).toBeDefined();
    expect(flameAt(s, 6, 8)).toBeUndefined();
    expect(s.burning).toEqual([]);
  });

  it('a piercing blast passes an already-burning crate without putting a new flame on it', () => {
    const s = newGame(FIELD);
    setCrate(s, 7, 5);
    detonate(s, 0, 6, 5, { range: 1 });
    const ignited = s.tick;
    run(s, 4);

    const events = detonate(s, 1, 9, 5, { range: 3, pierce: true });
    const second = theEvent(events, 'explosion');
    expect(second.reach[DIR.Left]).toBe(3);
    expect(cellKeys(second.cells)).toContain('8,5');
    expect(cellKeys(second.cells)).toContain('6,5');
    expect(cellKeys(second.cells)).not.toContain('7,5');
    expect(eventsOf(events, 'crateIgnited')).toEqual([]);
    expect(flameAt(s, 7, 5)).toEqual({ cx: 7, cy: 5, timer: SIM.flameTicks - 5, owner: 0 });
    expect(flameAt(s, 6, 5)).toEqual({ cx: 6, cy: 5, timer: SIM.flameTicks, owner: 1 });
    expect(s.burning).toEqual([{ cx: 7, cy: 5, timer: SIM.flameTicks - 5 }]);

    runTo(s, ignited + SIM.flameTicks);
    expect(cellAt(s, 7, 5)).toBe(CELL.Empty);
  });
});

describe('blasts · pickups and pits', () => {
  it('destroys the pickups lying in its path and keeps going', () => {
    const s = newGame(FIELD);
    const near = dropPickup(s, 'bomb', 7, 5);
    const far = dropPickup(s, 'shield', 9, 5);
    const outside = dropPickup(s, 'speed', 10, 5);
    const aside = dropPickup(s, 'kick', 7, 4);
    const events = detonate(s, 0, 6, 5, { range: 3 });

    expect(theEvent(events, 'explosion').reach[DIR.Right]).toBe(3);
    const destroyed = eventsOf(events, 'pickupDestroyed');
    expect(destroyed).toHaveLength(2);
    expect(destroyed).toEqual(
      expect.arrayContaining([
        { type: 'pickupDestroyed', tick: s.tick, pickupId: near.id, kind: 'bomb', cx: 7, cy: 5 },
        { type: 'pickupDestroyed', tick: s.tick, pickupId: far.id, kind: 'shield', cx: 9, cy: 5 },
      ]),
    );
    expect(s.pickups).toEqual([outside, aside]);
  });

  it('flies over pits', () => {
    const s = newGame(FIELD);
    setCell(s, 7, 5, CELL.Pit);
    setCell(s, 8, 5, CELL.Pit);
    const explosion = theEvent(detonate(s, 0, 6, 5, { range: 3 }), 'explosion');
    expect(explosion.reach[DIR.Right]).toBe(3);
    expect([flameAt(s, 7, 5), flameAt(s, 8, 5), flameAt(s, 9, 5)].every((f) => f !== undefined)).toBe(true);
    expect([cellAt(s, 7, 5), cellAt(s, 8, 5)]).toEqual([CELL.Pit, CELL.Pit]);
  });
});

describe('blasts · flames', () => {
  it('a flame lasts exactly flameTicks ticks', () => {
    const s = newGame(FIELD);
    detonate(s, 0, 6, 5, { range: 2 });
    const lit = s.tick;
    const cells = cellKeys(crossCells(6, 5, [2, 2, 2, 2]));

    for (let t = lit; t < lit + SIM.flameTicks; t++) {
      // State after tick t.
      expect(cellKeys(s.flames)).toEqual(cells);
      expect(flameAt(s, 8, 5)?.timer).toBe(SIM.flameTicks - (t - lit));
      expect(step(s)).toEqual([]);
    }
    expect(s.tick).toBe(lit + SIM.flameTicks);
    expect(s.flames).toEqual([]);
  });

  it('burns whoever steps in on each of those ticks and nobody on the tick after', () => {
    const s = newGame(FIELD, { players: 4 });
    detonate(s, 0, 6, 5, { range: 2 });
    const lit = s.tick;

    const early = teleport(s, 1, 6, 3);
    step(s);
    expect(early.alive).toBe(false);
    expect(early.deathTick).toBe(lit + 1);

    runTo(s, lit + SIM.flameTicks - 2);
    const late = teleport(s, 2, 8, 5);
    step(s);
    expect(late.alive).toBe(false);
    expect(late.deathTick).toBe(lit + SIM.flameTicks - 1);

    const tooLate = teleport(s, 3, 8, 5);
    step(s);
    expect(s.tick).toBe(lit + SIM.flameTicks);
    expect(tooLate.alive).toBe(true);
  });

  it('a newer flame restarts the timer of the cell and takes over its ownership', () => {
    const s = newGame(FIELD, { players: 3 });
    // Range-2 blasts from (4,5) and (6,3) cross on (6,5) and (4,3) without reaching each other's centre.
    detonate(s, 0, 4, 5, { range: 2 });
    const first = s.tick;
    run(s, 9);
    detonate(s, 1, 6, 3, { range: 2 });
    const second = s.tick;
    expect(second).toBe(first + 10);

    expect(s.flames.filter((f) => f.cx === 6 && f.cy === 5)).toEqual([
      { cx: 6, cy: 5, timer: SIM.flameTicks, owner: 1 },
    ]);
    expect(s.flames.filter((f) => f.cx === 4 && f.cy === 3)).toEqual([
      { cx: 4, cy: 3, timer: SIM.flameTicks, owner: 1 },
    ]);
    expect(flameAt(s, 5, 5)).toEqual({ cx: 5, cy: 5, timer: SIM.flameTicks - 10, owner: 0 });

    // The cells of the first blast alone go out on time; the shared ones burn on with the new owner.
    runTo(s, first + SIM.flameTicks);
    expect(flameAt(s, 5, 5)).toBeUndefined();
    expect(flameAt(s, 6, 5)?.owner).toBe(1);

    const victim = teleport(s, 2, 6, 5);
    step(s);
    expect(victim.alive).toBe(false);
    expect(victim.killedBy).toBe(1);
    expect([player(s, 0).kills, player(s, 1).kills]).toEqual([0, 1]);

    runTo(s, second + SIM.flameTicks - 1);
    expect(flameAt(s, 6, 5)).toBeDefined();
    step(s);
    expect(s.flames).toEqual([]);
  });

  it('charges going off on the same tick explode in ascending id order and the later blast owns the shared cells', () => {
    const s = newGame(FIELD, { players: 3 });
    const first = stageCharge(s, 1, 4, 5, { range: 2, timer: 3 });
    const second = stageCharge(s, 0, 6, 3, { range: 2, timer: 3 });
    expect(second.id).toBeGreaterThan(first.id);

    const explosions = eventsOf(run(s, 3), 'explosion');
    expect(explosions.map((e) => [e.tick, e.bombId, e.owner])).toEqual([
      [3, first.id, 1],
      [3, second.id, 0],
    ]);
    expect(flameAt(s, 6, 5)?.owner).toBe(0);
    expect(flameAt(s, 4, 3)?.owner).toBe(0);
    expect(flameAt(s, 5, 5)?.owner).toBe(1);
    expect(flameAt(s, 6, 4)?.owner).toBe(0);
    expect(s.flames.every((f) => f.timer === SIM.flameTicks)).toBe(true);
    expect(new Set(cellKeys(s.flames)).size).toBe(s.flames.length);
  });
});
