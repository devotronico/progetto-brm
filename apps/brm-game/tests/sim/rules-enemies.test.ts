/**
 * Black-box tests of the ENEMIES rules (header of src/sim/types.ts): the zombie
 * that wanders until it hits a wall, chases the players it sees, bites the ones
 * it touches, dies in a blast and leaves an acid puddle behind; the slime that
 * splits in two at the first blast and leaves slowing goo at the second; the
 * mummy under its pyramid and its spikes; the alien, its laser, its teleport and
 * its portal; the robot, its missiles, its kicks and the mine it leaves;
 * Pulcinella, who follows the automata, raises crates against the blasts and
 * leaves a firecracker. The ghost has its own file, rules-ghost.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { ENEMY, SIM, TICK_RATE } from '../../src/config';
import { createGame, hashState, stepGame } from '../../src/sim/game';
import {
  CELL,
  DIR,
  NO_OWNER,
  type ArenaDef,
  type BombState,
  type EnemyState,
  type GameState,
  type GooState,
  type PlacedEnemy,
} from '../../src/sim/types';
import {
  BOMB,
  arena,
  cellAt,
  openArena,
  dropPickup,
  setCell,
  setCrate,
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
  walkStep,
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
/** A slime puddle whose slime rises in `timer` ticks (default: just spilled). */
const goo = (cx: number, cy: number, timer: number = ENEMY.gooRiseTicks): GooState => ({ cx, cy, timer });
const mummy = (cx: number, cy: number): PlacedEnemy => ({ cx, cy, kind: 'mummy' });
const alien = (cx: number, cy: number): PlacedEnemy => ({ cx, cy, kind: 'alien' });
const robot = (cx: number, cy: number): PlacedEnemy => ({ cx, cy, kind: 'robot' });
const pulcinella = (cx: number, cy: number): PlacedEnemy => ({ cx, cy, kind: 'pulcinella' });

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
        sheltered: false,
        powerTicks: 0,
        aimTicks: 0,
        reloadTicks: 0,
        crates: 0,
        fadeTicks: 0,
        fades: 0,
        mistTicks: 0,
        bat: false,
        bats: 0,
        underTicks: 0,
        moundTicks: 0,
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
        sheltered: false,
        powerTicks: 0,
        aimTicks: 0,
        reloadTicks: 0,
        crates: 0,
        fadeTicks: 0,
        fades: 0,
        mistTicks: 0,
        bat: false,
        bats: 0,
        underTicks: 0,
        moundTicks: 0,
      },
    ]);
    expect(s.acid).toEqual([]);
    expect(s.spikes).toEqual([]);
    expect(s.portals).toEqual([]);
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
    expect(s.acid).toEqual([{ cx: 6, cy: 4, timer: ENEMY.acidSpreadTicks }]);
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

  it('acid turns the players who step on it into zombies, spreads once to the floor around it and never dries', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 3 });
    stageFlame(s, 6, 4, 1, 1);
    step(s);
    const spilled = s.tick;
    run(s, SIM.flameTicks);
    // A player walking into the puddle turns zombie, and stays alive.
    teleport(s, 0, 4, 4);
    let log = run(s, 60, only(0, go(DIR.Right)));
    expect(theEvent(log, 'playerZombified')).toMatchObject({ player: 0, cx: 6, cy: 4 });
    expect(eventsOf(log, 'playerDied')).toEqual([]);
    expect(player(s, 0).alive).toBe(true);
    // Exactly ENEMY.acidSpreadTicks ticks after it appeared it spreads onto the floor cells next to it:
    // the hall's row 4 has walls above and below.
    runTo(s, spilled + ENEMY.acidSpreadTicks - 1);
    expect(s.acid).toEqual([{ cx: 6, cy: 4, timer: 1 }]);
    log = step(s);
    expect(theEvent(log, 'acidSpread')).toEqual({
      type: 'acidSpread',
      tick: spilled + ENEMY.acidSpreadTicks,
      cx: 6,
      cy: 4,
      cells: [
        { cx: 7, cy: 4 },
        { cx: 5, cy: 4 },
      ],
    });
    expect(s.acid).toEqual([
      { cx: 6, cy: 4, timer: 0 },
      { cx: 7, cy: 4, timer: 0 },
      { cx: 5, cy: 4, timer: 0 },
    ]);
    // Only once, and for good.
    log = run(s, ENEMY.acidSpreadTicks * 2);
    expect(eventsOf(log, 'acidSpread')).toEqual([]);
    expect(s.acid).toHaveLength(3);
    teleport(s, 1, 7, 4);
    log = step(s);
    expect(theEvent(log, 'playerZombified')).toMatchObject({ player: 1, cx: 7, cy: 4 });
  });

  it('acid spreads only onto floor without acid: not onto walls, crates, pits or puddles it would meet', () => {
    const s = newGame(openArena(9, 9), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 7, 7);
    setCell(s, 4, 3, CELL.Wall);
    setCrate(s, 5, 4);
    setCell(s, 4, 5, CELL.Pit);
    s.acid.push({ cx: 4, cy: 4, timer: 1 }, { cx: 3, cy: 4, timer: 50 });
    const log = step(s);
    expect(eventsOf(log, 'acidSpread')).toEqual([]);
    expect(s.acid).toEqual([
      { cx: 4, cy: 4, timer: 0 },
      { cx: 3, cy: 4, timer: 49 },
    ]);
    // The other one still spreads in its own time, past the first.
    run(s, 49);
    expect(s.acid.map(({ cx, cy }) => [cx, cy]).sort()).toEqual([
      [2, 4],
      [3, 3],
      [3, 4],
      [3, 5],
      [4, 4],
    ]);
  });

  it('a zombie bursting on acid gives the puddle a new countdown to its spread', () => {
    const s = newGame(withEnemies(HALL, [zombie(6, 4)]), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    s.acid.push({ cx: 6, cy: 4, timer: 0 });
    stageFlame(s, 6, 4, 1, 1);
    step(s);
    expect(s.acid).toEqual([{ cx: 6, cy: 4, timer: ENEMY.acidSpreadTicks }]);
  });

  it('acid does nothing to an invulnerable player, nor to zombies, and blocks nobody', () => {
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
    expect(eventsOf(log, 'playerZombified')).toEqual([]);
    expect(player(s, 0).zombieTicks).toBe(0);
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
    s.acid.push({ cx: 1, cy: 2, timer: ENEMY.acidSpreadTicks });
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
    expect(s.goo).toEqual(died.map((e) => ({ cx: Math.round(e.x), cy: Math.round(e.y), timer: ENEMY.gooRiseTicks })));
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

  it('goo halves the speed of whoever walks in it', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 1, 1, 7);
    s.goo.push(goo(4, 4), goo(5, 4), goo(6, 4));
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
    expect(s.goo).toHaveLength(3);
  });

  it('a whole slime rises out of its goo ENEMY.gooRiseTicks after it burst, and the puddle is gone', () => {
    const s = newGame(withEnemies(HALL, [slime(6, 4)]), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    enemy(s).split = true;
    stageFlame(s, 6, 4, 0, 1);
    const burst = theEvent(step(s), 'enemyDied');
    expect(burst.puddle).toBe('goo');
    expect(s.goo).toEqual([goo(6, 4)]);
    const id = s.nextId;
    expect(eventsOf(run(s, ENEMY.gooRiseTicks - 1), 'slimeRisen')).toEqual([]);
    expect(s.goo).toEqual([goo(6, 4, 1)]);
    const log = step(s);
    expect(theEvent(log, 'slimeRisen')).toMatchObject({
      tick: burst.tick + ENEMY.gooRiseTicks,
      enemyId: id,
      cx: 6,
      cy: 4,
    });
    expect(s.goo).toEqual([]);
    expect(s.enemies).toHaveLength(1);
    expect(enemy(s)).toMatchObject({ id, kind: 'slime', x: 6, y: 4, dir: DIR.Down, split: false, guardTicks: 0 });
    expect(s.nextId).toBe(id + 1);
    // Whole again: the next blast splits it.
    stageFlame(s, Math.round(enemy(s).x), 4, 0, 1);
    expect(eventsOf(step(s), 'enemySplit')).toHaveLength(1);
  });

  it('a slime bursting on its puddle again starts the wait over', () => {
    const s = newGame(withEnemies(HALL, [slime(6, 4)]), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    enemy(s).split = true;
    s.goo.push(goo(6, 4, 50));
    stageFlame(s, 6, 4, 0, 1);
    step(s);
    expect(s.goo).toEqual([goo(6, 4)]);
  });

  it('waits while its cell is taken - a player overlapping it, a charge on it - and rises as soon as it is free', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 0, 5.5, 4);
    teleport(s, 1, 1, 7);
    s.goo.push(goo(5, 4, 1), goo(3, 4, 1));
    stageCharge(s, 1, 3, 4, { timer: 900 });
    let log = run(s, 30);
    expect(eventsOf(log, 'slimeRisen')).toEqual([]);
    expect(s.goo).toEqual([goo(5, 4, 0), goo(3, 4, 0)]);
    // The player steps off: up it comes, on that very tick; the charge still holds the other.
    teleport(s, 0, 7, 4);
    log = step(s);
    expect(eventsOf(log, 'slimeRisen').map((e) => [e.cx, e.cy])).toEqual([[5, 4]]);
    expect(s.goo).toEqual([goo(3, 4, 0)]);
    expect(player(s, 0).alive).toBe(true);
  });

  it('waits while the map is full: twelve whole slimes, ENEMY.maxLoad', () => {
    const s = newGame(withEnemies(HALL, [slime(6, 4)]), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    for (let k = 1; k < ENEMY.maxLoad / 2; k++) s.enemies.push({ ...enemy(s), id: s.nextId++ });
    s.goo.push(goo(10, 4, 1));
    expect(eventsOf(run(s, 5), 'slimeRisen')).toEqual([]);
    s.enemies.pop();
    expect(eventsOf(step(s), 'slimeRisen')).toHaveLength(1);
    expect(s.enemies).toHaveLength(ENEMY.maxLoad / 2);
  });

  it('a player on the next cell does not hold it back, and the slime bites one that comes too close', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 0, 6, 4);
    teleport(s, 1, 1, 7);
    s.goo.push(goo(5, 4, 1));
    expect(eventsOf(step(s), 'slimeRisen')).toHaveLength(1);
    expect(player(s, 0).alive).toBe(true);
    teleport(s, 0, 5.5, 4);
    expect(theEvent(step(s), 'playerDied')).toMatchObject({ player: 0, cause: 'enemy' });
  });

  it('a collapsing ring takes a slime without goo, and wipes the goo on it', () => {
    const s = newGame(withEnemies(HALL, [slime(1, 4)]), { players: 2, roundSeconds: 1 });
    teleport(s, 0, 4, 4);
    teleport(s, 1, 8, 4);
    s.goo.push(goo(1, 2), goo(5, 4));
    s.grid[3 * s.cols + 1] = CELL.Wall;
    s.grid[5 * s.cols + 1] = CELL.Wall;
    s.grid[4 * s.cols + 2] = CELL.Wall;
    const log = runTo(s, s.roundTicks + SIM.ringWarningTicks);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'slime', cause: 'fall', puddle: null });
    expect(s.goo.map(({ cx, cy }) => ({ cx, cy }))).toEqual([{ cx: 5, cy: 4 }]);
  });
});

describe('enemies · mummy', () => {
  /** A hall with the players out of the way, in the corners of rows 1 and 7. */
  function hall(enemies: PlacedEnemy[], players = 2): GameState {
    const s = newGame(withEnemies(HALL, enemies), { players });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 11, 7);
    if (players > 2) teleport(s, 2, 1, 7);
    return s;
  }

  it('wanders at its pace, then sees a player and chases it faster, like a zombie', () => {
    const s = hall([mummy(9, 4)]);
    enemy(s).dir = DIR.Left;
    run(s, 10);
    expect(enemy(s).x).toBeCloseTo(9 - (10 * ENEMY.mummy.speed) / TICK_RATE, 9);
    // Back on its cell centre, it looks around and sees player 0 six cells ahead.
    const m = enemy(s);
    m.x = 9;
    teleport(s, 0, 3, 4);
    const log = step(s);
    expect(theEvent(log, 'enemySpotted')).toMatchObject({ kind: 'mummy', player: 0 });
    expect(enemy(s).chasing).toBe(true);
    const from = enemy(s).x;
    run(s, 6);
    expect(from - enemy(s).x).toBeCloseTo((6 * ENEMY.mummy.chaseSpeed) / TICK_RATE, 9);
  });

  it('sees and bites zombie players too', () => {
    const s = hall([mummy(9, 4)]);
    enemy(s).dir = DIR.Left;
    teleport(s, 0, 6, 4);
    player(s, 0).zombieTicks = 300;
    const log = run(s, 120);
    expect(theEvent(log, 'enemySpotted')).toMatchObject({ kind: 'mummy', player: 0 });
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'enemy', killedBy: null });
  });

  it('raises its pyramid when a blast is about to reach it, and comes out unhurt once the flames are out', () => {
    const s = hall([mummy(8, 4)]);
    enemy(s).dir = DIR.Right;
    stageCharge(s, 0, 6, 4, { timer: ENEMY.mummy.shelterLeadTicks + 10, range: 3 });
    // The fuse reaches the lead on the 11th tick (the timers tick after the enemies move).
    let log = run(s, 10);
    expect(eventsOf(log, 'mummySheltered')).toEqual([]);
    expect(enemy(s).x).toBeGreaterThan(8);
    log = step(s);
    expect(theEvent(log, 'mummySheltered')).toMatchObject({ cx: 8, cy: 4 });
    const raised = s.tick;
    // Snapped to the centre of its cell, still, with the power spent (and already a tick into its recharge).
    expect(enemy(s)).toMatchObject({
      x: 8,
      y: 4,
      sheltered: true,
      moving: false,
      powerTicks: ENEMY.mummy.powerTicks - 1,
    });
    log = run(s, ENEMY.mummy.shelterLeadTicks + 2);
    expect(theEvent(log, 'explosion').cells.some((c) => c.cx === 8 && c.cy === 4)).toBe(true);
    expect(eventsOf(log, 'enemyDied')).toEqual([]);
    expect(enemy(s).sheltered).toBe(true);
    log = run(s, SIM.flameTicks + 2);
    expect(theEvent(log, 'mummyUncovered')).toMatchObject({ cx: 8, cy: 4 });
    expect(eventsOf(log, 'enemyDied')).toEqual([]);
    expect(enemy(s).sheltered).toBe(false);
    run(s, 5);
    expect(enemy(s).x).not.toBe(8);
    expect(enemy(s).powerTicks).toBe(ENEMY.mummy.powerTicks - 1 - (s.tick - raised));
  });

  it('with its power spent, a blast takes it out and it leaves spikes; the power comes back in time', () => {
    const s = hall([mummy(8, 4)]);
    enemy(s).powerTicks = 2;
    run(s, 2);
    expect(enemy(s).powerTicks).toBe(0);
    enemy(s).powerTicks = 100;
    stageFlame(s, Math.round(enemy(s).x), 4, 1, 1);
    const log = step(s);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'mummy', cause: 'blast', killedBy: 1, puddle: 'spikes' });
    expect(s.spikes).toEqual([{ cx: 8, cy: 4 }]);
    expect(s.enemies).toEqual([]);
  });

  it('under its pyramid it neither moves nor bites, and its cell is solid', () => {
    const s = hall([mummy(6, 4), zombie(9, 4)], 3);
    const m = enemy(s);
    m.sheltered = true;
    m.powerTicks = 500;
    // A long flame keeps it under.
    stageFlame(s, 6, 4, 0, 400);
    const z = enemy(s, 1);
    z.dir = DIR.Left;
    teleport(s, 0, 3, 4);
    // Player 2 already overlaps the pyramid's cell: it may walk out.
    teleport(s, 2, 6.4, 4);
    player(s, 2).invulnTicks = 400;
    let minZombieX = Infinity;
    // Overlapping the pyramid, player 2 cannot lay a charge on it.
    let log = step(s, [null, null, { move: null, alt: null, bomb: true }]);
    expect(eventsOf(log, 'bombPlaced')).toEqual([]);
    for (let i = 0; i < 150; i++) {
      log = log.concat(
        step(s, [{ move: DIR.Right, alt: null, bomb: false }, null, { move: DIR.Right, alt: null, bomb: false }]),
      );
      minZombieX = Math.min(minZombieX, z.x);
    }
    expect(m).toMatchObject({ x: 6, y: 4, sheltered: true });
    expect(eventsOf(log, 'playerDied')).toEqual([]);
    expect(player(s, 0).x).toBeLessThanOrEqual(5);
    expect(minZombieX).toBeGreaterThanOrEqual(7);
    expect(player(s, 2).x).toBeGreaterThan(7);
  });

  it('spikes take out a player who steps on them (the shield takes it); a later blast breaks them', () => {
    const s = hall([], 3);
    s.spikes.push({ cx: 4, cy: 4 });
    teleport(s, 0, 3, 4);
    let log = run(s, 30, only(0, go(DIR.Right)));
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'spikes', killedBy: null });
    teleport(s, 2, 5, 4);
    player(s, 2).shield = true;
    log = run(s, 30, [null, null, { move: DIR.Left, alt: null, bomb: false }]);
    expect(theEvent(log, 'shieldBroken')).toMatchObject({ player: 2 });
    expect(player(s, 2).alive).toBe(true);
    expect(s.spikes).toHaveLength(1);
    stageCharge(s, 1, 6, 4, { timer: 1, range: 3 });
    teleport(s, 2, 1, 7);
    log = step(s);
    expect(theEvent(log, 'puddleCleared')).toMatchObject({ kind: 'spikes', cx: 4, cy: 4 });
    expect(s.spikes).toEqual([]);
  });

  it('the spikes of a mummy the blast kills are left after the wipe, and a collapsing ring takes them', () => {
    const s = newGame(withEnemies(HALL, [mummy(7, 4)]), { players: 2, roundSeconds: 1 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 11, 7);
    enemy(s).powerTicks = 500;
    enemy(s).dir = DIR.Right;
    stageCharge(s, 0, 6, 4, { timer: 1, range: 2 });
    step(s);
    expect(s.spikes).toEqual([{ cx: 7, cy: 4 }]);
    run(s, SIM.flameTicks + 1);
    s.spikes.push({ cx: 1, cy: 2 });
    teleport(s, 0, 4, 4);
    teleport(s, 1, 8, 4);
    runTo(s, s.roundTicks + SIM.ringWarningTicks);
    expect(s.spikes).toEqual([{ cx: 7, cy: 4 }]);
  });
});

describe('enemies · alien', () => {
  /** A hall with the players out of the way, in the corners of rows 1 and 7. */
  function hall(enemies: PlacedEnemy[], players = 2): GameState {
    const s = newGame(withEnemies(HALL, enemies), { players });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 11, 7);
    if (players > 2) teleport(s, 2, 1, 7);
    return s;
  }

  it('wanders and never chases: seeing a player it stops, aims, and its laser takes the player out', () => {
    const s = hall([alien(9, 4)]);
    enemy(s).dir = DIR.Left;
    run(s, 10);
    expect(enemy(s).x).toBeCloseTo(9 - (10 * ENEMY.alien.speed) / TICK_RATE, 9);
    enemy(s).x = 9;
    teleport(s, 0, 3, 4);
    let log = step(s);
    expect(theEvent(log, 'alienAiming')).toMatchObject({ dir: DIR.Left, cx: 9, cy: 4 });
    expect(eventsOf(log, 'enemySpotted')).toEqual([]);
    expect(enemy(s)).toMatchObject({ aimTicks: ENEMY.alien.aimTicks, chasing: false, moving: false });
    log = run(s, ENEMY.alien.aimTicks - 1);
    expect(eventsOf(log, 'laserFired')).toEqual([]);
    expect(enemy(s).x).toBe(9);
    log = step(s);
    expect(theEvent(log, 'laserFired')).toMatchObject({ dir: DIR.Left, cx: 9, cy: 4, length: 6, player: 0 });
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'laser', killedBy: null });
    expect(enemy(s).aimTicks).toBe(0);
  });

  it('the shield takes the shot; it shoots at most once every ENEMY.alien.reloadTicks ticks', () => {
    const s = hall([alien(9, 4)]);
    enemy(s).dir = DIR.Left;
    teleport(s, 0, 4, 4);
    player(s, 0).shield = true;
    const log: ReturnType<typeof step> = [];
    while (eventsOf(log, 'laserFired').length < 2 && s.tick < 400) log.push(...step(s));
    const aims = eventsOf(log, 'alienAiming');
    const shots = eventsOf(log, 'laserFired');
    expect(shots[0]).toMatchObject({ player: 0, length: 5 });
    expect(shots[0]!.tick - aims[0]!.tick).toBe(ENEMY.alien.aimTicks);
    expect(theEvent(log, 'shieldBroken')).toMatchObject({ player: 0, tick: shots[0]!.tick });
    // Meanwhile it walked on towards player 0: it aims again on the first cell centre once reloaded.
    const gap = aims[1]!.tick - aims[0]!.tick;
    expect(gap).toBeGreaterThanOrEqual(ENEMY.alien.reloadTicks);
    expect(gap).toBeLessThanOrEqual(ENEMY.alien.reloadTicks + ticksPerCell(ENEMY.alien.speed / TICK_RATE));
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'laser', tick: shots[1]!.tick });
  });

  it('a player who leaves the line while it aims is spared; crates and charges stop the beam', () => {
    const s = newGame(withEnemies(openArena(11, 9), [alien(6, 4)]));
    teleport(s, 0, 2, 4);
    teleport(s, 1, 9, 7);
    enemy(s).dir = DIR.Left;
    let log = step(s);
    expect(theEvent(log, 'alienAiming')).toMatchObject({ dir: DIR.Left });
    log = run(s, ENEMY.alien.aimTicks, only(0, go(DIR.Down)));
    expect(theEvent(log, 'laserFired')).toMatchObject({ length: 5, player: null });
    expect(player(s, 0).alive).toBe(true);
    // Aiming again at player 0, now on row 5 below it... a crate rises in between.
    teleport(s, 0, 2, 4);
    enemy(s).reloadTicks = 0;
    log = step(s);
    expect(theEvent(log, 'alienAiming')).toMatchObject({ dir: DIR.Left });
    setCrate(s, 4, 4);
    log = run(s, ENEMY.alien.aimTicks);
    expect(theEvent(log, 'laserFired')).toMatchObject({ length: 1, player: null });
    expect(player(s, 0).alive).toBe(true);
  });

  it('teleports away from a coming blast, to the free cell farthest from the players, and outlives it', () => {
    const s = hall([alien(6, 4)]);
    stageCharge(s, 0, 4, 4, { timer: ENEMY.alien.dodgeLeadTicks + 10, range: 3 });
    let log = run(s, 10);
    expect(eventsOf(log, 'alienTeleported')).toEqual([]);
    log = step(s);
    // (9, 1) and (3, 7) are both 8 steps from the nearest player and 16 from both: row order picks (9, 1).
    expect(theEvent(log, 'alienTeleported')).toMatchObject({ cx: 9, cy: 1 });
    expect(enemy(s)).toMatchObject({ x: 9, y: 1, aimTicks: 0, powerTicks: ENEMY.alien.powerTicks - 1 });
    log = run(s, ENEMY.alien.dodgeLeadTicks + SIM.flameTicks);
    expect(eventsOf(log, 'explosion')).toHaveLength(1);
    expect(eventsOf(log, 'enemyDied')).toEqual([]);
    expect(eventsOf(log, 'alienTeleported')).toEqual([]);
  });

  it('a jump cuts its aim short', () => {
    const s = hall([alien(9, 4)]);
    enemy(s).dir = DIR.Left;
    teleport(s, 0, 4, 4);
    player(s, 0).invulnTicks = 600;
    step(s);
    expect(enemy(s).aimTicks).toBe(ENEMY.alien.aimTicks);
    stageCharge(s, 1, 10, 4, { timer: 20, range: 2 });
    const log = run(s, ENEMY.alien.aimTicks);
    expect(eventsOf(log, 'alienTeleported')).toHaveLength(1);
    expect(eventsOf(log, 'laserFired')).toEqual([]);
  });

  it('with its power spent a blast takes it out and it leaves a portal, which sends players elsewhere until a blast breaks it', () => {
    const s = hall([alien(8, 4)], 3);
    enemy(s).powerTicks = 500;
    stageFlame(s, Math.round(enemy(s).x), 4, 1, 1);
    let log = step(s);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'alien', cause: 'blast', killedBy: 1, puddle: 'portal' });
    expect(s.portals).toEqual([{ cx: 8, cy: 4 }]);
    run(s, SIM.flameTicks + 1);
    teleport(s, 0, 6, 4);
    log = run(s, 30, only(0, go(DIR.Right)));
    const jump = theEvent(log, 'playerTeleported');
    expect(jump).toMatchObject({ player: 0 });
    expect(Math.round(jump.fromX)).toBe(8);
    const p = player(s, 0);
    expect(p.alive).toBe(true);
    expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
    expect(s.grid[p.y * s.cols + p.x]).toBe(CELL.Empty);
    expect(p.x === 8 && p.y === 4).toBe(false);
    expect(s.portals).toHaveLength(1);
    // A player that walks back in goes through again.
    teleport(s, 2, 9, 4);
    log = run(s, 30, [null, null, go(DIR.Left)]);
    expect(theEvent(log, 'playerTeleported')).toMatchObject({ player: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 2, 1, 7);
    stageCharge(s, 1, 6, 4, { timer: 1, range: 3 });
    log = step(s);
    expect(theEvent(log, 'puddleCleared')).toMatchObject({ kind: 'portal', cx: 8, cy: 4 });
    expect(s.portals).toEqual([]);
  });

  it('a portal drops a player only on safe floor: no flame, puddle, pickup or charge, and away from enemies', () => {
    const s = newGame(arena(['#######', '#1--3-#', '#-----#', '#4--2-#', '#######', '#######', '#######']));
    // Every cell but (5, 3) is taken by something to keep clear of.
    s.portals.push({ cx: 2, cy: 1 });
    s.acid.push({ cx: 1, cy: 1, timer: 900 }, { cx: 3, cy: 3, timer: 900 });
    s.goo.push({ cx: 3, cy: 1, timer: 900 }, { cx: 2, cy: 2, timer: 900 }, { cx: 4, cy: 3, timer: 900 });
    s.spikes.push({ cx: 1, cy: 2 }, { cx: 4, cy: 2 });
    stageFlame(s, 3, 2, 1, 900);
    dropPickup(s, 'bomb', 1, 3);
    stageCharge(s, 1, 2, 3, { timer: 900 });
    // A mummy kept under its pyramid on (5, 1) by a flame: its cell and the ones next to it, (4, 1) and (5, 2).
    s.enemies.push({
      id: s.nextId++,
      kind: 'mummy',
      x: 5,
      y: 1,
      dir: DIR.Down,
      moving: false,
      chasing: false,
      targetX: 5,
      targetY: 1,
      split: false,
      guardTicks: 0,
      sheltered: true,
      powerTicks: 900,
      aimTicks: 0,
      reloadTicks: 0,
      crates: 0,
      fadeTicks: 0,
      fades: 0,
      mistTicks: 0,
      bat: false,
      bats: 0,
      underTicks: 0,
      moundTicks: 0,
    });
    stageFlame(s, 5, 1, 1, 900);
    teleport(s, 0, 2, 2);
    teleport(s, 1, 5, 3);
    player(s, 0).invulnTicks = 900;
    const log = step(s, only(0, go(DIR.Up)));
    expect(eventsOf(log, 'playerTeleported')).toEqual([]);
    const all = run(s, 20, only(0, go(DIR.Up)));
    expect(theEvent(all, 'playerTeleported')).toMatchObject({ player: 0, cx: 5, cy: 3 });
  });
});

describe('enemies · robot', () => {
  /** The hall with the players out of the way, in the corners. */
  function hall(enemies: PlacedEnemy[]): GameState {
    const s = newGame(withEnemies(HALL, enemies), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 11, 7);
    return s;
  }
  const MISSILE_STEP = ENEMY.robot.missileSpeed / TICK_RATE;

  it('fires a missile at a player it sees, then heads the other way; the blast is nobody s kill', () => {
    const s = hall([robot(9, 4)]);
    enemy(s).dir = DIR.Left;
    teleport(s, 0, 4, 4);
    let log = step(s);
    expect(theEvent(log, 'missileFired')).toMatchObject({ dir: DIR.Left, cx: 9, cy: 4 });
    expect(enemy(s)).toMatchObject({ x: 9, dir: DIR.Right, reloadTicks: ENEMY.robot.reloadTicks - 1 });
    // It already flew on that tick.
    expect(s.missiles).toHaveLength(1);
    expect(s.missiles[0]!.x).toBeCloseTo(9 - MISSILE_STEP, 9);
    log = run(s, 60);
    const blast = theEvent(log, 'explosion');
    expect(blast).toMatchObject({ owner: NO_OWNER, range: ENEMY.robot.missileRange, pierce: false });
    // It goes off as it touches the player, not later.
    const flight = (9 - 4 - ENEMY.reach) / MISSILE_STEP;
    expect(blast.tick).toBeGreaterThanOrEqual(Math.floor(flight));
    expect(blast.tick).toBeLessThanOrEqual(Math.floor(flight) + 2);
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'blast', killedBy: null });
    expect(s.missiles).toEqual([]);
    // Walking away, it is out of reach of its own missile.
    expect(s.enemies).toHaveLength(1);
  });

  it('holds its fire at a player too close, and while it reloads', () => {
    const s = hall([robot(9, 4)]);
    const r = enemy(s);
    r.dir = DIR.Left;
    teleport(s, 0, 9 - ENEMY.robot.minRange + 1, 4).invulnTicks = 600;
    expect(eventsOf(step(s), 'missileFired')).toEqual([]);
    teleport(s, 0, 4, 4);
    Object.assign(r, { x: 9, dir: DIR.Left, reloadTicks: 1 });
    expect(eventsOf(step(s), 'missileFired')).toEqual([]);
    Object.assign(r, { x: 9, dir: DIR.Left });
    expect(eventsOf(step(s), 'missileFired')).toHaveLength(1);
  });

  it('a missile flies over pits and through enemies, goes off against a crate, and its blast takes enemies out', () => {
    const s = hall([zombie(7, 4)]);
    enemy(s).dir = DIR.Left;
    setCrate(s, 4, 4);
    setCell(s, 9, 4, CELL.Pit);
    s.missiles.push({ id: s.nextId++, x: 10, y: 4, dir: DIR.Left });
    const log = run(s, 60);
    expect(theEvent(log, 'explosion')).toMatchObject({ cx: 5, cy: 4, owner: NO_OWNER });
    expect(theEvent(log, 'crateIgnited')).toMatchObject({ cx: 4, cy: 4 });
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'zombie', killedBy: null });
  });

  it('kicks away a charge next to it, then heads the other way', () => {
    const s = hall([robot(6, 4)]);
    enemy(s).dir = DIR.Left;
    const charge = stageCharge(s, 0, 7, 4, { timer: 100 });
    const log = step(s);
    expect(theEvent(log, 'robotKicked')).toMatchObject({ bombId: charge.id, dir: DIR.Right, cx: 7, cy: 4 });
    expect(enemy(s)).toMatchObject({ x: 6, dir: DIR.Left });
    run(s, 40);
    expect(charge).toMatchObject({ x: 11, y: 4, slideDir: null });
  });

  /** A robot on (cx, cy) taken out by a flame of player 1: returns the mine it leaves, once that flame is out. */
  function mineOf(s: GameState, cx: number, cy: number): BombState {
    stageFlame(s, cx, cy, 1);
    const log = step(s);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'robot', puddle: 'mine' });
    run(s, 2);
    expect(s.flames).toEqual([]);
    const mine = s.bombs.find((b) => b.mine);
    if (!mine) throw new Error('no mine');
    return mine;
  }
  const RADIUS = ENEMY.robot.mineRadius;

  it('dies in a blast and leaves a mine of the longest reach, which no time and no old flame set off', () => {
    const s = hall([robot(6, 4)]);
    stageFlame(s, 6, 4, 1, 20);
    const log = step(s);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'robot', killedBy: 1, puddle: 'mine' });
    const mine = s.bombs[0]!;
    expect(mine).toMatchObject({
      owner: NO_OWNER,
      x: 6,
      y: 4,
      range: ENEMY.robot.mineRange,
      pierce: false,
      mine: true,
      firecracker: false,
      slideDir: null,
      passThrough: [],
      timer: SIM.bombFuseTicks,
    });
    expect(ENEMY.robot.mineRange).toBe(SIM.maxRange);
    // Neither the flames of the blast that left it nor the passing of time set it off.
    expect(eventsOf(run(s, SIM.bombFuseTicks * 3), 'explosion')).toEqual([]);
    expect(mine.timer).toBe(SIM.bombFuseTicks);
    expect(s.bombs).toEqual([mine]);
  });

  it('an automaton walking into its circle sets it off on that very tick: a blast as far as gunpowder gets', () => {
    const s = hall([robot(6, 4)]);
    const mine = mineOf(s, 6, 4);
    teleport(s, 0, 10, 4);
    const log = run(s, 60, only(0, go(DIR.Left)));
    const blast = theEvent(log, 'explosion');
    expect(blast).toMatchObject({ bombId: mine.id, owner: NO_OWNER, cx: 6, cy: 4, range: SIM.maxRange, pierce: false });
    // Down the whole row of the hall, both ways.
    expect(blast.reach[DIR.Left]).toBe(5);
    expect(blast.reach[DIR.Right]).toBe(5);
    const died = theEvent(log, 'playerDied');
    expect(died).toMatchObject({ player: 0, cause: 'blast', killedBy: null, tick: blast.tick });
    // It went off as soon as the automaton was closer than the radius, not a step later.
    expect(died.x).toBeLessThan(6 + RADIUS);
    expect(died.x).toBeGreaterThanOrEqual(6 + RADIUS - walkStep() - 1e-9);
    expect(s.bombs).toEqual([]);
  });

  it('its circle covers the eight cells around: coming in by a corner sets it off too, out of its blast', () => {
    const s = newGame(withEnemies(openArena(11, 9), [robot(5, 4)]), { players: 2 });
    teleport(s, 0, 6, 7);
    teleport(s, 1, 9, 1);
    const mine = mineOf(s, 5, 4);
    let log: ReturnType<typeof step> = [];
    for (let i = 0; i < 60 && log.length === 0; i++) log = eventsOf(step(s, only(0, go(DIR.Up))), 'explosion');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ bombId: mine.id });
    const p = player(s, 0);
    // In the cell below and to the right of the mine, inside the circle, beside the cross of its blast.
    expect(p.x).toBe(6);
    expect(Math.round(p.y)).toBe(5);
    expect(Math.hypot(p.x - 5, p.y - 4)).toBeLessThan(RADIUS);
    expect(Math.hypot(p.x - 5, p.y + walkStep() - 4)).toBeGreaterThanOrEqual(RADIUS - 1e-9);
    run(s, SIM.flameTicks + 5);
    expect(p.alive).toBe(true);
  });

  it('an automaton in its circle when it is left does not set it off until it steps out and comes back', () => {
    const s = hall([robot(6, 4)]);
    teleport(s, 0, 7.4, 4);
    const mine = mineOf(s, 6, 4);
    expect(mine.passThrough).toEqual([0]);
    expect(eventsOf(run(s, 30), 'explosion')).toEqual([]);
    // Out of the circle: off the list.
    let log = run(s, 3, only(0, go(DIR.Right)));
    expect(player(s, 0).x).toBeGreaterThanOrEqual(6 + RADIUS);
    expect(mine.passThrough).toEqual([]);
    expect(eventsOf(log, 'explosion')).toEqual([]);
    // Back in: off it goes.
    log = run(s, 3, only(0, go(DIR.Left)));
    expect(theEvent(log, 'explosion')).toMatchObject({ bombId: mine.id });
    expect(player(s, 0).alive).toBe(false);
  });

  it('an invulnerable zombie automaton sets it off as well, and lives', () => {
    const s = hall([robot(6, 4)]);
    const mine = mineOf(s, 6, 4);
    const p = teleport(s, 0, 7, 4);
    p.zombieTicks = 300;
    p.invulnTicks = 300;
    const log = step(s);
    expect(theEvent(log, 'explosion')).toMatchObject({ bombId: mine.id });
    run(s, SIM.flameTicks);
    expect(p.alive).toBe(true);
  });

  it('enemies do not set it off and robots do not kick it; it stops them like a charge', () => {
    const s = hall([robot(6, 4), robot(4, 4)]);
    const other = enemy(s, 1);
    other.reloadTicks = 9999;
    other.dir = DIR.Right;
    const mine = mineOf(s, 6, 4);
    const log = run(s, 300);
    expect(eventsOf(log, 'robotKicked')).toEqual([]);
    expect(eventsOf(log, 'explosion')).toEqual([]);
    expect(mine).toMatchObject({ x: 6, y: 4, slideDir: null });
    // The robot stayed on its side of the mine.
    expect(other.x).toBeLessThan(6);
  });

  it('a newer blast reaching it sets it off like a charge; the blast that left it does not', () => {
    const s = hall([robot(6, 4)]);
    stageCharge(s, 1, 3, 4, { timer: 1, range: 3 });
    let log = step(s);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'robot', killedBy: 1, puddle: 'mine' });
    const mine = s.bombs.find((b) => b.mine)!;
    expect(eventsOf(run(s, SIM.flameTicks + 10), 'explosion')).toEqual([]);
    const charge = stageCharge(s, 1, 3, 4, { timer: 1, range: 3 });
    log = run(s, SIM.chainTicks + 2);
    const blasts = eventsOf(log, 'explosion');
    expect(blasts.map((b) => b.bombId)).toEqual([charge.id, mine.id]);
    expect(blasts[1]!.tick - blasts[0]!.tick).toBe(SIM.chainTicks);
    expect(blasts[1]).toMatchObject({ owner: NO_OWNER, range: ENEMY.robot.mineRange });
  });

  it('a portal never drops a player into the circle of a mine', () => {
    const s = newGame(arena(['#######', '#1--3-#', '#-----#', '#4--2-#', '#######', '#######', '#######']));
    // A mine on (2, 2): its circle holds the whole left of the room. Every other cell but (5, 3) is taken.
    s.bombs.push({
      id: s.nextId++,
      owner: NO_OWNER,
      x: 2,
      y: 2,
      slideDir: null,
      timer: SIM.bombFuseTicks,
      fuseTicks: SIM.bombFuseTicks,
      placedTick: 0,
      range: ENEMY.robot.mineRange,
      pierce: false,
      passThrough: [],
      mine: true,
      firecracker: false,
    });
    s.portals.push({ cx: 4, cy: 1 });
    s.goo.push({ cx: 5, cy: 1, timer: 900 }, { cx: 4, cy: 2, timer: 900 });
    s.spikes.push({ cx: 5, cy: 2 });
    s.acid.push({ cx: 4, cy: 3, timer: 900 });
    teleport(s, 0, 4, 2);
    teleport(s, 1, 5, 3);
    player(s, 0).invulnTicks = 900;
    const log = run(s, 40, only(0, go(DIR.Up)));
    expect(theEvent(log, 'playerTeleported')).toMatchObject({ player: 0, cx: 5, cy: 3 });
    expect(eventsOf(log, 'explosion')).toEqual([]);
  });
});

describe('enemies · pulcinella', () => {
  /** The hall with the players out of the way, in the corners. */
  function hall(enemies: PlacedEnemy[]): GameState {
    const s = newGame(withEnemies(HALL, enemies), { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 11, 7);
    return s;
  }
  const FOLLOW_STEP = ENEMY.pulcinella.speed / TICK_RATE;
  const RUN_STEP = ENEMY.pulcinella.chaseSpeed / TICK_RATE;

  it('starts with its crates, and only it has any', () => {
    const s = hall([pulcinella(4, 4), zombie(8, 4)]);
    expect(enemy(s, 0).crates).toBe(ENEMY.pulcinella.crates);
    expect(ENEMY.pulcinella.crates).toBeGreaterThan(0);
    expect(enemy(s, 1).crates).toBe(0);
  });

  it('seeing nobody, it follows the nearest automaton along the shortest way, then runs at it once in sight', () => {
    // Player 1 is 6 steps away (right, then down), player 0 is 10 away (left, then up).
    const s = hall([pulcinella(8, 4)]);
    const e = enemy(s);
    let log = step(s);
    expect(e).toMatchObject({ dir: DIR.Right, chasing: false });
    expect(e.x).toBeCloseTo(8 + FOLLOW_STEP, 9);
    expect(eventsOf(log, 'enemySpotted')).toEqual([]);
    // At the corner it sees player 1 down the column, 3 cells away, and runs.
    log = run(s, 300);
    expect(theEvent(log, 'enemySpotted')).toMatchObject({ kind: 'pulcinella', player: 1, x: 11, y: 4 });
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 1, cause: 'enemy', killedBy: null });
    expect(player(s, 0).alive).toBe(true);
  });

  it('runs faster at a player in sight, as far as ENEMY.pulcinella.sight cells', () => {
    expect(ENEMY.pulcinella.sight).toBe(5);
    expect(ENEMY.pulcinella.chaseSpeed).toBeGreaterThan(ENEMY.pulcinella.speed);
    const near = hall([pulcinella(8, 4)]);
    enemy(near).dir = DIR.Left;
    teleport(near, 0, 3, 4);
    expect(theEvent(step(near), 'enemySpotted')).toMatchObject({ kind: 'pulcinella', player: 0 });
    expect(enemy(near)).toMatchObject({ dir: DIR.Left, chasing: true });
    expect(enemy(near).x).toBeCloseTo(8 - RUN_STEP, 9);
    // One cell farther: out of sight, it only follows it (the other player is gone).
    const far = hall([pulcinella(8, 4)]);
    enemy(far).dir = DIR.Left;
    teleport(far, 0, 2, 4);
    player(far, 1).alive = false;
    expect(eventsOf(step(far), 'enemySpotted')).toEqual([]);
    expect(enemy(far)).toMatchObject({ dir: DIR.Left, chasing: false });
    expect(enemy(far).x).toBeCloseTo(8 - FOLLOW_STEP, 9);
  });

  it('waits on the cell of an automaton it cannot bite, and wanders with nobody to reach', () => {
    const s = hall([pulcinella(6, 4)]);
    const p = teleport(s, 0, 6, 4);
    p.invulnTicks = 600;
    run(s, 30);
    expect(enemy(s)).toMatchObject({ x: 6, y: 4 });
    // Walled in a row with nobody it can reach: it wanders like the others.
    const shut = newGame(withEnemies(openArena(9, 9), [pulcinella(4, 4)]), { players: 2 });
    for (let x = 2; x <= 6; x++) {
      setCell(shut, x, 3, CELL.Wall);
      setCell(shut, x, 5, CELL.Wall);
    }
    setCell(shut, 1, 4, CELL.Wall);
    setCell(shut, 7, 4, CELL.Wall);
    teleport(shut, 0, 1, 1);
    teleport(shut, 1, 7, 7);
    run(shut, 20);
    expect(enemy(shut).x).not.toBe(4);
    expect(enemy(shut).y).toBe(4);
  });

  it('smashes the pickups it walks over', () => {
    const s = hall([pulcinella(8, 4)]);
    const pickup = dropPickup(s, 'bomb', 10, 4);
    const log = run(s, 150);
    expect(theEvent(log, 'pickupDestroyed')).toMatchObject({ pickupId: pickup.id, cx: 10, cy: 4 });
    expect(s.pickups).toEqual([]);
  });

  it('raises a crate between itself and a charge about to blow, which takes the blast instead', () => {
    const s = hall([pulcinella(6, 4)]);
    const charge = stageCharge(s, 1, 9, 4, { timer: ENEMY.pulcinella.guardLeadTicks + 1, range: 5 });
    const e = enemy(s);
    Object.assign(e, { x: 6.2, dir: DIR.Right });
    // Not yet: the charge is not due within ENEMY.pulcinella.guardLeadTicks.
    expect(eventsOf(step(s), 'crateRaised')).toEqual([]);
    Object.assign(e, { x: 6.2, dir: DIR.Right });
    const log = step(s);
    expect(theEvent(log, 'crateRaised')).toMatchObject({ enemyId: e.id, cx: 7, cy: 4 });
    // It snapped to its cell and stayed there.
    expect(e).toMatchObject({ x: 6, y: 4, moving: false, crates: ENEMY.pulcinella.crates - 1 });
    expect(cellAt(s, 7, 4)).toBe(CELL.Crate);
    expect(s.loot[4 * s.cols + 7]).toBeNull();
    // The crate takes the blast and Pulcinella lives.
    const rest = run(s, ENEMY.pulcinella.guardLeadTicks + 2);
    expect(theEvent(rest, 'explosion')).toMatchObject({ bombId: charge.id });
    expect(theEvent(rest, 'crateIgnited')).toMatchObject({ cx: 7, cy: 4 });
    expect(eventsOf(rest, 'enemyDied')).toEqual([]);
    expect(s.enemies).toHaveLength(1);
  });

  it('raises no crate against a charge next to it, with pierce, too far, too short, or with its crates spent', () => {
    const cases: [number, { range: number; pierce?: boolean }, number][] = [
      // [column of the charge, its range and pierce, crates left]
      [7, { range: 5 }, 3],
      [9, { range: 5, pierce: true }, 3],
      [6 + ENEMY.pulcinella.guardReach + 1, { range: 9 }, 3],
      [9, { range: 2 }, 3],
      [9, { range: 5 }, 0],
    ];
    for (const [cx, overrides, crates] of cases) {
      const s = hall([pulcinella(6, 4)]);
      enemy(s).crates = crates;
      stageCharge(s, 1, cx, 4, { timer: 10, ...overrides });
      expect(eventsOf(step(s), 'crateRaised')).toEqual([]);
    }
  });

  it('raises no crate on a cell that is taken, and ENEMY.pulcinella.crates at most in all', () => {
    const taken = hall([pulcinella(6, 4)]);
    dropPickup(taken, 'range', 7, 4);
    stageCharge(taken, 1, 9, 4, { timer: 10, range: 5 });
    expect(eventsOf(step(taken), 'crateRaised')).toEqual([]);
    const s = hall([pulcinella(6, 4)]);
    const e = enemy(s);
    let raised = 0;
    for (let i = 0; i <= ENEMY.pulcinella.crates; i++) {
      Object.assign(e, { x: 6, y: 4 });
      setCell(s, 7, 4, CELL.Empty);
      const charge = stageCharge(s, 1, 9, 4, { timer: 10, range: 5 });
      raised += eventsOf(step(s), 'crateRaised').length;
      s.bombs = s.bombs.filter((b) => b !== charge);
      player(s, 1).activeBombs = 0;
    }
    expect(raised).toBe(ENEMY.pulcinella.crates);
    expect(e.crates).toBe(0);
  });

  /** A Pulcinella on (cx, cy) taken out by a flame of player 1: returns the firecracker it leaves. */
  function firecrackerOf(s: GameState, cx: number, cy: number): BombState {
    stageFlame(s, cx, cy, 1, 5);
    const log = step(s);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'pulcinella', killedBy: 1, puddle: 'firecracker' });
    const firecracker = s.bombs.find((b) => b.firecracker);
    if (!firecracker) throw new Error('no firecracker');
    return firecracker;
  }

  it('dies in a blast and leaves a firecracker, whose fuse runs out into a blast as far as gunpowder gets', () => {
    const s = hall([pulcinella(6, 4)]);
    const firecracker = firecrackerOf(s, 6, 4);
    const died = s.tick;
    expect(firecracker).toMatchObject({
      owner: NO_OWNER,
      x: 6,
      y: 4,
      range: SIM.maxRange,
      pierce: false,
      mine: false,
      firecracker: true,
      slideDir: null,
      passThrough: [],
      timer: SIM.bombFuseTicks,
      fuseTicks: SIM.bombFuseTicks,
    });
    expect(ENEMY.pulcinella.firecrackerRange).toBe(SIM.maxRange);
    // The flame still burning on its cell does not hurry it.
    const log = run(s, SIM.bombFuseTicks + 2);
    const blast = theEvent(log, 'explosion');
    expect(blast).toMatchObject({ bombId: firecracker.id, owner: NO_OWNER, cx: 6, cy: 4, range: SIM.maxRange });
    expect(blast.tick).toBe(died + SIM.bombFuseTicks);
    expect(blast.reach[DIR.Left]).toBe(5);
    expect(blast.reach[DIR.Right]).toBe(5);
    expect(s.bombs).toEqual([]);
  });

  it('no blast sets the firecracker off or breaks it: the blast stops on it', () => {
    const s = hall([pulcinella(6, 4)]);
    const firecracker = firecrackerOf(s, 6, 4);
    run(s, 10);
    const timer = firecracker.timer;
    const charge = stageCharge(s, 1, 3, 4, { timer: 1, range: 5 });
    const log = run(s, SIM.chainTicks + 2);
    const blasts = eventsOf(log, 'explosion');
    expect(blasts.map((b) => b.bombId)).toEqual([charge.id]);
    expect(blasts[0]!.reach[DIR.Right]).toBe(3);
    expect(firecracker.timer).toBe(timer - SIM.chainTicks - 2);
    expect(s.bombs).toEqual([firecracker]);
  });

  it('a player with the kick sends it sliding; robots leave it where it is', () => {
    const s = hall([pulcinella(6, 4), robot(4, 4)]);
    const r = enemy(s, 1);
    r.reloadTicks = 9999;
    r.dir = DIR.Right;
    const firecracker = firecrackerOf(s, 6, 4);
    let log = run(s, 30);
    expect(eventsOf(log, 'robotKicked')).toEqual([]);
    expect(firecracker).toMatchObject({ x: 6, slideDir: null });
    // With the robot out of the way, a player with the kick comes along the row.
    s.enemies = [];
    const p = teleport(s, 0, 9, 4);
    p.kick = true;
    p.invulnTicks = 600;
    log = run(s, 40, only(0, go(DIR.Left)));
    expect(theEvent(log, 'bombKicked')).toMatchObject({ bombId: firecracker.id, dir: DIR.Left });
    expect(firecracker.x).toBeLessThan(6);
  });

  it('a firecracker left on a player lets it walk off', () => {
    const s = hall([pulcinella(6, 4)]);
    const p = teleport(s, 0, 6.3, 4);
    p.invulnTicks = 600;
    const firecracker = firecrackerOf(s, 6, 4);
    expect(firecracker.passThrough).toEqual([0]);
    run(s, 20, only(0, go(DIR.Right)));
    expect(p.x).toBeGreaterThan(7);
  });
});

describe('zombie players', () => {
  /** Player 0 turned zombie by a puddle at (cx, cy); returns the tick it happened. */
  function zombify(s: GameState, cx: number, cy: number): number {
    s.acid.push({ cx, cy, timer: ENEMY.acidSpreadTicks });
    teleport(s, 0, cx, cy);
    const log = step(s);
    expect(theEvent(log, 'playerZombified')).toMatchObject({ player: 0, cx, cy });
    return s.tick;
  }

  it('acid turns a player into a zombie for ENEMY.zombifyTicks ticks, then the acid finishes it off', () => {
    const s = newGame(HALL, { players: 3 });
    teleport(s, 1, 11, 7);
    teleport(s, 2, 1, 1);
    const from = zombify(s, 3, 4);
    expect(player(s, 0).zombieTicks).toBe(ENEMY.zombifyTicks);
    // Standing on in the acid does not start the spell over.
    run(s, 10);
    expect(player(s, 0).zombieTicks).toBe(ENEMY.zombifyTicks - 10);
    teleport(s, 0, 7, 4);
    runTo(s, from + ENEMY.zombifyTicks - 1);
    expect(player(s, 0)).toMatchObject({ alive: true, zombieTicks: 1 });
    const log = step(s);
    expect(theEvent(log, 'playerDied')).toMatchObject({ tick: from + ENEMY.zombifyTicks, player: 0, cause: 'acid' });
    expect(eventsOf(log, 'playerCured')).toEqual([]);
    expect(player(s, 0)).toMatchObject({ alive: false, zombieTicks: 0, deathCause: 'acid', killedBy: null });
    expect(s.players.map((p) => p.kills)).toEqual([0, 0, 0]);
  });

  it('a pickup makes it itself again, and works as usual', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 1, 11, 7);
    zombify(s, 3, 4);
    dropPickup(s, 'bomb', 5, 4);
    const bombs = player(s, 0).maxBombs;
    let log = run(s, 40, only(0, go(DIR.Right)));
    const collected = theEvent(log, 'pickupCollected');
    expect(collected).toMatchObject({ player: 0, kind: 'bomb' });
    expect(theEvent(log, 'playerCured')).toMatchObject({ tick: collected.tick, player: 0 });
    expect(player(s, 0)).toMatchObject({ zombieTicks: 0, invulnTicks: 0, maxBombs: bombs + 1 });
    // Itself again, it lays charges.
    log = step(s, only(0, { move: null, alt: null, bomb: true }));
    expect(theEvent(log, 'bombPlaced')).toMatchObject({ owner: 0 });
  });

  it('the shield takes the acid instead', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 1, 11, 7);
    player(s, 0).shield = true;
    s.acid.push({ cx: 3, cy: 4, timer: ENEMY.acidSpreadTicks });
    teleport(s, 0, 3, 4);
    const log = step(s);
    expect(theEvent(log, 'shieldBroken')).toMatchObject({ player: 0 });
    expect(eventsOf(log, 'playerZombified')).toEqual([]);
    expect(player(s, 0).invulnTicks).toBe(SIM.shieldInvulnTicks);
  });

  it('a zombie player moves as usual but lays no charges', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 1, 11, 7);
    zombify(s, 3, 4);
    const from = player(s, 0).x;
    const log = run(s, 30, only(0, { move: DIR.Right, alt: null, bomb: true }));
    expect(eventsOf(log, 'bombPlaced')).toEqual([]);
    expect(player(s, 0).x).toBeGreaterThan(from + 1);
  });

  it('its touch takes out another player, as a kill of its own; the shield takes it', () => {
    const s = newGame(HALL, { players: 3 });
    teleport(s, 2, 1, 1);
    zombify(s, 3, 4);
    player(s, 1).shield = true;
    teleport(s, 1, 4, 4);
    let log = run(s, 20, only(0, go(DIR.Right)));
    expect(theEvent(log, 'shieldBroken')).toMatchObject({ player: 1 });
    expect(player(s, 1).alive).toBe(true);
    player(s, 1).invulnTicks = 0;
    teleport(s, 1, Math.round(player(s, 0).x) + 1, 4);
    log = run(s, 20, only(0, go(DIR.Right)));
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 1, cause: 'enemy', killedBy: 0 });
    expect(player(s, 0).kills).toBe(1);
  });

  it('two zombie players that touch are both themselves again, out of harm for a moment', () => {
    const s = newGame(HALL, { players: 3 });
    teleport(s, 2, 1, 1);
    zombify(s, 3, 4);
    player(s, 1).zombieTicks = 300;
    teleport(s, 1, 5, 4);
    let log = run(s, 5);
    expect(eventsOf(log, 'playerCured')).toEqual([]);
    teleport(s, 1, 3.5, 4);
    log = step(s);
    expect(eventsOf(log, 'playerCured').map((e) => e.player)).toEqual([0, 1]);
    expect(eventsOf(log, 'playerDied')).toEqual([]);
    for (const p of [player(s, 0), player(s, 1)]) {
      expect(p).toMatchObject({ alive: true, zombieTicks: 0, invulnTicks: ENEMY.cureInvulnTicks });
    }
    // Standing in the acid, they turn again once that runs out.
    teleport(s, 1, 9, 4);
    log = run(s, ENEMY.cureInvulnTicks);
    expect(theEvent(log, 'playerZombified')).toMatchObject({ player: 0, cx: 3, cy: 4 });
  });

  it('zombies neither see nor bite a zombie player: their touch cures it; a slime still bites it', () => {
    const s = newGame(withEnemies(HALL, [zombie(9, 4), slime(10, 7)]), { players: 3 });
    teleport(s, 1, 11, 1);
    teleport(s, 2, 1, 1);
    zombify(s, 5, 4);
    teleport(s, 0, 3, 4);
    // A zombie heading its way does not chase it.
    const z = enemy(s);
    z.dir = DIR.Left;
    let log = run(s, 10);
    expect(eventsOf(log, 'enemySpotted')).toEqual([]);
    // Its touch makes it itself again, and does not bite it while it gets away.
    z.x = 3.5;
    z.y = 4;
    log = step(s);
    expect(theEvent(log, 'playerCured')).toMatchObject({ player: 0 });
    expect(player(s, 0)).toMatchObject({ zombieTicks: 0, invulnTicks: ENEMY.cureInvulnTicks });
    log = run(s, ENEMY.cureInvulnTicks - 1);
    expect(eventsOf(log, 'playerDied')).toEqual([]);
    // Zombie again, a slime bites it all the same.
    player(s, 0).zombieTicks = 300;
    player(s, 0).invulnTicks = 0;
    s.enemies = s.enemies.filter((e) => e.kind === 'slime');
    const slimeNow = enemy(s);
    slimeNow.x = Math.round(player(s, 0).x);
    slimeNow.y = Math.round(player(s, 0).y);
    log = step(s);
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'enemy', killedBy: null });
  });

  it('a blast takes it out like any player, and a dead player is no zombie', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 1, 11, 7);
    zombify(s, 3, 4);
    stageFlame(s, 3, 4, 1, 1);
    const log = step(s);
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'blast', killedBy: 1 });
    expect(player(s, 0).zombieTicks).toBe(0);
  });
});

describe('enemies · blasts wipe puddles', () => {
  it('an explosion wipes the acid and the goo on the cells it reaches, and only those', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    s.acid.push({ cx: 4, cy: 4, timer: ENEMY.acidSpreadTicks }, { cx: 10, cy: 4, timer: ENEMY.acidSpreadTicks });
    s.goo.push(goo(7, 4), goo(1, 4), goo(6, 2));
    stageCharge(s, 0, 6, 4, { timer: 1, range: 3 });
    const log = step(s);
    // In the order of the blast cells: centre, then up, right, down, left.
    expect(eventsOf(log, 'puddleCleared').map(({ kind, cx, cy }) => [kind, cx, cy])).toEqual([
      ['goo', 7, 4],
      ['acid', 4, 4],
    ]);
    // Out of reach along the row, and behind a wall.
    expect(s.acid).toEqual([{ cx: 10, cy: 4, timer: ENEMY.acidSpreadTicks - 1 }]);
    expect(s.goo).toEqual([goo(1, 4, ENEMY.gooRiseTicks - 1), goo(6, 2, ENEMY.gooRiseTicks - 1)]);
  });

  it('the flames that linger wipe nothing: only the explosion does, as it goes off', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 0, 1, 1);
    teleport(s, 1, 1, 7);
    stageCharge(s, 0, 6, 4, { timer: 1, range: 1 });
    step(s);
    s.goo.push(goo(6, 4));
    s.acid.push({ cx: 7, cy: 4, timer: ENEMY.acidSpreadTicks });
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
    expect(s.acid).toEqual([{ cx: Math.round(died.x), cy: Math.round(died.y), timer: ENEMY.acidSpreadTicks }]);
    run(s, SIM.flameTicks);
    expect(s.acid).toHaveLength(1);
  });

  it('a later blast wipes the goo of a slime, and the floor is clean again: no slime rises', () => {
    const s = newGame(HALL, { players: 2 });
    teleport(s, 1, 1, 7);
    s.goo.push(goo(5, 4));
    stageCharge(s, 1, 3, 4, { timer: 1, range: 2 });
    teleport(s, 0, 1, 1);
    step(s);
    expect(s.goo).toEqual([]);
    run(s, SIM.flameTicks);
    teleport(s, 0, 5, 4);
    step(s);
    expect(player(s, 0).slowed).toBe(false);
    expect(eventsOf(run(s, ENEMY.gooRiseTicks), 'slimeRisen')).toEqual([]);
    expect(s.enemies).toEqual([]);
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
    const def = withEnemies(HALL, [
      zombie(4, 4),
      zombie(8, 4),
      zombie(6, 4),
      slime(10, 4),
      slime(2, 4),
      { cx: 4, cy: 7, kind: 'snowman' },
      mummy(6, 1),
      alien(6, 7),
      robot(5, 7),
      pulcinella(9, 7),
    ]);
    const a = newGame(def, { seed: 9 });
    const b = jsonRoundTrip(newGame(def, { seed: 9 }));
    expect(play(a)).toEqual(play(b));
  });
});
