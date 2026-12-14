/**
 * Everything the input manager needs from the outside world. The defaults are
 * the browser's own objects; tests replace them with fakes.
 */

/** Parameters of a 'dual-rumble' effect (see GamepadHapticActuator.playEffect). */
export interface RumbleEffect {
  startDelay: number;
  /** Milliseconds. */
  duration: number;
  /** 0..1, the light high-frequency motor. */
  weakMagnitude: number;
  /** 0..1, the heavy low-frequency motor. */
  strongMagnitude: number;
}

/** The part of a DOM Gamepad the manager uses. */
export interface GamepadLike {
  /** Names the device ("Xbox 360 Controller (XInput STANDARD GAMEPAD)"): a new id in a slot is another pad. */
  readonly id?: string;
  readonly connected: boolean;
  /** 'standard' when the browser remapped the pad to the standard layout. */
  readonly mapping: string;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean }[];
  readonly vibrationActuator?: {
    playEffect(type: 'dual-rumble', effect: RumbleEffect): Promise<unknown>;
  } | null;
}

/** Key captions of a keyboard layout by KeyboardEvent.code (a KeyboardLayoutMap, or any Map). */
export interface KeyCaptions {
  get(code: string): string | undefined;
}

export interface InputEnvironment {
  /** Dispatches keydown, keyup, blur, visibilitychange, gamepadconnected and gamepaddisconnected (the window). */
  target: EventTarget;
  /** Is the page hidden right now? Asked whenever visibilitychange fires. */
  isHidden: () => boolean;
  /** The pads by index, like navigator.getGamepads(). */
  getGamepads: () => ArrayLike<GamepadLike | null | undefined>;
  /** Monotonic clock in milliseconds. */
  now: () => number;
  /** Captions of the user's keyboard layout; absent where the platform cannot tell. */
  getLayoutMap?: () => Promise<KeyCaptions>;
}

function browserGamepads(): ArrayLike<GamepadLike | null> {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  try {
    return navigator.getGamepads();
  } catch {
    // A permissions policy can deny the Gamepad API to an embedded page: keyboards still work.
    return [];
  }
}

/** navigator.keyboard is Chromium-only and missing from TypeScript's DOM library. */
function browserLayoutMap(): (() => Promise<KeyCaptions>) | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const { keyboard } = navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<KeyCaptions> } };
  const getLayoutMap = keyboard?.getLayoutMap;
  if (typeof getLayoutMap !== 'function') return undefined;
  return () => getLayoutMap.call(keyboard);
}

/** Fills whatever the caller left out with the browser's own objects. */
export function resolveEnvironment(overrides: Partial<InputEnvironment>): InputEnvironment {
  return {
    target: overrides.target ?? window,
    isHidden: overrides.isHidden ?? (() => typeof document !== 'undefined' && document.visibilityState === 'hidden'),
    getGamepads: overrides.getGamepads ?? browserGamepads,
    now: overrides.now ?? (() => performance.now()),
    getLayoutMap: overrides.getLayoutMap ?? browserLayoutMap(),
  };
}
