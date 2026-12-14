/**
 * Pooled rigid chunks (planks, splinters, tin shards, springs, nuts) that fly,
 * bounce on the floor and shrink away. One InstancedMesh per shape.
 */
import {
  BoxGeometry,
  Color,
  Curve,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Rng } from '../core/math';

export type DebrisShape = 'plank' | 'splinter' | 'shard' | 'spring' | 'nut';

class HelixCurve extends Curve<Vector3> {
  constructor(
    private readonly radius: number,
    private readonly height: number,
    private readonly turns: number,
  ) {
    super();
  }

  override getPoint(t: number, target = new Vector3()): Vector3 {
    const a = t * this.turns * Math.PI * 2;
    return target.set(Math.cos(a) * this.radius, (t - 0.5) * this.height, Math.sin(a) * this.radius);
  }
}

const SHAPES: Readonly<Record<DebrisShape, { capacity: number; radius: number; build: () => BufferGeometry }>> = {
  plank: { capacity: 96, radius: 0.06, build: () => new BoxGeometry(0.34, 0.05, 0.12) },
  splinter: { capacity: 96, radius: 0.03, build: () => new BoxGeometry(0.17, 0.035, 0.045) },
  shard: { capacity: 72, radius: 0.04, build: () => new RoundedBoxGeometry(0.17, 0.03, 0.13, 1, 0.012) },
  spring: {
    capacity: 28,
    radius: 0.08,
    build: () => new TubeGeometry(new HelixCurve(0.065, 0.2, 3.5), 40, 0.016, 5, false),
  },
  nut: { capacity: 36, radius: 0.05, build: () => new TorusGeometry(0.055, 0.026, 5, 6) },
};

const STRIDE = 16;
const GRAVITY = 15;

const _matrix = new Matrix4();
const _quat = new Quaternion();
const _axis = new Vector3();
const _pos = new Vector3();
const _scale = new Vector3();

class ShapePool {
  readonly mesh: InstancedMesh<BufferGeometry, MeshLambertMaterial>;
  private readonly data: Float32Array;
  private readonly capacity: number;
  private readonly radius: number;
  private count = 0;

  constructor(shape: DebrisShape, material: MeshLambertMaterial) {
    const spec = SHAPES[shape];
    this.capacity = spec.capacity;
    this.radius = spec.radius;
    this.data = new Float32Array(spec.capacity * STRIDE);
    this.mesh = new InstancedMesh(spec.build(), material, spec.capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0, new Color(1, 1, 1));
    this.mesh.instanceColor!.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  spawn(
    rng: Rng,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: Color,
    scale: number,
    life: number,
  ): void {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    const o = i * STRIDE;
    const d = this.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = vx;
    d[o + 4] = vy;
    d[o + 5] = vz;
    _axis.set(rng.signed(), rng.signed(), rng.signed());
    if (_axis.lengthSq() < 1e-4) _axis.set(1, 0, 0);
    _axis.normalize();
    d[o + 6] = _axis.x;
    d[o + 7] = _axis.y;
    d[o + 8] = _axis.z;
    d[o + 9] = rng.next() * Math.PI * 2;
    d[o + 10] = 6 + rng.next() * 10;
    d[o + 11] = 0;
    d[o + 12] = life;
    d[o + 13] = scale;
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number, hasFloorAt: (x: number, z: number) => boolean): void {
    if (this.count === 0) {
      this.mesh.visible = false;
      this.mesh.count = 0;
      return;
    }
    const d = this.data;
    const colors = this.mesh.instanceColor!;
    let i = 0;
    while (i < this.count) {
      const o = i * STRIDE;
      const age = d[o + 11]! + dt;
      if (age >= d[o + 12]! || d[o + 1]! < -16) {
        const last = --this.count;
        if (last !== i) {
          d.copyWithin(o, last * STRIDE, last * STRIDE + STRIDE);
          colors.setXYZ(i, colors.getX(last), colors.getY(last), colors.getZ(last));
          colors.needsUpdate = true;
        }
        continue;
      }
      d[o + 11] = age;
      let vy = d[o + 4]! - GRAVITY * dt;
      let y = d[o + 1]! + vy * dt;
      const x = d[o]! + d[o + 3]! * dt;
      const z = d[o + 2]! + d[o + 5]! * dt;
      const rest = this.radius * d[o + 13]!;
      if (y < rest && vy < 0 && y > -0.3 && hasFloorAt(x, z)) {
        y = rest;
        vy = -vy * 0.42;
        if (vy < 0.9) vy = 0;
        d[o + 3] = d[o + 3]! * 0.62;
        d[o + 5] = d[o + 5]! * 0.62;
        d[o + 10] = d[o + 10]! * 0.55;
      }
      d[o] = x;
      d[o + 1] = y;
      d[o + 2] = z;
      d[o + 4] = vy;
      d[o + 9] = d[o + 9]! + d[o + 10]! * dt;

      const t = age / d[o + 12]!;
      const s = d[o + 13]! * (t > 0.75 ? (1 - t) / 0.25 : 1);
      _quat.setFromAxisAngle(_axis.set(d[o + 6]!, d[o + 7]!, d[o + 8]!), d[o + 9]!);
      _matrix.compose(_pos.set(x, y, z), _quat, _scale.set(s, s, s));
      this.mesh.setMatrixAt(i, _matrix);
      i++;
    }
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.count = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

export class DebrisPool {
  private readonly scene: Scene;
  private readonly rng: Rng;
  private readonly material = new MeshLambertMaterial({ color: 0xffffff });
  private readonly pools: Record<DebrisShape, ShapePool>;
  private readonly list: ShapePool[];
  /** Tells whether a solid floor lies under a world position (set by the round in progress). */
  hasFloorAt: (x: number, z: number) => boolean = () => true;

  constructor(scene: Scene, rng: Rng) {
    this.scene = scene;
    this.rng = rng;
    this.pools = {
      plank: new ShapePool('plank', this.material),
      splinter: new ShapePool('splinter', this.material),
      shard: new ShapePool('shard', this.material),
      spring: new ShapePool('spring', this.material),
      nut: new ShapePool('nut', this.material),
    };
    this.list = Object.values(this.pools);
    for (const pool of this.list) scene.add(pool.mesh);
  }

  spawn(
    shape: DebrisShape,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: Color,
    scale = 1,
    life = 1.8,
  ): void {
    this.pools[shape].spawn(this.rng, x, y, z, vx, vy, vz, color, scale, life);
  }

  setShadows(enabled: boolean): void {
    for (const pool of this.list) pool.mesh.castShadow = enabled;
  }

  update(dt: number): void {
    for (const pool of this.list) pool.update(dt, this.hasFloorAt);
  }

  clear(): void {
    for (const pool of this.list) pool.clear();
  }

  dispose(): void {
    for (const pool of this.list) {
      this.scene.remove(pool.mesh);
      pool.dispose();
    }
    this.material.dispose();
  }
}
