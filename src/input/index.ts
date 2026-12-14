/**
 * Keyboards and gamepads behind the InputManager contract.
 *
 * State lives in two layers: what is physically down (`keysDown`, the raw state
 * of each pad) and the presses the game has accepted (held directions, pending
 * charges, menu auto-repeat). reset() wipes only the second one, so a control
 * that is down at that moment must be released and pressed again before it
 * counts - nothing leaks from a menu into the round that follows.
 *
 * Menu actions of keys are delivered from within the key event, so a listener
 * still runs inside the user gesture; those of pads, and every auto-repeat,
 * come out of poll(), followed by the pad buttons that have no menu meaning.
 */
import {
  GAMEPAD_DEVICES,
  KEYBOARD_DEVICES,
  type DeviceId,
  type DeviceInfo,
  type GamepadDeviceId,
  type InputManager,
  type KeyboardDeviceId,
  type MenuAction,
} from '../contracts';
import { DIR, type Dir, type PlayerInput } from '../sim/types';
import { HeldDirections, type DirectionSource } from './directions';
import { resolveEnvironment, type InputEnvironment, type KeyCaptions } from './environment';
import { PadControls, type PadPresses } from './gamepad';
import { gamepadInfo, keyboardInfo } from './labels';
import { KEY_BINDINGS, KEYBOARD_SCHEMES, MENU_KEY_DEVICE } from './schemes';

export type { GamepadLike, InputEnvironment, KeyCaptions, RumbleEffect } from './environment';

/** A held direction repeats its menu action after this long … */
export const MENU_REPEAT_DELAY_MS = 350;
/** … and then at this pace. */
export const MENU_REPEAT_INTERVAL_MS = 130;

const MENU_DIRECTIONS: Readonly<Record<Dir, MenuAction>> = {
  [DIR.Up]: 'up',
  [DIR.Right]: 'right',
  [DIR.Down]: 'down',
  [DIR.Left]: 'left',
};

const EDITABLE_TAGS: ReadonlySet<string> = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

// Listener options are always objects: that is the form every EventTarget matches when a listener is
// removed (Node's, which stands in for the window in the tests, ignores a bare boolean there).
const CAPTURED: EventListenerOptions = { capture: true };
const NOT_CAPTURED: EventListenerOptions = { capture: false };

type Listener = readonly [type: string, handler: (event: Event) => void, options: EventListenerOptions];

/** The KeyboardEvent fields the manager reads (tests attach them to a plain Event). */
type KeyEvent = Event & Partial<Pick<KeyboardEvent, 'code' | 'repeat' | 'ctrlKey' | 'altKey' | 'metaKey'>>;

interface Device<C extends DirectionSource = DirectionSource> {
  readonly id: DeviceId;
  readonly controls: C;
  /** A charge press that no sample() has reported yet. */
  bombPending: boolean;
  /** Menu auto-repeat: the direction that is repeating and when it fires next. */
  repeat: { readonly dir: Dir; due: number } | null;
}

function createDevice<C extends DirectionSource>(id: DeviceId, controls: C): Device<C> {
  return { id, controls, bombPending: false, repeat: null };
}

/** Listeners that may subscribe, unsubscribe or tear everything down while they are being notified. */
function createSignal<A extends unknown[]>() {
  const subscriptions = new Set<{ readonly listener: (...args: A) => void }>();
  return {
    subscribe(listener: (...args: A) => void): () => void {
      const subscription = { listener };
      subscriptions.add(subscription);
      return () => {
        subscriptions.delete(subscription);
      };
    },
    emit(...args: A): void {
      for (const subscription of [...subscriptions]) {
        if (subscriptions.has(subscription)) subscription.listener(...args);
      }
    },
    clear(): void {
      subscriptions.clear();
    },
  };
}

function isEditable(target: EventTarget | null): boolean {
  if (target === null) return false;
  const { tagName, isContentEditable } = target as EventTarget & { tagName?: unknown; isContentEditable?: unknown };
  return isContentEditable === true || (typeof tagName === 'string' && EDITABLE_TAGS.has(tagName.toUpperCase()));
}

/** A browser shortcut, or text being typed: not meant for the game. */
function isForeign(event: KeyEvent): boolean {
  return event.ctrlKey === true || event.altKey === true || event.metaKey === true || isEditable(event.target);
}

const isKeyboard = (device: DeviceId): device is KeyboardDeviceId =>
  (KEYBOARD_DEVICES as readonly DeviceId[]).includes(device);

/**
 * Creates the keyboard + gamepad input manager (see InputManager in contracts.ts).
 * The app calls it without arguments; tests pass a fake environment.
 */
export function createInputManager(environment: Partial<InputEnvironment> = {}): InputManager {
  const env = resolveEnvironment(environment);

  const keyboards: Record<KeyboardDeviceId, Device<HeldDirections<string>>> = {
    kb1: createDevice('kb1', new HeldDirections<string>()),
    kb2: createDevice('kb2', new HeldDirections<string>()),
    kb3: createDevice('kb3', new HeldDirections<string>()),
    kb4: createDevice('kb4', new HeldDirections<string>()),
  };
  const pads: Record<GamepadDeviceId, Device<PadControls>> = {
    pad0: createDevice('pad0', new PadControls()),
    pad1: createDevice('pad1', new PadControls()),
    pad2: createDevice('pad2', new PadControls()),
    pad3: createDevice('pad3', new PadControls()),
  };
  const devices: Record<DeviceId, Device> = { ...keyboards, ...pads };
  const allDevices = Object.values(devices);

  /** Handled keys that are physically down, as far as the events tell. */
  const keysDown = new Set<string>();
  const menuQueue: { readonly action: MenuAction; readonly device: DeviceId }[] = [];
  const menuActions = createSignal<[action: MenuAction, device: DeviceId]>();
  /** Pads that pressed a button without a menu meaning during the current poll. */
  const otherQueue: GamepadDeviceId[] = [];
  const otherButtons = createSignal<[device: GamepadDeviceId]>();
  const devicesChanged = createSignal<[]>();
  let layout: KeyCaptions | null = null;
  let disposed = false;

  function queueMenu(action: MenuAction, device: DeviceId): void {
    menuQueue.push({ action, device });
  }

  /** Listeners run last, on a consistent state: they may well call reset() or dispose(). */
  function flushMenu(): void {
    for (let next = menuQueue.shift(); next !== undefined; next = menuQueue.shift()) {
      menuActions.emit(next.action, next.device);
    }
  }

  /** After the menu actions of the same poll, which may have reset the queue. */
  function flushOtherButtons(): void {
    for (let next = otherQueue.shift(); next !== undefined; next = otherQueue.shift()) otherButtons.emit(next);
  }

  function pressDirection(device: Device, dir: Dir): void {
    queueMenu(MENU_DIRECTIONS[dir], device.id);
    device.repeat = { dir, due: env.now() + MENU_REPEAT_DELAY_MS };
  }

  /** The direction a device reports as `move` repeats its menu action for as long as it stays the same. */
  function stepRepeat(device: Device, now: number): void {
    const dir = device.controls.move();
    const repeat = device.repeat;
    if (dir === null) {
      device.repeat = null;
    } else if (repeat === null || repeat.dir !== dir) {
      // The newer direction was let go and an older one is back in charge: it starts over, without firing.
      device.repeat = { dir, due: now + MENU_REPEAT_DELAY_MS };
    } else if (now >= repeat.due) {
      queueMenu(MENU_DIRECTIONS[dir], device.id);
      // The next one is due an interval after this one was. When this one came late (a long frame, a
      // throttled tab) that would be too soon: a stall is not made up for with a burst, so the next
      // one keeps at least half an interval's distance.
      repeat.due = Math.max(repeat.due, now - MENU_REPEAT_INTERVAL_MS / 2) + MENU_REPEAT_INTERVAL_MS;
    }
  }

  // ───────────────────────────── keyboard ─────────────────────────────

  function onKeyDown(event: Event): void {
    const key = event as KeyEvent;
    // macOS reports no key release at all while Command is down: whatever is held when it goes down
    // might never be let go, so it is dropped here, as on a blur.
    if (key.metaKey === true) forgetKeys();
    const code = key.code;
    const binding = code === undefined ? undefined : KEY_BINDINGS.get(code);
    if (code === undefined || binding === undefined || isForeign(key)) return;
    event.preventDefault();
    // The operating system's auto-repeat is not a press.
    if (key.repeat === true || keysDown.has(code)) return;
    keysDown.add(code);

    if (binding.kind === 'move') {
      const device = keyboards[binding.device];
      device.controls.press(code, binding.dir);
      pressDirection(device, binding.dir);
    } else if (binding.kind === 'action') {
      keyboards[binding.device].bombPending = true;
      if (binding.confirms) queueMenu('confirm', binding.device);
    } else {
      queueMenu(binding.action, MENU_KEY_DEVICE);
    }
    flushMenu();
  }

  function onKeyUp(event: Event): void {
    const key = event as KeyEvent;
    const code = key.code;
    const binding = code === undefined ? undefined : KEY_BINDINGS.get(code);
    if (code === undefined || binding === undefined) return;
    // A release always counts, even during a shortcut or with the focus in a text field:
    // the key went down as game input, and missing its release would leave it stuck.
    keysDown.delete(code);
    if (binding.kind === 'move') keyboards[binding.device].controls.release(code);
    if (!isForeign(key)) event.preventDefault();
  }

  /** From here on releases can be missed, so nothing counts as held any more. */
  function forgetKeys(): void {
    keysDown.clear();
    for (const id of KEYBOARD_DEVICES) keyboards[id].controls.clear();
  }

  function onVisibilityChange(): void {
    if (env.isHidden()) forgetKeys();
  }

  // ───────────────────────────── gamepads ─────────────────────────────

  function padPresses(id: GamepadDeviceId): PadPresses {
    const device = pads[id];
    return {
      direction: (dir) => pressDirection(device, dir),
      action: (confirms) => {
        device.bombPending = true;
        if (confirms) queueMenu('confirm', id);
      },
      back: () => queueMenu('back', id),
      start: () => queueMenu('start', id),
      other: () => void otherQueue.push(id),
    };
  }

  const padSlots = GAMEPAD_DEVICES.map((id) => ({ device: pads[id], presses: padPresses(id) }));

  /** Follows pads coming and going. Returns true when the pad of any slot changed. */
  function syncPads(): boolean {
    const list = env.getGamepads();
    let changed = false;
    padSlots.forEach(({ device }, index) => {
      const pad = list[index];
      if (device.controls.attach(pad?.connected ? pad : null)) {
        device.bombPending = false;
        device.repeat = null;
        changed = true;
      }
    });
    return changed;
  }

  function onPadsChanged(): void {
    if (syncPads()) devicesChanged.emit();
  }

  // ───────────────────────────── devices ─────────────────────────────

  function describe(device: DeviceId): DeviceInfo {
    if (isKeyboard(device)) return keyboardInfo(device, KEYBOARD_SCHEMES[device], layout);
    const { controls } = pads[device];
    return gamepadInfo(device, GAMEPAD_DEVICES.indexOf(device), controls.connected, controls.faces);
  }

  function loadLayout(): void {
    const { getLayoutMap } = env;
    if (getLayoutMap === undefined) return;
    void Promise.resolve()
      .then(() => getLayoutMap())
      .then(
        (captions) => {
          if (disposed) return;
          layout = captions;
          devicesChanged.emit();
        },
        // Not supported, or denied to an embedded page: the US captions stay.
        () => undefined,
      );
  }

  // ───────────────────────────── lifecycle ─────────────────────────────

  function reset(): void {
    for (const id of KEYBOARD_DEVICES) keyboards[id].controls.clear();
    for (const id of GAMEPAD_DEVICES) pads[id].controls.forgetHeld();
    for (const device of allDevices) {
      device.bombPending = false;
      device.repeat = null;
    }
    menuQueue.length = 0;
    otherQueue.length = 0;
  }

  const listeners: readonly Listener[] = [
    // Captured, so that nothing on the page can swallow a key before it is seen here, and so that
    // visibilitychange - dispatched on the document - arrives even in browsers where it does not bubble.
    ['keydown', onKeyDown, CAPTURED],
    ['keyup', onKeyUp, CAPTURED],
    ['visibilitychange', onVisibilityChange, CAPTURED],
    // Not captured: only the window's own blur matters, not that of every element losing the focus.
    ['blur', forgetKeys, NOT_CAPTURED],
    ['gamepadconnected', onPadsChanged, NOT_CAPTURED],
    ['gamepaddisconnected', onPadsChanged, NOT_CAPTURED],
  ];
  for (const [type, handler, options] of listeners) env.target.addEventListener(type, handler, options);
  syncPads();
  loadLayout();

  return {
    poll(): void {
      if (disposed) return;
      const padsChanged = syncPads();
      for (const { device, presses } of padSlots) device.controls.update(presses);
      const now = env.now();
      for (const device of allDevices) stepRepeat(device, now);
      if (padsChanged) devicesChanged.emit();
      flushMenu();
      flushOtherButtons();
    },

    sample(id: DeviceId): PlayerInput {
      const device = devices[id];
      const bomb = device.bombPending;
      device.bombPending = false;
      return { move: device.controls.move(), alt: device.controls.alt(), bomb };
    },

    getDevice: describe,

    listDevices(): DeviceInfo[] {
      return [...KEYBOARD_DEVICES, ...GAMEPAD_DEVICES].map(describe).filter((info) => info.connected);
    },

    onMenuAction: (listener) => menuActions.subscribe(listener),
    onOtherPadButton: (listener) => otherButtons.subscribe(listener),
    onDevicesChanged: (listener) => devicesChanged.subscribe(listener),
    reset,

    rumble(device: DeviceId, strength: number, durationMs: number): void {
      if (!isKeyboard(device)) pads[device].controls.rumble(strength, durationMs);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const [type, handler, options] of listeners) env.target.removeEventListener(type, handler, options);
      menuActions.clear();
      otherButtons.clear();
      devicesChanged.clear();
      // Nothing is looked at any more: every pad reads as unplugged from here on.
      for (const id of GAMEPAD_DEVICES) pads[id].controls.attach(null);
      reset();
    },
  };
}
