/**
 * The flames of the blasts. Readability rule number one lives here: every cell
 * of `state.flames` is covered edge to edge by a bright plate for exactly as
 * long as it is in the state, and it is gone on the very next frame after that.
 *
 * Each burning cell is one instance drawn twice: a floor plate (owner-coloured
 * edge, white-hot core running along the arms of the blast) and three rows of
 * upright flame tongues. Instances are kept in row-major order, far rows first,
 * so the alpha-blended tongues are composited back to front in the game view.
 */
import {
  BufferAttribute,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  type Color,
  type Scene,
} from 'three';
import { SIM, TICK_RATE } from '../../config';
import type { GameState } from '../../sim/types';
import type { Rng } from '../core/math';
import type { Effects } from '../fx/effects';

/** The owner's colour next to the heat: paler, and pulled towards orange when it is a warm colour. */
const HEATED = /* glsl */ `
vec3 heated(vec3 tint) {
  vec3 pale = mix(tint, vec3(1.0, 0.96, 0.82), 0.5);
  pale.g += 0.24 * tint.r * (1.0 - tint.b);
  return pale * 1.35;
}
`;

const NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

const SHARED_VERTEX = /* glsl */ `
attribute vec4 iCell;
attribute vec4 iTint;
attribute vec2 iState;
uniform float uTime;
varying vec3 vTint;
varying float vSeed;
varying float vBurst;
`;

/** Extra brightness and height in the first instants of a flame, decaying quickly: the "bang". */
const BURST = /* glsl */ `
float burstOf(float born) {
  float age = max(uTime - born, 0.0);
  return exp(-age * 9.0);
}
`;

const PLATE_VERTEX = /* glsl */ `
${SHARED_VERTEX}
varying vec2 vP;
varying float vMask;
${BURST}
void main() {
  vP = position.xz;
  vTint = iTint.rgb;
  vMask = iTint.a;
  vSeed = iCell.z;
  vBurst = burstOf(iCell.w);
  vec3 world = vec3(iCell.x + position.x, iState.y + 0.03, iCell.y + position.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const PLATE_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vP;
varying vec3 vTint;
varying float vMask;
varying float vSeed;
varying float vBurst;
${NOISE}
${HEATED}
float segment(vec2 p, vec2 b) {
  float h = clamp(dot(p, b) / dot(b, b), 0.0, 1.0);
  return length(p - b * h);
}
void main() {
  vec2 p = vP;
  float up = step(0.5, mod(vMask, 2.0));
  float right = step(0.5, mod(floor(vMask / 2.0), 2.0));
  float down = step(0.5, mod(floor(vMask / 4.0), 2.0));
  float left = step(0.5, mod(floor(vMask / 8.0), 2.0));

  // Distance to the spine of the blast: the centre, plus a spoke towards every burning neighbour.
  float d = length(p);
  d = mix(d, min(d, segment(p, vec2(0.0, -0.7))), up);
  d = mix(d, min(d, segment(p, vec2(0.7, 0.0))), right);
  d = mix(d, min(d, segment(p, vec2(0.0, 0.7))), down);
  d = mix(d, min(d, segment(p, vec2(-0.7, 0.0))), left);

  // Distance to the nearest side of the cell that has no burning neighbour.
  float open = 1.0;
  open = mix(min(open, p.y + 0.5), open, up);
  open = mix(min(open, 0.5 - p.x), open, right);
  open = mix(min(open, 0.5 - p.y), open, down);
  open = mix(min(open, p.x + 0.5), open, left);

  float n = vnoise(p * 5.0 + vec2(vSeed * 31.0, -uTime * 4.0));
  float pulse = 0.5 + 0.5 * sin(uTime * 19.0 + vSeed * 40.0);
  float width = 0.15 + 0.03 * pulse + 0.07 * (n - 0.5) + 0.12 * vBurst;
  float core = 1.0 - smoothstep(width, width + 0.09, d);
  float warm = 1.0 - smoothstep(width + 0.02, 0.33 + 0.1 * n, d);

  // White-hot spine, then the owner's colour: pale next to the heat, saturated towards the edge.
  vec3 hot = vec3(1.9, 1.78, 1.45);
  vec3 body = vTint * 1.2 + vec3(0.05);
  vec3 glow = heated(vTint);
  vec3 col = mix(body, glow, warm);
  col = mix(col, hot, core);
  // A darker lip along the open sides outlines the whole blast on pale floors.
  col = mix(col, vTint * 0.5, (1.0 - smoothstep(0.015, 0.06, open)) * (1.0 - core));
  col *= 1.0 + 0.7 * vBurst;

  float box = max(abs(p.x), abs(p.y));
  float inside = 1.0 - smoothstep(0.495, 0.505, box);
  float halo = (1.0 - smoothstep(0.5, 0.56, box)) * 0.35;
  float alpha = max(inside, halo);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const TONGUE_VERTEX = /* glsl */ `
${SHARED_VERTEX}
varying vec2 vUv;
${BURST}
float hash11(float n) {
  return fract(sin(n * 127.1) * 43758.5453);
}
void main() {
  float row = position.z;
  vTint = iTint.rgb;
  vSeed = iCell.z + row * 0.37;
  vBurst = burstOf(iCell.w);
  // Upright billboards turned towards the camera around the vertical axis.
  vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
  vec3 near = normalize(vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]));
  // The fire sinks a little as the flame nears its end, but the cell stays covered until the last tick.
  float fade = mix(0.72, 1.0, smoothstep(0.0, 0.4, iState.x));
  float height = (0.62 + 0.22 * hash11(vSeed * 9.1)) * fade * (1.0 + 0.55 * vBurst);
  vec3 world = vec3(iCell.x, iState.y, iCell.y)
    + near * (row - 1.0) * 0.3
    + side * position.x * 1.16
    + vec3(0.0, position.y * height, 0.0);
  vUv = vec2(position.x * 2.0, position.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const TONGUE_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec3 vTint;
varying float vSeed;
varying float vBurst;
${NOISE}
${HEATED}
void main() {
  float t = uTime * 2.9 + vSeed * 17.0;
  vec2 q = vec2(vUv.x * 1.7 + vSeed * 23.0, vUv.y * 1.9 - t);
  float n = vnoise(q) * 0.62 + vnoise(q * 2.3 + 7.1) * 0.38;
  float f = (1.0 - vUv.y) + (n - 0.5) * (0.55 + 1.25 * vUv.y);
  f -= smoothstep(0.62, 1.0, abs(vUv.x)) * 0.75;
  float alpha = smoothstep(0.3, 0.37, f);
  if (alpha < 0.01) discard;
  vec3 hot = vec3(1.85, 1.75, 1.4);
  vec3 glow = heated(vTint);
  vec3 col = mix(vTint * 0.6, vTint * 1.2 + vec3(0.05), smoothstep(0.32, 0.42, f));
  col = mix(col, glow, smoothstep(0.58, 0.74, f));
  col = mix(col, hot, smoothstep(0.86, 1.02, f));
  col *= 1.0 + 0.6 * vBurst;
  gl_FragColor = vec4(col, alpha * 0.96);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Not a player index, nor NO_OWNER (-1, a robot's flames). */
const NONE = -128;

export class FlameField {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly plate: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly tongues: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly meshes: Mesh<InstancedBufferGeometry, ShaderMaterial>[];
  private attributes: InstancedBufferAttribute[] = [];
  private readonly uniforms = { uTime: { value: 0 } };

  private cols = 0;
  private rows = 0;
  private capacity = 0;
  private cellAttr!: InstancedBufferAttribute;
  private tintAttr!: InstancedBufferAttribute;
  private stateAttr!: InstancedBufferAttribute;
  /** Per cell: index of the owner, or NONE when the cell is not burning. */
  private owner = new Int8Array(0);
  private timer = new Uint8Array(0);
  private seed = new Float32Array(0);
  private born = new Float32Array(0);
  private lift = new Float32Array(0);
  private seen = new Uint32Array(0);
  private stamp = 0;
  /** Burning cells, row-major. */
  private active = new Int16Array(0);
  private count = 0;
  private time = 0;
  private emberDebt = 0;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;

    const plateGeometry = new InstancedBufferGeometry();
    const h = 0.56;
    plateGeometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-h, 0, h, h, 0, h, h, 0, -h, -h, 0, -h]), 3),
    );
    plateGeometry.setIndex([0, 1, 2, 0, 2, 3]);

    // Three rows of upright quads per cell; z carries the row index (0 = farthest from the camera).
    const tongueGeometry = new InstancedBufferGeometry();
    const corners: number[] = [];
    const indices: number[] = [];
    for (let row = 0; row < 3; row++) {
      corners.push(-0.5, 0, row, 0.5, 0, row, 0.5, 1, row, -0.5, 1, row);
      const o = row * 4;
      indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    tongueGeometry.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
    tongueGeometry.setIndex(indices);

    const material = (vertexShader: string, fragmentShader: string): ShaderMaterial =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: NormalBlending,
      });
    this.plate = new Mesh(plateGeometry, material(PLATE_VERTEX, PLATE_FRAGMENT));
    this.tongues = new Mesh(tongueGeometry, material(TONGUE_VERTEX, TONGUE_FRAGMENT));
    this.plate.renderOrder = 20;
    this.tongues.renderOrder = 21;
    this.meshes = [this.plate, this.tongues];
    for (const mesh of this.meshes) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      scene.add(mesh);
    }
  }

  /** Sizes the field for a new arena and drops every flame. */
  reset(cols: number, rows: number): void {
    this.cols = cols;
    this.rows = rows;
    const cells = cols * rows;
    if (cells > this.capacity) {
      this.capacity = cells;
      this.cellAttr = this.attribute(cells, 4);
      this.tintAttr = this.attribute(cells, 4);
      this.stateAttr = this.attribute(cells, 2);
      this.attributes = [this.cellAttr, this.tintAttr, this.stateAttr];
      for (const mesh of this.meshes) {
        // Disposing drops the GPU buffers of the previous, smaller attributes.
        mesh.geometry.dispose();
        mesh.geometry.setAttribute('iCell', this.cellAttr);
        mesh.geometry.setAttribute('iTint', this.tintAttr);
        mesh.geometry.setAttribute('iState', this.stateAttr);
      }
      this.owner = new Int8Array(cells);
      this.timer = new Uint8Array(cells);
      this.seed = new Float32Array(cells);
      this.born = new Float32Array(cells);
      this.lift = new Float32Array(cells);
      this.seen = new Uint32Array(cells);
      this.active = new Int16Array(cells);
    }
    this.owner.fill(NONE);
    this.count = 0;
    this.stamp = 0;
    this.seen.fill(0);
    this.emberDebt = 0;
    this.upload(null);
  }

  private attribute(count: number, itemSize: number): InstancedBufferAttribute {
    const attribute = new InstancedBufferAttribute(new Float32Array(count * itemSize), itemSize);
    attribute.setUsage(DynamicDrawUsage);
    return attribute;
  }

  /**
   * Reconciles the field with `state.flames`. `colorOf` gives the colour of a
   * player index, `liftOf` the height of whatever the flame sits on (a crate).
   * With `quiet` set nothing is emitted for flames that ended (round set-up).
   */
  sync(state: GameState, colorOf: (player: number) => Color, liftOf: (cell: number) => number, quiet: boolean): void {
    const { cols, rows, owner, timer, seen } = this;
    const stamp = ++this.stamp;
    for (const flame of state.flames) {
      if (flame.cx < 0 || flame.cy < 0 || flame.cx >= cols || flame.cy >= rows) continue;
      const i = flame.cy * cols + flame.cx;
      if (owner[i] === NONE) {
        this.seed[i] = this.rng.next();
        // A flame that is already old when first seen (mid-round start) gets no "bang".
        this.born[i] = this.time - (SIM.flameTicks - flame.timer) / TICK_RATE;
        this.lift[i] = liftOf(i);
      }
      owner[i] = flame.owner;
      timer[i] = flame.timer;
      seen[i] = stamp;
    }
    let count = 0;
    for (let i = 0; i < cols * rows; i++) {
      if (owner[i] === NONE) continue;
      if (seen[i] !== stamp) {
        owner[i] = NONE;
        if (!quiet) {
          const cx = i % cols;
          this.effects.afterSmoke(cx - (cols - 1) / 2, (i - cx) / cols - (rows - 1) / 2, this.lift[i]!);
        }
        continue;
      }
      this.active[count++] = i;
    }
    this.count = count;
    this.upload(colorOf);
  }

  private upload(colorOf: ((player: number) => Color) | null): void {
    const { cols, rows, owner, count } = this;
    for (let k = 0; k < count && colorOf; k++) {
      const i = this.active[k]!;
      const cx = i % cols;
      const cy = (i - cx) / cols;
      let mask = 0;
      if (cy > 0 && owner[i - cols] !== NONE) mask |= 1;
      if (cx < cols - 1 && owner[i + 1] !== NONE) mask |= 2;
      if (cy < rows - 1 && owner[i + cols] !== NONE) mask |= 4;
      if (cx > 0 && owner[i - 1] !== NONE) mask |= 8;
      const color = colorOf(owner[i]!);
      this.cellAttr.setXYZW(k, cx - (cols - 1) / 2, cy - (rows - 1) / 2, this.seed[i]!, this.born[i]!);
      this.tintAttr.setXYZW(k, color.r, color.g, color.b, mask);
      this.stateAttr.setXY(k, this.timer[i]! / SIM.flameTicks, this.lift[i]!);
    }
    for (const mesh of this.meshes) {
      mesh.geometry.instanceCount = count;
      mesh.visible = count > 0;
    }
    if (count === 0) return;
    for (const attribute of this.attributes) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  /** Grid indices of the cells drawn burning right now (for the sandbox checks). */
  probe(): number[] {
    return this.plate.visible ? Array.from(this.active.subarray(0, this.count)) : [];
  }

  /** Advances the flicker and lets burning cells throw the odd ember in their owner's colour. */
  update(dt: number, colorOf: (player: number) => Color): void {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    if (this.count === 0 || dt <= 0) return;
    this.emberDebt += dt * this.count * 7;
    while (this.emberDebt >= 1) {
      this.emberDebt -= 1;
      const i = this.active[this.rng.int(this.count)]!;
      const cx = i % this.cols;
      this.effects.flameEmber(
        cx - (this.cols - 1) / 2,
        (i - cx) / this.cols - (this.rows - 1) / 2,
        this.lift[i]!,
        colorOf(this.owner[i]!),
      );
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
