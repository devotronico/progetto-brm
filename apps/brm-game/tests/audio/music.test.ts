import { afterEach, describe, expect, it, vi } from 'vitest';
import { WORLD_TRACKS, type MusicTrack } from '../../src/contracts';
import { TRACKS, cycleSteps, scheduleStep, totalSteps } from '../../src/audio/music';
import { ADVENTURE_WORLDS } from '../../src/sim/adventure';
import { createNoiseBuffer } from '../../src/audio/synth';
import { FakeAudioContext, installFakeAudio } from './fakeAudio';

const TRACK_NAMES = Object.keys(TRACKS) as MusicTrack[];
const ADVENTURE_TRACKS = WORLD_TRACKS;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('music tracks', () => {
  it('has the tracks of the contract: the festival three and one per world of the adventure', () => {
    expect([...TRACK_NAMES].sort()).toEqual(
      [
        'astronave',
        'battle',
        'castello',
        'cimitero',
        'deserto',
        'fiaba',
        'finale',
        'laboratorio',
        'menu',
        'miniera',
        'montagna',
        'napoli',
        'villa',
      ].sort(),
    );
    expect([...WORLD_TRACKS]).toEqual(ADVENTURE_WORLDS.map((world) => world.theme));
  });

  it.each(TRACK_NAMES)('%s: every bar fills its steps with playable notes', (name) => {
    const def = TRACKS[name];
    expect(def.bars.length).toBeGreaterThanOrEqual(8);
    for (const [i, bar] of def.bars.entries()) {
      expect(bar.lead, `bar ${i}`).toHaveLength(def.stepsPerBar);
      expect(bar.lead[0], `bar ${i} starts with a note`).not.toBeNull();
      for (const pitch of bar.lead) {
        if (pitch === null) continue;
        expect(Number.isInteger(pitch)).toBe(true);
        expect(pitch + def.transpose).toBeGreaterThanOrEqual(55);
        expect(pitch + def.transpose).toBeLessThanOrEqual(96);
      }
      expect(bar.chord.bass + def.transpose).toBeGreaterThanOrEqual(36);
      expect(bar.chord.tones.every((tone) => Number.isInteger(tone))).toBe(true);
    }
  });

  it('loops last long enough not to grate: menu and battle cycles of at least half a minute', () => {
    const seconds = (name: MusicTrack): number => cycleSteps(TRACKS[name]) * TRACKS[name].stepSeconds;
    expect(seconds('menu')).toBeGreaterThanOrEqual(30);
    expect(seconds('battle')).toBeGreaterThanOrEqual(30);
    expect(seconds('finale')).toBeGreaterThanOrEqual(20);
    // A map of the adventure takes minutes: its loop lasts at least half a minute too.
    for (const name of ADVENTURE_TRACKS) expect(seconds(name), name).toBeGreaterThanOrEqual(30);
  });

  it('gives every world of the adventure a style of its own', () => {
    const styles = ADVENTURE_TRACKS.map((name) => TRACKS[name].style);
    expect(new Set(styles).size).toBe(ADVENTURE_TRACKS.length);
    for (const style of styles) {
      expect(style).not.toBe(TRACKS.menu.style);
      expect(style).not.toBe(TRACKS.battle.style);
    }
  });

  it('the finale is faster and higher than the battle', () => {
    expect(TRACKS.finale.stepSeconds).toBeLessThan(TRACKS.battle.stepSeconds);
    expect(TRACKS.finale.transpose).toBeGreaterThan(TRACKS.battle.transpose);
  });

  it("Napoli's tarantella runs in 6/8, quicker than the finale, and lands on its minor tonic", () => {
    const def = TRACKS.napoli;
    expect(def.stepsPerBar).toBe(6);
    expect(def.stepSeconds).toBeLessThan(TRACKS.finale.stepSeconds);
    const last = def.bars[def.bars.length - 1]!;
    // E minor: the tune and the bass end on E, over a chord with the minor third (G).
    expect(last.lead[0]! % 12).toBe(4);
    expect(last.chord.bass % 12).toBe(4);
    expect(last.chord.tones.map((tone) => tone % 12)).toContain(7);
  });

  it('the waltz of the haunted villa is in 3/4 and lands on its minor tonic', () => {
    const def = TRACKS.villa;
    expect(def.stepsPerBar).toBe(6);
    expect(def.stepSeconds).toBeGreaterThan(TRACKS.battle.stepSeconds);
    const last = def.bars[def.bars.length - 1]!;
    // G minor: the tune and the bass end on G, over a chord with the minor third (B flat).
    expect(last.lead[0]! % 12).toBe(7);
    expect(last.chord.bass % 12).toBe(7);
    expect(last.chord.tones.map((tone) => tone % 12)).toContain(10);
  });

  it('the sleigh ride of the mountain trots in G major, wanders off to C for the alphorn and comes home', () => {
    const def = TRACKS.montagna;
    expect(def.stepsPerBar).toBe(8);
    const last = def.bars[def.bars.length - 1]!;
    // G major: the tune and the bass end on G, over a chord with the major third (B).
    expect(last.lead[0]! % 12).toBe(7);
    expect(last.chord.bass % 12).toBe(7);
    expect(last.chord.tones.map((tone) => tone % 12)).toContain(11);
    expect(def.bars[def.bars.length / 2]!.chord.bass % 12).toBe(0);
  });

  it("the csárdás of the vampire's castle weeps in long notes, then runs, and lands on its minor tonic", () => {
    const def = TRACKS.castello;
    expect(def.stepsPerBar).toBe(8);
    const half = def.bars.length / 2;
    const notes = (bars: typeof def.bars): number => bars.flatMap((bar) => bar.lead).filter((p) => p !== null).length;
    expect(notes(def.bars.slice(half))).toBeGreaterThan(notes(def.bars.slice(0, half)) * 1.2);
    const last = def.bars[def.bars.length - 1]!;
    // C minor: the tune and the bass end on C, over a chord with the minor third (E flat).
    expect(last.lead[0]! % 12).toBe(0);
    expect(last.chord.bass % 12).toBe(0);
    expect(last.chord.tones.map((tone) => tone % 12)).toContain(3);
    // The raised fourth of the gypsy scale (F sharp) colours the tune.
    expect(def.bars.some((bar) => bar.lead.some((p) => p !== null && p % 12 === 6))).toBe(true);
  });

  it.each(TRACK_NAMES)(
    '%s: every step of the cycle schedules a bounded number of notes, never before its time',
    (name) => {
      installFakeAudio();
      const ctx = new FakeAudioContext();
      const band = {
        ctx: ctx as unknown as BaseAudioContext,
        out: ctx.destination as unknown as AudioNode,
        noise: createNoiseBuffer(ctx as unknown as BaseAudioContext),
      };
      const def = TRACKS[name];
      const steps = cycleSteps(def);
      expect(steps).toBe(totalSteps(def) * 2);
      let silentSteps = 0;
      for (let i = 0; i < steps; i++) {
        const at = 1 + i * def.stepSeconds;
        const before = ctx.sources.length;
        scheduleStep(band, def, i, at);
        const fresh = ctx.sources.slice(before);
        if (fresh.length === 0) silentSteps += 1;
        expect(fresh.length, `step ${i}`).toBeLessThanOrEqual(12);
        for (const source of fresh) {
          expect(source.startTime!).toBeGreaterThanOrEqual(at - 1e-9);
          expect(source.stopTime!).toBeGreaterThan(source.startTime!);
          expect(source.stopTime! - source.startTime!).toBeLessThan(4);
        }
      }
      expect(silentSteps).toBe(0);
    },
  );

  it('the second pass of the dance and adventure tracks is arranged differently from the first', () => {
    installFakeAudio();
    const voicesOf = (name: MusicTrack, from: number, count: number): string[] => {
      const ctx = new FakeAudioContext();
      const band = {
        ctx: ctx as unknown as BaseAudioContext,
        out: ctx.destination as unknown as AudioNode,
        noise: createNoiseBuffer(ctx as unknown as BaseAudioContext),
      };
      for (let i = from; i < from + count; i++) scheduleStep(band, TRACKS[name], i, 1 + i);
      return ctx.sources.map((source) =>
        source.kind === 'oscillator' ? `${(source as unknown as { type: string }).type}` : 'noise',
      );
    };
    for (const name of ['battle', 'finale', ...ADVENTURE_TRACKS] as const) {
      const bar = TRACKS[name].stepsPerBar;
      const first = voicesOf(name, 0, bar * 4);
      const second = voicesOf(name, totalSteps(TRACKS[name]), bar * 4);
      expect(second.join(','), name).not.toBe(first.join(','));
    }
  });
});
