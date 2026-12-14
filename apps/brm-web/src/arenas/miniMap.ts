/**
 * A small top-down plan of an arena, drawn straight from its layout like the lobby's mini
 * map in the game (apps/brm-game/src/app/ui/miniMap.ts): walls, the crates that are always
 * there, the cells where a crate may appear and the four spawn points.
 */
import type { ArenaPlan, ThemeId } from '../content/game';

interface MapTint {
  readonly floor: string;
  readonly wall: string;
  readonly crate: string;
}

/** A hint of each theme's palette, as in the game. */
const THEME_TINTS: Readonly<Record<ThemeId, MapTint>> = {
  piazza: { floor: '#ecd9b0', wall: '#4a3b5e', crate: '#c98a4b' },
  giardino: { floor: '#cfe3a1', wall: '#3f5a3a', crate: '#b9803f' },
  molo: { floor: '#c9d9e4', wall: '#33506b', crate: '#b88a55' },
  tetti: { floor: '#e9c4a8', wall: '#6b3b34', crate: '#a8703f' },
};

const SPAWN_MARKS: ReadonlySet<string> = new Set(['1', '2', '3', '4']);

function square(cx: number, cy: number, inset: number): string {
  const side = 1 - inset * 2;
  return `M${cx + inset} ${cy + inset}h${side}v${side}h${-side}z`;
}

export function miniMap(arena: ArenaPlan): string {
  const tint = THEME_TINTS[arena.theme];
  let walls = '';
  let crates = '';
  let maybeCrates = '';
  let spawns = '';
  arena.layout.forEach((row, cy) => {
    [...row].forEach((mark, cx) => {
      if (mark === '#') walls += square(cx, cy, 0);
      else if (mark === '+') crates += square(cx, cy, 0.12);
      else if (mark === '.') maybeCrates += square(cx, cy, 0.2);
      else if (SPAWN_MARKS.has(mark)) spawns += `<circle cx="${cx + 0.5}" cy="${cy + 0.5}" r=".32"/>`;
    });
  });
  return `<svg viewBox="0 0 ${arena.cols} ${arena.rows}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <rect width="${arena.cols}" height="${arena.rows}" fill="${tint.floor}"/>
    <path d="${maybeCrates}" fill="${tint.crate}" opacity=".5"/>
    <path d="${crates}" fill="${tint.crate}"/>
    <path d="${walls}" fill="${tint.wall}" shape-rendering="crispEdges"/>
    <g fill="#fff4dc" stroke="#2a1f3d" stroke-width=".14">${spawns}</g>
  </svg>`;
}
