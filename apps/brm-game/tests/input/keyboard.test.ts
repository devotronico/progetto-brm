import { describe, expect, it } from 'vitest';
import { KEYBOARD_DEVICES, type KeyboardDeviceId } from '../../src/contracts';
import { KEY_BINDINGS } from '../../src/input/schemes';
import { DIR, type Dir } from '../../src/sim/types';
import { createHarness, NO_INPUT } from './harness';

/** Every key the game handles, written out independently of the implementation's tables. */
const HANDLED_KEYS = [
  ...['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'],
  ...['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Enter', 'ShiftRight'],
  ...['KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyM', 'KeyN'],
  ...['Numpad8', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad2', 'Numpad0', 'NumpadEnter'],
  ...['Escape', 'Backspace', 'KeyP', 'Pause'],
];

const MOVE_KEYS: [KeyboardDeviceId, string, Dir][] = [
  ['kb1', 'KeyW', DIR.Up],
  ['kb1', 'KeyA', DIR.Left],
  ['kb1', 'KeyS', DIR.Down],
  ['kb1', 'KeyD', DIR.Right],
  ['kb2', 'ArrowUp', DIR.Up],
  ['kb2', 'ArrowLeft', DIR.Left],
  ['kb2', 'ArrowDown', DIR.Down],
  ['kb2', 'ArrowRight', DIR.Right],
  ['kb3', 'KeyI', DIR.Up],
  ['kb3', 'KeyJ', DIR.Left],
  ['kb3', 'KeyK', DIR.Down],
  ['kb3', 'KeyL', DIR.Right],
  ['kb4', 'Numpad8', DIR.Up],
  ['kb4', 'Numpad4', DIR.Left],
  ['kb4', 'Numpad5', DIR.Down],
  ['kb4', 'Numpad6', DIR.Right],
  ['kb4', 'Numpad2', DIR.Down],
];

const ACTION_KEYS: [KeyboardDeviceId, string][] = [
  ['kb1', 'Space'],
  ['kb2', 'Enter'],
  ['kb2', 'ShiftRight'],
  ['kb3', 'KeyM'],
  ['kb3', 'KeyN'],
  ['kb4', 'Numpad0'],
  ['kb4', 'NumpadEnter'],
];

describe('keyboard: placing a charge', () => {
  it('reports a press in exactly one sample, however long the key stays down', () => {
    const h = createHarness();
    h.keyDown('Space');
    expect(h.input.sample('kb1').bomb).toBe(true);
    expect(h.input.sample('kb1').bomb).toBe(false);
    h.frame(500);
    expect(h.input.sample('kb1').bomb).toBe(false);
    h.keyUp('Space');
    expect(h.input.sample('kb1').bomb).toBe(false);
  });

  it('still reports a press that was released before the next sample', () => {
    const h = createHarness();
    h.tap('Space');
    expect(h.input.sample('kb1').bomb).toBe(true);
    expect(h.input.sample('kb1').bomb).toBe(false);
  });

  it('reports several presses between two samples as one', () => {
    const h = createHarness();
    h.tap('Space');
    h.tap('Space');
    h.tap('Space');
    expect(h.input.sample('kb1').bomb).toBe(true);
    expect(h.input.sample('kb1').bomb).toBe(false);
  });

  it('reports a new press after a release', () => {
    const h = createHarness();
    h.tap('Space');
    expect(h.input.sample('kb1').bomb).toBe(true);
    h.tap('Space');
    expect(h.input.sample('kb1').bomb).toBe(true);
  });

  it('ignores the auto-repeat of the operating system', () => {
    const h = createHarness();
    h.keyDown('Space');
    expect(h.input.sample('kb1').bomb).toBe(true);
    h.keyDown('Space', { repeat: true });
    h.keyDown('Space', { repeat: true });
    expect(h.input.sample('kb1').bomb).toBe(false);
    // A second keydown without a keyup in between is a repeat too, flagged or not.
    h.keyDown('Space');
    expect(h.input.sample('kb1').bomb).toBe(false);
  });

  it.each(ACTION_KEYS)('%s places a charge with %s and nobody else does', (device, code) => {
    const h = createHarness();
    h.keyDown(code);
    for (const other of KEYBOARD_DEVICES) {
      expect(h.input.sample(other)).toEqual({ ...NO_INPUT, bomb: other === device });
    }
  });

  it('keeps the movement going while charges are placed', () => {
    const h = createHarness();
    h.keyDown('ArrowLeft');
    h.keyDown('ShiftRight');
    expect(h.input.sample('kb2')).toEqual({ move: DIR.Left, alt: null, bomb: true });
    expect(h.input.sample('kb2')).toEqual({ move: DIR.Left, alt: null, bomb: false });
  });

  it('leaves Right Ctrl to the browser: with it held, W would be Ctrl+W', () => {
    const h = createHarness();
    const down = h.keyDown('ControlRight', { ctrlKey: true });
    const up = h.keyUp('ControlRight');
    expect(down.defaultPrevented).toBe(false);
    expect(up.defaultPrevented).toBe(false);
    expect(h.input.sample('kb2')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
  });
});

describe('keyboard: movement', () => {
  it('stands still while nothing is held', () => {
    const h = createHarness();
    for (const device of KEYBOARD_DEVICES) expect(h.input.sample(device)).toEqual(NO_INPUT);
  });

  it.each(MOVE_KEYS)('%s moves with %s (direction %i) and nobody else does', (device, code, dir) => {
    const h = createHarness();
    h.keyDown(code);
    for (const other of KEYBOARD_DEVICES) {
      expect(h.input.sample(other)).toEqual(other === device ? { move: dir, alt: null, bomb: false } : NO_INPUT);
    }
    h.keyUp(code);
    expect(h.input.sample(device)).toEqual(NO_INPUT);
  });

  it('keeps reporting a held direction, sample after sample', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    for (let i = 0; i < 3; i++) {
      h.frame(16);
      expect(h.input.sample('kb1')).toEqual({ move: DIR.Right, alt: null, bomb: false });
    }
  });

  it('follows the most recently pressed direction and offers the other axis as alt', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Right, alt: null, bomb: false });
    h.keyDown('KeyW');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Up, alt: DIR.Right, bomb: false });
    h.keyDown('KeyA');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Left, alt: DIR.Up, bomb: false });
    h.keyUp('KeyA');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Up, alt: DIR.Right, bomb: false });
  });

  it('picks the most recent of the directions held on the other axis as alt', () => {
    const h = createHarness();
    h.keyDown('KeyW');
    h.keyDown('KeyS');
    h.keyDown('KeyD');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Right, alt: DIR.Down, bomb: false });
    h.keyUp('KeyS');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Right, alt: DIR.Up, bomb: false });
  });

  it('goes back to the direction still held when the newer one is released', () => {
    const h = createHarness();
    h.keyDown('ArrowRight');
    h.keyDown('ArrowUp');
    expect(h.input.sample('kb2').move).toBe(DIR.Up);
    h.keyUp('ArrowUp');
    expect(h.input.sample('kb2')).toEqual({ move: DIR.Right, alt: null, bomb: false });
    h.keyUp('ArrowRight');
    expect(h.input.sample('kb2')).toEqual(NO_INPUT);
  });

  it('lets the last of two opposite directions win, without an alt', () => {
    const h = createHarness();
    h.keyDown('KeyJ');
    h.keyDown('KeyL');
    expect(h.input.sample('kb3')).toEqual({ move: DIR.Right, alt: null, bomb: false });
    h.keyUp('KeyL');
    expect(h.input.sample('kb3').move).toBe(DIR.Left);
  });

  it('is not reordered by the auto-repeat of an older key', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.keyDown('KeyW');
    h.keyDown('KeyD', { repeat: true });
    h.keyDown('KeyD');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Up, alt: DIR.Right, bomb: false });
  });

  it('reads the numpad with 5 or 2 as down', () => {
    const h = createHarness();
    h.keyDown('Numpad5');
    h.keyDown('Numpad2');
    h.keyUp('Numpad5');
    expect(h.input.sample('kb4').move).toBe(DIR.Down);
    h.keyUp('Numpad2');
    expect(h.input.sample('kb4').move).toBeNull();
  });

  it('keeps the schemes apart', () => {
    const h = createHarness();
    h.keyDown('KeyW');
    h.keyDown('ArrowLeft');
    h.keyDown('KeyK');
    h.keyDown('Numpad6');
    h.keyDown('KeyM');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Up, alt: null, bomb: false });
    expect(h.input.sample('kb2')).toEqual({ move: DIR.Left, alt: null, bomb: false });
    expect(h.input.sample('kb3')).toEqual({ move: DIR.Down, alt: null, bomb: true });
    expect(h.input.sample('kb4')).toEqual({ move: DIR.Right, alt: null, bomb: false });
    h.keyUp('ArrowLeft');
    expect(h.input.sample('kb1').move).toBe(DIR.Up);
    expect(h.input.sample('kb2').move).toBeNull();
  });
});

describe('keyboard: losing the focus', () => {
  it('forgets every held key when the window blurs', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.keyDown('ArrowUp');
    h.blur();
    expect(h.input.sample('kb1').move).toBeNull();
    expect(h.input.sample('kb2').move).toBeNull();
  });

  it('does not bring a key back on its auto-repeat, only on a fresh press', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.blur();
    h.keyDown('KeyD', { repeat: true });
    expect(h.input.sample('kb1').move).toBeNull();
    h.keyUp('KeyD');
    h.keyDown('KeyD');
    expect(h.input.sample('kb1').move).toBe(DIR.Right);
  });

  it('takes a key pressed after the blur as a fresh press, even if its release went missing', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.keyDown('Space');
    expect(h.input.sample('kb1').bomb).toBe(true);
    h.blur();
    h.keyDown('KeyD');
    h.keyDown('Space');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Right, alt: null, bomb: true });
  });

  it('keeps a charge that was asked for before the blur', () => {
    const h = createHarness();
    h.keyDown('Space');
    h.blur();
    expect(h.input.sample('kb1').bomb).toBe(true);
  });

  it('forgets every held key when the page gets hidden, not when it shows again', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.setHidden(true);
    expect(h.input.sample('kb1').move).toBeNull();
    h.keyUp('KeyD');
    h.keyDown('KeyD');
    h.setHidden(false);
    expect(h.input.sample('kb1').move).toBe(DIR.Right);
  });

  it('forgets every held key when Command goes down: macOS reports no release while it is held', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.keyDown('ArrowUp');
    const command = h.keyDown('MetaLeft', { metaKey: true });
    expect(command.defaultPrevented).toBe(false);
    expect(h.input.sample('kb1').move).toBeNull();
    expect(h.input.sample('kb2').move).toBeNull();
    // D came up unnoticed while Command was down; its next press is a fresh one.
    h.keyUp('MetaLeft');
    h.keyDown('KeyD');
    expect(h.input.sample('kb1').move).toBe(DIR.Right);
    expect(h.menu).toEqual(['right@kb1', 'up@kb2', 'right@kb1']);
  });
});

describe('keyboard: reset', () => {
  it('forgets held keys and pending presses', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.keyDown('KeyW');
    h.keyDown('Space');
    h.keyDown('ArrowLeft');
    h.tap('Enter');
    h.input.reset();
    expect(h.input.sample('kb1')).toEqual(NO_INPUT);
    expect(h.input.sample('kb2')).toEqual(NO_INPUT);
  });

  it('wants a key that is still down to be released and pressed again', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.keyDown('Space');
    h.input.reset();
    h.keyDown('KeyD', { repeat: true });
    h.keyDown('Space', { repeat: true });
    h.keyDown('KeyD');
    h.keyDown('Space');
    expect(h.input.sample('kb1')).toEqual(NO_INPUT);
    h.keyUp('KeyD');
    h.keyUp('Space');
    h.keyDown('KeyD');
    h.keyDown('Space');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Right, alt: null, bomb: true });
  });

  it('takes keys pressed after it as usual', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.input.reset();
    h.keyDown('KeyW');
    h.tap('Space');
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Up, alt: null, bomb: true });
  });
});

describe('keyboard: events that are not for the game', () => {
  it.each(['ctrlKey', 'altKey', 'metaKey'] as const)('ignores keys pressed with %s', (modifier) => {
    const h = createHarness();
    const events = [
      h.keyDown('KeyD', { [modifier]: true }),
      h.keyDown('Space', { [modifier]: true }),
      h.keyDown('KeyP', { [modifier]: true }),
      h.keyUp('KeyD', { [modifier]: true }),
    ];
    expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false, false]);
    expect(h.input.sample('kb1')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
  });

  it('does not take a key for held when it went down as a shortcut and the modifier was let go first', () => {
    const h = createHarness();
    h.keyDown('KeyD', { ctrlKey: true });
    const repeat = h.keyDown('KeyD', { repeat: true });
    expect(repeat.defaultPrevented).toBe(true);
    expect(h.input.sample('kb1')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
  });

  it('does not take Shift for a shortcut', () => {
    const h = createHarness();
    const down = h.keyDown('KeyD', { shiftKey: true });
    expect(down.defaultPrevented).toBe(true);
    expect(h.input.sample('kb1').move).toBe(DIR.Right);
  });

  it.each([
    ['an input', { tagName: 'INPUT' }],
    ['a textarea', { tagName: 'TEXTAREA' }],
    ['a select', { tagName: 'SELECT' }],
    ['a lower-case tag name', { tagName: 'input' }],
    ['editable content', { tagName: 'DIV', isContentEditable: true }],
  ])('ignores keys typed into %s', (_what, focused) => {
    const h = createHarness();
    const events = [
      h.keyDown('KeyD', { target: focused }),
      h.keyDown('Enter', { target: focused }),
      h.keyDown('Backspace', { target: focused }),
      h.keyUp('KeyD', { target: focused }),
    ];
    expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false, false]);
    expect(h.input.sample('kb1')).toEqual(NO_INPUT);
    expect(h.input.sample('kb2')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
  });

  it('handles keys pressed on any other element, such as a focused button', () => {
    const h = createHarness();
    const down = h.keyDown('Enter', { target: { tagName: 'BUTTON', isContentEditable: false } });
    expect(down.defaultPrevented).toBe(true);
    expect(h.input.sample('kb2').bomb).toBe(true);
  });

  it('still lets go of a held key released during a shortcut or inside a text field', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    const duringShortcut = h.keyUp('KeyD', { ctrlKey: true });
    expect(duringShortcut.defaultPrevented).toBe(false);
    expect(h.input.sample('kb1').move).toBeNull();

    h.keyDown('KeyA');
    const whileTyping = h.keyUp('KeyA', { target: { tagName: 'INPUT' } });
    expect(whileTyping.defaultPrevented).toBe(false);
    expect(h.input.sample('kb1').move).toBeNull();
  });
});

describe('keyboard: preventDefault', () => {
  it('handles exactly the documented keys', () => {
    expect([...KEY_BINDINGS.keys()].sort()).toEqual([...HANDLED_KEYS].sort());
  });

  it.each(HANDLED_KEYS)('claims keydown, auto-repeat and keyup of %s', (code) => {
    const h = createHarness();
    expect(h.keyDown(code).defaultPrevented).toBe(true);
    expect(h.keyDown(code, { repeat: true }).defaultPrevented).toBe(true);
    expect(h.keyUp(code).defaultPrevented).toBe(true);
  });

  it('claims a key that reset() made it forget, and one released without having been pressed', () => {
    const h = createHarness();
    h.keyDown('Space');
    h.input.reset();
    expect(h.keyDown('Space', { repeat: true }).defaultPrevented).toBe(true);
    expect(h.keyUp('Space').defaultPrevented).toBe(true);
    expect(h.keyUp('ArrowDown').defaultPrevented).toBe(true);
  });

  it.each(['F5', 'F11', 'F12', 'Tab', 'KeyQ', 'KeyR', 'Digit1', 'ShiftLeft', 'ControlLeft', 'AltLeft', 'NumpadAdd'])(
    'never touches %s',
    (code) => {
      const h = createHarness();
      expect(h.keyDown(code).defaultPrevented).toBe(false);
      expect(h.keyUp(code).defaultPrevented).toBe(false);
      expect(h.menu).toEqual([]);
      for (const device of KEYBOARD_DEVICES) expect(h.input.sample(device)).toEqual(NO_INPUT);
    },
  );

  it('ignores key events that carry no code', () => {
    const h = createHarness();
    const event = new Event('keydown', { cancelable: true });
    h.target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
