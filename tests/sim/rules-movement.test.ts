/**
 * RULES · MOVEMENT ("lane" movement), see the header of src/sim/types.ts.
 */
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/config';
import { ALL_DIRS, CELL, DIR, DIR_DX, DIR_DY, type Dir, type GameState } from '../../src/sim/types';
import {
  BOMB,
  FIELD,
  OPEN,
  arena,
  go,
  newGame,
  only,
  player,
  run,
  setCell,
  stageCharge,
  stageFlame,
  step,
  teleport,
  testRandom,
  ticksToCover,
  walkStep,
} from './helpers';

const DIR_NAMES = ['Up', 'Right', 'Down', 'Left'] as const;

function onLane(state: GameState, index: number): boolean {
  const p = player(state, index);
  return Number.isInteger(p.x) || Number.isInteger(p.y);
}

describe('movement · speed', () => {
  for (let level = 0; level <= SIM.maxSpeedLevel; level++) {
    it(`covers (baseSpeed + ${level} x speedStep) / TICK_RATE tiles per tick at speed level ${level}`, () => {
      const s = newGame(FIELD);
      const p = player(s, 0);
      p.speedLevel = level;

      step(s, only(0, go(DIR.Right)));
      expect(p.x).toBeCloseTo(1 + walkStep(level), 9);

      run(s, 9, only(0, go(DIR.Right)));
      expect(p.x).toBeCloseTo(1 + 10 * walkStep(level), 9);
      expect(p.y).toBe(1);

      // One full second of walking is exactly the speed in tiles per second.
      run(s, 50, only(0, go(DIR.Right)));
      expect(p.x).toBeCloseTo(1 + SIM.baseSpeed + SIM.speedStep * level, 6);
      expect(p.y).toBe(1);
    });
  }

  for (const dir of ALL_DIRS) {
    it(`walks at the same speed towards ${DIR_NAMES[dir]}`, () => {
      const s = newGame(FIELD);
      const p = teleport(s, 0, 6, 5);
      run(s, 25, only(0, go(dir)));
      expect(p.x).toBeCloseTo(6 + 25 * walkStep() * DIR_DX[dir]!, 9);
      expect(p.y).toBeCloseTo(5 + 25 * walkStep() * DIR_DY[dir]!, 9);
    });
  }

  it('reversing half-way loses no distance', () => {
    const s = newGame(FIELD);
    const p = teleport(s, 0, 6, 5);
    run(s, 12, only(0, go(DIR.Right)));
    run(s, 30, only(0, go(DIR.Left)));
    expect(p.x).toBeCloseTo(6 - 18 * walkStep(), 9);
    expect(p.y).toBe(5);
  });

  it('stands still without a direction, even when a fallback direction is given', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 4, 3);
    step(s, only(0, { move: null, alt: DIR.Right, bomb: false }));
    expect([p.x, p.y]).toEqual([4, 3]);
    expect(p.moving).toBe(false);
  });
});

describe('movement · blocking', () => {
  it('stops exactly on the last free centre in front of a wall, on the tick the distance runs out', () => {
    const s = newGame(OPEN);
    const p = player(s, 0);
    // Row 1 is free from x = 1 to x = 7; x = 8 is the border wall.
    const arrival = ticksToCover(6, walkStep());

    run(s, arrival - 1, only(0, go(DIR.Right)));
    expect(p.x).toBeCloseTo(1 + (arrival - 1) * walkStep(), 9);
    expect(p.x).toBeLessThan(7);
    expect(p.moving).toBe(true);

    step(s, only(0, go(DIR.Right)));
    expect(p.x).toBe(7);
    expect(p.moving).toBe(true);

    step(s, only(0, go(DIR.Right)));
    expect(p.x).toBe(7);
    expect(p.y).toBe(1);
    expect(p.moving).toBe(false);
  });

  it('drops the distance left over when it is blocked mid-tick', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 7 - walkStep() / 2, 1);
    step(s, only(0, go(DIR.Right)));
    expect(p.x).toBe(7);
    expect(p.y).toBe(1);
  });

  const blockers: { name: string; stage: (s: GameState) => void }[] = [
    { name: 'an inner wall', stage: (s) => setCell(s, 5, 3, CELL.Wall) },
    { name: 'a crate', stage: (s) => setCell(s, 5, 3, CELL.Crate) },
    { name: 'a pit', stage: (s) => setCell(s, 5, 3, CELL.Pit) },
    { name: "somebody else's charge", stage: (s) => void stageCharge(s, 1, 5, 3) },
    { name: 'its own charge once it has stepped off it', stage: (s) => void stageCharge(s, 0, 5, 3) },
  ];
  for (const blocker of blockers) {
    for (const dir of [DIR.Right, DIR.Left] as const) {
      it(`stops exactly on the centre in front of ${blocker.name} (walking ${DIR_NAMES[dir]})`, () => {
        const s = newGame(OPEN);
        blocker.stage(s);
        const p = teleport(s, 0, 5 - 3 * DIR_DX[dir]!, 3);
        run(s, 80, only(0, go(dir)));
        expect(p.x).toBe(5 - DIR_DX[dir]!);
        expect(p.y).toBe(3);
        expect(p.moving).toBe(false);
        expect(p.facing).toBe(dir);
      });
    }
  }

  for (const dir of ALL_DIRS) {
    it(`a player pushing against the border towards ${DIR_NAMES[dir]} turns to face it and does not move`, () => {
      const s = newGame(OPEN);
      // (1,1) touches the border on its Up and Left sides, (7,5) on its Down and Right sides.
      const corner = dir === DIR.Up || dir === DIR.Left ? { x: 1, y: 1 } : { x: 7, y: 5 };
      const p = teleport(s, 0, corner.x, corner.y);
      p.facing = ((dir + 2) % 4) as Dir;
      step(s, only(0, go(dir)));
      expect([p.x, p.y]).toEqual([corner.x, corner.y]);
      expect(p.facing).toBe(dir);
      expect(p.moving).toBe(false);
    });
  }
});

describe('movement · lanes', () => {
  it('keeps at least one coordinate on an exact integer during a long random walk', () => {
    const s = newGame(
      arena([
        '###########',
        '#1-------3#',
        '#-#-#-#-#-#',
        '#---------#',
        '#-#-#-#-#-#',
        '#---------#',
        '#-#-#-#-#-#',
        '#4-------2#',
        '###########',
      ]),
    );
    const rand = testRandom(7);
    let input = go(DIR.Right);
    let turns = 0;
    for (let t = 0; t < 2400; t++) {
      if (rand() < 0.07) {
        const move = Math.floor(rand() * 4) as Dir;
        const alt = rand() < 0.5 ? (Math.floor(rand() * 4) as Dir) : null;
        input = go(move, alt);
        turns += 1;
      }
      step(s, only(0, input));
      if (!onLane(s, 0)) throw new Error(`off the lanes at tick ${s.tick}: (${player(s, 0).x}, ${player(s, 0).y})`);
    }
    expect(turns).toBeGreaterThan(50);
    expect(onLane(s, 0)).toBe(true);
  });

  it('pressing across a lane slides to the nearest row when the cell beside it is open', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 2.3);

    step(s, only(0, go(DIR.Right)));
    expect(p.x).toBe(3);
    expect(p.y).toBeCloseTo(2.3 - walkStep(), 9);
    expect(p.facing).toBe(DIR.Right);
    expect(p.moving).toBe(true);

    const aligned = ticksToCover(0.3, walkStep());
    run(s, aligned - 1, only(0, go(DIR.Right)));
    expect(p.y).toBe(2);

    // Everything walked so far minus the 0.3 tiles of slide went to the right.
    run(s, 4, only(0, go(DIR.Right)));
    expect(p.y).toBe(2);
    expect(p.x).toBeCloseTo(3 + (aligned + 4) * walkStep() - 0.3, 9);
  });

  it('slides towards the higher row when that one is nearer', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 2.7);
    step(s, only(0, go(DIR.Left)));
    expect(p.x).toBe(3);
    expect(p.y).toBeCloseTo(2.7 + walkStep(), 9);
    expect(p.facing).toBe(DIR.Left);
  });

  it('spends the distance left over after reaching the lane centre in the wanted direction', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 2 + walkStep() / 4);
    step(s, only(0, go(DIR.Right)));
    expect(p.y).toBe(2);
    expect(p.x).toBeCloseTo(3 + (3 * walkStep()) / 4, 9);
    expect(p.moving).toBe(true);
  });

  it('spends the distance left over after reaching a centre along the same axis too', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3 - walkStep() / 4, 2);
    step(s, only(0, go(DIR.Right)));
    expect(p.x).toBeCloseTo(3 + (3 * walkStep()) / 4, 9);
    expect(p.y).toBe(2);
  });

  const closers: { name: string; close: (s: GameState, cx: number, cy: number) => void }[] = [
    { name: 'a wall', close: (s, cx, cy) => setCell(s, cx, cy, CELL.Wall) },
    { name: 'a crate', close: (s, cx, cy) => setCell(s, cx, cy, CELL.Crate) },
    { name: 'a pit', close: (s, cx, cy) => setCell(s, cx, cy, CELL.Pit) },
    { name: 'a charge', close: (s, cx, cy) => void stageCharge(s, 1, cx, cy) },
  ];
  for (const closer of closers) {
    it(`slides to the other row when the cell beside the nearest one holds ${closer.name}`, () => {
      const s = newGame(OPEN);
      closer.close(s, 4, 2);
      const p = teleport(s, 0, 3, 2.3);

      step(s, only(0, go(DIR.Right)));
      expect(p.x).toBe(3);
      expect(p.y).toBeCloseTo(2.3 + walkStep(), 9);
      expect(p.facing).toBe(DIR.Right);
      expect(p.moving).toBe(true);

      const aligned = ticksToCover(0.7, walkStep());
      run(s, aligned - 1, only(0, go(DIR.Right)));
      expect(p.y).toBe(3);
      expect(p.x).toBeCloseTo(3 + aligned * walkStep() - 0.7, 9);
    });

    it(`does not move when the cells beside both rows are closed (the nearest by ${closer.name})`, () => {
      const s = newGame(OPEN);
      closer.close(s, 4, 2);
      setCell(s, 4, 3, CELL.Wall);
      const p = teleport(s, 0, 3, 2.3);
      p.facing = DIR.Up;
      run(s, 5, only(0, go(DIR.Right)));
      expect([p.x, p.y]).toEqual([3, 2.3]);
      expect(p.facing).toBe(DIR.Right);
      expect(p.moving).toBe(false);
    });
  }

  it('works the same way between two columns', () => {
    const nearest = newGame(OPEN);
    const a = teleport(nearest, 0, 3.3, 3);
    step(nearest, only(0, go(DIR.Up)));
    expect(a.y).toBe(3);
    expect(a.x).toBeCloseTo(3.3 - walkStep(), 9);
    expect(a.facing).toBe(DIR.Up);

    const other = newGame(OPEN);
    setCell(other, 3, 2, CELL.Wall);
    const b = teleport(other, 0, 3.3, 3);
    step(other, only(0, go(DIR.Up)));
    expect(b.y).toBe(3);
    expect(b.x).toBeCloseTo(3.3 + walkStep(), 9);

    const neither = newGame(OPEN);
    setCell(neither, 3, 4, CELL.Wall);
    setCell(neither, 4, 4, CELL.Wall);
    const c = teleport(neither, 0, 3.3, 3);
    step(neither, only(0, go(DIR.Down)));
    expect([c.x, c.y]).toEqual([3.3, 3]);
    expect(c.facing).toBe(DIR.Down);
    expect(c.moving).toBe(false);

    const leftover = newGame(OPEN);
    const d = teleport(leftover, 0, 4 - walkStep() / 4, 3);
    step(leftover, only(0, go(DIR.Down)));
    expect(d.x).toBe(4);
    expect(d.y).toBeCloseTo(3 + (3 * walkStep()) / 4, 9);
  });

  it('moving along the lane it is on needs no alignment', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 2.3);
    step(s, only(0, go(DIR.Down)));
    expect(p.x).toBe(3);
    expect(p.y).toBeCloseTo(2.3 + walkStep(), 9);
    step(s, only(0, go(DIR.Up)));
    step(s, only(0, go(DIR.Up)));
    expect(p.y).toBeCloseTo(2.3 - walkStep(), 9);
  });
});

describe('movement · fallback direction and facing', () => {
  it('ignores the fallback while the primary direction moves', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 4, 3);
    step(s, only(0, go(DIR.Right, DIR.Down)));
    expect(p.x).toBeCloseTo(4 + walkStep(), 9);
    expect(p.y).toBe(3);
    expect(p.facing).toBe(DIR.Right);
  });

  it('uses the fallback when the primary direction produces no displacement, and faces it', () => {
    const s = newGame(OPEN);
    const p = player(s, 0);
    step(s, only(0, go(DIR.Left, DIR.Down)));
    expect(p.x).toBe(1);
    expect(p.y).toBeCloseTo(1 + walkStep(), 9);
    expect(p.facing).toBe(DIR.Down);
    expect(p.moving).toBe(true);
  });

  it('keeps facing the primary direction when the fallback is blocked as well', () => {
    const s = newGame(OPEN);
    const p = player(s, 0);
    p.facing = DIR.Down;
    step(s, only(0, go(DIR.Left, DIR.Up)));
    expect([p.x, p.y]).toEqual([1, 1]);
    expect(p.facing).toBe(DIR.Left);
    expect(p.moving).toBe(false);
  });

  it('applies the lane slide to the fallback direction too', () => {
    const s = newGame(OPEN);
    setCell(s, 4, 2, CELL.Wall);
    setCell(s, 4, 3, CELL.Wall);
    const p = teleport(s, 0, 3.3, 5);
    // Down is the border; the fallback Left has to slide along the row it is on.
    step(s, only(0, go(DIR.Down, DIR.Left)));
    expect(p.y).toBe(5);
    expect(p.x).toBeCloseTo(3.3 - walkStep(), 9);
    expect(p.facing).toBe(DIR.Left);

    // Between two rows with both ways to the right closed, the fallback walks along the column.
    const q = teleport(s, 1, 3, 2.3);
    step(s, only(1, go(DIR.Right, DIR.Down)));
    expect(q.x).toBe(3);
    expect(q.y).toBeCloseTo(2.3 + walkStep(), 9);
    expect(q.facing).toBe(DIR.Down);
  });

  it('faces the wanted direction while it slides sideways towards a lane', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 2.3);
    p.facing = DIR.Down;
    step(s, only(0, go(DIR.Right, DIR.Left)));
    expect(p.facing).toBe(DIR.Right);
    expect(p.y).toBeCloseTo(2.3 - walkStep(), 9);
  });

  it('holding Up with Right as a fallback follows the wall and turns into the first opening', () => {
    const s = newGame(
      arena([
        '#########',
        '#1-----3#',
        '#-##-##-#',
        '#-------#',
        '#-------#',
        '#4-----2#',
        '#########',
      ]),
    );
    const p = teleport(s, 0, 2, 3);
    const input = only(0, go(DIR.Up, DIR.Right));

    // Two tiles to the right along the wall, then up through the gap at x = 4.
    const atGap = ticksToCover(2, walkStep());
    run(s, atGap + 10, input);
    expect(p.x).toBe(4);
    expect(p.y).toBeCloseTo(3 - ((atGap + 10) * walkStep() - 2), 9);
    expect(p.facing).toBe(DIR.Up);

    // Up to row 1, then the fallback carries it along that row to the corner: 7 tiles in all.
    run(s, ticksToCover(7, walkStep()) - (atGap + 10) + 5, input);
    expect([p.x, p.y]).toEqual([7, 1]);
    expect(p.facing).toBe(DIR.Up);
    expect(p.moving).toBe(false);
  });
});

describe('movement · the moving flag', () => {
  it('is true exactly on the ticks in which the position changed', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 6, 3);
    expect(p.moving).toBe(false);

    step(s, only(0, go(DIR.Right)));
    expect(p.moving).toBe(true);

    step(s);
    expect(p.moving).toBe(false);

    // One tile to the wall: moving on every tick until it arrives, then no more.
    const arrival = ticksToCover(1 - walkStep(), walkStep());
    for (let i = 0; i < arrival; i++) {
      step(s, only(0, go(DIR.Right)));
      expect(p.moving).toBe(true);
    }
    expect(p.x).toBe(7);
    step(s, only(0, go(DIR.Right)));
    expect(p.moving).toBe(false);

    // Sliding towards a lane counts as moving.
    teleport(s, 0, 3, 2.3);
    step(s, only(0, go(DIR.Right)));
    expect(p.moving).toBe(true);
  });
});

describe('movement · other players', () => {
  it('players walk through each other', () => {
    const s = newGame(OPEN);
    const a = teleport(s, 0, 3, 3);
    const b = teleport(s, 1, 5, 3);
    const inputs = [go(DIR.Right), go(DIR.Left)];
    const ticks = ticksToCover(2, walkStep()) + 6;
    run(s, ticks, inputs);
    expect(a.x).toBeCloseTo(3 + ticks * walkStep(), 9);
    expect(b.x).toBeCloseTo(5 - ticks * walkStep(), 9);
    expect(a.x).toBeGreaterThan(b.x);
    expect([a.y, b.y]).toEqual([3, 3]);
  });

  it('two players can share a cell and leave it independently', () => {
    const s = newGame(OPEN);
    const a = teleport(s, 0, 4, 3);
    const b = teleport(s, 1, 4, 3);
    run(s, 10, [go(DIR.Up), go(DIR.Right)]);
    expect([a.x, a.y]).toEqual([4, expect.closeTo(3 - 10 * walkStep(), 9)]);
    expect([b.x, b.y]).toEqual([expect.closeTo(4 + 10 * walkStep(), 9), 3]);
  });

  it('a dead player ignores every input', () => {
    const s = newGame(OPEN, { players: 3 });
    const victim = teleport(s, 2, 4, 3);
    victim.facing = DIR.Up;
    stageFlame(s, 4, 3, 0);
    step(s);
    expect(victim.alive).toBe(false);

    const events = run(s, 20, only(2, go(DIR.Right, DIR.Down, true)));
    expect([victim.x, victim.y]).toEqual([4, 3]);
    expect(victim.moving).toBe(false);
    expect(victim.facing).toBe(DIR.Up);
    expect(victim.activeBombs).toBe(0);
    expect(s.bombs).toEqual([]);
    expect(events).toEqual([]);

    run(s, 5, only(2, BOMB));
    expect(s.bombs).toEqual([]);
  });

  it('a player that dies stops being reported as moving', () => {
    const s = newGame(OPEN, { players: 3 });
    const victim = teleport(s, 2, 4, 3);
    stageFlame(s, 5, 3, 0, 60);
    run(s, 20, only(2, go(DIR.Right)));
    expect(victim.alive).toBe(false);
    expect(victim.moving).toBe(false);
    // It died on the tick it stepped onto the burning cell and has not moved since.
    const entering = ticksToCover(0.5, walkStep());
    expect(victim.deathTick).toBe(entering);
    expect(victim.x).toBeCloseTo(4 + entering * walkStep(), 9);
  });
});
