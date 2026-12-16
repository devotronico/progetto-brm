import { PICKUP_KINDS, type EnemyKind, type PickupKind } from '../../config';
import { SLOT_LOOKS } from '../../contracts';
import { MAP_LIMITS } from '../../sim/customMaps';
import type { ArenaDef, CellPos } from '../../sim/types';
import {
  EDITOR_TOOLS,
  editorIssue,
  editorRowEnabled,
  isDirty,
  isEnemyTool,
  toolEnabled,
  type EditorAction,
  type EditorButton,
  type EditorIssue,
  type EditorRow,
  type EditorState,
  type EditorTool,
  type EditorValueRow,
} from '../mapEditor';
import { T } from '../strings';
import { append, h, setChildren, setText } from './dom';
import { ENEMY_COLORS, PICKUP_COLORS, icon } from './icons';
import { mapTint } from './miniMap';
import { button, garland, valueRow, type ValueRow } from './widgets';

export interface EditorScreenOptions {
  dispatch(action: EditorAction): void;
}

export interface EditorScreen {
  readonly el: HTMLElement;
  render(state: EditorState): void;
  /** The keyboard goes to the name field. */
  focusName(): void;
  /** The screen is going away: the field gives the keyboard back to the game. */
  release(): void;
}

const VALUE_ROWS: readonly { row: EditorValueRow; label: string }[] = [
  { row: 'cols', label: T.editor.rows.cols },
  { row: 'rows', label: T.editor.rows.rows },
  { row: 'theme', label: T.editor.rows.theme },
  { row: 'crates', label: T.editor.rows.crates },
  { row: 'spawns', label: T.editor.rows.spawns },
  { row: 'loot', label: T.editor.rows.loot },
  { row: 'mirror', label: T.editor.rows.mirror },
  { row: 'tool', label: T.editor.rows.tool },
];

const isPickup = (tool: EditorTool): tool is PickupKind => (PICKUP_KINDS as readonly string[]).includes(tool);

export function toolName(tool: EditorTool): string {
  if (isPickup(tool)) return T.pickups[tool].name;
  if (isEnemyTool(tool)) return T.enemies[tool].name;
  if (tool.startsWith('spawn')) return T.editor.tools.spawn(Number(tool.slice(-1)));
  return T.editor.tools[tool as 'maybe' | 'crate' | 'floor' | 'wall' | 'erase'];
}

/** A pickup token as the map shows it: the icon on a disc of its colour. */
function pickupToken(kind: PickupKind): HTMLElement {
  const token = h('span', { class: 'mc-cell__pickup' }, icon(kind));
  token.style.setProperty('--token', PICKUP_COLORS[kind]);
  return token;
}

/** An enemy as the map shows it: its icon on a dark disc. */
function enemyToken(kind: EnemyKind): HTMLElement {
  const token = h('span', { class: 'mc-cell__enemy' }, icon(kind));
  token.style.setProperty('--token', ENEMY_COLORS[kind]);
  return token;
}

/** A spawn point: its number on a disc of the colour of the seat that starts there in a four-player round. */
function spawnToken(n: number): HTMLElement {
  const token = h('span', { class: 'mc-cell__spawn' }, String(n));
  token.style.setProperty('--seat', SLOT_LOOKS[n - 1]!.color);
  return token;
}

const TERRAIN_CLASS: Readonly<Record<string, string>> = {
  '#': 'is-wall',
  '+': 'is-crate',
  '.': 'is-maybe',
  '-': 'is-free',
};

/** The look of a tool in the palette: a cell painted with it. */
function toolSwatch(tool: EditorTool): HTMLElement {
  if (isPickup(tool)) return h('span', { class: 'mc-cell is-free' }, pickupToken(tool));
  if (isEnemyTool(tool)) return h('span', { class: 'mc-cell is-free' }, enemyToken(tool));
  if (tool.startsWith('spawn')) return h('span', { class: 'mc-cell is-free' }, spawnToken(Number(tool.slice(-1))));
  if (tool === 'erase') return h('span', { class: 'mc-cell is-free mc-cell--erase' }, icon('close'));
  const mark = { maybe: '.', crate: '+', floor: '-', wall: '#' }[tool as 'maybe' | 'crate' | 'floor' | 'wall'];
  return h('span', { class: `mc-cell ${TERRAIN_CLASS[mark]}` });
}

/**
 * The map editor: the map drawn as a plan, cell by cell, on the left - the cursor
 * paints with the tool in hand, and so does the mouse, with a click or a drag - and
 * on the right a sheet with the name, the options of the map, the tool palette and
 * the buttons. Underneath, what is missing for the map to be played.
 */
export function createEditorScreen(options: EditorScreenOptions): EditorScreen {
  const { dispatch } = options;

  // ───────────────────────────── map ─────────────────────────────

  const grid = h('div', { class: 'mc-editor__map', role: 'grid', 'aria-label': T.editor.title });
  /** Holds the colours of the theme, for the map and the palette alike. */
  const body = h('div', { class: 'mc-editor__body' });
  const note = h('p', { class: 'mc-editor__note' });
  let cells: HTMLElement[] = [];
  /** What each cell showed at the last render, to touch only the cells that changed. */
  let shown: string[] = [];
  let size = '';
  let painting = false;

  function cellAt(x: number, y: number): CellPos | null {
    const target = document.elementFromPoint(x, y);
    const cell = target instanceof Element ? target.closest<HTMLElement>('[data-cx]') : null;
    if (cell === null || !grid.contains(cell)) return null;
    return { cx: Number(cell.dataset.cx), cy: Number(cell.dataset.cy) };
  }

  grid.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const cell = cellAt(event.clientX, event.clientY);
    if (cell === null) return;
    event.preventDefault();
    painting = true;
    dispatch({ type: 'paint', ...cell });
  });
  // Found from the point under the pointer: a touch keeps sending its events to the cell it started on.
  grid.addEventListener('pointermove', (event) => {
    const cell = cellAt(event.clientX, event.clientY);
    if (cell === null) return;
    if (painting && (event.buttons & 1) !== 0) dispatch({ type: 'paint', ...cell });
    else dispatch({ type: 'hoverCell', ...cell });
  });
  const stopPainting = (): void => {
    painting = false;
  };
  window.addEventListener('pointerup', stopPainting);
  window.addEventListener('pointercancel', stopPainting);

  function buildGrid(map: ArenaDef): void {
    size = `${map.cols}x${map.rows}`;
    grid.style.setProperty('--cols', String(map.cols));
    grid.style.setProperty('--rows', String(map.rows));
    cells = [];
    shown = [];
    for (let cy = 0; cy < map.rows; cy++) {
      for (let cx = 0; cx < map.cols; cx++) {
        const border = cx === 0 || cy === 0 || cx === map.cols - 1 || cy === map.rows - 1;
        const cell = h('span', { class: 'mc-cell', role: 'gridcell' });
        if (!border) {
          cell.dataset.cx = String(cx);
          cell.dataset.cy = String(cy);
        }
        cells.push(cell);
        shown.push('');
      }
    }
    setChildren(grid, ...cells);
  }

  function drawGrid(state: EditorState, issue: EditorIssue | null): void {
    const { map } = state;
    if (size !== `${map.cols}x${map.rows}`) buildGrid(map);
    const tint = mapTint(map.theme);
    body.style.setProperty('--floor', tint.floor);
    body.style.setProperty('--wall', tint.wall);
    body.style.setProperty('--crate', tint.crate);
    grid.classList.toggle('is-active', state.focus === 'grid');

    const pickups = new Map<number, PickupKind>();
    if (map.lootMode === 'placed') for (const p of map.pickups ?? []) pickups.set(p.cy * map.cols + p.cx, p.kind);
    const enemies = new Map<number, EnemyKind>();
    for (const e of map.enemies ?? []) enemies.set(e.cy * map.cols + e.cx, e.kind);
    const faulty = new Set((issue?.cells ?? []).map((c) => c.cy * map.cols + c.cx));

    map.layout.forEach((row, cy) => {
      for (let cx = 0; cx < map.cols; cx++) {
        const i = cy * map.cols + cx;
        const mark = row[cx]!;
        const spawn = '1234'.indexOf(mark) + 1;
        const pickup = pickups.get(i) ?? null;
        const enemy = enemies.get(i) ?? null;
        const cursor = state.cursor.cx === cx && state.cursor.cy === cy;
        const key = `${mark}|${pickup}|${enemy}|${cursor}|${faulty.has(i)}`;
        if (shown[i] === key) continue;
        shown[i] = key;
        const cell = cells[i]!;
        cell.className = `mc-cell ${spawn > 0 ? 'is-free is-spawn' : TERRAIN_CLASS[mark]}`;
        cell.classList.toggle('is-cursor', cursor);
        cell.classList.toggle('is-problem', faulty.has(i));
        setChildren(
          cell,
          spawn > 0 ? spawnToken(spawn) : null,
          pickup !== null ? pickupToken(pickup) : null,
          enemy !== null ? enemyToken(enemy) : null,
        );
      }
    });

    const notes: string[] = [];
    if (map.spawnMode === 'auto') notes.push(T.editor.autoSpawns);
    notes.push(
      map.lootMode === 'placed'
        ? T.editor.pickupCount(map.pickups?.length ?? 0, MAP_LIMITS.maxPickups)
        : T.editor.randomLoot,
    );
    if ((map.enemies?.length ?? 0) > 0 || isEnemyTool(state.tool)) {
      notes.push(T.editor.enemyCount(map.enemies?.length ?? 0, MAP_LIMITS.maxEnemies));
    }
    setText(note, notes.join('. '));
  }

  // ───────────────────────────── panel ─────────────────────────────

  const field = h('input', {
    class: 'mc-editor__name',
    type: 'text',
    maxlength: MAP_LIMITS.maxName,
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: T.editor.namePlaceholder,
    'aria-label': T.editor.rows.name,
  });
  const nameRow = h(
    'label',
    { class: 'mc-row mc-editor__name-row' },
    h('span', { class: 'mc-row__label' }, T.editor.rows.name),
    field,
  );
  nameRow.addEventListener('pointermove', () => dispatch({ type: 'hover', row: 'name' }));
  // A click in the field brings the cursor there; the cursor arriving there focuses it (syncField).
  field.addEventListener('focus', () => {
    if (current?.focus !== 'panel' || current.row !== 'name') dispatch({ type: 'activate', row: 'name' });
  });
  field.addEventListener('input', () => dispatch({ type: 'rename', name: field.value }));
  // Keys typed in the field never reach the input layer: the field handles its own.
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      field.blur();
      dispatch({ type: 'menu', action: event.key === 'ArrowUp' ? 'up' : 'down' });
    } else if (event.key === 'Escape') {
      event.preventDefault();
      field.blur();
      dispatch({ type: 'menu', action: 'back' });
    }
  });

  const rows = new Map<EditorValueRow, ValueRow>(
    VALUE_ROWS.map(({ row, label }) => {
      const widget = valueRow(label, (delta) => dispatch({ type: 'adjust', row, delta }));
      widget.el.addEventListener('pointermove', () => dispatch({ type: 'hover', row }));
      return [row, widget];
    }),
  );

  const palette = h('div', { class: 'mc-editor__palette', role: 'toolbar', 'aria-label': T.editor.rows.tool });
  const swatches = new Map<EditorTool, HTMLButtonElement>(
    EDITOR_TOOLS.map((tool) => {
      const swatch = h(
        'button',
        {
          class:
            tool === 'erase'
              ? 'mc-editor__tool mc-editor__tool--erase'
              : tool === PICKUP_KINDS[0]
                ? 'mc-editor__tool mc-editor__tool--second-row'
                : 'mc-editor__tool',
          type: 'button',
          tabindex: -1,
          title: toolName(tool),
          'aria-label': toolName(tool),
        },
        toolSwatch(tool),
      );
      swatch.addEventListener('click', () => dispatch({ type: 'pickTool', tool }));
      palette.append(swatch);
      return [tool, swatch];
    }),
  );

  const buttons = new Map<EditorButton, HTMLButtonElement>([
    ['save', button(T.editor.save, 'primary')],
    ['play', button(T.editor.play)],
    ['remove', button(T.editor.remove, 'danger')],
  ]);
  for (const [row, control] of buttons) {
    control.addEventListener('click', () => dispatch({ type: 'activate', row }));
    control.addEventListener('pointermove', () => dispatch({ type: 'hover', row }));
  }

  const status = h('p', { class: 'mc-editor__status', role: 'status' });
  const hint = h('p', { class: 'mc-hint mc-editor__hint' });

  append(
    body,
    h('div', { class: 'mc-editor__board' }, grid, note),
    h(
      'div',
      { class: 'mc-sheet mc-editor__panel' },
      h('div', { class: 'mc-rows' }, nameRow, ...VALUE_ROWS.map(({ row }) => rows.get(row)?.el)),
      palette,
      h('div', { class: 'mc-editor__buttons' }, ...buttons.values()),
    ),
  );
  const el = h(
    'section',
    { class: 'mc-screen mc-editor', hidden: true },
    garland('mc-garland--top'),
    h('h2', { class: 'mc-heading mc-heading--light mc-editor__title' }, T.editor.title),
    body,
    status,
    hint,
  );

  function valueText(state: EditorState, row: EditorValueRow): string {
    const { map } = state;
    switch (row) {
      case 'cols':
        return T.editor.cells(map.cols);
      case 'rows':
        return T.editor.cells(map.rows);
      case 'theme':
        return T.editor.themes[map.theme];
      case 'crates':
        return T.editor.percent(map.crateDensity);
      case 'spawns':
        return T.editor.spawnModes[map.spawnMode ?? 'manual'];
      case 'loot':
        return T.editor.lootModes[map.lootMode ?? 'random'];
      case 'mirror':
        return state.mirror ? T.common.yes : T.common.no;
      case 'tool':
        return toolName(state.tool);
    }
  }

  function arrows(state: EditorState, row: EditorValueRow): [boolean, boolean] {
    const { map } = state;
    switch (row) {
      case 'cols':
        return [map.cols > MAP_LIMITS.minCols, map.cols < MAP_LIMITS.maxCols];
      case 'rows':
        return [map.rows > MAP_LIMITS.minRows, map.rows < MAP_LIMITS.maxRows];
      case 'crates':
        return [map.crateDensity > 0.4, map.crateDensity < 1];
      case 'spawns':
        return [map.spawnMode === 'auto', map.spawnMode !== 'auto'];
      case 'loot':
        return [map.lootMode === 'placed', map.lootMode !== 'placed'];
      case 'mirror':
        return [state.mirror, !state.mirror];
      default:
        return [true, true];
    }
  }

  function statusText(state: EditorState, issue: EditorIssue | null): { text: string; tone: string } {
    if (state.pending === 'exit') return { text: T.editor.confirmExit, tone: 'warn' };
    if (state.pending === 'remove') return { text: T.editor.confirmRemove, tone: 'warn' };
    if (issue !== null) return { text: T.editor.problems[issue.problem], tone: 'warn' };
    if (state.justSaved) return { text: T.editor.saved, tone: 'good' };
    return isDirty(state) ? { text: T.editor.unsaved, tone: 'info' } : { text: T.editor.ready, tone: 'good' };
  }

  /** The field has the keyboard exactly while the cursor is on its row. */
  function syncField(state: EditorState): void {
    const onName = state.focus === 'panel' && state.row === 'name';
    if (onName && document.activeElement !== field) field.focus({ preventScroll: true });
    else if (!onName && document.activeElement === field) field.blur();
  }

  let current: EditorState | null = null;
  let lastMap: ArenaDef | null = null;
  let lastIssue: EditorIssue | null = null;

  return {
    el,

    render(state: EditorState): void {
      current = state;
      if (state.map !== lastMap) {
        lastMap = state.map;
        lastIssue = editorIssue(state);
      }
      const issue = lastIssue;
      drawGrid(state, issue);

      if (field.value !== state.map.name) field.value = state.map.name;
      const panelRow = (row: EditorRow): boolean => state.focus === 'panel' && state.row === row;
      nameRow.classList.toggle('is-focused', panelRow('name'));
      for (const { row } of VALUE_ROWS) {
        const widget = rows.get(row)!;
        widget.setValue(valueText(state, row));
        const [left, right] = arrows(state, row);
        widget.setArrows(left, right);
        widget.el.classList.toggle('is-focused', panelRow(row));
      }
      for (const [tool, swatch] of swatches) {
        const enabled = toolEnabled(state.map, tool);
        swatch.classList.toggle('is-selected', tool === state.tool);
        swatch.classList.toggle('is-disabled', !enabled);
        swatch.setAttribute('aria-pressed', String(tool === state.tool));
        swatch.disabled = !enabled;
      }
      for (const [row, control] of buttons) {
        const enabled = editorRowEnabled(state, row) && (row === 'remove' || issue === null);
        control.classList.toggle('is-focused', panelRow(row));
        control.classList.toggle('is-disabled', !enabled);
        control.classList.toggle('is-armed', row === 'remove' && state.pending === 'remove');
        control.setAttribute('aria-disabled', String(!enabled));
        control.hidden = !editorRowEnabled(state, row);
      }

      const { text, tone } = statusText(state, issue);
      setText(status, text);
      status.dataset.tone = tone;
      const keys =
        state.focus === 'grid' ? T.editor.hintGrid : state.row === 'name' ? T.editor.hintName : T.editor.hintPanel;
      setText(hint, `${keys} · ${T.editor.hintMouse}`);
      syncField(state);
    },

    focusName(): void {
      if (document.activeElement !== field) field.focus({ preventScroll: true });
    },

    release(): void {
      if (document.activeElement === field) field.blur();
      painting = false;
    },
  };
}
