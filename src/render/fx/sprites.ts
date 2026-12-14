/**
 * Pooled billboard particles (sparks, stars, embers, smoke) drawn with a single
 * instanced quad per pool. Simulation runs on the CPU over flat typed arrays;
 * nothing is allocated after construction.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  type Blending,
  type Color,
} from 'three';
import type { Rng } from '../core/math';

/** 0 = soft dot, 1 = four-point star, 2 = soft puff. */
export type SpriteShape = 0 | 1 | 2;

/** Static description of a kind of particle. Ranges are [min, max]. */
export interface SpriteStyle {
  shape: SpriteShape;
  life: readonly [number, number];
  /** Diameter in world units at birth and at death (scaled per particle by 0.75 - 1.25). */
  size: readonly [number, number];
  /** Downward acceleration (negative values rise). */
  gravity: number;
  /** Fraction of the velocity lost per second. */
  drag: number;
  /** Streak length, in seconds of travel. */
  stretch: number;
  /** Maximum spin, radians per second (ignored when stretched). */
  spin: number;
  /** Brightness multiplier (values above 1 feed the bloom). */
  intensity: number;
  /** Peak opacity. */
  alpha: number;
  /** Fraction of the life spent fading in. */
  fadeIn: number;
  /** 0..1 amount of flicker. */
  twinkle: number;
  /** Bounce on the floor plane (y = 0) instead of passing through it. */
  bounce: boolean;
}

const STRIDE = 16;
const PX = 0;
const PY = 1;
const PZ = 2;
const VX = 3;
const VY = 4;
const VZ = 5;
const AGE = 6;
const LIFE = 7;
const SIZE0 = 8;
const SIZE1 = 9;
const CR = 10;
const CG = 11;
const CB = 12;
const ROT = 13;
const SPIN = 14;
const SEED = 15;

const VERTEX = /* glsl */ `
attribute vec4 iPosSize;
attribute vec4 iColor;
attribute vec4 iVelStretch;
attribute vec2 iShapeRot;
varying vec2 vUv;
varying vec4 vColor;
varying float vShape;
void main() {
  vec4 center = viewMatrix * vec4(iPosSize.xyz, 1.0);
  vec2 velocity = (mat3(viewMatrix) * iVelStretch.xyz).xy;
  float streak = iVelStretch.w * length(velocity);
  vec2 axis = streak > 1e-4 ? normalize(velocity) : vec2(cos(iShapeRot.y), sin(iShapeRot.y));
  vec2 side = vec2(-axis.y, axis.x);
  center.xy += axis * position.x * (iPosSize.w + streak) + side * position.y * iPosSize.w;
  gl_Position = projectionMatrix * center;
  vUv = position.xy * 2.0;
  vColor = iColor;
  vShape = iShapeRot.x;
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
varying float vShape;
void main() {
  float d = length(vUv);
  float a;
  if (vShape < 0.5) {
    a = smoothstep(1.0, 0.0, d);
    a = a * a + smoothstep(0.35, 0.0, d) * 0.6;
  } else if (vShape < 1.5) {
    vec2 p = abs(vUv);
    float star = 1.0 - (sqrt(p.x) + sqrt(p.y));
    a = smoothstep(0.0, 0.5, star) + smoothstep(0.5, 0.0, d) * 0.5;
  } else {
    a = smoothstep(1.0, 0.25, d);
  }
  a = clamp(a, 0.0, 1.0) * vColor.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class SpritePool {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly data: Float32Array;
  private readonly styles: (SpriteStyle | undefined)[];
  private readonly posSize: InstancedBufferAttribute;
  private readonly color: InstancedBufferAttribute;
  private readonly velStretch: InstancedBufferAttribute;
  private readonly shapeRot: InstancedBufferAttribute;
  private readonly rng: Rng;
  private count = 0;
  /** Soft limit (≤ capacity) used to thin out bursts on lower quality levels. */
  limit: number;

  constructor(capacity: number, blending: 'additive' | 'normal', rng: Rng) {
    this.limit = capacity;
    this.rng = rng;
    this.data = new Float32Array(capacity * STRIDE);
    this.styles = new Array<SpriteStyle | undefined>(capacity).fill(undefined);

    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const attribute = (itemSize: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * itemSize), itemSize);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    this.posSize = attribute(4);
    this.color = attribute(4);
    this.velStretch = attribute(4);
    this.shapeRot = attribute(2);
    geometry.setAttribute('iPosSize', this.posSize);
    geometry.setAttribute('iColor', this.color);
    geometry.setAttribute('iVelStretch', this.velStretch);
    geometry.setAttribute('iShapeRot', this.shapeRot);
    geometry.instanceCount = 0;

    const blend: Blending = blending === 'additive' ? AdditiveBlending : NormalBlending;
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: blend,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = blending === 'additive' ? 31 : 30;
  }

  /** Spawns one particle; silently drops it when the pool is full. */
  emit(
    style: SpriteStyle,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: Color,
    scale = 1,
  ): void {
    if (this.count >= this.limit) return;
    const i = this.count++;
    const o = i * STRIDE;
    const d = this.data;
    const rng = this.rng;
    const jitter = (0.75 + rng.next() * 0.5) * scale;
    d[o + PX] = x;
    d[o + PY] = y;
    d[o + PZ] = z;
    d[o + VX] = vx;
    d[o + VY] = vy;
    d[o + VZ] = vz;
    d[o + AGE] = 0;
    d[o + LIFE] = style.life[0] + (style.life[1] - style.life[0]) * rng.next();
    d[o + SIZE0] = style.size[0] * jitter;
    d[o + SIZE1] = style.size[1] * jitter;
    d[o + CR] = color.r * style.intensity;
    d[o + CG] = color.g * style.intensity;
    d[o + CB] = color.b * style.intensity;
    d[o + ROT] = rng.next() * Math.PI * 2;
    d[o + SPIN] = rng.signed() * style.spin;
    d[o + SEED] = rng.next() * 100;
    this.styles[i] = style;
  }

  /** Advances every particle by `dt` seconds and uploads the instance buffers. */
  update(dt: number, time: number): void {
    const d = this.data;
    const styles = this.styles;
    let i = 0;
    while (i < this.count) {
      const o = i * STRIDE;
      const age = d[o + AGE]! + dt;
      if (age >= d[o + LIFE]!) {
        // Swap-remove: the last live particle takes this slot and is processed next.
        const last = --this.count;
        if (last !== i) {
          d.copyWithin(o, last * STRIDE, last * STRIDE + STRIDE);
          styles[i] = styles[last];
        }
        styles[last] = undefined;
        continue;
      }
      const style = styles[i]!;
      d[o + AGE] = age;
      const keep = Math.max(0, 1 - style.drag * dt);
      let vx = d[o + VX]! * keep;
      let vy = d[o + VY]! * keep - style.gravity * dt;
      let vz = d[o + VZ]! * keep;
      let py = d[o + PY]! + vy * dt;
      if (style.bounce && py < 0.02 && vy < 0) {
        py = 0.02;
        vy = -vy * 0.45;
        vx *= 0.6;
        vz *= 0.6;
      }
      d[o + PX] = d[o + PX]! + vx * dt;
      d[o + PY] = py;
      d[o + PZ] = d[o + PZ]! + vz * dt;
      d[o + VX] = vx;
      d[o + VY] = vy;
      d[o + VZ] = vz;
      d[o + ROT] = d[o + ROT]! + d[o + SPIN]! * dt;

      const t = age / d[o + LIFE]!;
      let alpha = style.fadeIn > 0 && t < style.fadeIn ? t / style.fadeIn : 1 - (t - style.fadeIn) / (1 - style.fadeIn);
      alpha = style.alpha * (alpha > 1 ? 1 : alpha);
      if (style.twinkle > 0) {
        alpha *= 1 - style.twinkle * (0.5 + 0.5 * Math.sin(time * 38 + d[o + SEED]!));
      }
      const size = d[o + SIZE0]! + (d[o + SIZE1]! - d[o + SIZE0]!) * t;

      this.posSize.setXYZW(i, d[o + PX]!, py, d[o + PZ]!, size);
      this.color.setXYZW(i, d[o + CR]!, d[o + CG]!, d[o + CB]!, alpha);
      this.velStretch.setXYZW(i, vx, vy, vz, style.stretch);
      this.shapeRot.setXY(i, style.shape, d[o + ROT]!);
      i++;
    }
    this.commit();
  }

  /** Re-uploads the buffers without advancing time (after a clear, or when the GPU context comes back). */
  commit(): void {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    for (const attribute of [this.posSize, this.color, this.velStretch, this.shapeRot]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  clear(): void {
    this.count = 0;
    this.styles.fill(undefined);
    this.commit();
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
