import { describe, expect, it } from 'vitest';
import { HeldDirections } from '../../src/input/directions';
import { DIR } from '../../src/sim/types';

describe('held directions', () => {
  it('points nowhere until a control is pressed', () => {
    const held = new HeldDirections<string>();
    expect(held.isEmpty).toBe(true);
    expect(held.move()).toBeNull();
    expect(held.alt()).toBeNull();
  });

  it('moves with the most recent control and offers the most recent one on the other axis as alt', () => {
    const held = new HeldDirections<string>();
    held.press('up', DIR.Up);
    expect([held.move(), held.alt()]).toEqual([DIR.Up, null]);
    held.press('down', DIR.Down);
    expect([held.move(), held.alt()]).toEqual([DIR.Down, null]);
    held.press('left', DIR.Left);
    expect([held.move(), held.alt()]).toEqual([DIR.Left, DIR.Down]);
    held.press('right', DIR.Right);
    expect([held.move(), held.alt()]).toEqual([DIR.Right, DIR.Down]);
    held.release('down');
    expect([held.move(), held.alt()]).toEqual([DIR.Right, DIR.Up]);
    held.release('right');
    expect([held.move(), held.alt()]).toEqual([DIR.Left, DIR.Up]);
    expect(held.isEmpty).toBe(false);
  });

  it('counts every control of a direction on its own', () => {
    const held = new HeldDirections<string>();
    held.press('five', DIR.Down);
    held.press('two', DIR.Down);
    held.release('five');
    expect(held.move()).toBe(DIR.Down);
    held.release('two');
    expect(held.move()).toBeNull();
    expect(held.isEmpty).toBe(true);
  });

  it('makes a control that is pressed again the most recent one, without counting it twice', () => {
    const held = new HeldDirections<string>();
    held.press('right', DIR.Right);
    held.press('up', DIR.Up);
    held.press('right', DIR.Right);
    expect([held.move(), held.alt()]).toEqual([DIR.Right, DIR.Up]);
    held.release('right');
    expect([held.move(), held.alt()]).toEqual([DIR.Up, null]);
  });

  it('shrugs off the release of a control that is not held', () => {
    const held = new HeldDirections<string>();
    held.press('up', DIR.Up);
    held.release('left');
    expect(held.move()).toBe(DIR.Up);
  });

  it('forgets everything on clear()', () => {
    const held = new HeldDirections<string>();
    held.press('up', DIR.Up);
    held.press('left', DIR.Left);
    held.clear();
    expect(held.isEmpty).toBe(true);
    expect(held.move()).toBeNull();
    expect(held.alt()).toBeNull();
  });
});
