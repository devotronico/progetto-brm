/**
 * One gamepad: turns the polled axes and buttons into held directions and
 * "just pressed" notifications.
 *
 * A pad the browser remaps to the standard layout (Xbox, PlayStation, Switch Pro
 * and most recent pads) is read by the standard button numbers. One it cannot
 * remap - the generic USB or Bluetooth joypad - only has the numbers its kind
 * uses: see GENERIC_LAYOUT, ANDROID_ORDER_LAYOUT and the hat switch below.
 */
import { ALL_DIRS, DIR, type Dir } from '../sim/types';
import { HeldDirections, type DirectionSource } from './directions';
import type { GamepadLike } from './environment';
import { NINTENDO_VENDOR, numbersLikeAndroid, padModel } from './padModels';

/** The stick counts once it leaves this radius … */
export const STICK_DEAD_ZONE = 0.35;
/** … and until it falls back inside this one, so a thumb resting on the edge does not stutter. */
export const STICK_RELEASE_ZONE = 0.28;
/** The weaker axis takes over only when it beats the dominant one by this factor (diagonals do not flicker). */
export const AXIS_SWITCH_RATIO = 1.25;
/** The weaker axis counts as a second held direction above this share of the dominant one (about 27°) … */
export const DIAGONAL_ENGAGE_RATIO = 0.5;
/** … and until it drops below this share (about 20°). */
export const DIAGONAL_RELEASE_RATIO = 0.36;

/**
 * On Windows and macOS, Chromium and Firefox report the hat switch of a pad they
 * cannot remap - the d-pad of most generic joypads - as one axis (axes[9], by
 * its HID usage) that steps through the eight directions clockwise, from -1 (up)
 * to 1 (up-left) in sevenths. Released, it is left out of range on purpose, on the
 * same grid of sevenths: 9/7 or 23/7, -9/7 for a hat numbered from 1 on macOS,
 * about 1.2e9 for one on Windows; before the first report it reads 0. An ordinary
 * axis may overshoot [-1, 1] a little, never as far as that grid: an axis seen
 * resting there is a hat. (Linux splits a hat into two axes of -1, 0 and 1, which
 * nothing tells from a stick pushed to the edge: there such pads move with the stick.)
 */
export const HAT_REST_BEYOND = 1.05;
/** A hat reading counts only this close to one of its steps. */
const HAT_TOLERANCE = 0.05;
const HAT_STEP = 2 / 7;
/** Past this a reading is the released value of a hat numbered from 1, wrapped round as unsigned: no axis gets near. */
const HAT_WRAPPED_REST = 1e6;
/** Directions of the eight hat positions, clockwise from up. */
const HAT_POSITIONS: readonly (readonly Dir[])[] = [
  [DIR.Up],
  [DIR.Up, DIR.Right],
  [DIR.Right],
  [DIR.Right, DIR.Down],
  [DIR.Down],
  [DIR.Down, DIR.Left],
  [DIR.Left],
  [DIR.Left, DIR.Up],
];

/** Chromium rejects longer effects. */
const MAX_RUMBLE_MS = 5000;

/**
 * What the face buttons of a pad carry: the letters and symbols of Xbox, PlayStation and Nintendo
 * pads, read through the standard mapping; plain letters A, B, X, Y; or numbers only.
 */
export type FaceButtons = 'standard' | 'letters' | 'numbers';

/** What the buttons of a layout do (indices into Gamepad.buttons). */
interface ButtonLayout {
  readonly faces: FaceButtons;
  /** Buttons that lay a charge and confirm in menus. */
  readonly confirm: readonly number[];
  /** Buttons that only lay a charge. */
  readonly charge: readonly number[];
  readonly back: readonly number[];
  readonly start: readonly number[];
  /** The d-pad buttons, for a layout that has them. */
  readonly dpad: Readonly<Record<Dir, number>> | null;
  /** Every button with a menu meaning: the others are the pad's "any key". */
  readonly menu: ReadonlySet<number>;
}

function buttonLayout(roles: Omit<ButtonLayout, 'menu'>): ButtonLayout {
  const { dpad } = roles;
  const dpadButtons = dpad === null ? [] : ALL_DIRS.map((dir) => dpad[dir]);
  return { ...roles, menu: new Set([...roles.confirm, ...roles.back, ...roles.start, ...dpadButtons]) };
}

const STANDARD_DPAD: Readonly<Record<Dir, number>> = { [DIR.Up]: 12, [DIR.Right]: 15, [DIR.Down]: 13, [DIR.Left]: 14 };

/**
 * The standard layout: A / ✕ confirms, X / ▢ lays charges too, B / ◯ goes back, Start pauses.
 * Select (Back, View, Share, −) goes back as well, as it does on every other layout: the one
 * back button a hint can name for all pads.
 */
const STANDARD_LAYOUT = buttonLayout({
  faces: 'standard',
  confirm: [0],
  charge: [2],
  back: [1, 8],
  start: [9],
  dpad: STANDARD_DPAD,
});

/**
 * Nintendo pads carry the letters the other way round, and browsers map them by position: their
 * A is where B is on an Xbox pad. They are read by the letters, as Nintendo players expect: A
 * confirms, Y lays charges too, B and − go back, + pauses.
 */
const NINTENDO_LAYOUT = buttonLayout({
  faces: 'standard',
  confirm: [1],
  charge: [2],
  back: [0, 8],
  start: [9],
  dpad: STANDARD_DPAD,
});

/**
 * A pad without the standard mapping. Which face button is which is anybody's
 * guess - generic pads number them 1 to 4 in every possible order - so all four
 * lay a charge and confirm, and a player cannot pick the wrong one. Select (the
 * 9th button) goes back and Start (the 10th) pauses, as on nearly every such
 * pad. The d-pad is read from axes 0 / 1 or from a hat switch.
 */
const GENERIC_LAYOUT = buttonLayout({
  faces: 'numbers',
  confirm: [0, 1, 2, 3],
  charge: [],
  back: [8],
  start: [9],
  dpad: null,
});

/**
 * The Bluetooth pads of 8BitDo, GameSir, Ipega, Xiaomi and others in their D-input or Android
 * mode, which browsers do not remap either, number their buttons in the Android order and skip a
 * few: A, B, X, Y are 0, 1, 3, 4 (which letter is where changes from model to model, so all four
 * lay a charge), Select is 10 and Start 11. See padModels.ts for how they are recognised.
 */
const ANDROID_ORDER_LAYOUT = buttonLayout({
  faces: 'letters',
  confirm: [0, 1, 3, 4],
  charge: [],
  back: [10],
  start: [11],
  dpad: null,
});

function layoutOf(pad: GamepadLike): ButtonLayout {
  const model = padModel(pad.id ?? '');
  if (pad.mapping === 'standard') return model?.vendor === NINTENDO_VENDOR ? NINTENDO_LAYOUT : STANDARD_LAYOUT;
  return model !== null && numbersLikeAndroid(model) ? ANDROID_ORDER_LAYOUT : GENERIC_LAYOUT;
}

export interface StickReading {
  /** Direction of the dominant axis, or null inside the dead zone. */
  readonly primary: Dir | null;
  /** Direction of the other axis while the stick is clearly diagonal, else null. */
  readonly secondary: Dir | null;
}

export const STICK_CENTRED: StickReading = { primary: null, secondary: null };

const isHorizontal = (dir: Dir): boolean => dir === DIR.Left || dir === DIR.Right;

/** Reads a stick as four-way input; `previous` is the reading of the last poll (hysteresis). */
export function readStick(x: number, y: number, previous: StickReading): StickReading {
  const reach = Math.hypot(x, y);
  // Written so that NaN axes read as centred.
  if (!(reach > (previous.primary === null ? STICK_DEAD_ZONE : STICK_RELEASE_ZONE))) return STICK_CENTRED;

  const ax = Math.abs(x);
  const ay = Math.abs(y);
  let horizontal = ax >= ay;
  if (previous.primary !== null) {
    horizontal = isHorizontal(previous.primary) ? ay <= ax * AXIS_SWITCH_RATIO : ax > ay * AXIS_SWITCH_RATIO;
  }
  const sideways: Dir = x > 0 ? DIR.Right : DIR.Left;
  const upright: Dir = y > 0 ? DIR.Down : DIR.Up;
  const primary = horizontal ? sideways : upright;
  const other = horizontal ? upright : sideways;
  const strong = horizontal ? ax : ay;
  const weak = horizontal ? ay : ax;
  const wasDiagonal = previous.primary === primary && previous.secondary === other;
  const secondary = weak > strong * (wasDiagonal ? DIAGONAL_RELEASE_RATIO : DIAGONAL_ENGAGE_RATIO) ? other : null;
  return primary === previous.primary && secondary === previous.secondary ? previous : { primary, secondary };
}

/** Reads a hat axis (see HAT_REST_BEYOND): the directions it holds; none when released or unreadable. */
export function readHat(value: number): readonly Dir[] {
  const position = Math.round((value + 1) / HAT_STEP);
  // Also turns NaN away.
  if (!(Math.abs(value - (position * HAT_STEP - 1)) <= HAT_TOLERANCE)) return [];
  return HAT_POSITIONS[position] ?? [];
}

/** True for a value only a released hat switch reads (see HAT_REST_BEYOND). */
export function isHatRest(value: number): boolean {
  const reach = Math.abs(value);
  // Also turns NaN and the infinities of broken drivers away.
  if (!(reach > HAT_REST_BEYOND) || reach === Number.POSITIVE_INFINITY) return false;
  if (reach >= HAT_WRAPPED_REST) return true;
  const step = Math.round((value + 1) / HAT_STEP);
  return Math.abs(value - (step * HAT_STEP - 1)) <= HAT_TOLERANCE;
}

const dirBit = (dir: Dir): number => 1 << dir;

/** What a poll found newly pressed on a pad. */
export interface PadPresses {
  direction(dir: Dir): void;
  /** A charge button; `confirms` tells the one that also confirms in menus. */
  action(confirms: boolean): void;
  back(): void;
  start(): void;
  /** A button without a menu meaning (anything but the d-pad, confirm, back and start): "press any button". */
  other(): void;
}

/**
 * State of one pad slot. Two layers: what is physically down (`buttonsDown`,
 * `dpadDown`, `stick`) and the presses the game has accepted (`dpad`,
 * `stickMove`). `forgetHeld()` wipes only the second one, so whatever is down
 * at that moment has to be released and pressed again before it counts.
 */
export class PadControls implements DirectionSource {
  private pad: GamepadLike | null = null;
  /** Follows the pad: it depends only on its mapping and its id. */
  private layout = STANDARD_LAYOUT;
  private readonly buttonsDown = new Set<number>();
  /** Axes that have shown the resting value of a hat switch (pads without the standard mapping only). */
  private readonly hatAxes = new Set<number>();
  /** D-pad directions physically held at the last poll, one bit per direction (buttons or hat). */
  private dpadDown = 0;
  private stick = STICK_CENTRED;
  private readonly dpad = new HeldDirections<Dir>();
  private stickMove: Dir | null = null;
  private readonly justDown: number[] = [];

  get connected(): boolean {
    return this.pad !== null;
  }

  /** What the face buttons of the pad carry; an empty slot expects a pad with the standard mapping. */
  get faces(): FaceButtons {
    return this.layout.faces;
  }

  /**
   * Follows the pad object of this slot (null = unplugged). Returns true when a pad came, went or
   * gave way to another one.
   */
  attach(pad: GamepadLike | null): boolean {
    // An empty slot has neither mapping nor id, so this covers a pad coming or going as well.
    const changed = pad?.mapping !== this.pad?.mapping || pad?.id !== this.pad?.id;
    this.pad = pad;
    if (changed) {
      this.layout = pad === null ? STANDARD_LAYOUT : layoutOf(pad);
      this.buttonsDown.clear();
      this.hatAxes.clear();
      this.dpadDown = 0;
      this.stick = STICK_CENTRED;
      this.forgetHeld();
    }
    return changed;
  }

  /** Reads the pad and reports everything that has gone down since the previous call. */
  update(presses: PadPresses): void {
    const pad = this.pad;
    if (pad === null) return;
    const layout = this.layout;
    const pressed = this.pollButtons(pad);
    const any = (buttons: readonly number[]): boolean => buttons.some((button) => pressed.includes(button));

    // Two charge buttons hit on the same frame are one press, and one confirm.
    if (any(layout.confirm)) presses.action(true);
    else if (any(layout.charge)) presses.action(false);
    if (any(layout.back)) presses.back();
    if (any(layout.start)) presses.start();

    // Without the standard mapping nobody knows what buttons 12-15 are: such pads have a hat, or move with axes 0 / 1.
    const held = layout.dpad === null ? this.readHats(pad) : this.dpadButtons(layout.dpad);
    for (const dir of ALL_DIRS) {
      if ((held & dirBit(dir)) === 0) {
        this.dpad.release(dir);
      } else if ((this.dpadDown & dirBit(dir)) === 0) {
        this.dpad.press(dir, dir);
        presses.direction(dir);
      }
    }
    this.dpadDown = held;

    // A hat on axis 0 or 1 (a pad with no stick at all) is no stick. An axis stuck at infinity, as
    // broken drivers report, is nonsense like NaN: readStick reads either as a centred stick.
    const axis = (index: number): number => {
      if (this.hatAxes.has(index)) return 0;
      const value = pad.axes[index] ?? 0;
      return Number.isFinite(value) ? value : Number.NaN;
    };
    const stick = readStick(axis(0), axis(1), this.stick);
    if (stick.primary !== this.stick.primary) {
      this.stickMove = stick.primary;
      if (stick.primary !== null) presses.direction(stick.primary);
    }
    this.stick = stick;

    if (pressed.some((button) => !layout.menu.has(button))) presses.other();
  }

  forgetHeld(): void {
    this.dpad.clear();
    this.stickMove = null;
  }

  /** The d-pad wins over the stick while any of its directions is held. */
  move(): Dir | null {
    return this.dpad.move() ?? this.stickMove;
  }

  alt(): Dir | null {
    if (!this.dpad.isEmpty) return this.dpad.alt();
    return this.stickMove === null ? null : this.stick.secondary;
  }

  /** Never throws: haptics are a nicety, a pad or browser that refuses them just stays still. */
  rumble(strength: number, durationMs: number): void {
    const actuator = this.pad?.vibrationActuator;
    // The comparisons also turn NaN away.
    if (typeof actuator?.playEffect !== 'function' || !(strength > 0) || !(durationMs > 0)) return;
    const magnitude = Math.min(1, strength);
    try {
      actuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration: Math.min(durationMs, MAX_RUMBLE_MS),
          weakMagnitude: magnitude,
          // Light taps stay on the buzzing motor; the heavy one joins in as the strength grows.
          strongMagnitude: magnitude * magnitude,
        })
        .catch(() => undefined);
    } catch {
      // An actuator that throws instead of rejecting is refusing just the same.
    }
  }

  /** Tracks every button and returns those that have gone down since the previous poll (a reused array). */
  private pollButtons(pad: GamepadLike): readonly number[] {
    const pressed = this.justDown;
    pressed.length = 0;
    for (let index = 0; index < pad.buttons.length; index++) {
      if (pad.buttons[index]?.pressed === true) {
        if (!this.buttonsDown.has(index)) pressed.push(index);
        this.buttonsDown.add(index);
      } else {
        this.buttonsDown.delete(index);
      }
    }
    return pressed;
  }

  /** Directions held on the d-pad buttons of the standard layout, as bits. */
  private dpadButtons(buttons: Readonly<Record<Dir, number>>): number {
    let held = 0;
    for (const dir of ALL_DIRS) if (this.buttonsDown.has(buttons[dir])) held |= dirBit(dir);
    return held;
  }

  /** Directions held on the hat switches of a pad without the standard mapping, as bits. */
  private readHats(pad: GamepadLike): number {
    let held = 0;
    for (let index = 0; index < pad.axes.length; index++) {
      const value = pad.axes[index] ?? 0;
      if (isHatRest(value)) {
        this.hatAxes.add(index);
      } else if (this.hatAxes.has(index)) {
        const dirs = readHat(value);
        for (const dir of dirs) held |= dirBit(dir);
        // A hat stops only on its steps, or reads 0 before its first report: an axis seen anywhere
        // else in range was no hat after all.
        if (dirs.length === 0 && value !== 0 && Math.abs(value) <= HAT_REST_BEYOND) this.hatAxes.delete(index);
      }
    }
    return held;
  }
}
