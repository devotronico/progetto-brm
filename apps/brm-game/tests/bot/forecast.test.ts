/**
 * The blast forecast of the CPU players (src/sim/bot-forecast.ts) around a
 * robot's mine: its circle is kept off for as long as it lies there, and its
 * blast is expected down its cross as soon as another automaton could walk into
 * that circle, or right after a flame that sets it off; around Pulcinella's
 * firecracker, which only its own fuse sets off; around a ghost, which may walk
 * through crates and charges, and around the soul of a dead one; around a vampire's
 * bat, which is faster than any other enemy; around a snowman's snowballs and its ice; around
 * a mole's mound and its hole.
 */
import { describe, expect, it } from 'vitest';
import { ENEMY, SIM, TICK_RATE } from '../../src/config';
import { BlastForecast, type ForecastView } from '../../src/sim/bot-forecast';
import { NO_OWNER, type BombState, type EnemyState, type GameState } from '../../src/sim/types';
import { FIELD, newGame, setCrate, stageCharge, stageFlame, teleport } from '../sim/helpers';

const VIEW: ForecastView = { viewer: 0, reactionTicks: 0, chainBlindness: 0, salt: 0, collapseLead: 0 };

/** FIELD with a robot's mine on (6, 5), the viewer in a corner and player 1 at (x, y). */
function field(x: number, y: number, placedAgo = 100): { state: GameState; mine: BombState } {
  const state = newGame(FIELD, { players: 2 });
  teleport(state, 0, 1, 1);
  teleport(state, 1, x, y);
  const mine: BombState = {
    id: state.nextId++,
    owner: NO_OWNER,
    x: 6,
    y: 5,
    slideDir: null,
    timer: SIM.bombFuseTicks,
    fuseTicks: SIM.bombFuseTicks,
    placedTick: state.tick - placedAgo,
    range: ENEMY.robot.mineRange,
    pierce: false,
    passThrough: [],
    mine: true,
    firecracker: false,
  };
  state.bombs.push(mine);
  return { state, mine };
}

function forecast(state: GameState): BlastForecast {
  const f = new BlastForecast(state.cols * state.rows);
  f.build(state, VIEW, null, null);
  return f;
}

const cell = (state: GameState, cx: number, cy: number): number => cy * state.cols + cx;

describe("bot forecast · a robot's mine", () => {
  it('keeps its circle off for good, the eight cells around included', () => {
    const { state } = field(11, 9);
    const f = forecast(state);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) expect(f.firstThreat(cell(state, 6 + dx, 5 + dy))).toBe(0);
    }
    // Two cells away it is clear: nobody is about to set it off.
    expect(f.isThreatened(cell(state, 8, 5))).toBe(false);
    expect(f.isThreatened(cell(state, 6, 2))).toBe(false);
  });

  it('expects its blast down its cross once another automaton could walk into the circle', () => {
    const { state } = field(10, 5);
    const f = forecast(state);
    const at = Math.ceil(((4 - ENEMY.robot.mineRadius) * TICK_RATE) / SIM.baseSpeed);
    for (const [cx, cy] of [
      [6, 1],
      [6, 9],
      [1, 5],
      [9, 5],
    ] as const) {
      expect(f.firstThreat(cell(state, cx, cy))).toBe(at);
    }
    expect(f.isThreatened(cell(state, 7, 2))).toBe(false);
  });

  it('expects it right after a flame lit on it after it was left, not after the one that left it', () => {
    const old = field(11, 9, 0).state;
    stageFlame(old, 6, 5, 1, SIM.flameTicks - 1);
    expect(forecast(old).isThreatened(cell(old, 6, 2))).toBe(false);

    const newer = field(11, 9, 5).state;
    stageFlame(newer, 6, 5, 1, SIM.flameTicks - 1);
    expect(forecast(newer).firstThreat(cell(newer, 6, 2))).toBe(SIM.chainTicks);
  });
});

describe("bot forecast · Pulcinella's firecracker", () => {
  /** FIELD with a firecracker (or, `plain`, a charge of nobody) on (6, 5) with `timer` ticks of fuse left. */
  function withFirecracker(timer: number, plain = false): GameState {
    const { state, mine } = field(11, 9);
    Object.assign(mine, { mine: false, firecracker: !plain, timer, range: ENEMY.pulcinella.firecrackerRange });
    return state;
  }

  /** When the cross of a charge of nobody with that fuse is first expected, two cells off. */
  function dueOf(timer: number): number {
    const plain = withFirecracker(timer, true);
    return forecast(plain).firstThreat(cell(plain, 6, 3));
  }

  it('goes off when its fuse runs out: a flame on it does not hurry it', () => {
    const due = dueOf(100);
    expect(due).toBeGreaterThan(SIM.chainTicks + 10);
    const lit = withFirecracker(100);
    stageFlame(lit, 6, 5, 1, SIM.flameTicks - 1);
    expect(forecast(lit).firstThreat(cell(lit, 6, 3))).toBe(due);
    // A charge of nobody would go off right after that flame.
    const charge = withFirecracker(100, true);
    stageFlame(charge, 6, 5, 1, SIM.flameTicks - 1);
    expect(forecast(charge).firstThreat(cell(charge, 6, 3))).toBe(SIM.chainTicks);
  });

  it('a blast reaching it does not set it off sooner', () => {
    const due = dueOf(100);
    const near = (plain: boolean): GameState => {
      const state = withFirecracker(100, plain);
      state.bombs.push({ ...state.bombs[0]!, id: state.nextId++, x: 4, firecracker: false, timer: 10, range: 4 });
      return state;
    };
    const chained = near(true);
    expect(forecast(chained).firstThreat(cell(chained, 6, 3))).toBeLessThan(due);
    const firecracker = near(false);
    expect(forecast(firecracker).firstThreat(cell(firecracker, 6, 3))).toBe(due);
  });
});

describe('bot forecast · ghosts and their souls', () => {
  /** FIELD with a ghost on (cx, cy) heading right, the players in two corners. */
  function haunted(cx: number, cy: number, patch: Partial<EnemyState> = {}): GameState {
    const state = newGame({ ...FIELD, enemies: [{ cx, cy, kind: 'ghost' }] }, { players: 2 });
    teleport(state, 0, 1, 1);
    teleport(state, 1, 1, 9);
    Object.assign(state.enemies[0]!, { dir: 1, ...patch });
    return state;
  }

  it('expects a see-through ghost beyond the crates around it, a solid one not', () => {
    const boxed = (patch: Partial<EnemyState>): BlastForecast => {
      const state = haunted(6, 5, patch);
      for (const [cx, cy] of [
        [5, 5],
        [7, 5],
        [6, 4],
        [6, 6],
      ] as const) {
        setCrate(state, cx, cy);
      }
      return forecast(state);
    };
    const at = 5 * 13 + 8;
    expect(boxed({ fades: 1 }).isThreatened(at)).toBe(false);
    expect(boxed({ fades: 0 }).isThreatened(at)).toBe(false);
    const perCell = TICK_RATE / ENEMY.ghost.chaseSpeed;
    expect(boxed({ fades: 0, fadeTicks: 100 }).firstThreat(at)).toBe(Math.floor((2 - ENEMY.reach) * perCell));
  });

  it('expects one that can still turn see-through beyond a charge, which it only has to see', () => {
    const behindCharge = (fades: number): BlastForecast => {
      const state = haunted(6, 5, { fades });
      for (const cx of [5, 6, 7, 8]) {
        setCrate(state, cx, 4);
        setCrate(state, cx, 6);
      }
      setCrate(state, 5, 5);
      stageCharge(state, 0, 7, 5, { timer: SIM.bombFuseTicks, range: 1 });
      return forecast(state);
    };
    const at = 5 * 13 + 9;
    expect(behindCharge(0).isThreatened(at)).toBe(false);
    expect(behindCharge(1).isThreatened(at)).toBe(true);
  });

  it('takes a soul for a ghost to come, from when the nearest ghost could touch it', () => {
    const withSoul = (cx: number, cy: number): GameState => {
      const state = haunted(cx, cy, { fades: 0 });
      state.souls.push({ id: state.nextId++, cx: 4, cy: 4, fades: 0 });
      return state;
    };
    const near = withSoul(8, 4);
    const perCell = TICK_RATE / ENEMY.ghost.chaseSpeed;
    expect(forecast(near).firstThreat(cell(near, 4, 2))).toBe(
      Math.floor((4 - ENEMY.reach) * perCell) + Math.floor((2 - ENEMY.reach) * perCell),
    );
    // Too far for the ghost to feel it: a sphere of light and nothing more.
    const far = withSoul(10, 8);
    expect(forecast(far).isThreatened(cell(far, 4, 2))).toBe(false);
  });
});

describe('bot forecast · snowmen', () => {
  /** FIELD with the viewer at (1, 1), the other player in a corner and a snowman at (4, 5) heading right. */
  function snowy(): GameState {
    const state = newGame({ ...FIELD, enemies: [{ cx: 4, cy: 5, kind: 'snowman' }] }, { players: 2 });
    teleport(state, 0, 1, 1);
    teleport(state, 1, 1, 9);
    state.enemies[0]!.dir = 1;
    return state;
  }

  it('keeps off the lane of a snowman winding up and of a snowball in flight, while it can freeze the viewer', () => {
    const state = snowy();
    Object.assign(state.enemies[0]!, { aimTicks: 10, reloadTicks: ENEMY.snowman.reloadTicks });
    const lane = cell(state, 9, 5);
    expect(forecast(state).firstThreat(lane)).toBeGreaterThanOrEqual(10);
    expect(forecast(state).isThreatened(lane)).toBe(true);
    expect(forecast(state).isThreatened(cell(state, 9, 3))).toBe(false);
    // Just thawed for long enough: the lane is clear, as far as the snowball goes.
    state.players[0]!.warmTicks = ENEMY.snowman.warmTicks;
    expect(forecast(state).isThreatened(lane)).toBe(false);

    const flying = snowy();
    flying.enemies = [];
    flying.snowballs.push({ id: 900, x: 4, y: 5, dir: 1 });
    expect(forecast(flying).isThreatened(cell(flying, 8, 5))).toBe(true);
    expect(forecast(flying).isThreatened(cell(flying, 3, 5))).toBe(false);
    setCrate(flying, 7, 5);
    expect(forecast(flying).isThreatened(cell(flying, 8, 5))).toBe(false);
  });

  it('keeps off the ice, but not off the slab the viewer stands on', () => {
    const state = snowy();
    state.enemies = [];
    state.ice.push({ cx: 6, cy: 5 }, { cx: 1, cy: 1 });
    expect(forecast(state).firstThreat(cell(state, 6, 5))).toBe(0);
    expect(forecast(state).isThreatened(cell(state, 7, 5))).toBe(false);
    expect(forecast(state).isThreatened(cell(state, 1, 1))).toBe(false);
  });
});

describe('bot forecast · moles', () => {
  it('knows nothing of a mole under the ground, expects it out of its mound, and keeps off its hole until it closes', () => {
    const state = newGame({ ...FIELD, enemies: [{ cx: 6, cy: 5, kind: 'mole' }] }, { players: 2 });
    teleport(state, 0, 1, 1);
    teleport(state, 1, 1, 9);
    const at = cell(state, 6, 5);
    Object.assign(state.enemies[0]!, { underTicks: 200 });
    expect(forecast(state).isThreatened(at)).toBe(false);
    state.enemies[0]!.moundTicks = 40;
    expect(forecast(state).firstThreat(at)).toBe(40);
    expect(forecast(state).firstThreat(cell(state, 7, 5))).toBeGreaterThan(40);

    state.enemies = [];
    state.holes.push({ cx: 6, cy: 5, timer: 90 });
    expect(forecast(state).firstThreat(at)).toBe(0);
    expect(forecast(state).isThreatened(cell(state, 7, 5))).toBe(false);
  });
});

describe('bot forecast · vampires', () => {
  it('expects the bat of a vampire sooner than the vampire', () => {
    const due = (bat: boolean): number => {
      const state = newGame({ ...FIELD, enemies: [{ cx: 4, cy: 5, kind: 'vampire' }] }, { players: 2 });
      teleport(state, 0, 1, 1);
      teleport(state, 1, 1, 9);
      Object.assign(state.enemies[0]!, { dir: 1, bat, bats: bat ? 0 : 1 });
      return forecast(state).firstThreat(cell(state, 7, 5));
    };
    const reach = 3 - ENEMY.reach;
    expect(due(false)).toBe(Math.floor((reach * TICK_RATE) / ENEMY.vampire.chaseSpeed));
    expect(due(true)).toBe(Math.floor((reach * TICK_RATE) / ENEMY.vampire.batChaseSpeed));
  });
});
