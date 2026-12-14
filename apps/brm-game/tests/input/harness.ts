/**
 * Drives an input manager with fake key events, fake pads and a fake clock, so
 * the suites run in vitest's node environment.
 */
import type { InputManager } from '../../src/contracts';
import { createInputManager, type GamepadLike, type InputEnvironment } from '../../src/input';
import type { PlayerInput } from '../../src/sim/types';

export interface KeyOptions {
  repeat?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  /** Stands in for the focused element (event.target). */
  target?: object;
}

export interface FakePad {
  id?: string;
  connected: boolean;
  mapping: string;
  axes: number[];
  buttons: { pressed: boolean }[];
  vibrationActuator?: GamepadLike['vibrationActuator'];
}

/** Button numbers of the standard gamepad mapping. */
export const PAD = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  Back: 8,
  Start: 9,
  L3: 10,
  R3: 11,
  Up: 12,
  Down: 13,
  Left: 14,
  Right: 15,
  Home: 16,
} as const;

/**
 * A pad the browser could not remap, as Chromium reports a common generic joypad: 12 buttons,
 * the stick on axes 0 / 1 and the hat switch of its d-pad on axis 9, at rest beyond 1.
 */
export function genericPad(): FakePad {
  const pad = fakePad('');
  pad.axes = [0, 0, 0, 0, 0, 0, 0, 0, 0, HAT.rest];
  pad.buttons = pad.buttons.slice(0, 12);
  return pad;
}

/** Values of a Chromium hat axis: the eight positions clockwise from up, then the usual resting values. */
export const HAT = {
  up: -1,
  upRight: -5 / 7,
  right: -3 / 7,
  downRight: -1 / 7,
  down: 1 / 7,
  downLeft: 3 / 7,
  left: 5 / 7,
  upLeft: 1,
  rest: 9 / 7,
} as const;

/** A pad at rest: 4 axes and the 17 buttons of the standard mapping. */
export function fakePad(mapping = 'standard'): FakePad {
  return {
    connected: true,
    mapping,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
  };
}

export function setStick(pad: FakePad, x: number, y: number): void {
  pad.axes[0] = x;
  pad.axes[1] = y;
}

export function setButton(pad: FakePad, index: number, pressed: boolean): void {
  pad.buttons[index]!.pressed = pressed;
}

export const NO_INPUT: PlayerInput = { move: null, alt: null, bomb: false };

/** An EventTarget that knows which listeners are attached to it right now. */
export class TrackingTarget extends EventTarget {
  readonly attached: string[] = [];

  override addEventListener(...args: Parameters<EventTarget['addEventListener']>): void {
    this.attached.push(args[0]);
    super.addEventListener(...args);
  }

  override removeEventListener(...args: Parameters<EventTarget['removeEventListener']>): void {
    const at = this.attached.indexOf(args[0]);
    if (at >= 0) this.attached.splice(at, 1);
    super.removeEventListener(...args);
  }
}

export interface HarnessOptions {
  /** Pads that are plugged in before the manager is created; index = pad number. */
  pads?: (FakePad | null)[];
  /** Stands in for navigator.keyboard.getLayoutMap; left out, the platform cannot tell the layout. */
  getLayoutMap?: InputEnvironment['getLayoutMap'];
}

export interface Harness {
  readonly input: InputManager;
  readonly target: TrackingTarget;
  /** What getGamepads() returns; index = pad number. */
  readonly pads: (FakePad | null)[];
  /** Every menu action received so far, as "action@device". */
  readonly menu: string[];
  /** Returns the menu actions received since the previous call, and forgets them. */
  takeMenu(): string[];
  /** Every pad that reported a button without a menu meaning (onOtherPadButton), in order. */
  readonly others: string[];
  /** How many times onDevicesChanged listeners were notified. */
  readonly deviceChanges: () => number;
  /** Dispatches a keydown and returns the event (look at defaultPrevented). */
  keyDown(code: string, options?: KeyOptions): Event;
  keyUp(code: string, options?: KeyOptions): Event;
  /** keydown immediately followed by keyup. */
  tap(code: string): void;
  blur(): void;
  /** Flips the page visibility and dispatches visibilitychange. */
  setHidden(hidden: boolean): void;
  /** Connects a pad to a slot without telling the manager (it finds out on the next poll or event). */
  plug(index: number, pad?: FakePad): FakePad;
  unplug(index: number): void;
  /** Dispatches gamepadconnected / gamepaddisconnected, as the browser does when a pad comes or goes. */
  announce(type: 'gamepadconnected' | 'gamepaddisconnected'): void;
  /** Lets `ms` milliseconds pass, then polls once - one animation frame. */
  frame(ms?: number): void;
}

export function createHarness(options: HarnessOptions = {}): Harness {
  const target = new TrackingTarget();
  const pads: (FakePad | null)[] = [null, null, null, null];
  (options.pads ?? []).forEach((pad, index) => {
    pads[index] = pad;
  });
  const menu: string[] = [];
  const others: string[] = [];
  let time = 0;
  let hidden = false;
  let deviceChanges = 0;

  const input = createInputManager({
    target,
    isHidden: () => hidden,
    getGamepads: () => pads,
    now: () => time,
    getLayoutMap: options.getLayoutMap,
  });
  input.onMenuAction((action, device) => menu.push(`${action}@${device}`));
  input.onOtherPadButton((device) => others.push(device));
  input.onDevicesChanged(() => {
    deviceChanges += 1;
  });

  function key(type: 'keydown' | 'keyup', code: string, keyOptions: KeyOptions): Event {
    const { target: focused, ...flags } = keyOptions;
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { code, ...flags });
    if (focused !== undefined) Object.defineProperty(event, 'target', { value: focused });
    target.dispatchEvent(event);
    return event;
  }

  return {
    input,
    target,
    pads,
    menu,
    takeMenu: () => menu.splice(0),
    others,
    deviceChanges: () => deviceChanges,
    keyDown: (code, keyOptions = {}) => key('keydown', code, keyOptions),
    keyUp: (code, keyOptions = {}) => key('keyup', code, keyOptions),
    tap(code) {
      key('keydown', code, {});
      key('keyup', code, {});
    },
    blur() {
      target.dispatchEvent(new Event('blur'));
    },
    setHidden(value) {
      hidden = value;
      target.dispatchEvent(new Event('visibilitychange'));
    },
    plug(index, pad = fakePad()) {
      pads[index] = pad;
      return pad;
    },
    unplug(index) {
      pads[index] = null;
    },
    announce(type) {
      target.dispatchEvent(new Event(type));
    },
    frame(ms = 0) {
      time += ms;
      input.poll();
    },
  };
}
