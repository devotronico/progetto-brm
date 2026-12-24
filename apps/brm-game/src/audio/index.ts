/**
 * Web Audio sound and music, synthesised at run time (no audio files).
 *
 * Graph:  sfx bus ─────────────────┐
 *         music bus ─ low-pass ────┴─ master ─ limiter ─ speakers
 *
 * The AudioContext is created lazily by unlock() (browsers want a user gesture);
 * until then, and wherever Web Audio is missing, every method is a silent no-op.
 */
import type { AudioManager, AudioVolumes, MusicTrack, SoundName } from '../contracts';
import type { GameEvent, GameState } from '../sim/types';
import { MusicPlayer } from './music';
import * as sfx from './sfx';
import { createNoiseBuffer, type Voice } from './synth';

/** The music sits under the effects even with both sliders at the same value. */
const MUSIC_LEVEL = 0.7;
const SFX_LEVEL = 0.8;
const PAUSED_MUSIC = 0.25;
const OPEN_FILTER_HZ = 18000;
const MUFFLED_FILTER_HZ = 650;
/** Blasts that start within this window count as simultaneous. */
const CROWD_WINDOW = 0.09;
/** Within this window a trap sound of the same kind plays only once: two graves warning together sound as one. */
const TRAP_WINDOW = 0.15;

type ContextCtor = typeof AudioContext;

function findContextCtor(): ContextCtor | null {
  const scope = globalThis as { AudioContext?: ContextCtor; webkitAudioContext?: ContextCtor };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

class WebAudioManager implements AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private voice: Voice | null = null;
  private music: MusicPlayer | null = null;

  private volumes: AudioVolumes = { master: 0.8, music: 0.7, sfx: 0.9 };
  private wantedTrack: MusicTrack | null = null;
  private paused = false;
  private disposed = false;
  private recentBlasts: number[] = [];
  /** When each trap sound ('trapWarning:hands', …) last played. */
  private recentTraps = new Map<string, number>();

  unlock(): void {
    if (this.disposed) return;
    if (!this.ctx) this.build();
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().then(
        () => this.music?.play(this.wantedTrack),
        () => undefined,
      );
    } else {
      this.music?.play(this.wantedTrack);
    }
  }

  setVolumes(volumes: AudioVolumes): void {
    this.volumes = { master: clamp01(volumes.master), music: clamp01(volumes.music), sfx: clamp01(volumes.sfx) };
    this.applyLevels();
  }

  playMusic(track: MusicTrack | null): void {
    this.wantedTrack = track;
    if (this.ctx?.state === 'running') this.music?.play(track);
  }

  play(sound: SoundName): void {
    const voice = this.liveVoice();
    if (voice) sfx.ONE_SHOTS[sound](voice);
  }

  handleGameEvents(events: readonly GameEvent[], state: GameState): void {
    if (events.length === 0) return;
    const voice = this.liveVoice();
    if (!voice) return;
    const span = Math.max(1, state.cols - 1);
    const panOf = (x: number): number => ((x / span) * 2 - 1) * 0.6;
    for (const event of events) {
      switch (event.type) {
        case 'bombPlaced':
          sfx.bombPlaced(voice, panOf(event.cx));
          break;
        case 'bombKicked':
          sfx.bombKicked(voice, panOf(event.cx));
          break;
        case 'bombStopped':
          sfx.bombStopped(voice, panOf(event.cx));
          break;
        case 'explosion':
          sfx.explosion(
            voice,
            panOf(event.cx),
            0.75 + 0.06 * Math.min(9, event.range),
            this.crowd(voice.ctx.currentTime),
          );
          break;
        case 'crateIgnited':
          sfx.crateIgnited(voice, panOf(event.cx));
          break;
        case 'pickupSpawned':
          sfx.pickupSpawned(voice, panOf(event.cx), event.kind);
          break;
        case 'pickupCollected':
          sfx.pickupCollected(voice, panOf(event.cx), event.kind);
          break;
        case 'pickupDestroyed':
          sfx.pickupDestroyed(voice, panOf(event.cx));
          break;
        case 'enemySpotted':
          sfx.enemySpotted(voice, panOf(event.x), event.kind);
          break;
        case 'enemyDied':
          sfx.enemyDied(voice, panOf(event.x), event.puddle, event.kind);
          break;
        case 'enemySplit':
          sfx.enemySplit(voice, panOf(event.x));
          break;
        case 'mummySheltered':
          sfx.mummySheltered(voice, panOf(event.cx));
          break;
        case 'mummyUncovered':
          sfx.mummyUncovered(voice, panOf(event.cx));
          break;
        case 'ghostFaded':
          sfx.ghostFaded(voice, panOf(event.x));
          break;
        case 'ghostSolid':
          sfx.ghostSolid(voice, panOf(event.x));
          break;
        case 'ghostRevived':
          sfx.ghostRevived(voice, panOf(event.cx));
          break;
        case 'vampireMisted':
          sfx.vampireMisted(voice, panOf(event.x));
          break;
        case 'vampireReformed':
          sfx.vampireReformed(voice, panOf(event.x));
          break;
        case 'batRisen':
          sfx.batRisen(voice, panOf(event.x));
          break;
        case 'playerDrained':
          sfx.playerDrained(voice, panOf(event.x));
          break;
        case 'snowmanAiming':
          sfx.snowmanAiming(voice, panOf(event.cx));
          break;
        case 'snowballThrown':
          sfx.snowballThrown(voice, panOf(event.cx));
          break;
        case 'snowballBurst':
          // The ice closing around whoever it hit has a sound of its own.
          if (!events.some((e) => e.type === 'playerFrozen' && e.player === event.player)) {
            sfx.snowballBurst(voice, panOf(event.x), event.melted);
          }
          break;
        case 'playerFrozen':
          sfx.playerFrozen(voice, panOf(event.x));
          break;
        case 'playerThawed':
          sfx.playerThawed(voice, panOf(event.x));
          break;
        case 'playerSlipped':
          sfx.playerSlipped(voice, panOf(event.cx));
          break;
        case 'moleDigging':
          sfx.moleDigging(voice, panOf(event.cx));
          break;
        case 'moleDived':
          sfx.moleDived(voice, panOf(event.cx));
          break;
        case 'moleMound':
          sfx.moleMound(voice, panOf(event.cx));
          break;
        case 'moleSurfaced':
          sfx.moleSurfaced(voice, panOf(event.cx));
          break;
        case 'holeClosed':
          sfx.holeClosed(voice, panOf(event.cx));
          break;
        case 'crateRaised':
          sfx.crateRaised(voice, panOf(event.cx));
          break;
        case 'missileFired':
          sfx.missileFired(voice, panOf(event.cx));
          break;
        case 'robotKicked':
          sfx.robotKicked(voice, panOf(event.cx));
          break;
        case 'alienAiming':
          sfx.alienAiming(voice, panOf(event.cx));
          break;
        case 'laserFired':
          sfx.laserFired(voice, panOf(event.cx), event.player !== null);
          break;
        case 'alienTeleported':
          sfx.alienTeleported(voice, panOf(event.fromX), panOf(event.cx));
          break;
        case 'playerTeleported':
          sfx.playerTeleported(voice, panOf(event.fromX), panOf(event.cx));
          break;
        case 'playerZombified':
          sfx.playerZombified(voice, panOf(event.cx));
          break;
        case 'playerRevived':
          sfx.playerRevived(voice, panOf(event.cx));
          break;
        case 'playerCured':
          sfx.playerCured(voice, panOf(state.players[event.player]?.x ?? span / 2));
          break;
        case 'puddleCleared':
          sfx.puddleCleared(voice, panOf(event.cx), event.kind);
          break;
        case 'acidSpread':
          sfx.acidSpread(voice, panOf(event.cx));
          break;
        case 'playerSlowed':
          sfx.playerSlowed(voice, panOf(event.cx));
          break;
        case 'slimeRisen':
          sfx.slimeRisen(voice, panOf(event.cx));
          break;
        case 'shieldBroken':
          sfx.shieldBroken(voice, panOf(state.players[event.player]?.x ?? span / 2));
          break;
        case 'playerDied':
          sfx.playerDied(voice, panOf(event.x), event.cause);
          break;
        case 'suddenDeathStarted':
          sfx.suddenDeathStarted(voice);
          break;
        case 'ringWarning':
          sfx.ringWarning(voice);
          break;
        case 'ringCollapsed':
          sfx.ringCollapsed(voice);
          break;
        case 'enemySpawned':
          sfx.enemySpawned(voice, panOf(event.x), event.kind);
          break;
        case 'generatorHit': {
          const most = Math.max(1, state.adventure?.generator.maxHp ?? event.hp + 1);
          sfx.generatorHit(voice, panOf(event.cx), 1 - event.hp / most);
          break;
        }
        case 'generatorDestroyed':
          sfx.generatorDestroyed(voice, panOf(event.cx));
          break;
        case 'trapWarning':
          if (this.trapFree(`${event.type}:${event.kind}`, voice.ctx.currentTime)) {
            sfx.trapWarning(voice, panOf(event.cells[0]?.cx ?? span / 2), event.kind);
          }
          break;
        case 'trapStruck':
          if (this.trapFree(`${event.type}:${event.kind}`, voice.ctx.currentTime)) {
            sfx.trapStruck(voice, panOf(event.cells[0]?.cx ?? span / 2), event.kind);
          }
          break;
        case 'crateDestroyed':
        case 'roundEnding':
        case 'roundOver':
          break;
      }
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyLevels();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.music?.stop();
    this.music = null;
    this.voice = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined);
  }

  /** The voice to play on, or null while audio is locked, unavailable or disposed. */
  private liveVoice(): Voice | null {
    if (this.disposed || this.ctx?.state !== 'running') return null;
    return this.voice;
  }

  /** May a trap sound of this key play now? Records it when it may. */
  private trapFree(key: string, now: number): boolean {
    const last = this.recentTraps.get(key);
    if (last !== undefined && now - last >= 0 && now - last < TRAP_WINDOW) return false;
    this.recentTraps.set(key, now);
    return true;
  }

  /** How many other blasts started a moment ago (and records this one). */
  private crowd(now: number): number {
    this.recentBlasts = this.recentBlasts.filter((t) => now - t < CROWD_WINDOW);
    const others = this.recentBlasts.length;
    this.recentBlasts.push(now);
    return others;
  }

  private build(): void {
    const Ctor = findContextCtor();
    if (!Ctor) return;
    let ctx: AudioContext;
    try {
      ctx = new Ctor({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(ctx.destination);

    const master = ctx.createGain();
    master.connect(limiter);
    const sfxBus = ctx.createGain();
    sfxBus.connect(master);
    const musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = OPEN_FILTER_HZ;
    musicFilter.connect(master);
    const musicBus = ctx.createGain();
    musicBus.connect(musicFilter);

    const noise = createNoiseBuffer(ctx);
    this.ctx = ctx;
    this.master = master;
    this.sfxBus = sfxBus;
    this.musicBus = musicBus;
    this.musicFilter = musicFilter;
    this.voice = { ctx, out: sfxBus, noise };
    this.music = new MusicPlayer(ctx, musicBus, noise);
    this.applyLevels(true);
  }

  private applyLevels(immediately = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.musicBus || !this.sfxBus || !this.musicFilter) return;
    const now = ctx.currentTime;
    const glide = immediately ? 0.001 : 0.05;
    this.master.gain.setTargetAtTime(this.volumes.master, now, glide);
    this.sfxBus.gain.setTargetAtTime(this.volumes.sfx * SFX_LEVEL, now, glide);
    this.musicBus.gain.setTargetAtTime(this.volumes.music * MUSIC_LEVEL * (this.paused ? PAUSED_MUSIC : 1), now, glide);
    this.musicFilter.frequency.setTargetAtTime(this.paused ? MUFFLED_FILTER_HZ : OPEN_FILTER_HZ, now, 0.08);
  }
}

/** Creates the Web Audio sound + music manager (see AudioManager in contracts.ts). */
export function createAudioManager(): AudioManager {
  return new WebAudioManager();
}
