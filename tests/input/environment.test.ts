/**
 * createInputManager() as the app calls it - with no arguments - against stand-ins
 * for the browser globals. dev/input-flows/smoke.mjs checks the same path in a real browser.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEYBOARD_DEVICES } from '../../src/contracts';
import { createInputManager } from '../../src/input';
import { DIR } from '../../src/sim/types';
import { fakePad, setStick, TrackingTarget, type FakePad } from './harness';

function key(type: 'keydown' | 'keyup', code: string): Event {
  return Object.assign(new Event(type, { cancelable: true }), { code });
}

/** Installs a fake window (and, if given, navigator and document) and returns the window. */
function fakeBrowser(globals: { navigator?: object; document?: object } = {}): TrackingTarget {
  const window = new TrackingTarget();
  vi.stubGlobal('window', window);
  vi.stubGlobal('navigator', globals.navigator ?? {});
  if (globals.document !== undefined) vi.stubGlobal('document', globals.document);
  return window;
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('environment: the browser itself, when nothing is passed in', () => {
  it('listens on the window and lets go of it on dispose()', () => {
    const window = fakeBrowser();
    const input = createInputManager();
    expect([...window.attached].sort()).toEqual(
      ['blur', 'gamepadconnected', 'gamepaddisconnected', 'keydown', 'keyup', 'visibilitychange'].sort(),
    );

    const down = key('keydown', 'KeyD');
    window.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(input.sample('kb1').move).toBe(DIR.Right);

    input.dispose();
    expect(window.attached).toEqual([]);
  });

  it('reads navigator.getGamepads() afresh on every poll', () => {
    const pads: (FakePad | null)[] = [null, null, null, null];
    fakeBrowser({ navigator: { getGamepads: () => pads } });
    const input = createInputManager();
    expect(input.listDevices().map((info) => info.id)).toEqual(KEYBOARD_DEVICES);

    const pad = fakePad();
    setStick(pad, 0, 1);
    pads[1] = pad;
    input.poll();
    expect(input.sample('pad1').move).toBe(DIR.Down);
    expect(input.listDevices().map((info) => info.id)).toEqual([...KEYBOARD_DEVICES, 'pad1']);
  });

  it.each([
    ['is missing', {}],
    [
      'is denied to the page',
      {
        getGamepads(): never {
          throw new Error('SecurityError: denied by permissions policy');
        },
      },
    ],
  ])('works without controllers where the Gamepad API %s', (_how, navigator) => {
    const window = fakeBrowser({ navigator });
    const input = createInputManager();
    expect(() => {
      input.poll();
      window.dispatchEvent(new Event('gamepadconnected'));
    }).not.toThrow();
    expect(input.listDevices().map((info) => info.id)).toEqual(KEYBOARD_DEVICES);
    window.dispatchEvent(key('keydown', 'Space'));
    expect(input.sample('kb1').bomb).toBe(true);
  });

  it('asks navigator.keyboard for the layout of the user', async () => {
    const keyboard = {
      getLayoutMap(this: unknown): Promise<Map<string, string>> {
        // The real method throws "Illegal invocation" when it is called detached from navigator.keyboard.
        if (this !== keyboard) return Promise.reject(new TypeError('Illegal invocation'));
        return Promise.resolve(new Map([['KeyW', 'z']]));
      },
    };
    fakeBrowser({ navigator: { keyboard } });
    const input = createInputManager();
    let changes = 0;
    input.onDevicesChanged(() => {
      changes += 1;
    });
    expect(input.getDevice('kb1').moveHint).toBe('W A S D');
    await settle();
    expect(input.getDevice('kb1').moveHint).toBe('Z A S D');
    expect(changes).toBe(1);
  });

  it('asks the document whether the page is hidden', () => {
    const document = { visibilityState: 'visible' };
    const window = fakeBrowser({ document });
    const input = createInputManager();
    window.dispatchEvent(key('keydown', 'KeyD'));
    window.dispatchEvent(new Event('visibilitychange'));
    expect(input.sample('kb1').move).toBe(DIR.Right);
    document.visibilityState = 'hidden';
    window.dispatchEvent(new Event('visibilitychange'));
    expect(input.sample('kb1').move).toBeNull();
  });

  it('times the menu auto-repeat with performance.now()', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const window = fakeBrowser();
    const input = createInputManager();
    const actions: string[] = [];
    input.onMenuAction((action, device) => actions.push(`${action}@${device}`));

    window.dispatchEvent(key('keydown', 'KeyS'));
    vi.advanceTimersByTime(349);
    input.poll();
    expect(actions).toEqual(['down@kb1']);
    vi.advanceTimersByTime(1);
    input.poll();
    expect(actions).toEqual(['down@kb1', 'down@kb1']);
  });
});
