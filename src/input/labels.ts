/** Italian names and control hints of the devices, as shown in the lobby and the how-to screen. */
import type { DeviceInfo, GamepadDeviceId, KeyboardDeviceId } from '../contracts';
import { DIR } from '../sim/types';
import type { KeyCaptions } from './environment';
import type { FaceButtons } from './gamepad';
import type { KeyboardScheme } from './schemes';

/** Keys that carry no character: a layout map only knows the writing-system keys. */
const KEY_NAMES: Readonly<Record<string, string>> = {
  Space: 'Spazio',
  Enter: 'Invio',
  NumpadEnter: 'Invio',
  ShiftRight: 'Maiusc dx',
};

const NUMPAD = 'Numpad';
const isArrow = (code: string): boolean => code.startsWith('Arrow');
const isNumpad = (code: string): boolean => code.startsWith(NUMPAD);

/** Caption of one key: the user's layout when known, else the US one ("KeyW" → "W"). */
function keyName(code: string, layout: KeyCaptions | null): string {
  const name = KEY_NAMES[code];
  if (name !== undefined) return name;
  if (isNumpad(code)) return code.slice(NUMPAD.length);
  const caption = layout?.get(code)?.trim();
  if (caption) return caption.toUpperCase();
  return code.startsWith('Key') ? code.slice(3) : code;
}

/** "W A S D", "Frecce", "Tastierino 8 4 5 6", "Invio / Maiusc dx". */
function keyList(codes: readonly string[], separator: string, layout: KeyCaptions | null): string {
  if (codes.every(isArrow)) return 'Frecce';
  const names = codes.map((code) => keyName(code, layout)).join(separator);
  return codes.every(isNumpad) ? `Tastierino ${names}` : names;
}

/** What tells a scheme apart from the others: "WASD", "Frecce", "Tastierino". */
function schemeName(moveKeys: readonly string[], layout: KeyCaptions | null): string {
  if (moveKeys.every(isArrow)) return 'Frecce';
  if (moveKeys.every(isNumpad)) return 'Tastierino';
  return moveKeys.map((code) => keyName(code, layout)).join('');
}

export function keyboardInfo(id: KeyboardDeviceId, scheme: KeyboardScheme, layout: KeyCaptions | null): DeviceInfo {
  // The order players read a cluster in: W A S D, I J K L.
  const moveKeys = [DIR.Up, DIR.Left, DIR.Down, DIR.Right].map((dir) => scheme.move[dir][0]!);
  return {
    id,
    kind: 'keyboard',
    label: `Tastiera · ${schemeName(moveKeys, layout)}`,
    moveHint: keyList(moveKeys, ' ', layout),
    bombHint: keyList([...scheme.action, ...scheme.extraAction], ' / ', layout),
    connected: true,
  };
}

/** The button that lays a charge, by what the face buttons carry: on a pad without the standard mapping any of the four does (see gamepad.ts). */
const BOMB_HINTS: Readonly<Record<FaceButtons, string>> = {
  standard: 'A / ✕',
  letters: 'A / B / X / Y',
  numbers: 'Pulsanti 1–4',
};

export function gamepadInfo(id: GamepadDeviceId, index: number, connected: boolean, faces: FaceButtons): DeviceInfo {
  return {
    id,
    kind: 'gamepad',
    label: `Controller ${index + 1}`,
    moveHint: 'Levetta / Croce',
    bombHint: BOMB_HINTS[faces],
    connected,
  };
}
