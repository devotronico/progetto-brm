/**
 * The land around and below the stage: the village, the gardens, the harbour,
 * the valley of the current theme, modelled in 3D on top of the ground that
 * sky.ts paints. One land is alive at a time: it is built when a round starts on
 * a new theme (or on a stage of another size, for the lands that reach up to
 * it), is scaled to the stage and costs three draw calls whatever it contains.
 */
import {
  Color,
  Group,
  Matrix4,
  Mesh,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
  type BufferGeometry,
  type IUniform,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { Rng } from '../../core/math';
import type { StageLayout, ThemeSpec } from '../themeKit';
import { LandBuilder, MAX_RIGS, type RigMotion } from './builder';
import { LANDS } from './lands';
import { GLOW_FRAGMENT, GLOW_VERTEX, LAND_FRAGMENT, LAND_VERTEX } from './shaders';
import type { LandLook } from './types';

/** Where the key light of the stage comes from (see lighting.ts). */
const KEY_DIRECTION = new Vector3(-0.52, 1, 0.6).normalize();

/** The land is the same place every time: its generator does not depend on the round. */
const LAND_SEED = 20;

const _bufferSize = new Vector2();

export type LandUniforms = Record<
  'uHaze' | 'uNadir' | 'uGlow' | 'uSunDir' | 'uTime' | 'uHazeRange' | 'uFogColor' | 'uFog',
  IUniform
>;

export class LandView {
  private readonly scene: Scene;
  private readonly group = new Group();
  private readonly uniforms: LandUniforms;
  /** Light of the current land, shared with the ground it stands on. */
  readonly light = {
    uKeyDir: { value: KEY_DIRECTION },
    uKey: { value: new Color() },
    uSky: { value: new Color() },
    uBounce: { value: new Color() },
    uBack: { value: new Color() },
    uWindow: { value: new Color() },
    uShutter: { value: new Color() },
    uLit: { value: 0.5 },
    uLampGain: { value: 1 },
    uVeil: { value: 0 },
    uScale: { value: 1 },
    uFit: { value: 1 },
    uRig: { value: Array.from({ length: MAX_RIGS }, () => new Matrix4()) },
  };
  private readonly solid: ShaderMaterial;
  private readonly decal: ShaderMaterial;
  private readonly glow: ShaderMaterial;
  private geometries: BufferGeometry[] = [];
  private rigs: readonly RigMotion[] = [];
  private current = '';

  constructor(scene: Scene, uniforms: LandUniforms, calm: IUniform<number>) {
    this.scene = scene;
    this.uniforms = uniforms;
    this.solid = new ShaderMaterial({
      vertexShader: LAND_VERTEX,
      fragmentShader: LAND_FRAGMENT,
      uniforms: { ...uniforms, ...this.light },
    });
    this.decal = new ShaderMaterial({
      vertexShader: LAND_VERTEX,
      fragmentShader: LAND_FRAGMENT,
      uniforms: { ...uniforms, ...this.light },
      defines: { DECAL: '' },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.glow = new ShaderMaterial({
      vertexShader: GLOW_VERTEX,
      fragmentShader: GLOW_FRAGMENT,
      uniforms: {
        ...uniforms,
        uRig: this.light.uRig,
        uScale: this.light.uScale,
        uFit: this.light.uFit,
        uCalm: calm,
        uHalfHeight: { value: 360 },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
    });
    scene.add(this.group);
  }

  /** Size of the land of a theme around this stage, against the size it is modelled in. */
  private static fitOf(spec: ThemeSpec, { outerX, outerZ, apron }: StageLayout): number {
    const { fitted, look } = LANDS[spec.id];
    const [cols, rows] = look.around;
    return fitted ? 1 : Math.max(outerX / (cols / 2 + apron), outerZ / (rows / 2 + apron));
  }

  /** How far below the stage the ground of a theme lies. */
  static depthOf(spec: ThemeSpec, layout: StageLayout): number {
    return LANDS[spec.id].look.depth * LandView.fitOf(spec, layout);
  }

  setTheme(spec: ThemeSpec, layout: StageLayout): void {
    const land = LANDS[spec.id];
    this.applyLook(land.look, spec);
    const fit = LandView.fitOf(spec, layout);
    const scale = (land.look.scale ?? 1) * fit;
    this.light.uFit.value = fit;
    this.light.uScale.value = scale;
    this.group.position.y = -land.look.depth * fit;
    this.group.scale.setScalar(scale);
    this.group.updateMatrixWorld(true);
    const key = land.fitted ? `${spec.id} ${layout.outerX} ${layout.outerZ}` : spec.id;
    if (key === this.current) return;
    this.clear();
    this.current = key;
    const builder = new LandBuilder(new Rng(LAND_SEED));
    land.build(builder, layout);
    this.rigs = builder.rigs;
    const { solid, decal, glow } = builder.build();
    if (solid) this.show(new Mesh(solid, this.solid), 8);
    // First of the blended things: everything else floats above the ground.
    if (decal) this.show(new Mesh(decal, this.decal), -10);
    if (glow) {
      const points = new Points(glow, this.glow);
      points.onBeforeRender = (renderer: WebGLRenderer) => {
        // Point sizes are in pixels: they follow the height of whatever is being drawn (canvas or glow buffer).
        const target = renderer.getRenderTarget();
        const height = target ? target.height : renderer.getDrawingBufferSize(_bufferSize).y;
        this.glow.uniforms.uHalfHeight!.value = height * 0.5;
      };
      this.show(points, -9);
    }
    this.group.updateMatrixWorld(true);
  }

  private show(
    object: Mesh<BufferGeometry, ShaderMaterial> | Points<BufferGeometry, ShaderMaterial>,
    order: number,
  ): void {
    object.renderOrder = order;
    object.frustumCulled = false;
    this.geometries.push(object.geometry);
    this.group.add(object);
  }

  private applyLook(look: LandLook, spec: ThemeSpec): void {
    const { light, uniforms } = this;
    const set = (uniform: IUniform, [color, strength]: readonly [number, number]): void => {
      (uniform.value as Color).setHex(color).multiplyScalar(strength);
    };
    set(light.uKey, look.key);
    set(light.uSky, look.sky);
    set(light.uBounce, look.bounce);
    set(light.uBack, look.back);
    set(light.uWindow, look.window ?? [0xffc36a, 1.2]);
    light.uShutter.value.setHex(look.shutter ?? 0x3f6a5a);
    light.uLit.value = look.lit ?? 0.5;
    light.uLampGain.value = look.lampGain ?? 1.6;
    light.uVeil.value = look.veil ?? 0;
    (uniforms.uHazeRange.value as Vector2).set(...look.haze);
    (uniforms.uFogColor.value as Color).setHex(look.fog?.color ?? spec.sky.haze);
    (uniforms.uFog.value as Vector2).set(look.fog?.amount ?? 0, look.fog?.top ?? 1);
  }

  /** Moves what moves; `calm` (reduced motion) slows it down. */
  update(time: number, calm: boolean): void {
    const t = time * (calm ? 0.3 : 1);
    const matrices = this.light.uRig.value;
    this.rigs.forEach((motion, i) => motion(matrices[i + 1], t));
  }

  private clear(): void {
    this.group.clear();
    for (const geometry of this.geometries) geometry.dispose();
    this.geometries = [];
    this.rigs = [];
    this.current = '';
  }

  dispose(): void {
    this.clear();
    this.scene.remove(this.group);
    for (const material of [this.solid, this.decal, this.glow]) material.dispose();
  }
}
