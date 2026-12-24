/**
 * The game's own icon set and the tin-automaton portraits, as inline SVG.
 * Everything is drawn here: no external art.
 */
import type { EnemyKind, FloorPickupKind, PickupKind } from '../../config';
import type { SlotLook } from '../../contracts';
import { svg } from './dom';

const INK = '#2a1f3d';
const CREAM = '#fff4dc';

export type IconName =
  | FloorPickupKind
  | EnemyKind
  | 'star'
  | 'arrowLeft'
  | 'arrowRight'
  | 'close'
  | 'keyboard'
  | 'gamepad'
  | 'gear'
  | 'infinity'
  | 'pause'
  | 'online'
  | 'mic'
  | 'micOff'
  | 'voice'
  | 'generator'
  | 'skull';

/** Signature colour of each pickup, shared by the HUD and the how-to legend. */
export const PICKUP_COLORS: Readonly<Record<PickupKind, string>> = {
  bomb: '#ff5a3c',
  range: '#ffb81f',
  speed: '#35b8f2',
  kick: '#55c768',
  pierce: '#b678f0',
  shield: '#8fa3c4',
};

/** Signature colour of each enemy kind: the editor tokens, the mini map. */
export const ENEMY_COLORS: Readonly<Record<EnemyKind, string>> = {
  zombie: '#86d94a',
  ghost: '#a3b4ff',
  pulcinella: '#f4efe2',
  slime: '#f25fd0',
  snowman: '#cfeaff',
  mole: '#b9825a',
  mummy: '#e6c98a',
  alien: '#5fe3f0',
  vampire: '#f0415c',
  robot: '#ff9a3c',
};

const ICONS: Readonly<Record<IconName, string>> = {
  // A lopsided green head with mismatched eyes and a stitched mouth.
  zombie: `
    <path d="M5 10C5 5.6 8.1 2.5 12 2.5s7 3.1 7 7.5v5.4c0 3.4-2.7 6.1-6.1 6.1h-1.8C7.7 21.5 5 18.8 5 15.4z" fill="currentColor"/>
    <path d="M8.2 4.6l1.3 2.1M12.4 2.6l-.3 2.6M15.8 3.9l-1.2 2" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round"/>
    <circle cx="9.1" cy="11.3" r="2.1" fill="${CREAM}"/>
    <circle cx="15" cy="10.6" r="2.6" fill="${CREAM}"/>
    <circle cx="9.4" cy="11.6" r="1" fill="${INK}"/>
    <circle cx="14.6" cy="11" r="1.2" fill="${INK}"/>
    <path d="M8.4 16.9h7.2" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M10.2 15.6v2.6M12 15.6v2.6M13.8 15.6v2.6" fill="none" stroke="${INK}" stroke-width="1" stroke-linecap="round"/>`,

  // A sheet with a wavy hem and two stubby arms, hollow eyes and an open mouth, a shine on its brow.
  ghost: `
    <path d="M4.9 21.6V10.4C4.9 5.9 8 2.3 12 2.3s7.1 3.6 7.1 8.1v1.2c1.5-.5 2.9.3 2.9 1.6 0 1.5-1.4 2.4-2.9 2.5v5.9l-2.4-1.9-2.3 1.9-2.4-1.9-2.4 1.9-2.3-1.9zM5.2 11.6c-1.5-.5-3.2.3-3.2 1.6 0 1.5 1.6 2.4 3.2 2.5z" fill="currentColor"/>
    <path d="M7.4 8.1c.5-1.5 1.4-2.6 2.6-3.2" fill="none" stroke="${CREAM}" stroke-width="1.4" stroke-linecap="round" opacity=".85"/>
    <ellipse cx="9.3" cy="10.7" rx="1.5" ry="2.1" fill="${INK}"/>
    <ellipse cx="14.7" cy="10.7" rx="1.5" ry="2.1" fill="${INK}"/>
    <circle cx="9.8" cy="9.9" r=".55" fill="${CREAM}"/>
    <circle cx="15.2" cy="9.9" r=".55" fill="${CREAM}"/>
    <ellipse cx="12" cy="15.5" rx="1.5" ry="1.9" fill="${INK}"/>`,

  // Pulcinella: the tall floppy white hat, the black half mask with its hooked nose, a grin.
  pulcinella: `
    <path d="M6.4 9.8C7.5 6.1 10.3 2.7 14 1.1c.6 1.9.4 3.4 1.6 5.3.6 1 1.6 2 2.2 3.4z" fill="currentColor"/>
    <path d="M6 9.8h12.2" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round" opacity=".45"/>
    <path d="M5.6 11.4c0-.9.7-1.6 1.6-1.6h9.6c.9 0 1.6.7 1.6 1.6v3.4c0 3.9-2.9 6.9-6.4 6.9s-6.4-3-6.4-6.9z" fill="currentColor"/>
    <path d="M5.6 11h12.8v3.1c-1.5 1-3.1 1.3-4.6.7L12 13.7l-1.8 1.1c-1.5.6-3.1.3-4.6-.7z" fill="${INK}"/>
    <circle cx="9" cy="12.3" r=".95" fill="${CREAM}"/>
    <circle cx="15" cy="12.3" r=".95" fill="${CREAM}"/>
    <path d="M11.2 13.2c1.6-.3 2.8.9 2.5 2.5-.2 1.1-1.1 1.6-2 1.3.6-.6.6-1.5 0-2.1z" fill="${INK}"/>
    <path d="M9.1 18.1c1.7 1.2 4.1 1.2 5.8 0" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round"/>`,

  // A wobbly drop of jelly with a shine, two round eyes and a drip.
  slime: `
    <path d="M3 18.6C3 12.4 7 5.5 12 3.5c5 2 9 8.9 9 15.1 0 1.6-1.2 2.4-2.6 2.4H5.6C4.2 21 3 20.2 3 18.6z" fill="currentColor"/>
    <path d="M7.4 10.6c.6-1.6 1.6-3 2.8-4.1" fill="none" stroke="${CREAM}" stroke-width="1.4" stroke-linecap="round" opacity=".8"/>
    <circle cx="9.3" cy="14" r="2" fill="${CREAM}"/>
    <circle cx="14.7" cy="14" r="2" fill="${CREAM}"/>
    <circle cx="9.6" cy="14.4" r="1" fill="${INK}"/>
    <circle cx="14.4" cy="14.4" r="1" fill="${INK}"/>
    <path d="M10.8 17.7c.8.5 1.6.5 2.4 0" fill="none" stroke="${INK}" stroke-width="1" stroke-linecap="round"/>`,

  // A mole coming out of its mound: miner's helmet with the lamp lit, no eyes to speak of, pink nose and digging hands.
  mole: `
    <path d="M1.6 21.6c1.2-3.4 3.2-5 5.2-5h10.4c2 0 4 1.6 5.2 5z" fill="#7a4a2c"/>
    <path d="M5.6 18.6v-7a6.4 6.4 0 0 1 12.8 0v7z" fill="currentColor"/>
    <path d="M4.9 9.6a7.1 7.1 0 0 1 14.2 0z" fill="#ffc53a"/>
    <path d="M4 9.7h16" fill="none" stroke="${CREAM}" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="12" cy="6" r="2.1" fill="${CREAM}"/>
    <path d="M8.2 12.4l1.7.5M15.8 12.4l-1.7.5" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round"/>
    <ellipse cx="12" cy="14.4" rx="2.1" ry="1.6" fill="#ff8fa3"/>
    <path d="M11.1 16.4h1.8v1.7h-1.8z" fill="${CREAM}"/>
    <path d="M3.6 19.4l.5-3.3 1.5 2 .9-2.4 1.2 2.3 1.4-1.6.3 3.4zM20.4 19.4l-.5-3.3-1.5 2-.9-2.4-1.2 2.3-1.4-1.6-.3 3.4z" fill="#ff8fa3"/>`,

  // Two balls of snow, a bobble hat, coal eyes, a carrot and a scarf blown aside.
  snowman: `
    <circle cx="12" cy="17" r="5.6" fill="currentColor"/>
    <circle cx="12" cy="9.4" r="4.7" fill="currentColor"/>
    <path d="M7.4 7.6c.3-3 2.2-4.9 4.6-4.9s4.3 1.9 4.6 4.9z" fill="#ff5a3c"/>
    <path d="M7 7.7h10" fill="none" stroke="${CREAM}" stroke-width="1.7" stroke-linecap="round"/>
    <circle cx="12" cy="2.3" r="1.4" fill="${CREAM}"/>
    <circle cx="10.1" cy="9.9" r=".85" fill="${INK}"/>
    <circle cx="13.9" cy="9.9" r=".85" fill="${INK}"/>
    <path d="M11.8 10.7l5 1.3-5 .7z" fill="#ff9a2e"/>
    <path d="M7.9 13.4c2.6 1.3 5.6 1.3 8.2 0" fill="none" stroke="#ff5a3c" stroke-width="2" stroke-linecap="round"/>
    <path d="M15.4 13.9l1.9 3.4" fill="none" stroke="#ff5a3c" stroke-width="2" stroke-linecap="round"/>
    <circle cx="12" cy="17.2" r=".7" fill="${INK}"/>
    <circle cx="12" cy="19.8" r=".7" fill="${INK}"/>`,

  // A head wrapped in bandages, two glowing eyes in the gap.
  mummy: `
    <path d="M5 10.2C5 5.8 8.1 2.5 12 2.5s7 3.3 7 7.7v5.2c0 3.4-2.8 6.1-6.2 6.1h-1.6C7.8 21.5 5 18.8 5 15.4z" fill="currentColor"/>
    <path d="M5.4 7.6l13.2-2.4M5 15.2l14-2.6M5.8 18.8l12.6-2.2" fill="none" stroke="${INK}" stroke-width="1" stroke-linecap="round" opacity=".55"/>
    <path d="M5 9.4h14v3.4H5z" fill="${INK}"/>
    <circle cx="9.3" cy="11.1" r="1.3" fill="#ffd34d"/>
    <circle cx="14.7" cy="11.1" r="1.3" fill="#ffd34d"/>`,

  // A big bulb of a head on antennae, two huge slanted eyes with a glint.
  alien: `
    <path d="M8.4 5.6L6.6 1.9M15.6 5.6l1.8-3.7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
    <circle cx="6.4" cy="1.9" r="1.4" fill="currentColor"/>
    <circle cx="17.6" cy="1.9" r="1.4" fill="currentColor"/>
    <path d="M12 4.2c4.7 0 8 3 8 7.1 0 4.6-4.4 10.2-8 10.2s-8-5.6-8-10.2c0-4.1 3.3-7.1 8-7.1z" fill="currentColor"/>
    <path d="M6.5 11.4c.3-1.5 2.4-1.9 3.9-.8 1 .8 1.2 2.6.4 3.4-1.4.8-3.6-.6-4.3-2.6zM17.5 11.4c-.3-1.5-2.4-1.9-3.9-.8-1 .8-1.2 2.6-.4 3.4 1.4.8 3.6-.6 4.3-2.6z" fill="${INK}"/>
    <circle cx="8.6" cy="11.7" r=".7" fill="${CREAM}"/>
    <circle cx="15.4" cy="11.7" r=".7" fill="${CREAM}"/>
    <path d="M11 18.1h2" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round"/>`,

  // A pale face with a widow's peak in the high collar of a cloak, red eyes and two fangs.
  vampire: `
    <path d="M2.4 21.8c.2-7.2 1-13 3-17.6L9.4 9h5.2l4-4.8c2 4.6 2.8 10.4 3 17.6z" fill="currentColor"/>
    <path d="M6.8 9.4c0-3.5 2.3-6 5.2-6s5.2 2.5 5.2 6v3.3c0 3.4-2.3 6.3-5.2 6.3s-5.2-2.9-5.2-6.3z" fill="${CREAM}"/>
    <path d="M6.4 10.8c-.7-5 1.8-8.6 5.6-8.6s6.3 3.6 5.6 8.6c-.8-1.8-1.9-3-3.4-3.4L12 10 9.8 7.4c-1.5.4-2.6 1.6-3.4 3.4z" fill="${INK}"/>
    <circle cx="9.6" cy="11.9" r="1.1" fill="#ff3b30"/>
    <circle cx="14.4" cy="11.9" r="1.1" fill="#ff3b30"/>
    <path d="M9 14.6h6c-.3 1.8-1.5 2.7-3 2.7s-2.7-.9-3-2.7z" fill="${INK}"/>
    <path d="M9.9 14.6l.6 1.7.7-1.7zM12.8 14.6l.7 1.7.6-1.7z" fill="${CREAM}"/>
    <path d="M9.2 20l2.8 1.6 2.8-1.6" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`,

  // A boxy steel head with a bolt antenna, a visor and one red eye.
  robot: `
    <path d="M12 5.2V2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="12" cy="2.2" r="1.5" fill="currentColor"/>
    <rect x="4" y="5.4" width="16" height="14" rx="3" fill="currentColor"/>
    <rect x="2" y="10" width="2.4" height="5" rx="1" fill="currentColor"/>
    <rect x="19.6" y="10" width="2.4" height="5" rx="1" fill="currentColor"/>
    <rect x="6.2" y="9" width="11.6" height="4.4" rx="2.2" fill="${INK}"/>
    <circle cx="13.6" cy="11.2" r="1.5" fill="#ff4a3d"/>
    <path d="M8 16.6h8" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="1.4 1.3"/>`,

  // A stubby firecracker with its fuse lit.
  bomb: `
    <g transform="rotate(32 12 13)">
      <rect x="7" y="7.5" width="10" height="13.5" rx="2.4" fill="currentColor"/>
      <rect x="7" y="10.6" width="10" height="2.3" fill="${CREAM}" opacity=".7"/>
      <rect x="7" y="15.6" width="10" height="2.3" fill="${CREAM}" opacity=".7"/>
      <path d="M12 7.5V5.2c0-1.4 1.1-2.2 2.4-1.8" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>
    </g>
    <path d="M19.4 1.2l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="#ffd23f" stroke="${INK}" stroke-width=".6" stroke-linejoin="round"/>`,
  // A burst: the blast reaches further.
  range: `
    <path d="M12 1.2l2.3 5.6 5.4-2.5-2.5 5.4 5.6 2.3-5.6 2.3 2.5 5.4-5.4-2.5L12 22.8l-2.3-5.6-5.4 2.5 2.5-5.4L1.2 12l5.6-2.3-2.5-5.4 5.4 2.5z" fill="currentColor"/>
    <circle cx="12" cy="12" r="3.4" fill="${CREAM}" opacity=".85"/>`,
  // Double chevron: faster.
  speed: `
    <path d="M3.5 4.5L11 12l-7.5 7.5" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M12.5 4.5L20 12l-7.5 7.5" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  // A boot.
  kick: `
    <path d="M7 2.5h7.5v8.8l5.4 2.3c1.4.6 2.3 1.9 2.3 3.4v1.5H4.5v-5l2.5-2z" fill="currentColor"/>
    <rect x="3.6" y="18.3" width="19.4" height="3.2" rx="1.5" fill="${INK}" opacity=".6"/>`,
  // A spike driven through a crate.
  pierce: `
    <rect x="7.5" y="5" width="9" height="14" rx="1.8" fill="currentColor" opacity=".45"/>
    <path d="M2.2 12h13" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M14 5.8L22.6 12 14 18.2z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>`,
  shield: `
    <path d="M12 1.8l8.4 3v6.6c0 5-3.4 8.8-8.4 11-5-2.2-8.4-6-8.4-11V4.8z" fill="currentColor"/>
    <path d="M12 4.4v15.2c3.5-1.9 5.9-4.7 5.9-8.2V6.5z" fill="${CREAM}" opacity=".4"/>`,
  // The key that winds an automaton up again, with its two-looped handle. Askew: upright, it looks like a face.
  revive: `
    <g transform="translate(12 12) rotate(40) scale(0.98) translate(-12 -10.4)" fill="none" stroke="currentColor">
      <path d="M12 7v15" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M9.2 12.6h5.6" stroke-width="2.8" stroke-linecap="round"/>
      <ellipse cx="6.6" cy="7" rx="4.2" ry="3.9" stroke-width="2.7"/>
      <ellipse cx="17.4" cy="7" rx="4.2" ry="3.9" stroke-width="2.7"/>
    </g>`,
  star: `<path d="M12 1.8l3.1 6.5 7.1.9-5.2 4.9 1.3 7-6.3-3.4-6.3 3.4 1.3-7-5.2-4.9 7.1-.9z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>`,
  arrowLeft: `<path d="M15.5 4.5L7 12l8.5 7.5z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>`,
  arrowRight: `<path d="M8.5 4.5L17 12l-8.5 7.5z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>`,
  close: `<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>`,
  keyboard: `
    <rect x="1.5" y="5" width="21" height="14" rx="3" fill="currentColor"/>
    <g fill="${CREAM}">
      <rect x="4.5" y="8" width="3" height="3" rx=".8"/><rect x="8.9" y="8" width="3" height="3" rx=".8"/>
      <rect x="13.3" y="8" width="3" height="3" rx=".8"/><rect x="17.7" y="8" width="2.3" height="3" rx=".8"/>
      <rect x="6.5" y="13" width="11" height="3" rx=".8"/>
    </g>`,
  gamepad: `
    <path d="M7 6h10c3.2 0 5.5 2.6 5.5 6.2 0 2.9-.9 5.8-3 5.8-1.5 0-2.3-1.5-3.3-3H7.8c-1 1.5-1.8 3-3.3 3-2.1 0-3-2.9-3-5.8C1.5 8.6 3.8 6 7 6z" fill="currentColor"/>
    <path d="M7.8 9v4.4M5.6 11.2H10" fill="none" stroke="${CREAM}" stroke-width="1.7" stroke-linecap="round"/>
    <circle cx="15.2" cy="12.4" r="1.3" fill="${CREAM}"/><circle cx="18" cy="10" r="1.3" fill="${CREAM}"/>`,
  gear: `
    <path d="M10.3 1.5h3.4l.6 2.7 1.9.8 2.4-1.5 2.4 2.4-1.5 2.4.8 1.9 2.7.6v3.4l-2.7.6-.8 1.9 1.5 2.4-2.4 2.4-2.4-1.5-1.9.8-.6 2.7h-3.4l-.6-2.7-1.9-.8-2.4 1.5-2.4-2.4 1.5-2.4-.8-1.9-2.7-.6v-3.4l2.7-.6.8-1.9-1.5-2.4 2.4-2.4 2.4 1.5 1.9-.8z" fill="currentColor"/>
    <circle cx="12" cy="12" r="3.6" fill="${CREAM}"/>`,
  infinity: `<path d="M12 12c-1.8-2.6-3.4-4.3-5.7-4.3A4.3 4.3 0 0 0 2 12a4.3 4.3 0 0 0 4.3 4.3c2.3 0 3.9-1.7 5.7-4.3zm0 0c1.8 2.6 3.4 4.3 5.7 4.3A4.3 4.3 0 0 0 22 12a4.3 4.3 0 0 0-4.3-4.3c-2.3 0-3.9 1.7-5.7 4.3z" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  // The enemy generator: a squat portal with a glowing eye and a crack on top.
  generator: `
    <path d="M3.5 21V10.5a8.5 8.5 0 0 1 17 0V21z" fill="currentColor"/>
    <path d="M7 21v-8.6a5 5 0 0 1 10 0V21z" fill="${INK}"/>
    <circle cx="12" cy="14.6" r="2.4" fill="${CREAM}"/>
    <circle cx="12" cy="14.6" r="1.1" fill="currentColor"/>
    <path d="M12 2.2l-1.2 2.6 1.9.9-1.1 2.3" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M2 21h20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  // A knocked-out automaton: a round head with crossed eyes.
  skull: `
    <path d="M12 2.5c-4.9 0-8.5 3.4-8.5 8 0 2.6 1.2 4.6 3 5.8V20a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-3.7c1.8-1.2 3-3.2 3-5.8 0-4.6-3.6-8-8.5-8z" fill="currentColor"/>
    <path d="M6.8 8.6l3 3m0-3l-3 3M14.2 8.6l3 3m0-3l-3 3" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M10 17.8v3.4M14 17.8v3.4" stroke="${INK}" stroke-width="1.3"/>`,
  pause: `<rect x="5" y="3.5" width="5" height="17" rx="1.8" fill="currentColor"/><rect x="14" y="3.5" width="5" height="17" rx="1.8" fill="currentColor"/>`,
  online: `
    <path d="M2.6 9.4a13.4 13.4 0 0 1 18.8 0M6 12.9a8.6 8.6 0 0 1 12 0M9.4 16.4a3.8 3.8 0 0 1 5.2 0" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>
    <circle cx="12" cy="19.9" r="2" fill="currentColor"/>`,
  // A microphone on its stand.
  mic: `
    <rect x="8.2" y="1.6" width="7.6" height="12.8" rx="3.8" fill="currentColor"/>
    <path d="M10.6 4.6v4.4" fill="none" stroke="${CREAM}" stroke-width="1.6" stroke-linecap="round" opacity=".75"/>
    <path d="M4.8 10.6a7.2 7.2 0 0 0 14.4 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M12 17.8v3.4M8.2 21.6h7.6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`,
  // The same, hollow and struck through: it reads on paper and on the night alike.
  micOff: `
    <rect x="9.1" y="2.7" width="5.8" height="10.6" rx="2.9" fill="none" stroke="currentColor" stroke-width="2.2"/>
    <path d="M4.8 10.6a7.2 7.2 0 0 0 14.4 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M12 17.8v3.4M8.2 21.6h7.6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M3.6 2.6l16.8 17.2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`,
  // A voice: three bars of sound, which dance while somebody speaks (.mc-voice in base.css).
  voice: `
    <rect class="mc-voice__bar" x="3" y="8" width="4.4" height="8" rx="2.2" fill="currentColor"/>
    <rect class="mc-voice__bar" x="9.8" y="3" width="4.4" height="18" rx="2.2" fill="currentColor"/>
    <rect class="mc-voice__bar" x="16.6" y="6" width="4.4" height="12" rx="2.2" fill="currentColor"/>`,
};

/** A fresh SVG element for an icon; it takes the text colour unless styled otherwise. */
export function icon(name: IconName, className = 'mc-icon'): SVGSVGElement {
  return svg(`<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`, className);
}

export type PortraitMood = 'human' | 'cpu';

/**
 * Portrait of a wind-up tin automaton in the colours of a seat. CPU players get
 * visor-like eyes so they can be told apart at a glance.
 */
export function portrait(look: SlotLook, mood: PortraitMood, className = 'mc-portrait'): SVGSVGElement {
  const eyes =
    mood === 'cpu'
      ? `<rect x="10.5" y="22.5" width="27" height="8" rx="4" fill="${INK}"/>
         <rect x="14" y="25" width="6.5" height="3" rx="1.5" fill="${look.light}"/>
         <rect x="27.5" y="25" width="6.5" height="3" rx="1.5" fill="${look.light}"/>`
      : `<circle cx="17" cy="26" r="5.4" fill="${CREAM}" stroke="${look.dark}" stroke-width="2"/>
         <circle cx="31" cy="26" r="5.4" fill="${CREAM}" stroke="${look.dark}" stroke-width="2"/>
         <circle cx="18.2" cy="26.6" r="2.4" fill="${INK}"/>
         <circle cx="29.8" cy="26.6" r="2.4" fill="${INK}"/>`;
  return svg(
    `<svg viewBox="0 0 48 48">
      <path d="M24 11V5.5" fill="none" stroke="${look.dark}" stroke-width="3" stroke-linecap="round"/>
      <circle cx="19.6" cy="5" r="3.1" fill="none" stroke="${look.dark}" stroke-width="2.6"/>
      <circle cx="28.4" cy="5" r="3.1" fill="none" stroke="${look.dark}" stroke-width="2.6"/>
      <rect x="5.5" y="10.5" width="37" height="33" rx="11" fill="${look.color}" stroke="${look.dark}" stroke-width="3"/>
      <path d="M12 21c0-4.2 2.8-6.2 6.5-6.2h7" fill="none" stroke="${look.light}" stroke-width="3" stroke-linecap="round" opacity=".85"/>
      ${eyes}
      <rect x="17" y="35" width="14" height="4" rx="2" fill="${look.dark}"/>
      <circle cx="10.5" cy="37" r="1.3" fill="${look.dark}"/>
      <circle cx="37.5" cy="37" r="1.3" fill="${look.dark}"/>
    </svg>`,
    className,
  );
}
