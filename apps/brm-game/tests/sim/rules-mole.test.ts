/**
 * Black-box tests of the mole and its hole (Mole and Holes in the header of
 * src/sim/types.ts): blind above ground, it digs itself in, travels under crates and
 * charges where nothing touches it, and comes out by the nearest automaton after a
 * second under a trembling mound; where a blast takes it, it leaves a hole that
 * whoever steps on it falls into, until it closes up.
 */
import { describe, expect, it } from 'vitest';
import { ENEMY, SIM, TICK_RATE } from '../../src/config';
import { hashState, holeAtCell } from '../../src/sim/game';
import { CELL, DIR, type ArenaDef, type EnemyState, type GameState, type PlacedEnemy } from '../../src/sim/types';
import {
  arena,
  BOMB,
  cell,
  chargeAt,
  eventsOf,
  go,
  jsonRoundTrip,
  newGame,
  only,
  player,
  run,
  setCell,
  setCrate,
  stageCharge,
  stageFlame,
  step,
  teleport,
  theEvent,
  ticksToCover,
} from './helpers';

const { mole } = ENEMY;
const WANDER_STEP = mole.speed / TICK_RATE;
const UNDER_STEP = mole.underSpeed / TICK_RATE;

/** 15x9 with a long empty row 4 and walls elsewhere in the middle, the spawns in the corners. */
const HALL = arena([
  '###############',
  '#1-----------3#',
  '#-###########-#',
  '#-###########-#',
  '#-------------#',
  '#-###########-#',
  '#-###########-#',
  '#4-----------2#',
  '###############',
]);

const placed = (cx: number, cy: number, kind: PlacedEnemy['kind'] = 'mole'): PlacedEnemy => ({ cx, cy, kind });

/** The hall with a mole ready to dig, heading right, on (`at`, 4), player 0 on (`x`, 4) and player 1 dead and gone. */
function hall(at: number, x: number, patch: Partial<EnemyState> = {}, extra: Partial<ArenaDef> = {}): GameState {
  const s = newGame({ ...HALL, ...extra, enemies: [placed(at, 4)] }, { players: 3 });
  teleport(s, 0, x, 4);
  // The others stay alive, for the round to go on, out of its reach: walled in.
  teleport(s, 1, 13, 7);
  teleport(s, 2, 1, 1);
  for (const [cx, cy] of [
    [12, 7],
    [13, 6],
    [2, 1],
    [1, 2],
  ] as const) {
    setCell(s, cx, cy, CELL.Wall);
  }
  Object.assign(enemy(s), { dir: DIR.Right, powerTicks: 0 }, patch);
  return s;
}

function enemy(state: GameState, index = 0): EnemyState {
  const e = state.enemies[index];
  if (!e) throw new Error(`no enemy #${index}`);
  return e;
}

/** A mole already under the ground. */
const under = (at: number, x: number, patch: Partial<EnemyState> = {}): GameState =>
  hall(at, x, { underTicks: mole.underTicks, ...patch });

const hole = (state: GameState, cx: number, cy: number, timer: number = ENEMY.holeTicks): void => {
  state.holes.push({ cx, cy, timer });
};

describe('mole · above ground', () => {
  it('is blind: it wanders, slowly, and does not chase whoever is in front of it', () => {
    const s = hall(4, 7, { powerTicks: 500 });
    const log = run(s, 20);
    expect(enemy(s).x).toBeCloseTo(4 + 20 * WANDER_STEP, 9);
    expect(enemy(s)).toMatchObject({ kind: 'mole', chasing: false, underTicks: 0, aimTicks: 0 });
    expect(eventsOf(log, 'enemySpotted')).toEqual([]);
  });

  it('starts out unable to dig for powerTicks', () => {
    const s = newGame({ ...HALL, enemies: [placed(7, 4)] }, { players: 2 });
    expect(enemy(s).powerTicks).toBe(mole.powerTicks);
    const log = run(s, mole.powerTicks + ticksToCover(1, WANDER_STEP) + 2);
    expect(theEvent(log, 'moleDigging').tick).toBeGreaterThan(mole.powerTicks);
  });

  it('kills at touch and dies in one blast, leaving a hole', () => {
    const s = hall(4, 5, { powerTicks: 500 });
    expect(theEvent(run(s, 30), 'playerDied')).toMatchObject({ player: 0, cause: 'enemy', killedBy: null });

    const hit = hall(6, 1, { powerTicks: 500 });
    stageFlame(hit, 6, 4, 0);
    const log = step(hit);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'mole', cause: 'blast', killedBy: 0, puddle: 'hole' });
    expect(hit.enemies).toEqual([]);
    expect(hit.holes).toEqual([{ ...cell(6, 4), timer: ENEMY.holeTicks }]);
    expect(holeAtCell(hit, 6, 4)).not.toBeNull();
    expect(holeAtCell(hit, 7, 4)).toBeNull();
  });
});

describe('mole · digging', () => {
  it('stops, digs for digTicks and is under the ground', () => {
    const s = hall(4, 10);
    expect(theEvent(step(s), 'moleDigging')).toMatchObject({ enemyId: enemy(s).id, cx: 4, cy: 4 });
    expect(enemy(s)).toMatchObject({ x: 4, aimTicks: mole.digTicks, underTicks: 0, moving: false });
    const log = run(s, mole.digTicks);
    expect(theEvent(log, 'moleDived')).toMatchObject({ enemyId: enemy(s).id, cx: 4, cy: 4 });
    // No laser nor snowball comes out of all that aiming.
    expect(eventsOf(log, 'laserFired')).toEqual([]);
    expect(eventsOf(log, 'snowballThrown')).toEqual([]);
    expect(enemy(s).underTicks).toBeGreaterThan(0);
  });

  it('still burns while it digs', () => {
    const s = hall(4, 10);
    run(s, 5);
    stageFlame(s, 4, 4, 0);
    expect(theEvent(step(s), 'enemyDied')).toMatchObject({ kind: 'mole', puddle: 'hole' });
  });

  it('feels an automaton through crates and charges, at most sense steps away, and only one it can get to', () => {
    const near = hall(1, 1 + mole.sense);
    setCrate(near, 4, 4);
    stageCharge(near, 0, 6, 4, { timer: 900 });
    expect(eventsOf(step(near), 'moleDigging')).toHaveLength(1);

    // One step farther: from (1, 5), round the corner.
    const far = hall(1, 1 + mole.sense);
    Object.assign(enemy(far), { x: 1, y: 5 });
    expect(eventsOf(step(far), 'moleDigging')).toEqual([]);

    const walled = hall(4, 10);
    setCell(walled, 7, 4, CELL.Wall);
    setCell(walled, 1, 4, CELL.Wall);
    expect(eventsOf(step(walled), 'moleDigging')).toEqual([]);
  });
});

describe('mole · under the ground', () => {
  it('goes straight under crates and charges, faster than above, and nothing touches it', () => {
    const s = under(3, 10);
    setCrate(s, 5, 4);
    stageCharge(s, 1, 6, 4, { timer: 900 });
    for (const cx of [3, 4, 5]) stageFlame(s, cx, 4, 0, 60);
    const log = run(s, 60);
    expect(enemy(s).x).toBeCloseTo(3 + 60 * UNDER_STEP, 6);
    expect(eventsOf(log, 'enemyDied')).toEqual([]);
    expect(s.grid[4 * s.cols + 5]).toBe(CELL.Crate);
    expect(chargeAt(s, 6, 4)).toBeDefined();
  });

  it('does not bite whoever walks over it', () => {
    const s = under(4, 4, { underTicks: 1, moundTicks: 40 });
    const log = run(s, 39);
    expect(eventsOf(log, 'playerDied')).toEqual([]);
    expect(theEvent(step(s), 'playerDied')).toMatchObject({ player: 0, cause: 'enemy' });
  });

  it('does not stop a sliding charge', () => {
    const s = under(8, 13);
    enemy(s).moundTicks = 200;
    const bomb = stageCharge(s, 0, 5, 4, { timer: 900 });
    bomb.slideDir = DIR.Right;
    run(s, 60);
    expect(chargeAt(s, 12, 4)).toBeDefined();
  });

  it('comes out under the feet of the automaton, moundTicks after its mound shows', () => {
    const s = under(6, 8);
    const log = run(s, ticksToCover(2, UNDER_STEP) + 1 + mole.moundTicks);
    const mound = theEvent(log, 'moleMound');
    const out = theEvent(log, 'moleSurfaced');
    expect(mound).toMatchObject({ enemyId: enemy(s).id, cx: 8, cy: 4 });
    expect(out).toMatchObject({ cx: 8, cy: 4 });
    expect(out.tick - mound.tick).toBe(mole.moundTicks);
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'enemy', tick: out.tick });
    expect(enemy(s)).toMatchObject({ underTicks: 0, moundTicks: 0 });
    expect(enemy(s).powerTicks).toBeGreaterThan(mole.powerTicks - 3);
  });

  it('misses whoever steps aside when the mound shows', () => {
    const s = under(6, 8);
    const log = run(s, ticksToCover(2, UNDER_STEP) + 1);
    expect(eventsOf(log, 'moleMound')).toHaveLength(1);
    log.push(...run(s, mole.moundTicks, only(0, go(DIR.Right))));
    expect(eventsOf(log, 'moleSurfaced')).toHaveLength(1);
    expect(player(s, 0).alive).toBe(true);
  });

  it('comes out next to an automaton that stands on a charge', () => {
    const s = under(4, 8);
    stageCharge(s, 0, 8, 4, { timer: 900 });
    const log = run(s, ticksToCover(3, UNDER_STEP) + 1);
    expect(theEvent(log, 'moleMound')).toMatchObject({ cx: 7, cy: 4 });
  });

  it('burns when it comes out into a flame', () => {
    const s = under(8, 13, { moundTicks: 5 });
    stageFlame(s, 8, 4, 0, 30);
    const log = run(s, 5);
    expect(theEvent(log, 'moleSurfaced').tick).toBe(theEvent(log, 'enemyDied').tick);
  });

  it('goes on looking when a charge has come over its mound', () => {
    const s = under(8, 13, { moundTicks: 5, underTicks: 200 });
    stageCharge(s, 0, 8, 4, { timer: 900 });
    const log = run(s, 20);
    expect(eventsOf(log, 'moleSurfaced')).toEqual([]);
    expect(enemy(s).x).toBeGreaterThan(8);
    expect(enemy(s).moundTicks).toBe(0);
  });

  it('settles for the nearest bare cell when its time is up', () => {
    const s = under(5, 12, { underTicks: 1 });
    setCrate(s, 5, 4);
    setCrate(s, 6, 4);
    const log = run(s, ticksToCover(2, UNDER_STEP) + 1);
    // The heading comes first, but (4, 4) is nearer.
    expect(theEvent(log, 'moleMound')).toMatchObject({ cx: 4, cy: 4 });
    expect(eventsOf(run(s, mole.moundTicks), 'moleSurfaced')).toHaveLength(1);
  });

  it('falls with its ring like any enemy', () => {
    const s = newGame({ ...HALL, enemies: [placed(1, 4)] }, { players: 2, roundSeconds: 1 });
    Object.assign(enemy(s), { underTicks: 1, moundTicks: 100_000 });
    const log = run(s, TICK_RATE + SIM.ringWarningTicks + 2);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'mole', cause: 'fall', puddle: null });
    expect(s.holes).toEqual([]);
  });
});

describe('mole · the hole', () => {
  /** The hall with no enemy and player 0 on (5, 4). */
  function walker(): GameState {
    const s = hall(3, 5);
    s.enemies = [];
    return s;
  }

  it('swallows whoever steps on it, and takes a shield first', () => {
    const s = walker();
    hole(s, 6, 4);
    const log = run(s, 30, only(0, go(DIR.Right)));
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'hole', killedBy: null });

    const safe = walker();
    player(safe, 0).shield = true;
    hole(safe, 6, 4);
    const crossed = run(safe, 60, only(0, go(DIR.Right)));
    expect(eventsOf(crossed, 'shieldBroken')).toHaveLength(1);
    expect(player(safe, 0)).toMatchObject({ alive: true, shield: false });
    expect(player(safe, 0).x).toBeGreaterThan(7);
  });

  it('closes up after holeTicks; a newer one on the same cell starts over', () => {
    const s = walker();
    hole(s, 9, 4, 3);
    expect(eventsOf(run(s, 2), 'holeClosed')).toEqual([]);
    expect(theEvent(step(s), 'holeClosed')).toMatchObject(cell(9, 4));
    expect(s.holes).toEqual([]);

    const again = hall(8, 1, { powerTicks: 500 });
    hole(again, 8, 4, 50);
    stageFlame(again, 8, 4, 0);
    step(again);
    expect(again.holes).toEqual([{ ...cell(8, 4), timer: ENEMY.holeTicks }]);
  });

  it('caves in when a blast reaches it, and does not stop charges nor enemies', () => {
    const s = walker();
    hole(s, 8, 4);
    stageCharge(s, 0, 9, 4, { timer: 1, range: 1 });
    expect(theEvent(step(s), 'puddleCleared')).toMatchObject({ kind: 'hole', ...cell(8, 4) });
    expect(s.holes).toEqual([]);

    const crossed = hall(7, 1, { powerTicks: 5000 });
    hole(crossed, 8, 4);
    run(crossed, ticksToCover(2, WANDER_STEP) + 1);
    expect(enemy(crossed).x).toBeGreaterThan(8.9);
  });
});

describe('mole · determinism', () => {
  it('same seed and inputs, same round, also through JSON', () => {
    const start = (): GameState => {
      const s = newGame({ ...HALL, enemies: [placed(5, 4), placed(9, 4)] }, { players: 2, seed: 5 });
      for (const p of s.players) p.invulnTicks = 1_000_000;
      return s;
    };
    const a = start();
    let b = jsonRoundTrip(start());
    for (let t = 0; t < 1500; t++) {
      const inputs = [t % 200 === 0 ? BOMB : go(((t / 40) | 0) % 2 ? DIR.Right : DIR.Down), null];
      step(a, inputs);
      step(b, inputs);
      if (t % 250 === 0) b = jsonRoundTrip(b);
    }
    expect(hashState(b)).toBe(hashState(a));
  });
});
