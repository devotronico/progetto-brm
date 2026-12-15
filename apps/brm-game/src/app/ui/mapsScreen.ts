import type { MenuAction } from '../../contracts';
import { mapIssue } from '../../sim/customMaps';
import type { ArenaDef } from '../../sim/types';
import { MAX_SAVED_MAPS } from '../mapStore';
import { T } from '../strings';
import { h, setChildren, setText } from './dom';
import { createFocusGroup, type FocusGroup, type UiFeedback } from './focusGroup';
import { button, garland } from './widgets';

export interface MapsScreenOptions {
  readonly feedback: UiFeedback;
  onCreate(): void;
  onOpen(id: string): void;
  onBack(): void;
}

export interface MapsScreen {
  readonly el: HTMLElement;
  handle(action: MenuAction): void;
  /** Redraws the list of the saved maps. */
  setMaps(maps: readonly ArenaDef[]): void;
  /** Puts the cursor on the map with this id, or on "Nuova mappa". */
  reset(focusId?: string): void;
}

/**
 * "Editor di mappe": "Nuova mappa" and the maps saved in this browser, one button
 * each - its name, its size and theme, and whether it still has to be finished.
 */
export function createMapsScreen(options: MapsScreenOptions): MapsScreen {
  const { feedback } = options;
  /** Rebuilt with the list: a focus group binds its own listeners to its buttons. */
  const createSlot = h('div', { class: 'mc-maps__create' });
  const list = h('nav', { class: 'mc-maps__list' });
  const note = h('p', { class: 'mc-maps__note' });
  let ids: string[] = [];
  let full = false;
  let group: FocusGroup = build([]);

  function entry(map: ArenaDef): HTMLButtonElement {
    const unfinished = mapIssue(map) !== null;
    const el = h(
      'button',
      { class: `mc-button mc-maps__entry${unfinished ? ' is-unfinished' : ''}`, type: 'button', tabindex: -1 },
      h('span', { class: 'mc-maps__name' }, map.name),
      h(
        'span',
        { class: 'mc-maps__meta' },
        `${T.lobby.arenaSize(map.cols, map.rows)}, ${T.editor.themes[map.theme]}`,
        unfinished ? h('span', { class: 'mc-maps__flag' }, T.maps.unfinished) : null,
      ),
    );
    return el;
  }

  function build(maps: readonly ArenaDef[]): FocusGroup {
    const entries = maps.map(entry);
    const create = button(T.maps.create, 'primary');
    setChildren(createSlot, create);
    setChildren(list, ...entries);
    return createFocusGroup({
      orientation: 'vertical',
      feedback,
      wrap: false,
      onBack: options.onBack,
      items: [
        { el: create, enabled: () => !full, activate: options.onCreate },
        ...entries.map((el, index) => ({ el, activate: () => options.onOpen(maps[index]!.id) })),
      ],
    });
  }

  /** The focused entry stays in sight in a long list. */
  function reveal(): void {
    list.querySelector('.is-focused')?.scrollIntoView({ block: 'nearest' });
  }

  const el = h(
    'section',
    { class: 'mc-screen mc-maps', hidden: true },
    h(
      'div',
      { class: 'mc-menu__board mc-maps__board' },
      garland('mc-garland--board'),
      h('h2', { class: 'mc-heading mc-heading--light mc-maps__title' }, T.maps.title),
      h('p', { class: 'mc-maps__intro' }, T.maps.intro),
      createSlot,
      list,
      note,
      h('p', { class: 'mc-hint' }, T.maps.hint),
    ),
  );

  return {
    el,
    handle(action: MenuAction): void {
      group.handle(action);
      reveal();
    },
    setMaps(maps: readonly ArenaDef[]): void {
      full = maps.length >= MAX_SAVED_MAPS;
      ids = maps.map((map) => map.id);
      // The old buttons go with their listeners: a new list, a new cursor.
      group = build(maps);
      setText(note, full ? T.maps.full(MAX_SAVED_MAPS) : maps.length === 0 ? T.maps.empty : '');
    },
    reset(focusId?: string): void {
      const at = focusId === undefined ? -1 : ids.indexOf(focusId);
      group.reset(at < 0 ? 0 : at + 1);
      reveal();
    },
  };
}
