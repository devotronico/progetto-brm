/**
 * Keyboard schemes. Keys are identified by KeyboardEvent.code - the physical
 * position - so every scheme sits in the same place on any layout.
 */
import { KEYBOARD_DEVICES, type KeyboardDeviceId } from '../contracts';
import { ALL_DIRS, DIR, type Dir } from '../sim/types';

export interface KeyboardScheme {
  /** Movement keys of each direction; the first one is the key shown in the hints. */
  readonly move: Readonly<Record<Dir, readonly string[]>>;
  /** Action keys: they place a charge and confirm in menus. */
  readonly action: readonly string[];
  /** Further keys that place a charge but mean nothing in menus. */
  readonly extraAction: readonly string[];
}

/**
 * Right Ctrl is deliberately not an action key next to the arrows: every key
 * another player presses meanwhile would reach the browser as a Ctrl shortcut,
 * and Ctrl+W (close the tab) and Ctrl+N cannot be cancelled by a page.
 */
export const KEYBOARD_SCHEMES: Readonly<Record<KeyboardDeviceId, KeyboardScheme>> = {
  kb1: {
    move: { [DIR.Up]: ['KeyW'], [DIR.Right]: ['KeyD'], [DIR.Down]: ['KeyS'], [DIR.Left]: ['KeyA'] },
    action: ['Space'],
    extraAction: [],
  },
  kb2: {
    move: { [DIR.Up]: ['ArrowUp'], [DIR.Right]: ['ArrowRight'], [DIR.Down]: ['ArrowDown'], [DIR.Left]: ['ArrowLeft'] },
    action: ['Enter'],
    extraAction: ['ShiftRight'],
  },
  kb3: {
    move: { [DIR.Up]: ['KeyI'], [DIR.Right]: ['KeyL'], [DIR.Down]: ['KeyK'], [DIR.Left]: ['KeyJ'] },
    action: ['KeyM'],
    extraAction: ['KeyN'],
  },
  kb4: {
    move: {
      [DIR.Up]: ['Numpad8'],
      [DIR.Right]: ['Numpad6'],
      [DIR.Down]: ['Numpad5', 'Numpad2'],
      [DIR.Left]: ['Numpad4'],
    },
    action: ['Numpad0', 'NumpadEnter'],
    extraAction: [],
  },
};

/** Keys outside every scheme; their menu actions are reported as coming from this device. */
export const MENU_KEY_DEVICE: KeyboardDeviceId = 'kb1';

const MENU_KEYS: Readonly<Record<string, 'back' | 'start'>> = {
  Escape: 'back',
  Backspace: 'back',
  KeyP: 'start',
  Pause: 'start',
};

export type KeyBinding =
  | { readonly kind: 'move'; readonly device: KeyboardDeviceId; readonly dir: Dir }
  | { readonly kind: 'action'; readonly device: KeyboardDeviceId; readonly confirms: boolean }
  | { readonly kind: 'menu'; readonly action: 'back' | 'start' };

function buildBindings(): ReadonlyMap<string, KeyBinding> {
  const bindings = new Map<string, KeyBinding>();
  for (const device of KEYBOARD_DEVICES) {
    const scheme = KEYBOARD_SCHEMES[device];
    for (const dir of ALL_DIRS) {
      for (const code of scheme.move[dir]) bindings.set(code, { kind: 'move', device, dir });
    }
    for (const code of scheme.action) bindings.set(code, { kind: 'action', device, confirms: true });
    for (const code of scheme.extraAction) bindings.set(code, { kind: 'action', device, confirms: false });
  }
  for (const [code, action] of Object.entries(MENU_KEYS)) bindings.set(code, { kind: 'menu', action });
  return bindings;
}

/** Every key the game handles, by KeyboardEvent.code. */
export const KEY_BINDINGS: ReadonlyMap<string, KeyBinding> = buildBindings();
