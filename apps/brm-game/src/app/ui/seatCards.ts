/**
 * The pieces of the "who plays" screens - the lobby on one computer and the room of
 * an online match: the four seat cards, with the controls of their players, the
 * arena card and the line that explains how to join.
 */
import type { BotDifficulty, DeviceInfo, SlotLook } from '../../contracts';
import type { AdventureWorld } from '../../sim/adventure';
import type { ArenaDef } from '../../sim/types';
import { T } from '../strings';
import { h, setChildren, setText } from './dom';
import { icon, portrait } from './icons';
import { deviceKeys, joinControl } from './keyHints';
import { miniMap } from './miniMap';
import { keycap, voiceBadge } from './widgets';

const title = (tag: string, look: SlotLook): HTMLElement =>
  h(
    'div',
    { class: 'mc-seat__title' },
    h('span', { class: 'mc-tag' }, tag),
    h('span', { class: 'mc-seat__name' }, look.name),
  );

/** The X that gives a seat back. */
export function seatLeaveButton(onClick: () => void): HTMLButtonElement {
  const el = h(
    'button',
    { class: 'mc-seat__leave', type: 'button', tabindex: -1, 'aria-label': T.lobby.seatLeave },
    icon('close'),
  );
  el.addEventListener('click', onClick);
  return el;
}

/** What the arrows around a player's device do. */
export interface SeatControls {
  /** An arrow was clicked: the previous (-1) or the next (+1) way of playing. */
  change(delta: -1 | 1): void;
  /** The pointer is over the controls. */
  hover(): void;
}

/**
 * The device a player plays with, between the arrows that switch to the other ways
 * of playing (stepSeatDevice in lobby.ts); `device` is null for a controller still to come.
 */
function controlsPicker(device: DeviceInfo | null, controls: SeatControls): HTMLElement {
  const arrow = (delta: -1 | 1): HTMLButtonElement => {
    const el = h(
      'button',
      {
        class: 'mc-seat__arrow',
        type: 'button',
        tabindex: -1,
        'aria-label': delta < 0 ? T.lobby.controlsPrevious : T.lobby.controlsNext,
      },
      icon(delta < 0 ? 'arrowLeft' : 'arrowRight'),
    );
    el.addEventListener('click', () => controls.change(delta));
    return el;
  };
  const el = h(
    'div',
    { class: 'mc-seat__device mc-seat__controls' },
    arrow(-1),
    h(
      'span',
      { class: 'mc-seat__control' },
      icon(device?.kind === 'keyboard' ? 'keyboard' : 'gamepad'),
      device?.label ?? T.devices.anyPad,
    ),
    arrow(1),
  );
  el.addEventListener('pointermove', (event) => {
    // The controls, not the seat around them, take the cursor.
    event.stopPropagation();
    controls.hover();
  });
  return el;
}

/**
 * A player on a device of this computer, with its controls and its keys; `device` is
 * null while the seat waits for a controller to press its action button.
 */
export function humanSeat(
  look: SlotLook,
  device: DeviceInfo | null,
  controls: SeatControls,
  leave: HTMLButtonElement | null,
): HTMLElement[] {
  const keys = device === null ? null : deviceKeys(device);
  const parts: HTMLElement[] = [
    h('div', { class: 'mc-seat__face' }, portrait(look, 'human')),
    h(
      'div',
      { class: 'mc-seat__info' },
      title(T.tags.human(look.slot), look),
      controlsPicker(device, controls),
      keys === null
        ? h('div', { class: 'mc-seat__await' }, T.lobby.seatAwaitingPad)
        : h('div', { class: 'mc-seat__keys' }, h('span', {}, T.lobby.move), keycap(keys.move)),
      keys === null ? null : h('div', { class: 'mc-seat__keys' }, h('span', {}, T.lobby.action), keycap(keys.action)),
    ),
  ];
  if (leave !== null) parts.push(leave);
  return parts;
}

/** A player on another computer of an online room, with its round trip to the relay. */
/**
 * A player of another computer. `mic`: that computer's microphone is on - a badge in the corner,
 * which comes alive while the voice is heard (class is-speaking on the seat, roomScreen.ts).
 */
export function remoteSeat(look: SlotLook, ping: number | null, mic: boolean): HTMLElement[] {
  const card: HTMLElement[] = [
    h('div', { class: 'mc-seat__face' }, portrait(look, 'human')),
    h(
      'div',
      { class: 'mc-seat__info' },
      title(T.tags.human(look.slot), look),
      h('div', { class: 'mc-seat__device' }, icon('online'), T.online.room.remote),
      h('div', { class: 'mc-seat__keys' }, h('span', {}, ping === null ? '…' : T.online.room.ping(ping))),
    ),
  ];
  if (mic) card.push(voiceBadge('mc-seat__voice', T.voice.heard));
  return card;
}

export function cpuSeat(look: SlotLook, difficulty: BotDifficulty): HTMLElement[] {
  return [
    h('div', { class: 'mc-seat__face' }, portrait(look, 'cpu')),
    h(
      'div',
      { class: 'mc-seat__info' },
      title(T.tags.cpu, look),
      h('div', { class: 'mc-seat__device' }, icon('gear'), T.lobby.seatCpuHint),
      h('div', { class: 'mc-seat__keys' }, h('span', {}, T.difficulty[difficulty])),
    ),
  ];
}

export function freeSeat(): HTMLElement[] {
  return [
    h('div', { class: 'mc-seat__face mc-seat__face--empty' }, h('span', {}, '+')),
    h(
      'div',
      { class: 'mc-seat__info' },
      h('div', { class: 'mc-seat__title' }, h('span', { class: 'mc-seat__name' }, T.lobby.seatFree)),
      h('div', { class: 'mc-seat__invite' }, T.lobby.seatFreeHint),
    ),
  ];
}

/** The line about an arena: its own for the catalogue, what a custom map does for the others. */
export function arenaBlurb(arena: ArenaDef): string {
  return arena.custom === true
    ? T.maps.blurb(arena.spawnMode ?? 'manual', arena.lootMode ?? 'random', arena.enemies?.length ?? 0)
    : arena.blurb;
}

export interface ArenaCard {
  readonly el: HTMLElement;
  show(arena: ArenaDef): void;
  /** A world of the adventure: the map of its first stage, its name, enemy and a line about it. */
  showWorld(world: AdventureWorld): void;
}

/** The selected arena: its map, name, size and a line about it. */
export function createArenaCard(): ArenaCard {
  const name = h('strong', { class: 'mc-arena__name' });
  const blurb = h('p', { class: 'mc-arena__blurb' });
  const size = h('span', { class: 'mc-arena__size' });
  const map = h('div', { class: 'mc-arena__map' });
  // By the map itself: a custom map that was edited is another object, with another drawing.
  const maps = new WeakMap<ArenaDef, SVGSVGElement>();
  let shown: ArenaDef | AdventureWorld | null = null;
  const drawMap = (arena: ArenaDef): void => {
    let drawing = maps.get(arena);
    if (drawing === undefined) {
      drawing = miniMap(arena);
      maps.set(arena, drawing);
    }
    setChildren(map, drawing);
  };
  return {
    el: h('div', { class: 'mc-sheet mc-arena' }, map, h('div', { class: 'mc-arena__text' }, name, size, blurb)),
    show(arena: ArenaDef): void {
      if (arena === shown) return;
      shown = arena;
      drawMap(arena);
      setText(name, arena.name);
      setText(blurb, arenaBlurb(arena));
      setText(size, T.lobby.arenaSize(arena.cols, arena.rows));
    },
    showWorld(world: AdventureWorld): void {
      if (world === shown) return;
      shown = world;
      const first = world.maps[0];
      if (first !== undefined) drawMap(first);
      setText(name, world.name);
      setText(blurb, world.blurb);
      setText(size, T.lobby.worldFacts(T.enemies[world.enemy].name, T.adventure.traps[world.trap]));
    },
  };
}

/** "Per entrare": each device that can be used right now, with the control that joins. */
export function joinHintItems(devices: readonly DeviceInfo[]): HTMLElement[] {
  return [
    h('span', { class: 'mc-lobby__join-title' }, T.lobby.joinTitle),
    ...devices.map((device) =>
      h(
        'span',
        { class: 'mc-lobby__join-item' },
        icon(device.kind === 'gamepad' ? 'gamepad' : 'keyboard'),
        h('span', {}, device.label),
        keycap(joinControl(device)),
      ),
    ),
  ];
}
