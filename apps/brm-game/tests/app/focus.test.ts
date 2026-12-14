import { describe, expect, it } from 'vitest';
import { interpretAction, settleFocus, stepFocus } from '../../src/app/focus';

describe('interpretAction', () => {
  it('moves along a vertical list with up / down and adjusts with left / right', () => {
    expect(interpretAction('up', 'vertical')).toEqual({ type: 'move', delta: -1 });
    expect(interpretAction('down', 'vertical')).toEqual({ type: 'move', delta: 1 });
    expect(interpretAction('left', 'vertical')).toEqual({ type: 'adjust', delta: -1 });
    expect(interpretAction('right', 'vertical')).toEqual({ type: 'adjust', delta: 1 });
  });

  it('moves along a horizontal row only the way the player pressed', () => {
    expect(interpretAction('left', 'horizontal')).toEqual({ type: 'move', delta: -1 });
    expect(interpretAction('right', 'horizontal')).toEqual({ type: 'move', delta: 1 });
    // Nothing lies above or below a row of buttons: down must not slide the cursor sideways.
    expect(interpretAction('up', 'horizontal')).toEqual({ type: 'none' });
    expect(interpretAction('down', 'horizontal')).toEqual({ type: 'none' });
  });

  it('activates on confirm and start, and goes back on back', () => {
    for (const orientation of ['vertical', 'horizontal'] as const) {
      expect(interpretAction('confirm', orientation)).toEqual({ type: 'activate' });
      expect(interpretAction('start', orientation)).toEqual({ type: 'activate' });
      expect(interpretAction('back', orientation)).toEqual({ type: 'back' });
    }
  });
});

describe('stepFocus', () => {
  const all = [true, true, true];

  it('moves to the neighbour', () => {
    expect(stepFocus(all, 0, 1, true)).toBe(1);
    expect(stepFocus(all, 2, -1, true)).toBe(1);
  });

  it('wraps around the ends when asked to', () => {
    expect(stepFocus(all, 2, 1, true)).toBe(0);
    expect(stepFocus(all, 0, -1, true)).toBe(2);
  });

  it('stops at the ends without wrapping', () => {
    expect(stepFocus(all, 2, 1, false)).toBe(2);
    expect(stepFocus(all, 0, -1, false)).toBe(0);
  });

  it('skips disabled items', () => {
    expect(stepFocus([true, false, false, true], 0, 1, false)).toBe(3);
    expect(stepFocus([true, false, true], 2, -1, true)).toBe(0);
    expect(stepFocus([true, false, true], 2, 1, true)).toBe(0);
  });

  it('stays put when no other item is enabled', () => {
    expect(stepFocus([false, true, false], 1, 1, true)).toBe(1);
    expect(stepFocus([false, true, false], 1, -1, false)).toBe(1);
    expect(stepFocus([true], 0, 1, true)).toBe(0);
  });

  it('does not land on a disabled item past the end of a non-wrapping list', () => {
    expect(stepFocus([true, true, false], 1, 1, false)).toBe(1);
  });
});

describe('settleFocus', () => {
  it('keeps the preferred item when it is enabled', () => {
    expect(settleFocus([true, true, true], 1)).toBe(1);
  });

  it('takes the closest enabled item, the later one on a tie', () => {
    expect(settleFocus([true, false, true], 1)).toBe(2);
    expect(settleFocus([true, false, false], 2)).toBe(0);
    expect(settleFocus([false, false, true, true], 0)).toBe(2);
  });

  it('clamps a preferred index outside the list', () => {
    expect(settleFocus([true, true], 9)).toBe(1);
    expect(settleFocus([true, true], -3)).toBe(0);
  });

  it('returns -1 when nothing can take the focus', () => {
    expect(settleFocus([], 0)).toBe(-1);
    expect(settleFocus([false, false], 0)).toBe(-1);
  });
});
