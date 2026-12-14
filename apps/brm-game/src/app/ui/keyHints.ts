/**
 * Control hints as the player reads them next to a device's name: a cluster the
 * name already gives is not repeated ("Tastiera · Tastierino" moves with
 * "8 4 5 6", not "Tastierino 8 4 5 6").
 */
import type { DeviceInfo } from '../../contracts';

/** The cluster a keyboard's name ends with: "Tastierino" in "Tastiera · Tastierino". */
function clusterOf(device: DeviceInfo): string {
  return device.kind === 'keyboard' ? (device.label.split(' · ').at(-1) ?? '') : '';
}

/** A hint of the device without the cluster name its label already shows. */
export function shortHint(device: DeviceInfo, hint: string): string {
  const cluster = clusterOf(device);
  return cluster !== '' && hint.startsWith(`${cluster} `) ? hint.slice(cluster.length + 1) : hint;
}

/** The keys that move and the keys that lay a charge, as shown beside the device's name. */
export function deviceKeys(device: DeviceInfo): { readonly move: string; readonly action: string } {
  return { move: shortHint(device, device.moveHint), action: shortHint(device, device.bombHint) };
}

/**
 * The control that joins. A keyboard scheme lists every key that lays a charge,
 * but in menus only the first of them confirms.
 */
export function joinControl(device: DeviceInfo): string {
  const { action } = deviceKeys(device);
  return device.kind === 'keyboard' ? (action.split(' / ')[0] ?? action) : action;
}

/**
 * The devices of the "how to join" line: every one that can join right now and,
 * while no controller is plugged in, `freePad` - how an empty pad slot describes
 * itself - named `anyPadLabel`, so that nobody takes the game for keyboard-only.
 */
export function joinDevices(
  devices: readonly DeviceInfo[],
  freePad: DeviceInfo | null,
  anyPadLabel: string,
): DeviceInfo[] {
  if (freePad === null || devices.some((device) => device.kind === 'gamepad')) return [...devices];
  return [...devices, { ...freePad, label: anyPadLabel }];
}

/**
 * One row per way of playing, where the controls are explained: every keyboard
 * scheme, then every distinct set of controller controls - not every pad, which
 * would mostly repeat the same line. `freePad` (how an empty pad slot describes
 * itself, null when all are taken) stands for the controllers still to come and
 * its row is named `anyPadLabel`; a set it does not share - pads without the
 * standard layout - is named after its pads.
 */
export function controlRows(
  devices: readonly DeviceInfo[],
  freePad: DeviceInfo | null,
  anyPadLabel: string,
): DeviceInfo[] {
  const rows = devices.filter((device) => device.kind === 'keyboard');
  const pads = devices.filter((device) => device.kind === 'gamepad');
  const sets = new Map<string, DeviceInfo[]>();
  for (const pad of freePad === null ? pads : [freePad, ...pads]) {
    const controls = `${pad.moveHint}\n${pad.bombHint}`;
    const set = sets.get(controls);
    if (set === undefined) sets.set(controls, [pad]);
    else set.push(pad);
  }
  for (const set of sets.values()) {
    const label = freePad !== null && set.includes(freePad) ? anyPadLabel : set.map((pad) => pad.label).join(', ');
    rows.push({ ...set[0]!, label });
  }
  return rows;
}
