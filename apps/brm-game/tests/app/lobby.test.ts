import { describe, expect, it } from 'vitest';
import { MATCH_DEFAULTS } from '../../src/config';
import { AWAITED_PAD, type DeviceId, type MenuAction, type SeatDevice, type SoundName } from '../../src/contracts';
import { ADVENTURE_WORLDS, MAPS_PER_WORLD, WORLD_COUNT, adventureStage } from '../../src/sim/adventure';
import { ARENAS } from '../../src/sim/arenas';
import {
  LOBBY_ROWS,
  MAX_CPUS,
  buildMatchSettings,
  canAdjust,
  cpuLimit,
  createLobby,
  humanCount,
  isRowEnabled,
  lobbyForMode,
  reduceLobby,
  rowInMode,
  seatViews,
  startBlocker,
  stepSeatDevice,
  type LobbyAction,
  type LobbyEffect,
  type LobbyRow,
  type LobbyState,
} from '../../src/app/lobby';

const ARENA_COUNT = 3;

/** Applies actions one after the other and collects every effect. */
function run(state: LobbyState, ...actions: LobbyAction[]): { state: LobbyState; effects: LobbyEffect[] } {
  const effects: LobbyEffect[] = [];
  let current = state;
  for (const action of actions) {
    const result = reduceLobby(current, action, ARENA_COUNT);
    current = result.state;
    effects.push(...result.effects);
  }
  return { state: current, effects };
}

const menu = (action: MenuAction, device: DeviceId = 'kb1'): LobbyAction => ({ type: 'menu', action, device });
const sounds = (effects: LobbyEffect[]): SoundName[] =>
  effects.flatMap((effect) => (effect.type === 'sound' ? [effect.sound] : []));
const kinds = (state: LobbyState): string[] => seatViews(state).map((seat) => seat.kind);
const onRow = (state: LobbyState, row: LobbyRow): LobbyState => ({ ...state, row });

describe('a new lobby', () => {
  const lobby = createLobby();

  it('has four empty seats and the default options', () => {
    expect(lobby.seats).toEqual([null, null, null, null]);
    expect(lobby.roundsToWin).toBe(MATCH_DEFAULTS.roundsToWin);
    expect(lobby.roundSeconds).toBe(MATCH_DEFAULTS.roundSeconds);
    expect(lobby.arenaIndex).toBe(0);
  });

  it('puts the cursor on the arena row, never on the start button', () => {
    expect(lobby.row).toBe('arena');
  });

  it('cannot start without a human', () => {
    expect(startBlocker(lobby)).toBe('noHuman');
  });
});

describe('joining', () => {
  it('seats a device on the first free seat when it confirms', () => {
    const { state, effects } = run(createLobby(), menu('confirm', 'kb2'));
    expect(state.seats).toEqual(['kb2', null, null, null]);
    expect(sounds(effects)).toEqual(['join']);
  });

  it('gives each device one seat only', () => {
    const { state, effects } = run(
      createLobby(),
      menu('confirm', 'kb1'),
      menu('confirm', 'kb1'),
      menu('confirm', 'kb1'),
    );
    expect(humanCount(state)).toBe(1);
    expect(sounds(effects)).toEqual(['join']);
  });

  it('fills the seats in order and reuses a freed one', () => {
    let { state } = run(createLobby(), menu('confirm', 'kb1'), menu('confirm', 'pad0'), menu('confirm', 'kb3'));
    expect(state.seats).toEqual(['kb1', 'pad0', 'kb3', null]);
    ({ state } = run(state, { type: 'freeSeat', seat: 1 }, menu('confirm', 'pad2')));
    expect(state.seats).toEqual(['kb1', 'pad2', 'kb3', null]);
  });

  it('ignores a fifth device', () => {
    const full = run(
      createLobby(),
      menu('confirm', 'kb1'),
      menu('confirm', 'kb2'),
      menu('confirm', 'kb3'),
      menu('confirm', 'kb4'),
    ).state;
    const { state, effects } = run(full, menu('confirm', 'pad0'));
    expect(state).toBe(full);
    expect(effects).toEqual([]);
  });

  it('does not move the cursor', () => {
    const { state } = run(createLobby(), menu('confirm', 'kb1'));
    expect(state.row).toBe('arena');
  });
});

describe('CPU opponents', () => {
  it('fill the first free seats after the humans, up to the chosen count', () => {
    const lobby = { ...createLobby(), cpuCount: 2 };
    expect(kinds(lobby)).toEqual(['cpu', 'cpu', 'free', 'free']);
    const seated = run(lobby, menu('confirm', 'kb1')).state;
    expect(kinds(seated)).toEqual(['human', 'cpu', 'cpu', 'free']);
    const gap = run(seated, menu('confirm', 'kb2'), { type: 'freeSeat', seat: 0 }).state;
    expect(kinds(gap)).toEqual(['cpu', 'human', 'cpu', 'free']);
  });

  it('are limited to three, and to the seats the humans leave', () => {
    expect(cpuLimit(createLobby())).toBe(MAX_CPUS);
    const two = run(createLobby(), menu('confirm', 'kb1'), menu('confirm', 'kb2')).state;
    expect(cpuLimit(two)).toBe(2);
  });

  it('make room when a human joins a full lobby', () => {
    const lobby = run({ ...createLobby(), cpuCount: 3 }, menu('confirm', 'kb1')).state;
    expect(lobby.cpuCount).toBe(3);
    const second = run(lobby, menu('confirm', 'kb2')).state;
    expect(second.cpuCount).toBe(2);
    expect(kinds(second)).toEqual(['human', 'human', 'cpu', 'cpu']);
    const all = run(second, menu('confirm', 'kb3'), menu('confirm', 'kb4')).state;
    expect(all.cpuCount).toBe(0);
    expect(kinds(all)).toEqual(['human', 'human', 'human', 'human']);
  });

  it('do not come back by themselves when a human leaves', () => {
    const lobby = run({ ...createLobby(), cpuCount: 3 }, menu('confirm', 'kb1'), menu('confirm', 'kb2')).state;
    const left = run(lobby, { type: 'freeSeat', seat: 1 }).state;
    expect(left.cpuCount).toBe(2);
  });

  it('cannot be raised past the limit', () => {
    const lobby = onRow(run(createLobby(), menu('confirm', 'kb1'), menu('confirm', 'kb2')).state, 'cpu');
    const { state } = run(lobby, menu('right'), menu('right'), menu('right'), menu('right'));
    expect(state.cpuCount).toBe(2);
    expect(canAdjust(state, 'cpu', 1, ARENA_COUNT)).toBe(false);
    expect(canAdjust(state, 'cpu', -1, ARENA_COUNT)).toBe(true);
  });

  it('grey the difficulty row out when there are none', () => {
    const lobby = onRow(createLobby(), 'cpu');
    const { state } = run(lobby, menu('left'));
    expect(state.cpuCount).toBe(0);
    expect(isRowEnabled(state, 'difficulty')).toBe(false);
    expect(run(state, { type: 'adjust', row: 'difficulty', delta: 1 }).state.difficulty).toBe('normal');
  });

  it('move the cursor off the difficulty row when the last one disappears', () => {
    const lobby = run(
      { ...createLobby(), cpuCount: 1 },
      menu('confirm', 'kb1'),
      menu('confirm', 'kb2'),
      menu('confirm', 'kb3'),
    ).state;
    const focused = onRow(lobby, 'difficulty');
    const { state } = run(focused, menu('confirm', 'kb4'));
    expect(state.cpuCount).toBe(0);
    expect(state.row).toBe('cpu');
  });
});

describe('the cursor', () => {
  it('goes through the rows in order and wraps', () => {
    // On a player's seat, so that its controls are on the way.
    let state = onRow(run(createLobby(), menu('confirm', 'kb1')).state, 'seats');
    const visited: LobbyRow[] = [];
    const battleRows = LOBBY_ROWS.filter((row) => row !== 'world');
    for (let i = 0; i < battleRows.length; i++) {
      visited.push(state.row);
      state = run(state, menu('down')).state;
    }
    expect(visited).toEqual(battleRows);
    expect(state.row).toBe('seats');
    expect(run(state, menu('up')).state.row).toBe('start');
  });

  it('moves with the directions of any device, seated or not', () => {
    const lobby = run(createLobby(), menu('confirm', 'kb1')).state;
    expect(run(lobby, menu('down', 'pad3')).state.row).toBe('rounds');
    expect(run(lobby, menu('up', 'kb4')).state.row).toBe('difficulty');
  });

  it('skips the difficulty row without CPU opponents', () => {
    const lobby = onRow({ ...createLobby(), cpuCount: 0 }, 'cpu');
    expect(run(lobby, menu('down')).state.row).toBe('arena');
    expect(run(onRow(lobby, 'arena'), menu('up')).state.row).toBe('cpu');
  });

  it('moves along the seat row with left / right and stops at the ends', () => {
    const lobby = onRow(createLobby(), 'seats');
    const right = run(lobby, menu('right'), menu('right'), menu('right'), menu('right'), menu('right'));
    expect(right.state.seatCursor).toBe(3);
    expect(sounds(right.effects)).toEqual(['uiMove', 'uiMove', 'uiMove']);
    expect(run(lobby, menu('left')).state.seatCursor).toBe(0);
  });

  it('makes a sound only when it actually moves', () => {
    expect(sounds(run(createLobby(), menu('down')).effects)).toEqual(['uiMove']);
    expect(sounds(run(onRow(createLobby(), 'start'), menu('left')).effects)).toEqual([]);
  });

  it('follows the mouse', () => {
    const { state, effects } = run(createLobby(), { type: 'hover', row: 'seats', seat: 2 });
    expect(state.row).toBe('seats');
    expect(state.seatCursor).toBe(2);
    expect(sounds(effects)).toEqual(['uiMove']);
    expect(run(state, { type: 'hover', row: 'seats', seat: 2 }).effects).toEqual([]);
  });

  it('is not attracted by a greyed row', () => {
    const lobby = { ...createLobby(), cpuCount: 0 };
    expect(run(lobby, { type: 'hover', row: 'difficulty' }).state).toBe(lobby);
  });
});

describe('options', () => {
  it('change with left / right on their row', () => {
    const rounds = onRow(createLobby(), 'rounds');
    expect(run(rounds, menu('right')).state.roundsToWin).toBe(4);
    expect(run(rounds, menu('left')).state.roundsToWin).toBe(2);
    const difficulty = onRow(createLobby(), 'difficulty');
    expect(run(difficulty, menu('right')).state.difficulty).toBe('hard');
    expect(run(difficulty, menu('left')).state.difficulty).toBe('easy');
  });

  it('stop at the first and last value', () => {
    const rounds = onRow(createLobby(), 'rounds');
    const low = run(rounds, ...Array.from({ length: 9 }, () => menu('left'))).state;
    expect(low.roundsToWin).toBe(MATCH_DEFAULTS.roundsToWinOptions[0]);
    expect(canAdjust(low, 'rounds', -1, ARENA_COUNT)).toBe(false);
    const high = run(rounds, ...Array.from({ length: 9 }, () => menu('right'))).state;
    expect(high.roundsToWin).toBe(MATCH_DEFAULTS.roundsToWinOptions.at(-1));
    expect(canAdjust(high, 'rounds', 1, ARENA_COUNT)).toBe(false);
  });

  it('offer every round length, ending with no limit', () => {
    let state = onRow({ ...createLobby(), roundSeconds: MATCH_DEFAULTS.roundSecondsOptions[0] }, 'time');
    const seen = [state.roundSeconds];
    for (let i = 1; i < MATCH_DEFAULTS.roundSecondsOptions.length; i++) {
      state = run(state, menu('right')).state;
      seen.push(state.roundSeconds);
    }
    expect(seen).toEqual([...MATCH_DEFAULTS.roundSecondsOptions]);
    expect(seen.at(-1)).toBe(0);
  });

  it('go round the arena catalogue', () => {
    const lobby = onRow(createLobby(), 'arena');
    expect(run(lobby, menu('left')).state.arenaIndex).toBe(ARENA_COUNT - 1);
    expect(run(lobby, menu('right'), menu('right'), menu('right')).state.arenaIndex).toBe(0);
  });

  it('keep a single arena where it is', () => {
    const lobby = onRow(createLobby(), 'arena');
    expect(reduceLobby(lobby, menu('right'), 1).state).toBe(lobby);
    expect(canAdjust(lobby, 'arena', 1, 1)).toBe(false);
  });

  it('change with the mouse arrows, which also bring the cursor to the row', () => {
    const { state, effects } = run(createLobby(), { type: 'adjust', row: 'time', delta: 1 });
    expect(state.row).toBe('time');
    expect(state.roundSeconds).toBe(180);
    expect(sounds(effects)).toEqual(['uiMove']);
  });

  it('are not changed by a confirm', () => {
    const lobby = run(createLobby(), menu('confirm', 'kb1')).state;
    for (const row of ['cpu', 'difficulty', 'arena', 'rounds', 'time'] as const) {
      const focused = onRow(lobby, row);
      expect(run(focused, menu('confirm', 'kb1'))).toEqual({ state: focused, effects: [] });
    }
  });
});

describe('leaving a seat', () => {
  const seated = run(createLobby(), menu('confirm', 'kb1'), menu('confirm', 'pad0')).state;

  it('happens on a confirm from a seated device over a human seat', () => {
    const { state, effects } = run({ ...seated, row: 'seats', seatCursor: 1 }, menu('confirm', 'kb1'));
    expect(state.seats).toEqual(['kb1', null, null, null]);
    expect(sounds(effects)).toEqual(['leave']);
  });

  it('does nothing over a CPU or a free seat', () => {
    const lobby: LobbyState = { ...seated, row: 'seats', seatCursor: 2 };
    expect(run(lobby, menu('confirm', 'kb1')).state).toBe(lobby);
    expect(run({ ...lobby, seatCursor: 3 }, menu('confirm', 'kb1')).effects).toEqual([]);
  });

  it('happens when a seated gamepad presses back', () => {
    const { state, effects } = run(seated, menu('back', 'pad0'));
    expect(state.seats).toEqual(['kb1', null, null, null]);
    expect(effects).toEqual([{ type: 'sound', sound: 'leave' }]);
  });

  it('happens with a click on the X', () => {
    const { state, effects } = run(seated, { type: 'freeSeat', seat: 0 });
    expect(state.seats).toEqual([null, 'pad0', null, null]);
    expect(sounds(effects)).toEqual(['leave']);
    expect(run(state, { type: 'freeSeat', seat: 0 }).effects).toEqual([]);
  });

  it('happens to a gamepad that disconnects', () => {
    const { state, effects } = run(seated, { type: 'syncDevices', connected: ['kb1', 'kb2', 'kb3', 'kb4'] });
    expect(state.seats).toEqual(['kb1', null, null, null]);
    expect(sounds(effects)).toEqual(['leave']);
  });

  it('does not happen while every seated device is still there', () => {
    const result = run(seated, { type: 'syncDevices', connected: ['kb1', 'kb2', 'kb3', 'kb4', 'pad0', 'pad1'] });
    expect(result.state).toBe(seated);
    expect(result.effects).toEqual([]);
  });
});

describe('the controls of a seat', () => {
  const seated = run(createLobby(), menu('confirm', 'kb1'), menu('confirm', 'kb2')).state;
  const onControls = (state: LobbyState, seat: number): LobbyState => ({ ...state, row: 'controls', seatCursor: seat });

  it("are reached from a player's seat, and only from there", () => {
    const below = run({ ...seated, row: 'seats', seatCursor: 1 }, menu('down')).state;
    expect([below.row, below.seatCursor]).toEqual(['controls', 1]);
    expect(run(below, menu('down')).state.row).toBe('mode');
    expect(run(below, menu('up')).state.row).toBe('seats');
    // A free seat has no controls: the cursor goes straight on.
    expect(run({ ...seated, row: 'seats', seatCursor: 3 }, menu('down')).state.row).toBe('mode');
    expect(run({ ...seated, row: 'mode', seatCursor: 3 }, menu('up')).state.row).toBe('seats');
  });

  it('go round the keyboard schemes nobody else plays with and a controller, both ways', () => {
    let state = onControls(seated, 0);
    const seen: (SeatDevice | null)[] = [];
    for (let i = 0; i < 4; i++) {
      state = run(state, menu('right')).state;
      seen.push(state.seats[0] ?? null);
    }
    // Arrows (kb2) belong to the second seat.
    expect(seen).toEqual(['kb3', 'kb4', AWAITED_PAD, 'kb1']);
    expect(state.seats[1]).toBe('kb2');
    expect(run(onControls(seated, 0), menu('left')).state.seats[0]).toBe(AWAITED_PAD);
    expect(sounds(run(onControls(seated, 0), menu('right')).effects)).toEqual(['uiMove']);
  });

  it('change with the directions of any device, like every row', () => {
    expect(run(onControls(seated, 1), menu('right', 'pad0')).state.seats[1]).toBe('kb3');
  });

  it('keep the controller a seat already has', () => {
    expect(stepSeatDevice('pad1', [], 1)).toBe('kb1');
    expect(stepSeatDevice('pad1', [], -1)).toBe('kb4');
    expect(stepSeatDevice('kb4', ['pad1'], 1)).toBe(AWAITED_PAD);
    expect(stepSeatDevice('pad0', ['kb1', 'kb2', 'kb3', 'kb4'], 1)).toBe('pad0');
  });

  it('let the device a player leaves join again', () => {
    const switched = run(onControls(seated, 0), menu('right')).state;
    expect(switched.seats).toEqual(['kb3', 'kb2', null, null]);
    expect(run(switched, menu('confirm', 'kb1')).state.seats).toEqual(['kb3', 'kb2', 'kb1', null]);
  });

  it('make a seat wait for the first controller that presses its action button', () => {
    const waiting = run(onControls(seated, 1), menu('left')).state;
    expect(waiting.seats).toEqual(['kb1', AWAITED_PAD, null, null]);
    expect(startBlocker(waiting)).toBe('awaitingPad');
    expect(run(waiting, menu('start', 'kb1')).effects).toEqual([]);
    // A keyboard takes a free seat; a controller, the seat that waits for one.
    const joined = run(waiting, menu('confirm', 'kb3'), menu('confirm', 'pad2'));
    expect(joined.state.seats).toEqual(['kb1', 'pad2', 'kb3', null]);
    expect(sounds(joined.effects)).toEqual(['join', 'join']);
    expect(startBlocker(joined.state)).toBeNull();
  });

  it('leave a seat that waits for a controller alone when the devices change, and out of the match', () => {
    const waiting: LobbyState = { ...seated, seats: [AWAITED_PAD, 'kb2', null, null] };
    expect(run(waiting, { type: 'syncDevices', connected: ['kb1', 'kb2', 'kb3', 'kb4'] }).state).toBe(waiting);
    expect(humanCount(waiting)).toBe(2);
    expect(buildMatchSettings(waiting, ARENAS).participants).toEqual([
      { kind: 'human', slot: 1, device: 'kb2' },
      { kind: 'bot', slot: 2, difficulty: 'normal' },
    ]);
  });

  it('follow the mouse arrows, which bring the cursor along', () => {
    const { state, effects } = run(seated, { type: 'control', seat: 1, delta: 1 });
    expect([state.row, state.seatCursor, state.seats[1]]).toEqual(['controls', 1, 'kb3']);
    expect(sounds(effects)).toEqual(['uiMove']);
    expect(run(seated, { type: 'control', seat: 3, delta: 1 }).state).toBe(seated);
  });

  it('follow the pointer, and give the cursor back to the seat when its player leaves', () => {
    const hovered = run(seated, { type: 'hover', row: 'controls', seat: 1 }).state;
    expect([hovered.row, hovered.seatCursor]).toEqual(['controls', 1]);
    expect(run(seated, { type: 'hover', row: 'controls', seat: 3 }).state).toBe(seated);
    const left = run(hovered, { type: 'freeSeat', seat: 1 }).state;
    expect([left.row, left.seatCursor]).toEqual(['seats', 1]);
  });

  it('are not changed by a confirm', () => {
    const focused = onControls(seated, 0);
    expect(run(focused, menu('confirm', 'kb1'))).toEqual({ state: focused, effects: [] });
  });
});

describe('back', () => {
  it('returns to the menu from the keyboard, seated or not', () => {
    const seated = run(createLobby(), menu('confirm', 'kb1')).state;
    for (const lobby of [createLobby(), seated]) {
      const { state, effects } = run(lobby, menu('back', 'kb1'));
      expect(state).toBe(lobby);
      expect(effects).toEqual([{ type: 'sound', sound: 'uiBack' }, { type: 'exit' }]);
    }
  });

  it('returns to the menu from a gamepad without a seat', () => {
    expect(run(createLobby(), menu('back', 'pad1')).effects).toContainEqual({ type: 'exit' });
  });
});

describe('starting the match', () => {
  const solo = run({ ...createLobby(), cpuCount: 0 }, menu('confirm', 'kb1')).state;
  const ready = run(createLobby(), menu('confirm', 'kb1')).state;

  it('needs a second participant', () => {
    expect(startBlocker(solo)).toBe('tooFew');
    expect(startBlocker(ready)).toBeNull();
    expect(startBlocker(run(solo, menu('confirm', 'kb2')).state)).toBeNull();
  });

  it('happens on a confirm over the start button', () => {
    expect(run(onRow(ready, 'start'), menu('confirm', 'kb1')).effects).toEqual([{ type: 'start' }]);
  });

  it('happens on start from a seated device, wherever the cursor is', () => {
    for (const row of LOBBY_ROWS) {
      expect(run(onRow(ready, row), menu('start', 'kb1')).effects).toEqual([{ type: 'start' }]);
    }
  });

  it('accepts the keyboard start key when the seated keyboard player uses another scheme', () => {
    const arrows = run(createLobby(), menu('confirm', 'kb2')).state;
    expect(run(arrows, menu('start', 'kb1')).effects).toEqual([{ type: 'start' }]);
  });

  it('ignores start from a device that has nothing to do with the seats', () => {
    expect(run(ready, menu('start', 'pad2')).effects).toEqual([]);
    const padOnly = run(createLobby(), menu('confirm', 'pad0')).state;
    expect(run(padOnly, menu('start', 'kb1')).effects).toEqual([]);
    expect(run(padOnly, menu('start', 'pad0')).effects).toEqual([{ type: 'start' }]);
  });

  it('is refused while something is missing', () => {
    expect(run(onRow(solo, 'start'), menu('confirm', 'kb1')).effects).toEqual([]);
    expect(run(solo, menu('start', 'kb1')).effects).toEqual([]);
    expect(run(solo, { type: 'requestStart' }).effects).toEqual([]);
    expect(run(createLobby(), { type: 'requestStart' }).effects).toEqual([]);
  });

  it('happens with a click on the start button', () => {
    expect(run(ready, { type: 'requestStart' }).effects).toEqual([{ type: 'start' }]);
  });

  it('a confirm from a newcomer over the start button joins instead of starting', () => {
    const { state, effects } = run(onRow(ready, 'start'), menu('confirm', 'kb3'));
    expect(state.seats).toEqual(['kb1', 'kb3', null, null]);
    expect(effects).toEqual([{ type: 'sound', sound: 'join' }]);
  });
});

describe('buildMatchSettings', () => {
  it('orders the participants by seat, humans and CPUs alike', () => {
    let lobby = run(
      { ...createLobby(), cpuCount: 2, difficulty: 'hard' },
      menu('confirm', 'kb1'),
      menu('confirm', 'pad0'),
    ).state;
    lobby = run(lobby, { type: 'freeSeat', seat: 0 }).state;
    const settings = buildMatchSettings(lobby, ARENAS);
    expect(settings.participants).toEqual([
      { kind: 'bot', slot: 0, difficulty: 'hard' },
      { kind: 'human', slot: 1, device: 'pad0' },
      { kind: 'bot', slot: 2, difficulty: 'hard' },
    ]);
  });

  it('carries the chosen arena and options', () => {
    const last = ARENAS.length - 1;
    const lobby: LobbyState = { ...createLobby(), arenaIndex: last, roundsToWin: 5, roundSeconds: 0 };
    const settings = buildMatchSettings(lobby, ARENAS);
    expect(settings.arenaId).toBe(ARENAS[last]!.id);
    expect(settings.roundsToWin).toBe(5);
    expect(settings.roundSeconds).toBe(0);
  });

  it('falls back to the first arena when the index is out of the catalogue', () => {
    expect(buildMatchSettings({ ...createLobby(), arenaIndex: 99 }, ARENAS).arenaId).toBe(ARENAS[0]!.id);
  });
});

describe('a shrinking arena catalogue', () => {
  it('pulls the selection back inside', () => {
    const lobby: LobbyState = { ...createLobby(), arenaIndex: 2 };
    expect(reduceLobby(lobby, { type: 'syncDevices', connected: [] }, 2).state.arenaIndex).toBe(1);
  });
});

describe('the adventure', () => {
  const fresh = createLobby('adventure', 3);
  const seated = run(fresh, menu('confirm', 'kb1')).state;

  it('opens on the world row, on the last world unlocked', () => {
    expect(fresh.mode).toBe('adventure');
    expect([fresh.row, fresh.world, fresh.worlds]).toEqual(['world', 2, 3]);
    expect(createLobby('adventure', 0).worlds).toBe(1);
    expect(createLobby('adventure', 99).worlds).toBe(WORLD_COUNT);
  });

  it('has its own rows: the world instead of the CPUs, the arena, the rounds and the time', () => {
    const rows = LOBBY_ROWS.filter((row) => isRowEnabled({ ...seated, seatCursor: 0 }, row));
    expect(rows).toEqual(['seats', 'controls', 'mode', 'world', 'start']);
    expect(rowInMode('battle', 'world')).toBe(false);
    expect(rowInMode('adventure', 'cpu')).toBe(false);
    expect(isRowEnabled(createLobby(), 'world')).toBe(false);
  });

  it('seats no CPU and starts with a single human', () => {
    const withCpus = { ...seated, cpuCount: 3 };
    expect(kinds(withCpus)).toEqual(['human', 'free', 'free', 'free']);
    expect(startBlocker(withCpus)).toBeNull();
    expect(startBlocker(fresh)).toBe('noHuman');
    expect(run(withCpus, menu('start')).effects).toContainEqual({ type: 'start' });
  });

  it('chooses among the worlds unlocked only', () => {
    expect(run(seated, menu('right')).state.world).toBe(2);
    expect(canAdjust(seated, 'world', 1, ARENA_COUNT)).toBe(false);
    const left = run(seated, menu('left'), menu('left'), menu('left'));
    expect(left.state.world).toBe(0);
    expect(sounds(left.effects)).toEqual(['uiMove', 'uiMove']);
  });

  it('switches mode on the mode row, keeping the players seated', () => {
    const battle = run(onRow(seated, 'mode'), menu('left')).state;
    expect(battle.mode).toBe('battle');
    expect(battle.seats).toEqual(seated.seats);
    expect(kinds(battle)).toEqual(['human', 'cpu', 'free', 'free']);
    expect(run(onRow(battle, 'mode'), menu('right')).state.mode).toBe('adventure');
  });

  it('starts the match from the first map of the chosen world, without CPUs or time limit', () => {
    const settings = buildMatchSettings({ ...seated, world: 1, cpuCount: 2 }, ARENAS);
    expect(settings).toEqual({
      participants: [{ kind: 'human', slot: 0, device: 'kb1' }],
      arenaId: adventureStage(MAPS_PER_WORLD).arena.id,
      roundsToWin: 1,
      roundSeconds: 0,
      adventure: { startStage: MAPS_PER_WORLD },
    });
    expect(ADVENTURE_WORLDS[1]!.maps[0]!.id).toBe(settings.arenaId);
  });

  it('is opened by the menu for a mode with the worlds unlocked so far', () => {
    const battle = createLobby();
    const opened = lobbyForMode(run(battle, menu('confirm', 'kb2')).state, 'adventure', 2);
    expect([opened.mode, opened.row, opened.world, opened.worlds]).toEqual(['adventure', 'world', 1, 2]);
    expect(opened.seats[0]).toBe('kb2');
    // A world that was chosen stays chosen while nothing new is unlocked.
    expect(lobbyForMode({ ...opened, world: 0 }, 'adventure', 2).world).toBe(0);
    expect(lobbyForMode({ ...opened, world: 0 }, 'adventure', 3).world).toBe(2);
    const back = lobbyForMode(onRow(opened, 'world'), 'battle', 2);
    expect([back.mode, back.row]).toEqual(['battle', 'arena']);
  });
});
