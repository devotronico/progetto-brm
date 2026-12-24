/**
 * The keys of the adventure (KEYS in the header of src/sim/types.ts): what a dead
 * player leaves, where, what destroys it, and how whoever collects it brings that
 * player back to life, once per map.
 */
import { describe, expect, it } from 'vitest';
import { ADVENTURE, ENEMY, PICKUP_KINDS, SIM } from '../../src/config';
import { ADVENTURE_WORLDS } from '../../src/sim/adventure';
import { createGame, hashState, stepGame } from '../../src/sim/game';
import {
  CELL,
  DIR,
  NO_OWNER,
  type ArenaDef,
  type EnemyState,
  type GameState,
  type PickupState,
  type PlacedTrap,
  type PlayerInput,
} from '../../src/sim/types';
import {
  BOMB,
  arena,
  dropPickup,
  eventsOf,
  jsonRoundTrip,
  newGame,
  only,
  pickupAt,
  player,
  run,
  setCell,
  setCrate,
  stageCharge,
  stageFlame,
  step,
  teleport,
  testRandom,
  theEvent,
  type Logged,
  type RoundOptions,
} from './helpers';

// ───────────────────────────── staging ─────────────────────────────

const LAYOUT = [
  '#############',
  '#1---------3#',
  '#-----------#',
  '#-----------#',
  '#-----------#',
  '#-----------#',
  '#-----------#',
  '#-----------#',
  '#-----------#',
  '#4---------2#',
  '#############',
];

/** Open floor with players in the corners and a generator in the middle (6, 5) that never sends anything out. */
function map(options: RoundOptions = {}, traps: PlacedTrap[] = []): GameState {
  const def: ArenaDef = { ...arena(LAYOUT), generator: { cx: 6, cy: 5, kind: 'zombie', hp: 2 }, traps };
  const s = newGame(def, { players: 3, ...options });
  s.adventure!.generator.cooldown = 1_000_000;
  return s;
}

/** A flame takes player `index` on (x, y). */
function kill(s: GameState, index: number, x: number, y: number): Logged[] {
  teleport(s, index, x, y);
  stageFlame(s, Math.round(x), Math.round(y), index);
  const log = step(s);
  expect(player(s, index).alive).toBe(false);
  return log;
}

/** The key of player `index` on the floor. */
const keyOf = (s: GameState, index: number): PickupState | undefined =>
  s.pickups.find((pk) => pk.kind === 'revive' && pk.player === index);

/** Kills player `index` on (x, y) and waits for its key. */
function killForKey(s: GameState, index: number, x: number, y: number): PickupState {
  kill(s, index, x, y);
  run(s, ADVENTURE.reviveDropTicks);
  const key = keyOf(s, index);
  if (!key) throw new Error(`player ${index} left no key`);
  return key;
}

function enemyAt(cx: number, cy: number, kind: EnemyState['kind']): EnemyState {
  return {
    id: 900,
    kind,
    x: cx,
    y: cy,
    dir: DIR.Down,
    moving: false,
    chasing: false,
    targetX: cx,
    targetY: cy,
    split: false,
    guardTicks: 0,
    sheltered: false,
    powerTicks: 0,
    aimTicks: 0,
    reloadTicks: 0,
    crates: 0,
    fadeTicks: 0,
    fades: 0,
    mistTicks: 0,
    bat: false,
    bats: 0,
    underTicks: 0,
    moundTicks: 0,
  };
}

function layMine(s: GameState, x: number, y: number): void {
  s.bombs.push({
    id: s.nextId++,
    owner: NO_OWNER,
    x,
    y,
    slideDir: null,
    timer: SIM.bombFuseTicks,
    fuseTicks: SIM.bombFuseTicks,
    placedTick: s.tick,
    range: ENEMY.robot.mineRange,
    pierce: false,
    passThrough: [],
    mine: true,
    firecracker: false,
  });
}

// ───────────────────────────── the key shows up ─────────────────────────────

describe('keys · what a dead player leaves', () => {
  it('shows up where the player died, ADVENTURE.reviveDropTicks after the death', () => {
    const s = map();
    kill(s, 1, 4.3, 3);
    expect(eventsOf(run(s, ADVENTURE.reviveDropTicks - 1), 'pickupSpawned')).toEqual([]);
    expect(player(s, 1).canRevive).toBe(true);
    const event = theEvent(step(s), 'pickupSpawned');
    expect(event).toMatchObject({ kind: 'revive', cx: 4, cy: 3 });
    expect(s.pickups).toEqual([{ id: event.pickupId, kind: 'revive', player: 1, cx: 4, cy: 3, spawnTick: s.tick }]);
    expect(player(s, 1).canRevive).toBe(false);
    // One key per player, however long it stays there.
    expect(eventsOf(run(s, 400), 'pickupSpawned')).toEqual([]);
    expect(s.pickups).toHaveLength(1);
  });

  it('every dead player leaves its own, on different cells even when they died on the same one', () => {
    const s = map();
    teleport(s, 1, 3, 3);
    kill(s, 2, 3, 3);
    expect(player(s, 1).alive).toBe(false);
    const spawned = eventsOf(run(s, ADVENTURE.reviveDropTicks), 'pickupSpawned');
    expect(spawned.map((e) => [e.cx, e.cy])).toEqual([
      [3, 3],
      [3, 2],
    ]);
    expect(keyOf(s, 1)).toMatchObject({ cx: 3, cy: 3 });
    expect(keyOf(s, 2)).toMatchObject({ cx: 3, cy: 2 });
  });

  it('a battle has none', () => {
    const s = newGame(arena(LAYOUT), { players: 4 });
    expect(s.players.map((p) => p.canRevive)).toEqual([false, false, false, false]);
    kill(s, 1, 4, 3);
    expect(eventsOf(run(s, 5 * ADVENTURE.reviveDropTicks), 'pickupSpawned')).toEqual([]);
  });

  it('a player who is out of the map leaves none', () => {
    const s = map({ players: [{ slot: 0 }, { slot: 1, out: true }, { slot: 2 }] });
    expect(s.players.map((p) => p.canRevive)).toEqual([true, false, true]);
    expect(eventsOf(run(s, 5 * ADVENTURE.reviveDropTicks), 'pickupSpawned')).toEqual([]);
  });

  it('with everybody dead the map is lost, keys or not', () => {
    const s = map({ players: 2 });
    killForKey(s, 1, 4, 3);
    const log = kill(s, 0, 8, 3);
    theEvent(log, 'roundEnding');
    expect(s.adventure!.outcome).toBe('failed');
    expect(eventsOf(run(s, SIM.roundEndTicks), 'pickupSpawned')).toEqual([]);
    expect(s.phase).toBe('over');
  });
});

describe('keys · where they land', () => {
  /** What takes the cell (3, 3); the first cell of the walk from there is (3, 2). */
  const TAKEN: readonly [string, (s: GameState) => void][] = [
    ['a pickup', (s) => dropPickup(s, 'range', 3, 3)],
    ['acid', (s) => s.acid.push({ cx: 3, cy: 3, timer: 900 })],
    ['goo', (s) => s.goo.push({ cx: 3, cy: 3, timer: 900 })],
    ['spikes', (s) => s.spikes.push({ cx: 3, cy: 3 })],
    ['a portal', (s) => s.portals.push({ cx: 3, cy: 3 })],
    ['a soul', (s) => s.souls.push({ id: 900, cx: 3, cy: 3, fades: 0 })],
    ['ice', (s) => s.ice.push({ cx: 3, cy: 3 })],
    ['a hole', (s) => s.holes.push({ cx: 3, cy: 3, timer: 900 })],
    ['a crate', (s) => setCrate(s, 3, 3)],
  ];

  it.each(TAKEN)('next to %s, never on it', (_, take) => {
    const s = map();
    kill(s, 1, 3, 3);
    run(s, ADVENTURE.reviveDropTicks - 1);
    take(s);
    step(s);
    expect(keyOf(s, 1)).toMatchObject({ cx: 3, cy: 2 });
  });

  it('never on a cell a trap strikes', () => {
    const s = map({}, [
      { cx: 3, cy: 3, kind: 'hands' },
      { cx: 0, cy: 2, kind: 'fire', dir: DIR.Right },
    ]);
    // Up of the grave lies the line of the dragon: right of it is the first free cell.
    expect(killForKey(s, 1, 3, 3)).toMatchObject({ cx: 4, cy: 3 });
  });

  it('out of the reach of the charges on the field', () => {
    const s = map();
    kill(s, 1, 3, 3);
    run(s, ADVENTURE.reviveDropTicks - 1);
    stageCharge(s, 0, 3, 5, { range: 4 });
    step(s);
    expect(keyOf(s, 1)).toMatchObject({ cx: 4, cy: 3 });
  });

  it('out of the circle of a mine', () => {
    const s = map();
    kill(s, 1, 3, 3);
    run(s, ADVENTURE.reviveDropTicks - 1);
    layMine(s, 3, 3);
    step(s);
    const key = keyOf(s, 1)!;
    expect(Math.hypot(key.cx - 3, key.cy - 3)).toBeGreaterThanOrEqual(ENEMY.robot.mineRadius);
  });

  it('not under a Pulcinella', () => {
    const s = map();
    kill(s, 1, 3, 3);
    run(s, ADVENTURE.reviveDropTicks - 1);
    s.enemies.push(enemyAt(3, 3, 'pulcinella'));
    const spawned = theEvent(step(s), 'pickupSpawned');
    const { x, y } = s.enemies[0]!;
    expect(Math.abs(spawned.cx - x) >= 1 || Math.abs(spawned.cy - y) >= 1).toBe(true);
  });

  it('waits for a free cell when there is none, and the walk goes round walls and through crates', () => {
    const s = map();
    kill(s, 1, 3, 3);
    run(s, ADVENTURE.reviveDropTicks - 1);
    // A pocket of one cell, taken.
    for (const [cx, cy] of [
      [3, 2],
      [4, 3],
      [3, 4],
      [2, 3],
    ] as const) {
      setCell(s, cx, cy, CELL.Wall);
    }
    s.spikes.push({ cx: 3, cy: 3 });
    expect(eventsOf(run(s, 30), 'pickupSpawned')).toEqual([]);
    expect(player(s, 1).canRevive).toBe(true);
    // A crate opens the way out: the key goes past it.
    setCrate(s, 3, 4);
    expect(theEvent(step(s), 'pickupSpawned')).toMatchObject({ kind: 'revive', cx: 4, cy: 4 });
  });
});

// ───────────────────────────── back to life ─────────────────────────────

describe('keys · back to life', () => {
  it('whoever collects the key brings its player back, on that cell, with what it had', () => {
    const s = map();
    Object.assign(player(s, 1), { maxBombs: 4, range: 5, speedLevel: 2, kick: true, pierce: true, kills: 3 });
    killForKey(s, 1, 4, 3);
    const kit = { ...player(s, 0) };
    teleport(s, 0, 4, 3);
    const log = step(s);
    expect(theEvent(log, 'pickupCollected')).toMatchObject({ kind: 'revive', player: 0, cx: 4, cy: 3 });
    expect(theEvent(log, 'playerRevived')).toMatchObject({ player: 1, by: 0, cx: 4, cy: 3 });
    expect(player(s, 1)).toMatchObject({
      alive: true,
      x: 4,
      y: 3,
      facing: DIR.Down,
      moving: false,
      maxBombs: 4,
      range: 5,
      speedLevel: 2,
      kick: true,
      pierce: true,
      shield: false,
      kills: 3,
      invulnTicks: ADVENTURE.reviveInvulnTicks,
      zombieTicks: 0,
      frozenTicks: 0,
      slideDir: null,
      deathTick: -1,
      deathCause: null,
      killedBy: null,
      canRevive: false,
    });
    // Nothing for the collector.
    expect(player(s, 0)).toMatchObject({
      maxBombs: kit.maxBombs,
      range: kit.range,
      speedLevel: kit.speedLevel,
      shield: false,
      invulnTicks: 0,
    });
    expect(s.pickups).toEqual([]);
  });

  it('it plays again: it walks, lays charges, and nothing hurts it for ADVENTURE.reviveInvulnTicks', () => {
    const s = map();
    killForKey(s, 1, 4, 3);
    teleport(s, 0, 4, 3);
    step(s);
    teleport(s, 0, 9, 8);
    stageFlame(s, 4, 3, 0, ADVENTURE.reviveInvulnTicks + 10);
    expect(eventsOf(run(s, ADVENTURE.reviveInvulnTicks - 1), 'playerDied')).toEqual([]);
    s.flames = [];
    expect(eventsOf(step(s, only(1, BOMB)), 'bombPlaced')).toMatchObject([{ owner: 1, cx: 4, cy: 3 }]);
    run(s, 30, only(1, { move: DIR.Right, bomb: false }));
    expect(player(s, 1).x).toBeGreaterThan(4.5);
  });

  it('only once per map: the second death is for good', () => {
    const s = map();
    killForKey(s, 1, 4, 3);
    teleport(s, 0, 4, 3);
    step(s);
    teleport(s, 0, 1, 1);
    run(s, ADVENTURE.reviveInvulnTicks);
    kill(s, 1, 8, 3);
    expect(eventsOf(run(s, 5 * ADVENTURE.reviveDropTicks), 'pickupSpawned')).toEqual([]);
    expect(player(s, 1).alive).toBe(false);
  });

  it('a player back to life can bring back the others', () => {
    const s = map();
    killForKey(s, 1, 4, 3);
    teleport(s, 0, 4, 3);
    step(s);
    teleport(s, 0, 1, 1);
    killForKey(s, 0, 8, 3);
    teleport(s, 1, 8, 3);
    expect(theEvent(step(s), 'playerRevived')).toMatchObject({ player: 0, by: 1 });
    expect(s.players.map((p) => p.alive)).toEqual([true, true, true]);
  });

  it('cures a zombie player that collects it, as any pickup does', () => {
    const s = map();
    killForKey(s, 1, 4, 3);
    teleport(s, 0, 4, 3).zombieTicks = 200;
    const log = step(s);
    expect(theEvent(log, 'playerCured')).toMatchObject({ player: 0 });
    expect(player(s, 0).zombieTicks).toBe(0);
    expect(player(s, 1).alive).toBe(true);
  });

  it('may walk off a charge laid on the key by whoever collected it', () => {
    const s = map();
    killForKey(s, 1, 4, 3);
    teleport(s, 0, 4, 3);
    const log = step(s, only(0, BOMB));
    theEvent(log, 'bombPlaced');
    theEvent(log, 'playerRevived');
    expect([...s.bombs[0]!.passThrough].sort()).toEqual([0, 1]);
    run(s, 40, only(1, { move: DIR.Right, bomb: false }));
    expect(player(s, 1).x).toBeGreaterThan(5);
  });

  it('the generator destroyed and the field cleared with a player dead clears the map all the same', () => {
    const s = map();
    kill(s, 1, 4, 3);
    s.adventure!.generator.hp = 0;
    setCell(s, 6, 5, CELL.Empty);
    theEvent(step(s), 'roundEnding');
    expect(s.adventure!.outcome).toBe('cleared');
    expect(eventsOf(run(s, ADVENTURE.reviveDropTicks), 'pickupSpawned')).toEqual([]);
  });
});

// ───────────────────────────── the key destroyed ─────────────────────────────

describe('keys · destroyed', () => {
  it('a blast destroys the key, and its player is dead for good', () => {
    const s = map();
    const key = killForKey(s, 1, 4, 3);
    stageCharge(s, 0, 4, 5, { timer: 1, range: 2 });
    expect(theEvent(step(s), 'pickupDestroyed')).toMatchObject({ pickupId: key.id, kind: 'revive', cx: 4, cy: 3 });
    expect(eventsOf(run(s, 5 * ADVENTURE.reviveDropTicks), 'pickupSpawned')).toEqual([]);
    teleport(s, 0, 4, 3);
    step(s);
    expect(player(s, 1)).toMatchObject({ alive: false, canRevive: false });
  });

  it('so does a Pulcinella that walks over it', () => {
    const s = map();
    const key = killForKey(s, 1, 4, 3);
    s.enemies.push(enemyAt(4, 3, 'pulcinella'));
    expect(theEvent(step(s), 'pickupDestroyed')).toMatchObject({ pickupId: key.id, kind: 'revive' });
    expect(pickupAt(s, 4, 3)).toBeUndefined();
  });

  it('no other enemy touches it', () => {
    const s = map();
    killForKey(s, 1, 4, 3);
    s.enemies.push(enemyAt(4, 3, 'zombie'));
    expect(eventsOf(step(s), 'pickupDestroyed')).toEqual([]);
    expect(keyOf(s, 1)).toBeDefined();
  });
});

// ───────────────────────────── whole maps ─────────────────────────────

describe('keys · over whole maps', () => {
  const play = (map: ArenaDef, seed: number, roundTrip: boolean): { hashes: string[]; revived: number } => {
    let s = createGame({ arena: map, players: [0, 1, 2, 3].map((slot) => ({ slot })), seed, roundSeconds: 0 });
    const rand = testRandom(seed);
    const hashes: string[] = [];
    const keys = [0, 0, 0, 0];
    let revived = 0;
    for (let t = 0; t < 3000 && s.phase !== 'over'; t++) {
      const inputs: PlayerInput[] = s.players.map(() => ({
        move: rand() < 0.1 ? null : (Math.floor(rand() * 4) as 0 | 1 | 2 | 3),
        alt: null,
        bomb: rand() < 0.006,
      }));
      const before = new Set(s.pickups.map((pk) => pk.id));
      const events = stepGame(s, inputs);
      for (const pk of s.pickups) {
        if (pk.kind === 'revive' && !before.has(pk.id)) keys[pk.player]! += 1;
        else if (pk.kind !== 'revive') expect(PICKUP_KINDS).toContain(pk.kind);
      }
      // A key on the floor always belongs to a dead player, and lies on floor.
      for (const pk of s.pickups) {
        if (pk.kind !== 'revive') continue;
        expect(s.players[pk.player]!.alive).toBe(false);
        expect(s.grid[pk.cy * s.cols + pk.cx]).toBe(CELL.Empty);
      }
      revived += events.filter((e) => e.type === 'playerRevived').length;
      // Somebody alive lands on the keys now and then: random walks seldom find them.
      const key = s.pickups.find((pk) => pk.kind === 'revive');
      const living = s.players.find((p) => p.alive);
      if (key && living && t % 10 === 0) Object.assign(living, { x: key.cx, y: key.cy, slideDir: null });
      if (roundTrip && t % 61 === 0) s = jsonRoundTrip(s);
      if (t % 100 === 0) hashes.push(hashState(s));
    }
    for (const count of keys) expect(count).toBeLessThanOrEqual(1);
    return { hashes, revived };
  };

  it('one key per player at most, and the same map from the same seed and inputs, also through JSON', () => {
    let revived = 0;
    for (const world of ADVENTURE_WORLDS) {
      for (const seed of [3, 8]) {
        const once = play(world.maps[1]!, seed, false);
        expect(play(world.maps[1]!, seed, true)).toEqual(once);
        revived += once.revived;
      }
    }
    expect(revived).toBeGreaterThan(5);
  });
});
