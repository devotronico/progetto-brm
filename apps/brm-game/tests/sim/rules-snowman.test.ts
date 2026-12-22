/**
 * Black-box tests of the snowman and its ice (Snowman and Ice in the header of
 * src/sim/types.ts): it wanders, winds up and throws a snowball at whoever it sees,
 * which freezes the automaton it hits; where a blast takes it, it leaves a slab of ice
 * that sends whoever steps on it sliding straight on, up to the first obstacle.
 */
import { describe, expect, it } from 'vitest';
import { ENEMY, SIM, TICK_RATE } from '../../src/config';
import { hashState, iceAtCell } from '../../src/sim/game';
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
  walkStep,
} from './helpers';

const { snowman } = ENEMY;
const WANDER_STEP = snowman.speed / TICK_RATE;
const BALL_STEP = snowman.snowballSpeed / TICK_RATE;
const SLIDE_STEP = ENEMY.iceSlideSpeed / TICK_RATE;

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

const placed = (cx: number, cy: number, kind: PlacedEnemy['kind'] = 'snowman'): PlacedEnemy => ({ cx, cy, kind });

/** The hall with the players out of the way, in two corners, and one snowman heading `dir` per column of `at`, on row 4. */
function hall(at: number[], dir: EnemyState['dir'] = DIR.Right, extra: Partial<ArenaDef> = {}): GameState {
  const s = newGame({ ...HALL, ...extra, enemies: at.map((cx) => placed(cx, 4)) }, { players: 2 });
  teleport(s, 0, 1, 1);
  teleport(s, 1, 13, 7);
  for (const e of s.enemies) e.dir = dir;
  return s;
}

function enemy(state: GameState, index = 0): EnemyState {
  const e = state.enemies[index];
  if (!e) throw new Error(`no enemy #${index}`);
  return e;
}

/** A snowball on (x, y) flying along `dir`, as if a snowman had just thrown it. */
function snowball(state: GameState, x: number, y: number, dir: EnemyState['dir'] = DIR.Right): void {
  state.snowballs.push({ id: state.nextId++, x, y, dir });
}

/** The hall with nobody on row 4 but player 0, at `x`. */
function lane(x: number): GameState {
  const s = hall([]);
  teleport(s, 0, x, 4);
  return s;
}

describe('snowman · walking and aiming', () => {
  it('wanders slowly and never chases: seeing somebody it stops, turns that way and winds up', () => {
    const s = hall([4]);
    step(s);
    expect(enemy(s).x).toBeCloseTo(4 + WANDER_STEP, 9);
    expect(enemy(s)).toMatchObject({ kind: 'snowman', aimTicks: 0, chasing: false });

    const seen = hall([4]);
    teleport(seen, 0, 4 + snowman.sight, 4);
    const log = step(seen);
    expect(theEvent(log, 'snowmanAiming')).toMatchObject({ enemyId: enemy(seen).id, dir: DIR.Right, cx: 4, cy: 4 });
    expect(eventsOf(log, 'enemySpotted')).toEqual([]);
    expect(eventsOf(log, 'alienAiming')).toEqual([]);
    expect(enemy(seen)).toMatchObject({ x: 4, y: 4, aimTicks: snowman.aimTicks, moving: false, chasing: false });

    // One cell farther, or behind it, it sees nobody.
    const far = hall([4]);
    teleport(far, 0, 5 + snowman.sight, 4);
    expect(eventsOf(step(far), 'snowmanAiming')).toEqual([]);
    const behind = hall([6]);
    teleport(behind, 0, 4, 4);
    expect(eventsOf(step(behind), 'snowmanAiming')).toEqual([]);
  });

  it('throws at the end of the wind-up, then goes on; it throws at most once every reloadTicks', () => {
    const s = hall([4]);
    teleport(s, 0, 4 + snowman.sight, 4);
    player(s, 0).invulnTicks = 1_000_000;
    const log = run(s, snowman.reloadTicks + snowman.aimTicks + ticksToCover(1, WANDER_STEP) + 2);
    const aims = eventsOf(log, 'snowmanAiming');
    const throws = eventsOf(log, 'snowballThrown');
    expect(throws[0]).toMatchObject({ enemyId: enemy(s).id, dir: DIR.Right, cx: 4, cy: 4 });
    expect(throws[0]!.tick - aims[0]!.tick).toBe(snowman.aimTicks);
    expect(aims).toHaveLength(2);
    expect(aims[1]!.tick - aims[0]!.tick).toBeGreaterThanOrEqual(snowman.reloadTicks);
  });

  it('kills at touch and dies in one blast, with no way of dodging it', () => {
    const s = hall([4]);
    teleport(s, 0, 5, 4);
    player(s, 0).warmTicks = 1_000;
    expect(theEvent(run(s, 30), 'playerDied')).toMatchObject({ player: 0, cause: 'enemy', killedBy: null });

    const hit = hall([6]);
    stageFlame(hit, 6, 4, 0);
    const log = step(hit);
    expect(theEvent(log, 'enemyDied')).toMatchObject({ kind: 'snowman', cause: 'blast', killedBy: 0, puddle: 'ice' });
    expect(hit.enemies).toEqual([]);
    expect(hit.ice).toEqual([cell(6, 4)]);
    expect(iceAtCell(hit, 6, 4)).toEqual(cell(6, 4));
    expect(iceAtCell(hit, 7, 4)).toBeNull();
  });

  it('does not bother with players it cannot freeze: frozen ones and just thawed ones', () => {
    for (const spell of [{ frozenTicks: 60 }, { warmTicks: 60 }]) {
      const s = hall([4]);
      Object.assign(teleport(s, 0, 8, 4), spell);
      expect(eventsOf(step(s), 'snowmanAiming')).toEqual([]);
    }
    // A zombie automaton is as good a target as any.
    const s = hall([4]);
    teleport(s, 0, 8, 4).zombieTicks = 400;
    expect(eventsOf(step(s), 'snowmanAiming')).toHaveLength(1);
  });
});

describe('snowman · the snowball', () => {
  it('flies straight, over pits and through enemies, and freezes the player it hits', () => {
    const s = lane(10);
    setCell(s, 6, 4, CELL.Pit);
    s.enemies.push({ ...hall([4]).enemies[0]!, id: s.nextId++, x: 8, y: 4, aimTicks: 1_000, reloadTicks: 1_000 });
    snowball(s, 3, 4);
    step(s);
    expect(s.snowballs[0]!.x).toBeCloseTo(3 + BALL_STEP, 9);
    const log = run(s, ticksToCover(7 - ENEMY.reach, BALL_STEP) + 1);
    const burst = theEvent(log, 'snowballBurst');
    expect(burst).toMatchObject({ player: 0, melted: false, dir: DIR.Right });
    expect(theEvent(log, 'playerFrozen')).toMatchObject({ player: 0, x: 10, y: 4, tick: burst.tick });
    expect(s.snowballs).toEqual([]);
    expect(player(s, 0).alive).toBe(true);
  });

  it('a frozen player neither moves nor lays charges for freezeTicks, then thaws and stays warm for a while', () => {
    const s = lane(5);
    snowball(s, 5, 4);
    const frozen = theEvent(step(s), 'playerFrozen');
    expect(player(s, 0).frozenTicks).toBe(snowman.freezeTicks);
    const held = run(s, snowman.freezeTicks - 1, only(0, go(DIR.Left, null, true)));
    expect(player(s, 0)).toMatchObject({ x: 5, y: 4, frozenTicks: 1, moving: false });
    expect(eventsOf(held, 'bombPlaced')).toEqual([]);
    // On the tick of the thaw it moves again.
    const log = step(s, only(0, go(DIR.Left)));
    expect(theEvent(log, 'playerThawed')).toMatchObject({ player: 0, tick: frozen.tick + snowman.freezeTicks });
    expect(player(s, 0)).toMatchObject({ frozenTicks: 0, warmTicks: snowman.warmTicks, moving: true });
    expect(player(s, 0).x).toBeCloseTo(5 - walkStep(), 9);
    // Another snowball bursts on it to no effect until it has cooled down.
    snowball(s, player(s, 0).x, 4);
    const again = step(s);
    expect(theEvent(again, 'snowballBurst').player).toBe(0);
    expect(eventsOf(again, 'playerFrozen')).toEqual([]);
    run(s, snowman.warmTicks - 1);
    expect(player(s, 0).warmTicks).toBe(0);
    snowball(s, player(s, 0).x, 4);
    expect(eventsOf(step(s), 'playerFrozen')).toHaveLength(1);
  });

  it('a frozen player is as exposed as any other', () => {
    const s = lane(5);
    player(s, 0).frozenTicks = 60;
    stageFlame(s, 5, 4, 1);
    expect(theEvent(step(s), 'playerDied')).toMatchObject({ player: 0, cause: 'blast', killedBy: 1 });
    expect(player(s, 0)).toMatchObject({ frozenTicks: 0, warmTicks: 0, slideDir: null });
  });

  it('the shield takes it, and an invulnerable player comes to no harm', () => {
    const s = lane(5);
    player(s, 0).shield = true;
    snowball(s, 5, 4);
    const log = step(s);
    expect(theEvent(log, 'shieldBroken').player).toBe(0);
    expect(eventsOf(log, 'playerFrozen')).toEqual([]);
    expect(player(s, 0)).toMatchObject({ shield: false, frozenTicks: 0, invulnTicks: SIM.shieldInvulnTicks });
    snowball(s, 5, 4);
    const second = step(s);
    expect(theEvent(second, 'snowballBurst').player).toBe(0);
    expect(eventsOf(second, 'playerFrozen')).toEqual([]);
  });

  it('melts in a flame, and bursts in front of crates, walls, charges and pyramids', () => {
    const melted = hall([]);
    stageFlame(melted, 6, 4, 0, 200);
    snowball(melted, 3, 4);
    expect(theEvent(run(melted, 60), 'snowballBurst')).toMatchObject({ player: null, melted: true });

    const stops: [string, (s: GameState) => void, number][] = [
      ['crate', (s) => setCrate(s, 8, 4), 7],
      ['charge', (s) => stageCharge(s, 0, 9, 4, { timer: 1_000 }), 8],
      ['wall', () => undefined, 13],
      [
        'pyramid',
        (s) => {
          const mummy = { ...hall([4]).enemies[0]!, id: s.nextId++, kind: 'mummy' as const, x: 7, y: 4 };
          s.enemies.push({ ...mummy, sheltered: true });
          // Its pyramid stands for as long as a charge threatens it.
          stageCharge(s, 0, 7, 3, { timer: 40 });
        },
        6,
      ],
    ];
    for (const [name, stage, x] of stops) {
      const s = hall([]);
      stage(s);
      snowball(s, 5, 4);
      const log = run(s, 120);
      expect(eventsOf(log, 'snowballBurst')[0], name).toMatchObject({ player: null, melted: false, x, y: 4 });
      expect(s.snowballs, name).toEqual([]);
    }
  });
});

describe('snowman · the ice', () => {
  /** The hall with ice on (6, 4) and player 0 at (4, 4). */
  function icy(): GameState {
    const s = lane(4);
    s.ice.push(cell(6, 4));
    return s;
  }

  /** Walks right until player 0 slips. */
  function slip(s: GameState): void {
    for (let t = 0; t < 120; t++) {
      if (eventsOf(step(s, only(0, go(DIR.Right))), 'playerSlipped').length > 0) return;
    }
    throw new Error('player 0 never slipped');
  }

  it('sends whoever steps on it sliding that way, whatever it presses, up to the first obstacle', () => {
    const s = icy();
    setCrate(s, 11, 4);
    slip(s);
    expect(player(s, 0).slideDir).toBe(DIR.Right);
    expect(Math.round(player(s, 0).x)).toBe(6);
    const from = player(s, 0).x;
    step(s, only(0, go(DIR.Left)));
    expect(player(s, 0).x).toBeCloseTo(from + SLIDE_STEP, 9);
    expect(player(s, 0)).toMatchObject({ facing: DIR.Right, moving: true });
    run(s, ticksToCover(10 - from, SLIDE_STEP) - 1, only(0, go(DIR.Left)));
    expect(player(s, 0).x).toBe(10);
    // Up against the crate the slide is over, and its input counts again on that very tick.
    step(s, only(0, go(DIR.Left)));
    expect(player(s, 0).slideDir).toBeNull();
    expect(player(s, 0).x).toBeCloseTo(10 - walkStep(), 9);
    // The ice stays where it is, for the next one.
    expect(s.ice).toEqual([cell(6, 4)]);
  });

  it('does nothing to whoever stands on it or walks off it', () => {
    const s = icy();
    teleport(s, 0, 6, 4);
    expect(eventsOf(run(s, 30), 'playerSlipped')).toEqual([]);
    expect(player(s, 0)).toMatchObject({ x: 6, slideDir: null });
    const log = run(s, 30, only(0, go(DIR.Left)));
    expect(eventsOf(log, 'playerSlipped')).toEqual([]);
    expect(player(s, 0).x).toBeLessThan(5);
  });

  it('lets a sliding player lay charges, and kick the one that stops it', () => {
    const s = icy();
    slip(s);
    const log = step(s, only(0, BOMB));
    expect(theEvent(log, 'bombPlaced')).toMatchObject({ owner: 0, cx: 6, cy: 4 });

    const kicked = icy();
    player(kicked, 0).kick = true;
    stageCharge(kicked, 1, 9, 4, { timer: 1_000 });
    slip(kicked);
    expect(theEvent(run(kicked, 40), 'bombKicked')).toMatchObject({ by: 0, dir: DIR.Right });
    expect(chargeAt(kicked, 9, 4)).toBeUndefined();
  });

  it('a snowball that freezes a sliding player stops it, and so does a portal', () => {
    const s = icy();
    slip(s);
    snowball(s, player(s, 0).x, 4);
    expect(eventsOf(step(s), 'playerFrozen')).toHaveLength(1);
    const x = player(s, 0).x;
    run(s, 20);
    expect(player(s, 0)).toMatchObject({ x, slideDir: null });

    const through = icy();
    through.portals.push(cell(8, 4));
    slip(through);
    expect(eventsOf(run(through, 30), 'playerTeleported')).toHaveLength(1);
    expect(player(through, 0).slideDir).toBeNull();
  });

  it('melts in an explosion, not in the one that left it, and one slab is all a cell holds', () => {
    const s = hall([6]);
    s.enemies.push({ ...enemy(s), id: s.nextId++ });
    stageFlame(s, 6, 4, 0);
    step(s);
    expect(s.enemies).toEqual([]);
    expect(s.ice).toEqual([cell(6, 4)]);
    stageCharge(s, 0, 7, 4, { timer: 1, range: 2 });
    expect(theEvent(step(s), 'puddleCleared')).toMatchObject({ kind: 'ice', cx: 6, cy: 4 });
    expect(s.ice).toEqual([]);
  });

  it('is nothing to enemies and charges', () => {
    const s = hall([4]);
    s.ice.push(cell(6, 4));
    run(s, ticksToCover(3, WANDER_STEP));
    expect(enemy(s).x).toBeCloseTo(7, 1);
    const kick = icy();
    player(kick, 0).kick = true;
    stageCharge(kick, 1, 5, 4, { timer: 1_000 });
    run(kick, 120, only(0, go(DIR.Right)));
    expect(chargeAt(kick, 13, 4)).toBeDefined();
  });
});

describe('snowman · rounds', () => {
  it('play the same from the same seed, also through JSON', () => {
    const play = (state: GameState): string[] => {
      const hashes: string[] = [];
      for (let t = 0; t < 900; t++) {
        step(state, [go(((t >> 5) % 4) as 0 | 1 | 2 | 3), t % 97 === 0 ? BOMB : null]);
        if (t % 50 === 0) hashes.push(hashState(state));
      }
      return hashes;
    };
    const start = (): GameState => {
      const s = newGame({ ...HALL, enemies: [placed(4, 4), placed(9, 4)] }, { seed: 5 });
      s.ice.push(cell(1, 4), cell(13, 4));
      s.players.forEach((p) => (p.invulnTicks = 0));
      return s;
    };
    expect(play(start())).toEqual(play(jsonRoundTrip(start())));
  });
});
