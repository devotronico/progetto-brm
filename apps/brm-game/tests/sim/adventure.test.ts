/**
 * The adventure: its twenty-seven maps (adventure.ts) and the rules of ADVENTURE in
 * the header of src/sim/types.ts - the enemy generator, the traps, how a map is
 * cleared or lost, the players who are out.
 */
import { describe, expect, it } from 'vitest';
import { ADVENTURE, ENEMY, LINE_TRAPS, SIM, TRAP } from '../../src/config';
import {
  ADVENTURE_STAGES,
  ADVENTURE_WORLDS,
  MAPS_PER_WORLD,
  adventureStage,
  findAdventureArena,
  isAdventureStage,
  worldStart,
} from '../../src/sim/adventure';
import { parseArena } from '../../src/sim/arenas';
import { mapIssue } from '../../src/sim/customMaps';
import { createGame, hashState, stepGame } from '../../src/sim/game';
import {
  CELL,
  DIR,
  type ArenaDef,
  type EnemyState,
  type GameState,
  type PlacedTrap,
  type PlayerInput,
} from '../../src/sim/types';
import {
  arena,
  eventsOf,
  jsonRoundTrip,
  newGame,
  player,
  run,
  runTo,
  setCrate,
  stageCharge,
  step,
  teleport,
  testRandom,
  theEvent,
} from './helpers';

// ───────────────────────────── staging ─────────────────────────────

/**
 * 13×11 open floor: spawns in the corners, the generator in the middle (6, 5).
 */
function lair(extra: Partial<ArenaDef> = {}): ArenaDef {
  return {
    ...arena([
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
    ]),
    generator: { cx: 6, cy: 5, kind: 'zombie', hp: 2 },
    ...extra,
  };
}

/** Nothing reaches the players: they stay alive while the test looks at something else. */
function untouchable(state: GameState): GameState {
  for (const p of state.players) p.invulnTicks = 1_000_000;
  return state;
}

function enemyAt(cx: number, cy: number, kind: EnemyState['kind'] = 'zombie', id = 900 + cx * 20 + cy): EnemyState {
  return {
    id,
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

/** Enemies that never move: walled in a pocket of their own is not needed, they are taken out of the step. */
function fill(state: GameState, enemies: EnemyState[]): void {
  state.enemies.push(...enemies);
  state.enemies.sort((a, b) => a.id - b.id);
}

const generatorCell = (state: GameState): number => {
  const g = state.adventure!.generator;
  return g.cy * state.cols + g.cx;
};

// ───────────────────────────── the maps ─────────────────────────────

describe('adventure · the maps', () => {
  it('has ten worlds of three maps, each with its own enemy, trap and theme', () => {
    expect(ADVENTURE_WORLDS).toHaveLength(10);
    expect(ADVENTURE_STAGES).toBe(30);
    expect(ADVENTURE_WORLDS.map((w) => [w.enemy, w.theme])).toEqual([
      ['zombie', 'cimitero'],
      ['ghost', 'villa'],
      ['pulcinella', 'napoli'],
      ['slime', 'fiaba'],
      ['snowman', 'montagna'],
      ['mole', 'miniera'],
      ['mummy', 'deserto'],
      ['alien', 'astronave'],
      ['vampire', 'castello'],
      ['robot', 'laboratorio'],
    ]);
    expect(new Set(ADVENTURE_WORLDS.map((w) => w.trap)).size).toBe(10);
    expect(ADVENTURE_WORLDS[1]).toMatchObject({ name: 'La Villa Stregata', trap: 'chandelier' });
    expect(ADVENTURE_WORLDS[2]).toMatchObject({ name: 'Napoli a Capodanno', trap: 'rocket' });
    expect(ADVENTURE_WORLDS[4]).toMatchObject({ name: 'La Montagna Innevata', trap: 'avalanche' });
    expect(ADVENTURE_WORLDS[5]).toMatchObject({ name: 'La Miniera', trap: 'cart' });
    expect(ADVENTURE_WORLDS[8]).toMatchObject({ name: 'Il Castello del Vampiro', trap: 'lance' });
    for (const world of ADVENTURE_WORLDS) expect(world.maps).toHaveLength(MAPS_PER_WORLD);
  });

  it('numbers the stages world by world', () => {
    expect(adventureStage(0)).toMatchObject({ world: 0, map: 0 });
    expect(adventureStage(4)).toMatchObject({ world: 1, map: 1 });
    expect(adventureStage(26)).toMatchObject({ world: 8, map: 2 });
    expect(worldStart(3)).toBe(9);
    expect(isAdventureStage(29)).toBe(true);
    expect(isAdventureStage(30)).toBe(false);
    expect(isAdventureStage(1.5)).toBe(false);
    expect(() => adventureStage(-1)).toThrow();
    expect(findAdventureArena('avventura-2-3')).toBe(ADVENTURE_WORLDS[1]!.maps[2]);
    expect(findAdventureArena('piazza-grande')).toBeNull();
  });

  const maps = ADVENTURE_WORLDS.flatMap((world) => world.maps.map((map) => [map.id, world, map] as const));

  it.each(maps)('%s: 21 × 17, playable, with its generator, enemies and traps of the world', (_id, world, map) => {
    expect(map.cols).toBe(21);
    expect(map.rows).toBe(17);
    expect(map.layout.every((row) => row.length === 21)).toBe(true);
    expect(mapIssue(map)).toBeNull();
    const parsed = parseArena(map);
    const g = map.generator!;
    expect(g.kind).toBe(world.enemy);
    // The floor stays in one piece with the generator standing as a wall.
    const walls = parsed.walls.slice();
    walls[g.cy * map.cols + g.cx] = CELL.Wall;
    expect(
      mapIssue({
        ...map,
        layout: map.layout.map((row, cy) => (cy === g.cy ? row.slice(0, g.cx) + '#' + row.slice(g.cx + 1) : row)),
      }),
    ).toBeNull();
    // Enemies: of the world, never more than the generator allows.
    expect(map.enemies!.every((e) => e.kind === world.enemy)).toBe(true);
    const load = map.enemies!.length * (world.enemy === 'slime' ? 2 : 1);
    expect(load).toBeGreaterThan(0);
    expect(load).toBeLessThanOrEqual(ADVENTURE.maxEnemies);
    // Traps: of the world; a line trap strikes at least two cells on the bare floor.
    expect(map.traps!.length).toBeGreaterThan(0);
    expect(map.traps!.every((t) => t.kind === world.trap)).toBe(true);
    const state = createGame({ arena: map, players: [0, 1, 2, 3].map((slot) => ({ slot })), seed: 7, roundSeconds: 0 });
    expect(state.grid[g.cy * map.cols + g.cx]).toBe(CELL.Wall);
    if (LINE_TRAPS.includes(world.trap)) {
      const bare = createGame({ arena: map, players: [{ slot: 0 }], seed: 7, roundSeconds: 0, crateDensity: 0 });
      for (const trap of bare.adventure!.traps) {
        bare.adventure!.traps.forEach((t) => (t.timer = t === trap ? 1 : 1000));
        const warning = theEvent(step(bare), 'trapWarning');
        expect(warning.cells.length, `${map.id} trap at (${trap.cx},${trap.cy})`).toBeGreaterThanOrEqual(2);
        trap.stage = 'idle';
      }
    }
  });

  it('puts the four players together, at the bottom, far from the generator', () => {
    for (const world of ADVENTURE_WORLDS) {
      for (const map of world.maps) {
        const { spawns } = parseArena(map);
        const ys = new Set(spawns.map((s) => s.cy));
        expect(ys.size, map.id).toBe(1);
        expect(Math.max(...spawns.map((s) => s.cx)) - Math.min(...spawns.map((s) => s.cx)), map.id).toBeLessThanOrEqual(
          6,
        );
        expect([...ys][0]! - map.generator!.cy, map.id).toBeGreaterThanOrEqual(8);
      }
    }
  });
});

// ───────────────────────────── creation ─────────────────────────────

describe('adventure · creation', () => {
  it('stands the generator as a wall, keeps the cells around it free and starts its clock', () => {
    const def = lair();
    const filled: ArenaDef = { ...def, layout: def.layout.map((row) => row.replace(/-/g, '+')) };
    const s = newGame(filled, { roundSeconds: 120 });
    const { cols } = s;
    expect(s.grid[5 * cols + 6]).toBe(CELL.Wall);
    for (const [cx, cy] of [
      [6, 4],
      [7, 5],
      [6, 6],
      [5, 5],
    ] as const) {
      expect(s.grid[cy * cols + cx]).toBe(CELL.Empty);
    }
    expect(s.grid[4 * cols + 5]).toBe(CELL.Crate);
    expect(s.adventure).toEqual({
      generator: { cx: 6, cy: 5, kind: 'zombie', hp: 2, maxHp: 2, cooldown: ADVENTURE.spawnTicks, spawned: 0 },
      traps: [],
      outcome: null,
    });
    // No time limit, whatever was asked.
    expect(s.roundTicks).toBe(0);
    expect(s.collapse.totalRings).toBe(0);
  });

  it('a battle has no adventure', () => {
    expect(newGame(arena(lair().layout)).adventure).toBeNull();
  });

  it('keeps the cell traps free of crates and staggers the traps', () => {
    const def = lair({
      layout: lair().layout.map((row) => row.replace(/-/g, '+')),
      traps: [
        { cx: 3, cy: 3, kind: 'hands' },
        { cx: 9, cy: 7, kind: 'hands' },
        { cx: 0, cy: 2, kind: 'fire', dir: DIR.Right },
      ],
    });
    const s = newGame(def);
    expect(s.grid[3 * s.cols + 3]).toBe(CELL.Empty);
    expect(s.grid[7 * s.cols + 9]).toBe(CELL.Empty);
    expect(s.adventure!.traps.map((t) => [t.stage, t.timer])).toEqual([
      ['idle', ADVENTURE.trapLeadTicks],
      ['idle', ADVENTURE.trapLeadTicks + (ADVENTURE.trapStaggerTicks % TRAP.hands.idle)],
      ['idle', ADVENTURE.trapLeadTicks + ((2 * ADVENTURE.trapStaggerTicks) % TRAP.fire.idle)],
    ]);
  });

  it('rejects a generator off the floor and traps in the wrong place', () => {
    expect(() => newGame(lair({ generator: { cx: 0, cy: 5, kind: 'zombie', hp: 2 } }))).toThrow(/generator/);
    expect(() => newGame(lair({ generator: { cx: 1, cy: 1, kind: 'zombie', hp: 2 } }))).toThrow(/generator/);
    expect(() => newGame(lair({ generator: { cx: 6, cy: 5, kind: 'zombie', hp: 0 } }))).toThrow(/hit point/);
    const bad =
      (trap: PlacedTrap): (() => GameState) =>
      () =>
        newGame(lair({ traps: [trap] }));
    expect(bad({ cx: 0, cy: 3, kind: 'hands' })).toThrow(/trap/);
    expect(bad({ cx: 6, cy: 5, kind: 'sand' })).toThrow(/trap/);
    expect(bad({ cx: 3, cy: 3, kind: 'laser', dir: DIR.Up })).toThrow(/trap/);
    expect(bad({ cx: 0, cy: 3, kind: 'laser', dir: DIR.Left })).toThrow(/trap/);
    expect(bad({ cx: 0, cy: 3, kind: 'laser' })).toThrow(/trap/);
    expect(() => newGame({ ...arena(lair().layout), traps: [{ cx: 3, cy: 3, kind: 'hands' }] })).toThrow(/generator/);
  });

  it('starts a player who is out dead, and only on the maps of the adventure', () => {
    const players = [{ slot: 0 }, { slot: 1, out: true }];
    const s = createGame({ arena: lair(), players, seed: 1, roundSeconds: 0 });
    expect(player(s, 0).alive).toBe(true);
    expect(player(s, 1)).toMatchObject({ alive: false, deathTick: 0, deathCause: null });
    const battle = createGame({ arena: arena(lair().layout), players, seed: 1, roundSeconds: 0 });
    expect(player(battle, 1).alive).toBe(true);
  });

  it('a player turned zombie does not bite its teammates, and two that touch are cured', () => {
    const s = newGame(lair(), { players: 3 });
    teleport(s, 0, 2, 2);
    teleport(s, 1, 2, 2);
    teleport(s, 2, 10, 8);
    player(s, 0).zombieTicks = 300;
    let log = run(s, 5);
    expect(eventsOf(log, 'playerDied')).toEqual([]);
    expect(player(s, 1).alive).toBe(true);
    // Another zombie teammate on the same spot: both are themselves again.
    player(s, 1).zombieTicks = 300;
    log = step(s);
    expect(eventsOf(log, 'playerCured').map((e) => e.player)).toEqual([0, 1]);
    expect(s.players.map((p) => p.zombieTicks)).toEqual([0, 0, 0]);
  });
});

// ───────────────────────────── generator ─────────────────────────────

describe('adventure · the enemy generator', () => {
  it('sends out an enemy every ADVENTURE.spawnTicks, turning clockwise from Up', () => {
    const s = untouchable(newGame(lair()));
    const log = runTo(s, ADVENTURE.spawnTicks);
    const first = theEvent(log, 'enemySpawned');
    expect(first).toMatchObject({ tick: ADVENTURE.spawnTicks, kind: 'zombie', x: 6, y: 4, fromX: 6, fromY: 5 });
    const spawned = s.enemies.find((e) => e.id === first.enemyId)!;
    expect(spawned).toMatchObject({ x: 6, y: 4, dir: DIR.Up, kind: 'zombie' });
    expect(s.adventure!.generator).toMatchObject({ cooldown: ADVENTURE.spawnTicks, spawned: 1 });
    const next = theEvent(runTo(s, 2 * ADVENTURE.spawnTicks), 'enemySpawned');
    expect(next).toMatchObject({ x: 7, y: 5 });
    expect(s.enemies.find((e) => e.id === next.enemyId)!.dir).toBe(DIR.Right);
  });

  it('waits at the limit of the map, a slime that has not split counting for two', () => {
    const s = untouchable(newGame(lair({ generator: { cx: 6, cy: 5, kind: 'slime', hp: 2 } })));
    fill(
      s,
      [1, 2, 3, 4, 5].map((k) => enemyAt(k * 2, 9, 'slime')),
    );
    const moving = s.enemies.slice();
    const freeze = (): void => {
      for (const e of moving) {
        e.x = Math.round(e.x);
        e.y = 9;
      }
    };
    for (let t = 0; t < ADVENTURE.spawnTicks + 30; t++) {
      expect(eventsOf(step(s), 'enemySpawned')).toEqual([]);
      freeze();
    }
    expect(s.adventure!.generator.cooldown).toBe(0);
    moving[0]!.split = true;
    expect(theEvent(step(s), 'enemySpawned').kind).toBe('slime');
    expect(s.enemies).toHaveLength(6);
  });

  it('waits while every cell around it is taken, and sends out onto the first one freed', () => {
    const s = untouchable(newGame(lair(), { players: 4 }));
    teleport(s, 0, 6, 4);
    teleport(s, 1, 7, 5);
    teleport(s, 2, 6, 6);
    teleport(s, 3, 5, 5);
    runTo(s, ADVENTURE.spawnTicks + 10);
    expect(s.enemies).toEqual([]);
    teleport(s, 2, 9, 9);
    expect(theEvent(step(s), 'enemySpawned')).toMatchObject({ x: 6, y: 6 });
  });

  it('takes a hit from every blast that reaches it; the blast stops there, pierce or not', () => {
    const s = untouchable(newGame(lair({ generator: { cx: 6, cy: 5, kind: 'robot', hp: 2 } })));
    // An enemy far away keeps the map going.
    fill(s, [enemyAt(1, 9, 'slime')]);
    stageCharge(s, 0, 4, 5, { timer: 1, range: 4, pierce: true });
    const log = step(s);
    expect(theEvent(log, 'generatorHit')).toMatchObject({ by: 0, hp: 1, cx: 6, cy: 5 });
    expect(eventsOf(log, 'generatorDestroyed')).toEqual([]);
    expect(theEvent(log, 'explosion').reach[DIR.Right]).toBe(1);
    expect(s.grid[generatorCell(s)]).toBe(CELL.Wall);
    // A robot's blast counts too.
    stageCharge(s, 0, 6, 3, { timer: 1, range: 2 });
    s.bombs[s.bombs.length - 1]!.owner = -1;
    const fall = step(s);
    expect(theEvent(fall, 'generatorHit')).toMatchObject({ by: -1, hp: 0 });
    expect(theEvent(fall, 'generatorDestroyed')).toMatchObject({ by: -1, cx: 6, cy: 5 });
    expect(s.grid[generatorCell(s)]).toBe(CELL.Empty);
    expect(s.adventure!.generator.hp).toBe(0);
    // Gone: it sends out nobody any more, and blasts fly over its cell.
    expect(eventsOf(run(s, 2 * ADVENTURE.spawnTicks), 'enemySpawned')).toEqual([]);
    stageCharge(s, 0, 4, 5, { timer: 1, range: 3 });
    const after = step(s);
    expect(eventsOf(after, 'generatorHit')).toEqual([]);
    expect(theEvent(after, 'explosion').reach[DIR.Right]).toBe(3);
  });

  it('is hit once by each of two blasts in the same tick', () => {
    const s = untouchable(newGame(lair({ generator: { cx: 6, cy: 5, kind: 'zombie', hp: 3 } })));
    stageCharge(s, 0, 4, 5, { timer: 1, range: 2 });
    stageCharge(s, 0, 8, 5, { timer: 1, range: 2 });
    expect(eventsOf(step(s), 'generatorHit').map((e) => e.hp)).toEqual([2, 1]);
  });
});

// ───────────────────────────── end of a map ─────────────────────────────

describe('adventure · end of a map', () => {
  it('is cleared once the generator is down and no enemy is left, then over with no winner', () => {
    const s = untouchable(newGame(lair({ generator: { cx: 6, cy: 5, kind: 'zombie', hp: 1 } })));
    fill(s, [enemyAt(2, 7)]);
    stageCharge(s, 0, 4, 5, { timer: 1, range: 2 });
    step(s);
    expect(s.adventure!.generator.hp).toBe(0);
    run(s, 5);
    expect(s.phase).toBe('playing');
    s.enemies = [];
    const log = step(s);
    expect(theEvent(log, 'roundEnding').tick).toBe(s.tick);
    expect(s.phase).toBe('ending');
    expect(s.adventure!.outcome).toBe('cleared');
    const end = run(s, SIM.roundEndTicks);
    expect(theEvent(end, 'roundOver').winner).toBeNull();
    expect(s.phase).toBe('over');
    expect(s.winner).toBeNull();
    expect(s.adventure!.outcome).toBe('cleared');
  });

  it('is not cleared while a slime puddle is left: its slime rises, and the map waits for it too', () => {
    const s = untouchable(newGame(lair({ generator: { cx: 6, cy: 5, kind: 'slime', hp: 1 } })));
    s.adventure!.generator.hp = 0;
    s.grid[generatorCell(s)] = CELL.Empty;
    s.goo.push({ cx: 3, cy: 3, timer: 2 });
    step(s);
    expect(s.phase).toBe('playing');
    expect(theEvent(step(s), 'slimeRisen')).toMatchObject({ cx: 3, cy: 3 });
    expect(s.phase).toBe('playing');
    s.enemies = [];
    step(s);
    expect(s.adventure!.outcome).toBe('cleared');
  });

  it('a slime puddle waits at the limit of the map, ADVENTURE.maxEnemies, like the generator', () => {
    const s = untouchable(newGame(lair({ generator: { cx: 6, cy: 5, kind: 'slime', hp: 1 } })));
    // Four whole slimes count for 8: room for one more whole slime, not for two.
    fill(
      s,
      [1, 2, 3, 4].map((k) => enemyAt(k * 2, 9, 'slime')),
    );
    s.goo.push({ cx: 3, cy: 3, timer: 1 }, { cx: 9, cy: 3, timer: 1 });
    expect(eventsOf(run(s, 5), 'slimeRisen').map((e) => [e.cx, e.cy])).toEqual([[3, 3]]);
    expect(s.goo).toEqual([{ cx: 9, cy: 3, timer: 0 }]);
    s.enemies.shift();
    expect(eventsOf(step(s), 'slimeRisen').map((e) => [e.cx, e.cy])).toEqual([[9, 3]]);
  });

  it('is not cleared by killing every enemy while the generator stands', () => {
    const s = untouchable(newGame(lair()));
    run(s, 30);
    expect(s.enemies).toEqual([]);
    expect(s.phase).toBe('playing');
  });

  it('is lost when no player is left; one player down is not enough', () => {
    const s = newGame(lair(), { players: 2 });
    s.players[0]!.alive = false;
    step(s);
    expect(s.phase).toBe('playing');
    s.players[1]!.alive = false;
    step(s);
    expect(s.phase).toBe('ending');
    expect(s.adventure!.outcome).toBe('failed');
    run(s, SIM.roundEndTicks);
    expect(s.phase).toBe('over');
    expect(s.winner).toBeNull();
  });

  it('a lone player who dies loses the map, and a player who is out counts for nothing', () => {
    const solo = newGame(lair(), { players: 1 });
    solo.players[0]!.alive = false;
    step(solo);
    expect(solo.adventure!.outcome).toBe('failed');
    const s = createGame({ arena: lair(), players: [{ slot: 0, out: true }, { slot: 2 }], seed: 3, roundSeconds: 0 });
    step(s);
    expect(s.phase).toBe('playing');
    s.players[1]!.alive = false;
    step(s);
    expect(s.adventure!.outcome).toBe('failed');
  });

  it('a blast that kills the last enemy and the last player clears the map', () => {
    const s = newGame(lair({ generator: { cx: 6, cy: 5, kind: 'zombie', hp: 1 } }), { players: 1 });
    s.adventure!.generator.hp = 0;
    s.grid[generatorCell(s)] = CELL.Empty;
    fill(s, [enemyAt(3, 1)]);
    teleport(s, 0, 2, 1);
    stageCharge(s, 0, 1, 1, { timer: 1, range: 3 });
    step(s);
    expect(player(s, 0).alive).toBe(false);
    expect(s.enemies).toEqual([]);
    expect(s.adventure!.outcome).toBe('cleared');
  });
});

// ───────────────────────────── traps ─────────────────────────────

describe('adventure · traps', () => {
  const handsAt = (cx: number, cy: number): PlacedTrap => ({ cx, cy, kind: 'hands' });

  it('a cell trap warns, strikes its own cell and rests, on the ticks of TRAP', () => {
    const s = untouchable(newGame(lair({ traps: [handsAt(3, 3)] })));
    const log = run(s, ADVENTURE.trapLeadTicks + TRAP.hands.warn + TRAP.hands.active + TRAP.hands.idle + 1);
    const warnings = eventsOf(log, 'trapWarning');
    const strikes = eventsOf(log, 'trapStruck');
    const first = ADVENTURE.trapLeadTicks;
    const period = TRAP.hands.warn + TRAP.hands.active + TRAP.hands.idle;
    expect(warnings.map((e) => e.tick)).toEqual([first, first + period]);
    expect(strikes.map((e) => e.tick)).toEqual([first + TRAP.hands.warn]);
    expect(warnings[0]).toMatchObject({ trap: 0, kind: 'hands', cells: [{ cx: 3, cy: 3 }] });
    expect(s.adventure!.traps[0]!.stage).toBe('warning');
  });

  it('kills a player on its cell while active - after the warning, not before - with cause trap', () => {
    const s = newGame(lair({ traps: [handsAt(3, 3)] }));
    teleport(s, 0, 3, 3);
    s.adventure!.traps[0]!.timer = 1;
    step(s);
    expect(s.adventure!.traps[0]!.stage).toBe('warning');
    run(s, TRAP.hands.warn - 1);
    expect(player(s, 0).alive).toBe(true);
    const log = step(s);
    expect(theEvent(log, 'trapStruck').tick).toBe(s.tick);
    expect(theEvent(log, 'playerDied')).toMatchObject({ player: 0, cause: 'trap', killedBy: null });
  });

  it('takes a shield like a flame, spares the invulnerable, the enemies and the players beside it', () => {
    const s = newGame(lair({ traps: [handsAt(3, 3)] }), { players: 3 });
    teleport(s, 0, 3, 3);
    player(s, 0).shield = true;
    teleport(s, 1, 4, 3);
    teleport(s, 2, 3, 3);
    player(s, 2).invulnTicks = 1000;
    fill(s, [enemyAt(3, 3)]);
    s.enemies[0]!.x = 3;
    const trap = s.adventure!.traps[0]!;
    trap.stage = 'warning';
    trap.timer = 1;
    trap.cells = [{ cx: 3, cy: 3 }];
    // Keep the enemy where it is and harmless for this tick.
    s.enemies[0]!.sheltered = true;
    const log = step(s);
    expect(theEvent(log, 'shieldBroken').player).toBe(0);
    expect(player(s, 0).alive).toBe(true);
    expect(player(s, 1).alive).toBe(true);
    expect(player(s, 2).alive).toBe(true);
    expect(s.enemies).toHaveLength(1);
  });

  it('a line trap strikes from its wall up to ADVENTURE.lineLength cells, stopping before a crate', () => {
    const s = untouchable(newGame(lair({ traps: [{ cx: 0, cy: 2, kind: 'fire', dir: DIR.Right }] })));
    const trap = s.adventure!.traps[0]!;
    trap.timer = 1;
    const open = theEvent(step(s), 'trapWarning');
    expect(open.cells).toEqual(Array.from({ length: ADVENTURE.lineLength }, (_, i) => ({ cx: i + 1, cy: 2 })));
    trap.stage = 'idle';
    trap.timer = 1;
    setCrate(s, 4, 2);
    expect(theEvent(step(s), 'trapWarning').cells).toEqual([
      { cx: 1, cy: 2 },
      { cx: 2, cy: 2 },
      { cx: 3, cy: 2 },
    ]);
    // The cells stay those of the warning even if the crate burns away meanwhile.
    s.grid[2 * s.cols + 4] = CELL.Empty;
    run(s, TRAP.fire.warn);
    expect(trap.stage).toBe('active');
    expect(trap.cells).toHaveLength(3);
  });

  it('a line trap stops before the generator', () => {
    const s = untouchable(newGame(lair({ traps: [{ cx: 0, cy: 5, kind: 'laser', dir: DIR.Right }] })));
    s.adventure!.traps[0]!.timer = 1;
    expect(theEvent(step(s), 'trapWarning').cells.map((c) => c.cx)).toEqual([1, 2, 3, 4, 5]);
  });
});

// ───────────────────────────── determinism ─────────────────────────────

describe('adventure · determinism', () => {
  const pilots = (seed: number): (() => PlayerInput)[] => {
    const rand = testRandom(seed);
    return [0, 1, 2, 3].map(() => () => ({
      move: rand() < 0.15 ? null : (Math.floor(rand() * 4) as 0 | 1 | 2 | 3),
      alt: null,
      bomb: rand() < 0.03,
    }));
  };

  it.each(ADVENTURE_WORLDS.map((w) => w.maps[2]!))('$id: same seed and inputs, same map, also through JSON', (map) => {
    const play = (roundTrip: boolean): string[] => {
      let s = createGame({ arena: map, players: [0, 1, 2, 3].map((slot) => ({ slot })), seed: 11, roundSeconds: 0 });
      const drive = pilots(5);
      const hashes: string[] = [];
      for (let t = 0; t < 1500 && s.phase !== 'over'; t++) {
        stepGame(
          s,
          drive.map((d) => d()),
        );
        if (roundTrip && t % 97 === 0) s = jsonRoundTrip(s);
        if (t % 100 === 0) hashes.push(hashState(s));
      }
      return hashes;
    };
    expect(play(true)).toEqual(play(false));
  });

  it('enemies never go over the limit over a long map, whatever happens', () => {
    for (const world of ADVENTURE_WORLDS) {
      const s = createGame({ arena: world.maps[0]!, players: [{ slot: 0 }], seed: 4, roundSeconds: 0 });
      untouchable(s);
      for (let t = 0; t < 12 * ADVENTURE.spawnTicks; t++) {
        stepGame(s, []);
        expect(s.enemies.length).toBeLessThanOrEqual(ADVENTURE.maxEnemies);
      }
      expect(s.adventure!.generator.spawned).toBeGreaterThan(0);
    }
  });
});

void ENEMY;
