/**
 * Backdrop of every arena: a gradient evening sky with a few stars, and what
 * lies far below the floating stage (a village seen from above, or the sea).
 * Both are single full-screen-ish shaders; they never need textures.
 */
import {
  BackSide,
  CircleGeometry,
  Color,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import type { ThemeSpec } from './themeKit';

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  // Keep the dome on the far plane so that it never clips and always sits behind the scene.
  gl_Position.z = gl_Position.w;
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uUpper;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uHaze;
uniform vec3 uNadir;
uniform vec3 uSunDir;
uniform float uTime;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col;
  if (h >= 0.0) {
    float t = pow(h, 0.6);
    col = mix(uHorizon, uUpper, smoothstep(0.0, 0.4, t));
    col = mix(col, uZenith, smoothstep(0.3, 1.0, t));
  } else {
    col = mix(uHaze, uNadir, smoothstep(0.0, 0.75, pow(-h, 0.65)));
  }
  float toSun = max(dot(normalize(d.xz + vec2(1e-5)), normalize(uSunDir.xz)), 0.0);
  float band = exp(-abs(h) * 8.0);
  col = mix(col, uGlow, band * (0.25 + 0.75 * pow(toSun, 2.5)) * 0.9);

  if (h > 0.04) {
    vec2 sph = vec2(atan(d.z, d.x) * 28.0, asin(h) * 44.0);
    vec2 cell = floor(sph);
    vec2 f = fract(sph) - 0.5;
    float rnd = hash21(cell);
    vec2 off = (vec2(hash21(cell + 3.1), hash21(cell + 7.7)) - 0.5) * 0.7;
    float star = step(0.86, rnd) * smoothstep(0.11, 0.0, length(f - off));
    float twinkle = 0.65 + 0.35 * sin(uTime * (1.2 + rnd * 2.5) + rnd * 60.0);
    col += vec3(1.0, 0.95, 0.85) * star * twinkle * smoothstep(0.04, 0.3, h) * 1.4;
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const GROUND_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const GROUND_COMMON = /* glsl */ `
uniform vec3 uHaze;
uniform vec3 uNadir;
uniform vec3 uGlow;
uniform vec3 uSunDir;
uniform float uTime;
varying vec3 vWorld;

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

/** A sleeping countryside far below: dark fields, drifting mist and villages of warm windows. */
const VILLAGE_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
// One layer of window lights: a jittered dot in some cells of a grid, denser where the density is high.
vec3 windows(vec2 p, float cellSize, float density, float radius) {
  vec2 g = p / cellSize;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float rnd = hash21(id);
  vec2 off = (vec2(hash21(id + 1.7), hash21(id + 9.2)) - 0.5) * 0.7;
  float lit = step(1.0 - density, rnd);
  float d = length(f - off);
  float twinkle = 0.78 + 0.22 * sin(uTime * (0.8 + rnd * 2.0) + rnd * 40.0);
  vec3 warm = mix(vec3(1.0, 0.5, 0.2), vec3(1.0, 0.86, 0.55), hash21(id + 3.3));
  float halo = smoothstep(radius * 4.0, 0.0, d);
  return warm * lit * twinkle * (smoothstep(radius, radius * 0.25, d) * 1.6 + halo * halo * 0.2);
}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  float fields = vnoise(p * 0.03) * 0.6 + vnoise(p * 0.09 + 13.0) * 0.4;
  vec3 col = mix(uNadir * 0.85, uNadir * 1.6 + vec3(0.012, 0.0, 0.03), fields);

  // Villages: smooth blobs where the lights gather, with a faint glow of their own.
  float town = smoothstep(0.52, 0.8, vnoise(p * 0.028 + 7.3) * 0.75 + vnoise(p * 0.085 + 2.1) * 0.25);
  col += vec3(0.95, 0.42, 0.3) * town * 0.055;
  vec3 lights = windows(p, 1.9, 0.08 + 0.62 * town, 0.16) + windows(p + 37.0, 0.95, 0.5 * town, 0.14) * 0.7;

  // Mist drifting between the stage and the land dims the lights here and there.
  float mist = smoothstep(0.45, 0.85, vnoise(p * 0.022 + vec2(uTime * 0.012, 4.0)) * 0.7 + vnoise(p * 0.07 - vec2(0.0, uTime * 0.02)) * 0.3);
  col = mix(col + lights * (1.0 - mist * 0.85), uHaze * 0.85, mist * 0.3);

  col = mix(col, uHaze, smoothstep(70.0, 250.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Evening sea: slow swell, the afterglow mirrored towards the horizon and a few glints. */
const WATER_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  vec3 toEye = normalize(cameraPosition - vWorld);
  float swell = sin(p.x * 0.55 + uTime * 0.6) * 0.35 + sin(p.y * 0.8 - uTime * 0.45) * 0.35
    + (vnoise(p * 0.9 + vec2(uTime * 0.25, -uTime * 0.18)) - 0.5) * 0.6;
  vec3 deep = uNadir * 1.15 + vec3(0.0, 0.025, 0.05);
  vec3 shallow = uNadir * 1.6 + vec3(0.01, 0.1, 0.16);
  vec3 col = mix(deep, shallow, 0.5 + swell * 0.55);

  float fresnel = pow(1.0 - max(toEye.y, 0.0), 2.6);
  col = mix(col, uHaze * 1.25, fresnel * 0.65);

  float toSun = max(dot(normalize(p + vec2(1e-4)), normalize(uSunDir.xz)), 0.0);
  col += uGlow * pow(toSun, 9.0) * smoothstep(8.0, 120.0, dist) * (0.22 + 0.18 * swell);

  vec2 g = p * 1.6 + vec2(swell * 0.8, -swell * 0.6);
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float rnd = hash21(id);
  float glint = step(0.93, rnd) * smoothstep(0.2, 0.0, length(f)) * max(0.0, sin(uTime * (1.5 + rnd * 3.0) + rnd * 50.0));
  col += vec3(0.75, 0.85, 1.0) * glint * 0.5;

  col = mix(col, uHaze, smoothstep(60.0, 230.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const VILLAGE_DEPTH = 46;

export class SkyView {
  private readonly scene: Scene;
  private readonly dome: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly village: Mesh<CircleGeometry, ShaderMaterial>;
  private readonly water: Mesh<CircleGeometry, ShaderMaterial>;
  /** Direction towards the afterglow (the sun has just set behind the far side of the stage). */
  readonly sunDirection = new Vector3(-0.35, 0, -1).normalize();

  constructor(scene: Scene) {
    this.scene = scene;
    const shared = {
      uHaze: { value: new Color() },
      uNadir: { value: new Color() },
      uGlow: { value: new Color() },
      uSunDir: { value: this.sunDirection },
      uTime: { value: 0 },
    };
    this.dome = new Mesh(
      new SphereGeometry(90, 32, 20),
      new ShaderMaterial({
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        uniforms: {
          ...shared,
          uZenith: { value: new Color() },
          uUpper: { value: new Color() },
          uHorizon: { value: new Color() },
        },
        side: BackSide,
        depthWrite: false,
      }),
    );
    this.dome.frustumCulled = false;
    // Drawn after the opaque scene so that covered pixels are rejected by the depth test.
    this.dome.renderOrder = 10;
    this.dome.matrixAutoUpdate = false;

    const disc = (): CircleGeometry => new CircleGeometry(280, 48).rotateX(-Math.PI / 2);
    this.village = new Mesh(
      disc(),
      new ShaderMaterial({ vertexShader: GROUND_VERTEX, fragmentShader: VILLAGE_FRAGMENT, uniforms: shared }),
    );
    this.water = new Mesh(
      disc(),
      new ShaderMaterial({ vertexShader: GROUND_VERTEX, fragmentShader: WATER_FRAGMENT, uniforms: shared }),
    );
    for (const ground of [this.village, this.water]) {
      ground.frustumCulled = false;
      ground.renderOrder = 9;
      ground.visible = false;
    }
    this.village.position.y = -VILLAGE_DEPTH;
    scene.add(this.dome, this.village, this.water);
  }

  setTheme(spec: ThemeSpec): void {
    const u = this.dome.material.uniforms;
    (u.uZenith!.value as Color).setHex(spec.sky.zenith);
    (u.uUpper!.value as Color).setHex(spec.sky.upper);
    (u.uHorizon!.value as Color).setHex(spec.sky.horizon);
    (u.uGlow!.value as Color).setHex(spec.sky.glow);
    (u.uHaze!.value as Color).setHex(spec.sky.haze);
    (u.uNadir!.value as Color).setHex(spec.sky.nadir);
    this.village.visible = spec.ground === 'village';
    this.water.visible = spec.ground === 'water';
    this.water.position.y = spec.waterLevel;
  }

  update(camera: PerspectiveCamera, time: number): void {
    this.dome.material.uniforms.uTime!.value = time;
    this.dome.matrix.makeTranslation(camera.position.x, camera.position.y, camera.position.z);
    this.dome.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.dome, this.village, this.water]) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
