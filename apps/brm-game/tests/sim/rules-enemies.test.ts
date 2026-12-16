/**
 * Black-box tests of the ENEMIES rules (header of src/sim/types.ts): the zombie
 * that wanders until it hits a wall, chases the players it sees, bites the ones
 * it touches, dies in a blast and leaves an acid puddle behind; the slime that
 * splits in two at the first blast and leaves slowing goo at the second.
 */
import { describe, expect, it } from 'vitest';
import { ENEMY, SIM, TICK_RATE } from '../../src/config';
import { createGame, hashState, stepGame } from '../../src/sim/game';
import { CELL, DIR, type ArenaDef, type EnemyState, type GameState, type PlacedEnemy } from '../../src/sim/types';
import {
  BOMB,
  arena,
  eventsOf,
  go,
  jsonRoundTrip,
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
} from './helpers';

const WANDER_STEP = ENEMY.zombie.speed / TICK_RATE;
const CHASE_STEP = ENEMY.zombie.chaseSpeed / TICK_RATE;

/** Ticks a zombie takes to cover one cell at the given per-tick step. */
const ticksPerCell = (perTick: number): number => Math.ceil(1 / perTick - 1e-9);

function withEnemies(def: ArenaDef, enemies: PlacedEnemy[]): ArenaDef {
  return { ...def, enemies };
}

const zombie = (cx: number, cy: number): PlacedEnemy => ({ cx, cy, kind: 'zombie' });
const slime = (cx: number, cy: number): PlacedEnemy => ({ cx, cy, kind: 'slime' });
const SLIME_STEP = ENEMY.slime.speed / TICK_RATE;

function enemy(state: GameState, index = 0): EnemyState {
  const e = state.enemies[index];
  if (!e) throw new Error(`no enemy #${index}`);
  return e;
}

/**
 * 13x9 with a long empty row 4 and walls elsewhere in the middle: spawns 1 and 3 on
 * row 1, 2 and 4 on row 7, far from the middle row.
 */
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

describe('enemies · creation', () => {
  it('start on the centre of their cell, heading down, with ids after the placed pickups', () => {
    const s = createGame({
      arena: withEnemies({ ...HALL, lootMode: 'placed', pickups: [{ cx: 3, cy: 4, kind: 'bomb' }] }, [
        zombie(6, 4),
        zombie(9, 4),
      ]),
      players: [{ slot: 0 }, { slot: 1 }],
      seed: 3,
      roundSeconds: 0,
    });
    expect(s.pickups.map((p) => p.id)).toEqual([1]);
    expect(s.enemies).toEqual([
      {
        id: 2,
        kind: 'zombie',
        x: 6,
        y: 4,
        dir: DIR.Down,
        moving: false,
        chasing: false,
        targetX: 6,
        targetY: 4,
        split: false,
        guardTicks: 0,
      },
      {
        id: 3,
        kind: 'zombie',
        x: 9,
        y: 4,
        dir: DIR.Down,
        moving: false,
        chasing: false,
        targetX: 9,
        targetY: 4,
        split: false,
        guardTicks: 0,
      },
    ]);
    expect(s.acid).toEqual([]);
    expect(s.nextId).toBe(4);
  });

  it('keep their cell free of crates, even a crate that is always there', () => {
    const def = arena(['#########', '#1+++++3#', '#+++++++#', '#+++++++#', '#+++++++#', '#4+++++2#', '#########']);
    const s = newGame(withEnemies(def, [zombie(4, 3)]));
    expect(s.grid[3 * def.cols + 4]).toBe(CELL.Empty);
    expect(s.grid[3 * def.cols + 3]).toBe(CELL.Crate);
  });

  it('are absent from the catalogue arenas and from a map without any', () => {
    expect(newGame(HALL).enemies).toEqual([]);
  });
});

describe('enemies · zombie wandering', () => {
  it('walks at its wandering speed, from centre to centre, and keeps its heading while the way is open', () => {
    // Heading down from (6,4) is a wall: it turns left or right along the row, at random.
    const s = newGame(withEnemies(HALL, [zombie(6, 4)]));
    step(s);
    const e = enemy(s);
    expect([DIR.Left, DIR.Right]).toContain(e.dir);
    expect(e.moving).toBe(true);
    expect(Math.abs(e.x - 6)).toBeCloseTo(WANDER_STEP, 9);
    expect(e.y).toBe(4);
    const dir = e.dir;
    run(s, ticksPerCell(WANDER_STEP) * 2);
    expect(enemy(s).dir).toBe(dir);
    expect(enemy(s).y).toBe(4);
  });

  it('turns when it hits a wall, never back where it came from while there is another way', () => {
    // Row 4 ends against the border wall: at (11,4) the only ways on are up and down.
    const s = newGame(withEnemies(HALL, [zombie(10, 4)]), { players: 1 });
    teleport(s, 0, 1, 7);
    enemy(s).dir = DIR.Right;
    runTo(s, ticksPerCell(WANDER_STEP) + 1);
    const e = enemy(s);
    expect([DIR.Up, DIR.Down]).toContain(e.dir);
    expect(e.x).toBe(11);
  });

  it('goes back only from a dead end, and waits when boxed in', () => {
    const dead = arena(['#########', '#1-----3#', '#-#####-#', '#-##----#', '#-#####-#', '#4-----2#', '#########']);
    const s = newGame(withEnemies(dead, [zombie(4, 3)]), { players: 1 });
    enemy(s).dir = DIR.Left;
    step(s);
    expect(enemy(s).dir).toBe(DIR.Right);
    expect(enemy(s).x).toBeGreaterThan(4);

    const box = arena(['#########', '#1-----3#', '#-#####-#', '#-##-##-#', '#-#####-#', '#4-----2#', '#########']);
    const boxed = newGame(withEnemies(box, [zombie(4, 3)]), { players: 1 });
    run(boxed, 30);
    expect(enemy(boxed)).toMatchObject({ x: 4, y: 3, moving: false });
  });

  it('is stopped by charges like by walls, and turns around when one is laid ahead of it', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 1 });
    teleport(s, 0, 1, 7);
    enemy(s).dir = DIR.Right;
    step(s);
    expect(enemy(s).dir).toBe(DIR.Right);
    // A charge appears on the cell it is walking into: back it goes.
    stageCharge(s, 0, 7, 4);
    step(s);
    expect(enemy(s).dir).toBe(DIR.Left);
    expect(enemy(s).x).toBeLessThan(6 + WANDER_STEP);
  });
});

describe('enemies · zombie sight and chase', () => {
  it('sees a player ahead within its sight, turns that way and chases at its chasing speed', () => {
    const s = newGame(withEnemies(HALL, [zombie(4, 4)]), { players: 1 });
    teleport(s, 0, 4 + ENEMY.zombie.sight, 4);
    enemy(s).dir = DIR.Right;
    const log = step(s);
    expect(theEvent(log, 'enemySpotted')).toMatchObject({ enemyId: enemy(s).id, player: 0, x: 4, y: 4 });
    expect(enemy(s)).toMatchObject({ chasing: true, dir: DIR.Right, targetX: 4 + ENEMY.zombie.sight, targetY: 4 });
    expect(enemy(s).x).toBeCloseTo(4 + CHASE_STEP, 9);
    // Spotting is announced once, not on every centre.
    expect(eventsOf(run(s, ticksPerCell(CHASE_STEP) + 2), 'enemySpotted')).toEqual([]);
  });

  it('sees to its sides too, but never behind, nor past its sight', () => {
    const side = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 1 });
    teleport(side, 0, 9, 4);
    enemy(side).dir = DIR.Up;
    step(side);
    expect(enemy(side)).toMatchObject({ chasing: true, dir: DIR.Right });

    const behind = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 1 });
    teleport(behind, 0, 4, 4);
    enemy(behind).dir = DIR.Right;
    expect(eventsOf(step(behind), 'enemySpotted')).toEqual([]);
    expect(enemy(behind).chasing).toBe(false);

    const far = newGame(withEnemies(HALL, [zombie(4, 4)]), { players: 1 });
    teleport(far, 0, 4 + ENEMY.zombie.sight + 1, 4);
    enemy(far).dir = DIR.Right;
    step(far);
    expect(enemy(far).chasing).toBe(false);
  });

  it('does not see through walls, crates or charges', () => {
    const s = newGame(withEnemies(HALL, [zombie(3, 4)]), { players: 2 });
    teleport(s, 0, 8, 4);
    teleport(s, 1, 6, 1);
    enemy(s).dir = DIR.Right;
    stageCharge(s, 1, 6, 4);
    step(s);
    expect(enemy(s).chasing).toBe(false);
  });

  it('picks the nearest player in view', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 2 });
    teleport(s, 0, 11, 4);
    teleport(s, 1, 3, 4);
    enemy(s).dir = DIR.Up;
    const log = step(s);
    expect(theEvent(log, 'enemySpotted').player).toBe(1);
    expect(enemy(s).dir).toBe(DIR.Left);
  });

  it('keeps going to where it last saw its prey, then wanders again', () => {
    const s = newGame(withEnemies(HALL, [zombie(4, 4)]), { players: 1 });
    teleport(s, 0, 7, 4);
    enemy(s).dir = DIR.Right;
    step(s);
    // The prey vanishes from the row (up the side column, out of view).
    teleport(s, 0, 11, 1);
    run(s, ticksPerCell(CHASE_STEP) * 3 + 2);
    expect(enemy(s).x).toBeGreaterThanOrEqual(7);
    expect(enemy(s).chasing).toBe(false);
  });
});

describe('enemies · bites', () => {
  it('a zombie that touches a player kills it (cause enemy), without a kill to anybody', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 2 });
    teleport(s, 0, 6 + ENEMY.reach + 0.05, 4);
    enemy(s).dir = DIR.Down;
    const log = run(s, 5);
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'enemy', killedBy: null });
    expect(player(s, 0)).toMatchObject({ alive: false, deathCause: 'enemy', killedBy: null });
    expect(s.players.map((p) => p.kills)).toEqual([0, 0]);
  });

  it('a shield takes the bite and leaves the player invulnerable for a while', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 2 });
    teleport(s, 0, 6, 4);
    player(s, 0).shield = true;
    const log = step(s);
    expect(eventsOf(log, 'shieldBroken')).toHaveLength(1);
    expect(player(s, 0)).toMatchObject({ alive: true, shield: false, invulnTicks: SIM.shieldInvulnTicks });
  });

  it('players never collide with zombies, nor zombies with each other', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4), zombie(7, 4)]), { players: 1 });
    teleport(s, 0, 1, 7);
    enemy(s, 0).dir = DIR.Right;
    enemy(s, 1).dir = DIR.Left;
    step(s);
    expect(enemy(s, 0).x).toBeGreaterThan(6);
    expect(enemy(s, 1).x).toBeLessThan(7);
  });
});

describe('enemies · death and acid', () => {
  it('a flame kills a zombie, credited to the flame owner but not counted as a kill, and leaves acid', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 2 });
    stageFlame(s, 6, 4, 1, 5);
    const log = step(s);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'zombie', cause: 'blast', killedBy: 1, puddle: 'acid' });
    expect(s.enemies).toEqual([]);
    expect(s.acid).toEqual([{ cx: 6, cy: 4, timer: ENEMY.acidTicks }]);
    expect(s.players.map((p) => p.kills)).toEqual([0, 0]);
  });

  it('a real blast does it too, with the cell of its rounded position', () => {
    const s = newGame(withEnemies(HALL, [zombie(9, 4)]), { players: 2 });
    teleport(s, 0, 1, 7);
    teleport(s, 1, 11, 7);
    enemy(s).dir = DIR.Left;
    stageCharge(s, 0, 7, 4, { timer: 1 });
    const log = run(s, 2);
    const died = theEvent(log, 'enemyDied');
    expect(died.killedBy).toBe(0);
    expect(s.acid.map(({ cx, cy }) => [cx, cy])).toEqual([[Math.round(died.x), Math.round(died.y)]]);
  });

  it('acid lasts its time, kills the players who step on it, and then dries up', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 3 });
    stageFlame(s, 6, 4, 1, 1);
    step(s);
    const spilled = s.tick;
    run(s, SIM.flameTicks);
    // A player walking into the puddle dies of acid.
    teleport(s, 0, 4, 4);
    let log = run(s, 60, only(0, go(DIR.Right)));
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'acid', killedBy: null });
    // The puddle goes away exactly ENEMY.acidTicks ticks after it appeared.
    runTo(s, spilled + ENEMY.acidTicks - 1);
    expect(s.acid).toHaveLength(1);
    step(s);
    expect(s.acid).toEqual([]);
    teleport(s, 1, 6, 4);
    log = step(s);
    expect(eventsOf(log, 'playerDied')).toEqual([]);
  });

  it('acid does not hurt an invulnerable player, nor zombies, and blocks nobody', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4), zombie(8, 4)]), { players: 2 });
    stageFlame(s, 6, 4, 1, 1);
    step(s);
    expect(s.enemies).toHaveLength(1);
    teleport(s, 0, 6, 4);
    player(s, 0).invulnTicks = 10;
    enemy(s).dir = DIR.Left;
    enemy(s).x = 7;
    enemy(s).y = 4;
    const log = run(s, 5);
    expect(eventsOf(log, 'playerDied').filter((e) => e.cause === 'acid')).toEqual([]);
    expect(s.enemies).toHaveLength(1);
  });

  it('a sliding charge stops before a zombie', () => {
    const s = newGame(withEnemies(HALL, [zombie(8, 4)]), { players: 2 });
    teleport(s, 0, 3, 4);
    teleport(s, 1, 11, 7);
    enemy(s).dir = DIR.Down;
    player(s, 0).kick = true;
    stageCharge(s, 1, 4, 4);
    run(s, 40, only(0, go(DIR.Right)));
    const charge = s.bombs[0];
    expect(charge).toBeDefined();
    expect(charge!.slideDir).toBeNull();
    expect(charge!.x).toBe(7);
  });

  it('a collapsing ring takes zombies with it, without acid, and wipes the puddles on it', () => {
    // The zombie is boxed in on ring 0; the players wait on ring 1 and beyond.
    const s = newGame(withEnemies(HALL, [zombie(1, 4)]), { players: 2, roundSeconds: 1 });
    teleport(s, 0, 4, 4);
    teleport(s, 1, 8, 4);
    s.acid.push({ cx: 1, cy: 2, timer: ENEMY.acidTicks });
    s.grid[3 * s.cols + 1] = CELL.Wall;
    s.grid[5 * s.cols + 1] = CELL.Wall;
    s.grid[4 * s.cols + 2] = CELL.Wall;
    const log = runTo(s, s.roundTicks + SIM.ringWarningTicks);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ cause: 'fall', killedBy: null, puddle: null, x: 1, y: 4 });
    expect(s.enemies).toEqual([]);
    expect(s.acid).toEqual([]);
  });
});

describe('enemies · slime', () => {
  it('wanders at its own pace and never chases anybody', () => {
    const s = newGame(withEnemies(HALL, [slime(9, 4)]), { players: 2 });
    teleport(s, 0, 5, 4);
    teleport(s, 1, 11, 7);
    enemy(s).dir = DIR.Left;
    const log = run(s, 20);
    expect(eventsOf(log, 'enemySpotted')).toEqual([]);
    expect(enemy(s).chasing).toBe(false);
    expect(enemy(s).x).toBeCloseTo(9 - 20 * SLIME_STEP, 9);
  });

  it('turns at the walls like a zombie', () => {
    const s = newGame(withEnemies(HALL, [slime(10, 4)]), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    enemy(s).dir = DIR.Right;
    run(s, ticksPerCell(SLIME_STEP) + 2);
    expect(enemy(s).x).toBe(11);
    expect([DIR.Up, DIR.Down]).toContain(enemy(s).dir);
  });

  it('kills a player it touches, or breaks the shield', () => {
    const s = newGame(withEnemies(HALL, [slime(6, 4)]), { players: 3 });
    teleport(s, 0, 6, 4);
    teleport(s, 1, 1, 1);
    let log = step(s);
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'enemy', killedBy: null });
    teleport(s, 1, Math.round(enemy(s).x), 4);
    player(s, 1).shield = true;
    log = step(s);
    expect(eventsOf(log, 'shieldBroken')).toHaveLength(1);
    expect(player(s, 1).alive).toBe(true);
  });

  it('splits in two at its first blast: same spot, opposite ways, both guarded', () => {
    const s = newGame(withEnemies(HALL, [slime(6, 4)]), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    enemy(s).dir = DIR.Right;
    const id = enemy(s).id;
    stageFlame(s, 6, 4, 1, 1);
    const log = step(s);
    expect(eventsOf(log, 'enemyDied')).toEqual([]);
    expect(theEvent(log, 'enemySplit')).toMatchObject({ enemyId: id, newId: id + 1, kind: 'slime' });
    expect(s.enemies).toHaveLength(2);
    const [a, b] = s.enemies as [EnemyState, EnemyState];
    expect([a.id, b.id]).toEqual([id, id + 1]);
    expect([a.dir, b.dir]).toEqual([DIR.Right, DIR.Left]);
    expect(b.x).toBe(a.x);
    expect(a).toMatchObject({ split: true, guardTicks: ENEMY.splitGuardTicks });
    expect(b).toMatchObject({ split: true, guardTicks: ENEMY.splitGuardTicks });
    expect(s.goo).toEqual([]);
    expect(s.nextId).toBe(id + 2);
  });

  it('the halves outlive the flames of the blast that split them, then die at the next one and leave goo', () => {
    const s = newGame(withEnemies(HALL, [slime(6, 4)]), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    enemy(s).dir = DIR.Right;
    const flames = (): void => {
      for (let cx = 3; cx <= 9; cx++) stageFlame(s, cx, 4, 0, 1);
    };
    flames();
    step(s);
    run(s, ENEMY.splitGuardTicks - 2);
    flames();
    let log = step(s);
    expect(eventsOf(log, 'enemyDied')).toEqual([]);
    expect(s.enemies).toHaveLength(2);
    flames();
    log = step(s);
    const died = eventsOf(log, 'enemyDied');
    expect(died.map((e) => [e.kind, e.cause, e.killedBy, e.puddle])).toEqual([
      ['slime', 'blast', 0, 'goo'],
      ['slime', 'blast', 0, 'goo'],
    ]);
    expect(s.enemies).toEqual([]);
    expect(s.goo).toEqual(died.map((e) => ({ cx: Math.round(e.x), cy: Math.round(e.y) })));
    expect(s.players.map((p) => p.kills)).toEqual([0, 0]);
  });

  it('a real blast splits it and both halves get away', () => {
    const s = newGame(withEnemies(HALL, [slime(9, 4)]), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    enemy(s).dir = DIR.Left;
    stageCharge(s, 0, 7, 4, { timer: 1, range: 2 });
    const log = run(s, SIM.flameTicks + 10);
    expect(eventsOf(log, 'enemySplit')).toHaveLength(1);
    expect(eventsOf(log, 'enemyDied')).toEqual([]);
    expect(s.enemies).toHaveLength(2);
  });

  it('goo stays for the rest of the round and halves the speed of whoever walks in it', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 1, 1, 7);
    s.goo.push({ cx: 4, cy: 4 }, { cx: 5, cy: 4 }, { cx: 6, cy: 4 });
    teleport(s, 0, 4, 4);
    let log = step(s, only(0, go(DIR.Right)));
    expect(theEvent(log, 'playerSlowed')).toMatchObject({ player: 0, cx: 4, cy: 4 });
    expect(player(s, 0).slowed).toBe(true);
    const from = player(s, 0).x;
    log = run(s, 10, only(0, go(DIR.Right)));
    expect(eventsOf(log, 'playerSlowed')).toEqual([]);
    expect(player(s, 0).x - from).toBeCloseTo((10 * SIM.baseSpeed * ENEMY.gooSlow) / TICK_RATE, 9);
    // Out of it, the player is quick again.
    teleport(s, 0, 8, 4);
    step(s);
    expect(player(s, 0).slowed).toBe(false);
    run(s, 2000);
    expect(s.goo).toHaveLength(3);
    expect(player(s, 0).alive).toBe(true);
  });

  it('a collapsing ring takes a slime without goo, and wipes the goo on it', () => {
    const s = newGame(withEnemies(HALL, [slime(1, 4)]), { players: 2, roundSeconds: 1 });
    teleport(s, 0, 4, 4);
    teleport(s, 1, 8, 4);
    s.goo.push({ cx: 1, cy: 2 }, { cx: 5, cy: 4 });
    s.grid[3 * s.cols + 1] = CELL.Wall;
    s.grid[5 * s.cols + 1] = CELL.Wall;
    s.grid[4 * s.cols + 2] = CELL.Wall;
    const log = runTo(s, s.roundTicks + SIM.ringWarningTicks);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'slime', cause: 'fall', puddle: null });
    expect(s.goo).toEqual([{ cx: 5, cy: 4 }]);
  });
});

describe('enemies · blasts wipe puddles', () => {
  it('an explosion wipes the acid and the goo on the cells it reaches, and only those', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    s.acid.push({ cx: 4, cy: 4, timer: ENEMY.acidTicks }, { cx: 10, cy: 4, timer: ENEMY.acidTicks });
    s.goo.push({ cx: 7, cy: 4 }, { cx: 1, cy: 4 }, { cx: 6, cy: 2 });
    stageCharge(s, 0, 6, 4, { timer: 1, range: 3 });
    const log = step(s);
    // In the order of the blast cells: centre, then up, right, down, left.
    expect(eventsOf(log, 'puddleCleared').map(({ kind, cx, cy }) => [kind, cx, cy])).toEqual([
      ['goo', 7, 4],
      ['acid', 4, 4],
    ]);
    // Out of reach along the row, and behind a wall.
    expect(s.acid).toEqual([{ cx: 10, cy: 4, timer: ENEMY.acidTicks - 1 }]);
    expect(s.goo).toEqual([
      { cx: 1, cy: 4 },
      { cx: 6, cy: 2 },
    ]);
  });

  it('the flames that linger wipe nothing: only the explosion does, as it goes off', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    stageCharge(s, 0, 6, 4, { timer: 1, range: 1 });
    step(s);
    s.goo.push({ cx: 6, cy: 4 });
    s.acid.push({ cx: 7, cy: 4, timer: ENEMY.acidTicks });
    const log = run(s, SIM.flameTicks);
    expect(eventsOf(log, 'puddleCleared')).toEqual([]);
    expect(s.goo).toHaveLength(1);
    expect(s.acid).toHaveLength(1);
  });

  it('the puddle of an enemy the blast kills is left after the wipe, and stays', () => {
    const s = newGame(withEnemies(HALL, [zombie(7, 4)]), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    enemy(s).dir = DIR.Right;
    s.acid.push({ cx: 7, cy: 4, timer: 100 });
    stageCharge(s, 0, 6, 4, { timer: 1, range: 2 });
    const log = step(s);
    expect(eventsOf(log, 'puddleCleared')).toHaveLength(1);
    const died = theEvent(log, 'enemyDied');
    expect(died.puddle).toBe('acid');
    expect(s.acid).toEqual([{ cx: Math.round(died.x), cy: Math.round(died.y), timer: ENEMY.acidTicks }]);
    run(s, SIM.flameTicks);
    expect(s.acid).toHaveLength(1);
  });

  it('a later blast wipes the goo of a slime, and the floor is clean again', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 1, 1, 7);
    s.goo.push({ cx: 5, cy: 4 });
    stageCharge(s, 1, 3, 4, { timer: 1, range: 2 });
    teleport(s, 0, 1, 1);
    step(s);
    expect(s.goo).toEqual([]);
    run(s, SIM.flameTicks);
    teleport(s, 0, 5, 4);
    step(s);
    expect(player(s, 0).slowed).toBe(false);
  });
});

describe('enemies · rounds', () => {
  it('do not keep a round going: it ends on the players alone', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 2 });
    teleport(s, 1, 6, 4);
    const log = run(s, SIM.roundEndTicks + 2);
    expect(theEvent(log, 'roundOver').winner).toBe(0);
    expect(s.enemies).toHaveLength(1);
  });

  it('play the same round from the same seed, also through JSON', () => {
    const play = (state: GameState): string[] => {
      const hashes: string[] = [];
      for (let t = 0; t < 900; t++) {
        stepGame(state, [go(((t >> 6) % 4) as 0 | 1 | 2 | 3), t % 97 === 0 ? BOMB : null]);
        if (t % 50 === 0) hashes.push(hashState(state));
      }
      return hashes;
    };
    const def = withEnemies(HALL, [zombie(4, 4), zombie(8, 4), zombie(6, 4), slime(10, 4), slime(2, 4)]);
    const a = newGame(def, { seed: 9 });
    const b = jsonRoundTrip(newGame(def, { seed: 9 }));
    expect(play(a)).toEqual(play(b));
  });
});
