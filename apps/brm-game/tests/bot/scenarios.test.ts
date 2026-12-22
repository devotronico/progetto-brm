/**
 * Hand-built situations every CPU difficulty must handle. Each one stages a
 * small field with the helpers of the rule tests, lets bot 0 drive (the other
 * seat stands still unless said otherwise) and checks the outcome through the
 * simulation's own events.
 */
import { describe, expect, it } from 'vitest';
import type { BotDifficulty } from '../../src/contracts';
import { createBot } from '../../src/sim/bot';
import { ENEMY, SIM } from '../../src/config';
import { inMineCircle, ringOf, stepGame } from '../../src/sim/game';
import { CELL, NO_OWNER, type BombState, type GameEvent, type GameState, type PlayerInput } from '../../src/sim/types';
import { dropPickup, FIELD, newGame, player, setCell, setCrate, stageCharge, teleport } from '../sim/helpers';

const DIFFICULTIES: readonly BotDifficulty[] = ['easy', 'normal', 'hard'];

/** Runs `ticks` ticks with bot 0 at the wheel; returns every event. Stops early once the round is over. */
function drive(state: GameState, difficulty: BotDifficulty, ticks: number, seed = 7): GameEvent[] {
  const bot = createBot(0, difficulty, seed);
  const log: GameEvent[] = [];
  const inputs: (PlayerInput | null)[] = state.players.map(() => null);
  for (let i = 0; i < ticks && state.phase !== 'over'; i++) {
    inputs[0] = bot.update(state);
    log.push(...stepGame(state, inputs));
  }
  return log;
}

/** A charge already on the field long enough for every difficulty to have noticed it. */
function oldCharge(state: GameState, owner: number, cx: number, cy: number, timer: number, range = 2): void {
  const charge = stageCharge(state, owner, cx, cy, { timer, range });
  charge.placedTick = state.tick - 200;
}

/** A robot's mine on (cx, cy), left long enough ago for every difficulty to have noticed it. */
function oldMine(state: GameState, cx: number, cy: number): BombState {
  const mine: BombState = {
    id: state.nextId++,
    owner: NO_OWNER,
    x: cx,
    y: cy,
    slideDir: null,
    timer: SIM.bombFuseTicks,
    fuseTicks: SIM.bombFuseTicks,
    placedTick: state.tick - 200,
    range: SIM.maxRange,
    pierce: false,
    passThrough: [],
    mine: true,
    firecracker: false,
  };
  state.bombs.push(mine);
  return mine;
}

function chargesLaidBy(log: readonly GameEvent[], who: number): number {
  return log.filter((e) => e.type === 'bombPlaced' && e.owner === who).length;
}

describe.each(DIFFICULTIES)('a %s bot', (difficulty) => {
  it('walks off its own lit charge before it goes off', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 5, 5);
    const charge = stageCharge(state, 0, 5, 5, { timer: 100 });
    charge.passThrough.push(0);
    const log = drive(state, difficulty, 140);
    expect(log.some((e) => e.type === 'explosion' && e.bombId === charge.id)).toBe(true);
    expect(player(state, 0).alive).toBe(true);
  });

  it('lays no charge in a dead end it could not get out of', () => {
    // Bot 0 shut in (1,1)-(2,1) behind a crate: a charge there would reach both cells.
    const state = newGame(FIELD, { players: 2 });
    setCell(state, 1, 2, CELL.Wall);
    setCell(state, 2, 2, CELL.Wall);
    setCrate(state, 3, 1);
    const log = drive(state, difficulty, 600);
    expect(chargesLaidBy(log, 0)).toBe(0);
    expect(player(state, 0).alive).toBe(true);
  });

  it('waits for a blast to pass instead of walking into it', () => {
    // The pickup lies beyond column 4, which a charge is about to sweep.
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 2, 1);
    dropPickup(state, 'bomb', 6, 1);
    oldCharge(state, 1, 4, 3, 40);
    const log = drive(state, difficulty, 400);
    expect(player(state, 0).alive).toBe(true);
    expect(log.some((e) => e.type === 'pickupCollected' && e.player === 0)).toBe(true);
  });

  it('moves inwards when the outer ring is about to fall', () => {
    const state = newGame(FIELD, { players: 2, roundSeconds: 1 });
    teleport(state, 1, 6, 5);
    // Ring 0 is announced at tick roundTicks and falls 180 ticks later.
    const fallsAt = state.roundTicks + 180;
    drive(state, difficulty, fallsAt - 1);
    const me = player(state, 0);
    expect(ringOf(state.cols, state.rows, Math.round(me.x), Math.round(me.y))).toBeGreaterThan(0);
    drive(state, difficulty, 30);
    expect(player(state, 0).alive).toBe(true);
  });

  it('collects a pickup within reach', () => {
    const state = newGame(FIELD, { players: 2 });
    dropPickup(state, 'range', 5, 1);
    const log = drive(state, difficulty, 300);
    expect(log.some((e) => e.type === 'pickupCollected' && e.player === 0)).toBe(true);
  });

  it('does not kick a charge along its own way out', () => {
    // A lit charge to the west chains into a resting one to the east; with kick, a push
    // eastwards would send that one sliding down the row the bot is standing in.
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 2, 3);
    player(state, 0).kick = true;
    oldCharge(state, 1, 1, 3, 50);
    oldCharge(state, 1, 3, 3, 144);
    const log = drive(state, difficulty, 120);
    expect(log.some((e) => e.type === 'bombKicked' && e.by === 0)).toBe(false);
    expect(player(state, 0).alive).toBe(true);
  });
});

describe.each(DIFFICULTIES)('a %s bot among zombies', (difficulty) => {
  const zombie = (cx: number, cy: number) => ({ cx, cy, kind: 'zombie' as const });

  it('gets away from a zombie coming for it', () => {
    const state = newGame({ ...FIELD, enemies: [zombie(9, 5)] }, { players: 2 });
    teleport(state, 0, 6, 5);
    teleport(state, 1, 11, 9);
    state.enemies[0]!.dir = 3;
    const log = drive(state, difficulty, 240);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });

  it('does not walk into acid', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 3, 5);
    teleport(state, 1, 11, 9);
    dropPickup(state, 'bomb', 7, 5);
    for (let cy = 1; cy <= 9; cy++) state.acid.push({ cx: 5, cy, timer: 300 });
    const log = drive(state, difficulty, 240);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
    expect(Math.round(player(state, 0).x)).toBeLessThan(5);
  });

  it('gets away from a player turned zombie', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 5, 5);
    teleport(state, 1, 8, 5);
    player(state, 1).zombieTicks = 400;
    const bot1 = createBot(1, difficulty, 11);
    const bot0 = createBot(0, difficulty, 7);
    const log: GameEvent[] = [];
    for (let i = 0; i < 300 && state.phase !== 'over'; i++) {
      log.push(...stepGame(state, [bot0.update(state), bot1.update(state)]));
    }
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });

  it('turned zombie, it lays no charges and goes for the others', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 2, 1);
    teleport(state, 1, 9, 9);
    player(state, 0).zombieTicks = 600;
    const start = Math.abs(2 - 9) + Math.abs(1 - 9);
    const log = drive(state, difficulty, 240);
    expect(chargesLaidBy(log, 0)).toBe(0);
    const me = player(state, 0);
    const near =
      log.some((e) => e.type === 'playerDied' && e.player === 1) || Math.abs(me.x - 9) + Math.abs(me.y - 9) < start / 2;
    expect(near).toBe(true);
  });

  it('turned zombie, it goes for a pickup to be itself again', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 2, 5);
    teleport(state, 1, 11, 9);
    player(state, 0).zombieTicks = 400;
    dropPickup(state, 'speed', 8, 3);
    const log = drive(state, difficulty, 300);
    expect(log.some((e) => e.type === 'playerCured' && e.player === 0)).toBe(true);
    expect(player(state, 0).alive).toBe(true);
  });

  it('turned zombie, it goes for a zombie to be cured by its touch, and gets away', () => {
    const state = newGame({ ...FIELD, enemies: [zombie(9, 5)] }, { players: 2 });
    teleport(state, 0, 3, 5);
    teleport(state, 1, 11, 1);
    player(state, 0).zombieTicks = 400;
    state.enemies[0]!.dir = 2;
    const log = drive(state, difficulty, 360);
    expect(log.some((e) => e.type === 'playerCured' && e.player === 0)).toBe(true);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });

  it('keeps off the floor around a puddle about to spread', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 4, 5);
    teleport(state, 1, 11, 9);
    state.acid.push({ cx: 5, cy: 5, timer: 30 });
    const log = drive(state, difficulty, 120);
    expect(log.some((e) => e.type === 'acidSpread')).toBe(true);
    expect(log.filter((e) => e.type === 'playerZombified')).toEqual([]);
  });

  it('gets away from a mummy coming for it', () => {
    const state = newGame({ ...FIELD, enemies: [{ cx: 9, cy: 5, kind: 'mummy' }] }, { players: 2 });
    teleport(state, 0, 6, 5);
    teleport(state, 1, 11, 9);
    state.enemies[0]!.dir = 3;
    const log = drive(state, difficulty, 300);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });

  it('does not walk onto spikes', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 3, 5);
    teleport(state, 1, 11, 9);
    dropPickup(state, 'bomb', 7, 5);
    for (let cy = 1; cy <= 9; cy++) state.spikes.push({ cx: 5, cy });
    const log = drive(state, difficulty, 400);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
    expect(Math.round(player(state, 0).x)).toBeLessThan(5);
  });

  it('does not waste a charge on a mummy that can still raise its pyramid', () => {
    const state = newGame({ ...FIELD, enemies: [{ cx: 6, cy: 5, kind: 'mummy' }] }, { players: 2 });
    teleport(state, 0, 4, 5);
    teleport(state, 1, 11, 9);
    const m = state.enemies[0]!;
    m.dir = 1;
    const log = drive(state, difficulty, 40);
    expect(m.powerTicks).toBe(0);
    expect(chargesLaidBy(log, 0)).toBe(0);
  });

  it('gets out of the line of an alien taking aim at it', () => {
    const state = newGame({ ...FIELD, enemies: [{ cx: 9, cy: 5, kind: 'alien' }] }, { players: 2 });
    teleport(state, 0, 5, 5);
    teleport(state, 1, 11, 9);
    state.enemies[0]!.dir = 3;
    const log = drive(state, difficulty, 300);
    expect(log.some((e) => e.type === 'alienAiming')).toBe(true);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });

  it('gets out of the lane of a snowman winding up, and is never frozen', () => {
    const state = newGame({ ...FIELD, enemies: [{ cx: 9, cy: 5, kind: 'snowman' }] }, { players: 2 });
    teleport(state, 0, 4, 5);
    teleport(state, 1, 11, 9).invulnTicks = 1_000_000;
    state.enemies[0]!.dir = 3;
    const log = drive(state, difficulty, 3000);
    expect(log.some((e) => e.type === 'snowmanAiming')).toBe(true);
    expect(log.filter((e) => e.type === 'playerFrozen' || e.type === 'playerDied')).toEqual([]);
  });

  it('does not walk onto ice', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 3, 5);
    teleport(state, 1, 11, 9);
    dropPickup(state, 'bomb', 7, 5);
    for (let cy = 1; cy <= 9; cy++) state.ice.push({ cx: 5, cy });
    const log = drive(state, difficulty, 400);
    expect(log.filter((e) => e.type === 'playerSlipped' && e.player === 0)).toEqual([]);
    expect(Math.round(player(state, 0).x)).toBeLessThan(5);
  });

  it('gets away from the mound of a mole before it comes out', () => {
    const state = newGame({ ...FIELD, enemies: [{ cx: 9, cy: 5, kind: 'mole' }] }, { players: 2 });
    teleport(state, 0, 4, 5);
    teleport(state, 1, 11, 9).invulnTicks = 1_000_000;
    const log = drive(state, difficulty, 3000);
    expect(log.some((e) => e.type === 'moleMound')).toBe(true);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });

  it('does not walk into a hole', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 3, 5);
    teleport(state, 1, 11, 9);
    dropPickup(state, 'bomb', 7, 5);
    for (let cy = 1; cy <= 9; cy++) state.holes.push({ cx: 5, cy, timer: ENEMY.holeTicks });
    const log = drive(state, difficulty, 400);
    expect(log.filter((e) => e.type === 'playerDied')).toEqual([]);
    expect(Math.round(player(state, 0).x)).toBeLessThan(5);
  });

  it('does not waste a charge on a mole that can dig itself in', () => {
    const state = newGame({ ...FIELD, enemies: [{ cx: 6, cy: 5, kind: 'mole' }] }, { players: 2 });
    teleport(state, 0, 4, 5);
    teleport(state, 1, 11, 9);
    Object.assign(state.enemies[0]!, { dir: 1, powerTicks: 60 });
    expect(chargesLaidBy(drive(state, difficulty, 40), 0)).toBe(0);
  });

  it('does not walk into a portal', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 3, 5);
    teleport(state, 1, 11, 9);
    dropPickup(state, 'bomb', 7, 5);
    for (let cy = 1; cy <= 9; cy++) state.portals.push({ cx: 5, cy });
    const log = drive(state, difficulty, 400);
    expect(log.filter((e) => e.type === 'playerTeleported' && e.player === 0)).toEqual([]);
    expect(Math.round(player(state, 0).x)).toBeLessThan(5);
  });

  it('does not waste a charge on an alien that can still teleport away', () => {
    const state = newGame({ ...FIELD, enemies: [{ cx: 6, cy: 5, kind: 'alien' }] }, { players: 2 });
    teleport(state, 0, 4, 5);
    teleport(state, 1, 11, 9);
    // Heading away from the bot: it does not see it.
    const a = state.enemies[0]!;
    a.dir = 1;
    const log = drive(state, difficulty, 40);
    expect(a.powerTicks).toBe(0);
    expect(chargesLaidBy(log, 0)).toBe(0);
  });

  it('gets out of the lane of a robot about to fire at it', () => {
    const state = newGame({ ...FIELD, enemies: [{ cx: 10, cy: 5, kind: 'robot' }] }, { players: 2 });
    teleport(state, 0, 5, 5);
    teleport(state, 1, 11, 9);
    state.enemies[0]!.dir = 3;
    state.enemies[0]!.reloadTicks = 20;
    const log = drive(state, difficulty, 600);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });

  it('gets out of the way of a missile already flying at it', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 4, 5);
    teleport(state, 1, 11, 9);
    state.missiles.push({ id: state.nextId++, x: 11, y: 5, dir: 3 });
    const log = drive(state, difficulty, 200);
    expect(log.some((e) => e.type === 'explosion')).toBe(true);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });

  it('keeps out of the circle of a robot s mine on its way to a pickup', () => {
    const state = newGame(FIELD, { players: 2 });
    teleport(state, 0, 3, 5);
    teleport(state, 1, 11, 9);
    const mine = oldMine(state, 6, 5);
    dropPickup(state, 'bomb', 9, 5);
    const bot = createBot(0, difficulty, 7);
    const log: GameEvent[] = [];
    let entered = false;
    for (let i = 0; i < 400; i++) {
      log.push(...stepGame(state, [bot.update(state), null]));
      const me = player(state, 0);
      if (state.bombs.includes(mine) && inMineCircle(mine, me.x, me.y)) entered = true;
    }
    expect(entered).toBe(false);
    expect(log.some((e) => e.type === 'explosion' && e.bombId === mine.id)).toBe(false);
    expect(log.some((e) => e.type === 'pickupCollected' && e.player === 0)).toBe(true);
    expect(player(state, 0).alive).toBe(true);
  });

  it('gets away from a slime coming its way', () => {
    const state = newGame({ ...FIELD, enemies: [{ cx: 8, cy: 5, kind: 'slime' }] }, { players: 2 });
    teleport(state, 0, 6, 5);
    teleport(state, 1, 11, 9);
    state.enemies[0]!.dir = 3;
    const log = drive(state, difficulty, 300);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });

  it('counts on slime slowing it down: no charge it could only outrun on clean floor', () => {
    // A corridor along row 5, open only at its right end; a long blast fills it.
    const state = newGame(FIELD, { players: 2 });
    for (let cx = 1; cx <= 10; cx++) {
      setCell(state, cx, 4, CELL.Wall);
      setCell(state, cx, 6, CELL.Wall);
    }
    setCrate(state, 1, 5);
    teleport(state, 0, 4, 5);
    teleport(state, 1, 11, 9);
    player(state, 0).range = 9;
    for (let cx = 2; cx <= 11; cx++) state.goo.push({ cx, cy: 5, timer: ENEMY.gooRiseTicks });
    const log = drive(state, difficulty, 480);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });

  it('lays a charge in the way of a zombie close by, then gets clear', () => {
    // Nothing else is worth a charge here: no crate, the rival far away.
    const state = newGame({ ...FIELD, enemies: [zombie(7, 5)] }, { players: 2 });
    teleport(state, 0, 5, 5);
    teleport(state, 1, 11, 9);
    state.enemies[0]!.dir = 3;
    const log = drive(state, difficulty, 240);
    expect(chargesLaidBy(log, 0)).toBeGreaterThan(0);
    expect(log.filter((e) => e.type === 'playerDied' && e.player === 0)).toEqual([]);
  });
});
