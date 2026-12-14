import { describe, expect, it } from 'vitest';
import type { BotController, BotDifficulty, DeviceId, InputManager, Participant } from '../../src/contracts';
import { ARENAS } from '../../src/sim/arenas';
import { createBot } from '../../src/sim/bot';
import { createGame, hashState } from '../../src/sim/game';
import { DIR, NO_INPUT, type GameState, type PlayerInput } from '../../src/sim/types';
import { createDrivers, stepRound, type BotFactory } from '../../src/app/round';

const arena = ARENAS[0]!;

function newRound(players: number, seed = 5): GameState {
  return createGame({
    arena,
    players: Array.from({ length: players }, (_, slot) => ({ slot })),
    seed,
    roundSeconds: 0,
  });
}

/** An input manager that answers sample() from a script and counts the calls. */
function scriptedInput(script: Partial<Record<DeviceId, PlayerInput>>): { input: InputManager; samples: DeviceId[] } {
  const samples: DeviceId[] = [];
  const unused = (): never => {
    throw new Error('not expected in this test');
  };
  const input: InputManager = {
    poll: unused,
    sample(device) {
      samples.push(device);
      return script[device] ?? NO_INPUT;
    },
    getDevice: unused,
    listDevices: unused,
    onMenuAction: unused,
    onOtherPadButton: unused,
    onDevicesChanged: unused,
    reset: unused,
    rumble: unused,
    dispose: unused,
  };
  return { input, samples };
}

describe('createDrivers', () => {
  const participants: Participant[] = [
    { kind: 'human', slot: 0, device: 'kb2' },
    { kind: 'bot', slot: 1, difficulty: 'hard' },
    { kind: 'bot', slot: 3, difficulty: 'easy' },
  ];

  it('gives humans their device and bots a controller, in participant order', () => {
    const made: { index: number; difficulty: BotDifficulty; seed: number }[] = [];
    const factory: BotFactory = (index, difficulty, seed) => {
      made.push({ index, difficulty, seed });
      return { update: () => NO_INPUT };
    };
    const drivers = createDrivers(participants, 77, factory);
    expect(drivers.map((driver) => driver.kind)).toEqual(['human', 'bot', 'bot']);
    expect(drivers[0]).toEqual({ kind: 'human', device: 'kb2' });
    expect(made).toEqual([
      { index: 1, difficulty: 'hard', seed: 77 },
      { index: 2, difficulty: 'easy', seed: 77 },
    ]);
  });
});

describe('stepRound', () => {
  it('samples each human device once and asks each bot once per tick', () => {
    const state = newRound(3);
    const asked: number[] = [];
    const bot = (index: number): BotController => ({
      update(current) {
        expect(current).toBe(state);
        asked.push(index);
        return NO_INPUT;
      },
    });
    const { input, samples } = scriptedInput({});
    stepRound(
      state,
      [
        { kind: 'human', device: 'kb1' },
        { kind: 'bot', controller: bot(1) },
        { kind: 'human', device: 'pad0' },
      ],
      input,
    );
    expect(samples).toEqual(['kb1', 'pad0']);
    expect(asked).toEqual([1]);
    expect(state.tick).toBe(1);
  });

  it('routes every input to its own player', () => {
    const state = newRound(2);
    const { input } = scriptedInput({ kb1: { move: DIR.Right, bomb: false }, kb2: { move: null, bomb: true } });
    const startX = state.players[0]!.x;
    const events = stepRound(
      state,
      [
        { kind: 'human', device: 'kb1' },
        { kind: 'human', device: 'kb2' },
      ],
      input,
    );
    expect(state.players[0]!.x).toBeGreaterThan(startX);
    expect(state.players[1]!.moving).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: 'bombPlaced', owner: 1 }));
  });

  it('leaves the humans still without an input manager, while the bots keep playing', () => {
    const state = newRound(2);
    let botAsked = 0;
    const walker: BotController = {
      update() {
        botAsked += 1;
        return { move: DIR.Left, bomb: false };
      },
    };
    const human = { ...state.players[0]! };
    const botStartX = state.players[1]!.x;
    for (let i = 0; i < 10; i++)
      stepRound(
        state,
        [
          { kind: 'human', device: 'kb1' },
          { kind: 'bot', controller: walker },
        ],
        null,
      );
    expect(state.players[0]!.x).toBe(human.x);
    expect(state.players[0]!.y).toBe(human.y);
    expect(state.players[1]!.x).toBeLessThan(botStartX);
    expect(botAsked).toBe(10);
  });

  it('replays a round with real bots identically from the same seed', () => {
    const participants: Participant[] = [0, 1, 2, 3].map((slot) => ({ kind: 'bot', slot, difficulty: 'normal' }));
    const play = (seed: number): string => {
      const state = createGame({ arena, players: participants.map((p) => ({ slot: p.slot })), seed, roundSeconds: 60 });
      const drivers = createDrivers(participants, seed, createBot);
      for (let i = 0; i < 600 && state.phase !== 'over'; i++) stepRound(state, drivers, null);
      return hashState(state);
    };
    expect(play(2024)).toBe(play(2024));
    expect(play(2024)).not.toBe(play(2025));
  });
});
