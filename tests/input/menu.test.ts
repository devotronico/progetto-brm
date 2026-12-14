import { describe, expect, it } from 'vitest';
import type { DeviceId, MenuAction } from '../../src/contracts';
import { MENU_REPEAT_DELAY_MS, MENU_REPEAT_INTERVAL_MS } from '../../src/input';
import { DIR } from '../../src/sim/types';
import { createHarness, PAD, setButton, setStick } from './harness';

const DIRECTION_KEYS: [string, MenuAction, DeviceId][] = [
  ['KeyW', 'up', 'kb1'],
  ['KeyA', 'left', 'kb1'],
  ['KeyS', 'down', 'kb1'],
  ['KeyD', 'right', 'kb1'],
  ['ArrowUp', 'up', 'kb2'],
  ['ArrowLeft', 'left', 'kb2'],
  ['ArrowDown', 'down', 'kb2'],
  ['ArrowRight', 'right', 'kb2'],
  ['KeyI', 'up', 'kb3'],
  ['KeyJ', 'left', 'kb3'],
  ['KeyK', 'down', 'kb3'],
  ['KeyL', 'right', 'kb3'],
  ['Numpad8', 'up', 'kb4'],
  ['Numpad4', 'left', 'kb4'],
  ['Numpad5', 'down', 'kb4'],
  ['Numpad6', 'right', 'kb4'],
  ['Numpad2', 'down', 'kb4'],
];

const OTHER_KEYS: [string, MenuAction, DeviceId][] = [
  ['Space', 'confirm', 'kb1'],
  ['Enter', 'confirm', 'kb2'],
  ['KeyM', 'confirm', 'kb3'],
  ['Numpad0', 'confirm', 'kb4'],
  ['NumpadEnter', 'confirm', 'kb4'],
  // Keys outside every scheme speak for the first keyboard.
  ['Escape', 'back', 'kb1'],
  ['Backspace', 'back', 'kb1'],
  ['KeyP', 'start', 'kb1'],
  ['Pause', 'start', 'kb1'],
];

describe('menu: keys', () => {
  it('says nothing while nothing happens', () => {
    const h = createHarness();
    h.frame(1000);
    h.frame(1000);
    expect(h.menu).toEqual([]);
  });

  it.each([...DIRECTION_KEYS, ...OTHER_KEYS])('%s means "%s" from %s', (code, action, device) => {
    const h = createHarness();
    h.keyDown(code);
    expect(h.takeMenu()).toEqual([`${action}@${device}`]);
    h.keyUp(code);
    expect(h.takeMenu()).toEqual([]);
  });

  it.each(['ShiftRight', 'KeyN'])('%s places charges but means nothing in a menu', (code) => {
    const h = createHarness();
    h.tap(code);
    h.frame(1000);
    expect(h.menu).toEqual([]);
  });

  it('ignores the auto-repeat of the operating system', () => {
    const h = createHarness();
    for (const code of ['KeyS', 'Enter', 'Escape', 'KeyP']) {
      h.keyDown(code);
      h.keyDown(code, { repeat: true });
      h.keyDown(code, { repeat: true });
      h.keyDown(code);
    }
    expect(h.menu).toEqual(['down@kb1', 'confirm@kb2', 'back@kb1', 'start@kb1']);
  });

  it('reports a key at once, without waiting for a poll', () => {
    const h = createHarness();
    const seen: string[] = [];
    h.target.addEventListener('keydown', () => seen.push(...h.takeMenu()));
    h.keyDown('KeyD');
    expect(seen).toEqual(['right@kb1']);
  });

  it('is a second view of what sample() tells: one does not use up the other', () => {
    const h = createHarness();
    h.keyDown('KeyD');
    h.keyDown('Space');
    expect(h.takeMenu()).toEqual(['right@kb1', 'confirm@kb1']);
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Right, alt: null, bomb: true });
    h.frame(MENU_REPEAT_DELAY_MS);
    expect(h.takeMenu()).toEqual(['right@kb1']);
    expect(h.input.sample('kb1')).toEqual({ move: DIR.Right, alt: null, bomb: false });
  });
});

describe('menu: auto-repeat', () => {
  it('uses the documented timing', () => {
    expect(MENU_REPEAT_DELAY_MS).toBe(350);
    expect(MENU_REPEAT_INTERVAL_MS).toBe(130);
  });

  it('fires at once, again after 350 ms and then every 130 ms', () => {
    const h = createHarness();
    h.keyDown('KeyS');
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(349);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(129);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(129);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb1']);
  });

  it('keeps that pace when the frames do not line up with it', () => {
    const h = createHarness();
    h.keyDown('ArrowRight');
    h.takeMenu();
    const firedAt: number[] = [];
    for (let time = 16; time <= 1000; time += 16) {
      h.frame(16);
      if (h.takeMenu().length > 0) firedAt.push(time);
    }
    // Due at 350, 480, 610, 740, 870: each fires on the first frame that reaches it.
    expect(firedAt).toEqual([352, 480, 624, 752, 880]);
  });

  it('fires once after a stall, keeps half an interval before the next and is then back to its pace', () => {
    const h = createHarness();
    h.keyDown('KeyS');
    h.takeMenu();
    h.frame(5000);
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(64);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(129);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb1']);
  });

  it('does not fire twice in a row after a frame that came late', () => {
    const h = createHarness();
    h.keyDown('KeyS');
    h.frame(350);
    h.takeMenu();
    // Due at 480, noticed at 600: the one due at 610 waits until 665.
    h.frame(250);
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(16);
    h.frame(48);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(129);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb1']);
  });

  it('stays on schedule when a frame is only a little late', () => {
    const h = createHarness();
    h.keyDown('KeyS');
    h.frame(350);
    h.takeMenu();
    // Due at 480, noticed at 520: the next one is still due at 610.
    h.frame(170);
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(89);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb1']);
  });

  it('stops when the key is released, and starts over on the next press', () => {
    const h = createHarness();
    h.keyDown('KeyS');
    h.frame(400);
    expect(h.takeMenu()).toEqual(['down@kb1', 'down@kb1']);
    h.keyUp('KeyS');
    h.frame(1000);
    h.frame(1000);
    expect(h.takeMenu()).toEqual([]);

    h.keyDown('KeyS');
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(349);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb1']);
  });

  it('is not sped up by the auto-repeat of the operating system', () => {
    const h = createHarness();
    h.keyDown('KeyS');
    for (let i = 0; i < 10; i++) {
      h.frame(33);
      h.keyDown('KeyS', { repeat: true });
    }
    expect(h.menu).toEqual(['down@kb1']);
    h.frame(20);
    expect(h.menu).toEqual(['down@kb1', 'down@kb1']);
  });

  it('hands over to a newer direction, which waits its own 350 ms', () => {
    const h = createHarness();
    h.keyDown('KeyS');
    h.frame(300);
    h.keyDown('KeyD');
    expect(h.takeMenu()).toEqual(['down@kb1', 'right@kb1']);
    h.frame(100);
    h.frame(249);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['right@kb1']);
    h.frame(130);
    expect(h.takeMenu()).toEqual(['right@kb1']);
  });

  it('goes back to the direction still held when the newer one is released, after a fresh delay', () => {
    const h = createHarness();
    h.keyDown('KeyS');
    h.keyDown('KeyD');
    h.frame(200);
    h.keyUp('KeyD');
    h.frame();
    expect(h.takeMenu()).toEqual(['down@kb1', 'right@kb1']);
    h.frame(349);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(130);
    expect(h.takeMenu()).toEqual(['down@kb1']);
  });

  it('starts over when a second key of the same direction goes down', () => {
    const h = createHarness();
    h.keyDown('Numpad5');
    h.frame(300);
    h.keyDown('Numpad2');
    expect(h.takeMenu()).toEqual(['down@kb4', 'down@kb4']);
    h.frame(100);
    h.keyUp('Numpad2');
    h.frame(249);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@kb4']);
  });

  it('runs a separate clock for each device', () => {
    const h = createHarness();
    h.keyDown('KeyS');
    h.frame(100);
    h.keyDown('ArrowUp');
    h.takeMenu();
    h.frame(250);
    expect(h.takeMenu()).toEqual(['down@kb1']);
    h.frame(100);
    expect(h.takeMenu()).toEqual(['up@kb2']);
    h.frame(30);
    expect(h.takeMenu()).toEqual(['down@kb1']);
  });

  it('does not repeat confirm, back or start', () => {
    const h = createHarness();
    for (const code of ['Space', 'Escape', 'KeyP']) h.keyDown(code);
    h.frame(1000);
    h.frame(1000);
    expect(h.menu).toEqual(['confirm@kb1', 'back@kb1', 'start@kb1']);
  });

  it.each([
    ['the window blurs', (h: ReturnType<typeof createHarness>) => h.blur()],
    ['the page gets hidden', (h: ReturnType<typeof createHarness>) => h.setHidden(true)],
    ['reset() is called', (h: ReturnType<typeof createHarness>) => h.input.reset()],
  ])('stops when %s', (_when, interrupt) => {
    const h = createHarness();
    h.keyDown('KeyS');
    h.frame(400);
    h.takeMenu();
    interrupt(h);
    h.keyDown('KeyS', { repeat: true });
    h.frame(1000);
    h.frame(1000);
    expect(h.takeMenu()).toEqual([]);
  });

  it('repeats a stick or a d-pad held on a controller just the same', () => {
    const h = createHarness();
    const pad = h.plug(0);
    h.frame();
    setStick(pad, 0, -1);
    h.frame();
    expect(h.takeMenu()).toEqual(['up@pad0']);
    h.frame(349);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['up@pad0']);
    h.frame(130);
    expect(h.takeMenu()).toEqual(['up@pad0']);

    setStick(pad, 0, 0);
    setButton(pad, PAD.Left, true);
    h.frame(10);
    expect(h.takeMenu()).toEqual(['left@pad0']);
    h.frame(350);
    h.frame(130);
    expect(h.takeMenu()).toEqual(['left@pad0', 'left@pad0']);
    setButton(pad, PAD.Left, false);
    h.frame(1000);
    h.frame(1000);
    expect(h.takeMenu()).toEqual([]);
  });

  it('goes back to the d-pad direction still held when the newer one is released', () => {
    const h = createHarness();
    const pad = h.plug(0);
    h.frame();
    setButton(pad, PAD.Down, true);
    h.frame();
    setButton(pad, PAD.Right, true);
    h.frame(100);
    setButton(pad, PAD.Right, false);
    h.frame(100);
    expect(h.takeMenu()).toEqual(['down@pad0', 'right@pad0']);
    h.frame(349);
    expect(h.takeMenu()).toEqual([]);
    h.frame(1);
    expect(h.takeMenu()).toEqual(['down@pad0']);
  });
});

describe('menu: listeners', () => {
  it('stops telling a listener that unsubscribed', () => {
    const h = createHarness();
    const seen: string[] = [];
    const unsubscribe = h.input.onMenuAction((action, device) => seen.push(`${action}@${device}`));
    h.tap('KeyW');
    unsubscribe();
    unsubscribe();
    h.tap('KeyW');
    expect(seen).toEqual(['up@kb1']);
    expect(h.menu).toEqual(['up@kb1', 'up@kb1']);
  });

  it('treats the same function subscribed twice as two listeners', () => {
    const h = createHarness();
    let calls = 0;
    const listener = (): void => {
      calls += 1;
    };
    const first = h.input.onMenuAction(listener);
    h.input.onMenuAction(listener);
    h.tap('KeyW');
    expect(calls).toBe(2);
    first();
    h.tap('KeyW');
    expect(calls).toBe(3);
  });

  it('lets a listener unsubscribe itself or a later one while being told', () => {
    const h = createHarness();
    const seen: string[] = [];
    const unsubscribeFirst = h.input.onMenuAction(() => {
      seen.push('first');
      unsubscribeFirst();
      unsubscribeThird();
    });
    h.input.onMenuAction(() => seen.push('second'));
    const unsubscribeThird = h.input.onMenuAction(() => seen.push('third'));
    h.tap('KeyW');
    h.tap('KeyW');
    expect(seen).toEqual(['first', 'second', 'second']);
  });

  it('does not tell a listener that subscribed while an action was being delivered about that action', () => {
    const h = createHarness();
    const seen: string[] = [];
    h.input.onMenuAction((action) => {
      if (seen.length === 0) h.input.onMenuAction((later) => seen.push(`late:${later}`));
      seen.push(action);
    });
    h.tap('KeyW');
    h.tap('KeyS');
    expect(seen).toEqual(['up', 'down', 'late:down']);
  });

  it('lets a listener reset the manager: whatever was still waiting is dropped', () => {
    const h = createHarness();
    const first = h.plug(0);
    const second = h.plug(1);
    h.frame();
    h.input.onMenuAction(() => h.input.reset());
    setButton(first, PAD.A, true);
    setButton(second, PAD.A, true);
    h.frame();
    expect(h.menu).toEqual(['confirm@pad0']);
    expect(h.input.sample('pad0').bomb).toBe(false);
    expect(h.input.sample('pad1').bomb).toBe(false);
  });

  it('lets a listener dispose of the manager', () => {
    const h = createHarness();
    const first = h.plug(0);
    const second = h.plug(1);
    h.frame();
    h.input.onMenuAction(() => h.input.dispose());
    setButton(first, PAD.Start, true);
    setButton(second, PAD.Start, true);
    expect(() => h.frame()).not.toThrow();
    h.tap('KeyW');
    h.frame(1000);
    expect(h.menu).toEqual(['start@pad0']);
  });
});
