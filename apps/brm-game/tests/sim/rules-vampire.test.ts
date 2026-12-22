/**
 * Black-box tests of the vampire (Vampire, Mist and Vampire's bat in the header of
 * src/sim/types.ts): it wanders and chases like the others, turns into mist with a
 * charge close by - nothing burns it and it follows its prey out of sight - and out
 * of its first blast flies a bat, which takes the pickups of whom it touches and is a
 * vampire again.
 */
import { describe, expect, it } from 'vitest';
import { ENEMY, SIM, TICK_RATE } from '../../src/config';
import { hashState } from '../../src/sim/game';
import { DIR, type ArenaDef, type EnemyState, type GameState, type PlacedEnemy } from '../../src/sim/types';
import {
  arena,
  dropPickup,
  eventsOf,
  jsonRoundTrip,
  newGame,
  only,
  BOMB,
  player,
  run,
  setCrate,
  stageCharge,
  stageFlame,
  step,
  teleport,
  theEvent,
  ticksToCover,
} from './helpers';

const { vampire } = ENEMY;
const WANDER_STEP = vampire.speed / TICK_RATE;
const CHASE_STEP = vampire.chaseSpeed / TICK_RATE;
const MIST_STEP = vampire.mistSpeed / TICK_RATE;
const BAT_STEP = vampire.batSpeed / TICK_RATE;
const BAT_CHASE_STEP = vampire.batChaseSpeed / TICK_RATE;

/** 13x9 with a long empty row 4 and walls elsewhere in the middle, the spawns in the corners. */
const HALL = arena([
  '#############',
  '#1---------3#',
  '#-#########-#',
  '#-#########-#',
  '#-----------#',
  '#-#########-#',
  '#-#########-#',
  '#4---------2#',
  '#############',
]);

const placed = (cx: number, cy: number, kind: PlacedEnemy['kind'] = 'vampire'): PlacedEnemy => ({ cx, cy, kind });

/** The hall with the players out of the way, in two corners, and one vampire heading `dir` per column of `at`, on row 4. */
function hall(at: number[], dir: EnemyState['dir'] = DIR.Right, extra: Partial<ArenaDef> = {}): GameState {
  const s = newGame({ ...HALL, ...extra, enemies: at.map((cx) => placed(cx, 4)) }, { players: 2 });
  teleport(s, 0, 1, 1);
  teleport(s, 1, 11, 7);
  for (const e of s.enemies) e.dir = dir;
  return s;
}

function enemy(state: GameState, index = 0): EnemyState {
  const e = state.enemies[index];
  if (!e) throw new Error(`no enemy #${index}`);
  return e;
}

/** Makes a vampire mist for `ticks` more ticks, as if it had just felt a charge. */
function mist(e: EnemyState, ticks: number = vampire.mistTicks): EnemyState {
  e.mistTicks = ticks;
  e.powerTicks = vampire.powerTicks - (vampire.mistTicks - ticks);
  return e;
}

/** Makes a vampire the bat it is after its first blast. */
function toBat(e: EnemyState): EnemyState {
  e.bat = true;
  e.bats = 0;
  return e;
}

/** Gives a player everything there is to pick up. */
function equip(state: GameState, index: number): void {
  Object.assign(player(state, index), {
    maxBombs: 4,
    range: 6,
    speedLevel: 3,
    kick: true,
    pierce: true,
    shield: true,
  });
}

describe('vampire · walking and seeing', () => {
  it('starts as a vampire, its power ready and one bat in it', () => {
    const s = hall([6]);
    expect(enemy(s)).toMatchObject({ kind: 'vampire', x: 6, y: 4, mistTicks: 0, powerTicks: 0, bat: false, bats: 1 });
    expect(vampire.bats).toBe(1);
    expect(newGame({ ...HALL, enemies: [placed(6, 4, 'zombie')] }).enemies[0]).toMatchObject({ bats: 0, mistTicks: 0 });
  });

  it('keeps its heading until it touches a wall, then turns', () => {
    const s = hall([6]);
    step(s);
    expect(enemy(s).x).toBeCloseTo(6 + WANDER_STEP, 9);
    s.players.forEach((p) => (p.alive = false));
    s.phase = 'playing';
    let e = enemy(s);
    for (let t = 0; t < ticksToCover(5, WANDER_STEP) + 5; t++) {
      step(s);
      s.phase = 'playing';
      e = enemy(s);
      if (e.y !== 4) break;
      expect(e.dir).toBe(DIR.Right);
    }
    expect(e.x).toBe(11);
    expect(e.y).not.toBe(4);
  });

  it('chases a player it sees, up to its sight', () => {
    const s = hall([4]);
    teleport(s, 0, 4 + vampire.sight, 4);
    const log = step(s);
    const e = enemy(s);
    expect(theEvent(log, 'enemySpotted')).toMatchObject({ enemyId: e.id, kind: 'vampire', player: 0 });
    expect(e).toMatchObject({ chasing: true, dir: DIR.Right, mistTicks: 0 });
    expect(e.x).toBeCloseTo(4 + CHASE_STEP, 9);
    // One cell farther it sees nobody.
    const far = hall([4]);
    teleport(far, 0, 5 + vampire.sight, 4);
    expect(eventsOf(step(far), 'enemySpotted')).toEqual([]);
    expect(enemy(far).chasing).toBe(false);
  });

  it('takes out the players it touches, as a vampire and as mist', () => {
    for (const ticks of [0, 200]) {
      const s = hall([4]);
      mist(enemy(s), ticks);
      teleport(s, 0, 6, 4);
      expect(theEvent(run(s, 60), 'playerDied')).toMatchObject({ player: 0, cause: 'enemy', killedBy: null });
    }
  });
});

describe('vampire · mist', () => {
  it('turns into mist with a charge within its sense, walls or not, and moves on that same tick', () => {
    const s = hall([4]);
    stageCharge(s, 1, 6, 4, { timer: 600 });
    const log = step(s);
    const e = enemy(s);
    expect(theEvent(log, 'vampireMisted')).toMatchObject({ enemyId: e.id, x: 4, y: 4 });
    expect(e.mistTicks).toBe(vampire.mistTicks - 1);
    expect(e.powerTicks).toBe(vampire.powerTicks - 1);
    expect(Math.abs(e.x - 4)).toBeCloseTo(MIST_STEP, 9);
    // Behind a wall it feels it all the same: from (1, 5) to (2, 4), two steps.
    const wall = newGame({ ...HALL, enemies: [placed(1, 5)] }, { players: 2 });
    teleport(wall, 0, 11, 1);
    teleport(wall, 1, 11, 7);
    stageCharge(wall, 0, 2, 4, { timer: 600 });
    expect(eventsOf(step(wall), 'vampireMisted')).toHaveLength(1);
  });

  it('leaves alone a charge one step farther', () => {
    const s = hall([4], DIR.Left);
    stageCharge(s, 1, 4 + vampire.mistSense + 1, 4, { timer: 600 });
    expect(eventsOf(step(s), 'vampireMisted')).toEqual([]);
    expect(enemy(s)).toMatchObject({ mistTicks: 0, powerTicks: 0 });
  });

  it('is not hurt by the blast it fled, and bites on', () => {
    const s = hall([4]);
    stageCharge(s, 1, 5, 4, { timer: 30, range: 3 });
    const log = run(s, 60);
    expect(eventsOf(log, 'explosion')).toHaveLength(1);
    expect(eventsOf(log, 'enemyDied')).toEqual([]);
    expect(eventsOf(log, 'batRisen')).toEqual([]);
    expect(enemy(s)).toMatchObject({ bat: false, bats: 1 });
    expect(enemy(s).mistTicks).toBeGreaterThan(0);
  });

  it('is a vampire again after 5 s, and cannot do it again until 15 s have passed since it did', () => {
    expect(vampire.mistTicks).toBe(5 * TICK_RATE);
    expect(vampire.powerTicks).toBe(15 * TICK_RATE);
    const s = hall([6]);
    // Nobody to follow or bite: the round goes on all the same.
    for (const p of s.players) p.invulnTicks = 100_000;
    const charge = stageCharge(s, 1, 6, 5, { timer: 100_000 });
    const started = s.tick + 1;
    const follow = (): void => {
      const e = enemy(s);
      charge.x = Math.round(e.x);
      charge.y = Math.round(e.y) === 4 ? 5 : 4;
    };
    const misted: number[] = [];
    const reformed: number[] = [];
    for (let t = 0; t < vampire.powerTicks + 10; t++) {
      follow();
      const log = step(s);
      misted.push(...eventsOf(log, 'vampireMisted').map((event) => event.tick));
      reformed.push(...eventsOf(log, 'vampireReformed').map((event) => event.tick));
    }
    expect(misted).toEqual([started, started + vampire.powerTicks]);
    expect(reformed).toEqual([started + vampire.mistTicks - 1]);
  });

  it('follows the nearest player out of sight, a little slower than a vampire in the chase', () => {
    expect(vampire.mistSpeed).toBeGreaterThan(vampire.speed);
    expect(vampire.mistSpeed).toBeLessThan(vampire.chaseSpeed);
    const s = hall([6], DIR.Right);
    // The nearest one is round the corner on the left, seven steps away: a vampire would go on to the right.
    teleport(s, 0, 1, 2);
    mist(enemy(s));
    const log = step(s);
    expect(eventsOf(log, 'enemySpotted')).toEqual([]);
    expect(enemy(s)).toMatchObject({ dir: DIR.Left, chasing: false });
    expect(enemy(s).x).toBeCloseTo(6 - MIST_STEP, 9);
    const died = theEvent(run(s, ticksToCover(7, MIST_STEP)), 'playerDied');
    expect(died).toMatchObject({ player: 0, cause: 'enemy' });
  });

  it('does not go through crates or charges', () => {
    const s = hall([4]);
    setCrate(s, 3, 4);
    setCrate(s, 6, 4);
    teleport(s, 0, 9, 4);
    mist(enemy(s));
    run(s, 200);
    expect(enemy(s).x).toBeGreaterThanOrEqual(4);
    expect(enemy(s).x).toBeLessThanOrEqual(5);
  });

  it('burns once the mist is over, if it stands in a flame', () => {
    const s = hall([4]);
    mist(enemy(s), 2);
    stageFlame(s, 4, 4, 0, 60);
    let log = step(s);
    expect(eventsOf(log, 'batRisen')).toEqual([]);
    log = step(s);
    expect(eventsOf(log, 'vampireReformed')).toHaveLength(1);
    expect(theEvent(log, 'batRisen')).toMatchObject({ by: 0 });
  });
});

describe("vampire · the vampire's bat", () => {
  /** A vampire whose power is spent, on (6, 4), hit by the flames of player 0. */
  function struck(): GameState {
    const s = hall([6]);
    enemy(s).powerTicks = 600;
    stageFlame(s, 6, 4, 0);
    return s;
  }

  it('flies out of the first blast instead of dying', () => {
    const s = struck();
    const before = enemy(s).id;
    const log = step(s);
    const e = enemy(s);
    expect(theEvent(log, 'batRisen')).toMatchObject({ enemyId: before, by: 0, y: 4 });
    expect(eventsOf(log, 'enemyDied')).toEqual([]);
    expect(e).toMatchObject({ id: before, bat: true, bats: 0, chasing: false, guardTicks: ENEMY.splitGuardTicks });
    const x = e.x;
    step(s);
    expect(Math.abs(enemy(s).x - x)).toBeCloseTo(BAT_STEP, 9);
  });

  it('outlives the flames that made it, then dies of the next ones and leaves nothing', () => {
    const s = struck();
    s.flames[0]!.timer = SIM.flameTicks;
    expect(eventsOf(run(s, SIM.flameTicks), 'enemyDied')).toEqual([]);
    const e = enemy(s);
    e.guardTicks = 0;
    stageFlame(s, Math.round(e.x), Math.round(e.y), 1);
    expect(theEvent(step(s), 'enemyDied')).toMatchObject({ enemyId: e.id, kind: 'vampire', killedBy: 1, puddle: null });
    expect(s.enemies).toEqual([]);
    expect([s.acid, s.goo, s.spikes, s.portals, s.souls, s.bombs].every((left) => left.length === 0)).toBe(true);
  });

  it('chases faster than a vampire, slower than an automaton', () => {
    expect(vampire.batChaseSpeed).toBeGreaterThan(vampire.chaseSpeed);
    expect(vampire.batChaseSpeed).toBeLessThan(SIM.baseSpeed);
    const s = hall([4]);
    toBat(enemy(s));
    teleport(s, 0, 8, 4);
    step(s);
    expect(enemy(s)).toMatchObject({ chasing: true });
    expect(enemy(s).x).toBeCloseTo(4 + BAT_CHASE_STEP, 9);
  });

  it('never turns into mist', () => {
    const s = hall([4]);
    toBat(enemy(s));
    stageCharge(s, 1, 5, 4, { timer: 600 });
    expect(eventsOf(run(s, 60), 'vampireMisted')).toEqual([]);
  });

  it('takes every pickup of the player it touches, who lives, and is a vampire again', () => {
    const s = hall([4]);
    equip(s, 0);
    teleport(s, 0, 6, 4);
    const id = toBat(enemy(s)).id;
    const log = run(s, 40);
    expect(theEvent(log, 'playerDrained')).toMatchObject({ player: 0, enemyId: id, y: 4 });
    expect(eventsOf(log, 'playerDied')).toEqual([]);
    expect(eventsOf(log, 'shieldBroken')).toEqual([]);
    expect(player(s, 0)).toMatchObject({
      alive: true,
      maxBombs: SIM.startBombs,
      range: SIM.startRange,
      speedLevel: 0,
      kick: false,
      pierce: false,
      shield: false,
    });
    expect(enemy(s)).toMatchObject({ bat: false, bats: 0 });
  });

  it('gives the drained player a moment, then the vampire on top of it bites', () => {
    expect(vampire.drainGuardTicks).toBe(SIM.shieldInvulnTicks);
    const s = hall([4]);
    // Shut in with it, in two cells between crates.
    setCrate(s, 3, 4);
    setCrate(s, 6, 4);
    teleport(s, 0, 5, 4);
    toBat(enemy(s));
    const log = run(s, 60 + vampire.drainGuardTicks);
    const drained = theEvent(log, 'playerDrained');
    const died = theEvent(log, 'playerDied');
    expect(died).toMatchObject({ player: 0, cause: 'enemy' });
    expect(died.tick - drained.tick).toBeGreaterThanOrEqual(vampire.drainGuardTicks);
  });

  it('drains one player at a time, and none that is invulnerable', () => {
    const s = hall([4]);
    teleport(s, 0, 5, 4);
    teleport(s, 1, 5, 4);
    equip(s, 0);
    equip(s, 1);
    player(s, 0).invulnTicks = 200;
    toBat(enemy(s));
    const log = run(s, 30);
    expect(eventsOf(log, 'playerDrained')).toHaveLength(1);
    expect(theEvent(log, 'playerDrained').player).toBe(1);
    expect(player(s, 0)).toMatchObject({ maxBombs: 4, shield: true });
  });

  it('dies for good at the next blast, once it is a vampire again', () => {
    const s = hall([6]);
    Object.assign(enemy(s), { bats: 0, powerTicks: 600 });
    stageFlame(s, 6, 4, 0);
    expect(theEvent(step(s), 'enemyDied')).toMatchObject({
      kind: 'vampire',
      cause: 'blast',
      killedBy: 0,
      puddle: null,
    });
    expect(s.enemies).toEqual([]);
  });

  it('leaves the charges of a drained player on the field, which count against the one it is left with', () => {
    const s = hall([4]);
    equip(s, 0);
    teleport(s, 0, 1, 1);
    stageCharge(s, 0, 3, 1, { timer: 200, range: 6 });
    stageCharge(s, 0, 5, 1, { timer: 400, range: 6 });
    // Too far from the vampire to matter; the bat is put on the player.
    Object.assign(toBat(enemy(s)), { x: 1, y: 2, dir: DIR.Up, moving: false });
    expect(eventsOf(step(s), 'playerDrained')).toEqual([]);
    const log = run(s, 20);
    expect(eventsOf(log, 'playerDrained')).toHaveLength(1);
    expect(s.bombs.map((b) => b.range)).toEqual([6, 6]);
    expect(eventsOf(step(s, only(0, BOMB)), 'bombPlaced')).toEqual([]);
  });

  it('lets the player pick things up again', () => {
    const s = hall([4]);
    toBat(enemy(s));
    teleport(s, 0, 5, 4);
    run(s, 20);
    expect(player(s, 0).maxBombs).toBe(SIM.startBombs);
    teleport(s, 0, 1, 1);
    dropPickup(s, 'bomb', 1, 1);
    step(s);
    expect(player(s, 0).maxBombs).toBe(SIM.startBombs + 1);
  });
});

describe('vampire · determinism', () => {
  it('goes on the same from a copy of the state, as mist and as a bat', () => {
    const s = hall([4, 8], DIR.Right);
    equip(s, 0);
    toBat(enemy(s, 1));
    stageCharge(s, 1, 6, 4, { timer: 90, range: 2 });
    run(s, 20);
    const copy = jsonRoundTrip(s);
    for (let t = 0; t < 400; t++) {
      step(s);
      step(copy);
      expect(hashState(copy)).toBe(hashState(s));
    }
  });

  it('counts the mist and the bat in the hash of the state', () => {
    const s = hall([4]);
    const plain = hashState(s);
    enemy(s).mistTicks = 1;
    const misty = hashState(s);
    enemy(s).mistTicks = 0;
    enemy(s).bat = true;
    expect(new Set([plain, misty, hashState(s)]).size).toBe(3);
  });
});
