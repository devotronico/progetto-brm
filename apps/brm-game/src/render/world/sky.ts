/**
 * Backdrop of every arena: a gradient evening sky with a few stars (and, in some
 * worlds, a moon or a ringed planet), the ground far below the floating stage
 * (one shader per theme on a big disc, see grounds.ts) and, standing on it, the
 * land of the theme with everything that lives there (see land/). None of them
 * needs textures. Over the bay of Naples, New Year's fireworks burst around and
 * below the stage, where the camera looking down sees them; over the snowy
 * mountain it snows. Each is one cloud of points animated wholly on the GPU.
 */
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  type IUniform,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import type { ThemeId } from '../../sim/types';
import { BAY_FRAGMENT, FIREWORKS_COMMON, GROUND_FRAGMENTS, GROUND_VERTEX } from './grounds';
import { LandView } from './land/land';
import type { StageLayout, ThemeSpec } from './themeKit';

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
uniform float uStars;
uniform vec3 uOrbColor;
uniform vec3 uOrbDir;
uniform float uOrbSize;
uniform float uOrbRing;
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
    col += vec3(1.0, 0.95, 0.85) * star * twinkle * smoothstep(0.04, 0.3, h) * 1.4 * uStars;
  }

  // A moon or a planet: a disc lit from the afterglow side, a soft halo, maybe a tilted ring.
  if (uOrbSize > 0.0) {
    vec3 od = normalize(uOrbDir);
    vec3 right = normalize(cross(od, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(right, od);
    vec2 q = vec2(dot(d, right), dot(d, up)) / uOrbSize;
    float facing = step(0.0, dot(d, od));
    float r = length(q);
    float disc = smoothstep(1.0, 0.96, r) * facing;
    vec2 lit = normalize(vec2(dot(uSunDir, right), dot(uSunDir, up)) + vec2(1e-4));
    float shade = 0.55 + 0.45 * clamp(dot(q, lit) * 0.9 + 0.35, 0.0, 1.0);
    float craters = 0.9 + 0.1 * hash21(floor(q * 5.0 + 7.0));
    vec3 body = uOrbColor * shade * craters;
    float halo = exp(-max(r - 1.0, 0.0) * 2.2) * (1.0 - disc) * facing;
    col += uOrbColor * halo * 0.22;
    if (uOrbRing > 0.5) {
      // The ring is a flat ellipse around the disc; its far half hides behind the planet.
      float a = -0.35;
      vec2 rq = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
      float rr = length(vec2(rq.x, rq.y * 3.4));
      float band = smoothstep(1.35, 1.45, rr) * smoothstep(2.25, 2.1, rr) * (0.75 + 0.25 * sin(rr * 30.0));
      float behind = step(0.0, rq.y) * disc;
      col = mix(col, body, disc);
      col = mix(col, mix(uOrbColor, vec3(1.0), 0.35), band * (1.0 - behind) * 0.8 * facing);
    } else {
      col = mix(col, body, disc);
    }
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The bursts: every slot has a rocket climbing from the water, the flash of the
 * burst and a shell of sparks with short trails that spread, fall and fade.
 * Positions and colours come from the schedule; the vertices only say which
 * slot, which part and which direction they are.
 */
const FIREWORKS_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uWaterY;
uniform float uHalfHeight;
${FIREWORKS_COMMON}
/** x: slot, y: role (0 spark, 1 climbing rocket, 2 flash), z: lag behind the head in seconds, w: seed. */
attribute vec4 aSpark;
varying vec3 vColor;
void main() {
  float s = aSpark.x;
  vec2 cyc = fwCycle(s);
  float k = fwKey(s, cyc.y);
  vec3 c = fwCentre(k);
  float lag = aSpark.z;
  float seed = aSpark.w;
  vec3 pos = c;
  vec3 col;
  float bright;
  float size;
  if (aSpark.y > 1.5) {
    float tt = cyc.x - FW_CLIMB;
    bright = step(0.0, tt) * exp(-tt * 9.0) * 0.55 * (1.0 - uCalm);
    col = mix(fwColour(k + 9.9), vec3(1.0), 0.5);
    size = 2.4;
  } else if (aSpark.y > 0.5) {
    float tt = cyc.x - lag;
    float u = clamp(tt / FW_CLIMB, 0.0, 1.0);
    float rise = 1.0 - (1.0 - u) * (1.0 - u);
    pos = vec3(c.x + sin(u * 9.0 + seed * 6.0) * 0.05, mix(uWaterY, c.y, rise), c.z);
    bright = step(0.0, tt) * step(tt, FW_CLIMB) * (1.0 - lag * 7.0) * 1.3;
    col = vec3(1.0, 0.7, 0.35);
    size = 0.15 - lag * 0.8;
  } else {
    float tt = cyc.x - FW_CLIMB - lag;
    float life = FW_LIFE - 0.6 + fwHash(k + 4.1) * 0.6;
    float radius = 1.7 + fwHash(k + 5.3) * 1.2;
    float yaw = fwHash(k + 6.7) * 6.2831853;
    vec3 d = position;
    d = vec3(d.x * cos(yaw) - d.z * sin(yaw), d.y, d.x * sin(yaw) + d.z * cos(yaw));
    float spread = 1.0 - exp(-2.6 * max(tt, 0.0));
    pos = c + d * radius * spread - vec3(0.0, 0.32 * tt * tt, 0.0);
    float fade = clamp(1.0 - tt / life, 0.0, 1.0);
    bright = step(0.0, tt) * fade * fade * (1.0 + 1.8 * exp(-tt * 12.0) * (1.0 - uCalm)) * (1.0 - lag * 9.0);
    // Some rounds crackle as they die.
    float crackle = step(0.55, fwHash(k + 8.3)) * (1.0 - uCalm) * smoothstep(0.45, 0.9, tt / life);
    bright *= 1.0 - crackle * (0.5 + 0.5 * sin(tt * 47.0 + seed * 40.0));
    // Two-tone rounds: half of their sparks take a second colour.
    float second = step(0.5, fwHash(k + 9.1)) * step(0.5, seed);
    col = mix(fwColour(k + 9.9), fwColour(k + 3.3), second);
    size = (0.13 - lag * 0.6) * (0.85 + 0.3 * seed);
  }
  bright *= fwOn(s) * (1.0 - uCalm * 0.4);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = bright > 0.004 ? max(1.5, size * projectionMatrix[1][1] * uHalfHeight / -mv.z) : 0.0;
  vColor = col * bright * 1.6;
}
`;

const FIREWORKS_FRAGMENT = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  float a = 1.0 - d;
  gl_FragColor = vec4(vColor * a * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Number of slots of the schedule (FW_SLOTS), sparks in a shell and trail points per spark. */
const FIREWORK_SLOTS = 7;
const FIREWORK_SPARKS = 48;
const FIREWORK_LAGS = [0, 0.035, 0.07] as const;
const ROCKET_LAGS = [0, 0.03, 0.06, 0.09] as const;

/** One point per spark, per trail step, per climbing rocket and per flash, for every slot. */
function buildFireworks(): BufferGeometry {
  const directions: number[] = [];
  const sparks: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const push = (slot: number, role: number, lag: number, seed: number, dx = 0, dy = 0, dz = 0): void => {
    directions.push(dx, dy, dz);
    sparks.push(slot, role, lag, seed);
  };
  for (let slot = 0; slot < FIREWORK_SLOTS; slot++) {
    push(slot, 2, 0, 0);
    for (const lag of ROCKET_LAGS) push(slot, 1, lag, slot * 0.37);
    for (let i = 0; i < FIREWORK_SPARKS; i++) {
      // A Fibonacci sphere: an even shell of directions, each nudged a little.
      const y = 1 - (2 * (i + 0.5)) / FIREWORK_SPARKS;
      const r = Math.sqrt(1 - y * y);
      const a = i * golden;
      const jitter = 0.9 + 0.1 * Math.sin(i * 12.9898 + slot * 78.233);
      const seed = (Math.sin(i * 91.7 + slot * 17.3) * 0.5 + 0.5) % 1;
      for (const lag of FIREWORK_LAGS) {
        push(slot, 0, lag, seed, Math.cos(a) * r * jitter, y * jitter, Math.sin(a) * r * jitter);
      }
    }
  }
  const geometry = new BufferGeometry();
  // `position` carries the direction of each spark: the shader places everything itself.
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(directions), 3));
  geometry.setAttribute('aSpark', new BufferAttribute(new Float32Array(sparks), 4));
  return geometry;
}

/**
 * Falling snow: flakes in a box around the stage, each drifting down at its own pace
 * and coming back in at the top. `position` carries where in the box a flake starts
 * (0..1) and `aFlake` its size, speed and phase.
 */
const SNOWFALL_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uCalm;
uniform float uHalfHeight;
attribute vec3 aFlake;
varying float vAlpha;
void main() {
  float pace = mix(1.0, 0.45, uCalm);
  float y = fract(position.y - uTime * pace * (0.055 + 0.05 * aFlake.y));
  float sway = uTime * pace * (0.5 + 0.5 * aFlake.y) + aFlake.z * 6.2831853;
  vec3 pos = vec3(
    (fract(position.x + uTime * pace * 0.012) - 0.5) * 36.0 + sin(sway) * 0.35,
    y * 15.0 - 8.0,
    (position.z - 0.5) * 30.0 + cos(sway * 0.8) * 0.35
  );
  vAlpha = smoothstep(0.0, 0.12, y) * smoothstep(1.0, 0.88, y) * step(uCalm * 0.5, aFlake.z);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.5, (0.055 + 0.07 * aFlake.x) * projectionMatrix[1][1] * uHalfHeight / -mv.z);
}
`;

const SNOWFALL_FRAGMENT = /* glsl */ `
varying float vAlpha;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  gl_FragColor = vec4(vec3(0.92, 0.96, 1.0), (1.0 - d) * vAlpha * 0.8);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SNOWFLAKES = 420;

function buildSnowfall(): BufferGeometry {
  const seeds = new Float32Array(SNOWFLAKES * 3);
  const flakes = new Float32Array(SNOWFLAKES * 3);
  const spread = (i: number, step: number): number => (i * step) % 1;
  for (let i = 0; i < SNOWFLAKES; i++) {
    // Low-discrepancy sequences: no clumps and no holes.
    seeds.set([spread(i + 1, 0.8191725134), spread(i + 1, 0.6710436067), spread(i + 1, 0.5497004779)], i * 3);
    flakes.set([spread(i + 1, 0.3819660113), spread(i + 1, 0.7548776662), spread(i + 1, 0.4142135624)], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(seeds, 3));
  geometry.setAttribute('aFlake', new BufferAttribute(flakes, 3));
  return geometry;
}

/** Themes whose land is the bay of Naples, with New Year's fireworks over it. */
const BAY_THEMES: ReadonlySet<ThemeId> = new Set<ThemeId>(['napoli']);

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const _bufferSize = new Vector2();

/** Where the moon or planet of a theme hangs: high up, on the side opposite the afterglow. */
const ORB_DIRECTION = new Vector3(0.62, 0.42, -0.66).normalize();

export class SkyView {
  private readonly scene: Scene;
  private readonly dome: Mesh<SphereGeometry, ShaderMaterial>;
  /** A wide disc at the depth of the land. Each theme paints it its own way: its material is made the first time it is played. */
  private readonly ground: Mesh<CircleGeometry, ShaderMaterial>;
  private readonly groundMaterials = new Map<ThemeId, ShaderMaterial>();
  private readonly groundUniforms: Record<string, IUniform>;
  /** What stands on the ground. */
  private readonly land: LandView;
  private readonly fireworks: Points<BufferGeometry, ShaderMaterial>;
  private readonly snowfall: Points<BufferGeometry, ShaderMaterial>;
  /** Reduced motion (the browser preference): the fireworks thin out and stop flashing, the snow falls slower and thinner. */
  private readonly motion: MediaQueryList | null;
  private readonly calm = { value: 0 };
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
      uHazeRange: { value: new Vector2(60, 220) },
      uFogColor: { value: new Color() },
      uFog: { value: new Vector2() },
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
          uStars: { value: 1 },
          uOrbColor: { value: new Color() },
          uOrbDir: { value: ORB_DIRECTION },
          uOrbSize: { value: 0 },
          uOrbRing: { value: 0 },
        },
        side: BackSide,
        depthWrite: false,
      }),
    );
    this.dome.frustumCulled = false;
    // Drawn after the opaque scene so that covered pixels are rejected by the depth test.
    this.dome.renderOrder = 10;
    this.dome.matrixAutoUpdate = false;

    scene.add(this.dome);
    this.land = new LandView(scene, shared, this.calm);
    this.groundUniforms = { ...shared, ...this.land.light, uCalm: this.calm };
    this.ground = new Mesh(new CircleGeometry(280, 48).rotateX(-Math.PI / 2), new ShaderMaterial());
    this.ground.visible = false;
    this.ground.frustumCulled = false;
    // Drawn after the stage and the land, so that covered pixels are rejected by the depth test.
    this.ground.renderOrder = 9;
    scene.add(this.ground);

    this.fireworks = new Points(
      buildFireworks(),
      new ShaderMaterial({
        vertexShader: FIREWORKS_VERTEX,
        fragmentShader: FIREWORKS_FRAGMENT,
        uniforms: { uTime: shared.uTime, uCalm: this.calm, uWaterY: { value: 0 }, uHalfHeight: { value: 360 } },
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.fireworks.frustumCulled = false;
    this.fireworks.visible = false;
    this.fireworks.renderOrder = 11;
    this.snowfall = new Points(
      buildSnowfall(),
      new ShaderMaterial({
        vertexShader: SNOWFALL_VERTEX,
        fragmentShader: SNOWFALL_FRAGMENT,
        uniforms: { uTime: shared.uTime, uCalm: this.calm, uHalfHeight: { value: 360 } },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.snowfall.frustumCulled = false;
    this.snowfall.visible = false;
    this.snowfall.renderOrder = 26;
    // Point sizes are in pixels: they follow the height of whatever is being drawn (canvas or glow buffer).
    for (const points of [this.fireworks, this.snowfall]) {
      points.onBeforeRender = (renderer: WebGLRenderer) => {
        const target = renderer.getRenderTarget();
        const height = target ? target.height : renderer.getDrawingBufferSize(_bufferSize).y;
        points.material.uniforms.uHalfHeight!.value = height * 0.5;
      };
      scene.add(points);
    }

    this.motion =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(REDUCED_MOTION)
        : null;
  }

  private groundMaterial(spec: ThemeSpec): ShaderMaterial {
    let material = this.groundMaterials.get(spec.id);
    if (!material) {
      material = new ShaderMaterial({
        vertexShader: GROUND_VERTEX,
        fragmentShader: BAY_THEMES.has(spec.id) ? BAY_FRAGMENT : GROUND_FRAGMENTS[spec.ground],
        uniforms: this.groundUniforms,
      });
      this.groundMaterials.set(spec.id, material);
    }
    return material;
  }

  setTheme(spec: ThemeSpec, layout: StageLayout): void {
    const u = this.dome.material.uniforms;
    (u.uZenith!.value as Color).setHex(spec.sky.zenith);
    (u.uUpper!.value as Color).setHex(spec.sky.upper);
    (u.uHorizon!.value as Color).setHex(spec.sky.horizon);
    (u.uGlow!.value as Color).setHex(spec.sky.glow);
    (u.uHaze!.value as Color).setHex(spec.sky.haze);
    (u.uNadir!.value as Color).setHex(spec.sky.nadir);
    u.uStars!.value = spec.sky.stars ?? 1;
    const orb = spec.sky.orb;
    u.uOrbSize!.value = orb ? orb.size : 0;
    u.uOrbRing!.value = orb?.ring ? 1 : 0;
    (u.uOrbColor!.value as Color).setHex(orb ? orb.color : 0);
    const depth = LandView.depthOf(spec, layout);
    this.ground.material = this.groundMaterial(spec);
    this.ground.position.y = -depth;
    this.ground.visible = true;
    this.land.setTheme(spec, layout);
    this.fireworks.visible = BAY_THEMES.has(spec.id);
    this.snowfall.visible = spec.ground === 'snow';
    this.fireworks.material.uniforms.uWaterY!.value = -depth;
  }

  update(camera: PerspectiveCamera, time: number): void {
    this.dome.material.uniforms.uTime!.value = time;
    this.calm.value = this.motion?.matches ? 1 : 0;
    this.land.update(time, this.calm.value > 0);
    this.dome.matrix.makeTranslation(camera.position.x, camera.position.y, camera.position.z);
    this.dome.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    this.land.dispose();
    for (const mesh of [this.dome, this.ground, this.fireworks, this.snowfall]) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    for (const material of this.groundMaterials.values()) material.dispose();
  }
}
