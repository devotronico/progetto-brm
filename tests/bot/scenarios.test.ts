/**
 * Hand-built situations every CPU difficulty must handle. Each one stages a
 * small field with the helpers of the rule tests, lets bot 0 drive (the other
 * seat stands still unless said otherwise) and checks the outcome through the
 * simulation's own events.
 */
import { describe, expect, it } from 'vitest';
import type { BotDifficulty } from '../../src/contracts';
import { createBot } from '../../src/sim/bot';
import { ringOf, stepGame } from '../../src/sim/game';
import { CELL, type GameEvent, type GameState, type PlayerInput } from '../../src/sim/types';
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
