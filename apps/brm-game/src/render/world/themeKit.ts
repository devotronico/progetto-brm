/**
 * What a theme has to provide: palettes for sky and light, the floor tile, the
 * wall and crate models, the materials of the stage and its own surroundings.
 * Kits are built once per renderer and reused by every round on that theme.
 */
import {
  BufferAttribute,
  BufferGeometry,
  MeshLambertMaterial,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import type { ThemeId } from '../../sim/types';
import type { Rng } from '../core/math';
import type { ResourceBag } from '../core/resources';

export interface SkyPalette {
  zenith: number;
  upper: number;
  horizon: number;
  /** Warm glow around the point where the sun went down. */
  glow: number;
  /** Colour of the haze just below the horizon. */
  haze: number;
  /** Colour straight down, behind the pits. */
  nadir: number;
  /** How bright the stars are (default 1, 0 = none). */
  stars?: number;
  /** A big body hanging in the sky, opposite the afterglow: a moon, or a planet with a ring. */
  orb?: { color: number; size: number; ring: boolean };
}

export interface LightPalette {
  keyColor: number;
  keyIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
}

/**
 * The ground below the stage (its shader is in grounds.ts, what stands on it in
 * land/): the fields around a town, the lawns of a park, the streets of a city or
 * the sea under the battle arenas, the soil of its world under every map of the
 * adventure (a foggy graveyard, the gravel of a hedge maze, a sea of clouds,
 * snow, the caves of a mine, sand, an alien planet, the valley of the castle, a
 * circuit board).
 */
export type GroundKind =
  | 'town'
  | 'park'
  | 'city'
  | 'water'
  | 'mist'
  | 'maze'
  | 'clouds'
  | 'snow'
  | 'cave'
  | 'dunes'
  | 'crater'
  | 'forest'
  | 'circuit';

export interface ThemeSpec {
  id: ThemeId;
  sky: SkyPalette;
  light: LightPalette;
  /** What lies far below the stage. */
  ground: GroundKind;
  /** The two instance tints of the floor checker (linear multipliers of the tile texture). */
  floorTintA: readonly [number, number, number];
  floorTintB: readonly [number, number, number];
  /** How floor tiles are turned: random quarter turns, or alternating with the checker. */
  floorTurn: 'random' | 'checker';
  /** Colours of the splinters a crate of this theme bursts into. */
  crateDebris: readonly number[];
  /**
   * Does the village festival (poles, string lights, pennants, lanterns) dress the
   * stage? The four village themes have it, the worlds of the adventure do not.
   */
  festive: boolean;
  /** Colours of the string-light bulbs (festive themes only). */
  bulbs: readonly number[];
  /** Colours of the pennants (festive themes only). */
  pennants: readonly number[];
}

/** One draw call of a model: all layers of a model share the same instance transforms. */
export interface ModelLayer {
  geometry: BufferGeometry;
  material: Material;
}

/** A model that fills one cell; the origin is the centre of the cell at floor level. */
export interface CellModel {
  layers: ModelLayer[];
  height: number;
  /** Random quarter turns per instance (off for models with a "front"). */
  turn: boolean;
}

/** Sizes of the stage of the current round, in world units. */
export interface StageLayout {
  cols: number;
  rows: number;
  /** Half extent of the grid (walls included). */
  halfX: number;
  halfZ: number;
  /** Width of the walkway around the outer walls. */
  apron: number;
  /** Half extent of the whole stage top. */
  outerX: number;
  outerZ: number;
}

export interface ThemeKit {
  spec: ThemeSpec;
  /** Floor slab: group 0 is the patterned top, group 1 the sides. */
  tile: { geometry: BufferGeometry; materials: Material[] };
  borderWall: CellModel;
  innerWall: CellModel;
  crate: CellModel;
  /** Stage frame: material of the walkway and of the plinth sides (1 world unit = 1 texture repeat). */
  stageTop: Material;
  stageSide: Material;
  /** Depth of the stage plinth below the floor. */
  stageDepth: number;
  /**
   * Builds the static dressing around the stage. Geometries created here are
   * registered in `bag` (they depend on the arena size and die with the round).
   */
  buildSurroundings(layout: StageLayout, rng: Rng, bag: ResourceBag): Object3D[];
}

export interface KitEnv {
  anisotropy: number;
  /** Bag that owns everything the kit creates (lives as long as the renderer). */
  bag: ResourceBag;
}

export const TILE_THICKNESS = 0.34;
const TILE_BEVEL = 0.04;

/**
 * Floor slab geometry: a 1 x 1 tile with a chamfered rim. Top at y = 0.
 * Group 0 = top face (textured), group 1 = chamfer and sides (plain).
 */
export function createTileGeometry(): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const quad = (
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    c: readonly [number, number, number],
    d: readonly [number, number, number],
    n: readonly [number, number, number],
    uv: readonly [number, number, number, number, number, number, number, number],
  ): void => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) normals.push(...n);
    uvs.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5], uv[0], uv[1], uv[4], uv[5], uv[6], uv[7]);
  };
  const t = 0.5 - TILE_BEVEL;
  quad([-t, 0, t], [t, 0, t], [t, 0, -t], [-t, 0, -t], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1]);
  const topVertices = positions.length / 3;
  const s = Math.SQRT1_2;
  const flat = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] as const;
  // Four sides, each a chamfer strip plus a vertical wall: rotate the +Z side around Y.
  for (let k = 0; k < 4; k++) {
    const cos = Math.round(Math.cos((k * Math.PI) / 2));
    const sin = Math.round(Math.sin((k * Math.PI) / 2));
    const rot = (x: number, y: number, z: number): [number, number, number] => [
      x * cos + z * sin,
      y,
      -x * sin + z * cos,
    ];
    quad(rot(-0.5, -TILE_BEVEL, 0.5), rot(0.5, -TILE_BEVEL, 0.5), rot(t, 0, t), rot(-t, 0, t), rot(0, s, s), flat);
    quad(
      rot(-0.5, -TILE_THICKNESS, 0.5),
      rot(0.5, -TILE_THICKNESS, 0.5),
      rot(0.5, -TILE_BEVEL, 0.5),
      rot(-0.5, -TILE_BEVEL, 0.5),
      rot(0, 0, 1),
      flat,
    );
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.addGroup(0, topVertices, 0);
  geometry.addGroup(topVertices, positions.length / 3 - topVertices, 1);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Lit, vertex-coloured material used by almost every static model. */
export function paintedMaterial(map: Texture | null = null): MeshLambertMaterial {
  return new MeshLambertMaterial({ vertexColors: true, map });
}

/** Builds the pair of tile materials from the floor texture and the colour of the slab sides. */
export function tileMaterials(map: Texture, sideColor: number, bag: ResourceBag): Material[] {
  return [bag.add(new MeshLambertMaterial({ map })), bag.add(new MeshLambertMaterial({ color: sideColor }))];
}
