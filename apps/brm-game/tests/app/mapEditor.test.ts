import { describe, expect, it } from 'vitest';
import {
  createEditor,
  editorIssue,
  isDirty,
  newMap,
  paintCell,
  reduceEditor,
  resizeMap,
  setSpawnMode,
  toolEnabled,
  type EditorAction,
  type EditorState,
} from '../../src/app/mapEditor';
import { MAP_LIMITS, mapIssue } from '../../src/sim/customMaps';
import type { ArenaDef } from '../../src/sim/types';

const ID = 'mappa-abc';
const at = (map: ArenaDef, cx: number, cy: number): string => map.layout[cy]![cx]!;

/** Applies actions in order; returns the final state and every effect type along the way. */
function run(state: EditorState, ...actions: EditorAction[]): { state: EditorState; effects: string[] } {
  const effects: string[] = [];
  for (const action of actions) {
    const result = reduceEditor(state, action);
    state = result.state;
    for (const effect of result.effects) effects.push(effect.type === 'sound' ? `sound:${effect.sound}` : effect.type);
  }
  return { state, effects };
}

describe('a new map', () => {
  it('starts playable: border wall, pillars, the four spawns in the corners with free cells around them', () => {
    const map = newMap(ID, 'Mappa 1');
    expect(map).toMatchObject({ cols: 15, rows: 13, custom: true, spawnMode: 'manual', lootMode: 'random' });
    expect(map.layout[0]).toBe('#'.repeat(15));
    expect(at(map, 1, 1)).toBe('1');
    expect(at(map, 13, 11)).toBe('2');
    expect(at(map, 13, 1)).toBe('3');
    expect(at(map, 1, 11)).toBe('4');
    expect(at(map, 2, 1)).toBe('-');
    expect(at(map, 2, 2)).toBe('#');
    expect(mapIssue(map)).toBeNull();
  });

  it('stays playable at every size', () => {
    for (let cols = MAP_LIMITS.minCols; cols <= MAP_LIMITS.maxCols; cols++) {
      for (let rows = MAP_LIMITS.minRows; rows <= MAP_LIMITS.maxRows; rows++) {
        const map = resizeMap(newMap(ID, 'x'), cols, rows);
        expect(map.layout).toHaveLength(rows);
        expect(map.layout.every((row) => row.length === cols)).toBe(true);
        expect(mapIssue(map), `${cols}x${rows}`).toBeNull();
      }
    }
  });
});

describe('resizeMap', () => {
  it('keeps the cells that stay inside, walls the new border and fills the rest with crate cells', () => {
    const map = paintCell(newMap(ID, 'x'), 3, 3, 'crate');
    const wider = resizeMap(map, 17, 13);
    expect(wider.cols).toBe(17);
    expect(at(wider, 3, 3)).toBe('+');
    expect(at(wider, 16, 5)).toBe('#');
    expect(at(wider, 14, 5)).toBe('.');
  });

  it('puts back near their corner the spawns that fell off, and drops the pickups that did', () => {
    const map = {
      ...newMap(ID, 'x'),
      lootMode: 'placed' as const,
      pickups: [{ cx: 12, cy: 5, kind: 'kick' as const }],
    };
    const narrower = resizeMap(map, 11, 13);
    expect(narrower.pickups).toEqual([]);
    expect(narrower.layout.join('')).toContain('2');
    expect(narrower.layout.join('')).toContain('3');
    expect(at(narrower, 9, 1)).toBe('3');
  });

  it('stays within the limits', () => {
    const map = newMap(ID, 'x');
    expect(resizeMap(map, 99, 99)).toMatchObject({ cols: MAP_LIMITS.maxCols, rows: MAP_LIMITS.maxRows });
    expect(resizeMap(map, 1, 1)).toMatchObject({ cols: MAP_LIMITS.minCols, rows: MAP_LIMITS.minRows });
  });
});

describe('paintCell', () => {
  const base = newMap(ID, 'x');

  it('paints terrain, never on the border', () => {
    expect(at(paintCell(base, 3, 1, 'wall'), 3, 1)).toBe('#');
    expect(at(paintCell(base, 3, 1, 'floor'), 3, 1)).toBe('-');
    expect(paintCell(base, 0, 3, 'floor')).toBe(base);
  });

  it('leaves spawn points alone with terrain other than walls', () => {
    expect(paintCell(base, 1, 1, 'crate')).toBe(base);
    expect(at(paintCell(base, 1, 1, 'wall'), 1, 1)).toBe('#');
  });

  it('moves a spawn point, and erases it', () => {
    const moved = paintCell(base, 5, 5, 'spawn1');
    expect(at(moved, 5, 5)).toBe('1');
    expect(at(moved, 1, 1)).toBe('-');
    expect(at(paintCell(moved, 5, 5, 'erase'), 5, 5)).toBe('-');
  });

  it('mirrors terrain across both middle lines', () => {
    const mirrored = paintCell(base, 3, 3, 'wall', true);
    for (const [cx, cy] of [
      [3, 3],
      [11, 3],
      [3, 9],
      [11, 9],
    ] as const) {
      expect(at(mirrored, cx, cy)).toBe('#');
    }
  });

  it('places pickups only when the map uses them, one per cell, never on walls or spawns, up to the limit', () => {
    expect(paintCell(base, 3, 3, 'shield')).toBe(base);
    const placed = setSpawnMode({ ...base, lootMode: 'placed' }, 'manual');
    expect(toolEnabled(placed, 'shield')).toBe(true);
    const one = paintCell(placed, 3, 3, 'shield');
    expect(one.pickups).toEqual([{ cx: 3, cy: 3, kind: 'shield' }]);
    expect(paintCell(one, 3, 3, 'kick').pickups).toEqual([{ cx: 3, cy: 3, kind: 'kick' }]);
    expect(paintCell(one, 2, 2, 'kick')).toBe(one);
    expect(paintCell(one, 1, 1, 'kick')).toBe(one);
    expect(paintCell(one, 3, 3, 'wall').pickups).toEqual([]);
    let full = placed;
    for (let cy = 1; cy <= 11; cy += 2) for (let cx = 3; cx <= 13; cx++) full = paintCell(full, cx, cy, 'bomb');
    expect(full.pickups).toHaveLength(MAP_LIMITS.maxPickups);
  });
});

describe('zombies', () => {
  const base = newMap(ID, 'x');

  it('are always offered, and go on floor without a spawn point, which becomes free floor', () => {
    expect(toolEnabled(base, 'zombie')).toBe(true);
    expect(at(base, 7, 5)).toBe('.');
    const one = paintCell(base, 7, 5, 'zombie');
    expect(one.enemies).toEqual([{ cx: 7, cy: 5, kind: 'zombie' }]);
    expect(at(one, 7, 5)).toBe('-');
    expect(paintCell(one, 7, 5, 'zombie')).toBe(one);
    expect(paintCell(one, 2, 2, 'zombie')).toBe(one);
    expect(paintCell(one, 1, 1, 'zombie')).toBe(one);
    expect(base.enemies).toBeUndefined();
  });

  it('keep their cell free: other terrain leaves it alone, a wall, a spawn point or the eraser take them off', () => {
    const one = paintCell(base, 7, 5, 'zombie');
    expect(paintCell(one, 7, 5, 'crate')).toBe(one);
    expect(paintCell(one, 7, 5, 'wall').enemies).toEqual([]);
    expect(paintCell(one, 7, 5, 'erase').enemies).toEqual([]);
    const spawned = paintCell(one, 7, 5, 'spawn1');
    expect(spawned.enemies).toEqual([]);
    expect(at(spawned, 7, 5)).toBe('1');
  });

  it('share no cell with a pickup: each takes the place of the other', () => {
    const placed = { ...base, lootMode: 'placed' as const };
    const pickup = paintCell(placed, 7, 5, 'shield');
    const zombie = paintCell(pickup, 7, 5, 'zombie');
    expect(zombie.pickups).toEqual([]);
    expect(zombie.enemies).toHaveLength(1);
    const back = paintCell(zombie, 7, 5, 'kick');
    expect(back.enemies).toEqual([]);
    expect(back.pickups).toEqual([{ cx: 7, cy: 5, kind: 'kick' }]);
  });

  it('are mirrored, up to the limit, and fall off with the cells of a smaller map', () => {
    const mirrored = paintCell(base, 5, 5, 'zombie', true);
    expect(mirrored.enemies).toHaveLength(4);
    let full = base;
    for (let cy = 3; cy <= 9; cy += 2) for (let cx = 3; cx <= 11; cx++) full = paintCell(full, cx, cy, 'zombie');
    expect(full.enemies).toHaveLength(MAP_LIMITS.maxEnemies);
    const smaller = resizeMap(paintCell(base, 13, 6, 'zombie'), 11, 13);
    expect(smaller.enemies).toEqual([]);
  });

  it('slimes, mummies, aliens and robots go the same way, one enemy per cell, and count towards the same limit', () => {
    expect(toolEnabled(base, 'slime')).toBe(true);
    expect(toolEnabled(base, 'mummy')).toBe(true);
    expect(toolEnabled(base, 'alien')).toBe(true);
    expect(toolEnabled(base, 'robot')).toBe(true);
    expect(paintCell(base, 5, 5, 'mummy').enemies).toEqual([{ cx: 5, cy: 5, kind: 'mummy' }]);
    expect(paintCell(base, 5, 5, 'alien').enemies).toEqual([{ cx: 5, cy: 5, kind: 'alien' }]);
    expect(paintCell(base, 5, 5, 'robot').enemies).toEqual([{ cx: 5, cy: 5, kind: 'robot' }]);
    const both = paintCell(paintCell(base, 7, 5, 'zombie'), 9, 5, 'slime');
    expect(both.enemies).toEqual([
      { cx: 7, cy: 5, kind: 'zombie' },
      { cx: 9, cy: 5, kind: 'slime' },
    ]);
    expect(paintCell(both, 7, 5, 'slime').enemies).toEqual([
      { cx: 9, cy: 5, kind: 'slime' },
      { cx: 7, cy: 5, kind: 'slime' },
    ]);
    let full = base;
    for (let cy = 3; cy <= 9; cy += 2) {
      for (let cx = 3; cx <= 11; cx++)
        full = paintCell(full, cx, cy, (['zombie', 'slime', 'mummy', 'alien', 'robot'] as const)[cx % 5]!);
    }
    expect(full.enemies).toHaveLength(MAP_LIMITS.maxEnemies);
  });

  it('block saving while one is too close to a spawn point', () => {
    const near = createEditor(paintCell(base, 3, 1, 'zombie'), false);
    expect(editorIssue(near)?.problem).toBe('enemyNearSpawn');
    expect(editorIssue(createEditor(paintCell(base, 7, 5, 'zombie'), false))).toBeNull();
  });
});

describe('spawn modes', () => {
  it('takes the markers off when the CPU picks, and brings them back to the corners', () => {
    const auto = setSpawnMode(newMap(ID, 'x'), 'auto');
    expect(auto.layout.join('')).not.toMatch(/[1234]/);
    expect(toolEnabled(auto, 'spawn1')).toBe(false);
    expect(mapIssue(auto)).toBeNull();
    const manual = setSpawnMode(auto, 'manual');
    expect(at(manual, 1, 1)).toBe('1');
    expect(at(manual, 13, 11)).toBe('2');
  });
});

describe('reduceEditor', () => {
  const fresh = (): EditorState => createEditor(newMap(ID, 'Mappa 1'), false);

  it('paints at the cursor with the action key, and moves the cursor inside the border', () => {
    const { state } = run(fresh(), { type: 'menu', action: 'confirm' });
    expect(at(state.map, 7, 6)).toBe('#');
    const far = run(state, ...Array.from({ length: 20 }, (): EditorAction => ({ type: 'menu', action: 'left' })));
    expect(far.state.cursor).toEqual({ cx: 1, cy: 6 });
  });

  it('goes from the grid to the panel and changes the options there', () => {
    let { state } = run(fresh(), { type: 'menu', action: 'back' });
    expect(state.focus).toBe('panel');
    state = run(state, { type: 'adjust', row: 'cols', delta: 1 }).state;
    expect(state.map.cols).toBe(16);
    state = run(state, { type: 'adjust', row: 'theme', delta: 1 }).state;
    expect(state.map.theme).toBe('giardino');
    state = run(state, { type: 'adjust', row: 'loot', delta: 1 }).state;
    expect(state.map.lootMode).toBe('placed');
    state = run(state, { type: 'pickTool', tool: 'kick' }).state;
    expect(state.tool).toBe('kick');
    // Back to random pickups: the pickup tool no longer applies.
    state = run(state, { type: 'adjust', row: 'loot', delta: -1 }).state;
    expect(state.tool).toBe('wall');
  });

  it('saves only a playable map with a name', () => {
    const nameless = run(fresh(), { type: 'rename', name: '   ' });
    expect(editorIssue(nameless.state)?.problem).toBe('noName');
    expect(run(nameless.state, { type: 'activate', row: 'save' }).effects).toEqual(['sound:uiBack']);
    const saved = run(fresh(), { type: 'activate', row: 'save' });
    expect(saved.effects).toEqual(['sound:uiConfirm', 'save']);
    expect(isDirty(saved.state)).toBe(false);
    expect(saved.state.justSaved).toBe(true);
  });

  it('asks twice before leaving with unsaved changes', () => {
    const changed = run(fresh(), { type: 'menu', action: 'confirm' }, { type: 'menu', action: 'back' });
    const once = run(changed.state, { type: 'menu', action: 'back' });
    expect(once.state.pending).toBe('exit');
    expect(once.effects).not.toContain('exit');
    expect(run(once.state, { type: 'menu', action: 'back' }).effects).toContain('exit');
    // Anything else in between is an answer: the next back asks again.
    const reset = run(once.state, { type: 'menu', action: 'down' }, { type: 'menu', action: 'back' });
    expect(reset.effects).not.toContain('exit');
  });

  it('leaves a saved map at once, and deletes it on a second press', () => {
    const stored = createEditor(newMap(ID, 'Mappa 1'), true);
    expect(run(stored, { type: 'menu', action: 'back' }, { type: 'menu', action: 'back' }).effects).toContain('exit');
    const once = run(stored, { type: 'activate', row: 'remove' });
    expect(once.state.pending).toBe('remove');
    expect(run(once.state, { type: 'activate', row: 'remove' }).effects).toContain('remove');
    // A new map has nothing to delete.
    expect(run(fresh(), { type: 'activate', row: 'remove' }).effects).toEqual([]);
  });

  it('cuts a name to the limit', () => {
    const { state } = run(fresh(), { type: 'rename', name: 'x'.repeat(60) });
    expect(state.map.name).toHaveLength(MAP_LIMITS.maxName);
  });
});
