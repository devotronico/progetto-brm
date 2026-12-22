import type { ArenaDef } from '../../sim/types';
import { svg } from './dom';
import { ENEMY_COLORS, PICKUP_COLORS } from './icons';

export interface MapTint {
  floor: string;
  wall: string;
  crate: string;
}

const DEFAULT_TINT: MapTint = { floor: '#ecd9b0', wall: '#4a3b5e', crate: '#c98a4b' };

/** A hint of each theme's palette; themes this table does not know use the default. */
const THEME_TINTS: Readonly<Record<string, MapTint>> = {
  piazza: DEFAULT_TINT,
  giardino: { floor: '#cfe3a1', wall: '#3f5a3a', crate: '#b9803f' },
  molo: { floor: '#c9d9e4', wall: '#33506b', crate: '#b88a55' },
  tetti: { floor: '#e9c4a8', wall: '#6b3b34', crate: '#a8703f' },
  cimitero: { floor: '#7e7972', wall: '#2e3140', crate: '#6b5a48' },
  villa: { floor: '#8a6f86', wall: '#3a2b4e', crate: '#a8713f' },
  napoli: { floor: '#857f7a', wall: '#a8663a', crate: '#c79a52' },
  fiaba: { floor: '#ecdcf4', wall: '#6a5a8c', crate: '#c08a5a' },
  miniera: { floor: '#6b5140', wall: '#33292b', crate: '#b5793e' },
  montagna: { floor: '#9fb0c4', wall: '#4d5f7c', crate: '#a8703f' },
  deserto: { floor: '#f2dcae', wall: '#a8743c', crate: '#8a5a32' },
  astronave: { floor: '#a2a8c0', wall: '#3a2f5c', crate: '#7a4fa8' },
  castello: { floor: '#a08d90', wall: '#3d1f2e', crate: '#8a2f3a' },
  laboratorio: { floor: '#a6b0c2', wall: '#2f3a44', crate: '#d0a13a' },
};

/** The colours a plan of an arena of that theme is drawn with (the mini map, the map editor). */
export const mapTint = (theme: string): MapTint => THEME_TINTS[theme] ?? DEFAULT_TINT;

const SPAWN_MARKS: ReadonlySet<string> = new Set(['1', '2', '3', '4']);

function square(cx: number, cy: number, inset: number): string {
  const side = 1 - inset * 2;
  return `M${cx + inset} ${cy + inset}h${side}v${side}h${-side}z`;
}

/**
 * A small top-down plan of an arena, drawn straight from its layout: walls,
 * the crates that are always there, the cells where a crate may appear, the
 * four spawn points - unless the map picks them every round - the pickups
 * placed by hand, as dots of their colour, and the enemies, as dark dots ringed in theirs.
 * A map of the adventure also shows its enemy generator (a ringed square in the
 * colour of its enemies) and its traps (small diamonds).
 */
export function miniMap(arena: ArenaDef): SVGSVGElement {
  const tint = mapTint(arena.theme);
  let walls = '';
  let crates = '';
  let maybeCrates = '';
  let spawns = '';
  const fixedSpawns = arena.spawnMode !== 'auto';
  arena.layout.forEach((row, cy) => {
    [...row].forEach((mark, cx) => {
      if (mark === '#') walls += square(cx, cy, 0);
      else if (mark === '+') crates += square(cx, cy, 0.12);
      else if (mark === '.') maybeCrates += square(cx, cy, 0.2);
      else if (SPAWN_MARKS.has(mark) && fixedSpawns) spawns += `<circle cx="${cx + 0.5}" cy="${cy + 0.5}" r=".32"/>`;
    });
  });
  const pickups =
    arena.lootMode === 'placed'
      ? (arena.pickups ?? [])
          .map(
            ({ cx, cy, kind }) => `<circle cx="${cx + 0.5}" cy="${cy + 0.5}" r=".26" fill="${PICKUP_COLORS[kind]}"/>`,
          )
          .join('')
      : '';
  const enemies = (arena.enemies ?? [])
    .map(
      ({ cx, cy, kind }) =>
        `<circle cx="${cx + 0.5}" cy="${cy + 0.5}" r=".3" fill="#2a1f3d" stroke="${ENEMY_COLORS[kind]}" stroke-width=".16"/>`,
    )
    .join('');
  const generator = arena.generator
    ? `<rect x="${arena.generator.cx + 0.1}" y="${arena.generator.cy + 0.1}" width=".8" height=".8" rx=".18" fill="#2a1f3d" stroke="${ENEMY_COLORS[arena.generator.kind]}" stroke-width=".18"/>`
    : '';
  const traps = (arena.traps ?? [])
    .map(({ cx, cy }) => `<path d="M${cx + 0.5} ${cy + 0.18}l.32 .32l-.32 .32l-.32 -.32z"/>`)
    .join('');
  return svg(
    `<svg viewBox="0 0 ${arena.cols} ${arena.rows}" preserveAspectRatio="xMidYMid meet">
      <rect width="${arena.cols}" height="${arena.rows}" fill="${tint.floor}"/>
      <path d="${maybeCrates}" fill="${tint.crate}" opacity=".5"/>
      <path d="${crates}" fill="${tint.crate}"/>
      <path d="${walls}" fill="${tint.wall}" shape-rendering="crispEdges"/>
      <g fill="#fff4dc" stroke="#2a1f3d" stroke-width=".14">${spawns}</g>
      <g stroke="#2a1f3d" stroke-width=".1">${pickups}</g>
      ${enemies}
      ${generator}
      <g fill="#ff4f3a" stroke="#2a1f3d" stroke-width=".08">${traps}</g>
    </svg>`,
    'mc-minimap',
  );
}
