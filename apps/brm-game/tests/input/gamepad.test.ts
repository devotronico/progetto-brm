import { describe, expect, it } from 'vitest';
import { GAMEPAD_DEVICES, KEYBOARD_DEVICES, type DeviceId } from '../../src/contracts';
import type { RumbleEffect } from '../../src/input';
import {
  AXIS_SWITCH_RATIO,
  DIAGONAL_ENGAGE_RATIO,
  DIAGONAL_RELEASE_RATIO,
  HAT_REST_BEYOND,
  isHatRest,
  readHat,
  readStick,
  STICK_CENTRED,
  STICK_DEAD_ZONE,
  STICK_RELEASE_ZONE,
} from '../../src/input/gamepad';
import { DIR } from '../../src/sim/types';
import {
  createHarness,
  fakePad,
  genericPad,
  HAT,
  NO_INPUT,
  PAD,
  setButton,
  setStick,
  type FakePad,
  type Harness,
} from './harness';

/** A manager with one pad in slot 0 that it already knows about. */
function withPad(pad: FakePad = fakePad()): { h: Harness; pad: FakePad } {
  const h = createHarness({ pads: [pad] });
  return { h, pad };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('gamepad: reading a stick', () => {
  it('has a dead zone of about 0.35, and lets go a little further in', () => {
    expect(STICK_DEAD_ZONE).toBeCloseTo(0.35, 1);
    expect(STICK_RELEASE_ZONE).toBeLessThan(STICK_DEAD_ZONE);
    expect(STICK_RELEASE_ZONE).toBeGreaterThan(STICK_DEAD_ZONE / 2);
  });

  it('is centred anywhere inside the dead zone', () => {
    const reach = STICK_DEAD_ZONE - 0.01;
    for (let degrees = 0; degrees < 360; degrees += 15) {
      const angle = (degrees * Math.PI) / 180;
      expect(readStick(reach * Math.cos(angle), reach * Math.sin(angle), STICK_CENTRED)).toBe(STICK_CENTRED);
    }
  });

  it('points along the stronger axis outside it (y grows downwards)', () => {
    const reach = STICK_DEAD_ZONE + 0.01;
    expect(readStick(reach, 0, STICK_CENTRED)).toEqual({ primary: DIR.Right, secondary: null });
    expect(readStick(-reach, 0, STICK_CENTRED)).toEqual({ primary: DIR.Left, secondary: null });
    expect(readStick(0, reach, STICK_CENTRED)).toEqual({ primary: DIR.Down, secondary: null });
    expect(readStick(0, -reach, STICK_CENTRED)).toEqual({ primary: DIR.Up, secondary: null });
    expect(readStick(0.9, 0.2, STICK_CENTRED).primary).toBe(DIR.Right);
    expect(readStick(-0.2, 0.9, STICK_CENTRED).primary).toBe(DIR.Down);
    expect(readStick(0.2, -0.9, STICK_CENTRED).primary).toBe(DIR.Up);
    expect(readStick(-0.9, -0.2, STICK_CENTRED).primary).toBe(DIR.Left);
  });

  it('holds a direction until the stick is back inside the release zone', () => {
    const right = readStick(1, 0, STICK_CENTRED);
    const between = (STICK_DEAD_ZONE + STICK_RELEASE_ZONE) / 2;
    expect(readStick(between, 0, right).primary).toBe(DIR.Right);
    expect(readStick(between, 0, STICK_CENTRED).primary).toBeNull();
    expect(readStick(STICK_RELEASE_ZONE - 0.01, 0, right)).toBe(STICK_CENTRED);
  });

  it('lets the other axis take over only once it clearly dominates', () => {
    const almost = AXIS_SWITCH_RATIO - 0.05;
    const beyond = AXIS_SWITCH_RATIO + 0.05;
    expect(AXIS_SWITCH_RATIO).toBeGreaterThan(1);

    const right = readStick(1, 0, STICK_CENTRED);
    expect(readStick(0.6, 0.6 * almost, right).primary).toBe(DIR.Right);
    expect(readStick(0.6, 0.6 * beyond, right).primary).toBe(DIR.Down);
    expect(readStick(0.6, -0.6 * beyond, right).primary).toBe(DIR.Up);

    const down = readStick(0, 1, STICK_CENTRED);
    expect(readStick(0.6 * almost, 0.6, down).primary).toBe(DIR.Down);
    expect(readStick(0.6 * beyond, 0.6, down).primary).toBe(DIR.Right);
    expect(readStick(-0.6 * beyond, 0.6, down).primary).toBe(DIR.Left);

    // From rest there is nothing to hold on to: the stronger axis wins outright.
    expect(readStick(0.6, 0.6 * almost, STICK_CENTRED).primary).toBe(DIR.Down);
  });

  it('follows the stick across the centre line of its own axis at once', () => {
    const right = readStick(1, 0, STICK_CENTRED);
    expect(readStick(-1, 0, right).primary).toBe(DIR.Left);
    const up = readStick(0, -1, STICK_CENTRED);
    expect(readStick(0, 1, up).primary).toBe(DIR.Down);
  });

  it('reports the weaker axis as secondary while the stick is clearly diagonal', () => {
    expect(DIAGONAL_RELEASE_RATIO).toBeLessThan(DIAGONAL_ENGAGE_RATIO);
    const below = DIAGONAL_RELEASE_RATIO - 0.05;
    const between = (DIAGONAL_ENGAGE_RATIO + DIAGONAL_RELEASE_RATIO) / 2;
    const above = DIAGONAL_ENGAGE_RATIO + 0.05;

    const straight = readStick(0.8, 0.8 * between, STICK_CENTRED);
    expect(straight).toEqual({ primary: DIR.Right, secondary: null });
    const diagonal = readStick(0.8, 0.8 * above, straight);
    expect(diagonal).toEqual({ primary: DIR.Right, secondary: DIR.Down });
    expect(readStick(0.8, 0.8 * between, diagonal)).toEqual({ primary: DIR.Right, secondary: DIR.Down });
    expect(readStick(0.8, 0.8 * below, diagonal)).toEqual({ primary: DIR.Right, secondary: null });
    expect(readStick(0.8, -0.8 * above, diagonal)).toEqual({ primary: DIR.Right, secondary: DIR.Up });
    expect(readStick(-0.8 * above, -0.8, STICK_CENTRED)).toEqual({ primary: DIR.Up, secondary: DIR.Left });
  });

  it('offers the weaker axis from about 27 degrees off the main one, and until it is back within about 20', () => {
    const at = (degrees: number, previous = STICK_CENTRED) => {
      const angle = (degrees * Math.PI) / 180;
      return readStick(Math.cos(angle), Math.sin(angle), previous);
    };
    expect(at(24)).toEqual({ primary: DIR.Right, secondary: null });
    const diagonal = at(30);
    expect(diagonal).toEqual({ primary: DIR.Right, secondary: DIR.Down });
    expect(at(22, diagonal)).toBe(diagonal);
    expect(at(17, diagonal)).toEqual({ primary: DIR.Right, secondary: null });
  });

  it('reads an axis that is not a number as a centred stick', () => {
    const right = readStick(1, 0, STICK_CENTRED);
    expect(readStick(Number.NaN, 0.9, STICK_CENTRED)).toBe(STICK_CENTRED);
    expect(readStick(0.9, Number.NaN, right)).toBe(STICK_CENTRED);
  });
});

describe('gamepad: stick', () => {
  it('stands still inside the dead zone', () => {
    const { h, pad } = withPad();
    for (const [x, y] of [
      [0.3, 0],
      [-0.3, 0],
      [0, 0.3],
      [0, -0.3],
      [0.24, 0.24],
      [-0.24, 0.24],
    ] as const) {
      setStick(pad, x, y);
      h.frame(16);
      expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    }
    expect(h.menu).toEqual([]);
  });

  it.each([
    [0.4, 0, DIR.Right, 'right'],
    [-0.4, 0, DIR.Left, 'left'],
    [0, 0.4, DIR.Down, 'down'],
    [0, -0.4, DIR.Up, 'up'],
    [1, 0.2, DIR.Right, 'right'],
    [-0.2, -1, DIR.Up, 'up'],
  ] as const)('reads the stick at (%f, %f) as direction %i', (x, y, dir, action) => {
    const { h, pad } = withPad();
    setStick(pad, x, y);
    h.frame();
    expect(h.input.sample('pad0')).toEqual({ move: dir, alt: null, bomb: false });
    expect(h.menu).toEqual([`${action}@pad0`]);
    setStick(pad, 0, 0);
    h.frame();
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
  });

  it('keeps reporting what was read by the latest poll', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.9, 0);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    h.frame();
    setStick(pad, 0, 0);
    expect(h.input.sample('pad0').move).toBe(DIR.Right);
    expect(h.input.sample('pad0').move).toBe(DIR.Right);
    h.frame();
    expect(h.input.sample('pad0').move).toBeNull();
  });

  it('does not stutter when the stick rests on the edge of the dead zone', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.4, 0);
    h.frame(16);
    for (const x of [0.3, 0.36, 0.31, 0.37, 0.3]) {
      setStick(pad, x, 0);
      h.frame(16);
      expect(h.input.sample('pad0').move).toBe(DIR.Right);
    }
    expect(h.takeMenu()).toEqual(['right@pad0']);

    setStick(pad, 0.2, 0);
    h.frame(16);
    expect(h.input.sample('pad0').move).toBeNull();
    // Having let go, it has to leave the dead zone again.
    setStick(pad, 0.3, 0);
    h.frame(16);
    expect(h.input.sample('pad0').move).toBeNull();
    expect(h.takeMenu()).toEqual([]);
  });

  it('sticks to its axis around the diagonal instead of flickering', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.72, 0.7);
    h.frame(16);
    for (const [x, y] of [
      [0.69, 0.71],
      [0.71, 0.69],
      [0.66, 0.74],
      [0.74, 0.66],
      [0.7, 0.7],
    ] as const) {
      setStick(pad, x, y);
      h.frame(16);
      expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: DIR.Down, bomb: false });
    }
    expect(h.menu).toEqual(['right@pad0']);
  });

  it('turns once the other axis clearly dominates, and offers the old one as alt', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.9, 0.1);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: null, bomb: false });
    setStick(pad, 0.5, 0.8);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Down, alt: DIR.Right, bomb: false });
    setStick(pad, 0.1, 0.9);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Down, alt: null, bomb: false });
    setStick(pad, -0.8, 0.5);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Left, alt: DIR.Down, bomb: false });
    expect(h.menu).toEqual(['right@pad0', 'down@pad0', 'left@pad0']);
  });

  it('offers the weaker axis as alt only while the stick is clearly diagonal, without it being a press', () => {
    const { h, pad } = withPad();
    const alts = [];
    for (const y of [0.3, 0.5, 0.4, 0.3, -0.5]) {
      setStick(pad, 0.9, y);
      h.frame(16);
      const sample = h.input.sample('pad0');
      expect(sample.move).toBe(DIR.Right);
      alts.push(sample.alt);
    }
    expect(alts).toEqual([null, DIR.Down, DIR.Down, null, DIR.Up]);
    expect(h.menu).toEqual(['right@pad0']);
  });

  it('takes a flick to the opposite side as a new press', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.9, 0);
    h.frame(16);
    setStick(pad, -0.9, 0);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Left, alt: null, bomb: false });
    expect(h.menu).toEqual(['right@pad0', 'left@pad0']);
  });

  it('reads a stick that reports nonsense as centred', () => {
    const { h, pad } = withPad();
    setStick(pad, Number.NaN, Number.NaN);
    h.frame();
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    setStick(pad, 0.9, Number.NaN);
    h.frame();
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
  });

  it('only looks at the left stick', () => {
    const { h, pad } = withPad();
    pad.axes[2] = 1;
    pad.axes[3] = -1;
    h.frame();
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
  });
});

describe('gamepad: d-pad', () => {
  it.each([
    [PAD.Up, DIR.Up, 'up'],
    [PAD.Down, DIR.Down, 'down'],
    [PAD.Left, DIR.Left, 'left'],
    [PAD.Right, DIR.Right, 'right'],
  ] as const)('button %i moves in direction %i', (button, dir, action) => {
    const { h, pad } = withPad();
    setButton(pad, button, true);
    h.frame();
    expect(h.input.sample('pad0')).toEqual({ move: dir, alt: null, bomb: false });
    expect(h.menu).toEqual([`${action}@pad0`]);
    setButton(pad, button, false);
    h.frame();
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
  });

  it('lets the most recent direction win, offers the other axis as alt and falls back on release', () => {
    const { h, pad } = withPad();
    setButton(pad, PAD.Right, true);
    h.frame(16);
    setButton(pad, PAD.Up, true);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Up, alt: DIR.Right, bomb: false });
    setButton(pad, PAD.Up, false);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: null, bomb: false });
    setButton(pad, PAD.Left, true);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Left, alt: null, bomb: false });
    setButton(pad, PAD.Left, false);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: null, bomb: false });
    expect(h.menu).toEqual(['right@pad0', 'up@pad0', 'left@pad0']);
  });

  it('wins over the stick while it is held', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.9, 0);
    h.frame(16);
    setButton(pad, PAD.Up, true);
    h.frame(16);
    expect(h.input.sample('pad0').move).toBe(DIR.Up);
    setStick(pad, 0, 0.9);
    h.frame(16);
    expect(h.input.sample('pad0').move).toBe(DIR.Up);
    setButton(pad, PAD.Up, false);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Down, alt: null, bomb: false });
    expect(h.menu).toEqual(['right@pad0', 'up@pad0', 'down@pad0']);
  });
});

describe('gamepad: buttons', () => {
  it.each([PAD.A, PAD.X])('places a charge with button %i, once per press', (button) => {
    const { h, pad } = withPad();
    setButton(pad, button, true);
    const bombs = [];
    for (let i = 0; i < 4; i++) {
      h.frame(16);
      bombs.push(h.input.sample('pad0').bomb);
    }
    expect(bombs).toEqual([true, false, false, false]);

    setButton(pad, button, false);
    h.frame(16);
    expect(h.input.sample('pad0').bomb).toBe(false);
    setButton(pad, button, true);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: null, alt: null, bomb: true });
  });

  it('still reports a press that was released again before the next sample', () => {
    const { h, pad } = withPad();
    setButton(pad, PAD.A, true);
    h.frame(16);
    setButton(pad, PAD.A, false);
    h.frame(16);
    expect(h.input.sample('pad0').bomb).toBe(true);
    expect(h.input.sample('pad0').bomb).toBe(false);
  });

  it('confirms with A, goes back with B and pauses with Start; X only places charges', () => {
    const { h, pad } = withPad();
    const bombs = [];
    for (const button of [PAD.A, PAD.X, PAD.B, PAD.Start]) {
      setButton(pad, button, true);
      h.frame(16);
      bombs.push(h.input.sample('pad0').bomb);
      setButton(pad, button, false);
      h.frame(16);
    }
    expect(h.menu).toEqual(['confirm@pad0', 'back@pad0', 'start@pad0']);
    expect(bombs).toEqual([true, true, false, false]);
  });

  it('does not repeat them while they are held', () => {
    const { h, pad } = withPad();
    for (const button of [PAD.A, PAD.B, PAD.Start]) setButton(pad, button, true);
    h.frame(16);
    h.frame(1000);
    h.frame(1000);
    expect(h.menu).toEqual(['confirm@pad0', 'back@pad0', 'start@pad0']);
  });

  it('gives the other buttons no meaning in play or in menus', () => {
    const { h, pad } = withPad();
    for (const button of [PAD.Y, PAD.LB, PAD.RB, PAD.LT, PAD.RT, PAD.L3, PAD.R3, PAD.Home])
      setButton(pad, button, true);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
  });

  it('goes back with Select as well as with B, as on a pad without the standard mapping', () => {
    const { h, pad } = withPad();
    setButton(pad, PAD.Back, true);
    h.frame(16);
    expect(h.menu).toEqual(['back@pad0']);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
  });

  describe('on a Nintendo pad, read by its letters (browsers map its buttons by position)', () => {
    const NINTENDO_IDS = ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', '057e-2009-Pro Controller'];
    // By position: B is the bottom button (0), A the right one (1), Y the left one (2), X the top one (3).
    const SWITCH = { B: 0, A: 1, Y: 2, X: 3, Minus: 8, Plus: 9 } as const;

    it.each(NINTENDO_IDS)(
      'confirms with A, lays charges with Y too, goes back with B and −, pauses with + (%s)',
      (id) => {
        const { h, pad } = withPad({ ...fakePad(), id });
        const bombs = [];
        for (const button of [SWITCH.A, SWITCH.Y, SWITCH.B, SWITCH.Minus, SWITCH.Plus, SWITCH.X]) {
          setButton(pad, button, true);
          h.frame(16);
          bombs.push(h.input.sample('pad0').bomb);
          setButton(pad, button, false);
          h.frame(16);
        }
        expect(h.menu).toEqual(['confirm@pad0', 'back@pad0', 'back@pad0', 'start@pad0']);
        expect(bombs).toEqual([true, true, false, false, false, false]);
        // Y lays charges only and X does nothing: both count as "any key", as X and Y do on an Xbox pad.
        expect(h.others).toEqual(['pad0', 'pad0']);
        expect(h.input.getDevice('pad0').bombHint).toBe('A / ✕');
      },
    );

    it('keeps the standard reading for the pads of other makers', () => {
      const { h, pad } = withPad({
        ...fakePad(),
        id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      });
      setButton(pad, PAD.A, true);
      h.frame(16);
      expect(h.menu).toEqual(['confirm@pad0']);
    });

    it('reads a Nintendo pad without the standard mapping like any generic pad', () => {
      const { h, pad } = withPad({ ...fakePad(''), id: '057e-2009-Pro Controller' });
      for (const button of [0, 1]) setButton(pad, button, true);
      h.frame(16);
      expect(h.menu).toEqual(['confirm@pad0']);
    });
  });

  it('lays a single charge and confirms once when A and X go down on the same frame', () => {
    const { h, pad } = withPad();
    setButton(pad, PAD.A, true);
    setButton(pad, PAD.X, true);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: null, alt: null, bomb: true });
    expect(h.input.sample('pad0').bomb).toBe(false);
    expect(h.menu).toEqual(['confirm@pad0']);
  });

  it('keeps the pads apart: navigator.getGamepads() index 0-3 is pad0-pad3, further pads are ignored', () => {
    const pads = [fakePad(), fakePad(), fakePad(), fakePad(), fakePad()];
    const h = createHarness({ pads });
    setButton(pads[2]!, PAD.A, true);
    setStick(pads[3]!, -1, 0);
    setButton(pads[4]!, PAD.A, true);
    setButton(pads[4]!, PAD.Start, true);
    h.frame();
    expect(h.menu).toEqual(['confirm@pad2', 'left@pad3']);
    expect(GAMEPAD_DEVICES.map((id) => h.input.sample(id))).toEqual([
      NO_INPUT,
      NO_INPUT,
      { move: null, alt: null, bomb: true },
      { move: DIR.Left, alt: null, bomb: false },
    ]);
    for (const id of KEYBOARD_DEVICES) expect(h.input.sample(id)).toEqual(NO_INPUT);
    expect(h.input.listDevices().map((info) => info.id)).toEqual([...KEYBOARD_DEVICES, ...GAMEPAD_DEVICES]);
  });
});

describe('gamepad: without the standard mapping', () => {
  it('moves with axes 0 and 1 and acts with button 0', () => {
    const { h, pad } = withPad(fakePad(''));
    setStick(pad, -0.9, 0);
    setButton(pad, 0, true);
    h.frame();
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Left, alt: null, bomb: true });
    expect(h.menu).toEqual(['confirm@pad0', 'left@pad0']);
  });

  it.each([0, 1, 2, 3])('lays a charge and confirms with face button %i: whichever one the player tries', (button) => {
    const { h, pad } = withPad(fakePad(''));
    setButton(pad, button, true);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: null, alt: null, bomb: true });
    expect(h.menu).toEqual(['confirm@pad0']);
    h.frame(16);
    expect(h.input.sample('pad0').bomb).toBe(false);
  });

  it('counts the face buttons hit on the same frame as one press', () => {
    const { h, pad } = withPad(fakePad(''));
    for (const button of [0, 1, 2, 3]) setButton(pad, button, true);
    h.frame(16);
    expect(h.input.sample('pad0').bomb).toBe(true);
    expect(h.input.sample('pad0').bomb).toBe(false);
    expect(h.menu).toEqual(['confirm@pad0']);
  });

  it('goes back with Select (index 8) and pauses with Start (index 9)', () => {
    const { h, pad } = withPad(fakePad(''));
    for (const button of [8, 9]) {
      setButton(pad, button, true);
      h.frame(16);
      setButton(pad, button, false);
      h.frame(16);
    }
    expect(h.menu).toEqual(['back@pad0', 'start@pad0']);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
  });

  it('gives its other buttons no meaning', () => {
    const { h, pad } = withPad(fakePad(''));
    for (const button of [4, 5, 6, 7, 10, 11, 16]) setButton(pad, button, true);
    h.frame();
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
  });

  it('does not take buttons 12-15 for a d-pad: nobody knows what they are', () => {
    const { h, pad } = withPad(fakePad(''));
    for (const button of [12, 13, 14, 15]) setButton(pad, button, true);
    h.frame();
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
  });

  it('reads a stick with an axis stuck at infinity, as broken drivers report, as centred', () => {
    for (const mapping of ['', 'standard']) {
      const { h, pad } = withPad(fakePad(mapping));
      setStick(pad, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY);
      h.frame(16);
      expect(h.input.sample('pad0')).toEqual(NO_INPUT);
      setStick(pad, Number.POSITIVE_INFINITY, 0);
      h.frame(16);
      expect(h.input.sample('pad0')).toEqual(NO_INPUT);
      setStick(pad, 0, Number.NEGATIVE_INFINITY);
      h.frame(16);
      expect(h.input.sample('pad0')).toEqual(NO_INPUT);
      expect(h.menu).toEqual([]);
    }
  });
});

describe('gamepad: a pad that numbers its buttons in the Android order (8BitDo, GameSir … in D-input mode)', () => {
  const eightBitDo = (id: string): FakePad => ({ ...fakePad(''), id });
  const CHROMIUM_ID = '8BitDo SN30 Pro (Vendor: 2dc8 Product: 6101)';

  it.each([
    'GameSir-G7 Pro (Vendor: 3537 Product: 1022)',
    '1949-0402-Ipega PG9023',
    // Safari leaves out the leading zeros: 05ac:022d, a GameSir G4 over Bluetooth.
    '5ac-22d-GameSir G4',
    '8BitDo SN30 (Vendor: 1235 Product: ab20)',
  ])('recognises it by vendor and product: %s', (id) => {
    const { h, pad } = withPad(eightBitDo(id));
    for (const button of [4, 10, 11, 9]) {
      setButton(pad, button, true);
      h.frame(16);
      setButton(pad, button, false);
      h.frame(16);
    }
    // Y (4) confirms, Select (10) goes back, Start (11) pauses; R2 (9) is just a button.
    expect(h.menu).toEqual(['confirm@pad0', 'back@pad0', 'start@pad0']);
    expect(h.others).toEqual(['pad0']);
    expect(h.input.getDevice('pad0').bombHint).toBe('A / B / X / Y');
  });

  it('reads another pad of the same maker, numbered the usual way, as a generic pad', () => {
    // ShanWan 2563:0523 numbers its buttons like a PlayStation pad, unlike its Bluetooth 2563:0527.
    const { h, pad } = withPad(eightBitDo('2563-0523-ShanWan PS3/PC Gamepad'));
    setButton(pad, 9, true);
    h.frame(16);
    expect(h.menu).toEqual(['start@pad0']);
    expect(h.input.getDevice('pad0').bombHint).toBe('Pulsanti 1–4');
  });

  it.each([0, 1, 3, 4])('lays a charge and confirms with face button %i', (button) => {
    const { h, pad } = withPad(eightBitDo(CHROMIUM_ID));
    setButton(pad, button, true);
    h.frame(16);
    expect(h.input.sample('pad0').bomb).toBe(true);
    expect(h.menu).toEqual(['confirm@pad0']);
    expect(h.others).toEqual([]);
  });

  it('goes back with Select (index 10) and pauses with Start (index 11), as Firefox names it too', () => {
    for (const id of [CHROMIUM_ID, '2dc8-6101-8BitDo SN30 Pro']) {
      const { h, pad } = withPad(eightBitDo(id));
      for (const button of [10, 11]) {
        setButton(pad, button, true);
        h.frame(16);
        setButton(pad, button, false);
        h.frame(16);
      }
      expect(h.menu).toEqual(['back@pad0', 'start@pad0']);
    }
  });

  it('leaves the gaps of its numbering, and buttons 8 and 9, to "any key"', () => {
    const { h, pad } = withPad(eightBitDo(CHROMIUM_ID));
    for (const button of [2, 8, 9]) {
      setButton(pad, button, true);
      h.frame(16);
      setButton(pad, button, false);
      h.frame(16);
    }
    expect(h.menu).toEqual([]);
    expect(h.others).toEqual(['pad0', 'pad0', 'pad0']);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
  });

  it('is not taken for an 8BitDo by a product number that happens to read 2dc8', () => {
    const { h, pad } = withPad(eightBitDo('Generic joypad (Vendor: 0079 Product: 2dc8)'));
    setButton(pad, 9, true);
    h.frame(16);
    expect(h.menu).toEqual(['start@pad0']);
  });

  it('copes with a pad that has hardly any buttons or axes', () => {
    const small: FakePad = { connected: true, mapping: '', axes: [0, 1], buttons: [{ pressed: true }] };
    const bare: FakePad = { connected: true, mapping: '', axes: [], buttons: [] };
    const h = createHarness({ pads: [small, bare] });
    expect(() => h.frame()).not.toThrow();
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Down, alt: null, bomb: true });
    expect(h.input.sample('pad1')).toEqual(NO_INPUT);
    expect(h.menu).toEqual(['confirm@pad0', 'down@pad0']);
  });
});

describe('gamepad: reading a hat switch', () => {
  it('reads the eight positions clockwise from up', () => {
    expect(
      [HAT.up, HAT.upRight, HAT.right, HAT.downRight, HAT.down, HAT.downLeft, HAT.left, HAT.upLeft].map(readHat),
    ).toEqual([
      [DIR.Up],
      [DIR.Up, DIR.Right],
      [DIR.Right],
      [DIR.Right, DIR.Down],
      [DIR.Down],
      [DIR.Down, DIR.Left],
      [DIR.Left],
      [DIR.Left, DIR.Up],
    ]);
  });

  it('reads nothing at rest, between two positions or from nonsense', () => {
    for (const value of [
      HAT.rest,
      23 / 7,
      -9 / 7,
      (HAT.up + HAT.upRight) / 2,
      0,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      expect(readHat(value)).toEqual([]);
    }
  });

  it('tells a resting hat from any ordinary axis', () => {
    expect(HAT_REST_BEYOND).toBeGreaterThan(1);
    expect(HAT_REST_BEYOND).toBeLessThan(HAT.rest);
  });

  it('knows the resting values of a hat: out of range, on its grid of sevenths', () => {
    // 1227133512.43 is a hat numbered from 1 as Chromium reads it on Windows: -1 + 2 * (2^32 - 1) / 7.
    for (const value of [9 / 7, 23 / 7, -9 / 7, 29 / 7, -1 + (2 * (2 ** 32 - 1)) / 7])
      expect(isHatRest(value)).toBe(true);
  });

  it('takes no overshoot of an ordinary axis, and no nonsense, for a resting hat', () => {
    for (const value of [
      1.06,
      -1.06,
      1.1,
      -1.15,
      1.5,
      2,
      1,
      -1,
      0,
      HAT.left,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      expect(isHatRest(value)).toBe(false);
    }
  });
});

describe('gamepad: the hat switch of a pad without the standard mapping', () => {
  /** A generic pad whose hat the manager has already seen at rest. */
  function withHat(): { h: Harness; pad: FakePad } {
    const pad = genericPad();
    const h = createHarness({ pads: [pad] });
    h.frame(16);
    return { h, pad };
  }

  it.each([
    [HAT.up, DIR.Up, 'up'],
    [HAT.right, DIR.Right, 'right'],
    [HAT.down, DIR.Down, 'down'],
    [HAT.left, DIR.Left, 'left'],
  ] as const)('moves with the hat at %f like with a d-pad', (value, dir, action) => {
    const { h, pad } = withHat();
    pad.axes[9] = value;
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: dir, alt: null, bomb: false });
    expect(h.menu).toEqual([`${action}@pad0`]);
    pad.axes[9] = HAT.rest;
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
  });

  it('reads a diagonal as two directions, the newer one in charge, like two d-pad buttons', () => {
    const { h, pad } = withHat();
    pad.axes[9] = HAT.up;
    h.frame(16);
    pad.axes[9] = HAT.upRight;
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: DIR.Up, bomb: false });
    pad.axes[9] = HAT.right;
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: null, bomb: false });
    pad.axes[9] = HAT.downRight;
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Down, alt: DIR.Right, bomb: false });
    expect(h.menu).toEqual(['up@pad0', 'right@pad0', 'down@pad0']);
  });

  it('repeats in menus while it is held, like a d-pad', () => {
    const { h, pad } = withHat();
    pad.axes[9] = HAT.down;
    h.frame(16);
    h.frame(400);
    expect(h.menu).toEqual(['down@pad0', 'down@pad0']);
  });

  it('wins over the stick while it is held', () => {
    const { h, pad } = withHat();
    setStick(pad, 0.9, 0);
    h.frame(16);
    pad.axes[9] = HAT.up;
    h.frame(16);
    expect(h.input.sample('pad0').move).toBe(DIR.Up);
    pad.axes[9] = HAT.rest;
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: null, bomb: false });
  });

  it('recognises a hat by its resting value wherever it is, and whichever resting value it has', () => {
    for (const rest of [9 / 7, 23 / 7, -9 / 7]) {
      const pad = genericPad();
      pad.axes = [0, 0, rest];
      const h = createHarness({ pads: [pad] });
      h.frame(16);
      pad.axes[2] = HAT.left;
      h.frame(16);
      expect(h.input.sample('pad0').move).toBe(DIR.Left);
    }
  });

  it('takes no axis for a hat before it has seen it at rest: an ordinary axis is no hat', () => {
    const pad = genericPad();
    pad.axes[9] = HAT.downLeft;
    pad.axes[5] = 3 / 7;
    const h = createHarness({ pads: [pad] });
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
    // Once let go, axis 9 shows its resting value: from then on it is a hat. Axis 5 never does.
    pad.axes[9] = HAT.rest;
    h.frame(16);
    pad.axes[9] = HAT.downLeft;
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Left, alt: DIR.Down, bomb: false });
  });

  it('does not take a trigger that overshoots its range once for a hat: it would hold Up for good', () => {
    const pad = genericPad();
    pad.axes[2] = -1;
    const h = createHarness({ pads: [pad] });
    h.frame(16);
    pad.axes[2] = -1.06;
    h.frame(16);
    pad.axes[2] = -1;
    h.frame(16);
    h.frame(1000);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
  });

  it('keeps reading a stick that overshoots the edge as a stick', () => {
    const pad = genericPad();
    const h = createHarness({ pads: [pad] });
    setStick(pad, 1.06, 0);
    h.frame(16);
    setStick(pad, 0, 0);
    h.frame(16);
    setStick(pad, 0.9, 0);
    h.frame(16);
    expect(h.input.sample('pad0').move).toBe(DIR.Right);
    setStick(pad, -1, 0);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Left, alt: null, bomb: false });
    expect(h.menu).toEqual(['right@pad0', 'right@pad0', 'left@pad0']);
  });

  it('lets go of an axis taken for a hat once it reads what no hat reads', () => {
    const pad = genericPad();
    pad.axes = [0, 0, 9 / 7];
    const h = createHarness({ pads: [pad] });
    h.frame(16);
    // In range but off the grid: a trigger after all, whose resting -1 must not read as Up.
    pad.axes[2] = 0.5;
    h.frame(16);
    pad.axes[2] = -1;
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.menu).toEqual([]);
  });

  it('keeps a hat that reads 0 now and then, as before its first report', () => {
    const { h, pad } = withHat();
    pad.axes[9] = 0;
    h.frame(16);
    pad.axes[9] = HAT.up;
    h.frame(16);
    expect(h.input.sample('pad0').move).toBe(DIR.Up);
  });

  it('does not read a hat on axis 0 or 1 as a stick pushed to the edge', () => {
    const pad = genericPad();
    pad.axes = [HAT.rest, 0];
    const h = createHarness({ pads: [pad] });
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    pad.axes[0] = HAT.up;
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Up, alt: null, bomb: false });
    expect(h.menu).toEqual(['up@pad0']);
  });

  it('never looks for a hat on a pad with the standard mapping', () => {
    const pad = fakePad();
    pad.axes = [0, 0, 0, 0, HAT.rest];
    const h = createHarness({ pads: [pad] });
    h.frame(16);
    pad.axes[4] = HAT.up;
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
  });

  it('forgets a held hat on reset until it is let go and pressed again', () => {
    const { h, pad } = withHat();
    pad.axes[9] = HAT.up;
    h.frame(16);
    h.takeMenu();
    h.input.reset();
    h.frame(16);
    h.frame(1000);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.takeMenu()).toEqual([]);
    pad.axes[9] = HAT.rest;
    h.frame(16);
    pad.axes[9] = HAT.up;
    h.frame(16);
    expect(h.input.sample('pad0').move).toBe(DIR.Up);
    expect(h.takeMenu()).toEqual(['up@pad0']);
  });

  it('starts over with a pad that takes the slot: its hats have to show themselves again', () => {
    const { h, pad } = withHat();
    pad.axes[9] = HAT.up;
    h.frame(16);
    h.unplug(0);
    h.frame(16);
    const next = h.plug(0, fakePad(''));
    next.axes = [0, 0, 0, 0, 0, 0, 0, 0, 0, HAT.left];
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
  });
});

describe('gamepad: the other buttons, as "any key"', () => {
  it('reports a button without a menu meaning, once per press', () => {
    const { h, pad } = withPad();
    for (const button of [PAD.Y, PAD.LB, PAD.RB, PAD.LT, PAD.RT, PAD.L3, PAD.R3, PAD.Home]) {
      setButton(pad, button, true);
      h.frame(16);
      h.frame(16);
      setButton(pad, button, false);
      h.frame(16);
    }
    expect(h.others).toEqual(Array.from({ length: 8 }, () => 'pad0'));
    expect(h.menu).toEqual([]);
  });

  it('counts X, which only lays charges, among them', () => {
    const { h, pad } = withPad();
    setButton(pad, PAD.X, true);
    h.frame(16);
    expect(h.others).toEqual(['pad0']);
    expect(h.input.sample('pad0').bomb).toBe(true);
  });

  it('does not report the buttons that already make a menu action', () => {
    const { h, pad } = withPad();
    for (const button of [PAD.A, PAD.B, PAD.Back, PAD.Start, PAD.Up, PAD.Down, PAD.Left, PAD.Right]) {
      setButton(pad, button, true);
      h.frame(16);
      setButton(pad, button, false);
      h.frame(16);
    }
    expect(h.others).toEqual([]);
    expect(h.menu).toEqual([
      'confirm@pad0',
      'back@pad0',
      'back@pad0',
      'start@pad0',
      'up@pad0',
      'down@pad0',
      'left@pad0',
      'right@pad0',
    ]);
  });

  it('reports several buttons on the same frame once', () => {
    const { h, pad } = withPad();
    for (const button of [PAD.Y, PAD.LB, PAD.RB]) setButton(pad, button, true);
    h.frame(16);
    expect(h.others).toEqual(['pad0']);
  });

  it('follows the layout of a pad without the standard mapping', () => {
    const { h, pad } = withPad(fakePad(''));
    for (const button of [0, 1, 2, 3, 8, 9]) setButton(pad, button, true);
    h.frame(16);
    expect(h.others).toEqual([]);
    for (const button of [4, 12, 15]) setButton(pad, button, true);
    h.frame(16);
    expect(h.others).toEqual(['pad0']);
  });

  it('keeps the pads apart', () => {
    const h = createHarness({ pads: [fakePad(), fakePad(), fakePad()] });
    setButton(h.pads[2]!, PAD.Y, true);
    setButton(h.pads[0]!, PAD.RB, true);
    h.frame(16);
    expect(h.others).toEqual(['pad0', 'pad2']);
  });

  it('delivers them after the menu actions of the same poll', () => {
    const { h, pad } = withPad();
    const order: string[] = [];
    h.input.onOtherPadButton((device) => order.push(`other@${device}`));
    h.input.onMenuAction((action, device) => order.push(`${action}@${device}`));
    setButton(pad, PAD.Y, true);
    setButton(pad, PAD.A, true);
    h.frame(16);
    expect(order).toEqual(['confirm@pad0', 'other@pad0']);
  });

  it('reports the button that reveals a pad: browsers show a pad on its first press', () => {
    const h = createHarness();
    const pad = fakePad();
    setButton(pad, PAD.Y, true);
    h.plug(0, pad);
    h.announce('gamepadconnected');
    h.frame(16);
    expect(h.others).toEqual(['pad0']);
  });

  it('drops the ones of a poll whose menu action reset the manager', () => {
    const { h, pad } = withPad();
    h.input.onMenuAction(() => h.input.reset());
    setButton(pad, PAD.A, true);
    setButton(pad, PAD.Y, true);
    h.frame(16);
    expect(h.menu).toEqual(['confirm@pad0']);
    expect(h.others).toEqual([]);
  });

  it('can be unsubscribed, and tells nobody once the manager is disposed', () => {
    const { h, pad } = withPad();
    const seen: string[] = [];
    const unsubscribe = h.input.onOtherPadButton((device) => seen.push(device));
    unsubscribe();
    setButton(pad, PAD.Y, true);
    h.frame(16);
    expect(seen).toEqual([]);
    expect(h.others).toEqual(['pad0']);

    h.input.dispose();
    setButton(pad, PAD.Y, false);
    h.frame(16);
    setButton(pad, PAD.Y, true);
    h.frame(16);
    expect(h.others).toEqual(['pad0']);
  });
});

describe('gamepad: coming and going', () => {
  it('knows the pads that are already plugged in when it is created', () => {
    const h = createHarness({ pads: [null, fakePad()] });
    expect(h.input.getDevice('pad0').connected).toBe(false);
    expect(h.input.getDevice('pad1').connected).toBe(true);
    expect(h.input.listDevices().map((info) => info.id)).toEqual([...KEYBOARD_DEVICES, 'pad1']);
    h.frame();
    expect(h.deviceChanges()).toBe(0);
  });

  it('notices a pad on the next poll, and tells once', () => {
    const h = createHarness();
    h.plug(2);
    expect(h.input.getDevice('pad2').connected).toBe(false);
    h.frame();
    expect(h.input.getDevice('pad2').connected).toBe(true);
    expect(h.deviceChanges()).toBe(1);
    h.frame();
    h.frame();
    expect(h.deviceChanges()).toBe(1);
  });

  it('notices a pad as soon as the browser announces it', () => {
    const h = createHarness();
    h.plug(0);
    h.announce('gamepadconnected');
    expect(h.input.getDevice('pad0').connected).toBe(true);
    expect(h.deviceChanges()).toBe(1);
    h.frame();
    expect(h.deviceChanges()).toBe(1);

    h.unplug(0);
    h.announce('gamepaddisconnected');
    expect(h.input.getDevice('pad0').connected).toBe(false);
    expect(h.deviceChanges()).toBe(2);
    h.frame();
    expect(h.deviceChanges()).toBe(2);
  });

  it('tells its listeners after the change, so that they can list the devices', () => {
    const h = createHarness();
    const seen: DeviceId[][] = [];
    const unsubscribe = h.input.onDevicesChanged(() => seen.push(h.input.listDevices().map((info) => info.id)));
    h.plug(1);
    h.frame();
    h.unplug(1);
    h.frame();
    unsubscribe();
    h.plug(1);
    h.frame();
    expect(seen).toEqual([[...KEYBOARD_DEVICES, 'pad1'], [...KEYBOARD_DEVICES]]);
    expect(h.deviceChanges()).toBe(3);
  });

  it('counts the button that is down when a pad shows up: browsers reveal a pad on its first press', () => {
    const h = createHarness();
    const pad = fakePad();
    setButton(pad, PAD.A, true);
    h.plug(0, pad);
    h.announce('gamepadconnected');
    h.frame();
    expect(h.menu).toEqual(['confirm@pad0']);
    expect(h.input.sample('pad0').bomb).toBe(true);
    h.frame();
    expect(h.input.sample('pad0').bomb).toBe(false);
    expect(h.menu).toEqual(['confirm@pad0']);
  });

  it('announces a pad before anything it does', () => {
    const h = createHarness();
    const order: string[] = [];
    h.input.onDevicesChanged(() => order.push('devices changed'));
    h.input.onMenuAction((action, device) => order.push(`${action}@${device}`));
    const pad = fakePad();
    setButton(pad, PAD.Start, true);
    h.plug(0, pad);
    h.frame();
    expect(order).toEqual(['devices changed', 'start@pad0']);
  });

  it('reads an unplugged pad as no input', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.9, 0.6);
    setButton(pad, PAD.A, true);
    h.frame();
    expect(h.takeMenu()).toEqual(['confirm@pad0', 'right@pad0']);
    h.unplug(0);
    h.frame();
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.input.getDevice('pad0').connected).toBe(false);
    expect(h.input.listDevices().map((info) => info.id)).toEqual(KEYBOARD_DEVICES);
    expect(h.deviceChanges()).toBe(1);
    h.frame(1000);
    h.frame(1000);
    expect(h.takeMenu()).toEqual([]);
  });

  it('treats a pad that says it is no longer connected as unplugged', () => {
    const { h, pad } = withPad();
    setButton(pad, PAD.Right, true);
    h.frame();
    pad.connected = false;
    h.frame();
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.input.getDevice('pad0').connected).toBe(false);
    expect(h.deviceChanges()).toBe(1);
  });

  it('starts from scratch when a pad comes back', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.9, 0);
    setButton(pad, PAD.Down, true);
    setButton(pad, PAD.A, true);
    h.frame();
    h.unplug(0);
    h.frame();
    h.takeMenu();
    h.plug(0, fakePad());
    h.frame(1000);
    h.frame(1000);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.takeMenu()).toEqual([]);
    expect(h.deviceChanges()).toBe(2);
  });

  it('counts again what is held on a pad that went away and comes back', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.9, 0);
    setButton(pad, PAD.A, true);
    h.frame();
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: null, bomb: true });
    h.unplug(0);
    h.frame();
    h.takeMenu();
    h.plug(0, pad);
    h.frame();
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: null, bomb: true });
    expect(h.takeMenu()).toEqual(['confirm@pad0', 'right@pad0']);
  });

  it('tells when a pad of another kind takes over a slot between two polls', () => {
    const { h, pad } = withPad();
    setButton(pad, PAD.Left, true);
    h.frame();
    expect(h.input.getDevice('pad0').bombHint).toBe('A / ✕');
    const other = h.plug(0, fakePad(''));
    setButton(other, PAD.Left, true);
    h.frame();
    expect(h.deviceChanges()).toBe(1);
    expect(h.input.getDevice('pad0').bombHint).toBe('Pulsanti 1–4');
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
  });

  it('tells when another pad of the same kind takes over a slot between two polls: it has another id', () => {
    const pad = { ...fakePad(), id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)' };
    const h = createHarness({ pads: [pad] });
    setButton(pad, PAD.Right, true);
    h.frame();
    expect(h.input.sample('pad0').move).toBe(DIR.Right);
    h.takeMenu();

    const other = h.plug(0, {
      ...fakePad(),
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    });
    setButton(other, PAD.Right, true);
    h.frame();
    expect(h.deviceChanges()).toBe(1);
    // A fresh pad: what it holds when it shows up counts as pressed.
    expect(h.input.sample('pad0').move).toBe(DIR.Right);
    expect(h.takeMenu()).toEqual(['right@pad0']);
  });

  it('follows the pad objects of each poll: browsers hand out a new snapshot every time', () => {
    const { h } = withPad();
    const next = h.plug(0, fakePad());
    setStick(next, 0, -0.9);
    h.frame();
    expect(h.input.sample('pad0').move).toBe(DIR.Up);
    expect(h.deviceChanges()).toBe(0);
  });

  it('does not mind the window losing the focus or the page being hidden', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.9, 0);
    h.frame();
    h.blur();
    h.setHidden(true);
    h.frame();
    expect(h.input.sample('pad0').move).toBe(DIR.Right);
  });
});

describe('gamepad: reset', () => {
  it('forgets a held stick and a pending charge', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.9, 0.6);
    setButton(pad, PAD.A, true);
    h.frame();
    h.takeMenu();
    h.input.reset();
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    h.frame(16);
    h.frame(1000);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    expect(h.takeMenu()).toEqual([]);

    setStick(pad, 0, 0);
    setButton(pad, PAD.A, false);
    h.frame(16);
    setStick(pad, 0.9, 0.6);
    setButton(pad, PAD.A, true);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: DIR.Down, bomb: true });
    expect(h.takeMenu()).toEqual(['confirm@pad0', 'right@pad0']);
  });

  it('takes a stick pushed somewhere else as a new press, even without passing through the centre', () => {
    const { h, pad } = withPad();
    setStick(pad, 0.9, 0);
    h.frame();
    h.input.reset();
    setStick(pad, 0, 0.9);
    h.frame();
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Down, alt: null, bomb: false });
  });

  it('forgets a held d-pad until it is let go and pressed again', () => {
    const { h, pad } = withPad();
    setButton(pad, PAD.Up, true);
    h.frame();
    h.takeMenu();
    h.input.reset();
    h.frame(16);
    h.frame(1000);
    expect(h.input.sample('pad0')).toEqual(NO_INPUT);
    setButton(pad, PAD.Right, true);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Right, alt: null, bomb: false });
    setButton(pad, PAD.Up, false);
    h.frame(16);
    setButton(pad, PAD.Up, true);
    h.frame(16);
    expect(h.input.sample('pad0')).toEqual({ move: DIR.Up, alt: DIR.Right, bomb: false });
    expect(h.takeMenu()).toEqual(['right@pad0', 'up@pad0']);
  });
});

describe('gamepad: rumble', () => {
  function rumblingPad(): { pad: FakePad; effects: (RumbleEffect & { type: string })[] } {
    const effects: (RumbleEffect & { type: string })[] = [];
    const pad = fakePad();
    pad.vibrationActuator = {
      playEffect(type, effect) {
        effects.push({ type, ...effect });
        return Promise.resolve('complete');
      },
    };
    return { pad, effects };
  }

  it('plays a dual-rumble effect on the pad', () => {
    const { pad, effects } = rumblingPad();
    const { h } = withPad(pad);
    h.input.rumble('pad0', 0.5, 200);
    expect(effects).toEqual([
      { type: 'dual-rumble', startDelay: 0, duration: 200, weakMagnitude: 0.5, strongMagnitude: 0.25 },
    ]);
  });

  it('keeps strength and duration within what browsers accept', () => {
    const { pad, effects } = rumblingPad();
    const { h } = withPad(pad);
    h.input.rumble('pad0', 3, 60_000);
    expect(effects).toEqual([
      { type: 'dual-rumble', startDelay: 0, duration: 5000, weakMagnitude: 1, strongMagnitude: 1 },
    ]);
  });

  it.each([
    [0, 200],
    [-1, 200],
    [Number.NaN, 200],
    [1, 0],
    [1, -5],
    [1, Number.NaN],
  ])('does nothing for strength %f and duration %f', (strength, duration) => {
    const { pad, effects } = rumblingPad();
    const { h } = withPad(pad);
    h.input.rumble('pad0', strength, duration);
    expect(effects).toEqual([]);
  });

  it('does nothing on keyboards and on pads that are not there', () => {
    const { pad, effects } = rumblingPad();
    const { h } = withPad(pad);
    for (const device of [...KEYBOARD_DEVICES, 'pad1', 'pad2', 'pad3'] as const) {
      expect(() => h.input.rumble(device, 1, 200)).not.toThrow();
    }
    h.unplug(0);
    h.frame();
    h.input.rumble('pad0', 1, 200);
    expect(effects).toEqual([]);
  });

  it('does nothing on a pad that cannot vibrate', () => {
    const none = fakePad();
    const empty = fakePad();
    empty.vibrationActuator = null;
    const old = fakePad();
    old.vibrationActuator = {} as FakePad['vibrationActuator'];
    const h = createHarness({ pads: [none, empty, old] });
    for (const device of ['pad0', 'pad1', 'pad2'] as const) {
      expect(() => h.input.rumble(device, 1, 200)).not.toThrow();
    }
  });

  it('never throws, whatever the actuator does', async () => {
    const throwing = fakePad();
    throwing.vibrationActuator = {
      playEffect() {
        throw new Error('not supported');
      },
    };
    const rejecting = fakePad();
    rejecting.vibrationActuator = { playEffect: () => Promise.reject(new Error('not supported')) };
    const odd = fakePad();
    odd.vibrationActuator = { playEffect: () => undefined as unknown as Promise<unknown> };
    const h = createHarness({ pads: [throwing, rejecting, odd] });
    for (const device of ['pad0', 'pad1', 'pad2'] as const) {
      expect(() => h.input.rumble(device, 1, 200)).not.toThrow();
    }
    // A rejection left unhandled would fail the run.
    await settle();
  });
});
