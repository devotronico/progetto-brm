/**
 * RULES · things that happen on the same tick (see the header of src/sim/types.ts):
 *   "2. Players, in index order: movement, then charge placement."
 *   "6. … charges at 0 explode in ascending id order." · "8. Pickups"
 *   "Explosion of a charge on cell C … a flame appears on C and then, … in each of
 *    the 4 directions, on up to R cells: … Empty / Pit → flame; any pickup lying
 *    there is destroyed"
 * Simultaneous kicks are in rules-kick, simultaneous pickups in rules-pickups,
 * simultaneous deaths in rules-damage and rules-round-end.
 */
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/config';
import { DIR } from '../../src/sim/types';
import {
  BOMB,
  OPEN,
  chargeAt,
  dropPickup,
  eventsOf,
  go,
  newGame,
  only,
  pickupAt,
  player,
  run,
  stageCharge,
  step,
  teleport,
  theEvent,
  walkStep,
} from './helpers';

describe('same tick · charges', () => {
  it('two players asking for a charge on the same cell: the lower index lays it, the other keeps its slot and may walk through', () => {
    for (const order of [
      [0, 1],
      [1, 0],
    ] as const) {
      const s = newGame(OPEN);
      teleport(s, order[0], 4, 3);
      teleport(s, order[1], 4.3, 3);
      const events = step(s, [BOMB, BOMB]);
      expect(eventsOf(events, 'bombPlaced').map((e) => [e.owner, e.cx, e.cy])).toEqual([[0, 4, 3]]);
      expect(s.players.map((p) => p.activeBombs)).toEqual([1, 0]);
      expect(chargeAt(s, 4, 3)?.passThrough).toEqual([0, 1]);
    }
  });

  it('index order (tick order 2): a charge laid by a lower index blocks a higher index stepping in, but not the other way round', () => {
    // Player 0 lays, player 1 steps in: player 1 moves after the charge exists and is blocked.
    const a = newGame(OPEN);
    teleport(a, 0, 3, 3);
    const late = teleport(a, 1, 4, 3);
    step(a, [BOMB, go(DIR.Left)]);
    expect(late.x).toBe(4);
    expect(chargeAt(a, 3, 3)?.passThrough).toEqual([0]);

    // Player 1 lays, player 0 steps in: player 0 has already moved into the cell and is listed.
    const b = newGame(OPEN);
    const early = teleport(b, 0, 4, 3);
    teleport(b, 1, 3, 3);
    step(b, [go(DIR.Left), BOMB]);
    expect(early.x).toBeCloseTo(4 - walkStep(), 9);
    expect(chargeAt(b, 3, 3)?.passThrough).toEqual([0, 1]);
    run(b, 60, only(0, go(DIR.Left)));
    expect(early.x).toBe(1);
  });
});

describe('same tick · pickups and blasts', () => {
  it('a pickup flamed on the tick a player steps onto it is destroyed, not collected (tick order 6 before 8)', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 4.5 - walkStep() / 2, 3);
    p.invulnTicks = 10;
    const pickup = dropPickup(s, 'range', 5, 3);
    stageCharge(s, 1, 5, 1, { timer: 1, range: 2 });

    const events = step(s, only(0, go(DIR.Right)));

    expect(Math.round(p.x)).toBe(5);
    expect(theEvent(events, 'pickupDestroyed')).toMatchObject({ pickupId: pickup.id, cx: 5, cy: 3 });
    expect(eventsOf(events, 'pickupCollected')).toEqual([]);
    expect(p.range).toBe(SIM.startRange);
  });

  it('current behaviour: an explosion also destroys a pickup lying under the charge itself', () => {
    const s = newGame(OPEN);
    const pickup = dropPickup(s, 'bomb', 4, 3);
    stageCharge(s, 1, 4, 3, { timer: 1 });
    const events = step(s);
    expect(theEvent(events, 'pickupDestroyed')).toMatchObject({ pickupId: pickup.id, cx: 4, cy: 3 });
    expect(pickupAt(s, 4, 3)).toBeUndefined();
  });

  it('players do not block each other and pick up nothing from a shared cell twice', () => {
    const s = newGame(OPEN, { players: 3 });
    for (const i of [0, 1, 2]) teleport(s, i, 4, 3);
    dropPickup(s, 'speed', 4, 3);
    const events = step(s);
    expect(eventsOf(events, 'pickupCollected')).toHaveLength(1);
    expect(s.players.map((q) => q.speedLevel).reduce((a, b) => a + b, 0)).toBe(1);
    expect(player(s, 0).alive && player(s, 1).alive && player(s, 2).alive).toBe(true);
  });
});
