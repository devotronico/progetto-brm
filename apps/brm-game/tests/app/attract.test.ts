import { describe, expect, it } from 'vitest';
import { DT } from '../../src/config';
import type { GameRenderer, RoundRenderInfo } from '../../src/contracts';
import { ARENAS } from '../../src/sim/arenas';
import { createBot } from '../../src/sim/bot';
import type { GameEvent, GameState } from '../../src/sim/types';
import { createAttract } from '../../src/app/attract';

/** A renderer that only writes down what it is asked to do. */
function recordingRenderer(): {
  renderer: GameRenderer;
  calls: string[];
  rounds: RoundRenderInfo[];
  events: GameEvent[];
  states: GameState[];
} {
  const calls: string[] = [];
  const rounds: RoundRenderInfo[] = [];
  const events: GameEvent[] = [];
  const states: GameState[] = [];
  const unused = (): never => {
    throw new Error('not expected in attract mode');
  };
  const renderer: GameRenderer = {
    canvas: null as unknown as HTMLCanvasElement,
    setQuality: unused,
    setScreenShake: unused,
    setViewInsets: unused,
    setCameraMode: (mode) => void calls.push(`camera:${mode}`),
    startRound(state, info) {
      calls.push('startRound');
      rounds.push(info);
      states.push(state);
    },
    syncTick(_state, tickEvents) {
      events.push(...tickEvents);
    },
    render: unused,
    celebrate: (winner) => void calls.push(`celebrate:${winner}`),
    celebrateTeam: unused,
    dispose: unused,
  };
  return { renderer, calls, rounds, events, states };
}

const arena = ARENAS[0]!;
const FRAME = DT;

describe('attract mode', () => {
  it('does nothing until it is shown', () => {
    const { renderer, calls } = recordingRenderer();
    const attract = createAttract({ renderer, createBot });
    expect(attract.update(FRAME)).toBe(0);
    expect(calls).toEqual([]);
  });

  it('shows a round of four CPU players with the attract camera', () => {
    const { renderer, calls, rounds, states } = recordingRenderer();
    const attract = createAttract({ renderer, createBot });
    attract.show(arena);
    expect(calls).toEqual(['camera:attract', 'startRound']);
    expect(rounds[0]!.arena).toBe(arena);
    expect(rounds[0]!.players.map((player) => player.isBot)).toEqual([true, true, true, true]);
    expect(rounds[0]!.players.map((player) => player.slot)).toEqual([0, 1, 2, 3]);
    expect(states[0]!.roundTicks).toBeGreaterThan(0);
  });

  it('plays by itself, celebrates the end and starts again a few seconds later', () => {
    const { renderer, calls, events, states } = recordingRenderer();
    const attract = createAttract({ renderer, createBot });
    attract.show(arena);

    // Ten minutes of frames are far more than a round with a time limit can last.
    let frames = 0;
    while (!calls.some((call) => call.startsWith('celebrate')) && frames < 10 * 60 * 60) {
      attract.update(FRAME);
      frames += 1;
    }
    expect(states[0]!.phase).toBe('over');
    expect(calls.filter((call) => call.startsWith('celebrate'))).toEqual([`celebrate:${states[0]!.winner}`]);
    expect(events.some((event) => event.type === 'bombPlaced')).toBe(true);
    expect(events.at(-1)).toEqual({ type: 'roundOver', winner: states[0]!.winner });

    // Nothing moves during the pause between two rounds ...
    const tickAtEnd = states[0]!.tick;
    for (let i = 0; i < 2 * 60; i++) attract.update(FRAME);
    expect(states).toHaveLength(1);
    expect(states[0]!.tick).toBe(tickAtEnd);

    // ... then a new round starts in the same arena.
    for (let i = 0; i < 3 * 60; i++) attract.update(FRAME);
    expect(states).toHaveLength(2);
    expect(states[1]).not.toBe(states[0]);
    expect(states[1]!.tick).toBeGreaterThan(0);
    expect(calls.filter((call) => call === 'camera:attract')).toHaveLength(2);
  });

  it('switches arena at once', () => {
    const { renderer, rounds } = recordingRenderer();
    const attract = createAttract({ renderer, createBot });
    attract.show(arena);
    const other = ARENAS[1] ?? arena;
    attract.show(other);
    expect(rounds).toHaveLength(2);
    expect(rounds[1]!.arena).toBe(other);
  });

  it('stands still once stopped', () => {
    const { renderer, states } = recordingRenderer();
    const attract = createAttract({ renderer, createBot });
    attract.show(arena);
    for (let i = 0; i < 30; i++) attract.update(FRAME);
    const tick = states[0]!.tick;
    expect(tick).toBeGreaterThan(0);
    attract.stop();
    for (let i = 0; i < 30; i++) attract.update(FRAME);
    expect(states[0]!.tick).toBe(tick);
  });

  it('catches up at most a few ticks after a long frame', () => {
    const { renderer, states } = recordingRenderer();
    const attract = createAttract({ renderer, createBot });
    attract.show(arena);
    attract.update(5);
    expect(states[0]!.tick).toBeLessThanOrEqual(5);
  });
});
