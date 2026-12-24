import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAudioManager } from '../../src/audio';
import * as sfx from '../../src/audio/sfx';
import { createNoiseBuffer, type Voice } from '../../src/audio/synth';
import { ENEMY_KINDS, TRAP_KINDS } from '../../src/config';
import type { MusicTrack, SoundName } from '../../src/contracts';
import { ARENAS } from '../../src/sim/arenas';
import { createGame } from '../../src/sim/game';
import type { GameEvent, GameEventType, GameState, Leftover } from '../../src/sim/types';
import { FakeAudioContext, FakeFilter, FakeOscillator, FakePanner, installFakeAudio, theContext } from './fakeAudio';

const SOUNDS: readonly SoundName[] = [
  'uiMove',
  'uiConfirm',
  'uiBack',
  'join',
  'leave',
  'ready',
  'countdown',
  'go',
  'pause',
  'roundWin',
  'draw',
  'matchWin',
];

const TRAP_SAMPLE_KINDS = TRAP_KINDS;

/** At least one sample of every event kind (the mapped type makes a new kind a compile error here). */
const SAMPLES: { [K in GameEventType]: Extract<GameEvent, { type: K }>[] } = {
  bombPlaced: [{ type: 'bombPlaced', bombId: 1, owner: 0, cx: 1, cy: 1 }],
  bombKicked: [{ type: 'bombKicked', bombId: 1, by: 0, dir: 1, cx: 2, cy: 1 }],
  bombStopped: [{ type: 'bombStopped', bombId: 1, cx: 6, cy: 1 }],
  explosion: [
    {
      type: 'explosion',
      bombId: 1,
      owner: 0,
      cx: 6,
      cy: 1,
      range: 2,
      pierce: false,
      reach: [0, 2, 2, 1],
      cells: [{ cx: 6, cy: 1 }],
    },
    {
      type: 'explosion',
      bombId: 2,
      owner: 1,
      cx: 3,
      cy: 5,
      range: 9,
      pierce: true,
      reach: [9, 9, 9, 9],
      cells: [{ cx: 3, cy: 5 }],
    },
  ],
  crateIgnited: [{ type: 'crateIgnited', cx: 3, cy: 3 }],
  crateDestroyed: [{ type: 'crateDestroyed', cx: 3, cy: 3 }],
  pickupSpawned: [
    { type: 'pickupSpawned', pickupId: 1, kind: 'bomb', cx: 3, cy: 3 },
    { type: 'pickupSpawned', pickupId: 2, kind: 'revive', cx: 5, cy: 3 },
  ],
  pickupCollected: (['bomb', 'range', 'speed', 'kick', 'pierce', 'shield', 'revive'] as const).map((kind, i) => ({
    type: 'pickupCollected' as const,
    pickupId: 10 + i,
    kind,
    player: i % 4,
    cx: 2 + i,
    cy: 3,
  })),
  pickupDestroyed: [{ type: 'pickupDestroyed', pickupId: 2, kind: 'range', cx: 4, cy: 4 }],
  shieldBroken: [{ type: 'shieldBroken', player: 1 }],
  enemySpotted: [
    { type: 'enemySpotted', enemyId: 3, kind: 'zombie', player: 0, x: 4, y: 2 },
    { type: 'enemySpotted', enemyId: 7, kind: 'mummy', player: 1, x: 6, y: 2 },
    { type: 'enemySpotted', enemyId: 11, kind: 'pulcinella', player: 2, x: 4, y: 6 },
    { type: 'enemySpotted', enemyId: 13, kind: 'ghost', player: 0, x: 8, y: 6 },
    { type: 'enemySpotted', enemyId: 15, kind: 'vampire', player: 1, x: 3, y: 6 },
  ],
  vampireMisted: [{ type: 'vampireMisted', enemyId: 15, x: 3, y: 6 }],
  vampireReformed: [{ type: 'vampireReformed', enemyId: 15, x: 4, y: 6 }],
  batRisen: [
    { type: 'batRisen', enemyId: 15, by: 1, x: 5, y: 6 },
    { type: 'batRisen', enemyId: 16, by: null, x: 7, y: 6 },
  ],
  playerDrained: [{ type: 'playerDrained', player: 2, enemyId: 15, x: 6, y: 6 }],
  snowmanAiming: [{ type: 'snowmanAiming', enemyId: 17, dir: 1, cx: 2, cy: 6 }],
  snowballThrown: [{ type: 'snowballThrown', enemyId: 17, snowballId: 18, dir: 1, cx: 2, cy: 6 }],
  snowballBurst: [
    { type: 'snowballBurst', snowballId: 18, dir: 1, x: 5.4, y: 6, player: null, melted: false },
    { type: 'snowballBurst', snowballId: 19, dir: 1, x: 4.2, y: 6, player: null, melted: true },
    { type: 'snowballBurst', snowballId: 20, dir: 3, x: 3, y: 6, player: 1, melted: false },
  ],
  moleDigging: [{ type: 'moleDigging', enemyId: 21, cx: 3, cy: 2 }],
  moleDived: [{ type: 'moleDived', enemyId: 21, cx: 3, cy: 2 }],
  moleMound: [{ type: 'moleMound', enemyId: 21, cx: 6, cy: 4 }],
  moleSurfaced: [{ type: 'moleSurfaced', enemyId: 21, cx: 6, cy: 4 }],
  holeClosed: [{ type: 'holeClosed', cx: 6, cy: 4 }],
  playerFrozen: [{ type: 'playerFrozen', player: 1, x: 3, y: 6 }],
  playerThawed: [{ type: 'playerThawed', player: 1, x: 3, y: 6 }],
  playerSlipped: [{ type: 'playerSlipped', player: 2, dir: 1, cx: 4, cy: 3 }],
  ghostFaded: [{ type: 'ghostFaded', enemyId: 13, x: 8, y: 6 }],
  ghostSolid: [{ type: 'ghostSolid', enemyId: 13, x: 5.2, y: 6 }],
  ghostRevived: [{ type: 'ghostRevived', enemyId: 15, soul: 14, by: 13, cx: 3, cy: 6 }],
  mummySheltered: [{ type: 'mummySheltered', enemyId: 7, cx: 6, cy: 2 }],
  mummyUncovered: [{ type: 'mummyUncovered', enemyId: 7, cx: 6, cy: 2 }],
  crateRaised: [{ type: 'crateRaised', enemyId: 11, cx: 5, cy: 6 }],
  missileFired: [{ type: 'missileFired', enemyId: 9, missileId: 10, dir: 3, cx: 8, cy: 5 }],
  robotKicked: [{ type: 'robotKicked', enemyId: 9, bombId: 4, dir: 1, cx: 9, cy: 5 }],
  alienAiming: [{ type: 'alienAiming', enemyId: 8, dir: 1, cx: 2, cy: 5 }],
  laserFired: [
    { type: 'laserFired', enemyId: 8, dir: 1, cx: 2, cy: 5, length: 4, player: 1 },
    { type: 'laserFired', enemyId: 8, dir: 3, cx: 6, cy: 5, length: 2, player: null },
  ],
  alienTeleported: [{ type: 'alienTeleported', enemyId: 8, fromX: 2, fromY: 5, cx: 9, cy: 1 }],
  playerTeleported: [{ type: 'playerTeleported', player: 0, fromX: 4, fromY: 4, cx: 1, cy: 7 }],
  enemySplit: [{ type: 'enemySplit', enemyId: 5, newId: 6, kind: 'slime', x: 3, y: 2 }],
  enemyDied: [
    { type: 'enemyDied', enemyId: 3, kind: 'zombie', cause: 'blast', killedBy: 1, x: 4, y: 2, puddle: 'acid' },
    { type: 'enemyDied', enemyId: 6, kind: 'slime', cause: 'blast', killedBy: 0, x: 2, y: 2, puddle: 'goo' },
    { type: 'enemyDied', enemyId: 4, kind: 'zombie', cause: 'fall', killedBy: null, x: 1, y: 2, puddle: null },
    { type: 'enemyDied', enemyId: 7, kind: 'mummy', cause: 'blast', killedBy: 2, x: 6, y: 2, puddle: 'spikes' },
    { type: 'enemyDied', enemyId: 8, kind: 'alien', cause: 'blast', killedBy: 3, x: 2, y: 5, puddle: 'portal' },
    { type: 'enemyDied', enemyId: 9, kind: 'robot', cause: 'blast', killedBy: null, x: 8, y: 5, puddle: 'mine' },
    {
      type: 'enemyDied',
      enemyId: 11,
      kind: 'pulcinella',
      cause: 'blast',
      killedBy: 0,
      x: 4,
      y: 6,
      puddle: 'firecracker',
    },
    { type: 'enemyDied', enemyId: 13, kind: 'ghost', cause: 'blast', killedBy: 0, x: 5, y: 6, puddle: 'soul' },
    { type: 'enemyDied', enemyId: 15, kind: 'vampire', cause: 'blast', killedBy: 2, x: 7, y: 6, puddle: null },
    { type: 'enemyDied', enemyId: 17, kind: 'snowman', cause: 'blast', killedBy: 1, x: 2, y: 6, puddle: 'ice' },
    { type: 'enemyDied', enemyId: 21, kind: 'mole', cause: 'blast', killedBy: 1, x: 6, y: 4, puddle: 'hole' },
  ],
  playerSlowed: [{ type: 'playerSlowed', player: 1, cx: 3, cy: 4 }],
  slimeRisen: [{ type: 'slimeRisen', enemyId: 12, cx: 5, cy: 4 }],
  playerZombified: [{ type: 'playerZombified', player: 2, cx: 6, cy: 3 }],
  playerCured: [{ type: 'playerCured', player: 2 }],
  playerRevived: [{ type: 'playerRevived', player: 1, by: 2, cx: 4, cy: 3 }],
  acidSpread: [
    {
      type: 'acidSpread',
      cx: 4,
      cy: 3,
      cells: [
        { cx: 4, cy: 2 },
        { cx: 5, cy: 3 },
      ],
    },
  ],
  puddleCleared: [
    { type: 'puddleCleared', kind: 'acid', cx: 2, cy: 4 },
    { type: 'puddleCleared', kind: 'goo', cx: 5, cy: 4 },
    { type: 'puddleCleared', kind: 'spikes', cx: 6, cy: 2 },
    { type: 'puddleCleared', kind: 'portal', cx: 2, cy: 5 },
    { type: 'puddleCleared', kind: 'soul', cx: 5, cy: 6 },
    { type: 'puddleCleared', kind: 'ice', cx: 2, cy: 6 },
    { type: 'puddleCleared', kind: 'hole', cx: 6, cy: 4 },
  ],
  playerDied: [
    { type: 'playerDied', player: 2, cause: 'blast', killedBy: 0, x: 3.2, y: 4 },
    { type: 'playerDied', player: 3, cause: 'fall', killedBy: null, x: 0.5, y: 4 },
    { type: 'playerDied', player: 1, cause: 'enemy', killedBy: null, x: 2, y: 4 },
    { type: 'playerDied', player: 0, cause: 'enemy', killedBy: 1, x: 5, y: 4 },
    { type: 'playerDied', player: 2, cause: 'spikes', killedBy: null, x: 6, y: 2 },
    { type: 'playerDied', player: 1, cause: 'laser', killedBy: null, x: 6, y: 5 },
    { type: 'playerDied', player: 3, cause: 'trap', killedBy: null, x: 7, y: 3 },
    { type: 'playerDied', player: 0, cause: 'acid', killedBy: null, x: 4, y: 3 },
  ],
  enemySpawned: ENEMY_KINDS.map((kind, i) => ({
    type: 'enemySpawned' as const,
    enemyId: 20 + i,
    kind,
    x: 5,
    y: 2 + i,
    fromX: 5,
    fromY: 1,
  })),
  generatorHit: [
    { type: 'generatorHit', by: 0, hp: 3, cx: 5, cy: 1 },
    { type: 'generatorHit', by: -1, hp: 1, cx: 5, cy: 1 },
  ],
  generatorDestroyed: [{ type: 'generatorDestroyed', by: 2, cx: 5, cy: 1 }],
  trapWarning: TRAP_SAMPLE_KINDS.map((kind, i) => ({
    type: 'trapWarning' as const,
    trap: i,
    kind,
    cells: [{ cx: 1 + i, cy: 3 }],
  })),
  trapStruck: TRAP_SAMPLE_KINDS.map((kind, i) => ({
    type: 'trapStruck' as const,
    trap: i,
    kind,
    cells: [{ cx: 1 + i, cy: 3 }],
  })),
  suddenDeathStarted: [{ type: 'suddenDeathStarted' }],
  ringWarning: [{ type: 'ringWarning', ring: 0, cells: [] }],
  ringCollapsed: [{ type: 'ringCollapsed', ring: 0, cells: [] }],
  roundEnding: [{ type: 'roundEnding' }],
  roundOver: [{ type: 'roundOver', winner: 0 }],
};

/** Kinds that deliberately make no sound of their own. */
const SILENT: ReadonlySet<GameEventType> = new Set(['crateDestroyed', 'roundEnding', 'roundOver']);

function newState(): GameState {
  return createGame({
    arena: ARENAS[0]!,
    players: [{ slot: 0 }, { slot: 1 }, { slot: 2 }, { slot: 3 }],
    seed: 5,
    roundSeconds: 120,
  });
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('audio manager without Web Audio', () => {
  it('is silent and harmless when the browser has no AudioContext', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    const audio = createAudioManager();
    const state = newState();
    expect(() => {
      audio.unlock();
      audio.setVolumes({ master: 0.5, music: 0.5, sfx: 0.5 });
      audio.playMusic('battle');
      for (const sound of SOUNDS) audio.play(sound);
      audio.handleGameEvents(Object.values(SAMPLES).flat(), state);
      audio.setPaused(true);
      audio.setPaused(false);
      audio.dispose();
      audio.dispose();
    }).not.toThrow();
  });

  it('is silent when creating the AudioContext throws', () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('NotSupportedError');
        }
      },
    );
    const audio = createAudioManager();
    expect(() => {
      audio.unlock();
      audio.play('go');
      audio.handleGameEvents(SAMPLES.explosion, newState());
    }).not.toThrow();
  });
});

describe('audio manager', () => {
  it('creates the AudioContext lazily, on the first unlock, and only once', () => {
    installFakeAudio();
    const audio = createAudioManager();
    audio.play('uiMove');
    audio.playMusic('menu');
    expect(FakeAudioContext.instances).toHaveLength(0);
    audio.unlock();
    audio.unlock();
    expect(FakeAudioContext.instances).toHaveLength(1);
    audio.dispose();
  });

  it('plays every interface sound once unlocked', () => {
    installFakeAudio();
    const audio = createAudioManager();
    audio.unlock();
    const ctx = theContext();
    for (const sound of SOUNDS) {
      const before = ctx.sources.length;
      audio.play(sound);
      expect(ctx.sources.length, sound).toBeGreaterThan(before);
    }
    audio.dispose();
  });

  it('gives every game event kind its sound, and ignores the silent ones', () => {
    installFakeAudio();
    const audio = createAudioManager();
    audio.unlock();
    const ctx = theContext();
    const state = newState();
    for (const [kind, events] of Object.entries(SAMPLES) as [GameEventType, GameEvent[]][]) {
      for (const event of events) {
        const before = ctx.sources.length;
        audio.handleGameEvents([event], state);
        if (SILENT.has(kind)) expect(ctx.sources.length, kind).toBe(before);
        else expect(ctx.sources.length, kind).toBeGreaterThan(before);
      }
    }
    audio.dispose();
  });

  it('pans a sound by where it happens on the arena', () => {
    installFakeAudio();
    const audio = createAudioManager();
    audio.unlock();
    const ctx = theContext();
    const state = newState();
    const panOfFirstPanner = (cx: number): number => {
      const before = ctx.nodes.length;
      audio.handleGameEvents([{ type: 'bombPlaced', bombId: 9, owner: 0, cx, cy: 1 }], state);
      const panner = ctx.nodes.slice(before).find((node): node is FakePanner => node instanceof FakePanner);
      return panner?.pan.value ?? 0;
    };
    expect(panOfFirstPanner(0)).toBeLessThan(-0.3);
    expect(panOfFirstPanner(state.cols - 1)).toBeGreaterThan(0.3);
    audio.dispose();
  });

  it('keeps a chain of simultaneous blasts from piling up into a roar', () => {
    installFakeAudio();
    const audio = createAudioManager();
    audio.unlock();
    const ctx = theContext();
    const state = newState();
    const blast = SAMPLES.explosion[0]!;
    const loudness = (count: number): { sum: number; max: number } => {
      const before = ctx.nodes.length;
      audio.handleGameEvents(
        Array.from({ length: count }, () => blast),
        state,
      );
      const peaks = ctx.nodes
        .slice(before)
        .filter((node) => node.kind === 'gain')
        .map((node) => (node as unknown as { gain: { peak: number } }).gain.peak);
      ctx.clockOffset += 1; // the next call is a separate moment
      return { sum: peaks.reduce((a, b) => a + b, 0), max: Math.max(...peaks) };
    };
    const single = loudness(1);
    const chain = loudness(10);
    expect(chain.sum).toBeLessThan(single.sum * 3.5);
    expect(chain.max).toBeLessThanOrEqual(single.max);
    // A blast a moment later is back to full strength.
    expect(loudness(1).sum).toBeCloseTo(single.sum, 5);
    audio.dispose();
  });

  it('plays a trap sound once when traps of the same kind go off together, and again later', () => {
    installFakeAudio();
    const audio = createAudioManager();
    audio.unlock();
    const ctx = theContext();
    const state = newState();
    const warning = (cx: number): GameEvent => ({
      type: 'trapWarning',
      trap: cx,
      kind: 'hands',
      cells: [{ cx, cy: 3 }],
    });
    const sourcesOf = (events: GameEvent[]): number => {
      const before = ctx.sources.length;
      audio.handleGameEvents(events, state);
      return ctx.sources.length - before;
    };
    const one = sourcesOf([warning(1)]);
    ctx.clockOffset += 1;
    expect(sourcesOf([warning(2), warning(5), warning(8)])).toBe(one);
    // Another kind is not held back.
    expect(sourcesOf([{ type: 'trapWarning', trap: 9, kind: 'laser', cells: [{ cx: 3, cy: 1 }] }])).toBeGreaterThan(0);
    ctx.clockOffset += 1;
    expect(sourcesOf([warning(3)])).toBe(one);
    audio.dispose();
  });

  it('applies volumes to the buses, clamping silly values, also when set before unlock', () => {
    installFakeAudio();
    const audio = createAudioManager();
    audio.setVolumes({ master: 0.3, music: 1, sfx: 1 });
    audio.unlock();
    const ctx = theContext();
    const buses = ctx.buses();
    expect(buses.master.gain.last).toBeCloseTo(0.3);
    const fullMusic = buses.music.gain.last;
    const fullSfx = buses.sfx.gain.last;
    expect(fullMusic).toBeGreaterThan(0);
    expect(fullSfx).toBeGreaterThan(fullMusic); // music sits under the effects
    audio.setVolumes({ master: 2, music: -1, sfx: Number.NaN });
    expect(buses.master.gain.last).toBe(1);
    expect(buses.music.gain.last).toBe(0);
    expect(buses.sfx.gain.last).toBe(0);
    audio.setVolumes({ master: 0.5, music: 0.5, sfx: 0.5 });
    expect(buses.music.gain.last).toBeCloseTo(fullMusic / 2);
    expect(buses.sfx.gain.last).toBeCloseTo(fullSfx / 2);
    audio.dispose();
  });

  it('muffles and lowers the music while paused, but keeps interface sounds', () => {
    installFakeAudio();
    const audio = createAudioManager();
    audio.unlock();
    const ctx = theContext();
    const buses = ctx.buses();
    const music = buses.music.gain.last;
    const open = buses.musicFilter.frequency.last;
    audio.setPaused(true);
    expect(buses.music.gain.last).toBeLessThan(music * 0.5);
    expect(buses.musicFilter.frequency.last).toBeLessThan(open / 4);
    const before = ctx.sources.length;
    audio.play('uiConfirm');
    expect(ctx.sources.length).toBeGreaterThan(before);
    audio.setPaused(false);
    expect(buses.music.gain.last).toBeCloseTo(music);
    expect(buses.musicFilter.frequency.last).toBeCloseTo(open);
    audio.dispose();
  });

  it('waits for a suspended context, then starts the wanted music', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    installFakeAudio({ startState: 'suspended' });
    const audio = createAudioManager();
    audio.playMusic('menu');
    audio.unlock();
    const ctx = theContext();
    expect(ctx.resumeCalls).toBe(1);
    await settle();
    vi.advanceTimersByTime(500);
    expect(ctx.sources.length).toBeGreaterThan(0);
    audio.dispose();
  });

  it('stays silent, without errors, while the browser refuses to start audio', async () => {
    installFakeAudio({ startState: 'suspended', refuseResume: true });
    const audio = createAudioManager();
    audio.playMusic('battle');
    audio.unlock();
    await settle();
    const ctx = theContext();
    audio.play('go');
    audio.handleGameEvents(SAMPLES.explosion, newState());
    expect(ctx.sources).toHaveLength(0);
    // A later gesture tries again.
    audio.unlock();
    expect(ctx.resumeCalls).toBe(2);
    audio.dispose();
  });

  it('switches music with a cross-fade, never stacks tracks, and stops cleanly', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    installFakeAudio();
    const audio = createAudioManager();
    audio.unlock();
    const ctx = theContext();
    const musicBus = ctx.buses().music;
    const liveTracks = (): number =>
      ctx.gains().filter((gain) => !gain.disconnected && gain.outputs.includes(musicBus)).length;

    const play = (track: MusicTrack | null, ms: number): void => {
      audio.playMusic(track);
      vi.advanceTimersByTime(ms);
    };
    play('menu', 1000);
    expect(liveTracks()).toBe(1);
    play('battle', 200);
    expect(liveTracks()).toBe(2); // the menu is still fading out
    play('battle', 200); // same track: no restart
    expect(liveTracks()).toBe(2);
    play('finale', 4000);
    expect(liveTracks()).toBe(1);
    for (let i = 0; i < 20; i++) play(i % 2 === 0 ? 'battle' : 'menu', 150);
    vi.advanceTimersByTime(4000);
    expect(liveTracks()).toBe(1);

    play(null, 4000);
    expect(liveTracks()).toBe(0);
    const after = ctx.sources.length;
    vi.advanceTimersByTime(3000);
    expect(ctx.sources.length).toBe(after);
    audio.dispose();
  });

  it('never schedules notes in the past after the page stalls', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    installFakeAudio();
    const audio = createAudioManager();
    audio.unlock();
    const ctx = theContext();
    audio.playMusic('battle');
    vi.advanceTimersByTime(1000);
    ctx.clockOffset += 5; // the audio clock ran on while timers were frozen
    const before = ctx.sources.length;
    const now = ctx.currentTime;
    vi.advanceTimersByTime(70);
    const fresh = ctx.sources.slice(before);
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh.length).toBeLessThan(60); // a beat or two, not five seconds of music at once
    for (const source of fresh) expect(source.startTime!).toBeGreaterThanOrEqual(now);
    audio.dispose();
  });

  it('disposes for good: closes the context once and ignores later calls', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    installFakeAudio();
    const audio = createAudioManager();
    audio.unlock();
    audio.playMusic('menu');
    vi.advanceTimersByTime(500);
    const ctx = theContext();
    audio.dispose();
    expect(ctx.state).toBe('closed');
    const sources = ctx.sources.length;
    expect(() => {
      audio.unlock();
      audio.play('go');
      audio.playMusic('battle');
      audio.handleGameEvents(SAMPLES.explosion, newState());
      audio.setVolumes({ master: 1, music: 1, sfx: 1 });
      audio.setPaused(true);
      audio.dispose();
    }).not.toThrow();
    vi.advanceTimersByTime(2000);
    expect(ctx.sources.length).toBe(sources);
    expect(ctx.closeCalls).toBe(1);
    expect(FakeAudioContext.instances).toHaveLength(1);
  });
});

describe('sound effects', () => {
  /** What a sound is made of, in order: each oscillator and filter with its shape and first frequency. */
  const recipeOf = (play: (v: Voice) => void): string => {
    installFakeAudio();
    const ctx = new FakeAudioContext();
    play({
      ctx: ctx as unknown as BaseAudioContext,
      out: ctx.destination as unknown as AudioNode,
      noise: createNoiseBuffer(ctx as unknown as BaseAudioContext),
    });
    return ctx.nodes
      .map((node) =>
        node instanceof FakeOscillator || node instanceof FakeFilter
          ? `${node.type}:${node.frequency.targets[0] ?? node.frequency.value}`
          : node.kind,
      )
      .join(',');
  };
  /** Every leftover of a dead enemy (a new one is a compile error here). */
  const LEFTOVERS: Readonly<Record<Leftover, true>> = {
    acid: true,
    goo: true,
    spikes: true,
    portal: true,
    mine: true,
    firecracker: true,
    soul: true,
    ice: true,
    hole: true,
  };

  it('gives every enemy kind its own touch when the generator sends it out', () => {
    const recipes = ENEMY_KINDS.map((kind) => recipeOf((v) => sfx.enemySpawned(v, 0, kind)));
    expect(new Set(recipes).size).toBe(ENEMY_KINDS.length);
  });

  it('gives the enemies that chase their own voice when they spot somebody', () => {
    const recipes = (['zombie', 'ghost', 'pulcinella', 'mummy', 'vampire'] as const).map((kind) =>
      recipeOf((v) => sfx.enemySpotted(v, 0, kind)),
    );
    expect(new Set(recipes).size).toBe(recipes.length);
  });

  it('gives every trap kind its own warning and its own strike', () => {
    const warnings = TRAP_KINDS.map((kind) => recipeOf((v) => sfx.trapWarning(v, 0, kind)));
    const strikes = TRAP_KINDS.map((kind) => recipeOf((v) => sfx.trapStruck(v, 0, kind)));
    expect(new Set(warnings).size).toBe(TRAP_KINDS.length);
    expect(new Set(strikes).size).toBe(TRAP_KINDS.length);
  });

  it('follows the burst of a dead enemy with a sound of what it leaves behind', () => {
    const bare = recipeOf((v) => sfx.enemyDied(v, 0, null));
    const recipes = (Object.keys(LEFTOVERS) as Leftover[]).map((puddle) =>
      recipeOf((v) => sfx.enemyDied(v, 0, puddle)),
    );
    expect(new Set([bare, ...recipes]).size).toBe(recipes.length + 1);
  });

  it('lets a snowman fall apart softly, with or without its slab of ice', () => {
    const bare = recipeOf((v) => sfx.enemyDied(v, 0, null));
    const fallen = recipeOf((v) => sfx.enemyDied(v, 0, null, 'snowman'));
    expect(fallen).not.toBe(bare);
    expect(recipeOf((v) => sfx.enemyDied(v, 0, 'ice', 'snowman'))).not.toBe(fallen);
  });

  it('tells a snowball that bursts from one that a flame melts', () => {
    expect(recipeOf((v) => sfx.snowballBurst(v, 0, false))).not.toBe(recipeOf((v) => sfx.snowballBurst(v, 0, true)));
  });

  it('lets a mole go in a shower of earth, not with a wet splat', () => {
    const bare = recipeOf((v) => sfx.enemyDied(v, 0, null));
    expect(recipeOf((v) => sfx.enemyDied(v, 0, null, 'mole'))).not.toBe(bare);
  });

  it('tells a hole that closes by itself from one that a blast caves in', () => {
    expect(recipeOf((v) => sfx.holeClosed(v, 0))).not.toBe(recipeOf((v) => sfx.puddleCleared(v, 0, 'hole')));
  });

  it('lets a mole be heard at every step, each with its own sound', () => {
    const recipes = [sfx.moleDigging, sfx.moleDived, sfx.moleMound, sfx.moleSurfaced].map((play) =>
      recipeOf((v) => play(v, 0)),
    );
    expect(new Set(recipes).size).toBe(4);
  });

  it('lets a vampire crumble to ash, which leaves nothing behind but is not a wet splat', () => {
    const bare = recipeOf((v) => sfx.enemyDied(v, 0, null));
    expect(recipeOf((v) => sfx.enemyDied(v, 0, null, 'vampire'))).not.toBe(bare);
    expect(recipeOf((v) => sfx.enemyDied(v, 0, null, 'zombie'))).toBe(bare);
  });
});
