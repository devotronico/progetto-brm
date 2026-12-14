import { describe, expect, it } from 'vitest';
import type { DeviceInfo, GamepadDeviceId } from '../../src/contracts';
import { controlRows, deviceKeys, joinControl, joinDevices } from '../../src/app/ui/keyHints';

const keyboard = (label: string, moveHint: string, bombHint: string): DeviceInfo => ({
  id: 'kb1',
  kind: 'keyboard',
  label,
  moveHint,
  bombHint,
  connected: true,
});

const pad: DeviceInfo = {
  id: 'pad0',
  kind: 'gamepad',
  label: 'Controller 1',
  moveHint: 'Levetta / Croce',
  bombHint: 'A / ✕',
  connected: true,
};

describe('deviceKeys', () => {
  it('does not repeat the cluster the device name already says', () => {
    expect(deviceKeys(keyboard('Tastiera · Tastierino', 'Tastierino 8 4 5 6', 'Tastierino 0 / Invio'))).toEqual({
      move: '8 4 5 6',
      action: '0 / Invio',
    });
  });

  it('leaves a hint alone when the name says nothing more', () => {
    expect(deviceKeys(keyboard('Tastiera · WASD', 'W A S D', 'Spazio'))).toEqual({ move: 'W A S D', action: 'Spazio' });
    // "Frecce" is both the name and the whole hint: it stays.
    expect(deviceKeys(keyboard('Tastiera · Frecce', 'Frecce', 'Invio / Maiusc dx'))).toEqual({
      move: 'Frecce',
      action: 'Invio / Maiusc dx',
    });
    expect(deviceKeys(pad)).toEqual({ move: 'Levetta / Croce', action: 'A / ✕' });
  });
});

describe('joinControl', () => {
  it('names the key that confirms, not every key that lays a charge', () => {
    expect(joinControl(keyboard('Tastiera · WASD', 'W A S D', 'Spazio'))).toBe('Spazio');
    expect(joinControl(keyboard('Tastiera · Frecce', 'Frecce', 'Invio / Maiusc dx'))).toBe('Invio');
    expect(joinControl(keyboard('Tastiera · IJKL', 'I J K L', 'M / N'))).toBe('M');
    expect(joinControl(keyboard('Tastiera · Tastierino', 'Tastierino 8 4 5 6', 'Tastierino 0 / Invio'))).toBe('0');
  });

  it('shows a controller its buttons as they are', () => {
    expect(joinControl(pad)).toBe('A / ✕');
  });
});

describe('controllers where the controls are explained', () => {
  const kb = keyboard('Tastiera · WASD', 'W A S D', 'Spazio');
  const standardPad = (id: GamepadDeviceId, connected = true): DeviceInfo => ({
    ...pad,
    id,
    label: `Controller ${Number(id.slice(3)) + 1}`,
    connected,
  });
  const genericPad = (id: GamepadDeviceId): DeviceInfo => ({ ...standardPad(id), bombHint: 'Pulsanti 1–4' });
  const free = standardPad('pad3', false);

  it('offers a controller to join with while none is plugged in, and only then', () => {
    expect(joinDevices([kb], free, 'Controller')).toEqual([kb, { ...free, label: 'Controller' }]);
    expect(joinDevices([kb, standardPad('pad1')], free, 'Controller')).toEqual([kb, standardPad('pad1')]);
    expect(joinDevices([kb], null, 'Controller')).toEqual([kb]);
  });

  it('explains the controllers once for all the pads that are worked the same way', () => {
    expect(controlRows([kb], free, 'Controller')).toEqual([kb, { ...free, label: 'Controller' }]);
    expect(controlRows([kb, standardPad('pad0'), standardPad('pad1')], free, 'Controller')).toEqual([
      kb,
      { ...free, label: 'Controller' },
    ]);
  });

  it('gives the pads without the standard layout a row of their own, named after them', () => {
    expect(controlRows([kb, standardPad('pad0'), genericPad('pad1'), genericPad('pad2')], free, 'Controller')).toEqual([
      kb,
      { ...free, label: 'Controller' },
      { ...genericPad('pad1'), label: 'Controller 2, Controller 3' },
    ]);
  });

  it('names every row after its pads once all the pad slots are taken', () => {
    const pads = [genericPad('pad0'), standardPad('pad1'), standardPad('pad2'), standardPad('pad3')];
    expect(controlRows([kb, ...pads], null, 'Controller')).toEqual([
      kb,
      { ...genericPad('pad0'), label: 'Controller 1' },
      { ...standardPad('pad1'), label: 'Controller 2, Controller 3, Controller 4' },
    ]);
  });
});
