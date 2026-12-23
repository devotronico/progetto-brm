/**
 * A low-poly modeller for the land that lies around and below the stage. The
 * props of the game are merged from three.js primitives (core/model.ts); a land
 * has thousands of shapes, so here every face is written straight into growing
 * typed arrays. Three streams come out of it, each a single draw call:
 *
 * - solid: opaque shapes, lit by the land material;
 * - decal: flat shapes blended over the ground - roads, shadows, pools of light;
 * - glow: points that always face the camera - halos, smoke, fireflies.
 *
 * Everything is modelled in the space of the land: y = 0 is its ground.
 */
import { BufferAttribute, BufferGeometry, Matrix4 } from 'three';
import { TAU, clamp01, hash2, smoothstep, type Rng } from '../../core/math';

/** Surface patterns drawn by the land material on top of the vertex colour (see shaders.ts). */
export const PAT = {
  plain: 0,
  tiles: 1,
  leaves: 2,
  planks: 3,
  bricks: 4,
  windows: 5,
  water: 6,
  rock: 7,
  panels: 8,
  stripes: 9,
  grass: 10,
  sand: 11,
  snow: 12,
  cobbles: 13,
  shutters: 14,
} as const;

/** How many moving parts a land can have (size of the matrix array in the shaders, slot 0 is the still land). */
export const MAX_RIGS = 28;

/** Places a moving part: writes its matrix for the given time. */
export type RigMotion = (matrix: Matrix4, time: number) => void;

/** Kinds of glow points. */
export const GLOW = { halo: 0, smoke: 1, wander: 2, blink: 3 } as const;

export interface ShapeOptions {
  /** Colour of the top face, when it differs from the sides. */
  top?: number;
  /** Surface pattern of the sides (and of the top, unless `topPat` says otherwise). */
  pat?: number;
  topPat?: number;
  /** 0 = lit by the land, 1 = shines on its own. With the window patterns: which windows are lit. */
  glow?: number;
  /** Brightness of the foot of the shape: a baked hint of ambient occlusion. */
  ao?: number;
  /** Size of one window cell (window patterns only). */
  cell?: readonly [number, number];
}

export interface BallOptions extends ShapeOptions {
  /** Slices around and stacks from top to bottom. */
  around?: number;
  stacks?: number;
  /** Only the upper half. */
  half?: boolean;
}

export type Point2 = readonly [number, number];
export type Point3 = readonly [number, number, number];

// ───────────────────────────── colours ─────────────────────────────

/** Scales a colour in sRGB: below 1 darker, above 1 lighter (clipped). */
export function tone(color: number, factor: number): number {
  const f = (shift: number): number => Math.min(255, Math.round(((color >> shift) & 255) * factor)) << shift;
  return f(16) | f(8) | f(0);
}

export function blend(a: number, b: number, t: number): number {
  const f = (shift: number): number => {
    const from = (a >> shift) & 255;
    return Math.round(from + (((b >> shift) & 255) - from) * t) << shift;
  };
  return f(16) | f(8) | f(0);
}

/** One of the colours, a little lighter or darker every time. */
export function pickTone(rng: Rng, colors: readonly number[], spread = 0.08): number {
  return tone(rng.pick(colors), 1 + rng.signed() * spread);
}

// ───────────────────────────── noise ─────────────────────────────

/** Smooth value noise in [0, 1]. */
export function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// ───────────────────────────── streams ─────────────────────────────

/** Growing vertex and index arrays of one indexed geometry. */
class Stream {
  vertices = 0;
  indices = 0;
  position = new Float32Array(3 * 8192);
  uv = new Float32Array(2 * 8192);
  normal = new Int8Array(4 * 8192);
  color = new Uint8Array(4 * 8192);
  lamp = new Uint8Array(4 * 8192);
  index = new Uint32Array(6 * 8192);

  reserve(vertices: number, indices: number): void {
    if ((this.vertices + vertices) * 3 > this.position.length) {
      const grow = <T extends Float32Array | Int8Array | Uint8Array>(from: T, to: T): T => {
        to.set(from as never);
        return to;
      };
      const n = Math.max(this.vertices + vertices, (this.position.length / 3) * 2);
      this.position = grow(this.position, new Float32Array(3 * n));
      this.uv = grow(this.uv, new Float32Array(2 * n));
      this.normal = grow(this.normal, new Int8Array(4 * n));
      this.color = grow(this.color, new Uint8Array(4 * n));
      this.lamp = grow(this.lamp, new Uint8Array(4 * n));
    }
    if (this.indices + indices > this.index.length) {
      const next = new Uint32Array(Math.max(this.indices + indices, this.index.length * 2));
      next.set(this.index);
      this.index = next;
    }
  }

  build(): BufferGeometry | null {
    if (this.indices === 0) return null;
    const n = this.vertices;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.position.slice(0, n * 3), 3));
    geometry.setAttribute('uv', new BufferAttribute(this.uv.slice(0, n * 2), 2));
    geometry.setAttribute('aNormal', new BufferAttribute(this.normal.slice(0, n * 4), 4, true));
    geometry.setAttribute('aColor', new BufferAttribute(this.color.slice(0, n * 4), 4, true));
    geometry.setAttribute('aLamp', new BufferAttribute(this.lamp.slice(0, n * 4), 4, true));
    geometry.setIndex(new BufferAttribute(this.index.slice(0, this.indices), 1));
    return geometry;
  }
}

/** A light that the lamps of the land throw on what stands around them (baked into the vertices). */
interface LampLight {
  /** Moving part it belongs to, 0 for the still land. */
  rig: number;
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  reach: number;
}

/** Where the light comes from (the key light of the stage): shadows on the ground point the other way. */
const SHADOW_X = 0.52;
const SHADOW_Z = -0.6;

const toLinear = (c: number): number => c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878);

export interface LandGeometries {
  solid: BufferGeometry | null;
  decal: BufferGeometry | null;
  glow: BufferGeometry | null;
}

// ───────────────────────────── builder ─────────────────────────────

export class LandBuilder {
  readonly rng: Rng;
  /** Height of the ground at a point; flat by default. */
  ground: (x: number, z: number) => number = () => 0;
  readonly rigs: RigMotion[] = [];

  private readonly solid = new Stream();
  private readonly decal = new Stream();
  private readonly lamps: LampLight[] = [];
  private readonly glowPlace: number[] = [];
  private readonly glowColor: number[] = [];
  private readonly glowTrait: number[] = [];
  private rigIndex = 0;
  /** Current frame: rotation and scale (row by row), then the origin. */
  private m: number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

  constructor(rng: Rng) {
    this.rng = rng;
  }

  // ───────────── frames ─────────────

  /** Draws in a frame standing on the ground at (x, z), turned by `yaw`. */
  at(x: number, z: number, yaw: number, draw: () => void, scale = 1): void {
    this.inFrame(x, this.rigIndex === 0 ? this.ground(x, z) : 0, z, yaw, draw, scale);
  }

  /** Draws in a frame inside the current one; `pitch` and `roll` tilt it. */
  inFrame(x: number, y: number, z: number, yaw: number, draw: () => void, scale = 1, pitch = 0, roll = 0): void {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    // yaw * pitch * roll, times the scale.
    const r = [
      (cy * cr + sy * sp * sr) * scale,
      (-cy * sr + sy * sp * cr) * scale,
      sy * cp * scale,
      cp * sr * scale,
      cp * cr * scale,
      -sp * scale,
      (-sy * cr + cy * sp * sr) * scale,
      (sy * sr + cy * sp * cr) * scale,
      cy * cp * scale,
    ];
    const a = this.m;
    const mul = (i: number, j: number): number => a[i * 3] * r[j] + a[i * 3 + 1] * r[j + 3] + a[i * 3 + 2] * r[j + 6];
    this.m = [
      mul(0, 0),
      mul(0, 1),
      mul(0, 2),
      mul(1, 0),
      mul(1, 1),
      mul(1, 2),
      mul(2, 0),
      mul(2, 1),
      mul(2, 2),
      a[0] * x + a[1] * y + a[2] * z + a[9],
      a[3] * x + a[4] * y + a[5] * z + a[10],
      a[6] * x + a[7] * y + a[8] * z + a[11],
    ];
    draw();
    this.m = a;
  }

  /** Draws a moving part around its own origin; `motion` places it every frame. */
  rig(motion: RigMotion, draw: () => void): void {
    if (this.rigs.length >= MAX_RIGS - 1) throw new Error('LandBuilder: too many moving parts');
    this.rigs.push(motion);
    const { m, rigIndex } = this;
    this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    this.rigIndex = this.rigs.length;
    draw();
    this.m = m;
    this.rigIndex = rigIndex;
  }

  // ───────────── vertices ─────────────

  private put(
    s: Stream,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    pattern: number,
    color: number,
    shade: number,
    alpha: number,
    u: number,
    v: number,
  ): number {
    const { m } = this;
    const i = s.vertices++;
    s.position[i * 3] = m[0] * x + m[1] * y + m[2] * z + m[9];
    s.position[i * 3 + 1] = m[3] * x + m[4] * y + m[5] * z + m[10];
    s.position[i * 3 + 2] = m[6] * x + m[7] * y + m[8] * z + m[11];
    s.uv[i * 2] = u;
    s.uv[i * 2 + 1] = v;
    const wx = m[0] * nx + m[1] * ny + m[2] * nz;
    const wy = m[3] * nx + m[4] * ny + m[5] * nz;
    const wz = m[6] * nx + m[7] * ny + m[8] * nz;
    const l = 127 / (Math.hypot(wx, wy, wz) || 1);
    s.normal[i * 4] = wx * l;
    s.normal[i * 4 + 1] = wy * l;
    s.normal[i * 4 + 2] = wz * l;
    s.normal[i * 4 + 3] = pattern;
    s.color[i * 4] = Math.min(255, ((color >> 16) & 255) * shade);
    s.color[i * 4 + 1] = Math.min(255, ((color >> 8) & 255) * shade);
    s.color[i * 4 + 2] = Math.min(255, (color & 255) * shade);
    s.color[i * 4 + 3] = clamp01(alpha) * 255;
    s.lamp[i * 4 + 3] = this.rigIndex;
    return i;
  }

  private tie(s: Stream, a: number, b: number, c: number): void {
    s.index[s.indices++] = a;
    s.index[s.indices++] = b;
    s.index[s.indices++] = c;
  }

  // ───────────── solid shapes ─────────────

  /**
   * A flat four-sided face, corners counter-clockwise seen from outside, the first
   * two at its foot. `u` and `v` are its sizes in pattern units.
   */
  quad(
    a: Point3,
    b: Point3,
    c: Point3,
    d: Point3,
    color: number,
    o: { pat?: number; glow?: number; foot?: number; head?: number; u?: number; v?: number } = {},
  ): void {
    const s = this.solid;
    s.reserve(4, 6);
    const ux = c[0] - a[0];
    const uy = c[1] - a[1];
    const uz = c[2] - a[2];
    const vx = d[0] - b[0];
    const vy = d[1] - b[1];
    const vz = d[2] - b[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const pat = o.pat ?? 0;
    const glow = o.glow ?? 0;
    const foot = o.foot ?? 1;
    const head = o.head ?? 1;
    const u = o.u ?? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const v = o.v ?? Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const i = this.put(s, a[0], a[1], a[2], nx, ny, nz, pat, color, foot, glow, 0, 0);
    this.put(s, b[0], b[1], b[2], nx, ny, nz, pat, color, foot, glow, u, 0);
    this.put(s, c[0], c[1], c[2], nx, ny, nz, pat, color, head, glow, u, v);
    this.put(s, d[0], d[1], d[2], nx, ny, nz, pat, color, head, glow, 0, v);
    this.tie(s, i, i + 1, i + 2);
    this.tie(s, i, i + 2, i + 3);
  }

  tri(a: Point3, b: Point3, c: Point3, color: number, o: { pat?: number; glow?: number; shade?: number } = {}): void {
    const s = this.solid;
    s.reserve(3, 3);
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const pat = o.pat ?? 0;
    const glow = o.glow ?? 0;
    const shade = o.shade ?? 1;
    const i = this.put(s, a[0], a[1], a[2], nx, ny, nz, pat, color, shade, glow, a[0] + a[2], a[1]);
    this.put(s, b[0], b[1], b[2], nx, ny, nz, pat, color, shade, glow, b[0] + b[2], b[1]);
    this.put(s, c[0], c[1], c[2], nx, ny, nz, pat, color, shade, glow, c[0] + c[2], c[1]);
    this.tie(s, i, i + 1, i + 2);
  }

  /** A box standing on (x, y, z). */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, o: ShapeOptions = {}): void {
    this.frustum(x, y, z, w, d, w, d, h, color, o);
  }

  /** A box whose top (w1 x d1) differs from its foot (w0 x d0): towers, plinths, hipped roofs, pyramids. */
  frustum(
    x: number,
    y: number,
    z: number,
    w0: number,
    d0: number,
    w1: number,
    d1: number,
    h: number,
    color: number,
    o: ShapeOptions = {},
  ): void {
    const pat = o.pat ?? 0;
    const glow = o.glow ?? 0;
    const foot = o.ao ?? 0.74;
    const windows = pat === PAT.windows || pat === PAT.shutters;
    const cell = o.cell ?? [0.62, 0.78];
    const across = (size: number): number => (windows ? Math.max(1, Math.round(size / cell[0])) : size);
    const up = windows ? Math.max(1, Math.round(h / cell[1])) : Math.hypot(h, (d0 - d1) / 2);
    const [a, b, c, e] = [x - w0 / 2, x + w0 / 2, z - d0 / 2, z + d0 / 2];
    const [p, q, r, t] = [x - w1 / 2, x + w1 / 2, z - d1 / 2, z + d1 / 2];
    const top = y + h;
    const side = { pat, glow, foot, v: up };
    this.quad([a, y, e], [b, y, e], [q, top, t], [p, top, t], color, { ...side, u: across(w0) });
    this.quad([b, y, e], [b, y, c], [q, top, r], [q, top, t], color, { ...side, u: across(d0) });
    this.quad([b, y, c], [a, y, c], [p, top, r], [q, top, r], color, { ...side, u: across(w0) });
    this.quad([a, y, c], [a, y, e], [p, top, t], [p, top, r], color, { ...side, u: across(d0) });
    if (w1 > 0 && d1 > 0) {
      this.quad([p, top, t], [q, top, t], [q, top, r], [p, top, r], o.top ?? color, {
        pat: o.topPat ?? (windows ? PAT.plain : pat),
        glow: windows ? 0 : glow,
      });
    }
  }

  /** A pitched roof over a w x d body, its ridge along x; `wall` closes the two gables. */
  gable(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    color: number,
    o: { over?: number; wall?: number; pat?: number; far?: number } = {},
  ): void {
    const over = o.over ?? 0.16;
    const pat = o.pat ?? PAT.tiles;
    const drop = (over * h) / (d / 2);
    const [a, b] = [x - w / 2 - over, x + w / 2 + over];
    const [c, e] = [z - d / 2 - over, z + d / 2 + over];
    const top = y + h;
    this.quad([a, y - drop, e], [b, y - drop, e], [b, top, z], [a, top, z], color, { pat, foot: 0.86 });
    this.quad([b, y - drop, c], [a, y - drop, c], [a, top, z], [b, top, z], o.far ?? color, { pat, foot: 0.86 });
    if (o.wall !== undefined) {
      const [p, q] = [x - w / 2, x + w / 2];
      this.tri([q, y, z + d / 2], [q, y, z - d / 2], [q, top - 0.02, z], o.wall);
      this.tri([p, y, z - d / 2], [p, y, z + d / 2], [p, top - 0.02, z], o.wall);
    }
  }

  /** A standing drum, cone or tapered post. */
  cyl(
    x: number,
    y: number,
    z: number,
    r0: number,
    r1: number,
    h: number,
    color: number,
    o: ShapeOptions & { sides?: number; flat?: boolean; turn?: number; cap?: boolean } = {},
  ): void {
    const s = this.solid;
    const n = o.sides ?? 8;
    const pat = o.pat ?? 0;
    const glow = o.glow ?? 0;
    const foot = o.ao ?? 0.74;
    const windows = pat === PAT.windows || pat === PAT.shutters;
    const cell = o.cell ?? [0.62, 0.78];
    const round = windows ? Math.max(1, Math.round((TAU * r0) / cell[0])) : TAU * Math.max(r0, r1);
    const up = windows ? Math.max(1, Math.round(h / cell[1])) : Math.hypot(h, r0 - r1);
    const slope = (r0 - r1) / (h || 1);
    const turn = o.turn ?? 0;
    s.reserve(n * 4 + n + 1, n * 9);
    if (o.flat) {
      for (let i = 0; i < n; i++) {
        const a0 = turn + (i / n) * TAU;
        const a1 = turn + ((i + 1) / n) * TAU;
        const p0: Point3 = [x + Math.sin(a0) * r0, y, z + Math.cos(a0) * r0];
        const p1: Point3 = [x + Math.sin(a1) * r0, y, z + Math.cos(a1) * r0];
        const q0: Point3 = [x + Math.sin(a0) * r1, y + h, z + Math.cos(a0) * r1];
        const q1: Point3 = [x + Math.sin(a1) * r1, y + h, z + Math.cos(a1) * r1];
        if (r1 > 0) this.quad(p0, p1, q1, q0, color, { pat, glow, foot, u: round / n, v: up });
        else this.tri(p0, p1, q0, color, { pat, glow, shade: (foot + 1) / 2 });
      }
    } else {
      const base = s.vertices;
      for (let i = 0; i <= n; i++) {
        const a = turn + (i / n) * TAU;
        const sin = Math.sin(a);
        const cos = Math.cos(a);
        const u = (i / n) * round;
        this.put(s, x + sin * r0, y, z + cos * r0, sin, slope, cos, pat, color, foot, glow, u, 0);
        this.put(s, x + sin * r1, y + h, z + cos * r1, sin, slope, cos, pat, color, 1, glow, u, up);
      }
      for (let i = 0; i < n; i++) {
        const k = base + i * 2;
        this.tie(s, k, k + 2, k + 3);
        if (r1 > 0) this.tie(s, k, k + 3, k + 1);
      }
    }
    if (r1 > 0 && o.cap !== false) {
      this.disc(x, y + h, z, r1, r1, o.top ?? color, {
        sides: n,
        turn,
        pat: o.topPat ?? (windows ? PAT.plain : pat),
        glow: windows ? 0 : glow,
      });
    }
  }

  /** A flat polygon facing up. */
  disc(
    x: number,
    y: number,
    z: number,
    rx: number,
    rz: number,
    color: number,
    o: {
      sides?: number;
      turn?: number;
      pat?: number;
      glow?: number;
      rim?: number;
      wobble?: number;
      seed?: number;
    } = {},
  ): void {
    const s = this.solid;
    const n = o.sides ?? 12;
    const pat = o.pat ?? 0;
    const glow = o.glow ?? 0;
    const turn = o.turn ?? 0;
    const wobble = o.wobble ?? 0;
    s.reserve(n + 1, n * 3);
    const c = this.put(s, x, y, z, 0, 1, 0, pat, color, 1, glow, x, z);
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU;
      const k = 1 + (wobble > 0 ? (hash2(i * 7 + (o.seed ?? 0), 31) - 0.5) * 2 * wobble : 0);
      const px = x + Math.sin(a) * rx * k;
      const pz = z + Math.cos(a) * rz * k;
      this.put(s, px, y, pz, 0, 1, 0, pat, color, o.rim ?? 1, glow, px, pz);
    }
    for (let i = 0; i < n; i++) this.tie(s, c, c + 1 + i, c + 1 + ((i + 1) % n));
  }

  /** An ellipsoid, darker below and lighter on top. */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: number, o: BallOptions = {}): void {
    const s = this.solid;
    const n = o.around ?? 8;
    const k = o.stacks ?? (o.half ? 3 : 5);
    const pat = o.pat ?? 0;
    const glow = o.glow ?? 0;
    const foot = o.ao ?? 0.62;
    const end = o.half ? Math.PI / 2 : Math.PI;
    s.reserve((n + 1) * (k + 1), n * k * 6);
    const base = s.vertices;
    for (let j = 0; j <= k; j++) {
      const p = (j / k) * end;
      const cos = Math.cos(p);
      const sin = Math.sin(p);
      const shade = glow > 0.5 ? 1 : foot + (1.06 - foot) * (o.half ? cos : cos * 0.5 + 0.5);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU;
        const sx = Math.sin(a) * sin;
        const sz = Math.cos(a) * sin;
        this.put(
          s,
          x + sx * rx,
          y + cos * ry,
          z + sz * rz,
          sx / rx,
          cos / ry,
          sz / rz,
          pat,
          color,
          shade,
          glow,
          (i / n) * TAU * rx,
          -p * ry,
        );
      }
    }
    for (let j = 0; j < k; j++) {
      for (let i = 0; i < n; i++) {
        const q = base + j * (n + 1) + i;
        if (j < k - 1 || o.half) this.tie(s, q, q + n + 1, q + n + 2);
        if (j > 0) this.tie(s, q, q + n + 2, q + 1);
      }
    }
  }

  /** A tapered tube between two points: branches, masts, legs, pipes, cables. */
  tube(
    a: Point3,
    b: Point3,
    r0: number,
    r1: number,
    color: number,
    o: { sides?: number; glow?: number; pat?: number } = {},
  ): void {
    const s = this.solid;
    const n = o.sides ?? 5;
    const glow = o.glow ?? 0;
    const pat = o.pat ?? 0;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const length = Math.hypot(dx, dy, dz) || 1e-4;
    const [ax, ay, az] = [dx / length, dy / length, dz / length];
    // Any direction across the axis, then the third one.
    const steep = Math.abs(ay) > 0.9;
    let ux = steep ? 0 : -az;
    let uy = steep ? az : 0;
    let uz = steep ? -ay : ax;
    const l = Math.hypot(ux, uy, uz) || 1;
    ux /= l;
    uy /= l;
    uz /= l;
    const vx = ay * uz - az * uy;
    const vy = az * ux - ax * uz;
    const vz = ax * uy - ay * ux;
    s.reserve((n + 1) * 2, n * 6);
    const base = s.vertices;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * TAU;
      const c = Math.cos(t);
      const e = Math.sin(t);
      const nx = ux * c + vx * e;
      const ny = uy * c + vy * e;
      const nz = uz * c + vz * e;
      this.put(s, a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz, pat, color, 0.9, glow, i / n, 0);
      this.put(s, b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, pat, color, 1, glow, i / n, length);
    }
    for (let i = 0; i < n; i++) {
      const k = base + i * 2;
      this.tie(s, k, k + 2, k + 3);
      this.tie(s, k, k + 3, k + 1);
    }
  }

  /** A faceted boulder. */
  rock(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    color: number,
    o: { sides?: number; pat?: number } = {},
  ): void {
    const n = o.sides ?? 6;
    const { rng } = this;
    const ring = (radius: number, height: number): Point3[] =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * TAU + rng.signed() * 0.25;
        const k = radius * (1 + rng.signed() * 0.18);
        return [x + Math.sin(a) * k, height + rng.signed() * h * 0.06, z + Math.cos(a) * k];
      });
    const low = ring(r, y - h * 0.08);
    const mid = ring(r * 0.86, y + h * 0.52);
    const high = ring(r * 0.42, y + h * 0.95);
    const tip: Point3 = [x + rng.signed() * r * 0.1, y + h, z + rng.signed() * r * 0.1];
    const pat = o.pat ?? PAT.rock;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const c = tone(color, 0.9 + rng.next() * 0.2);
      this.quad(low[i], low[j], mid[j], mid[i], c, { pat, foot: 0.68 });
      this.quad(mid[i], mid[j], high[j], high[i], c, { pat, foot: 0.96 });
      this.tri(high[i], high[j], tip, tone(c, 1.06), { pat });
    }
  }

  /**
   * The relief of the land: a square sheet, finer near the stage, that follows
   * `this.ground`. `paint` gives colour and pattern of every point. Returns the
   * height of the sheet itself, corners and all: what is painted on it must lie on
   * its faces, not on the curve they come from.
   */
  terrain(
    radius: number,
    cells: number,
    paint: (x: number, z: number, y: number, slope: number) => readonly [color: number, pattern: number],
  ): (x: number, z: number) => number {
    const s = this.solid;
    const n = cells + 1;
    s.reserve(n * n, cells * cells * 6);
    const along = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = (i / cells) * 2 - 1;
      along[i] = radius * (0.55 * t + 0.45 * t * t * t);
    }
    const heights = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) heights[j * n + i] = this.ground(along[i], along[j]);
    const patterns = new Uint8Array(n * n);
    const vertex = (at: number, as?: number): number => {
      const i = at % n;
      const j = (at - i) / n;
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(cells, i + 1);
      const j0 = Math.max(0, j - 1);
      const j1 = Math.min(cells, j + 1);
      const sx = (heights[j * n + i1] - heights[j * n + i0]) / (along[i1] - along[i0]);
      const sz = (heights[j1 * n + i] - heights[j0 * n + i]) / (along[j1] - along[j0]);
      const [color, pattern] = paint(along[i], along[j], heights[at], Math.hypot(sx, sz));
      patterns[at] = pattern;
      return this.put(s, along[i], heights[at], along[j], -sx, 1, -sz, as ?? pattern, color, 1, 0, along[i], along[j]);
    };
    const base = s.vertices;
    for (let at = 0; at < n * n; at++) vertex(at);
    const face = (a: number, b: number, c: number): void => {
      const [p, q, r] = [patterns[a], patterns[b], patterns[c]];
      if (p === q && q === r) {
        this.tie(s, base + a, base + b, base + c);
        return;
      }
      // Numbers between two patterns are other patterns: a triangle on the border takes one of the two.
      const own = q === r ? q : p;
      s.reserve(3, 0);
      this.tie(s, vertex(a, own), vertex(b, own), vertex(c, own));
    };
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const k = j * n + i;
        // Split along the flatter diagonal: ridges stay sharp.
        if (Math.abs(heights[k] - heights[k + n + 1]) <= Math.abs(heights[k + 1] - heights[k + n])) {
          face(k, k + n, k + n + 1);
          face(k, k + n + 1, k + 1);
        } else {
          face(k, k + n, k + 1);
          face(k + 1, k + n, k + n + 1);
        }
      }
    }
    const cell = (at: number): number => {
      let low = 0;
      let high = cells;
      while (high - low > 1) {
        const mid = (low + high) >> 1;
        if (along[mid] <= at) low = mid;
        else high = mid;
      }
      return low;
    };
    return (x, z) => {
      const i = cell(x);
      const j = cell(z);
      const u = clamp01((x - along[i]) / (along[i + 1] - along[i]));
      const v = clamp01((z - along[j]) / (along[j + 1] - along[j]));
      const a = heights[j * n + i];
      const b = heights[j * n + i + 1];
      const c = heights[(j + 1) * n + i];
      const d = heights[(j + 1) * n + i + 1];
      if (Math.abs(a - d) <= Math.abs(b - c)) {
        return u > v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u;
      }
      return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
    };
  }

  // ───────────── decals ─────────────

  /** Height at which a decal vertex lies (decals follow the ground, a moving part carries its own). */
  private lay(x: number, z: number, lift: number): number {
    return (this.rigIndex === 0 ? this.ground(x, z) : 0) + lift;
  }

  /**
   * A soft-edged blot on the ground, in land coordinates: full strength inside
   * `core` (0..1 of the radius), fading to nothing at the rim. `add` makes it a
   * light instead of a paint.
   */
  blot(
    x: number,
    z: number,
    rx: number,
    rz: number,
    color: number,
    alpha: number,
    o: {
      core?: number;
      yaw?: number;
      sides?: number;
      add?: boolean;
      wobble?: number;
      pat?: number;
      lift?: number;
    } = {},
  ): void {
    const s = this.decal;
    const n = o.sides ?? 12;
    const core = o.core ?? 0;
    const yaw = o.yaw ?? 0;
    const add = o.add ? 1 : 0;
    const pat = o.pat ?? 0;
    const lift = o.lift ?? 0.04;
    const wobble = o.wobble ?? 0;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    s.reserve(n * 2 + 1, n * 9);
    const c = this.put(s, x, this.lay(x, z, lift), z, add, 1 - add, 0, pat, color, 1, alpha, x, z);
    for (const [k, a] of [
      [Math.max(core, 0.001), alpha],
      [1, 0],
    ] as const) {
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU;
        const w = 1 + (wobble > 0 ? (hash2(i * 13 + Math.round(x * 7), Math.round(z * 7)) - 0.5) * 2 * wobble : 0);
        const ex = Math.sin(t) * rx * k * w;
        const ez = Math.cos(t) * rz * k * w;
        const px = x + ex * cos + ez * sin;
        const pz = z - ex * sin + ez * cos;
        this.put(s, px, this.lay(px, pz, lift), pz, add, 1 - add, 0, pat, color, 1, a, px, pz);
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (core > 0) this.tie(s, c, c + 1 + i, c + 1 + j);
      this.tie(s, c + 1 + i, c + 1 + n + i, c + 1 + n + j);
      this.tie(s, c + 1 + i, c + 1 + n + j, c + 1 + j);
    }
  }

  /** The shadow of something `h` tall with an rx x rz foot, thrown away from the key light. */
  shadow(x: number, z: number, rx: number, rz: number, h: number, yaw = 0, alpha = 0.5): void {
    const s = this.decal;
    const n = 14;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    s.reserve(n * 2 + 1, n * 9);
    const mx = x + SHADOW_X * h * 0.4;
    const mz = z + SHADOW_Z * h * 0.4;
    const c = this.put(s, mx, this.lay(mx, mz, 0.03), mz, 0, 1, 0, 0, 0x05030c, 1, alpha, 0, 0);
    for (const [k, a, grow] of [
      [0.94, alpha, 0],
      [1, 0, 0.3],
    ] as const) {
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU;
        // A rounded box rather than an ellipse: most things here have a square foot.
        const st = Math.sin(t);
        const ct = Math.cos(t);
        const q = 1 / Math.max(Math.abs(st), Math.abs(ct)) ** 0.55;
        const ex = st * (rx * k + grow) * q;
        const ez = ct * (rz * k + grow) * q;
        const wx = ex * cos + ez * sin;
        const wz = -ex * sin + ez * cos;
        const away = smoothstep(-0.25, 0.35, (wx * SHADOW_X + wz * SHADOW_Z) / (Math.hypot(wx, wz) * 0.794));
        const px = x + wx + SHADOW_X * h * away;
        const pz = z + wz + SHADOW_Z * h * away;
        this.put(s, px, this.lay(px, pz, 0.03), pz, 0, 1, 0, 0, 0x05030c, 1, a, 0, 0);
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.tie(s, c, c + 1 + i, c + 1 + j);
      this.tie(s, c + 1 + i, c + 1 + n + i, c + 1 + n + j);
      this.tie(s, c + 1 + i, c + 1 + n + j, c + 1 + j);
    }
  }

  /** A road, a path, a stream: a band along a line of points with soft shoulders. */
  road(
    points: readonly Point2[],
    width: number,
    color: number,
    o: { alpha?: number; soft?: number; pat?: number; lift?: number; closed?: boolean; add?: boolean } = {},
  ): void {
    const s = this.decal;
    const count = points.length;
    if (count < 2) return;
    const alpha = o.alpha ?? 1;
    const soft = o.soft ?? 0.25;
    const pat = o.pat ?? 0;
    const lift = o.lift ?? 0.035;
    const add = o.add ? 1 : 0;
    s.reserve(count * 4, count * 18);
    const base = s.vertices;
    let along = 0;
    for (let i = 0; i < count; i++) {
      const [x, z] = points[i];
      const [ax, az] = points[i === 0 ? (o.closed ? count - 2 : 0) : i - 1];
      const [bx, bz] = points[i === count - 1 ? (o.closed ? 1 : count - 1) : i + 1];
      const l = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / l;
      const nz = (bx - ax) / l;
      if (i > 0) along += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
      const half = width / 2;
      const offsets = [-half - soft, -half, half, half + soft];
      offsets.forEach((off, k) => {
        const px = x + nx * off;
        const pz = z + nz * off;
        const a = k === 0 || k === 3 ? 0 : alpha;
        this.put(s, px, this.lay(px, pz, lift), pz, add, 1 - add, 0, pat, color, 1, a, off, along);
      });
    }
    for (let i = 0; i < count - 1; i++) {
      for (let k = 0; k < 3; k++) {
        const q = base + i * 4 + k;
        this.tie(s, q, q + 1, q + 5);
        this.tie(s, q, q + 5, q + 4);
      }
    }
  }

  /**
   * A translucent sheet hanging in the air, seen from both sides: rainbows, beams,
   * spray. `alpha` is given at each corner; `add` makes it a light instead of a paint.
   */
  glass(
    a: Point3,
    b: Point3,
    c: Point3,
    d: Point3,
    color: number,
    alpha: readonly [number, number, number, number],
    add = true,
  ): void {
    const s = this.decal;
    s.reserve(4, 12);
    const light = add ? 1 : 0;
    const [i, j, k, l] = [a, b, c, d].map((p, n) =>
      this.put(s, p[0], p[1], p[2], light, 1 - light, 0, 0, color, 1, alpha[n], 0, 0),
    );
    this.tie(s, i, j, k);
    this.tie(s, i, k, l);
    this.tie(s, i, k, j);
    this.tie(s, i, l, k);
  }

  /** A rectangle painted on the ground (a square, a bed, a field). */
  plot(
    x: number,
    z: number,
    w: number,
    d: number,
    yaw: number,
    color: number,
    o: { alpha?: number; soft?: number; pat?: number; lift?: number } = {},
  ): void {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const steps = Math.max(1, Math.ceil(d / 3));
    const points: Point2[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps - 0.5) * d;
      points.push([x + t * sin, z + t * cos]);
    }
    this.road(points, w, color, o);
  }

  // ───────────── lights and points ─────────────

  private point(
    x: number,
    y: number,
    z: number,
    color: number,
    strength: number,
    size: number,
    kind: number,
    phase: number,
    trait: number,
  ): void {
    const { m } = this;
    this.glowPlace.push(
      m[0] * x + m[1] * y + m[2] * z + m[9],
      m[3] * x + m[4] * y + m[5] * z + m[10],
      m[6] * x + m[7] * y + m[8] * z + m[11],
      this.rigIndex,
    );
    this.glowColor.push(((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, strength);
    this.glowTrait.push(size, kind, phase, trait);
  }

  /**
   * A light: a halo `size` wide around it, a pool on the ground below when `pool`
   * is given, and a baked glow on whatever stands within `reach`.
   */
  lamp(
    x: number,
    y: number,
    z: number,
    color: number,
    o: { size?: number; strength?: number; reach?: number; pool?: number; kind?: number } = {},
  ): void {
    const kind = o.kind ?? GLOW.halo;
    this.point(x, y, z, color, o.strength ?? 0.8, o.size ?? 1.2, kind, this.rng.next(), 0);
    const { m } = this;
    const wx = m[0] * x + m[1] * y + m[2] * z + m[9];
    const wy = m[3] * x + m[4] * y + m[5] * z + m[10];
    const wz = m[6] * x + m[7] * y + m[8] * z + m[11];
    const reach = o.reach ?? 0;
    if (reach > 0) {
      this.lamps.push({
        rig: this.rigIndex,
        x: wx,
        y: wy,
        z: wz,
        r: toLinear(((color >> 16) & 255) / 255),
        g: toLinear(((color >> 8) & 255) / 255),
        b: toLinear((color & 255) / 255),
        reach,
      });
    }
    if (o.pool) {
      this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
      this.blot(wx, wz, o.pool, o.pool, color, 0.34, { add: true, sides: 14, lift: 0.06 });
      this.m = m;
    }
  }

  /** Smoke rising from a chimney: a few puffs on a loop. */
  smoke(
    x: number,
    y: number,
    z: number,
    color: number,
    o: { size?: number; rise?: number; puffs?: number; strength?: number } = {},
  ): void {
    const puffs = o.puffs ?? 5;
    const start = this.rng.next();
    for (let i = 0; i < puffs; i++) {
      this.point(x, y, z, color, o.strength ?? 0.4, o.size ?? 0.8, GLOW.smoke, (start + i / puffs) % 1, o.rise ?? 2.6);
    }
  }

  /** A light that drifts about on its own: fireflies, wisps, sparkles. */
  wisp(
    x: number,
    y: number,
    z: number,
    color: number,
    o: { size?: number; strength?: number; roam?: number } = {},
  ): void {
    this.point(x, y, z, color, o.strength ?? 0.9, o.size ?? 0.5, GLOW.wander, this.rng.next(), o.roam ?? 1);
  }

  // ───────────── output ─────────────

  /** Lights up the vertices around every lamp, each moving part with its own lamps. */
  private bake(): void {
    if (this.lamps.length === 0) return;
    const size = 5;
    const key = (rig: number, i: number, j: number): number => (rig * 1024 + i + 512) * 1024 + (j + 512);
    const grid = new Map<number, LampLight[]>();
    for (const lamp of this.lamps) {
      const i1 = Math.floor((lamp.x + lamp.reach) / size);
      const j1 = Math.floor((lamp.z + lamp.reach) / size);
      for (let i = Math.floor((lamp.x - lamp.reach) / size); i <= i1; i++) {
        for (let j = Math.floor((lamp.z - lamp.reach) / size); j <= j1; j++) {
          const k = key(lamp.rig, i, j);
          const list = grid.get(k);
          if (list) list.push(lamp);
          else grid.set(k, [lamp]);
        }
      }
    }
    for (const s of [this.solid, this.decal]) {
      const up = s === this.decal;
      for (let i = 0; i < s.vertices; i++) {
        const x = s.position[i * 3];
        const y = s.position[i * 3 + 1];
        const z = s.position[i * 3 + 2];
        const list = grid.get(key(s.lamp[i * 4 + 3], Math.floor(x / size), Math.floor(z / size)));
        if (!list) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        for (const lamp of list) {
          const dx = lamp.x - x;
          const dy = lamp.y - y;
          const dz = lamp.z - z;
          const d = Math.hypot(dx, dy, dz);
          if (d >= lamp.reach) continue;
          const fall = (1 - d / lamp.reach) ** 2;
          const facing = up
            ? dy / (d || 1)
            : (dx * s.normal[i * 4] + dy * s.normal[i * 4 + 1] + dz * s.normal[i * 4 + 2]) / (127 * (d || 1));
          const f = fall * (0.3 + 0.7 * Math.max(0, facing));
          r += lamp.r * f;
          g += lamp.g * f;
          b += lamp.b * f;
        }
        // Stored as a square root: precise where it is dim (the shader squares it back).
        s.lamp[i * 4] = Math.sqrt(clamp01(r)) * 255;
        s.lamp[i * 4 + 1] = Math.sqrt(clamp01(g)) * 255;
        s.lamp[i * 4 + 2] = Math.sqrt(clamp01(b)) * 255;
      }
    }
  }

  build(): LandGeometries {
    this.bake();
    let glow: BufferGeometry | null = null;
    if (this.glowPlace.length > 0) {
      glow = new BufferGeometry();
      const place = new Float32Array(this.glowPlace);
      const position = new Float32Array((place.length / 4) * 3);
      const rig = new Float32Array(place.length / 4);
      for (let i = 0; i < rig.length; i++) {
        position.set(place.subarray(i * 4, i * 4 + 3), i * 3);
        rig[i] = place[i * 4 + 3];
      }
      glow.setAttribute('position', new BufferAttribute(position, 3));
      glow.setAttribute('aRig', new BufferAttribute(rig, 1));
      glow.setAttribute('aColor', new BufferAttribute(new Float32Array(this.glowColor), 4));
      glow.setAttribute('aTrait', new BufferAttribute(new Float32Array(this.glowTrait), 4));
    }
    return { solid: this.solid.build(), decal: this.decal.build(), glow };
  }
}
