/**
 * RULES · DAMAGE: cell-based hits, shield and invulnerability, kill accounting
 * (see the header of src/sim/types.ts).
 */
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/config';
import { DIR } from '../../src/sim/types';
import {
  BOMB,
  FIELD,
  eventsOf,
  flameAt,
  go,
  newGame,
  only,
  player,
  run,
  stageCharge,
  stageFlame,
  step,
  teleport,
  theEvent,
  ticksToCover,
  walkStep,
} from './helpers';

describe('damage · who is hit', () => {
  it('the cell a player is on (rounded position) decides, not how close it is', () => {
    const s = newGame(FIELD, { players: 4 });
    // Range 2 from (6,5): the blast ends on (8,5) to the right and on (6,7) downwards.
    const inside = teleport(s, 1, 8.4, 5);
    const outside = teleport(s, 2, 8.6, 5);
    // Half-way between two cells Math.round picks the higher one: (6,8), outside the blast.
    const midway = teleport(s, 3, 6, 7.5);
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });

    const events = step(s);
    expect(eventsOf(events, 'playerDied').map((e) => e.player)).toEqual([1]);
    expect([inside.alive, outside.alive, midway.alive]).toEqual([false, true, true]);
    expect([inside.x, inside.y]).toEqual([8.4, 5]);
  });

  it('half-way into a burning cell counts as being on it', () => {
    const s = newGame(FIELD, { players: 3 });
    const up = teleport(s, 1, 6, 2.5);
    const left = teleport(s, 2, 3.5, 5);
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });
    step(s);
    // (6, 2.5) is on (6,3), inside the blast; (3.5, 5) is on (4,5), inside as well.
    expect([up.alive, left.alive]).toEqual([false, false]);
  });

  it('players do not stop the blast: everybody in its path is hit', () => {
    const s = newGame(FIELD, { players: 4 });
    const near = teleport(s, 1, 7, 5);
    const far = teleport(s, 2, 8, 5);
    const beyond = teleport(s, 3, 9, 5);
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });
    const events = step(s);
    expect(theEvent(events, 'explosion').reach[DIR.Right]).toBe(2);
    expect([near.alive, far.alive, beyond.alive]).toEqual([false, false, true]);
    expect(flameAt(s, 8, 5)).toBeDefined();
  });

  it('walking into a flame kills on the tick the player steps onto the burning cell', () => {
    const s = newGame(FIELD, { players: 3 });
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });
    step(s);
    const lit = s.tick;
    const p = teleport(s, 2, 9, 5);
    const log = run(s, SIM.flameTicks - 1, only(2, go(DIR.Left)));
    // It is on (8,5) once it has covered half a tile.
    const entering = ticksToCover(0.5, walkStep());
    expect(theEvent(log, 'playerDied')).toMatchObject({ tick: lit + entering, player: 2, killedBy: 0 });
    expect(p.x).toBeCloseTo(9 - entering * walkStep(), 9);
  });

  it('a dead player is not hit again', () => {
    const s = newGame(FIELD, { players: 4 });
    const victim = teleport(s, 2, 7, 5);
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });
    stageCharge(s, 1, 7, 4, { range: 2, timer: 3 });
    const log = run(s, 10);
    expect(eventsOf(log, 'explosion').map((e) => e.tick)).toEqual([1, 3]);
    expect(eventsOf(log, 'playerDied')).toHaveLength(1);
    expect(victim).toMatchObject({ alive: false, deathTick: 1, killedBy: 0 });
    expect([player(s, 0).kills, player(s, 1).kills]).toEqual([1, 0]);
  });
});

describe('damage · shield and invulnerability', () => {
  it('a shield absorbs the hit: it is consumed and the player is invulnerable for shieldInvulnTicks', () => {
    const s = newGame(FIELD);
    const p = teleport(s, 1, 7, 5);
    p.shield = true;
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });

    const events = step(s);
    expect(eventsOf(events, 'shieldBroken')).toEqual([{ type: 'shieldBroken', tick: 1, player: 1 }]);
    expect(eventsOf(events, 'playerDied')).toEqual([]);
    expect(p).toMatchObject({ alive: true, shield: false, invulnTicks: SIM.shieldInvulnTicks });
    expect(player(s, 0).kills).toBe(0);

    // Standing in the same fire until it burns out costs nothing more.
    const log = run(s, SIM.flameTicks);
    expect(log).toEqual([]);
    expect(s.flames).toEqual([]);
    expect(p).toMatchObject({ alive: true, invulnTicks: SIM.shieldInvulnTicks - SIM.flameTicks });
  });

  it('the invulnerability ends exactly shieldInvulnTicks ticks after the hit', () => {
    const s = newGame(FIELD);
    const p = teleport(s, 1, 7, 5);
    p.shield = true;
    // A fire that keeps burning under the player for the whole window and a little longer.
    stageFlame(s, 7, 5, 0, SIM.shieldInvulnTicks + 10);

    expect(step(s).map((e) => e.type)).toEqual(['shieldBroken']);
    const hit = s.tick;
    for (let k = 1; k < SIM.shieldInvulnTicks; k++) {
      expect(step(s)).toEqual([]);
      // State after tick hit + k.
      expect(p.invulnTicks).toBe(SIM.shieldInvulnTicks - k);
    }
    expect(p.alive).toBe(true);

    const events = step(s);
    expect(theEvent(events, 'playerDied')).toMatchObject({
      tick: hit + SIM.shieldInvulnTicks,
      player: 1,
      cause: 'blast',
      killedBy: 0,
    });
    expect(p).toMatchObject({ alive: false, invulnTicks: 0 });
  });

  it('while invulnerable a player loses neither its life nor a new shield', () => {
    const s = newGame(FIELD);
    const p = teleport(s, 1, 7, 5);
    p.invulnTicks = 10;
    p.shield = true;
    stageFlame(s, 7, 5, 0, 40);

    // The timer ticks down at the start of every tick: nine protected ticks, then it reads 0.
    expect(run(s, 9)).toEqual([]);
    expect(p).toMatchObject({ alive: true, shield: true, invulnTicks: 1 });

    expect(step(s).map((e) => e.type)).toEqual(['shieldBroken']);
    expect(p).toMatchObject({ alive: true, shield: false, invulnTicks: SIM.shieldInvulnTicks });
  });

  it('the invulnerability timer runs down to zero and stays there', () => {
    const s = newGame(FIELD);
    const p = player(s, 1);
    p.invulnTicks = 3;
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) {
      step(s);
      seen.push(p.invulnTicks);
    }
    expect(seen).toEqual([2, 1, 0, 0, 0]);
  });

  it('a shield also absorbs the blast of its own charge', () => {
    const s = newGame(FIELD);
    const p = teleport(s, 0, 6, 5);
    p.shield = true;
    step(s, only(0, BOMB));
    const log = run(s, SIM.bombFuseTicks);
    expect(log.map((e) => e.type)).toEqual(['explosion', 'shieldBroken']);
    expect(p).toMatchObject({ alive: true, shield: false, kills: 0, killedBy: null });
  });
});

describe('damage · kills', () => {
  it('credits the owner of the flame with every other player it kills', () => {
    const s = newGame(FIELD, { players: 4 });
    const a = teleport(s, 1, 7, 5);
    const b = teleport(s, 2, 6, 7);
    stageCharge(s, 3, 6, 5, { range: 2, timer: 1 });

    const died = eventsOf(step(s), 'playerDied');
    expect(died).toHaveLength(2);
    expect(died).toEqual(
      expect.arrayContaining([
        { type: 'playerDied', tick: 1, player: 1, cause: 'blast', killedBy: 3, x: 7, y: 5 },
        { type: 'playerDied', tick: 1, player: 2, cause: 'blast', killedBy: 3, x: 6, y: 7 },
      ]),
    );
    expect(a).toMatchObject({ alive: false, deathTick: 1, deathCause: 'blast', killedBy: 3, moving: false });
    expect(b).toMatchObject({ alive: false, deathTick: 1, deathCause: 'blast', killedBy: 3, moving: false });
    expect(s.players.map((p) => p.kills)).toEqual([0, 0, 0, 2]);
    expect(player(s, 3)).toMatchObject({ alive: true, deathTick: -1, deathCause: null, killedBy: null });
  });

  it('a self-kill is recorded but does not count as a kill', () => {
    const s = newGame(FIELD, { players: 3 });
    const p = teleport(s, 0, 6, 5);
    step(s, only(0, BOMB));
    const log = run(s, SIM.bombFuseTicks);
    const tick = 1 + SIM.bombFuseTicks;
    expect(theEvent(log, 'playerDied')).toEqual({
      type: 'playerDied',
      tick,
      player: 0,
      cause: 'blast',
      killedBy: 0,
      x: 6,
      y: 5,
    });
    expect(p).toMatchObject({ alive: false, deathTick: tick, deathCause: 'blast', killedBy: 0, kills: 0 });
    expect(s.players.map((q) => q.kills)).toEqual([0, 0, 0]);
  });

  it('two players caught by the same blast die on the same tick: one kill for the owner and nobody wins', () => {
    const s = newGame(FIELD);
    const owner = teleport(s, 0, 6, 5);
    const other = teleport(s, 1, 8, 5);
    stageCharge(s, 0, 6, 5, { range: 2, timer: 1 });

    const events = step(s);
    expect(
      eventsOf(events, 'playerDied')
        .map((e) => e.player)
        .sort(),
    ).toEqual([0, 1]);
    expect([owner.alive, other.alive]).toEqual([false, false]);
    expect([owner.deathTick, other.deathTick]).toEqual([1, 1]);
    expect([owner.killedBy, other.killedBy]).toEqual([0, 0]);
    expect([owner.kills, other.kills]).toEqual([1, 0]);

    expect(s.phase).toBe('ending');
    run(s, SIM.roundEndTicks);
    expect(s.phase).toBe('over');
    expect(s.winner).toBeNull();
  });

  it('two players killing each other on the same tick both score', () => {
    const s = newGame(FIELD);
    // Two range-1 blasts that do not touch; each player stands in the other one's.
    const a = teleport(s, 0, 4, 5);
    const b = teleport(s, 1, 8, 3);
    stageCharge(s, 0, 8, 4, { range: 1, timer: 1 });
    stageCharge(s, 1, 4, 4, { range: 1, timer: 1 });

    const events = step(s);
    expect(eventsOf(events, 'playerDied')).toHaveLength(2);
    expect([a.killedBy, b.killedBy]).toEqual([1, 0]);
    expect([a.kills, b.kills]).toEqual([1, 1]);
    expect([a.deathTick, b.deathTick]).toEqual([1, 1]);
  });

  it('a dead player still scores with the charges it left behind', () => {
    const s = newGame(FIELD, { players: 4 });
    const owner = teleport(s, 1, 2, 8);
    stageCharge(s, 1, 6, 5, { range: 2, timer: 20 });
    stageFlame(s, 2, 8, 0);
    step(s);
    expect(owner.alive).toBe(false);
    expect(player(s, 0).kills).toBe(1);

    const victim = teleport(s, 2, 6, 6);
    run(s, 19);
    expect(victim).toMatchObject({ alive: false, killedBy: 1, deathTick: 20 });
    expect(owner.kills).toBe(1);
  });
});
