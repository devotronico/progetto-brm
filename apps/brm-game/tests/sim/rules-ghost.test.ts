/**
 * Black-box tests of the ghost (Ghost and Souls in the header of
 * src/sim/types.ts): it wanders like the others, turns see-through once at the
 * sight of an automaton or a charge, walks through crates and charges meanwhile,
 * burns in a blast when solid and leaves its soul, which another ghost brings back
 * to life and a blast destroys.
 */
import { describe, expect, it } from 'vitest';
import { ADVENTURE, ENEMY, SIM, TICK_RATE } from '../../src/config';
import { hashState } from '../../src/sim/game';
import {
  CELL,
  DIR,
  type ArenaDef,
  type EnemyState,
  type GameState,
  type PlacedEnemy,
  type SoulState,
} from '../../src/sim/types';
import {
  arena,
  cellAt,
  eventsOf,
  go,
  jsonRoundTrip,
  newGame,
  only,
  openArena,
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

const { ghost } = ENEMY;
const WANDER_STEP = ghost.speed / TICK_RATE;
const CHASE_STEP = ghost.chaseSpeed / TICK_RATE;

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

const placed = (cx: number, cy: number, kind: PlacedEnemy['kind'] = 'ghost'): PlacedEnemy => ({ cx, cy, kind });

/** The hall with the players out of the way, in two corners, and one ghost heading `dir` per column of `at`, on row 4. */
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

/** Makes a ghost see-through for `ticks` more ticks, as if it had just seen somebody. */
function fade(e: EnemyState, ticks: number = ghost.fadeTicks): EnemyState {
  e.fades = 0;
  e.fadeTicks = ticks;
  return e;
}

/** A soul on (cx, cy), as a ghost left it some time ago. */
function leaveSoul(state: GameState, cx: number, cy: number, fades = 0): SoulState {
  const soul: SoulState = { id: state.nextId++, cx, cy, fades };
  state.souls.push(soul);
  return soul;
}

describe('ghost · walking and seeing', () => {
  it('starts solid, able to turn see-through once', () => {
    const s = hall([6]);
    expect(enemy(s)).toMatchObject({ kind: 'ghost', x: 6, y: 4, fadeTicks: 0, fades: ghost.fades, crates: 0 });
    expect(ghost.fades).toBe(1);
    expect(s.souls).toEqual([]);
    expect(newGame({ ...HALL, enemies: [placed(6, 4, 'zombie')] }).enemies[0]).toMatchObject({ fades: 0 });
  });

  it('keeps its heading until it touches a wall, then turns', () => {
    const s = hall([6]);
    step(s);
    expect(enemy(s).x).toBeCloseTo(6 + WANDER_STEP, 9);
    s.players.forEach((p) => (p.alive = false));
    s.phase = 'playing';
    // Up to the wall at the end of the row, then up or down the side column.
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

  it('chases a player it sees, up to its sight, and turns see-through at once', () => {
    const s = hall([4]);
    teleport(s, 0, 4 + ghost.sight, 4);
    const log = step(s);
    const e = enemy(s);
    expect(theEvent(log, 'enemySpotted')).toMatchObject({ enemyId: e.id, kind: 'ghost', player: 0 });
    expect(theEvent(log, 'ghostFaded')).toMatchObject({ enemyId: e.id, x: 4, y: 4 });
    expect(e).toMatchObject({ chasing: true, dir: DIR.Right, fades: 0, fadeTicks: ghost.fadeTicks - 1 });
    expect(e.x).toBeCloseTo(4 + CHASE_STEP, 9);
    // One cell farther it sees nobody.
    const far = hall([4]);
    teleport(far, 0, 5 + ghost.sight, 4);
    expect(eventsOf(step(far), 'enemySpotted')).toEqual([]);
    expect(enemy(far)).toMatchObject({ chasing: false, fadeTicks: 0, fades: 1 });
  });

  it('takes out the players it touches, solid or see-through', () => {
    for (const ticks of [0, 200]) {
      const s = hall([4]);
      fade(enemy(s), ticks);
      teleport(s, 0, 6, 4);
      expect(theEvent(run(s, 60), 'playerDied')).toMatchObject({ player: 0, cause: 'enemy', killedBy: null });
    }
  });

  it('turns see-through at the sight of a charge, ahead or to its sides, and goes on its way through it', () => {
    const s = hall([4]);
    const charge = stageCharge(s, 1, 7, 4, { timer: 1000 });
    const log = step(s);
    expect(theEvent(log, 'ghostFaded')).toMatchObject({ enemyId: enemy(s).id });
    expect(eventsOf(log, 'enemySpotted')).toEqual([]);
    expect(enemy(s)).toMatchObject({ chasing: false, dir: DIR.Right });
    run(s, ticksToCover(5, WANDER_STEP));
    expect(enemy(s).x).toBeGreaterThan(8.9);
    expect(s.bombs).toEqual([charge]);
  });

  it('does not see a charge behind it, behind a wall or a crate, nor farther than its sight', () => {
    const behind = hall([6]);
    stageCharge(behind, 1, 4, 4, { timer: 1000 });
    expect(eventsOf(step(behind), 'ghostFaded')).toEqual([]);
    const hidden = hall([4]);
    setCrate(hidden, 6, 4);
    stageCharge(hidden, 1, 7, 4, { timer: 1000 });
    expect(eventsOf(step(hidden), 'ghostFaded')).toEqual([]);
    const far = hall([4]);
    stageCharge(far, 1, 5 + ghost.sight, 4, { timer: 1000 });
    expect(eventsOf(step(far), 'ghostFaded')).toEqual([]);
    // Laid on its own cell, it sees it.
    const under = hall([4]);
    stageCharge(under, 1, 4, 4, { timer: 1000 });
    expect(eventsOf(step(under), 'ghostFaded')).toHaveLength(1);
  });

  it('turns see-through only once in its life', () => {
    const s = hall([4]);
    fade(enemy(s), 0);
    teleport(s, 0, 7, 4);
    const log = step(s);
    expect(eventsOf(log, 'ghostFaded')).toEqual([]);
    expect(theEvent(log, 'enemySpotted')).toMatchObject({ player: 0 });
    expect(enemy(s)).toMatchObject({ chasing: true, fadeTicks: 0 });
  });
});

describe('ghost · see-through', () => {
  it('lasts ENEMY.ghost.fadeTicks ticks, 5 seconds', () => {
    expect(ghost.fadeTicks).toBe(5 * TICK_RATE);
    const s = newGame({ ...openArena(9, 9), enemies: [placed(4, 4)] });
    const e = enemy(s);
    e.dir = DIR.Up;
    stageCharge(s, 1, 4, 2, { timer: 5000 });
    const faded = theEvent(step(s), 'ghostFaded');
    s.bombs = [];
    s.players.forEach((p) => (p.invulnTicks = 5000));
    const log = run(s, ghost.fadeTicks);
    expect(theEvent(log, 'ghostSolid')).toMatchObject({ enemyId: e.id, tick: faded.tick + ghost.fadeTicks - 1 });
    expect(e).toMatchObject({ fadeTicks: 0, fades: 0 });
  });

  it('walks through crates and charges, and sees through them; walls still stop it', () => {
    const s = hall([4]);
    fade(enemy(s));
    setCrate(s, 6, 4);
    setCrate(s, 7, 4);
    stageCharge(s, 1, 8, 4, { timer: 1000 });
    teleport(s, 0, 9, 4).invulnTicks = 1000;
    const log = step(s);
    expect(theEvent(log, 'enemySpotted')).toMatchObject({ player: 0 });
    run(s, ticksToCover(4, CHASE_STEP));
    expect(enemy(s).x).toBeGreaterThan(8);
    expect(cellAt(s, 6, 4)).toBe(CELL.Crate);
    const walled = hall([4]);
    fade(enemy(walled));
    setCell(walled, 6, 4, CELL.Wall);
    run(walled, 120);
    expect(enemy(walled).x).toBeLessThanOrEqual(5);
  });

  it('is not hurt by a blast, and a solid one is', () => {
    const s = hall([4]);
    fade(enemy(s));
    stageFlame(s, 4, 4, 1, 5);
    expect(eventsOf(run(s, 5), 'enemyDied')).toEqual([]);
    const solid = hall([4]);
    fade(enemy(solid), 0);
    stageFlame(solid, 4, 4, 1, 5);
    expect(theEvent(step(solid), 'enemyDied')).toMatchObject({ kind: 'ghost', killedBy: 1, puddle: 'soul' });
  });

  it('a sliding charge goes through it, and stops before a solid one', () => {
    for (const [ticks, stopsAt] of [
      [300, 11],
      [0, 5],
    ] as const) {
      const s = hall([6]);
      const e = fade(enemy(s), ticks);
      const charge = stageCharge(s, 1, 3, 4, { timer: 1000 });
      charge.slideDir = DIR.Right;
      for (let t = 0; t < 90; t++) {
        Object.assign(e, { x: 6, y: 4, dir: DIR.Up });
        step(s);
      }
      expect(charge).toMatchObject({ x: stopsAt, slideDir: null });
    }
  });

  it('its time up inside a crate, it stays see-through until it is out on the nearest free cell', () => {
    const s = hall([7]);
    const e = fade(enemy(s), 1);
    // Crates from column 5 to 7: it heads left, but the nearest way out is back to the right.
    for (const cx of [5, 6, 7]) setCrate(s, cx, 4);
    e.dir = DIR.Left;
    let log = run(s, 10);
    expect(eventsOf(log, 'ghostSolid')).toEqual([]);
    expect(e).toMatchObject({ dir: DIR.Right, fadeTicks: 1 });
    log = run(s, ticksToCover(1, WANDER_STEP) - 10);
    expect(theEvent(log, 'ghostSolid').x).toBeCloseTo(8, 1);
    expect(e.fadeTicks).toBe(0);
    // Solid again, crates stop it: it heads for one and turns away.
    Object.assign(e, { x: 8, y: 4, dir: DIR.Left });
    step(s);
    expect(e.x).toBeGreaterThan(8);
  });

  it('its time up on a charge, it burns only once it is off it', () => {
    const s = hall([6]);
    const e = fade(enemy(s), 1);
    Object.assign(e, { x: 6, y: 4 });
    stageCharge(s, 1, 6, 4, { timer: 3 });
    const log = run(s, 3);
    expect(theEvent(log, 'explosion')).toMatchObject({ cx: 6, cy: 4 });
    expect(eventsOf(log, 'enemyDied')).toEqual([]);
    // The charge is gone and its flames are still there: solid again, it burns.
    expect(theEvent(run(s, 40), 'enemyDied')).toMatchObject({ kind: 'ghost', puddle: 'soul' });
  });

  it('falls with the floor, and leaves no soul', () => {
    const s = newGame({ ...openArena(9, 9), enemies: [placed(1, 4)] }, { roundSeconds: 1 });
    const e = fade(enemy(s), 5000);
    s.players.forEach((p) => (p.invulnTicks = 5000));
    teleport(s, 0, 4, 4);
    teleport(s, 1, 5, 4);
    leaveSoul(s, 1, 6);
    leaveSoul(s, 4, 3);
    const log = [];
    for (let t = 0; t < TICK_RATE + SIM.ringWarningTicks + 1; t++) {
      Object.assign(e, { x: 1, y: 4 });
      log.push(...step(s));
    }
    expect(theEvent(log, 'enemyDied')).toMatchObject({ cause: 'fall', puddle: null });
    expect(s.souls.map((soul) => [soul.cx, soul.cy])).toEqual([[4, 3]]);
  });
});

describe('ghost · its soul', () => {
  it('a ghost that dies leaves its soul, with what it had left, and the blast that killed it does not wipe it', () => {
    const s = hall([6]);
    const e = enemy(s);
    e.dir = DIR.Up;
    // The charge is behind it: it does not see it coming.
    Object.assign(e, { dir: DIR.Right });
    stageCharge(s, 1, 5, 4, { timer: 1, range: 2 });
    const log = step(s);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ enemyId: e.id, puddle: 'soul', killedBy: 1 });
    expect(s.enemies).toEqual([]);
    expect(s.souls).toEqual([{ id: e.id, cx: 6, cy: 4, fades: 1 }]);
    expect(eventsOf(run(s, SIM.flameTicks + 5), 'puddleCleared')).toEqual([]);
    expect(s.souls).toHaveLength(1);
  });

  it('an explosion destroys every soul on the cells it reaches', () => {
    const s = hall([]);
    leaveSoul(s, 6, 4);
    leaveSoul(s, 6, 4);
    leaveSoul(s, 9, 4);
    stageCharge(s, 1, 5, 4, { timer: 1, range: 2 });
    const log = step(s);
    expect(eventsOf(log, 'puddleCleared').map((c) => [c.kind, c.cx])).toEqual([
      ['soul', 6],
      ['soul', 6],
    ]);
    expect(s.souls.map((soul) => soul.cx)).toEqual([9]);
  });

  it('blocks nobody and hurts nobody', () => {
    const s = hall([]);
    leaveSoul(s, 4, 4);
    const p = teleport(s, 0, 3, 4);
    const log = run(s, 40, only(0, go(DIR.Right)));
    expect(p.x).toBeGreaterThan(5);
    expect(eventsOf(log, 'playerDied')).toEqual([]);
  });

  it('another ghost close by goes and touches it: the dead one comes back to life', () => {
    // It heads right; the soul is behind it, three steps away.
    const s = hall([7]);
    const by = fade(enemy(s), 0);
    const soul = leaveSoul(s, 4, 4, 1);
    step(s);
    expect(by.dir).toBe(DIR.Left);
    const log = run(s, ticksToCover(3 - ENEMY.reach, WANDER_STEP) + 1);
    const revived = theEvent(log, 'ghostRevived');
    expect(revived).toMatchObject({ soul: soul.id, by: by.id, cx: 4, cy: 4 });
    expect(s.souls).toEqual([]);
    expect(s.enemies.map((e) => e.id)).toEqual([by.id, revived.enemyId]);
    // It heads the other way, solid, with the see-through spell it had not used.
    expect(enemy(s, 1)).toMatchObject({ kind: 'ghost', dir: DIR.Right, fadeTicks: 0, fades: 1 });
  });

  it('comes back without the see-through spell it had already used', () => {
    const s = hall([5]);
    enemy(s).dir = DIR.Left;
    leaveSoul(s, 4, 4, 0);
    run(s, 60);
    expect(enemy(s, 1).fades).toBe(0);
    teleport(s, 0, Math.round(enemy(s, 1).x) + 2, 4).invulnTicks = 1000;
    enemy(s, 1).dir = DIR.Right;
    expect(eventsOf(run(s, 60), 'ghostFaded').map((f) => f.enemyId)).not.toContain(enemy(s, 1).id);
  });

  it('leaves alone the souls too far away, and prefers a player in sight', () => {
    const far = hall([9]);
    leaveSoul(far, 9 - ghost.soulSense - 1, 4);
    step(far);
    expect(enemy(far).dir).toBe(DIR.Right);
    const near = hall([9]);
    leaveSoul(near, 9 - ghost.soulSense, 4);
    step(near);
    expect(enemy(near).dir).toBe(DIR.Left);
    const busy = hall([6]);
    leaveSoul(busy, 4, 4);
    teleport(busy, 0, 9, 4);
    step(busy);
    expect(enemy(busy)).toMatchObject({ dir: DIR.Right, chasing: true });
  });

  it('only a ghost brings it back, not under a charge, on a flame or with a player on its cell', () => {
    const zombies = newGame({ ...HALL, enemies: [placed(4, 4, 'zombie')] });
    leaveSoul(zombies, 4, 4);
    expect(eventsOf(run(zombies, 20), 'ghostRevived')).toEqual([]);
    const taken: ((s: GameState) => void)[] = [
      (s) => stageCharge(s, 1, 4, 4, { timer: 1000 }),
      (s) => stageFlame(s, 4, 4, 1, 50),
      (s) => (teleport(s, 0, 4.7, 4).invulnTicks = 1000),
    ];
    for (const take of taken) {
      const s = hall([4]);
      const e = fade(enemy(s), 1000);
      leaveSoul(s, 4, 4);
      take(s);
      for (let t = 0; t < 20; t++) {
        Object.assign(e, { x: 4, y: 4 });
        expect(eventsOf(step(s), 'ghostRevived')).toEqual([]);
      }
      s.bombs = [];
      s.flames = [];
      teleport(s, 0, 1, 1);
      expect(eventsOf(step(s), 'ghostRevived')).toHaveLength(1);
    }
  });

  it('waits while the map is full: ENEMY.maxLoad, or ADVENTURE.maxEnemies in the adventure', () => {
    for (const [extra, room] of [
      [{}, ENEMY.maxLoad],
      [{ generator: { cx: 6, cy: 1, kind: 'ghost', hp: 1 } }, ADVENTURE.maxEnemies],
    ] as [Partial<ArenaDef>, number][]) {
      const s = hall([4], DIR.Right, extra);
      s.players.forEach((p) => (p.invulnTicks = 5000));
      while (s.enemies.length < room) s.enemies.push({ ...enemy(s), id: s.nextId++ });
      leaveSoul(s, 4, 4);
      expect(eventsOf(step(s), 'ghostRevived')).toEqual([]);
      s.enemies.pop();
      expect(eventsOf(step(s), 'ghostRevived')).toHaveLength(1);
      expect(s.enemies).toHaveLength(room);
    }
  });

  it('does not keep a map of the adventure from being cleared', () => {
    const s = hall([], DIR.Right, { generator: { cx: 6, cy: 1, kind: 'ghost', hp: 1 } });
    s.adventure!.generator.hp = 0;
    leaveSoul(s, 4, 4);
    step(s);
    expect(s.adventure!.outcome).toBe('cleared');
  });

  it('a haunted round is plain data and replays the same', () => {
    const play = (): GameState => {
      const enemies = [placed(5, 5), placed(8, 3), placed(9, 8), placed(3, 7)];
      const s = newGame({ ...openArena(13, 11, '.', 0.4), enemies }, { players: 4, seed: 11 });
      s.players.forEach((p) => (p.invulnTicks = 100_000));
      for (let t = 0; t < 1500; t++) {
        const dir = (Math.floor(t / 37) % 4) as EnemyState['dir'];
        step(
          s,
          [0, 1, 2, 3].map((k) => go(((dir + k) % 4) as EnemyState['dir'], null, t % 90 === k * 11)),
        );
      }
      return s;
    };
    const s = play();
    expect(hashState(s)).toBe(hashState(play()));
    expect(jsonRoundTrip(s)).toEqual(s);
    // Nobody solid ever ends up on a crate.
    for (const e of s.enemies) {
      if (e.fadeTicks === 0) expect(cellAt(s, Math.round(e.x), Math.round(e.y))).toBe(CELL.Empty);
    }
  });
});
