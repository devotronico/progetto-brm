import { describe, expect, it } from 'vitest';
import { GAMEPAD_DEVICES, KEYBOARD_DEVICES, type DeviceInfo } from '../../src/contracts';
import type { KeyCaptions } from '../../src/input';
import { createHarness, fakePad } from './harness';

const US_KEYBOARDS: DeviceInfo[] = [
  { id: 'kb1', kind: 'keyboard', label: 'Tastiera · WASD', moveHint: 'W A S D', bombHint: 'Spazio', connected: true },
  {
    id: 'kb2',
    kind: 'keyboard',
    label: 'Tastiera · Frecce',
    moveHint: 'Frecce',
    bombHint: 'Invio / Maiusc dx',
    connected: true,
  },
  { id: 'kb3', kind: 'keyboard', label: 'Tastiera · IJKL', moveHint: 'I J K L', bombHint: 'M / N', connected: true },
  {
    id: 'kb4',
    kind: 'keyboard',
    label: 'Tastiera · Tastierino',
    moveHint: 'Tastierino 8 4 5 6',
    bombHint: 'Tastierino 0 / Invio',
    connected: true,
  },
];

/** What navigator.keyboard.getLayoutMap() gives on a French keyboard, for the keys of the schemes. */
const AZERTY: KeyCaptions = new Map([
  ['KeyW', 'z'],
  ['KeyA', 'q'],
  ['KeyS', 's'],
  ['KeyD', 'd'],
  ['KeyI', 'i'],
  ['KeyJ', 'j'],
  ['KeyK', 'k'],
  ['KeyL', 'l'],
  ['KeyM', ','],
  ['KeyN', 'n'],
]);

/** Lets the promise of a layout map run its course. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('devices: keyboards', () => {
  it('describes the four schemes in Italian, with US captions where the layout is unknown', async () => {
    const h = createHarness();
    await settle();
    expect(KEYBOARD_DEVICES.map((id) => h.input.getDevice(id))).toEqual(US_KEYBOARDS);
    expect(h.deviceChanges()).toBe(0);
  });

  it('shows the captions of the layout in use once the browser has told them, and says so', async () => {
    const h = createHarness({ getLayoutMap: () => Promise.resolve(AZERTY) });
    expect(KEYBOARD_DEVICES.map((id) => h.input.getDevice(id))).toEqual(US_KEYBOARDS);
    expect(h.deviceChanges()).toBe(0);

    await settle();
    expect(h.deviceChanges()).toBe(1);
    expect(h.input.getDevice('kb1')).toEqual({ ...US_KEYBOARDS[0], label: 'Tastiera · ZQSD', moveHint: 'Z Q S D' });
    expect(h.input.getDevice('kb3')).toEqual({ ...US_KEYBOARDS[2], bombHint: ', / N' });
    // Arrows, numpad and the named keys are the same on every layout.
    expect(h.input.getDevice('kb2')).toEqual(US_KEYBOARDS[1]);
    expect(h.input.getDevice('kb4')).toEqual(US_KEYBOARDS[3]);
  });

  it('lets the listeners read the new captions straight away', async () => {
    const h = createHarness({ getLayoutMap: () => Promise.resolve(AZERTY) });
    const labels: string[] = [];
    h.input.onDevicesChanged(() => labels.push(h.input.listDevices()[0]!.label));
    await settle();
    expect(labels).toEqual(['Tastiera · ZQSD']);
  });

  it('falls back to the US caption key by key', async () => {
    const partial: KeyCaptions = new Map([
      ['KeyW', 'z'],
      ['KeyA', ''],
      ['KeyS', ' '],
    ]);
    const h = createHarness({ getLayoutMap: () => Promise.resolve(partial) });
    await settle();
    expect(h.input.getDevice('kb1').moveHint).toBe('Z A S D');
    expect(h.input.getDevice('kb3').moveHint).toBe('I J K L');
  });

  it('keeps the Italian names of the keys that carry no character, whatever the layout says', async () => {
    const odd: KeyCaptions = new Map([
      ['Space', ' '],
      ['Enter', '\r'],
      ['ShiftRight', 'shift'],
      ['ArrowUp', '^'],
      ['Numpad8', '*'],
      ['NumpadEnter', '\r'],
    ]);
    const h = createHarness({ getLayoutMap: () => Promise.resolve(odd) });
    await settle();
    expect(KEYBOARD_DEVICES.map((id) => h.input.getDevice(id))).toEqual(US_KEYBOARDS);
  });

  it.each([
    ['is refused', () => Promise.reject(new Error('denied by permissions policy'))],
    [
      'cannot even be asked for',
      (): Promise<KeyCaptions> => {
        throw new Error('not allowed here');
      },
    ],
  ])('keeps the US captions when the layout map %s', async (_how, getLayoutMap) => {
    const h = createHarness({ getLayoutMap });
    await settle();
    expect(KEYBOARD_DEVICES.map((id) => h.input.getDevice(id))).toEqual(US_KEYBOARDS);
    expect(h.deviceChanges()).toBe(0);
  });
});

describe('devices: gamepads', () => {
  it('describes every pad slot, plugged in or not', () => {
    const h = createHarness({ pads: [null, fakePad()] });
    expect(GAMEPAD_DEVICES.map((id) => h.input.getDevice(id))).toEqual(
      GAMEPAD_DEVICES.map((id, index) => ({
        id,
        kind: 'gamepad',
        label: `Controller ${index + 1}`,
        moveHint: 'Levetta / Croce',
        bombHint: 'A / ✕',
        connected: index === 1,
      })),
    );
  });

  it('names the controls of a pad without the standard mapping by what can be counted on', () => {
    const h = createHarness({ pads: [fakePad(''), fakePad('standard')] });
    expect(h.input.getDevice('pad0')).toEqual({
      id: 'pad0',
      kind: 'gamepad',
      label: 'Controller 1',
      moveHint: 'Levetta / Croce',
      bombHint: 'Pulsanti 1–4',
      connected: true,
    });
    expect(h.input.getDevice('pad1').bombHint).toBe('A / ✕');
    h.unplug(0);
    h.frame();
    expect(h.input.getDevice('pad0').bombHint).toBe('A / ✕');
  });
});

describe('devices: list', () => {
  it('lists the four keyboards, then the pads that are plugged in', () => {
    const h = createHarness();
    expect(h.input.listDevices()).toEqual(US_KEYBOARDS);

    h.plug(3);
    h.plug(1);
    h.frame();
    expect(h.input.listDevices()).toEqual([...US_KEYBOARDS, h.input.getDevice('pad1'), h.input.getDevice('pad3')]);
    expect(h.input.listDevices().every((info) => info.connected)).toBe(true);

    h.unplug(1);
    h.frame();
    expect(h.input.listDevices().map((info) => info.id)).toEqual([...KEYBOARD_DEVICES, 'pad3']);
  });

  it('hands out a fresh list every time', () => {
    const h = createHarness();
    const list = h.input.listDevices();
    list.length = 0;
    expect(h.input.listDevices()).toHaveLength(4);
  });
});
