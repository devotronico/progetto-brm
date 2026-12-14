/**
 * Plays a match: countdown → round → result, again and again until somebody has
 * won enough rounds, with the pause on top. Owns the in-match interface (HUD,
 * announcements, pause, results); the pure rules of the match are in match.ts.
 */
import { DT, TICK_RATE } from '../config';
import {
  KEYBOARD_DEVICES,
  SLOT_LOOKS,
  type AudioManager,
  type DeviceId,
  type GameRenderer,
  type InputManager,
  type MatchSettings,
  type MenuAction,
  type ScreenId,
} from '../contracts';
import { getArena } from '../sim/arenas';
import { createGame } from '../sim/game';
import type { ArenaDef, GameEvent, GameState } from '../sim/types';
import {
  createMatch,
  freshSeed,
  matchWinner,
  participantTag,
  recordRound,
  roundConfig,
  roundRenderInfo,
  type MatchState,
} from './match';
import { createDrivers, stepRound, type BotFactory, type PlayerDriver } from './round';
import { T } from './strings';
import { COUNTDOWN, MAX_STEPS_PER_FRAME, ROUND_END, advanceClock, countdownNumber, countdownStep } from './timing';
import type { UiFeedback } from './ui/focusGroup';
import { createHud } from './ui/hud';
import { createPauseOverlay } from './ui/pauseOverlay';
import { createResultPanels } from './ui/resultPanels';
import { createStageOverlay } from './ui/stageOverlay';

export type MatchScreenId = Extract<
  ScreenId,
  'countdown' | 'playing' | 'paused' | 'roundEnd' | 'matchEnd' | 'settings'
>;

/** Where the players go when a match is left. */
export type MatchExit = 'lobby' | 'menu';

export interface MatchFlowOptions {
  readonly renderer: GameRenderer;
  readonly input: InputManager;
  readonly audio: AudioManager;
  readonly createBot: BotFactory;
  readonly feedback: UiFeedback;
  /** The in-match interface is appended here. */
  readonly mount: HTMLElement;
  /** Shows the settings on top of the pause; `onClose` must be called when they are dismissed. */
  openSettings(onClose: () => void): void;
  /** The match was finished or abandoned and its interface is gone. */
  onExit(target: MatchExit): void;
}

export interface MatchFlow {
  /** True from the first countdown until the players leave the match. */
  readonly active: boolean;
  /** True while the pause freezes the round (the renderer then gets dt = 0). */
  readonly paused: boolean;
  /** Starts a match; `seed` fixes the first round. Throws on invalid settings. */
  start(settings: MatchSettings, seed?: number): void;
  /** Drops the match at once and hides its interface. */
  stop(): void;
  /** Advances the match by `dt` seconds of real time; returns the interpolation alpha for the renderer. */
  update(dt: number): number;
  /** A navigation action from any device. */
  handle(action: MenuAction, device: DeviceId): void;
  screen(): MatchScreenId;
  state(): GameState | null;
  scores(): number[] | null;
  /** Debug: simulates up to `seconds` of the round at once, humans standing still. Returns the ticks run. */
  fastForward(seconds: number): number;
  /**
   * The players looked away (tab in the background, window without the focus) or came back.
   * Away pauses a running round; between rounds, the next one starts paused unless they
   * are back by then. Coming back never resumes by itself.
   */
  setPageAway(away: boolean): void;
  /** Gamepads came or went: a round pauses when a seated human lost theirs. */
  syncDevices(): void;
  dispose(): void;
}

type Phase = 'countdown' | 'playing' | 'roundEnd' | 'matchEnd';

interface Round {
  readonly state: GameState;
  readonly drivers: readonly PlayerDriver[];
}

/** Rumble of a human who has just been knocked out. */
const KNOCKOUT_RUMBLE = { strength: 0.9, milliseconds: 450 } as const;

const isKeyboard = (device: DeviceId): boolean => (KEYBOARD_DEVICES as readonly DeviceId[]).includes(device);

/**
 * Does this action stop a round that is counting down or running? Start does, from
 * anywhere; back only from a keyboard (Esc). On a pad, B sits right next to the
 * charge button: a player who hits it by mistake must not stop the game for everyone.
 */
const pausesRound = (action: MenuAction, device: DeviceId): boolean =>
  action === 'start' || (action === 'back' && isKeyboard(device));

export function createMatchFlow(options: MatchFlowOptions): MatchFlow {
  const { renderer, input, audio, feedback } = options;

  let match: MatchState | null = null;
  let arena: ArenaDef | null = null;
  let round: Round | null = null;
  let phase: Phase = 'countdown';
  let paused = false;
  let settingsOpen = false;
  /** Seed imposed on the next round (debug), otherwise a fresh one is drawn. */
  let pendingSeed: number | undefined;
  let accumulator = 0;
  let alpha = 0;
  let countdownElapsed = 0;
  let countdownShown = -1;
  /** Seconds since the round ended, then since its result appeared. */
  let endElapsed = 0;
  let resultShown = false;
  /** The players looked away while no round was running: the next round must wait for them. */
  let awayBetweenRounds = false;

  const hud = createHud();
  const stage = createStageOverlay();
  const results = createResultPanels({
    feedback,
    onNext: () => continueAfterRound(),
    onRematch: () => {
      if (match !== null) start(match.settings);
    },
    onLobby: () => leave('lobby'),
    onMenu: () => leave('menu'),
  });
  const pause = createPauseOverlay({
    feedback,
    onResume: () => resume(),
    onSettings: () => {
      settingsOpen = true;
      pause.setCovered(true);
      options.openSettings(() => {
        settingsOpen = false;
        pause.setCovered(false);
      });
    },
    onQuit: () => leave('lobby'),
  });
  options.mount.append(hud.el, stage.el, results.el, pause.el);

  // The arena must stay clear of the HUD, whatever the window size.
  function applyInsets(): void {
    renderer.setViewInsets({ top: hud.coveredTop(), right: 0, bottom: 0, left: 0 });
  }
  const hudObserver = new ResizeObserver(applyInsets);
  hudObserver.observe(hud.el);

  // ───────────────────────────── rounds ─────────────────────────────

  function beginRound(): void {
    if (match === null || arena === null) return;
    const seed = pendingSeed ?? freshSeed();
    pendingSeed = undefined;
    const state = createGame(roundConfig(match, arena, seed));
    round = { state, drivers: createDrivers(match.settings.participants, seed, options.createBot) };
    phase = 'countdown';
    accumulator = 0;
    alpha = 0;
    countdownElapsed = 0;
    countdownShown = -1;
    resultShown = false;

    renderer.setCameraMode('game');
    renderer.startRound(state, roundRenderInfo(match.settings, arena));
    hud.setScores(match.scores);
    hud.update(state);
    results.hide();
    stage.clear();
    stage.showRound(T.round.label(match.roundsPlayed + 1));
    audio.playMusic(null);
    // A pad that went missing between two rounds is noticed here.
    syncDevices();
    // So are players who looked away while the result was up: the round waits for them.
    if (awayBetweenRounds) pauseRound(null);
    awayBetweenRounds = false;
  }

  function beginPlay(): void {
    phase = 'playing';
    accumulator = 0;
    stage.showGo();
    audio.play('go');
    audio.playMusic('battle');
    input.reset();
  }

  function tickCountdown(dt: number): void {
    countdownElapsed += dt;
    const step = countdownStep(countdownElapsed);
    if (step === countdownShown) return;
    countdownShown = step;
    if (step >= COUNTDOWN.count) {
      beginPlay();
    } else if (step >= 0) {
      stage.showCount(countdownNumber(step));
      audio.play('countdown');
    }
  }

  function onGameEvent(event: GameEvent, live: boolean): void {
    if (event.type === 'suddenDeathStarted') {
      audio.playMusic('finale');
      stage.showFinale();
    } else if (event.type === 'playerDied' && live) {
      const driver = round?.drivers[event.player];
      if (driver?.kind === 'human') input.rumble(driver.device, KNOCKOUT_RUMBLE.strength, KNOCKOUT_RUMBLE.milliseconds);
    }
  }

  /**
   * One simulation step. A live step samples the devices and is heard; a
   * fast-forward step leaves the humans still and makes no sound effects.
   */
  function step(live: boolean): void {
    if (round === null) return;
    const { state } = round;
    const events = stepRound(state, round.drivers, live ? input : null);
    renderer.syncTick(state, events);
    if (live) audio.handleGameEvents(events, state);
    for (const event of events) onGameEvent(event, live);
    if (live) hud.update(state);
    if (state.phase === 'over') finishRound(state);
  }

  function finishRound(state: GameState): void {
    if (match === null) return;
    match = recordRound(match, { winner: state.winner, kills: state.players.map((player) => player.kills) });
    phase = 'roundEnd';
    endElapsed = 0;
    resultShown = false;
    renderer.celebrate(state.winner);
    audio.playMusic(null);
    hud.update(state);
    hud.setScores(match.scores);
    stage.clear();
  }

  function tickRoundEnd(dt: number): void {
    if (match === null) return;
    endElapsed += dt;
    if (!resultShown) {
      if (endElapsed < ROUND_END.beat) return;
      resultShown = true;
      endElapsed = 0;
      const champion = matchWinner(match);
      if (champion !== null) {
        phase = 'matchEnd';
        results.showMatch(match, champion);
        audio.play('matchWin');
      } else {
        results.showRound(match);
        audio.play(match.lastWinner === null ? 'draw' : 'roundWin');
      }
      return;
    }
    results.setRoundProgress(endElapsed / ROUND_END.autoContinue);
    if (endElapsed >= ROUND_END.autoContinue) beginRound();
  }

  /** "Avanti" on the round result, by key or by click; too early a press is ignored. */
  function continueAfterRound(): void {
    if (phase !== 'roundEnd' || !resultShown || endElapsed < ROUND_END.confirmGuard) return;
    feedback.confirm();
    beginRound();
  }

  // ───────────────────────────── pause ─────────────────────────────

  function pauseRound(note: string | null): void {
    if (paused || (phase !== 'countdown' && phase !== 'playing')) return;
    paused = true;
    audio.play('pause');
    audio.setPaused(true);
    pause.open(note);
  }

  function resume(): void {
    if (!paused) return;
    paused = false;
    pause.close();
    audio.setPaused(false);
    input.reset();
  }

  /** Tells whose controller is missing, or null when every seated human has theirs. */
  function lostPadNote(): string | null {
    if (match === null) return null;
    for (const participant of match.settings.participants) {
      if (participant.kind !== 'human' || input.getDevice(participant.device).connected) continue;
      return T.pause.padLost(participantTag(participant), (SLOT_LOOKS[participant.slot] ?? SLOT_LOOKS[0]!).name);
    }
    return null;
  }

  function syncDevices(): void {
    if (match === null) return;
    const note = lostPadNote();
    if (paused) pause.setNote(note);
    else if (note !== null) pauseRound(note);
  }

  // ───────────────────────────── lifecycle ─────────────────────────────

  function start(settings: MatchSettings, seed?: number): void {
    const next = createMatch(settings);
    stop();
    match = next;
    arena = getArena(settings.arenaId);
    pendingSeed = seed;
    hud.setMatch(match);
    hud.setVisible(true);
    applyInsets();
    beginRound();
  }

  function stop(): void {
    if (paused) audio.setPaused(false);
    match = null;
    arena = null;
    round = null;
    paused = false;
    settingsOpen = false;
    awayBetweenRounds = false;
    hud.setVisible(false);
    stage.clear();
    results.hide();
    pause.close();
    applyInsets();
  }

  function leave(target: MatchExit): void {
    stop();
    options.onExit(target);
  }

  return {
    get active(): boolean {
      return match !== null;
    },
    get paused(): boolean {
      return paused;
    },
    start,
    stop,

    update(dt: number): number {
      if (match === null || paused) return alpha;
      if (phase === 'countdown') {
        tickCountdown(dt);
      } else if (phase === 'playing') {
        const advance = advanceClock(accumulator, dt, DT, MAX_STEPS_PER_FRAME);
        accumulator = advance.accumulator;
        alpha = advance.alpha;
        for (let i = 0; i < advance.steps && phase === 'playing'; i++) step(true);
      } else if (phase === 'roundEnd') {
        tickRoundEnd(dt);
      } else {
        // The match result only counts the time, for its confirm guard.
        endElapsed += dt;
      }
      stage.update(dt);
      return alpha;
    },

    handle(action: MenuAction, device: DeviceId): void {
      if (match === null) return;
      // Somebody pressed something: the players are here.
      awayBetweenRounds = false;
      if (paused) {
        pause.handle(action);
        return;
      }
      switch (phase) {
        case 'countdown':
        case 'playing':
          if (pausesRound(action, device)) pauseRound(null);
          break;
        case 'roundEnd':
          if (action === 'confirm' || action === 'start') continueAfterRound();
          break;
        case 'matchEnd':
          if ((action === 'confirm' || action === 'start') && endElapsed < ROUND_END.confirmGuard) break;
          results.handleMatch(action);
          break;
      }
    },

    screen(): MatchScreenId {
      if (settingsOpen) return 'settings';
      return paused ? 'paused' : phase;
    },

    state: () => round?.state ?? null,
    scores: () => (match === null ? null : [...match.scores]),

    fastForward(seconds: number): number {
      if (match === null || round === null || paused) return 0;
      if (phase === 'countdown') beginPlay();
      if (phase !== 'playing') return 0;
      const limit = Math.max(0, Math.round(seconds * TICK_RATE));
      let ticks = 0;
      while (ticks < limit && phase === 'playing') {
        step(false);
        // The announcements age with the skipped time: no "VIA!" lingering a minute into the round.
        stage.update(DT);
        ticks += 1;
      }
      hud.update(round.state);
      return ticks;
    },

    setPageAway(away: boolean): void {
      if (match === null) return;
      if (!away) {
        awayBetweenRounds = false;
      } else if (phase === 'countdown' || phase === 'playing') {
        pauseRound(null);
      } else {
        awayBetweenRounds = true;
      }
    },
    syncDevices,

    dispose(): void {
      hudObserver.disconnect();
      stop();
      hud.el.remove();
      stage.el.remove();
      results.el.remove();
      pause.el.remove();
    },
  };
}
