/**
 * Focus navigation shared by every menu: which item the cursor lands on and what
 * a navigation action means for a list of controls. Pure - the DOM side lives in
 * ui/focusGroup.ts.
 */
import type { MenuAction } from '../contracts';

export type FocusOrientation = 'vertical' | 'horizontal';

export type FocusIntent =
  /** Move the cursor to the previous (-1) or next (+1) control. */
  | { type: 'move'; delta: -1 | 1 }
  /** Change the value of the focused control. */
  | { type: 'adjust'; delta: -1 | 1 }
  | { type: 'activate' }
  | { type: 'back' }
  /** Nothing to do that way (up / down in a row of buttons side by side). */
  | { type: 'none' };

/**
 * What an action means in a list of controls. The cursor only ever moves the way
 * the player pressed: a vertical list moves with up / down and adjusts values
 * with left / right; a horizontal row of buttons moves with left / right and has
 * nothing above or below.
 */
export function interpretAction(action: MenuAction, orientation: FocusOrientation): FocusIntent {
  switch (action) {
    case 'up':
      return orientation === 'vertical' ? { type: 'move', delta: -1 } : { type: 'none' };
    case 'down':
      return orientation === 'vertical' ? { type: 'move', delta: 1 } : { type: 'none' };
    case 'left':
      return orientation === 'vertical' ? { type: 'adjust', delta: -1 } : { type: 'move', delta: -1 };
    case 'right':
      return orientation === 'vertical' ? { type: 'adjust', delta: 1 } : { type: 'move', delta: 1 };
    case 'confirm':
    case 'start':
      return { type: 'activate' };
    case 'back':
      return { type: 'back' };
  }
}

/**
 * The enabled item reached from `from` going one way; disabled items are
 * skipped. Returns `from` when there is nowhere to go.
 */
export function stepFocus(enabled: readonly boolean[], from: number, delta: -1 | 1, wrap: boolean): number {
  const count = enabled.length;
  for (let offset = 1; offset <= count; offset++) {
    let index = from + delta * offset;
    if (wrap) index = ((index % count) + count) % count;
    else if (index < 0 || index >= count) return from;
    if (index === from) return from;
    if (enabled[index]) return index;
  }
  return from;
}

/**
 * Where the cursor goes when a list appears or its items change: `preferred`
 * when it is enabled, otherwise the closest enabled item (the later one on a
 * tie), or -1 when nothing can take the focus.
 */
export function settleFocus(enabled: readonly boolean[], preferred: number): number {
  const count = enabled.length;
  if (count === 0) return -1;
  const start = Math.min(count - 1, Math.max(0, preferred));
  for (let distance = 0; distance < count; distance++) {
    const after = start + distance;
    if (after < count && enabled[after]) return after;
    const before = start - distance;
    if (before >= 0 && enabled[before]) return before;
  }
  return -1;
}
