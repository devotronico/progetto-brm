import { describe, expect, it } from 'vitest';
import { GAMEPAD_DEVICES, KEYBOARD_DEVICES, type DeviceId } from '../../src/contracts';
import type { KeyCaptions } from '../../src/input';
import { createHarness, fakePad, NO_INPUT, PAD, setButton, setStick } from './harness';

const ALL_DEVICES: readonly DeviceId[] = [...KEYBOARD_DEVICES, ...GAMEPAD_DEVICES];

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('reset', () => {
  it('forgets what every device holds and has asked for, and the menu auto-repeat with it', () => {
    const pad = fakePad();
    const h = createHarness({ pads: [pad] });
    for (const code of ['KeyD', 'Space', 'ArrowUp', 'Enter', 'KeyJ', 'KeyM', 'Numpad5', 'Numpad0']) h.keyDown(code);
    setStick(pad, -1, 0);
    setButton(pad, PAD.A, true);
    h.frame();
    h.takeMenu();

    h.input.reset();
    for (const device of ALL_DEVICES) expect(h.input.sample(device)).toEqual(NO_INPUT);
    h.frame(1000);
    h.frame(1000);
    for (const device of ALL_DEVICES) expect(h.input.sample(device)).toEqual(NO_INPUT);
    expect(h.takeMenu()).toEqual([]);
  });

  it('wipes the very press that confirmed a menu: starting a round with it does not place a charge', () => {
    const pad = fakePad();
    const h = createHarness({ pads: [pad] });
    h.input.onMenuAction((action) => {
      if (action === 'confirm') h.input.reset();
    });

    h.keyDown('Space');
    h.keyDown('Space', { repeat: true });
    setButton(pad, PAD.A, true);
    h.frame(16);
    h.frame(16);
    expect(h.menu).toEqual(['confirm@kb1', 'confirm@pad0']);
    expect(h.input.sample('kb1')).toEqual(NO_INPUT);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);

    h.keyUp('Space');
    setButton(pad, PAD.A, false);
    h.frame(16);
    h.keyDown('KeyN');
    setButton(pad, PAD.X, true);
    h.frame(16);
    expect(h.input.sample('kb3').bomb).toBe(true);
    expect(h.input.sample('pad0').bomb).toBe(true);
  });

  it('changes nothing about the devices or the listeners', () => {
    const h = createHarness({ pads: [fakePad()] });
    h.input.reset();
    expect(h.input.listDevices().map((info) => info.id)).toEqual([...KEYBOARD_DEVICES, 'pad0']);
    expect(h.deviceChanges()).toBe(0);
    h.tap('KeyW');
    expect(h.menu).toEqual(['up@kb1']);
  });
});

describe('dispose', () => {
  it('removes every listener', () => {
    const h = createHarness();
    expect([...h.target.attached].sort()).toEqual(
      ['blur', 'gamepadconnected', 'gamepaddisconnected', 'keydown', 'keyup', 'visibilitychange'].sort(),
    );
    h.input.dispose();
    expect(h.target.attached).toEqual([]);
  });

  it('stops reacting to anything', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.keyDown('Space');
    h.menu.length = 0;
    h.input.dispose();
    expect(h.input.sample('kb1')).toEqual(NO_INPUT);

    const down = h.keyDown('KeyW');
    const up = h.keyUp('KeyW');
    h.keyDown('Enter');
    h.plug(0);
    h.announce('gamepadconnected');
    h.frame(1000);
    h.blur();
    h.setHidden(true);
    expect(down.defaultPrevented).toBe(false);
    expect(up.defaultPrevented).toBe(false);
    for (const device of ALL_DEVICES) expect(h.input.sample(device)).toEqual(NO_INPUT);
    expect(h.input.listDevices().map((info) => info.id)).toEqual(KEYBOARD_DEVICES);
    expect(h.menu).toEqual([]);
    expect(h.deviceChanges()).toBe(0);
  });

  it('reads every pad as unplugged from then on', () => {
    const pad = fakePad();
    let effects = 0;
    pad.vibrationActuator = {
      playEffect() {
        effects += 1;
        return Promise.resolve('complete');
      },
    };
    const h = createHarness({ pads: [pad] });
    setStick(pad, 1, 0);
    setButton(pad, PAD.A, true);
    h.frame();
    h.menu.length = 0;

    h.input.dispose();
    h.frame(1000);
    h.input.rumble('pad0', 1, 200);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.input.getDevice('pad0').connected).toBe(false);
    expect(h.input.listDevices().map((info) => info.id)).toEqual(KEYBOARD_DEVICES);
    expect(effects).toBe(0);
    expect(h.menu).toEqual([]);
    expect(h.deviceChanges()).toBe(0);
  });

  it('tells no listener any more, not even one that subscribes afterwards', async () => {
    let resolveLayout: (captions: KeyCaptions) => void = () => undefined;
    const h = createHarness({
      getLayoutMap: () =>
        new Promise((resolve) => {
          resolveLayout = resolve;
        }),
    });
    await settle();
    h.input.dispose();

    let late = 0;
    const unsubscribeMenu = h.input.onMenuAction(() => {
      late += 1;
    });
    const unsubscribeDevices = h.input.onDevicesChanged(() => {
      late += 1;
    });
    resolveLayout(new Map([['KeyW', 'z']]));
    await settle();
    h.tap('KeyW');
    h.plug(0);
    h.frame(1000);
    expect(late).toBe(0);
    expect(h.menu).toEqual([]);
    expect(h.deviceChanges()).toBe(0);
    expect(h.input.getDevice('kb1').moveHint).toBe('W A S D');
    expect(() => {
      unsubscribeMenu();
      unsubscribeDevices();
    }).not.toThrow();
  });

  it('cuts a delivery short when a listener calls it: the listeners after that one are not told', () => {
    const seen: string[] = [];

    const h = createHarness();
    h.input.onMenuAction(() => {
      seen.push('menu: first');
      h.input.dispose();
    });
    h.input.onMenuAction(() => seen.push('menu: second'));
    h.tap('KeyW');

    const other = createHarness();
    other.input.onDevicesChanged(() => {
      seen.push('devices: first');
      other.input.dispose();
    });
    other.input.onDevicesChanged(() => seen.push('devices: second'));
    other.plug(0);
    other.frame();

    expect(seen).toEqual(['menu: first', 'devices: first']);
  });

  it('can be called again, and leaves the rest of the interface harmless', () => {
    const h = createHarness();
    h.input.dispose();
    expect(() => {
      h.input.dispose();
      h.input.reset();
      h.input.poll();
      h.input.rumble('pad0', 1, 100);
      h.input.rumble('kb1', 1, 100);
    }).not.toThrow();
    expect(h.target.attached).toEqual([]);
    expect(h.input.getDevice('kb2').label).toBe('Tastiera · Frecce');
  });
});
