/**
 * The pieces of the "who plays" screens - the lobby on one computer and the room of
 * an online match: the four seat cards, the arena card and the line that explains
 * how to join.
 */
import type { BotDifficulty, DeviceInfo, SlotLook } from '../../contracts';
import type { ArenaDef } from '../../sim/types';
import { T } from '../strings';
import { h, setChildren, setText } from './dom';
import { icon, portrait } from './icons';
import { deviceKeys, joinControl } from './keyHints';
import { miniMap } from './miniMap';
import { keycap } from './widgets';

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

/** A player on a device of this computer, with its keys. */
export function humanSeat(look: SlotLook, device: DeviceInfo, leave: HTMLButtonElement | null): HTMLElement[] {
  const keys = deviceKeys(device);
  const parts: HTMLElement[] = [
    h('div', { class: 'mc-seat__face' }, portrait(look, 'human')),
    h(
      'div',
      { class: 'mc-seat__info' },
      title(T.tags.human(look.slot), look),
      h('div', { class: 'mc-seat__device' }, icon(device.kind === 'gamepad' ? 'gamepad' : 'keyboard'), device.label),
      h('div', { class: 'mc-seat__keys' }, h('span', {}, T.lobby.move), keycap(keys.move)),
      h('div', { class: 'mc-seat__keys' }, h('span', {}, T.lobby.action), keycap(keys.action)),
    ),
  ];
  if (leave !== null) parts.push(leave);
  return parts;
}

/** A player on another computer of an online room, with its round trip to the relay. */
export function remoteSeat(look: SlotLook, ping: number | null): HTMLElement[] {
  return [
    h('div', { class: 'mc-seat__face' }, portrait(look, 'human')),
    h(
      'div',
      { class: 'mc-seat__info' },
      title(T.tags.human(look.slot), look),
      h('div', { class: 'mc-seat__device' }, icon('online'), T.online.room.remote),
      h('div', { class: 'mc-seat__keys' }, h('span', {}, ping === null ? '…' : T.online.room.ping(ping))),
    ),
  ];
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

export interface ArenaCard {
  readonly el: HTMLElement;
  show(arena: ArenaDef): void;
}

/** The selected arena: its map, name, size and a line about it. */
export function createArenaCard(): ArenaCard {
  const name = h('strong', { class: 'mc-arena__name' });
  const blurb = h('p', { class: 'mc-arena__blurb' });
  const size = h('span', { class: 'mc-arena__size' });
  const map = h('div', { class: 'mc-arena__map' });
  const maps = new Map<string, SVGSVGElement>();
  let shown: ArenaDef | null = null;
  return {
    el: h('div', { class: 'mc-sheet mc-arena' }, map, h('div', { class: 'mc-arena__text' }, name, size, blurb)),
    show(arena: ArenaDef): void {
      if (arena === shown) return;
      shown = arena;
      let drawing = maps.get(arena.id);
      if (drawing === undefined) {
        drawing = miniMap(arena);
        maps.set(arena.id, drawing);
      }
      setChildren(map, drawing);
      setText(name, arena.name);
      setText(blurb, arena.blurb);
      setText(size, T.lobby.arenaSize(arena.cols, arena.rows));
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
