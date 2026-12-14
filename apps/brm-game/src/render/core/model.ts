/**
 * A tiny modelling kit: every prop of the game is assembled from primitive
 * shapes that are painted with a vertex colour and merged into one geometry,
 * so that a whole model costs a single draw call (or one InstancedMesh).
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  LatheGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type ColorRepresentation,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp01 } from './math';

const _color = new Color();
const _euler = new Euler();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();

/** Translation, XYZ Euler rotation and scale as a matrix (build-time helper: allocates). */
export function xf(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): Matrix4 {
  _quat.setFromEuler(_euler.set(rx, ry, rz));
  return new Matrix4().compose(_pos.set(x, y, z), _quat, _scale.set(sx, sy, sz));
}

/**
 * Turns a primitive into a model part: bakes the transform, paints every vertex
 * with `color` and normalises the attribute set (position, normal, uv, color;
 * non-indexed) so that parts can be merged. Takes ownership of `geometry`.
 */
export function part(geometry: BufferGeometry, color: ColorRepresentation, transform?: Matrix4): BufferGeometry {
  let g = geometry;
  if (geometry.index) {
    g = geometry.toNonIndexed();
    geometry.dispose();
  }
  if (transform) g.applyMatrix4(transform);
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
  }
  const count = g.getAttribute('position').count;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) g.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2));
  _color.set(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = _color.r;
    colors[i * 3 + 1] = _color.g;
    colors[i * 3 + 2] = _color.b;
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.clearGroups();
  return g;
}

/** Merges model parts into one geometry and disposes the parts. */
export function mergeParts(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts, false) as BufferGeometry | null;
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('mergeParts: parts with mismatching attributes');
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Darkens the vertex colours towards the bottom of a model: a baked hint of
 * ambient occlusion that keeps chunky shapes readable even without shadows.
 */
export function shadeVertical(
  geometry: BufferGeometry,
  y0: number,
  y1: number,
  bottom: number,
  top = 1,
): BufferGeometry {
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  for (let i = 0; i < position.count; i++) {
    const t = clamp01((position.getY(i) - y0) / (y1 - y0));
    const f = bottom + (top - bottom) * t * (2 - t);
    color.setXYZ(i, color.getX(i) * f, color.getY(i) * f, color.getZ(i) * f);
  }
  return geometry;
}

/** Remaps the UVs of a part into a sub-rectangle of the texture (for atlases). */
export function remapUv(geometry: BufferGeometry, u0: number, v0: number, u1: number, v1: number): BufferGeometry {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  }
  return geometry;
}

// ───────────────────────────── primitives ─────────────────────────────

export function rbox(width: number, height: number, depth: number, radius: number, segments = 1): BufferGeometry {
  return new RoundedBoxGeometry(width, height, depth, segments, radius);
}

export function cyl(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radial = 14,
  open = false,
): BufferGeometry {
  return new CylinderGeometry(radiusTop, radiusBottom, height, radial, 1, open);
}

export function ball(radius: number, widthSegments = 14, heightSegments = 10): BufferGeometry {
  return new SphereGeometry(radius, widthSegments, heightSegments);
}

/** Upper half of a sphere, open at the bottom. */
export function dome(radius: number, widthSegments = 14, heightSegments = 6): BufferGeometry {
  return new SphereGeometry(radius, widthSegments, heightSegments, 0, Math.PI * 2, 0, Math.PI / 2);
}

export function torus(radius: number, tube: number, radial = 8, tubular = 18, arc = Math.PI * 2): BufferGeometry {
  return new TorusGeometry(radius, tube, radial, tubular, arc);
}

/** Solid of revolution around Y from a profile of [radius, y] pairs listed bottom to top. */
export function lathe(profile: readonly (readonly [number, number])[], segments = 16): BufferGeometry {
  return new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    segments,
  );
}

/**
 * Profile of a closed drum standing on y = 0: `radius` wide, `height` tall, with
 * rounded rims of radius `bevel` and an optional belly `bulge` at mid height.
 */
export function drumProfile(radius: number, height: number, bevel: number, bulge = 0, steps = 4): [number, number][] {
  const points: [number, number][] = [[0, 0]];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    points.push([radius - bevel + Math.sin(a) * bevel, bevel - Math.cos(a) * bevel]);
  }
  if (bulge !== 0) {
    const body = 5;
    for (let i = 1; i < body; i++) {
      const t = i / body;
      points.push([radius + Math.sin(t * Math.PI) * bulge, bevel + (height - 2 * bevel) * t]);
    }
  }
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    points.push([radius - bevel + Math.cos(a) * bevel, height - bevel + Math.sin(a) * bevel]);
  }
  points.push([0, height]);
  return points;
}
