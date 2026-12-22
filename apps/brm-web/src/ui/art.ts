/**
 * Inline SVG art. The pickup icons, the automaton portrait and the "online" icon are
 * copied from the game (apps/brm-game/src/app/ui/icons.ts), so the page shows the same
 * pictures the player meets in the HUD, in the lobby and in an online room; crate and
 * charge are drawn for the practice field.
 * Every function returns markup: `svg()` turns it into an element.
 */
import type { PickupKind, SeatLook } from '../content/game';
import { PICKUPS } from '../content/game';

const INK = '#2a1f3d';
const CREAM = '#fff4dc';

const PICKUP_ICONS: Readonly<Record<PickupKind, string>> = {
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
};

/** Turns markup with a single root `<svg>` into an element. */
export function svg(markup: string, className?: string): SVGSVGElement {
  const template = document.createElement('template');
  template.innerHTML = markup.trim();
  const element = template.content.firstElementChild;
  if (!(element instanceof SVGSVGElement)) throw new Error('svg(): the markup must be a single <svg> element');
  element.setAttribute('aria-hidden', 'true');
  element.setAttribute('focusable', 'false');
  if (className) element.setAttribute('class', className);
  return element;
}

/** A pickup as the field shows it: a cream token ringed in the pickup's colour. */
export function pickupToken(kind: PickupKind): string {
  const color = PICKUPS[kind].color;
  return `<svg viewBox="0 0 40 40" style="color:${color}">
    <circle cx="20" cy="21.5" r="16.5" fill="${INK}" opacity=".28"/>
    <circle cx="20" cy="19.5" r="16" fill="${CREAM}" stroke="${INK}" stroke-width="2.2"/>
    <circle cx="20" cy="19.5" r="12.6" fill="none" stroke="currentColor" stroke-width="3"/>
    <svg x="9" y="8.5" width="22" height="22" viewBox="0 0 24 24">${PICKUP_ICONS[kind]}</svg>
  </svg>`;
}

/**
 * Portrait of a wind-up tin automaton in the colours of a seat. CPU players get
 * visor-like eyes so they can be told apart at a glance (as in the game).
 */
export function portrait(look: SeatLook, mood: 'human' | 'cpu'): string {
  const eyes =
    mood === 'cpu'
      ? `<rect x="10.5" y="22.5" width="27" height="8" rx="4" fill="${INK}"/>
         <rect x="14" y="25" width="6.5" height="3" rx="1.5" fill="${look.light}"/>
         <rect x="27.5" y="25" width="6.5" height="3" rx="1.5" fill="${look.light}"/>`
      : `<circle cx="17" cy="26" r="5.4" fill="${CREAM}" stroke="${look.dark}" stroke-width="2"/>
         <circle cx="31" cy="26" r="5.4" fill="${CREAM}" stroke="${look.dark}" stroke-width="2"/>
         <circle cx="18.2" cy="26.6" r="2.4" fill="${INK}"/>
         <circle cx="29.8" cy="26.6" r="2.4" fill="${INK}"/>`;
  return `<svg viewBox="0 0 48 48">
    <path d="M24 11V5.5" fill="none" stroke="${look.dark}" stroke-width="3" stroke-linecap="round"/>
    <circle cx="19.6" cy="5" r="3.1" fill="none" stroke="${look.dark}" stroke-width="2.6"/>
    <circle cx="28.4" cy="5" r="3.1" fill="none" stroke="${look.dark}" stroke-width="2.6"/>
    <rect x="5.5" y="10.5" width="37" height="33" rx="11" fill="${look.color}" stroke="${look.dark}" stroke-width="3"/>
    <path d="M12 21c0-4.2 2.8-6.2 6.5-6.2h7" fill="none" stroke="${look.light}" stroke-width="3" stroke-linecap="round" opacity=".85"/>
    ${eyes}
    <rect x="17" y="35" width="14" height="4" rx="2" fill="${look.dark}"/>
    <circle cx="10.5" cy="37" r="1.3" fill="${look.dark}"/>
    <circle cx="37.5" cy="37" r="1.3" fill="${look.dark}"/>
  </svg>`;
}

/** The waves of a wireless signal: the game marks with it the players of the other computers and the invitation link. */
export function onlineIcon(): string {
  return `<svg viewBox="0 0 24 24">
    <path d="M2.6 9.4a13.4 13.4 0 0 1 18.8 0M6 12.9a8.6 8.6 0 0 1 12 0M9.4 16.4a3.8 3.8 0 0 1 5.2 0" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>
    <circle cx="12" cy="19.9" r="2" fill="currentColor"/>
  </svg>`;
}

/** A microphone on its stand: the game marks with it the players who can be heard. */
export function micIcon(): string {
  return `<svg viewBox="0 0 24 24">
    <rect x="8.2" y="1.6" width="7.6" height="12.8" rx="3.8" fill="currentColor"/>
    <path d="M10.6 4.6v4.4" fill="none" stroke="${CREAM}" stroke-width="1.6" stroke-linecap="round" opacity=".75"/>
    <path d="M4.8 10.6a7.2 7.2 0 0 0 14.4 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M12 17.8v3.4M8.2 21.6h7.6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`;
}

/** A wooden crate of fireworks, two rockets poking out of the lid. */
export function crate(): string {
  return `<svg viewBox="0 0 40 40">
    <path d="M13 9.5l2.6-7.2 2.6 7.2z" fill="#f0503c" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M22.4 9.5l2.4-6 2.4 6z" fill="#3d8bff" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <rect x="4" y="13" width="32" height="24" rx="3" fill="#b9793c" stroke="${INK}" stroke-width="2.2"/>
    <rect x="4" y="8" width="32" height="8.5" rx="2.6" fill="#e2a868" stroke="${INK}" stroke-width="2.2"/>
    <path d="M5.4 22h29.2M5.4 29.5h29.2" stroke="#8a5224" stroke-width="1.6"/>
    <path d="M9 14.5v21M31 14.5v21" stroke="#8a5224" stroke-width="2.4" opacity=".75"/>
    <path d="M20 19.2l1.5 3.6 3.6 1.5-3.6 1.5-1.5 3.6-1.5-3.6-3.6-1.5 3.6-1.5z" fill="${INK}" opacity=".32"/>
  </svg>`;
}

/** Start, control point and end of the fuse of a charge, in the 40 × 40 box of `charge()`. */
export const FUSE: readonly [readonly [number, number], readonly [number, number], readonly [number, number]] = [
  [20, 12],
  [20.5, 4],
  [28, 3.5],
];

/** A standing mortaretto: red tube, cream bands, a fuse that `fuseShape` shortens. */
export function charge(): string {
  const [[sx, sy], [cx, cy], [ex, ey]] = FUSE;
  return `<svg viewBox="0 0 40 40" class="charge">
    <ellipse cx="20" cy="36" rx="10.5" ry="2.6" fill="${INK}" opacity=".3"/>
    <g class="charge__body">
      <rect x="11" y="12" width="18" height="24" rx="5" fill="#ff5a3c" stroke="${INK}" stroke-width="2.2"/>
      <rect x="12.1" y="17" width="15.8" height="3.4" fill="${CREAM}" opacity=".85"/>
      <rect x="12.1" y="26" width="15.8" height="3.4" fill="${CREAM}" opacity=".85"/>
      <path d="M14.5 15.5v17" stroke="#ffb3a6" stroke-width="2" stroke-linecap="round" opacity=".7"/>
    </g>
    <path class="charge__fuse" d="M${sx} ${sy}Q${cx} ${cy} ${ex} ${ey}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
    <g class="charge__spark" transform="translate(${ex} ${ey})">
      <circle r="5.5" fill="#ff7a2f" opacity=".55"/>
      <g class="charge__flare">
        <path d="M0-5.5l1.3 3.2 3.2-1.3-1.3 3.2 3.2 1.3-3.2 1.3 1.3 3.2-3.2-1.3L0 5.5l-1.3-3.2-3.2 1.3 1.3-3.2-3.2-1.3 3.2-1.3-1.3-3.2 3.2 1.3z" fill="#ffd23f" stroke="${INK}" stroke-width=".8" stroke-linejoin="round"/>
        <circle r="1.5" fill="#fff"/>
      </g>
    </g>
  </svg>`;
}

/**
 * The fuse of a charge burnt down to `left` (1 = whole, 0 = gone): the path from the
 * tube to the spark, and where the spark sits. De Casteljau split of the quadratic curve.
 */
export function fuseShape(left: number): { d: string; x: number; y: number } {
  const t = Math.min(1, Math.max(0, left));
  const [[x0, y0], [x1, y1], [x2, y2]] = FUSE;
  const qx = x0 + (x1 - x0) * t;
  const qy = y0 + (y1 - y0) * t;
  const rx = x1 + (x2 - x1) * t;
  const ry = y1 + (y2 - y1) * t;
  const x = qx + (rx - qx) * t;
  const y = qy + (ry - qy) * t;
  const r = (n: number): number => Math.round(n * 100) / 100;
  return { d: `M${x0} ${y0}Q${r(qx)} ${r(qy)} ${r(x)} ${r(y)}`, x: r(x), y: r(y) };
}

export function keyboardIcon(): string {
  return `<svg viewBox="0 0 24 24">
    <rect x="1.5" y="5" width="21" height="14" rx="3" fill="currentColor"/>
    <g fill="${CREAM}">
      <rect x="4.5" y="8" width="3" height="3" rx=".8"/><rect x="8.9" y="8" width="3" height="3" rx=".8"/>
      <rect x="13.3" y="8" width="3" height="3" rx=".8"/><rect x="17.7" y="8" width="2.3" height="3" rx=".8"/>
      <rect x="6.5" y="13" width="11" height="3" rx=".8"/>
    </g>
  </svg>`;
}

export function gamepadIcon(): string {
  return `<svg viewBox="0 0 24 24">
    <path d="M7 6h10c3.2 0 5.5 2.6 5.5 6.2 0 2.9-.9 5.8-3 5.8-1.5 0-2.3-1.5-3.3-3H7.8c-1 1.5-1.8 3-3.3 3-2.1 0-3-2.9-3-5.8C1.5 8.6 3.8 6 7 6z" fill="currentColor"/>
    <path d="M7.8 9v4.4M5.6 11.2H10" fill="none" stroke="${CREAM}" stroke-width="1.7" stroke-linecap="round"/>
    <circle cx="15.2" cy="12.4" r="1.3" fill="${CREAM}"/><circle cx="18" cy="10" r="1.3" fill="${CREAM}"/>
  </svg>`;
}
