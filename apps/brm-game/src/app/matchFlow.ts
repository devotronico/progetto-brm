/**
 * Plays a match: countdown → round → result, again and again until somebody has
 * won enough rounds - in the adventure, map after map until the last one is
 * cleared, a lost map played again - with the pause on top. Owns the in-match interface (HUD,
 * announcements, pause, results); the pure rules of the match are in match.ts.
 *
 * Online, the same flow plays what the relay sends (net/session.ts): the start of
 * the match and of every round, then the input frames, tick after tick. This
 * computer's players send their inputs to the relay and play them when they come
 * back in the frames, like everybody else's; nothing waits for them here.
 */
import { DT, TICK_RATE } from '../config';
import {
  GAMEPAD_DEVICES,
  KEYBOARD_DEVICES,
  SLOT_LOOKS,
  WORLD_TRACKS,
  type AudioManager,
  type BotDifficulty,
  type DeviceId,
  type GameRenderer,
  type InputManager,
  type MatchSettings,
  type MenuAction,
  type Participant,
  type ScreenId,
} from '../contracts';
import {
  CHECK_TICKS,
  IDLE_INPUT,
  INPUT_CHARGE,
  encodeInput,
  type ClientMessage,
  type EndReason,
  type NetMatchSettings,
} from '../net/protocol';
import type { FeedEntry, Queue } from '../net/session';
import { ADVENTURE_WORLDS, MAPS_PER_WORLD } from '../sim/adventure';
import { createGame, hashState } from '../sim/game';
import { NO_OWNER, type ArenaDef, type GameEvent, type GameState } from '../sim/types';
import {
  adventureComplete,
  createMatch,
  freshSeed,
  handOverToBots,
  matchArena,
  matchWinner,
  netMatchSettings,
  participantTag,
  recordRound,
  roundConfig,
  roundRenderInfo,
  type MatchState,
} from './match';
import type { VoiceView } from './room';
import { createDrivers, createNetDrivers, stepNetRound, stepRound, type BotFactory, type PlayerDriver } from './round';
import { T } from './strings';
import {
  COUNTDOWN,
  MAX_STEPS_PER_FRAME,
  PLAYOUT,
  ROUND_END,
  advanceClock,
  advancePlayout,
  countdownNumber,
  countdownStep,
} from './timing';
import type { UiFeedback } from './ui/focusGroup';
import { createHud } from './ui/hud';
import { createPauseOverlay } from './ui/pauseOverlay';
import { createResultPanels, type MatchRole } from './ui/resultPanels';
import { createStageOverlay } from './ui/stageOverlay';

export type MatchScreenId = Extract<
  ScreenId,
  'countdown' | 'playing' | 'paused' | 'roundEnd' | 'matchEnd' | 'settings'
>;

/** Where the players go when a match is left: online, 'room' keeps them in the room. */
export type MatchExit = 'lobby' | 'menu' | 'room';

/** Why an online match was left without the players choosing it. */
export type MatchNotice = 'desync' | 'lostTrack';

/** What an online match needs of the connection to its room (net/session.ts). */
export interface NetLink {
  /** This computer, as the relay calls it. */
  readonly peer: string | null;
  /** What the relay sent for the match, oldest first: the flow takes entries off the front as it plays them. */
  readonly feed: Queue<FeedEntry>;
  isHost(): boolean;
  send(message: ClientMessage): void;
}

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
  /** A notice for the players (online: somebody left). */
  notify(text: string): void;
  /** Online: the pause menu turns the microphone on or off. */
  onMic(): void;
  /** The match was finished or abandoned and its interface is gone. */
  onExit(target: MatchExit, notice?: MatchNotice): void;
  /** Adventure: stage `stage` (adventure.ts) has just been cleared, here or online - to keep the progress. */
  onStageCleared?(stage: number): void;
}

export interface MatchFlow {
  /** True from the first countdown until the players leave the match. */
  readonly active: boolean;
  /** True while the match is played online (startOnline). */
  readonly online: boolean;
  /** True while the pause freezes the round (the renderer then gets dt = 0). Never online. */
  readonly paused: boolean;
  /** Starts a match; `seed` fixes the first round. Throws on invalid settings. */
  start(settings: MatchSettings, seed?: number): void;
  /** Starts the online match at the front of the link's feed. */
  startOnline(link: NetLink): void;
  /** Drops the match at once and hides its interface. */
  stop(): void;
  /** Advances the match by `dt` seconds of real time; returns the interpolation alpha for the renderer. */
  update(dt: number): number;
  /** A navigation action from any device. */
  handle(action: MenuAction, device: DeviceId): void;
  screen(): MatchScreenId;
  state(): GameState | null;
  scores(): number[] | null;
  /** Debug: simulates up to `seconds` of the round at once, humans standing still. Returns the ticks run. Not online. */
  fastForward(seconds: number): number;
  /**
   * The players looked away (tab in the background, window without the focus) or came back.
   * Away pauses a running round; between rounds, the next one starts paused unless they
   * are back by then. Coming back never resumes by itself. Online nothing pauses: this
   * computer's players stand still while away.
   */
  setPageAway(away: boolean): void;
  /** Gamepads came or went: a round pauses when a seated human lost theirs (not online). */
  syncDevices(): void;
  /** Online: the computer of these participants left the room. */
  playersLeft(players: readonly number[]): void;
  /** Online: this computer's microphone and who is heard, for the HUD and the pause menu. */
  setVoices(voices: VoiceView): void;
  dispose(): void;
}

type Phase = 'countdown' | 'playing' | 'roundEnd' | 'matchEnd';

interface Round {
  readonly state: GameState;
  readonly drivers: readonly PlayerDriver[];
}

/** A participant of an online match played on this computer, with the input last sent for it. */
interface LocalPlayer {
  readonly index: number;
  readonly device: DeviceId;
}

interface Online {
  readonly link: NetLink;
  /** The computer of each participant, null for the CPUs: whose voice is whose. */
  peers: (string | null)[];
  /** The round being played, as the relay counts them (from 0). */
  round: number;
  /** The participants played on this computer. */
  local: LocalPlayer[];
  /** Input code last sent for each of them, charge press excluded. */
  readonly sent: Map<number, number>;
  /** Playback clock, in ticks (timing.ts, advancePlayout). */
  clock: number;
  /** Of the CPUs that take over the players of a computer that left. */
  difficulty: BotDifficulty;
  /** "Avanti" was already sent for this round. */
  nextSent: boolean;
  /** The page is hidden or without the focus: this computer's players stand still. */
  away: boolean;
  /** Role shown on the match result. */
  role: MatchRole;
}

/** Rumble of a human who has just been knocked out. */
const KNOCKOUT_RUMBLE = { strength: 0.9, milliseconds: 450 } as const;
/** … and of one whose automaton is back to life (adventure): softer, it says "your turn again". */
const REVIVAL_RUMBLE = { strength: 0.5, milliseconds: 220 } as const;

/** Of the steps a frame catches up on, only the last few are heard. */
const AUDIBLE_STEPS = 3;

/** Frames counted ahead at most: enough to know that a jump is due. */
const MAX_COUNTED_FRAMES = 1000;

const isKeyboard = (device: DeviceId): boolean => (KEYBOARD_DEVICES as readonly DeviceId[]).includes(device);

const DEVICES: readonly string[] = [...KEYBOARD_DEVICES, ...GAMEPAD_DEVICES];
const isDeviceId = (device: string): device is DeviceId => DEVICES.includes(device);

/**
 * Does this action stop a round that is counting down or running? Start does, from
 * anywhere; back only from a keyboard (Esc). On a pad, B sits right next to the
 * charge button: a player who hits it by mistake must not stop the game for everyone.
 */
const pausesRound = (action: MenuAction, device: DeviceId): boolean =>
  action === 'start' || (action === 'back' && isKeyboard(device));

const localPlayers = (participants: readonly Participant[]): LocalPlayer[] =>
  participants.flatMap((participant, index) =>
    participant.kind === 'human' ? [{ index, device: participant.device }] : [],
  );

export function createMatchFlow(options: MatchFlowOptions): MatchFlow {
  const { renderer, input, audio, feedback } = options;

  let match: MatchState | null = null;
  let arena: ArenaDef | null = null;
  let round: Round | null = null;
  let phase: Phase = 'countdown';
  /** The pause menu is open: offline it freezes the round, online the game goes on. */
  let pauseOpen = false;
  let settingsOpen = false;
  /** Set while the match is played online. */
  let net: Online | null = null;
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
  let voices: VoiceView = { mic: 'off', transmitting: false, unavailable: false, speaking: new Set() };
  /** Adventure: enemies each participant defeated and their hits on the generator, this round. */
  let tally = { enemies: [] as number[], strikes: [] as number[] };

  const hud = createHud();
  const stage = createStageOverlay();
  const results = createResultPanels({
    feedback,
    onNext: () => continueAfterRound(),
    onRematch: () => {
      if (net !== null) net.link.send({ type: 'rematch' });
      else if (match !== null) start(match.settings);
    },
    onLobby: () => {
      if (net !== null) net.link.send({ type: 'toRoom' });
      else leave('lobby');
    },
    onMenu: () => leave('menu'),
  });
  const pause = createPauseOverlay({
    feedback,
    onResume: () => resume(),
    onMic: () => options.onMic(),
    onSettings: () => {
      settingsOpen = true;
      pause.setCovered(true);
      options.openSettings(() => {
        settingsOpen = false;
        pause.setCovered(false);
      });
    },
    // Online, leaving the match is leaving the room.
    onQuit: () => leave(net === null ? 'lobby' : 'menu'),
  });
  options.mount.append(hud.el, stage.el, results.el, pause.el);

  // The arena must stay clear of the HUD, whatever the window size.
  function applyInsets(): void {
    renderer.setViewInsets({ top: hud.coveredTop(), right: 0, bottom: 0, left: 0 });
  }
  const hudObserver = new ResizeObserver(applyInsets);
  hudObserver.observe(hud.el);

  // ───────────────────────────── rounds ─────────────────────────────

  /** Puts a fresh round on stage: arena, HUD and the "Round N" card of the countdown. */
  function presentRound(current: MatchState, state: GameState): void {
    phase = 'countdown';
    accumulator = 0;
    alpha = 0;
    countdownElapsed = 0;
    countdownShown = -1;
    resultShown = false;
    renderer.setCameraMode('game');
    renderer.startRound(state, roundRenderInfo(current.settings, arena!));
    const count = current.settings.participants.length;
    tally = { enemies: new Array<number>(count).fill(0), strikes: new Array<number>(count).fill(0) };
    if (current.adventure !== null) hud.setStage(current.adventure.stage);
    hud.setScores(current.scores);
    hud.update(state);
    results.hide();
    stage.clear();
    if (current.adventure === null) {
      stage.showRound(T.round.label(current.roundsPlayed + 1));
    } else {
      const { stage: at } = current.adventure;
      stage.showRound(T.adventure.stage(Math.floor(at / MAPS_PER_WORLD), at % MAPS_PER_WORLD), arena!.name);
    }
    audio.playMusic(null);
  }

  function beginRound(): void {
    if (match === null || arena === null) return;
    const seed = pendingSeed ?? freshSeed();
    pendingSeed = undefined;
    // In the adventure every map has its arena.
    arena = matchArena(match);
    const state = createGame(roundConfig(match, arena, seed));
    round = { state, drivers: createDrivers(match.settings.participants, seed, options.createBot) };
    presentRound(match, state);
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
    // The adventure plays the music of the world: its tracks are named after the themes.
    const run = match?.adventure ?? null;
    const world = run === null ? undefined : ADVENTURE_WORLDS[Math.floor(run.stage / MAPS_PER_WORLD)];
    audio.playMusic(WORLD_TRACKS.find((track) => track === world?.theme) ?? 'battle');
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

  function count(list: number[], player: number | null): void {
    if (player !== null && player !== NO_OWNER && player >= 0 && player < list.length) list[player]! += 1;
  }

  function onGameEvent(event: GameEvent, live: boolean): void {
    if (event.type === 'enemyDied') {
      count(tally.enemies, event.killedBy);
    } else if (event.type === 'generatorHit') {
      count(tally.strikes, event.by);
    } else if (event.type === 'suddenDeathStarted') {
      audio.playMusic('finale');
      stage.showFinale();
    } else if ((event.type === 'playerDied' || event.type === 'playerRevived') && live) {
      const participant = match?.settings.participants[event.player];
      if (participant?.kind === 'human') {
        const rumble = event.type === 'playerDied' ? KNOCKOUT_RUMBLE : REVIVAL_RUMBLE;
        input.rumble(participant.device, rumble.strength, rumble.milliseconds);
      }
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
    const played = match.adventure?.stage ?? null;
    const outcome = state.adventure?.outcome ?? null;
    match = recordRound(match, {
      winner: state.winner,
      kills: state.players.map((player) => player.kills),
      ...(match.adventure === null ? {} : { outcome, enemies: tally.enemies, strikes: tally.strikes }),
    });
    phase = 'roundEnd';
    endElapsed = 0;
    resultShown = false;
    if (played === null) {
      renderer.celebrate(state.winner);
    } else if (outcome === 'cleared') {
      // The whole team cheers: whoever is still standing.
      renderer.celebrateTeam(state.players.flatMap((player, index) => (player.alive ? [index] : [])));
      options.onStageCleared?.(played);
    } else {
      renderer.celebrate(null);
    }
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
      if (match.adventure !== null) {
        if (adventureComplete(match)) {
          phase = 'matchEnd';
          results.showAdventureEnd(match, net?.role ?? 'local');
          audio.play('matchWin');
        } else {
          results.showStage(match);
          audio.play(match.adventure.lastOutcome === 'cleared' ? 'roundWin' : 'draw');
        }
        return;
      }
      const champion = matchWinner(match);
      if (champion !== null) {
        phase = 'matchEnd';
        results.showMatch(match, champion, net?.role ?? 'local');
        audio.play('matchWin');
      } else {
        results.showRound(match);
        audio.play(match.lastWinner === null ? 'draw' : 'roundWin');
      }
      return;
    }
    results.setRoundProgress(endElapsed / ROUND_END.autoContinue);
    // Online the relay starts the next round, for everybody at once.
    if (net === null && endElapsed >= ROUND_END.autoContinue) beginRound();
  }

  /** "Avanti" on the round result, by key or by click; too early a press is ignored. */
  function continueAfterRound(): void {
    if (phase !== 'roundEnd' || !resultShown || endElapsed < ROUND_END.confirmGuard) return;
    if (net === null) {
      feedback.confirm();
      beginRound();
    } else if (!net.nextSent) {
      // Online it starts the next round for everybody, as soon as the relay hears it.
      net.nextSent = true;
      feedback.confirm();
      net.link.send({ type: 'next', round: net.round });
    }
  }

  // ───────────────────────────── online ─────────────────────────────

  function startNetMatch(settings: NetMatchSettings): void {
    if (net === null) return;
    const next = createMatch(netMatchSettings(settings, net.link.peer ?? '', isDeviceId));
    match = next;
    arena = matchArena(next);
    round = null;
    phase = 'countdown';
    net.round = -1;
    net.peers = settings.participants.map((participant) => (participant.kind === 'human' ? participant.peer : null));
    net.local = localPlayers(next.settings.participants);
    net.difficulty = settings.difficulty;
    net.role = net.link.isHost() ? 'host' : 'guest';
    hud.setMatch(next);
    hud.setVisible(true);
    paintVoices();
    applyInsets();
    results.hide();
    stage.clear();
    audio.play('ready');
  }

  /** Whose voice is heard on the HUD - this computer's players while its microphone hears them - and the pause menu's entry. */
  function paintVoices(): void {
    pause.setMic(net === null ? null : voices.mic);
    if (net === null) return;
    const me = net.link.peer;
    hud.setSpeaking(
      net.peers.map((peer) => peer !== null && (peer === me ? voices.transmitting : voices.speaking.has(peer))),
    );
  }

  function beginNetRound(entry: Extract<FeedEntry, { type: 'round' }>): void {
    if (net === null || match === null || arena === null) return;
    // Every computer plays every round: one that is missing here means the thread is lost.
    if (entry.round !== match.roundsPlayed) return lostTrack();
    // So is a map of the adventure other than the one this computer is at.
    if ((match.adventure?.stage ?? null) !== (entry.stage ?? null)) return lostTrack();
    const run = match.adventure;
    const newcomers =
      run === null
        ? entry.bots.some((index) => match!.settings.participants[index]?.kind !== 'bot')
        : entry.bots.some((index) => !run.out.includes(index));
    if (newcomers) {
      // In the adventure nobody takes their place: they are out (handOverToBots).
      match = handOverToBots(match, entry.bots, net.difficulty);
      net.local = localPlayers(match.settings.participants);
      hud.setMatch(match);
    }
    arena = matchArena(match);
    const state = createGame(roundConfig(match, arena, entry.seed));
    round = { state, drivers: createNetDrivers(match.settings.participants, entry.seed, options.createBot) };
    net.round = entry.round;
    net.clock = 0;
    net.nextSent = false;
    // The relay starts every round with everybody standing still.
    net.sent.clear();
    for (const player of net.local) net.sent.set(player.index, IDLE_INPUT);
    presentRound(match, state);
  }

  /** Frames of the round in progress waiting at the front of the feed. */
  function bufferedFrames(link: NetLink, roundNumber: number): number {
    let count = 0;
    for (let entry = link.feed.peek(count); count < MAX_COUNTED_FRAMES; entry = link.feed.peek(count)) {
      if (entry?.type !== 'frame' || entry.round !== roundNumber) break;
      count += 1;
    }
    return count;
  }

  /**
   * Plays the control entries at the front of the feed: a new match, a new round, the end.
   * Stops at the frames of the round in progress, which the playback takes at its own pace.
   * Returns false when the match was left.
   */
  function drainFeed(online: Online): boolean {
    const { feed } = online.link;
    for (let entry = feed.peek(); entry !== undefined; entry = feed.peek()) {
      const playing = round !== null && (phase === 'countdown' || phase === 'playing');
      if (entry.type === 'frame') {
        if (playing && entry.round === online.round) return true;
        // What the relay sent after the end of a round that is over here.
        feed.shift();
        continue;
      }
      // A new round or match before this one ended here: this computer went its own way.
      if (playing && entry.type !== 'ended') {
        lostTrack();
        return false;
      }
      feed.shift();
      if (entry.type === 'match') startNetMatch(entry.settings);
      else if (entry.type === 'round') beginNetRound(entry);
      else {
        endNetMatch(entry.reason);
        return false;
      }
      if (net === null) return false;
    }
    return true;
  }

  /** Sends what this computer's players do, when it changed. Still while away or in the pause menu. */
  function sendInputs(online: Online): void {
    const still = pauseOpen || online.away;
    for (const { index, device } of online.local) {
      const code = still ? IDLE_INPUT : encodeInput(input.sample(device));
      const held = code & ~INPUT_CHARGE;
      if (code === held && online.sent.get(index) === held) continue;
      online.link.send({ type: 'input', round: online.round, player: index, code });
      online.sent.set(index, held);
    }
  }

  function stepNet(online: Online, frame: readonly number[], audible: boolean): void {
    if (round === null) return;
    const { state } = round;
    const events = stepNetRound(state, round.drivers, frame);
    renderer.syncTick(state, events);
    if (audible) audio.handleGameEvents(events, state);
    for (const event of events) onGameEvent(event, audible);
    if (state.phase === 'over') {
      const outcome = state.adventure?.outcome ?? null;
      online.link.send({
        type: 'over',
        round: online.round,
        tick: state.tick,
        winner: state.winner,
        hash: hashState(state),
        ...(outcome === null ? {} : { outcome }),
      });
      finishRound(state);
    } else if (state.tick % CHECK_TICKS === 0) {
      online.link.send({ type: 'check', round: online.round, tick: state.tick, hash: hashState(state) });
    }
  }

  function playFrames(online: Online, dt: number): void {
    if (round === null) return;
    const advance = advancePlayout(online.clock, dt, bufferedFrames(online.link, online.round));
    online.clock = advance.clock;
    alpha = advance.alpha;
    for (let done = 0; done < advance.steps && phase === 'playing'; done++) {
      const entry = online.link.feed.shift();
      if (entry?.type !== 'frame' || entry.tick !== round.state.tick + 1) return lostTrack();
      stepNet(online, entry.inputs, advance.steps - done <= AUDIBLE_STEPS);
      if (net === null) return;
    }
    hud.update(round.state);
  }

  function updateOnline(online: Online, dt: number): void {
    if (!drainFeed(online) || round === null) return;
    const role: MatchRole = online.link.isHost() ? 'host' : 'guest';
    if (role !== online.role) {
      online.role = role;
      results.setRole(role);
    }
    if (phase === 'countdown') {
      tickCountdown(dt);
      // Behind the others (back from a stall): no time for a countdown.
      if (phase === 'countdown' && bufferedFrames(online.link, online.round) > PLAYOUT.jump) beginPlay();
    }
    if (phase === 'playing') {
      sendInputs(online);
      playFrames(online, dt);
    } else if (phase === 'roundEnd') {
      tickRoundEnd(dt);
    } else if (phase === 'matchEnd') {
      endElapsed += dt;
    }
  }

  function endNetMatch(reason: EndReason): void {
    leave('room', reason === 'desync' ? 'desync' : undefined);
  }

  /** This computer can no longer follow the match: it leaves the room. */
  function lostTrack(): void {
    leave('menu', 'lostTrack');
  }

  // ───────────────────────────── pause ─────────────────────────────

  function pauseRound(note: string | null): void {
    if (pauseOpen || (phase !== 'countdown' && phase !== 'playing')) return;
    pauseOpen = true;
    audio.play('pause');
    if (net === null) {
      audio.setPaused(true);
      pause.setQuitDetail(T.pause.quitDetail);
      pause.open(note);
    } else {
      pause.setQuitDetail(match?.adventure == null ? T.online.quitDetail : T.adventure.quitDetail);
      pause.open(T.online.pauseNote);
      if (phase === 'playing') sendInputs(net);
    }
  }

  function resume(): void {
    if (!pauseOpen) return;
    pauseOpen = false;
    pause.close();
    if (net === null) audio.setPaused(false);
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
    // Online nothing waits: a lost controller only leaves its player standing still.
    if (match === null || net !== null) return;
    const note = lostPadNote();
    if (pauseOpen) pause.setNote(note);
    else if (note !== null) pauseRound(note);
  }

  // ───────────────────────────── lifecycle ─────────────────────────────

  function start(settings: MatchSettings, seed?: number): void {
    const next = createMatch(settings);
    stop();
    match = next;
    arena = matchArena(next);
    pendingSeed = seed;
    hud.setMatch(match);
    hud.setVisible(true);
    applyInsets();
    beginRound();
  }

  function startOnline(link: NetLink): void {
    if (link.feed.peek()?.type !== 'match') return;
    stop();
    net = {
      link,
      peers: [],
      round: -1,
      local: [],
      sent: new Map(),
      clock: 0,
      difficulty: 'normal',
      nextSent: false,
      away: false,
      role: link.isHost() ? 'host' : 'guest',
    };
    drainFeed(net);
  }

  function stop(): void {
    if (pauseOpen && net === null) audio.setPaused(false);
    match = null;
    arena = null;
    round = null;
    net = null;
    pauseOpen = false;
    settingsOpen = false;
    awayBetweenRounds = false;
    hud.setVisible(false);
    hud.setSpeaking([]);
    pause.setMic(null);
    stage.clear();
    results.hide();
    pause.close();
    applyInsets();
  }

  function leave(target: MatchExit, notice?: MatchNotice): void {
    stop();
    options.onExit(target, notice);
  }

  return {
    get active(): boolean {
      return match !== null;
    },
    get online(): boolean {
      return net !== null;
    },
    get paused(): boolean {
      return pauseOpen && net === null;
    },
    start,
    startOnline,
    stop,

    update(dt: number): number {
      if (net !== null) {
        updateOnline(net, dt);
        stage.update(dt);
        return alpha;
      }
      if (match === null || pauseOpen) return alpha;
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
      if (pauseOpen) {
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
      return pauseOpen ? 'paused' : phase;
    },

    state: () => round?.state ?? null,
    scores: () => (match === null ? null : [...match.scores]),

    fastForward(seconds: number): number {
      if (match === null || round === null || pauseOpen || net !== null) return 0;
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
      if (net !== null) {
        net.away = away;
        // The relay keeps the last input it heard: this computer's players must stop at once.
        if (away && phase === 'playing') sendInputs(net);
        return;
      }
      if (!away) {
        awayBetweenRounds = false;
      } else if (phase === 'countdown' || phase === 'playing') {
        pauseRound(null);
      } else {
        awayBetweenRounds = true;
      }
    },
    syncDevices,

    setVoices(next: VoiceView): void {
      voices = next;
      paintVoices();
    },

    playersLeft(players: readonly number[]): void {
      if (match === null) return;
      for (const index of players) {
        const participant = match.settings.participants[index];
        if (participant === undefined) continue;
        const look = SLOT_LOOKS[participant.slot] ?? SLOT_LOOKS[0]!;
        const say = match.adventure === null ? T.online.playerLeft : T.adventure.playerLeft;
        options.notify(say(participantTag(participant), look.name));
      }
    },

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
