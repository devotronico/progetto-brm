/**
 * The match around the rounds: who takes part, where they spawn, the score and
 * who wins - or, in the adventure, which map comes next and when it is over.
 * Pure data in, pure data out - the flow that plays it is matchFlow.ts.
 */
import {
  SLOT_COUNT,
  type BotDifficulty,
  type DeviceId,
  type MatchSettings,
  type Participant,
  type RoundRenderInfo,
} from '../contracts';
import type { NetMatchSettings } from '../net/protocol';
import { ADVENTURE_STAGES, MAPS_PER_WORLD, adventureStage, isAdventureStage, worldStart } from '../sim/adventure';
import { getArena } from '../sim/arenas';
import { mapIssue } from '../sim/customMaps';
import type { AdventureOutcome, ArenaDef, GameConfig } from '../sim/types';
import { T } from './strings';

export interface MatchState {
  readonly settings: MatchSettings;
  /** Rounds won, index-aligned with `settings.participants`. */
  readonly scores: readonly number[];
  /** Knock-outs inflicted over the whole match, index-aligned with `settings.participants`. */
  readonly knockouts: readonly number[];
  /** Rounds finished so far, draws included. */
  readonly roundsPlayed: number;
  /** Winner of the latest finished round; null after a draw and before the first round ends. */
  readonly lastWinner: number | null;
  /** Adventure (null in a battle): where it is and how it went. */
  readonly adventure: AdventureRun | null;
}

/** The adventure so far. */
export interface AdventureRun {
  /** The stage being played (adventure.ts); ADVENTURE_STAGES once the last map is cleared. */
  readonly stage: number;
  /** Tries of the current map so far, the one being played included. */
  readonly tries: number;
  /** How the latest map ended; null before the first one ends. */
  readonly lastOutcome: AdventureOutcome | null;
  /** Enemies each participant defeated, over the whole adventure. */
  readonly enemies: readonly number[];
  /** Blasts of each participant that hit an enemy generator, over the whole adventure. */
  readonly strikes: readonly number[];
  /** Participants who left the match (online): from the next map they start out. */
  readonly out: readonly number[];
}

export interface RoundResult {
  /** Index of the participant who won, or null for a draw. */
  winner: number | null;
  /** Knock-outs each participant inflicted during the round. */
  kills: readonly number[];
  /** Adventure: how the map ended, the enemies each participant defeated and their hits on the generator. */
  outcome?: AdventureOutcome | null;
  enemies?: readonly number[];
  strikes?: readonly number[];
}

/** The first thing wrong with these settings, or null when a match can be played with them. */
export function settingsProblem(settings: MatchSettings): string | null {
  const count = settings.participants.length;
  if (count < 1 || count > SLOT_COUNT) return `a match needs 1 to ${SLOT_COUNT} participants, got ${count}`;
  const seats = new Set<number>();
  for (const participant of settings.participants) {
    const { slot } = participant;
    if (!Number.isInteger(slot) || slot < 0 || slot >= SLOT_COUNT) return `invalid seat ${slot}`;
    if (seats.has(slot)) return `seat ${slot} is taken twice`;
    seats.add(slot);
  }
  if (!Number.isInteger(settings.roundsToWin) || settings.roundsToWin < 1) {
    return `invalid number of rounds to win: ${settings.roundsToWin}`;
  }
  if (!Number.isFinite(settings.roundSeconds) || settings.roundSeconds < 0) {
    return `invalid round length: ${settings.roundSeconds}`;
  }
  const { adventure, arena } = settings;
  if (adventure !== undefined) {
    const { startStage } = adventure;
    if (!isAdventureStage(startStage) || startStage % MAPS_PER_WORLD !== 0)
      return `invalid start of the adventure: ${startStage}`;
    if (settings.participants.some((participant) => participant.kind === 'bot')) return 'no CPU plays the adventure';
    if (arena !== undefined || settings.arenaId !== adventureStage(startStage).arena.id) {
      return `the adventure does not start on ${settings.arenaId}`;
    }
  }
  if (arena !== undefined) {
    if (arena.id !== settings.arenaId) return `the map ${arena.id} is not the arena ${settings.arenaId}`;
    const issue = mapIssue(arena);
    if (issue !== null) return `the map ${arena.id} cannot be played: ${issue.problem}`;
  }
  return null;
}

export function createMatch(settings: MatchSettings): MatchState {
  const problem = settingsProblem(settings);
  if (problem !== null) throw new Error(`Invalid match settings: ${problem}`);
  const count = settings.participants.length;
  return {
    settings: { ...settings, participants: settings.participants.map((participant) => ({ ...participant })) },
    scores: new Array<number>(count).fill(0),
    knockouts: new Array<number>(count).fill(0),
    roundsPlayed: 0,
    lastWinner: null,
    adventure:
      settings.adventure === undefined
        ? null
        : {
            stage: settings.adventure.startStage,
            tries: 1,
            lastOutcome: null,
            enemies: new Array<number>(count).fill(0),
            strikes: new Array<number>(count).fill(0),
            out: [],
          },
  };
}

/** The arena of the next round: the match's, or in the adventure the map of the current stage. */
export function matchArena(match: MatchState): ArenaDef {
  const { settings, adventure } = match;
  if (adventure !== null) return adventureStage(Math.min(adventure.stage, ADVENTURE_STAGES - 1)).arena;
  return settings.arena ?? getArena(settings.arenaId);
}

/** Has the adventure been won: every map up to the last one cleared? */
export const adventureComplete = (match: MatchState): boolean =>
  match.adventure !== null && match.adventure.stage >= ADVENTURE_STAGES;

/**
 * Spawn point of every participant for a round (0-based). Two players always
 * take the far-apart spawns 0 and 1 and swap sides every round; three or four
 * rotate through all the corners.
 */
export function roundSpawns(participantCount: number, roundIndex: number): number[] {
  const pool = participantCount <= 2 ? 2 : SLOT_COUNT;
  return Array.from({ length: participantCount }, (_, index) => (index + roundIndex) % pool);
}

/**
 * The match after a round: a draw gives nobody a point, knock-outs always count. In the
 * adventure a cleared map moves on to the next stage, a lost one is tried again.
 */
export function recordRound(match: MatchState, result: RoundResult): MatchState {
  return {
    settings: match.settings,
    scores: match.scores.map((score, index) => (index === result.winner ? score + 1 : score)),
    knockouts: match.knockouts.map((total, index) => total + (result.kills[index] ?? 0)),
    roundsPlayed: match.roundsPlayed + 1,
    lastWinner: result.winner,
    adventure: match.adventure === null ? null : recordStage(match.adventure, result),
  };
}

function recordStage(run: AdventureRun, result: RoundResult): AdventureRun {
  const cleared = result.outcome === 'cleared';
  return {
    stage: cleared ? run.stage + 1 : run.stage,
    tries: cleared ? 1 : run.tries + 1,
    lastOutcome: result.outcome ?? 'failed',
    enemies: run.enemies.map((total, index) => total + (result.enemies?.[index] ?? 0)),
    strikes: run.strikes.map((total, index) => total + (result.strikes?.[index] ?? 0)),
    out: run.out,
  };
}

/**
 * Where the stage that has just been played - before `recordRound` moved on - sits: world and
 * map (from 0). For the result of a map.
 */
export function playedStage(match: MatchState): { world: number; map: number } | null {
  const run = match.adventure;
  if (run === null) return null;
  const stage = run.lastOutcome === 'cleared' ? run.stage - 1 : run.stage;
  return { world: Math.floor(stage / MAPS_PER_WORLD), map: stage % MAPS_PER_WORLD };
}

/** The first stage of the world of a stage. */
export const stageWorldStart = (stage: number): number => worldStart(Math.floor(stage / MAPS_PER_WORLD));

/** Index of the participant who has won the match, or null while it is still open. */
export function matchWinner(match: MatchState): number | null {
  const index = match.scores.findIndex((score) => score >= match.settings.roundsToWin);
  return index >= 0 ? index : null;
}

/** Participant indices from the best placed to the worst: rounds won, then knock-outs, then seat (the adventure: see below). */
export function standings(match: MatchState): number[] {
  const { participants } = match.settings;
  // In the adventure: by enemies defeated, then by hits on the generators.
  const first = match.adventure?.enemies ?? match.scores;
  const second = match.adventure?.strikes ?? match.knockouts;
  return participants
    .map((_, index) => index)
    .sort(
      (a, b) =>
        (first[b] ?? 0) - (first[a] ?? 0) ||
        (second[b] ?? 0) - (second[a] ?? 0) ||
        participants[a]!.slot - participants[b]!.slot,
    );
}

/** Short tag of a participant: "G1" … "G4" by seat for humans, here or online; "CPU" for bots. */
export function participantTag(participant: Participant): string {
  return participant.kind === 'bot' ? T.tags.cpu : T.tags.human(participant.slot);
}

export function roundRenderInfo(settings: MatchSettings, arena: ArenaDef): RoundRenderInfo {
  return {
    arena,
    players: settings.participants.map((participant) => ({
      slot: participant.slot,
      label: participantTag(participant),
      isBot: participant.kind === 'bot',
    })),
  };
}

/**
 * Configuration of the next round of a match. In the adventure everybody starts on their
 * own spawn point, side by side, with no time limit; who left is out.
 */
export function roundConfig(match: MatchState, arena: ArenaDef, seed: number): GameConfig {
  const { participants, roundSeconds } = match.settings;
  const { adventure } = match;
  if (adventure !== null) {
    return {
      arena,
      players: participants.map((participant, index) => ({
        slot: participant.slot,
        spawn: index,
        ...(adventure.out.includes(index) ? { out: true } : {}),
      })),
      seed,
      roundSeconds: 0,
    };
  }
  const spawns = roundSpawns(participants.length, match.roundsPlayed);
  return {
    arena,
    players: participants.map((participant, index) => ({ slot: participant.slot, spawn: spawns[index]! })),
    seed,
    roundSeconds,
  };
}

/**
 * The settings of an online match as this computer plays it: its own players on
 * their devices, the players of the other computers as remote participants.
 */
export function netMatchSettings(
  settings: NetMatchSettings,
  peer: string,
  isDevice: (device: string) => device is DeviceId,
): MatchSettings {
  const participants = settings.participants.map((participant): Participant => {
    if (participant.kind === 'bot') return { ...participant };
    if (participant.peer === peer && isDevice(participant.device)) {
      return { kind: 'human', slot: participant.slot, device: participant.device };
    }
    return { kind: 'remote', slot: participant.slot };
  });
  if (settings.mode === 'adventure') {
    const startStage = worldStart(settings.world);
    return {
      participants,
      arenaId: adventureStage(startStage).arena.id,
      roundsToWin: 1,
      roundSeconds: 0,
      adventure: { startStage },
    };
  }
  const { arenaId, roundsToWin, roundSeconds, map } = settings;
  return { participants, arenaId, roundsToWin, roundSeconds, ...(map === undefined ? {} : { arena: map }) };
}

/**
 * The match once a CPU of `difficulty` drives these participants (online: their computer left).
 * In the adventure no CPU plays: they are out from the next map on.
 */
export function handOverToBots(match: MatchState, players: readonly number[], difficulty: BotDifficulty): MatchState {
  const run = match.adventure;
  if (run !== null) {
    const out = [...new Set([...run.out, ...players])].sort((a, b) => a - b);
    return { ...match, adventure: { ...run, out } };
  }
  const participants = match.settings.participants.map((participant, index): Participant =>
    players.includes(index) && participant.kind !== 'bot'
      ? { kind: 'bot', slot: participant.slot, difficulty }
      : participant,
  );
  return { ...match, settings: { ...match.settings, participants } };
}

/** A new uint32 seed; `random` returns a float in [0, 1). */
export function freshSeed(random: () => number = Math.random): number {
  return Math.floor(random() * 0x1_0000_0000) >>> 0;
}
