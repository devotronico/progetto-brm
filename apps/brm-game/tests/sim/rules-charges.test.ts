/**
 * RULES · CHARGES: placement, capacity, fuse and pass-through
 * (see the header of src/sim/types.ts). Kicking has its own file.
 */
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/config';
import { DIR } from '../../src/sim/types';
import {
  BOMB,
  FIELD,
  OPEN,
  chargeAt,
  chargeById,
  eventsOf,
  go,
  newGame,
  only,
  player,
  run,
  runTo,
  stageCharge,
  stageFlame,
  step,
  teleport,
  theEvent,
  ticksToCover,
  walkStep,
} from './helpers';

describe('charges · placement', () => {
  it('lays a resting charge on the player cell with the full fuse and a copy of the player stats', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 4, 3);
    p.range = 4;
    p.pierce = true;
    run(s, 4);
    const id = s.nextId;

    const events = step(s, only(0, BOMB));

    expect(s.bombs).toEqual([
      {
        id,
        owner: 0,
        x: 4,
        y: 3,
        slideDir: null,
        timer: SIM.bombFuseTicks,
        fuseTicks: SIM.bombFuseTicks,
        placedTick: 5,
        range: 4,
        pierce: true,
        passThrough: [0],
        mine: false,
        firecracker: false,
      },
    ]);
    expect(events).toEqual([{ type: 'bombPlaced', tick: 5, bombId: id, owner: 0, cx: 4, cy: 3 }]);
    expect(p.activeBombs).toBe(1);
    expect(s.nextId).toBe(id + 1);
  });

  it('starts every player with SIM.startBombs slots and SIM.startRange', () => {
    const s = newGame(OPEN);
    step(s, [BOMB, BOMB]);
    expect(s.bombs.map((b) => [b.owner, b.range, b.pierce])).toEqual([
      [0, SIM.startRange, false],
      [1, SIM.startRange, false],
    ]);
    expect(s.bombs.map((b) => [b.x, b.y])).toEqual([
      [1, 1],
      [7, 5],
    ]);
  });

  it('gives ascending ids in player order when several players place on the same tick', () => {
    const s = newGame(OPEN, { players: 4 });
    const events = step(s, [BOMB, BOMB, BOMB, BOMB]);
    const placed = eventsOf(events, 'bombPlaced');
    expect(placed.map((e) => e.owner)).toEqual([0, 1, 2, 3]);
    const ids = s.bombs.map((b) => b.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(new Set(ids).size).toBe(4);
    expect(s.bombs.map((b) => b.owner)).toEqual([0, 1, 2, 3]);
  });

  it('uses the cell the player is on when it stands between two centres', () => {
    const cases = [
      { x: 3.4, y: 3, cx: 3, cy: 3 },
      { x: 3.6, y: 3, cx: 4, cy: 3 },
      { x: 4, y: 2.4, cx: 4, cy: 2 },
      { x: 4, y: 2.6, cx: 4, cy: 3 },
    ];
    for (const c of cases) {
      const s = newGame(OPEN);
      teleport(s, 0, c.x, c.y);
      const placed = theEvent(step(s, only(0, BOMB)), 'bombPlaced');
      expect([placed.cx, placed.cy]).toEqual([c.cx, c.cy]);
      expect(s.bombs.map((b) => [b.x, b.y])).toEqual([[c.cx, c.cy]]);
      expect(s.bombs[0]?.passThrough).toEqual([0]);
    }
  });

  it('moves first and places afterwards within the same tick', () => {
    const s = newGame(OPEN);
    // Half a step short of the midpoint between cells 3 and 4: the move of this tick crosses it.
    teleport(s, 0, 3.5 - walkStep() / 2, 3);
    const placed = theEvent(step(s, only(0, go(DIR.Right, null, true))), 'bombPlaced');
    expect([placed.cx, placed.cy]).toEqual([4, 3]);
  });

  it('copies range and pierce when the charge is placed, not when it explodes', () => {
    const s = newGame(FIELD);
    const p = teleport(s, 0, 6, 5);
    const placed = theEvent(step(s, only(0, BOMB)), 'bombPlaced');
    teleport(s, 0, 1, 1);
    p.range = SIM.startRange + 3;
    p.pierce = true;

    const log = runTo(s, placed.tick + SIM.bombFuseTicks);
    const explosion = theEvent(log, 'explosion');
    expect(explosion).toMatchObject({ bombId: placed.bombId, range: SIM.startRange, pierce: false });
    expect(explosion.reach).toEqual([SIM.startRange, SIM.startRange, SIM.startRange, SIM.startRange]);
  });

  it('places nothing without the bomb input', () => {
    const s = newGame(OPEN);
    const events = run(s, 30, only(0, go(DIR.Right)));
    expect(events).toEqual([]);
    expect(s.bombs).toEqual([]);
  });
});

describe('charges · capacity', () => {
  for (const capacity of new Set([SIM.startBombs, 2, 5, SIM.maxBombs])) {
    it(`a player with ${capacity} slot(s) can have exactly ${capacity} charge(s) on the field`, () => {
      const s = newGame(FIELD);
      const p = player(s, 0);
      p.maxBombs = capacity;
      for (let i = 0; i < capacity + 2; i++) {
        teleport(s, 0, 1 + i, 5);
        const placed = eventsOf(step(s, only(0, BOMB)), 'bombPlaced');
        expect(placed).toHaveLength(i < capacity ? 1 : 0);
        expect(p.activeBombs).toBe(Math.min(i + 1, capacity));
      }
      expect(s.bombs).toHaveLength(capacity);
      expect(s.bombs.every((b) => b.owner === 0)).toBe(true);
    });
  }

  it('capacity is counted per player', () => {
    const s = newGame(OPEN);
    step(s, [BOMB, BOMB]);
    teleport(s, 0, 3, 3);
    teleport(s, 1, 5, 3);
    const events = step(s, [BOMB, BOMB]);
    expect(events).toEqual([]);
    expect([player(s, 0).activeBombs, player(s, 1).activeBombs]).toEqual([1, 1]);
  });

  it('gives the slot back on the tick of the explosion, so the next charge can be placed one tick later', () => {
    const s = newGame(FIELD);
    const p = teleport(s, 0, 6, 5);
    const placed = theEvent(step(s, only(0, BOMB)), 'bombPlaced');
    teleport(s, 0, 1, 1);

    // Holding the button all along: the only slot is taken until the charge goes off.
    const waiting = runTo(s, placed.tick + SIM.bombFuseTicks - 1, only(0, BOMB));
    expect(waiting).toEqual([]);
    expect(p.activeBombs).toBe(1);

    // Placement (tick order 2) comes before the explosion (tick order 6) of the same tick.
    const boom = step(s, only(0, BOMB));
    expect(boom.map((e) => e.type)).toEqual(['explosion']);
    expect(p.activeBombs).toBe(0);
    expect(s.bombs).toEqual([]);

    const next = step(s, only(0, BOMB));
    expect(next.map((e) => e.type)).toEqual(['bombPlaced']);
    expect(p.activeBombs).toBe(1);
    expect(chargeAt(s, 1, 1)?.timer).toBe(SIM.bombFuseTicks);
  });

  it('holding the button while walking lays a charge on each new cell while slots last', () => {
    const s = newGame(FIELD);
    const p = teleport(s, 0, 2.01, 5);
    p.maxBombs = 3;
    const log = run(s, ticksToCover(2.5, walkStep()), only(0, go(DIR.Right, null, true)));
    const placed = eventsOf(log, 'bombPlaced');
    // Cell 2 at once, cell 3 once x reaches 2.5, cell 4 once x reaches 3.5, then the slots are used up.
    expect(placed.map((e) => e.cx)).toEqual([2, 3, 4]);
    expect(placed.map((e) => e.tick)).toEqual([1, ticksToCover(0.49, walkStep()), ticksToCover(1.49, walkStep())]);
    expect(p.activeBombs).toBe(3);
    // Its own fresh charges never stopped it.
    expect(p.x).toBeCloseTo(2.01 + ticksToCover(2.5, walkStep()) * walkStep(), 9);
  });
});

describe('charges · occupied cells', () => {
  it('cannot place on a cell that already holds a charge, its own or not', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 4, 3);
    p.maxBombs = 3;
    const q = teleport(s, 1, 4, 3);
    step(s, only(0, BOMB));

    const events = run(s, 3, [BOMB, BOMB]);
    expect(events).toEqual([]);
    expect(s.bombs).toHaveLength(1);
    expect(p.activeBombs).toBe(1);
    expect(q.activeBombs).toBe(0);
  });

  it('the occupied cell is the rounded position: half a tile further the next cell is free', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 4, 3);
    p.maxBombs = 2;
    step(s, only(0, BOMB));

    teleport(s, 0, 4.4, 3);
    expect(step(s, only(0, BOMB))).toEqual([]);

    teleport(s, 0, 4.6, 3);
    const placed = theEvent(step(s, only(0, BOMB)), 'bombPlaced');
    expect([placed.cx, placed.cy]).toEqual([5, 3]);
    expect(s.bombs.map((b) => b.x)).toEqual([4, 5]);
  });

  it('a dead player places nothing', () => {
    const s = newGame(OPEN, { players: 3 });
    teleport(s, 2, 4, 3);
    stageFlame(s, 4, 3, 0);
    step(s);
    expect(player(s, 2).alive).toBe(false);
    const events = run(s, 5, only(2, BOMB));
    expect(events).toEqual([]);
    expect(s.bombs).toEqual([]);
  });
});

describe('charges · fuse', () => {
  it('does not tick on the placement tick, loses one tick per step and explodes on tick T + bombFuseTicks', () => {
    const s = newGame(FIELD);
    run(s, 36);
    teleport(s, 0, 6, 5);
    const placed = theEvent(step(s, only(0, BOMB)), 'bombPlaced');
    const placedTick = s.tick;
    expect(placedTick).toBe(37);
    teleport(s, 0, 1, 1);

    for (let k = 0; k < SIM.bombFuseTicks; k++) {
      // State after tick T + k.
      expect(chargeById(s, placed.bombId)).toMatchObject({
        timer: SIM.bombFuseTicks - k,
        fuseTicks: SIM.bombFuseTicks,
        placedTick,
      });
      const events = step(s);
      if (k < SIM.bombFuseTicks - 1) expect(events).toEqual([]);
      else
        expect(theEvent(events, 'explosion')).toMatchObject({
          tick: placedTick + SIM.bombFuseTicks,
          bombId: placed.bombId,
        });
    }
    expect(s.tick).toBe(placedTick + SIM.bombFuseTicks);
    expect(s.bombs).toEqual([]);
  });

  it('charges placed on different ticks explode in the order they were placed, each after its own fuse', () => {
    const s = newGame(FIELD, { players: 4 });
    const cells = [
      [3, 3],
      [9, 3],
      [3, 7],
      [9, 7],
    ] as const;
    const placedAt: number[] = [];
    for (const [i, [cx, cy]] of cells.entries()) {
      run(s, 3 + i);
      teleport(s, i, cx, cy);
      step(s, only(i, BOMB));
      placedAt.push(s.tick);
      // Back to a corner that no blast of this test reaches.
      teleport(s, i, i % 2 === 0 ? 1 : 11, i < 2 ? 1 : 9);
    }
    const log = run(s, SIM.bombFuseTicks + 5);
    const explosions = eventsOf(log, 'explosion');
    expect(explosions.map((e) => e.owner)).toEqual([0, 1, 2, 3]);
    expect(explosions.map((e) => e.tick)).toEqual(placedAt.map((t) => t + SIM.bombFuseTicks));
    expect(s.players.every((p) => p.alive && p.activeBombs === 0)).toBe(true);
  });

  it('the charge of a dead owner still explodes on time', () => {
    const s = newGame(FIELD, { players: 3 });
    teleport(s, 2, 6, 5);
    const placed = theEvent(step(s, only(2, BOMB)), 'bombPlaced');
    // The owner dies far away from its charge (a flame on the charge itself would chain it).
    const owner = teleport(s, 2, 2, 8);
    stageFlame(s, 2, 8, 0);
    step(s);
    expect(owner.alive).toBe(false);
    expect(owner.activeBombs).toBe(1);

    const log = runTo(s, placed.tick + SIM.bombFuseTicks);
    expect(theEvent(log, 'explosion')).toMatchObject({ tick: placed.tick + SIM.bombFuseTicks, owner: 2 });
    expect(owner.activeBombs).toBe(0);
  });
});

describe('charges · pass-through', () => {
  it('the owner may walk off its fresh charge and loses the right on the tick it no longer overlaps the cell', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 3);
    const placed = theEvent(step(s, only(0, BOMB)), 'bombPlaced');
    // Overlap means |x - cx| < 1: it ends on the tick the player has covered one full tile.
    const clear = ticksToCover(1, walkStep());

    run(s, clear - 1, only(0, go(DIR.Right)));
    expect(p.x).toBeCloseTo(3 + (clear - 1) * walkStep(), 9);
    expect(chargeById(s, placed.bombId)?.passThrough).toEqual([0]);

    step(s, only(0, go(DIR.Right)));
    expect(p.x).toBeCloseTo(3 + clear * walkStep(), 9);
    expect(chargeById(s, placed.bombId)?.passThrough).toEqual([]);

    // The way back is closed: it stops on the centre of the neighbouring cell.
    run(s, 30, only(0, go(DIR.Left)));
    expect([p.x, p.y]).toEqual([4, 3]);
    expect(p.moving).toBe(false);
    expect(p.facing).toBe(DIR.Left);
  });

  it('stopping exactly one tile away is already clear', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 3);
    step(s, only(0, BOMB));
    teleport(s, 0, 4, 3);
    step(s);
    expect(chargeAt(s, 3, 3)?.passThrough).toEqual([]);
    run(s, 10, only(0, go(DIR.Left)));
    expect(p.x).toBe(4);
  });

  it('turning back before being clear walks straight through the charge', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 3);
    step(s, only(0, BOMB));
    run(s, 8, only(0, go(DIR.Right)));
    expect(p.x).toBeCloseTo(3 + 8 * walkStep(), 9);

    run(s, 20, only(0, go(DIR.Left)));
    expect(p.x).toBeCloseTo(3 - 12 * walkStep(), 9);
    expect(chargeAt(s, 3, 3)?.passThrough).toEqual([0]);
  });

  it('every living player overlapping the cell at placement may walk through, the others are blocked', () => {
    const s = newGame(OPEN, { players: 4 });
    teleport(s, 0, 4, 3);
    const beside = teleport(s, 1, 4.6, 3);
    const above = teleport(s, 2, 4, 2.2);
    const oneTileAway = teleport(s, 3, 5, 3);

    step(s, only(0, BOMB));
    expect([...(chargeAt(s, 4, 3)?.passThrough ?? [])].sort()).toEqual([0, 1, 2]);

    // 1 walks left and 2 walks down, both through the charge; 3 pushes against it.
    run(s, 70, [null, go(DIR.Left), go(DIR.Down), go(DIR.Left)]);
    expect([beside.x, beside.y]).toEqual([1, 3]);
    expect([above.x, above.y]).toEqual([4, 5]);
    expect([oneTileAway.x, oneTileAway.y]).toEqual([5, 3]);
    expect(chargeAt(s, 4, 3)?.passThrough).toEqual([0]);

    // Having left, the bystanders are locked out like anybody else.
    run(s, 70, [null, go(DIR.Right), go(DIR.Up), null]);
    expect([beside.x, beside.y]).toEqual([3, 3]);
    expect([above.x, above.y]).toEqual([4, 4]);
  });

  it('a dead player lying on the cell is not listed', () => {
    const s = newGame(OPEN, { players: 3 });
    teleport(s, 2, 4, 3);
    stageFlame(s, 4, 3, 1);
    step(s);
    expect(player(s, 2).alive).toBe(false);
    step(s);

    teleport(s, 0, 4, 3);
    step(s, only(0, BOMB));
    expect(chargeAt(s, 4, 3)?.passThrough).toEqual([0]);
  });

  it('the right is per charge: standing on its own charge does not open the one next to it', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 3);
    stageCharge(s, 1, 4, 3);
    step(s, only(0, BOMB));
    run(s, 20, only(0, go(DIR.Right)));
    expect([p.x, p.y]).toEqual([3, 3]);
    expect(chargeAt(s, 3, 3)?.passThrough).toEqual([0]);
    expect(chargeAt(s, 4, 3)?.passThrough).toEqual([]);
  });
});
