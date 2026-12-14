/**
 * RULES · chain reactions (tick order 6 in the header of src/sim/types.ts):
 * a charge standing on a flame has its timer clamped to SIM.chainTicks.
 */
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/config';
import { DIR } from '../../src/sim/types';
import {
  BOMB,
  FIELD,
  chargeById,
  eventsOf,
  flameAt,
  newGame,
  only,
  player,
  run,
  runTo,
  stageCharge,
  step,
  teleport,
  theEvent,
} from './helpers';

describe('chains · timing', () => {
  it('a charge reached by a flame goes off exactly chainTicks ticks after that flame appeared', () => {
    const s = newGame(FIELD);
    const second = stageCharge(s, 1, 8, 5);
    const first = stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });

    const events = step(s);
    const lit = s.tick;
    expect(theEvent(events, 'explosion')).toMatchObject({ bombId: first.id, reach: [2, 2, 2, 2] });
    expect(flameAt(s, 8, 5)).toBeDefined();
    // Flames created now are processed from the next tick: the fuse is still the natural one.
    expect(chargeById(s, second.id)?.timer).toBe(SIM.bombFuseTicks - 1);

    for (let j = 1; j < SIM.chainTicks; j++) {
      expect(step(s)).toEqual([]);
      expect(chargeById(s, second.id)?.timer).toBe(SIM.chainTicks - j);
    }
    const boom = step(s);
    expect(theEvent(boom, 'explosion')).toMatchObject({
      tick: lit + SIM.chainTicks,
      bombId: second.id,
      owner: 1,
      cx: 8,
      cy: 5,
    });
    expect(s.bombs).toEqual([]);
    expect([player(s, 0).activeBombs, player(s, 1).activeBombs]).toEqual([0, 0]);
  });

  it('a row of charges goes off one link every chainTicks ticks', () => {
    const s = newGame(FIELD);
    // Range 4 would carry two links ahead if a charge did not stop the blast that reaches it.
    const ids = [3, 5, 7, 9].map(
      (x, i) => stageCharge(s, i % 2, x, 5, { range: 4, timer: i === 0 ? 1 : SIM.bombFuseTicks }).id,
    );
    const log = run(s, 1 + 3 * SIM.chainTicks + 3);
    expect(eventsOf(log, 'explosion').map((e) => [e.bombId, e.tick])).toEqual(
      ids.map((id, i) => [id, 1 + i * SIM.chainTicks]),
    );
    expect(s.bombs).toEqual([]);
    expect(s.players.every((p) => p.alive)).toBe(true);
  });

  it('a chain turns corners', () => {
    const s = newGame(FIELD);
    const ids = [
      stageCharge(s, 0, 4, 3, { timer: 1 }),
      stageCharge(s, 1, 6, 3),
      stageCharge(s, 0, 6, 5),
      stageCharge(s, 1, 8, 5),
      stageCharge(s, 0, 8, 7),
    ].map((c) => c.id);
    const log = run(s, 1 + 4 * SIM.chainTicks + 3);
    expect(eventsOf(log, 'explosion').map((e) => [e.bombId, e.tick])).toEqual(
      ids.map((id, i) => [id, 1 + i * SIM.chainTicks]),
    );
  });

  it('both neighbours of an exploding charge chain on the same tick, lowest id first', () => {
    const s = newGame(FIELD);
    const right = stageCharge(s, 1, 8, 5);
    const left = stageCharge(s, 1, 5, 5);
    const middle = stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });
    const log = run(s, 1 + SIM.chainTicks);
    expect(eventsOf(log, 'explosion').map((e) => [e.bombId, e.tick])).toEqual([
      [middle.id, 1],
      [right.id, 1 + SIM.chainTicks],
      [left.id, 1 + SIM.chainTicks],
    ]);
  });
});

describe('chains · charges with little time left', () => {
  for (let left = 0; left <= SIM.chainTicks + 2; left++) {
    const expected = Math.min(left, SIM.chainTicks);
    it(`a charge with ${left} tick(s) left when the flame arrives goes off ${expected} tick(s) later`, () => {
      const s = newGame(FIELD);
      stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });
      const reached = stageCharge(s, 1, 8, 5, { timer: 1 + left });
      const log = run(s, 1 + SIM.chainTicks + 4);
      const explosion = eventsOf(log, 'explosion').find((e) => e.bombId === reached.id);
      expect(explosion?.tick).toBe(1 + expected);
    });
  }

  it('a second flame neither delays nor hastens a charge that is already chained', () => {
    const s = newGame(FIELD);
    const chained = stageCharge(s, 1, 8, 5);
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });
    // Goes off two ticks later and reaches the same charge from above.
    const other = stageCharge(s, 0, 8, 3, { range: 2, timer: 3 });

    const log = run(s, 1 + SIM.chainTicks + 3);
    const explosions = eventsOf(log, 'explosion');
    expect(explosions.find((e) => e.bombId === other.id)).toMatchObject({ tick: 3, reach: [2, 2, 2, 2] });
    expect(explosions.find((e) => e.bombId === chained.id)?.tick).toBe(1 + SIM.chainTicks);
  });
});

describe('chains · special cases', () => {
  it('a charge placed on a burning cell goes off chainTicks ticks after it was placed', () => {
    const s = newGame(FIELD);
    stageCharge(s, 1, 6, 5, { range: 2, timer: 1 });
    step(s);
    run(s, 3);
    expect(flameAt(s, 7, 5)).toBeDefined();

    // Still protected, as after losing a shield, the player walks into the fire and drops a charge.
    const p = teleport(s, 0, 7, 5);
    p.invulnTicks = SIM.bombFuseTicks;
    const placed = theEvent(step(s, only(0, BOMB)), 'bombPlaced');
    // Clamped on the placement tick, on which timers do not tick down.
    expect(chargeById(s, placed.bombId)?.timer).toBe(SIM.chainTicks);

    const log = runTo(s, placed.tick + SIM.chainTicks);
    expect(eventsOf(log, 'explosion').map((e) => [e.bombId, e.tick])).toEqual([
      [placed.bombId, placed.tick + SIM.chainTicks],
    ]);
    expect(p.alive).toBe(true);
  });

  it('the chained charge keeps its own owner, range and pierce, and its owner gets the kills', () => {
    const s = newGame(FIELD, { players: 3 });
    const victim = teleport(s, 2, 8, 8);
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });
    const chained = stageCharge(s, 1, 8, 5, { range: 3, pierce: true });

    const log = run(s, 1 + SIM.chainTicks);
    const explosion = eventsOf(log, 'explosion').find((e) => e.bombId === chained.id);
    expect(explosion).toMatchObject({ owner: 1, range: 3, pierce: true, tick: 1 + SIM.chainTicks });
    expect(explosion?.reach[DIR.Down]).toBe(3);
    expect(victim.alive).toBe(false);
    expect(victim.killedBy).toBe(1);
    expect(victim.deathTick).toBe(1 + SIM.chainTicks);
    expect([player(s, 0).kills, player(s, 1).kills]).toEqual([0, 1]);
  });

  it('a charge outside every blast keeps its natural fuse', () => {
    const s = newGame(FIELD);
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });
    // Three cells away along the row, and one diagonal step away: neither is reached.
    const far = stageCharge(s, 1, 9, 5, { timer: 40 });
    const diagonal = stageCharge(s, 1, 7, 6, { timer: 50 });
    const log = run(s, 60);
    const explosions = eventsOf(log, 'explosion');
    expect(explosions.find((e) => e.bombId === far.id)?.tick).toBe(40);
    expect(explosions.find((e) => e.bombId === diagonal.id)?.tick).toBe(50);
  });
});
