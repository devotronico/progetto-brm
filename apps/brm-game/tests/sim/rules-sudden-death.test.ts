/**
 * RULES · SUDDEN DEATH (see the header of src/sim/types.ts):
 *   "Rings: ring k is the set of interior cells whose distance from the border
 *    wall is k (ring 0 touches the border). `totalRings` rings collapse, enough
 *    to leave a safe area whose shorter side is at least SIM.minSafeSize."
 *   "With T = roundTicks and s = tick - T ≥ 0, ring k = floor(s / ringInterval):
 *    it starts flashing when s % ringInterval === 0 and collapses when
 *    s % ringInterval === ringWarningTicks."
 *   "Collapse: every cell of the ring becomes Pit (walls and crates vanish, loot
 *    is lost), charges / pickups / flames / burning crates on it are removed
 *    (charges do not explode; the owner gets the slot back) and every living
 *    player standing on it dies (cause 'fall', shields do not help)."
 *   "Pits are not walkable and stop sliding charges, but blasts fly over them."
 */
import { describe, expect, it } from 'vitest';
import { SIM, secondsToTicks } from '../../src/config';
import { ARENAS } from '../../src/sim/arenas';
import { CELL, DIR, type GameState } from '../../src/sim/types';
import {
  FIELD,
  OPEN,
  burningAt,
  cellAt,
  cellKeys,
  eventsOf,
  flameAt,
  go,
  newGame,
  only,
  openArena,
  pickupAt,
  player,
  ringCellsOf,
  run,
  runTo,
  setCell,
  setCrate,
  stageCharge,
  stageFlame,
  step,
  teleport,
  theEvent,
  dropPickup,
  ticksToCover,
  SLIDE_STEP,
} from './helpers';

const W = SIM.ringWarningTicks;
const I = SIM.ringIntervalTicks;
const SUDDEN_DEATH_TYPES = new Set(['suddenDeathStarted', 'ringWarning', 'ringCollapsed']);

/** "enough to leave a safe area whose shorter side is at least SIM.minSafeSize": the most rings that still do. */
function ringsByRule(cols: number, rows: number): number {
  const shorter = Math.min(cols - 2, rows - 2);
  let rings = 0;
  while (shorter - 2 * (rings + 1) >= SIM.minSafeSize) rings += 1;
  return rings;
}

/** OPEN (9x7) has a single ring: with roundSeconds 1 it flashes from tick 60 and collapses on tick 60 + W. */
const OPEN_T = secondsToTicks(1);
const OPEN_COLLAPSE = OPEN_T + W;

/** OPEN with a one-second round and both players inside the safe area (ring 1). */
function openRound(players = 2): GameState {
  const s = newGame(OPEN, { players, roundSeconds: 1 });
  teleport(s, 0, 3, 2);
  teleport(s, 1, 5, 4);
  return s;
}

describe('sudden death · timeline', () => {
  it('starts on tick roundTicks with suddenDeathStarted and the warning of ring 0, not a tick earlier', () => {
    const s = newGame(FIELD, { roundSeconds: 2 });
    teleport(s, 0, 5, 5);
    teleport(s, 1, 7, 5);
    const T = secondsToTicks(2);
    expect(s.roundTicks).toBe(T);

    expect(runTo(s, T - 1)).toEqual([]);
    const events = step(s);
    expect(events.map((e) => e.type)).toEqual(['suddenDeathStarted', 'ringWarning']);
    expect(theEvent(events, 'ringWarning').ring).toBe(0);
    expect(eventsOf(run(s, 2 * I), 'suddenDeathStarted')).toEqual([]);
  });

  it('each ring flashes ringWarningTicks before it collapses, one ring every ringIntervalTicks, from the outside in, and then it stops', () => {
    const s = newGame(FIELD, { roundSeconds: 2 });
    teleport(s, 0, 5, 5);
    teleport(s, 1, 7, 5);
    const T = s.roundTicks;
    const rings = ringsByRule(FIELD.cols, FIELD.rows);
    expect(rings).toBe(3);

    const log = runTo(s, T + (rings + 1) * I + W + 10);

    const sudden = log.filter((e) => SUDDEN_DEATH_TYPES.has(e.type));
    const expected: [string, number, number | null][] = [['suddenDeathStarted', T, null]];
    for (let k = 0; k < rings; k++) {
      expected.push(['ringWarning', T + k * I, k], ['ringCollapsed', T + k * I + W, k]);
    }
    expect(sudden.map((e) => [e.type, e.tick, 'ring' in e ? e.ring : null])).toEqual(expected);
    for (const e of [...eventsOf(log, 'ringWarning'), ...eventsOf(log, 'ringCollapsed')]) {
      expect(cellKeys(e.cells)).toEqual(cellKeys(ringCellsOf(FIELD.cols, FIELD.rows, e.ring)));
    }
    expect(log.filter((e) => !SUDDEN_DEATH_TYPES.has(e.type))).toEqual([]);

    // What is left is the inner rectangle, whose shorter side is minSafeSize (one more ring would go below it).
    const floor: [number, number][] = [];
    for (let cy = 1; cy < FIELD.rows - 1; cy++) {
      for (let cx = 1; cx < FIELD.cols - 1; cx++) {
        if (cellAt(s, cx, cy) !== CELL.Pit) floor.push([cx, cy]);
      }
    }
    const xs = floor.map(([cx]) => cx);
    const ys = floor.map(([, cy]) => cy);
    const width = Math.max(...xs) - Math.min(...xs) + 1;
    const height = Math.max(...ys) - Math.min(...ys) + 1;
    expect(floor.length).toBe(width * height);
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(SIM.minSafeSize);
    expect(Math.min(width, height) - 2).toBeLessThan(SIM.minSafeSize);
  });

  it('CollapseState counts the warning down and the fallen rings up', () => {
    const s = newGame(FIELD, { roundSeconds: 2 });
    teleport(s, 0, 5, 5);
    teleport(s, 1, 7, 5);
    const T = s.roundTicks;
    const idle = { totalRings: 3, collapsedRings: 0, warningRing: -1, warningTicks: 0 };
    expect(s.collapse).toEqual(idle);

    runTo(s, T - 1);
    expect(s.collapse).toEqual(idle);
    for (let at = 0; at < W; at++) {
      step(s);
      expect(s.collapse).toEqual({ totalRings: 3, collapsedRings: 0, warningRing: 0, warningTicks: W - at });
    }
    step(s);
    expect(s.collapse).toEqual({ totalRings: 3, collapsedRings: 1, warningRing: -1, warningTicks: 0 });
    runTo(s, T + I - 1);
    expect(s.collapse).toEqual({ totalRings: 3, collapsedRings: 1, warningRing: -1, warningTicks: 0 });
    step(s);
    expect(s.collapse).toEqual({ totalRings: 3, collapsedRings: 1, warningRing: 1, warningTicks: W });
    runTo(s, T + 2 * I + W);
    expect(s.collapse).toEqual({ totalRings: 3, collapsedRings: 3, warningRing: -1, warningTicks: 0 });
    run(s, 2 * I);
    expect(s.collapse).toEqual({ totalRings: 3, collapsedRings: 3, warningRing: -1, warningTicks: 0 });
  });

  it('roundSeconds 0 means no time limit: no sudden death, ever', () => {
    const s = newGame(FIELD, { roundSeconds: 0 });
    expect(s.roundTicks).toBe(0);
    expect(s.collapse).toEqual({ totalRings: 0, collapsedRings: 0, warningRing: -1, warningTicks: 0 });
    const log = run(s, 3000);
    expect(log).toEqual([]);
    expect(s.grid.includes(CELL.Pit)).toBe(false);
    expect(s.phase).toBe('playing');
  });

  it('the number of rings leaves the largest safe area whose shorter side is still at least SIM.minSafeSize', () => {
    const sizes: [number, number][] = [
      [7, 7],
      [8, 8],
      [9, 7],
      [9, 9],
      [10, 7],
      [11, 11],
      [12, 9],
      [13, 11],
      [21, 9],
      [21, 21],
    ];
    for (const [cols, rows] of sizes) {
      const s = newGame(openArena(cols, rows), { roundSeconds: 60 });
      expect(s.collapse.totalRings, `${cols}x${rows}`).toBe(ringsByRule(cols, rows));
    }
    for (const arena of ARENAS) {
      const s = newGame(arena, { roundSeconds: 60 });
      expect(s.collapse.totalRings, arena.id).toBe(ringsByRule(arena.cols, arena.rows));
      expect(s.collapse.totalRings, arena.id).toBeGreaterThan(0);
    }
  });
});

describe('sudden death · what a collapse does', () => {
  it('every cell of the ring becomes a pit: walls, crates and their loot vanish; the other rings are untouched', () => {
    const s = openRound();
    setCell(s, 4, 1, CELL.Wall);
    setCrate(s, 2, 5, 'bomb');
    setCrate(s, 7, 3);
    setCrate(s, 3, 3, 'range');
    runTo(s, OPEN_COLLAPSE - 1);
    const gridBefore = [...s.grid];
    const lootBefore = [...s.loot];

    const collapsed = theEvent(step(s), 'ringCollapsed');

    const ring = new Set(cellKeys(ringCellsOf(OPEN.cols, OPEN.rows, 0)));
    expect(cellKeys(collapsed.cells)).toEqual([...ring].sort());
    for (let cy = 0; cy < OPEN.rows; cy++) {
      for (let cx = 0; cx < OPEN.cols; cx++) {
        const i = cy * OPEN.cols + cx;
        if (ring.has(`${cx},${cy}`)) {
          expect(s.grid[i], `${cx},${cy}`).toBe(CELL.Pit);
          expect(s.loot[i], `${cx},${cy}`).toBeNull();
        } else {
          expect(s.grid[i], `${cx},${cy}`).toBe(gridBefore[i]);
          expect(s.loot[i], `${cx},${cy}`).toBe(lootBefore[i]);
        }
      }
    }
  });

  it('charges on the ring, resting or sliding, are removed without exploding and their owners get the slots back', () => {
    const s = openRound();
    runTo(s, OPEN_COLLAPSE - 1);
    stageCharge(s, 0, 1, 3);
    const sliding = stageCharge(s, 0, 7, 2);
    sliding.slideDir = DIR.Down;
    const inside = stageCharge(s, 1, 2, 3);

    const log = step(s);

    expect(eventsOf(log, 'explosion')).toEqual([]);
    expect(s.bombs.map((b) => b.id)).toEqual([inside.id]);
    expect(player(s, 0).activeBombs).toBe(0);
    expect(player(s, 1).activeBombs).toBe(1);
    expect(s.flames).toEqual([]);
  });

  it('pickups, flames and burning crates on the ring are removed; the burning crate never reveals its loot', () => {
    const s = openRound();
    runTo(s, OPEN_COLLAPSE - 1);
    dropPickup(s, 'speed', 4, 5);
    const kept = dropPickup(s, 'kick', 4, 2);
    stageFlame(s, 6, 1, 0, 100);
    stageFlame(s, 6, 2, 0, 100);
    setCrate(s, 1, 2, 'shield');
    s.burning.push({ cx: 1, cy: 2, timer: 20 });
    s.flames.push({ cx: 1, cy: 2, timer: 20, owner: 1 });

    const log = [...step(s), ...run(s, 40)];

    expect(s.pickups).toEqual([kept]);
    expect(pickupAt(s, 4, 5)).toBeUndefined();
    expect(flameAt(s, 6, 1)).toBeUndefined();
    expect(flameAt(s, 6, 2)).toBeDefined();
    expect(flameAt(s, 1, 2)).toBeUndefined();
    expect(burningAt(s, 1, 2)).toBeUndefined();
    expect(cellAt(s, 1, 2)).toBe(CELL.Pit);
    expect(eventsOf(log, 'crateDestroyed')).toEqual([]);
    expect(eventsOf(log, 'pickupSpawned')).toEqual([]);
  });

  it('living players standing on the ring fall, shield or not, invulnerable or not; the rounded position decides', () => {
    const s = newGame(OPEN, { players: 4, roundSeconds: 1 });
    teleport(s, 0, 4, 3);
    teleport(s, 1, 1, 3).shield = true;
    teleport(s, 2, 7, 3);
    // Overlaps (7,4) on ring 0 but stands on (6,4), on ring 1.
    teleport(s, 3, 6.4, 4);
    runTo(s, OPEN_COLLAPSE - 1);
    player(s, 2).invulnTicks = 100;

    const log = step(s);

    expect(eventsOf(log, 'playerDied')).toEqual([
      { type: 'playerDied', tick: OPEN_COLLAPSE, player: 1, cause: 'fall', killedBy: null, x: 1, y: 3 },
      { type: 'playerDied', tick: OPEN_COLLAPSE, player: 2, cause: 'fall', killedBy: null, x: 7, y: 3 },
    ]);
    expect(s.players.map((p) => p.alive)).toEqual([true, false, false, true]);
    expect(s.players.map((p) => [p.deathTick, p.deathCause, p.killedBy])).toEqual([
      [-1, null, null],
      [OPEN_COLLAPSE, 'fall', null],
      [OPEN_COLLAPSE, 'fall', null],
      [-1, null, null],
    ]);
    expect(s.players.map((p) => p.kills)).toEqual([0, 0, 0, 0]);
    expect(s.phase).toBe('playing');
  });

  it('a dead player lying on the ring does not die again', () => {
    const s = newGame(OPEN, { players: 3, roundSeconds: 1 });
    teleport(s, 0, 3, 2);
    teleport(s, 1, 5, 4);
    const dead = teleport(s, 2, 1, 3);
    dead.alive = false;
    dead.deathTick = 0;
    dead.deathCause = 'blast';
    runTo(s, OPEN_COLLAPSE - 1);
    expect(eventsOf(step(s), 'playerDied')).toEqual([]);
    expect([dead.deathTick, dead.deathCause]).toEqual([0, 'blast']);
  });
});

describe('sudden death · pits', () => {
  it('players cannot walk onto pits: they stop on the last centre', () => {
    const s = openRound();
    runTo(s, OPEN_COLLAPSE);
    const p = teleport(s, 0, 4, 3);
    run(s, 60, only(0, go(DIR.Left)));
    expect([p.x, p.y]).toEqual([2, 3]);
    expect(p.alive).toBe(true);
  });

  it('a kicked charge stops in front of a pit', () => {
    const s = openRound();
    runTo(s, OPEN_COLLAPSE);
    teleport(s, 0, 4, 3).kick = true;
    const charge = stageCharge(s, 1, 3, 3);
    const log = run(s, 20, only(0, go(DIR.Left)));
    expect(theEvent(log, 'bombStopped')).toMatchObject({ bombId: charge.id, cx: 2, cy: 3 });
    expect([charge.x, charge.y, charge.slideDir]).toEqual([2, 3, null]);
  });

  it('blasts fly over pits: flames land on them and the blast carries on', () => {
    const s = openRound();
    teleport(s, 0, 2, 4);
    teleport(s, 1, 6, 4);
    runTo(s, OPEN_COLLAPSE);
    stageCharge(s, 1, 4, 2, { timer: 1, range: 3 });
    const explosion = theEvent(step(s), 'explosion');
    // Up: the pit (4,1), then the border. The other directions end on a pit of ring 0.
    expect(explosion.reach).toEqual([1, 3, 3, 3]);
    for (const [cx, cy] of [
      [4, 1],
      [7, 2],
      [4, 5],
      [1, 2],
    ] as const) {
      expect(cellAt(s, cx, cy)).toBe(CELL.Pit);
      expect(flameAt(s, cx, cy), `${cx},${cy}`).toBeDefined();
    }
  });

  // "Pits are not walkable and stop sliding charges"
  it('a charge on its way into a cell that collapses stops on the centre it came from, never on the pit', () => {
    const cases = [
      { cx: 2, cy: 3, dir: DIR.Left },
      { cx: 4, cy: 2, dir: DIR.Up },
    ];
    for (const c of cases) {
      const s = newGame(OPEN, { roundSeconds: 1 });
      teleport(s, 0, 3, 4);
      teleport(s, 1, 5, 4);
      runTo(s, OPEN_COLLAPSE - 1);
      const charge = stageCharge(s, 0, c.cx, c.cy);
      charge.slideDir = c.dir;

      // Tick order: it leaves its centre (3) before the ring under the next cell collapses (9).
      const log = step(s);
      expect(eventsOf(log, 'ringCollapsed')).toHaveLength(1);
      expect(charge.slideDir).toBe(c.dir);

      for (let i = 0; i < ticksToCover(1, SLIDE_STEP) + 2; i++) {
        log.push(...step(s));
        expect(cellAt(s, Math.round(charge.x), Math.round(charge.y)), `tick ${s.tick}`).not.toBe(CELL.Pit);
      }
      expect([charge.x, charge.y, charge.slideDir]).toEqual([c.cx, c.cy, null]);
      expect(theEvent(log, 'bombStopped')).toMatchObject({ bombId: charge.id, cx: c.cx, cy: c.cy });
    }
  });
});
