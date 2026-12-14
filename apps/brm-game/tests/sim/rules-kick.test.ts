/**
 * RULES · KICK and SLIDING CHARGES (see the header of src/sim/types.ts):
 *   "Kick: a player with `kick`, standing exactly on a cell centre, whose move is
 *    blocked by a resting charge on the next cell (and who is not in its
 *    passThrough list) sends it sliding in that direction — provided the cell
 *    beyond is free for it. The player does not move on that tick."
 *   "A sliding charge moves SIM.bombSlideSpeed tiles/s. Each time it is on a cell
 *    centre it checks the next cell and stops (resting, snapped to the centre)
 *    when that cell is not Empty, holds another charge, or is overlapped by a
 *    living player. Pickups do not stop it."
 */
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/config';
import { ALL_DIRS, CELL, DIR, DIR_DX, DIR_DY, type BombState, type GameState } from '../../src/sim/types';
import {
  BOMB,
  FIELD,
  SLIDE_STEP,
  chargeById,
  dropPickup,
  eventsOf,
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
  stageFlame,
  step,
  teleport,
  theEvent,
  ticksToCover,
  walkStep,
  type Logged,
} from './helpers';

const DIR_NAMES = ['Up', 'Right', 'Down', 'Left'] as const;

/** Ticks a kicked charge needs to slide over `cells` cells. */
const slideTicks = (cells: number): number => ticksToCover(cells, SLIDE_STEP);

/**
 * FIELD (row 5 is free from x = 1 to x = 11, x = 12 is the border): player 0 with
 * `kick` on (3,5) and a resting charge of player 1 right in front of it on (4,5).
 */
function kickRow(): { s: GameState; charge: BombState } {
  const s = newGame(FIELD);
  teleport(s, 0, 3, 5).kick = true;
  const charge = stageCharge(s, 1, 4, 5);
  return { s, charge };
}

/** Kicks the charge of `kickRow` to the right, then lets `ticks` more ticks pass. */
function kickAndWait(s: GameState, ticks: number): Logged[] {
  return [...step(s, only(0, go(DIR.Right))), ...run(s, ticks)];
}

function expectResting(charge: BombState, cx: number, cy: number): void {
  expect(charge.slideDir).toBeNull();
  expect([charge.x, charge.y]).toEqual([cx, cy]);
}

/** Things that are "not Empty, hold another charge, or are overlapped by a living player". */
const BLOCKERS: { name: string; stage: (s: GameState, cx: number, cy: number) => void }[] = [
  { name: 'an inner wall', stage: (s, cx, cy) => setCell(s, cx, cy, CELL.Wall) },
  { name: 'a crate', stage: (s, cx, cy) => setCrate(s, cx, cy) },
  {
    name: 'a burning crate',
    stage: (s, cx, cy) => {
      setCrate(s, cx, cy);
      s.burning.push({ cx, cy, timer: 200 });
    },
  },
  { name: 'a pit', stage: (s, cx, cy) => setCell(s, cx, cy, CELL.Pit) },
  { name: 'another charge', stage: (s, cx, cy) => void stageCharge(s, 0, cx, cy) },
  { name: 'a living player standing on it', stage: (s, cx, cy) => void teleport(s, 1, cx, cy) },
  { name: 'a living player half-way into it', stage: (s, cx, cy) => void teleport(s, 1, cx + 0.5, cy) },
];

describe('kick · who kicks', () => {
  it('a player with kick, on a centre and blocked by a resting charge, sends it sliding and stays where it is', () => {
    const { s, charge } = kickRow();
    const p = player(s, 0);

    const events = step(s, only(0, go(DIR.Right)));

    expect(events).toEqual([{ type: 'bombKicked', tick: 1, bombId: charge.id, by: 0, dir: DIR.Right, cx: 4, cy: 5 }]);
    expect([p.x, p.y]).toEqual([3, 5]);
    expect(p.moving).toBe(false);
    expect(p.facing).toBe(DIR.Right);
    expect(charge.slideDir).toBe(DIR.Right);
    // Sliding charges advance in tick order 3, after the players: the charge already moved.
    expect([charge.x, charge.y]).toEqual([4 + SLIDE_STEP, 5]);
  });

  it('without kick the player is simply blocked', () => {
    const { s, charge } = kickRow();
    const p = player(s, 0);
    p.kick = false;
    expect(run(s, 10, only(0, go(DIR.Right)))).toEqual([]);
    expectResting(charge, 4, 5);
    expect([p.x, p.y]).toEqual([3, 5]);
  });

  it('a player between two centres cannot kick', () => {
    const { s, charge } = kickRow();
    const p = teleport(s, 0, 3.4, 5);
    expect(run(s, 5, only(0, go(DIR.Right)))).toEqual([]);
    expectResting(charge, 4, 5);
    expect([p.x, p.y]).toEqual([3.4, 5]);
  });

  it('a player off the row of the charge does not kick: the lane beside the charge is not open', () => {
    const { s, charge } = kickRow();
    setCell(s, 4, 4, CELL.Wall);
    const p = teleport(s, 0, 3, 4.9);
    expect(run(s, 5, only(0, go(DIR.Right)))).toEqual([]);
    expectResting(charge, 4, 5);
    expect([p.x, p.y]).toEqual([3, 4.9]);
  });

  it('a player in the passThrough list of the charge walks into it instead of kicking it', () => {
    const { s, charge } = kickRow();
    charge.passThrough = [0];
    const p = player(s, 0);
    expect(step(s, only(0, go(DIR.Right)))).toEqual([]);
    expect(p.x).toBeCloseTo(3 + walkStep(), 9);
    expectResting(charge, 4, 5);
  });

  it('a dead player kicks nothing', () => {
    const { s, charge } = kickRow();
    player(s, 0).alive = false;
    expect(eventsOf(run(s, 5, only(0, go(DIR.Right))), 'bombKicked')).toEqual([]);
    expectResting(charge, 4, 5);
  });

  it('a charge that is already sliding cannot be kicked: it just blocks', () => {
    const s = newGame(FIELD);
    const p = teleport(s, 0, 6, 4);
    p.kick = true;
    const charge = stageCharge(s, 1, 6, 5);
    charge.slideDir = DIR.Right;

    const events = step(s, only(0, go(DIR.Down)));

    expect(eventsOf(events, 'bombKicked')).toEqual([]);
    expect([p.x, p.y]).toEqual([6, 4]);
    expect(p.facing).toBe(DIR.Down);
    expect(charge.slideDir).toBe(DIR.Right);
    expect(charge.x).toBe(6 + SLIDE_STEP);
  });

  it('the kicker does not move on the kick tick, not even with a fallback direction', () => {
    const { s } = kickRow();
    const p = player(s, 0);
    const events = step(s, only(0, go(DIR.Right, DIR.Up)));
    expect(eventsOf(events, 'bombKicked')).toHaveLength(1);
    expect([p.x, p.y]).toEqual([3, 5]);
    expect(p.facing).toBe(DIR.Right);
    expect(p.moving).toBe(false);
  });

  it('current behaviour: a kick made through the fallback direction leaves the player facing the primary one', () => {
    // "If the primary direction produces no displacement at all and `input.alt` is set, the same
    //  procedure is tried with `alt` (and `facing` follows it if it moves)": a kick is no move.
    const s = newGame(FIELD);
    const p = teleport(s, 0, 3, 1);
    p.kick = true;
    stageCharge(s, 1, 4, 1);
    const events = step(s, only(0, go(DIR.Up, DIR.Right)));
    expect(theEvent(events, 'bombKicked')).toMatchObject({ by: 0, dir: DIR.Right, cx: 4, cy: 1 });
    expect([p.x, p.y]).toEqual([3, 1]);
    expect(p.facing).toBe(DIR.Up);
  });

  it('current behaviour: a player reaching the centre during the tick kicks on that same tick, after moving', () => {
    const { s, charge } = kickRow();
    const p = teleport(s, 0, 3 - walkStep() / 2, 5);
    const events = step(s, only(0, go(DIR.Right)));
    expect(theEvent(events, 'bombKicked')).toMatchObject({ bombId: charge.id, by: 0, cx: 4, cy: 5 });
    expect(p.x).toBe(3);
    expect(p.moving).toBe(true);
  });
});

describe('kick · the cell beyond must be free for the charge', () => {
  for (const blocker of BLOCKERS) {
    it(`no kick when the cell beyond holds ${blocker.name}`, () => {
      const { s, charge } = kickRow();
      blocker.stage(s, 5, 5);
      const p = player(s, 0);
      expect(run(s, 5, only(0, go(DIR.Right)))).toEqual([]);
      expectResting(charge, 4, 5);
      expect([p.x, p.y]).toEqual([3, 5]);
      expect(p.facing).toBe(DIR.Right);
    });
  }

  it('no kick into the border wall', () => {
    const s = newGame(FIELD);
    teleport(s, 0, 10, 5).kick = true;
    const charge = stageCharge(s, 1, 11, 5);
    expect(run(s, 5, only(0, go(DIR.Right)))).toEqual([]);
    expectResting(charge, 11, 5);
  });

  it('a pickup, a dead player or a flame beyond do not prevent the kick', () => {
    const stagings: ((s: GameState) => void)[] = [
      (s) => void dropPickup(s, 'bomb', 5, 5),
      (s) => {
        teleport(s, 1, 5, 5).alive = false;
      },
      (s) => stageFlame(s, 5, 5, 1, 50),
    ];
    for (const stage of stagings) {
      const { s, charge } = kickRow();
      stage(s);
      expect(eventsOf(step(s, only(0, go(DIR.Right))), 'bombKicked')).toHaveLength(1);
      expect(charge.slideDir).toBe(DIR.Right);
    }
  });
});

describe('kick · sliding', () => {
  it(`slides SIM.bombSlideSpeed (${SIM.bombSlideSpeed}) tiles per second along its row`, () => {
    const { s, charge } = kickRow();
    const xs: number[] = [];
    step(s, only(0, go(DIR.Right)));
    xs.push(charge.x);
    for (let t = 2; t <= slideTicks(7); t++) {
      step(s);
      xs.push(charge.x);
    }
    expect(xs).toEqual(xs.map((_, i) => 4 + (i + 1) * SLIDE_STEP));
    expect(charge.y).toBe(5);
    expect(charge.slideDir).toBe(DIR.Right);
  });

  for (const dir of ALL_DIRS) {
    it(`kicked ${DIR_NAMES[dir]}, it slides to the border and rests on the last free centre`, () => {
      const s = newGame(FIELD);
      teleport(s, 0, 6 - DIR_DX[dir]!, 5 - DIR_DY[dir]!).kick = true;
      const charge = stageCharge(s, 1, 6, 5);
      // FIELD's free interior spans x = 1..11 and y = 1..9.
      const rest = {
        cx: dir === DIR.Right ? 11 : dir === DIR.Left ? 1 : 6,
        cy: dir === DIR.Down ? 9 : dir === DIR.Up ? 1 : 5,
      };
      const cells = Math.abs(rest.cx - 6) + Math.abs(rest.cy - 5);

      const log = [...step(s, only(0, go(dir))), ...run(s, slideTicks(cells) + 10)];

      expect(theEvent(log, 'bombKicked')).toMatchObject({ tick: 1, dir, cx: 6, cy: 5 });
      // Kicked on tick 1 it reaches the last centre after `slideTicks(cells)` advances and
      // finds the way closed when it checks again on the following tick.
      expect(eventsOf(log, 'bombStopped')).toEqual([
        { type: 'bombStopped', tick: 1 + slideTicks(cells), bombId: charge.id, cx: rest.cx, cy: rest.cy },
      ]);
      expectResting(charge, rest.cx, rest.cy);
    });
  }

  for (const blocker of BLOCKERS) {
    it(`comes to rest on the centre in front of ${blocker.name}`, () => {
      const { s, charge } = kickRow();
      blocker.stage(s, 8, 5);
      const log = kickAndWait(s, slideTicks(3) + 10);
      expect(eventsOf(log, 'bombStopped')).toEqual([
        { type: 'bombStopped', tick: 1 + slideTicks(3), bombId: charge.id, cx: 7, cy: 5 },
      ]);
      expectResting(charge, 7, 5);
    });
  }

  it('slides over a pickup and leaves it where it is', () => {
    const { s, charge } = kickRow();
    const pickup = dropPickup(s, 'range', 8, 5);
    const log = kickAndWait(s, slideTicks(7) + 5);
    expect(theEvent(log, 'bombStopped')).toMatchObject({ tick: 1 + slideTicks(7), cx: 11, cy: 5 });
    expectResting(charge, 11, 5);
    expect(pickupAt(s, 8, 5)).toEqual(pickup);
    expect(log.filter((e) => e.type.startsWith('pickup'))).toEqual([]);
  });

  it('a dead player in the way does not stop it', () => {
    const { s, charge } = kickRow();
    teleport(s, 1, 8, 5).alive = false;
    const log = kickAndWait(s, slideTicks(7) + 5);
    expect(theEvent(log, 'bombStopped')).toMatchObject({ cx: 11, cy: 5 });
    expectResting(charge, 11, 5);
  });

  it('the fuse keeps burning while it slides, and it explodes on the cell it is on at that moment', () => {
    const s = newGame(FIELD);
    teleport(s, 0, 3, 5).kick = true;
    const charge = stageCharge(s, 1, 4, 5, { timer: 18 });
    const log = kickAndWait(s, 20);
    expect(theEvent(log, 'explosion')).toMatchObject({
      tick: 18,
      bombId: charge.id,
      cx: Math.round(4 + 18 * SLIDE_STEP),
      cy: 5,
    });
    expect(chargeById(s, charge.id)).toBeUndefined();
    expect(eventsOf(log, 'bombStopped')).toEqual([]);
    expect(player(s, 1).activeBombs).toBe(0);
  });

  it('a blast reaching a sliding charge flames its cell and stops there; the charge goes off chainTicks later, wherever it has slid to', () => {
    const s = newGame(FIELD);
    teleport(s, 0, 3, 5).kick = true;
    const sliding = stageCharge(s, 1, 4, 5);
    // Goes off on tick 31, when the sliding charge is at x = 4 + 31/8 = 7.875, i.e. on cell (8,5).
    const other = stageCharge(s, 1, 8, 3, { timer: 31, range: 2 });

    const log = kickAndWait(s, 40);

    const [first, second] = eventsOf(log, 'explosion');
    expect(first).toMatchObject({ tick: 31, bombId: other.id });
    expect(first?.reach[DIR.Down]).toBe(2);
    expect(first?.cells).toContainEqual({ cx: 8, cy: 5 });
    expect(second).toMatchObject({
      tick: 31 + SIM.chainTicks,
      bombId: sliding.id,
      cx: Math.round(4 + (31 + SIM.chainTicks) * SLIDE_STEP),
      cy: 5,
    });
    expect(eventsOf(log, 'bombStopped')).toEqual([]);
  });

  it('current behaviour: a sliding charge that slides off the flamed cell before the next tick is not chained', () => {
    const s = newGame(FIELD);
    teleport(s, 0, 3, 5).kick = true;
    const sliding = stageCharge(s, 1, 4, 5);
    // Goes off on tick 35 (sliding charge at 8.375, cell 8); one tick later it is at 8.5, cell 9.
    const other = stageCharge(s, 1, 8, 3, { timer: 35, range: 2 });

    const log = kickAndWait(s, 39);

    const explosion = theEvent(log, 'explosion');
    expect(explosion.bombId).toBe(other.id);
    expect(explosion.cells).toContainEqual({ cx: 8, cy: 5 });
    expect(chargeById(s, sliding.id)?.timer).toBe(SIM.bombFuseTicks - 40);
  });

  it('a charge sliding onto a burning cell is chained from the first tick it stands on the flame', () => {
    const { s, charge } = kickRow();
    stageFlame(s, 8, 5, 0, 60);
    const log = kickAndWait(s, 40);
    // Cell 8 starts at x = 7.5, i.e. 3.5 tiles from the start; the clamp and the countdown of
    // tick order 6 both happen on that first tick.
    const onFlame = ticksToCover(3.5, SLIDE_STEP);
    expect(theEvent(log, 'explosion')).toMatchObject({
      tick: onFlame + SIM.chainTicks - 1,
      bombId: charge.id,
      cx: 8,
      cy: 5,
    });
  });
});

describe('kick · pass-through', () => {
  it('the player standing on the kicked charge keeps the right to cross it only while it still overlaps it; nobody else is added', () => {
    const s = newGame(FIELD);
    teleport(s, 1, 4, 5);
    const placed = theEvent(step(s, only(1, BOMB)), 'bombPlaced');
    const charge = chargeById(s, placed.bombId)!;
    expect(charge.passThrough).toEqual([1]);
    teleport(s, 0, 3, 5).kick = true;

    expect(theEvent(step(s, only(0, go(DIR.Right))), 'bombKicked').by).toBe(0);
    const lists: number[][] = [[...charge.passThrough]];
    for (let i = 0; i < 9; i++) {
      step(s);
      lists.push([...charge.passThrough]);
    }

    // After the k-th advance the charge is k/8 tiles away from player 1, still on (4,5).
    expect(lists).toEqual(lists.map((_, k) => ((k + 1) * SLIDE_STEP < 1 ? [1] : [])));
  });
});

describe('kick · several players', () => {
  it('two players pushing the same charge from opposite sides: neither kick goes through', () => {
    const s = newGame(FIELD);
    teleport(s, 0, 5, 5).kick = true;
    teleport(s, 1, 7, 5).kick = true;
    const charge = stageCharge(s, 0, 6, 5);
    expect(run(s, 10, [go(DIR.Right), go(DIR.Left)])).toEqual([]);
    expectResting(charge, 6, 5);
    expect([player(s, 0).x, player(s, 1).x]).toEqual([5, 7]);
  });

  it('two players kicking the same charge at a right angle on the same tick: the lower index moves first (tick order 2) and sends it', () => {
    for (const [side, above] of [
      [0, 1],
      [1, 0],
    ] as const) {
      const s = newGame(FIELD);
      teleport(s, side, 5, 5).kick = true;
      teleport(s, above, 6, 4).kick = true;
      const charge = stageCharge(s, 0, 6, 5);
      const inputs = side === 0 ? [go(DIR.Right), go(DIR.Down)] : [go(DIR.Down), go(DIR.Right)];

      const events = step(s, inputs);

      expect(theEvent(events, 'bombKicked').by).toBe(0);
      expect(charge.slideDir).toBe(side === 0 ? DIR.Right : DIR.Down);
      expect([player(s, 1).x, player(s, 1).y]).toEqual(side === 1 ? [5, 5] : [6, 4]);
    }
  });

  it('a player stepping into the cell beyond on the kick tick, after the kicker, stops the charge before it moves', () => {
    const { s, charge } = kickRow();
    teleport(s, 1, 5, 4);
    const events = step(s, [go(DIR.Right), go(DIR.Down)]);
    expect(events.map((e) => e.type)).toEqual(['bombKicked', 'bombStopped']);
    expect(theEvent(events, 'bombStopped')).toMatchObject({ bombId: charge.id, cx: 4, cy: 5 });
    expectResting(charge, 4, 5);
  });

  it('the next cell is checked on centres only: a player stepping into the path afterwards is passed by', () => {
    const { s, charge } = kickRow();
    const p1 = teleport(s, 1, 5, 4);
    step(s, only(0, go(DIR.Right)));
    // Player 1 walks down into row 5 until the charge holds (5,5): from then on it is blocked.
    runTo(s, slideTicks(1), only(1, go(DIR.Down)));
    expect(charge.x).toBe(5);
    expect(p1.y).toBeCloseTo(4 + 3 * walkStep(), 9);
    // On (5,5) the charge checks (6,5), which player 1 does not overlap: it slides on.
    const log = run(s, slideTicks(6) + 5);
    expect(theEvent(log, 'bombStopped')).toMatchObject({ bombId: charge.id, cx: 11, cy: 5 });
  });
});

describe('kick · two charges never share a cell', () => {
  function expectOwnCells(s: GameState): void {
    const cells = s.bombs.map((b) => `${Math.round(b.x)},${Math.round(b.y)}`);
    expect(new Set(cells).size, `tick ${s.tick}: ${cells.join(' | ')}`).toBe(cells.length);
  }

  // "stops ... when that cell ... holds another charge"
  it('two charges sliding head-on towards the same cell: only one of them gets it', () => {
    const s = newGame(FIELD);
    const a = stageCharge(s, 0, 3, 5);
    a.slideDir = DIR.Right;
    const b = stageCharge(s, 1, 5, 5);
    b.slideDir = DIR.Left;
    for (let i = 0; i < 30; i++) {
      step(s);
      expectOwnCells(s);
    }
    expect([a.slideDir, b.slideDir]).toEqual([null, null]);
    expect(Math.abs(a.x - b.x)).toBe(1);
    expect([a.y, b.y]).toEqual([5, 5]);
  });

  it('two charges sliding at a right angle towards the same cell: only one of them gets it', () => {
    const s = newGame(FIELD);
    const a = stageCharge(s, 0, 3, 5);
    a.slideDir = DIR.Right;
    const b = stageCharge(s, 1, 4, 4);
    b.slideDir = DIR.Down;
    for (let i = 0; i < 80; i++) {
      step(s);
      expectOwnCells(s);
    }
    expect([a.slideDir, b.slideDir]).toEqual([null, null]);
  });

  it('a charge cannot be kicked into the cell another charge is sliding into', () => {
    const s = newGame(FIELD);
    const a = stageCharge(s, 1, 3, 5);
    a.slideDir = DIR.Right;
    stageCharge(s, 1, 4, 4);
    teleport(s, 0, 4, 3).kick = true;
    step(s);
    for (let i = 0; i < 40; i++) {
      step(s, only(0, go(DIR.Down)));
      expectOwnCells(s);
    }
  });

  it('two charges sliding head-on with an even gap stop on neighbouring cells', () => {
    const s = newGame(FIELD);
    const a = stageCharge(s, 0, 3, 5);
    a.slideDir = DIR.Right;
    const b = stageCharge(s, 1, 6, 5);
    b.slideDir = DIR.Left;
    const log = run(s, 20);
    expectResting(a, 4, 5);
    expectResting(b, 5, 5);
    expect(eventsOf(log, 'bombStopped').map((e) => [e.tick, e.bombId])).toEqual([
      [slideTicks(1) + 1, a.id],
      [slideTicks(1) + 1, b.id],
    ]);
  });
});
