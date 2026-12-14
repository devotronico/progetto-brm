import { describe, expect, it } from 'vitest';
import type { MatchSettings, Participant } from '../../src/contracts';
import { ARENAS } from '../../src/sim/arenas';
import { createGame } from '../../src/sim/game';
import {
  createMatch,
  freshSeed,
  handOverToBots,
  matchWinner,
  netMatchSettings,
  participantTag,
  recordRound,
  roundConfig,
  roundRenderInfo,
  roundSpawns,
  settingsProblem,
  standings,
} from '../../src/app/match';

const human = (slot: number): Participant => ({ kind: 'human', slot, device: 'kb1' });
const bot = (slot: number): Participant => ({ kind: 'bot', slot, difficulty: 'normal' });

function settings(participants: Participant[], roundsToWin = 3): MatchSettings {
  return { participants, arenaId: ARENAS[0]!.id, roundsToWin, roundSeconds: 120 };
}

describe('settingsProblem', () => {
  it('accepts one to four participants on distinct seats', () => {
    expect(settingsProblem(settings([human(0)]))).toBeNull();
    expect(settingsProblem(settings([human(0), bot(1), bot(2), bot(3)]))).toBeNull();
    expect(settingsProblem(settings([human(3), bot(1)]))).toBeNull();
  });

  it('rejects an empty or overfull match', () => {
    expect(settingsProblem(settings([]))).toMatch(/participants/);
    expect(settingsProblem(settings([human(0), bot(1), bot(2), bot(3), bot(0)]))).toMatch(/participants/);
  });

  it('rejects invalid and duplicate seats', () => {
    expect(settingsProblem(settings([human(4), bot(1)]))).toMatch(/seat 4/);
    expect(settingsProblem(settings([human(-1), bot(1)]))).toMatch(/seat -1/);
    expect(settingsProblem(settings([human(1.5), bot(1)]))).toMatch(/seat 1.5/);
    expect(settingsProblem(settings([human(2), bot(2)]))).toMatch(/twice/);
  });

  it('rejects nonsensical options', () => {
    expect(settingsProblem(settings([human(0), bot(1)], 0))).toMatch(/rounds/);
    expect(settingsProblem(settings([human(0), bot(1)], 2.5))).toMatch(/rounds/);
    expect(settingsProblem({ ...settings([human(0), bot(1)]), roundSeconds: -1 })).toMatch(/round length/);
    expect(settingsProblem({ ...settings([human(0), bot(1)]), roundSeconds: Number.NaN })).toMatch(/round length/);
  });
});

describe('createMatch', () => {
  it('starts from a clean score', () => {
    const match = createMatch(settings([human(0), bot(1), bot(2)]));
    expect(match.scores).toEqual([0, 0, 0]);
    expect(match.knockouts).toEqual([0, 0, 0]);
    expect(match.roundsPlayed).toBe(0);
    expect(match.lastWinner).toBeNull();
    expect(matchWinner(match)).toBeNull();
  });

  it('throws on invalid settings', () => {
    expect(() => createMatch(settings([]))).toThrow(/Invalid match settings/);
  });

  it('does not share the participants with the caller', () => {
    const source = settings([human(0), bot(1)]);
    const match = createMatch(source);
    source.participants.pop();
    source.participants[0]!.slot = 3;
    expect(match.settings.participants).toHaveLength(2);
    expect(match.settings.participants[0]!.slot).toBe(0);
  });
});

describe('roundSpawns', () => {
  it('gives two players the far-apart spawns 0 and 1, swapping sides every round', () => {
    expect(roundSpawns(2, 0)).toEqual([0, 1]);
    expect(roundSpawns(2, 1)).toEqual([1, 0]);
    expect(roundSpawns(2, 2)).toEqual([0, 1]);
    expect(roundSpawns(2, 7)).toEqual([1, 0]);
  });

  it('rotates four players through all the corners', () => {
    expect(roundSpawns(4, 0)).toEqual([0, 1, 2, 3]);
    expect(roundSpawns(4, 1)).toEqual([1, 2, 3, 0]);
    expect(roundSpawns(4, 5)).toEqual([1, 2, 3, 0]);
  });

  it('rotates three players through the four corners too', () => {
    expect(roundSpawns(3, 0)).toEqual([0, 1, 2]);
    expect(roundSpawns(3, 1)).toEqual([1, 2, 3]);
    expect(roundSpawns(3, 2)).toEqual([2, 3, 0]);
  });

  it('never hands the same spawn to two players', () => {
    for (let count = 1; count <= 4; count++) {
      for (let round = 0; round < 9; round++) {
        const spawns = roundSpawns(count, round);
        expect(new Set(spawns).size).toBe(count);
        expect(spawns.every((spawn) => spawn >= 0 && spawn <= 3)).toBe(true);
      }
    }
  });
});

describe('recordRound', () => {
  it('gives the winner a point and counts the knock-outs of everybody', () => {
    const start = createMatch(settings([human(0), bot(1), bot(2)]));
    const match = recordRound(start, { winner: 1, kills: [1, 1, 0] });
    expect(match.scores).toEqual([0, 1, 0]);
    expect(match.knockouts).toEqual([1, 1, 0]);
    expect(match.roundsPlayed).toBe(1);
    expect(match.lastWinner).toBe(1);
  });

  it('gives nobody a point for a draw, but still counts the round and the knock-outs', () => {
    const start = recordRound(createMatch(settings([human(0), bot(1)])), { winner: 0, kills: [1, 0] });
    const match = recordRound(start, { winner: null, kills: [0, 1] });
    expect(match.scores).toEqual([1, 0]);
    expect(match.knockouts).toEqual([1, 1]);
    expect(match.roundsPlayed).toBe(2);
    expect(match.lastWinner).toBeNull();
  });

  it('leaves the previous state untouched', () => {
    const start = createMatch(settings([human(0), bot(1)]));
    recordRound(start, { winner: 0, kills: [1, 0] });
    expect(start.scores).toEqual([0, 0]);
    expect(start.roundsPlayed).toBe(0);
  });
});

describe('matchWinner', () => {
  it('is decided when somebody reaches the rounds to win', () => {
    let match = createMatch(settings([human(0), bot(1)], 2));
    match = recordRound(match, { winner: 1, kills: [0, 1] });
    expect(matchWinner(match)).toBeNull();
    match = recordRound(match, { winner: 0, kills: [1, 0] });
    expect(matchWinner(match)).toBeNull();
    match = recordRound(match, { winner: 1, kills: [0, 1] });
    expect(matchWinner(match)).toBe(1);
  });

  it('takes a single round when that is the target', () => {
    const match = recordRound(createMatch(settings([human(0), bot(1)], 1)), { winner: 0, kills: [1, 0] });
    expect(matchWinner(match)).toBe(0);
  });
});

describe('standings', () => {
  it('orders by rounds won, then knock-outs, then seat', () => {
    let match = createMatch(settings([human(0), bot(1), bot(2), bot(3)], 5));
    match = recordRound(match, { winner: 2, kills: [0, 2, 1, 0] });
    match = recordRound(match, { winner: 2, kills: [0, 0, 3, 0] });
    match = recordRound(match, { winner: 3, kills: [0, 0, 0, 1] });
    expect(standings(match)).toEqual([2, 3, 1, 0]);
  });

  it('breaks a complete tie by seat', () => {
    const match = createMatch(settings([bot(3), human(1), bot(2)]));
    expect(standings(match)).toEqual([1, 2, 0]);
  });
});

describe('tags and render info', () => {
  it('tags humans by seat and bots as CPU', () => {
    expect(participantTag(human(0))).toBe('G1');
    expect(participantTag(human(3))).toBe('G4');
    expect(participantTag(bot(1))).toBe('CPU');
  });

  it('describes the players to the renderer in participant order', () => {
    const arena = ARENAS[0]!;
    const info = roundRenderInfo(settings([human(2), bot(3)]), arena);
    expect(info.arena).toBe(arena);
    expect(info.players).toEqual([
      { slot: 2, label: 'G3', isBot: false },
      { slot: 3, label: 'CPU', isBot: true },
    ]);
  });
});

describe('roundConfig', () => {
  it('builds a playable round for every arena and player count', () => {
    for (const arena of ARENAS) {
      for (let count = 1; count <= 4; count++) {
        const participants = Array.from({ length: count }, (_, slot) => bot(slot));
        let match = createMatch({ participants, arenaId: arena.id, roundsToWin: 3, roundSeconds: 90 });
        for (let round = 0; round < 5; round++) {
          const state = createGame(roundConfig(match, arena, 1234 + round));
          expect(state.players).toHaveLength(count);
          expect(state.players.map((player) => player.slot)).toEqual(participants.map((p) => p.slot));
          match = recordRound(match, { winner: null, kills: [] });
        }
      }
    }
  });

  it('moves the players to other spawns from one round to the next', () => {
    const arena = ARENAS[0]!;
    const match = createMatch(settings([human(0), bot(1)]));
    const first = createGame(roundConfig(match, arena, 7));
    const second = createGame(roundConfig(recordRound(match, { winner: null, kills: [0, 0] }), arena, 7));
    const position = (state: typeof first, index: number): string =>
      `${state.players[index]!.x},${state.players[index]!.y}`;
    expect(position(second, 0)).toBe(position(first, 1));
    expect(position(second, 1)).toBe(position(first, 0));
  });

  it('carries the seed and the time limit', () => {
    const config = roundConfig(createMatch({ ...settings([human(0), bot(1)]), roundSeconds: 0 }), ARENAS[0]!, 99);
    expect(config.seed).toBe(99);
    expect(config.roundSeconds).toBe(0);
  });
});

describe('freshSeed', () => {
  it('maps the generator onto the uint32 range', () => {
    expect(freshSeed(() => 0)).toBe(0);
    expect(freshSeed(() => 0.5)).toBe(0x8000_0000);
    expect(freshSeed(() => 0.999999999999)).toBeLessThanOrEqual(0xffff_ffff);
  });

  it('draws integers', () => {
    for (let i = 0; i < 50; i++) {
      const seed = freshSeed();
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('online matches', () => {
  const isDevice = (device: string): device is 'kb1' | 'pad0' => device === 'kb1' || device === 'pad0';

  it('are seen from this computer: its own players on their devices, the others remote', () => {
    const settings = netMatchSettings(
      {
        participants: [
          { kind: 'human', slot: 0, peer: 'p1', device: 'kb1' },
          { kind: 'human', slot: 1, peer: 'p2', device: 'kb1' },
          { kind: 'bot', slot: 2, difficulty: 'hard' },
          { kind: 'human', slot: 3, peer: 'p1', device: 'pad0' },
        ],
        arenaId: ARENAS[0]!.id,
        roundsToWin: 2,
        roundSeconds: 90,
        difficulty: 'hard',
      },
      'p1',
      isDevice,
    );
    expect(settings).toEqual({
      participants: [
        { kind: 'human', slot: 0, device: 'kb1' },
        { kind: 'remote', slot: 1 },
        { kind: 'bot', slot: 2, difficulty: 'hard' },
        { kind: 'human', slot: 3, device: 'pad0' },
      ],
      arenaId: ARENAS[0]!.id,
      roundsToWin: 2,
      roundSeconds: 90,
    });
    expect(participantTag({ kind: 'remote', slot: 1 })).toBe('G2');
    expect(roundRenderInfo(settings, ARENAS[0]!).players.map((player) => player.isBot)).toEqual([
      false,
      false,
      true,
      false,
    ]);
  });

  it('hand the players of a computer that left to a CPU, keeping the score', () => {
    const match = recordRound(
      createMatch({
        participants: [
          { kind: 'human', slot: 0, device: 'kb1' },
          { kind: 'remote', slot: 2 },
        ],
        arenaId: ARENAS[0]!.id,
        roundsToWin: 3,
        roundSeconds: 120,
      }),
      { winner: 1, kills: [0, 1] },
    );
    const handed = handOverToBots(match, [1], 'easy');
    expect(handed.settings.participants).toEqual([
      { kind: 'human', slot: 0, device: 'kb1' },
      { kind: 'bot', slot: 2, difficulty: 'easy' },
    ]);
    expect(handed.scores).toEqual([0, 1]);
    expect(handed.roundsPlayed).toBe(1);
  });
});
