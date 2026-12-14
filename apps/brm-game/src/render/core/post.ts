/**
 * Glow for the highest quality level. The frame itself is drawn straight to the
 * canvas as usual (with its multisampling); the scene is then drawn once more
 * into a small HDR buffer, whose brightest parts are blurred through a chain of
 * half-size buffers and added on top of the canvas.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';

const LEVELS = 5;
const THRESHOLD = 1.05;
const KNEE = 0.3;
const STRENGTH = 0.55;

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BOX = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 box(float spread) {
  vec4 o = uTexel.xyxy * vec4(-spread, -spread, spread, spread);
  return 0.25 * (texture2D(tSource, vUv + o.xy).rgb + texture2D(tSource, vUv + o.zy).rgb
    + texture2D(tSource, vUv + o.xw).rgb + texture2D(tSource, vUv + o.zw).rgb);
}
`;

/** Keeps what is brighter than the threshold, with a soft knee so that the glow does not pop in. */
const PREFILTER = /* glsl */ `
${BOX}
void main() {
  vec3 c = box(1.0);
  float peak = max(c.r, max(c.g, c.b));
  float soft = clamp(peak - ${THRESHOLD.toFixed(3)} + ${KNEE.toFixed(3)}, 0.0, ${(2 * KNEE).toFixed(3)});
  soft = soft * soft / ${(4 * KNEE).toFixed(3)};
  float keep = max(soft, peak - ${THRESHOLD.toFixed(3)}) / max(peak, 1e-4);
  gl_FragColor = vec4(min(c * keep, vec3(6.0)), 1.0);
}
`;

const DOWNSAMPLE = /* glsl */ `
${BOX}
void main() {
  gl_FragColor = vec4(box(1.0), 1.0);
}
`;

/** Adds the blurrier level below to this one. */
const UPSAMPLE = /* glsl */ `
${BOX}
uniform sampler2D tDetail;
void main() {
  gl_FragColor = vec4(texture2D(tDetail, vUv).rgb + box(0.5), 1.0);
}
`;

const COMPOSITE = /* glsl */ `
uniform sampler2D tSource;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tSource, vUv).rgb * ${STRENGTH.toFixed(3)}, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function pass(fragmentShader: string, extra: Record<string, { value: Texture | null }> = {}): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader,
    uniforms: { tSource: { value: null }, uTexel: { value: new Vector2() }, ...extra },
    depthTest: false,
    depthWrite: false,
  });
}

export class GlowPipeline {
  /** Half-float colour buffers are an extension in WebGL 2: without it there is no glow. */
  static supported(renderer: WebGLRenderer): boolean {
    return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  }

  private readonly renderer: WebGLRenderer;
  private readonly sceneTarget: WebGLRenderTarget;
  private readonly down: WebGLRenderTarget[] = [];
  private readonly up: WebGLRenderTarget[] = [];
  private readonly prefilter = pass(PREFILTER);
  private readonly downsample = pass(DOWNSAMPLE);
  private readonly upsample = pass(UPSAMPLE, { tDetail: { value: null } });
  private readonly composite = pass(COMPOSITE);
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly triangle: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.sceneTarget = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    this.composite.blending = AdditiveBlending;
    this.composite.transparent = true;
    const options = { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter };
    for (let i = 0; i < LEVELS; i++) {
      this.down.push(new WebGLRenderTarget(1, 1, options));
      if (i < LEVELS - 1) this.up.push(new WebGLRenderTarget(1, 1, options));
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.triangle = new Mesh(geometry, this.composite);
    this.triangle.frustumCulled = false;
  }

  /** Size of the drawing buffer in device pixels. */
  setSize(width: number, height: number): void {
    let w = Math.max(2, width >> 1);
    let h = Math.max(2, height >> 1);
    this.sceneTarget.setSize(w, h);
    for (let i = 0; i < LEVELS; i++) {
      w = Math.max(2, w >> 1);
      h = Math.max(2, h >> 1);
      this.down[i]!.setSize(w, h);
      this.up[i]?.setSize(w, h);
    }
  }

  /** Gets the shaders of `scene` compiled for the glow buffer as well (they differ from the canvas ones). */
  compile(scene: Scene, camera: Camera): void {
    const previous = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.sceneTarget);
    this.renderer.compile(scene, camera);
    this.renderer.setRenderTarget(previous);
  }

  /** Adds the glow of `scene` to the frame that was just drawn on the canvas. */
  render(scene: Scene, camera: Camera): void {
    const { renderer, down, up } = this;
    // The shadow maps of this frame are already up to date.
    const shadowUpdates = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.sceneTarget);
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = shadowUpdates;

    this.blit(this.prefilter, this.sceneTarget, down[0]!);
    for (let i = 1; i < LEVELS; i++) this.blit(this.downsample, down[i - 1]!, down[i]!);
    let blurred = down[LEVELS - 1]!;
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.upsample.uniforms.tDetail!.value = down[i]!.texture;
      this.blit(this.upsample, blurred, up[i]!);
      blurred = up[i]!;
    }

    renderer.autoClear = false;
    this.blit(this.composite, blurred, null);
    renderer.autoClear = true;
  }

  private blit(material: ShaderMaterial, source: WebGLRenderTarget, target: WebGLRenderTarget | null): void {
    material.uniforms.tSource!.value = source.texture;
    (material.uniforms.uTexel!.value as Vector2).set(1 / source.width, 1 / source.height);
    this.triangle.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.triangle, this.camera);
  }

  dispose(): void {
    this.sceneTarget.dispose();
    for (const target of this.down) target.dispose();
    for (const target of this.up) target.dispose();
    for (const material of [this.prefilter, this.downsample, this.upsample, this.composite]) material.dispose();
    this.triangle.geometry.dispose();
  }
}
