/**
 * RULES · PICKUPS: collection, every effect with its cap, and the tie-break
 * (see the header of src/sim/types.ts).
 */
import { describe, expect, it } from 'vitest';
import { PICKUP_KINDS, SIM, type PickupKind } from '../../src/config';
import { DIR, type PlayerState } from '../../src/sim/types';
import {
  BOMB,
  OPEN,
  dropPickup,
  eventsOf,
  go,
  newGame,
  only,
  player,
  run,
  stageFlame,
  step,
  teleport,
  theEvent,
  ticksToCover,
  walkStep,
} from './helpers';

describe('pickups · collection', () => {
  it('a player collects the pickup of the cell it is on, on the tick it steps onto that cell', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 3);
    const pickup = dropPickup(s, 'range', 4, 3);
    // It is on (4,3) once it has covered half a tile.
    const entering = ticksToCover(0.5, walkStep());

    expect(run(s, entering - 1, only(0, go(DIR.Right)))).toEqual([]);
    expect(s.pickups).toEqual([pickup]);
    expect(p.range).toBe(SIM.startRange);

    const events = step(s, only(0, go(DIR.Right)));
    expect(events).toEqual([
      { type: 'pickupCollected', tick: entering, pickupId: pickup.id, kind: 'range', player: 0, cx: 4, cy: 3 },
    ]);
    expect(s.pickups).toEqual([]);
    expect(p.range).toBe(SIM.startRange + 1);
  });

  it('the rounded position decides between two cells', () => {
    const s = newGame(OPEN);
    teleport(s, 0, 3.4, 3);
    teleport(s, 1, 4, 3.6);
    const right = dropPickup(s, 'bomb', 4, 3);
    const below = dropPickup(s, 'speed', 4, 4);
    const events = step(s);
    // Player 0 is still on (3,3); player 1 is on (4,4).
    expect(eventsOf(events, 'pickupCollected')).toMatchObject([{ pickupId: below.id, player: 1, cx: 4, cy: 4 }]);
    expect(s.pickups).toEqual([right]);
  });

  it('two players on two different pickups both collect on the same tick', () => {
    const s = newGame(OPEN);
    const a = teleport(s, 0, 2, 3);
    const b = teleport(s, 1, 6, 3);
    dropPickup(s, 'kick', 2, 3);
    dropPickup(s, 'pierce', 6, 3);
    const events = step(s);
    expect(
      eventsOf(events, 'pickupCollected')
        .map((e) => [e.player, e.kind])
        .sort(),
    ).toEqual([
      [0, 'kick'],
      [1, 'pierce'],
    ]);
    expect([a.kick, a.pierce, b.kick, b.pierce]).toEqual([true, false, false, true]);
    expect(s.pickups).toEqual([]);
  });

  it('a dead player collects nothing', () => {
    const s = newGame(OPEN, { players: 3 });
    const victim = teleport(s, 2, 4, 3);
    stageFlame(s, 4, 3, 0);
    step(s);
    expect(victim.alive).toBe(false);
    step(s);

    const pickup = dropPickup(s, 'bomb', 4, 3);
    expect(run(s, 10)).toEqual([]);
    expect(s.pickups).toEqual([pickup]);
    expect(victim.maxBombs).toBe(SIM.startBombs);
  });

  it('a pickup stays on the floor until somebody takes it', () => {
    const s = newGame(OPEN);
    const pickup = dropPickup(s, 'shield', 4, 3);
    expect(run(s, 600)).toEqual([]);
    expect(s.pickups).toEqual([pickup]);
  });
});

describe('pickups · effects', () => {
  const effects: Record<PickupKind, (before: PlayerState) => Partial<PlayerState>> = {
    bomb: (before) => ({ maxBombs: before.maxBombs + 1 }),
    range: (before) => ({ range: before.range + 1 }),
    speed: (before) => ({ speedLevel: before.speedLevel + 1 }),
    kick: () => ({ kick: true }),
    pierce: () => ({ pierce: true }),
    shield: () => ({ shield: true }),
  };

  for (const kind of PICKUP_KINDS) {
    it(`"${kind}" changes exactly the stat it stands for`, () => {
      const s = newGame(OPEN);
      const p = teleport(s, 0, 4, 3);
      const before = { ...p };
      const pickup = dropPickup(s, kind, 4, 3);
      const events = step(s);
      expect(theEvent(events, 'pickupCollected')).toMatchObject({ pickupId: pickup.id, kind, player: 0 });
      expect(p).toEqual({ ...before, ...effects[kind](before) });
      expect(player(s, 1)).toMatchObject({
        maxBombs: SIM.startBombs,
        range: SIM.startRange,
        speedLevel: 0,
        kick: false,
        pierce: false,
        shield: false,
      });
    });
  }

  const capped: { kind: PickupKind; start: number; max: number; read: (p: PlayerState) => number }[] = [
    { kind: 'bomb', start: SIM.startBombs, max: SIM.maxBombs, read: (p) => p.maxBombs },
    { kind: 'range', start: SIM.startRange, max: SIM.maxRange, read: (p) => p.range },
    { kind: 'speed', start: 0, max: SIM.maxSpeedLevel, read: (p) => p.speedLevel },
  ];
  for (const { kind, start, max, read } of capped) {
    it(`"${kind}" adds one per pickup and stops at its cap (${max})`, () => {
      const s = newGame(OPEN);
      const p = teleport(s, 0, 4, 3);
      expect(read(p)).toBe(start);
      for (let taken = 1; taken <= max - start + 2; taken++) {
        dropPickup(s, kind, 4, 3);
        // Past the cap the pickup is still taken off the floor.
        expect(eventsOf(step(s), 'pickupCollected')).toHaveLength(1);
        expect(read(p)).toBe(Math.min(max, start + taken));
        expect(s.pickups).toEqual([]);
      }
      expect(read(p)).toBe(max);
    });
  }

  for (const kind of ['kick', 'pierce', 'shield'] as const) {
    it(`a second "${kind}" keeps the flag on`, () => {
      const s = newGame(OPEN);
      const p = teleport(s, 0, 4, 3);
      for (let i = 0; i < 2; i++) {
        dropPickup(s, kind, 4, 3);
        expect(eventsOf(step(s), 'pickupCollected')).toHaveLength(1);
        expect(p[kind]).toBe(true);
      }
      expect(s.pickups).toEqual([]);
    });
  }

  it('a speed pickup makes the player faster from the next tick on', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 3);
    dropPickup(s, 'speed', 3, 3);
    // Movement comes before collection: this tick is still walked at level 0.
    step(s, only(0, go(DIR.Right)));
    expect(p.speedLevel).toBe(1);
    expect(p.x).toBeCloseTo(3 + walkStep(0), 9);
    step(s, only(0, go(DIR.Right)));
    expect(p.x).toBeCloseTo(3 + walkStep(0) + walkStep(1), 9);
  });

  it('range and pierce pickups only affect the charges placed afterwards', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 3);
    p.maxBombs = 2;
    step(s, only(0, BOMB));
    teleport(s, 0, 5, 3);
    dropPickup(s, 'range', 5, 3);
    step(s);
    dropPickup(s, 'pierce', 5, 3);
    step(s);
    step(s, only(0, BOMB));
    expect(s.bombs.map((b) => [b.x, b.range, b.pierce])).toEqual([
      [3, SIM.startRange, false],
      [5, SIM.startRange + 1, true],
    ]);
  });

  it('a bomb pickup allows one more charge on the field at once', () => {
    const s = newGame(OPEN);
    const p = teleport(s, 0, 3, 3);
    dropPickup(s, 'bomb', 3, 3);
    step(s, only(0, BOMB));
    expect(p.maxBombs).toBe(SIM.startBombs + 1);
    for (let i = 1; i <= SIM.startBombs + 1; i++) {
      teleport(s, 0, 3 + i, 3);
      step(s, only(0, BOMB));
    }
    expect(s.bombs).toHaveLength(SIM.startBombs + 1);
    expect(p.activeBombs).toBe(SIM.startBombs + 1);
  });
});

describe('pickups · tie-break', () => {
  for (const count of [2, 3, 4]) {
    it(`with all ${count} players on the pickup, player tick % ${count} takes it`, () => {
      const s = newGame(OPEN, { players: count });
      for (let i = 0; i < count; i++) teleport(s, i, 4, 3);
      for (let round = 0; round < 2 * count + 1; round++) {
        dropPickup(s, 'kick', 4, 3);
        const collected = eventsOf(step(s), 'pickupCollected');
        expect(collected.map((e) => e.player)).toEqual([s.tick % count]);
        expect(s.pickups).toEqual([]);
      }
    });
  }

  it('starting from tick % players.length, the first index that stands on the pickup wins', () => {
    const s = newGame(OPEN, { players: 4 });
    teleport(s, 1, 4, 3);
    teleport(s, 3, 4, 3);
    const winners: number[] = [];
    for (let round = 0; round < 8; round++) {
      dropPickup(s, 'kick', 4, 3);
      winners.push(theEvent(step(s), 'pickupCollected').player);
    }
    // Ticks 1..8 start the search at index 1, 2, 3, 0, 1, 2, 3, 0; only players 1 and 3 are there.
    expect(winners).toEqual([1, 3, 3, 1, 1, 3, 3, 1]);
  });

  it('only the winner gets the effect', () => {
    const s = newGame(OPEN, { players: 3 });
    for (let i = 0; i < 3; i++) teleport(s, i, 4, 3);
    dropPickup(s, 'range', 4, 3);
    step(s);
    // Tick 1 with three players: the search starts at index 1.
    expect(s.players.map((p) => p.range)).toEqual([SIM.startRange, SIM.startRange + 1, SIM.startRange]);
  });

  it('dead players on the cell are skipped', () => {
    const s = newGame(OPEN, { players: 3 });
    teleport(s, 1, 4, 3);
    stageFlame(s, 4, 3, 0);
    step(s);
    expect(player(s, 1).alive).toBe(false);
    teleport(s, 0, 4, 3);
    teleport(s, 2, 4, 3);
    step(s);
    expect(s.flames).toEqual([]);

    const winners: number[] = [];
    for (let round = 0; round < 6; round++) {
      dropPickup(s, 'kick', 4, 3);
      winners.push(theEvent(step(s), 'pickupCollected').player);
    }
    // Ticks 3..8 start the search at index 0, 1, 2, 0, 1, 2; player 1 is dead.
    expect(winners).toEqual([0, 2, 2, 0, 2, 2]);
  });
});
