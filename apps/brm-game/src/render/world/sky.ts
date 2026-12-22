/**
 * Backdrop of every arena: a gradient evening sky with a few stars (and, in some
 * worlds, a moon or a ringed planet), and what lies far below the floating stage:
 * a village seen from above or the sea under the battle arenas, the land of its
 * world under every map of the adventure. All are single full-screen-ish
 * shaders; they never need textures. Over the bay of Naples, New Year's
 * fireworks burst around and below the stage, where the camera looking down
 * sees them; over the snowy mountain it snows. Each is one cloud of points
 * animated wholly on the GPU.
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
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import type { ThemeId } from '../../sim/types';
import type { GroundKind, ThemeSpec } from './themeKit';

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

/** Night fog rolling over the graves, a few cold will-o'-wisps drifting in the gaps. */
const MIST_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  float land = vnoise(p * 0.05) * 0.6 + vnoise(p * 0.16 + 3.0) * 0.4;
  vec3 col = mix(uNadir * 0.7, uNadir * 1.5, land);
  // Rows of tiny pale headstones far below, where the fog lets them through.
  vec2 g = p * vec2(0.9, 1.6);
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float stone = step(0.55, hash21(id)) * step(abs(f.x), 0.12) * step(abs(f.y + 0.05), 0.16);
  col += uHaze * stone * 0.35;
  float fog = vnoise(p * 0.05 + vec2(uTime * 0.035, 0.0)) * 0.6 + vnoise(p * 0.16 - vec2(0.0, uTime * 0.05)) * 0.4;
  fog = smoothstep(0.3, 0.85, fog);
  col = mix(col, uHaze * 1.3, fog * 0.8);
  vec2 w = p / 3.4 + vec2(0.0, uTime * 0.04);
  vec2 wid = floor(w);
  float rnd = hash21(wid);
  vec2 off = (vec2(hash21(wid + 1.3), hash21(wid + 5.1)) - 0.5) * 0.55
    + 0.1 * vec2(sin(uTime * 0.7 + rnd * 20.0), cos(uTime * 0.6 + rnd * 30.0));
  float dw = length(fract(w) - 0.5 - off);
  float on = step(0.9, rnd);
  float pulse = 0.6 + 0.4 * sin(uTime * (1.0 + rnd * 2.0) + rnd * 50.0);
  float halo = smoothstep(0.45, 0.0, dw);
  col += vec3(0.45, 1.0, 0.75) * on * pulse * (smoothstep(0.07, 0.02, dw) * 1.3 + halo * halo * 0.3) * (1.0 - fog * 0.5);
  col = mix(col, uHaze, smoothstep(55.0, 230.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The gardens of the haunted villa: a hedge maze by moonlight, pale gravel
 * between dark hedges, a cold lantern at some of the crossings, fog creeping in.
 */
const MAZE_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
// 1 inside a hedge: every cell has one on its north or on its west side (a binary-tree maze).
float hedge(vec2 p, float w) {
  vec2 id = floor(p);
  vec2 f = fract(p);
  float north = step(0.5, hash21(id));
  float own = mix(1.0 - smoothstep(w, w + 0.05, f.x), 1.0 - smoothstep(w, w + 0.05, f.y), north);
  // The corner post, and the end of the hedges of the cells to the west and to the north.
  float corner = (1.0 - smoothstep(w, w + 0.05, f.x)) * (1.0 - smoothstep(w, w + 0.05, f.y));
  return max(own, corner);
}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  vec2 g = p / 2.1;
  float leaves = vnoise(p * 5.0) * 0.6 + vnoise(p * 11.0) * 0.4;
  float top = hedge(g + 0.03 * (leaves - 0.5), 0.3);
  // The moon comes from one side: the hedges throw their shadow on the gravel.
  float shade = hedge(g - vec2(0.14, -0.1), 0.3) * (1.0 - top);
  vec3 gravel = mix(uNadir * 1.7, uHaze * 0.72, 0.5 + 0.35 * vnoise(p * 7.0)) * (1.0 - 0.55 * shade);
  vec3 green = mix(vec3(0.01, 0.045, 0.05), vec3(0.045, 0.15, 0.13), leaves);
  vec3 col = mix(gravel, green, top);

  vec2 c = floor(g / 2.0);
  float rnd = hash21(c + 4.7);
  vec2 lamp = (c + 0.5) * 2.0 + vec2(0.65);
  float d = length((g - lamp) * vec2(1.0, 1.0));
  float on = step(0.72, rnd);
  float flick = 0.8 + 0.2 * sin(uTime * (1.4 + rnd * 2.0) + rnd * 40.0);
  float halo = smoothstep(1.05, 0.0, d);
  col += vec3(0.55, 0.62, 1.0) * on * flick * (smoothstep(0.1, 0.03, d) * 1.4 + halo * halo * 0.22);

  float fog = vnoise(p * 0.045 + vec2(uTime * 0.03, 0.0)) * 0.6 + vnoise(p * 0.14 - vec2(uTime * 0.02, uTime * 0.045)) * 0.4;
  fog = smoothstep(0.38, 0.85, fog);
  col = mix(col, uHaze * 1.15, fog * 0.72);
  col = mix(col, uHaze, smoothstep(45.0, 210.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** A slow sea of pastel clouds, their tops lit by the sunset, sparkles drifting over them. */
const CLOUDS_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  vec2 drift = vec2(uTime * 0.12, uTime * 0.04);
  float c = vnoise((p + drift) * 0.045) * 0.55 + vnoise((p + drift * 1.6) * 0.12 + 7.0) * 0.3
    + vnoise((p - drift) * 0.36) * 0.15;
  float puff = smoothstep(0.32, 0.72, c);
  vec3 low = uNadir * 1.3;
  vec3 high = mix(uHaze * 1.5, vec3(1.0, 0.9, 0.97), 0.4);
  vec3 col = mix(low, high, puff);
  // Bright rims where a billow rises.
  col += vec3(1.0, 0.95, 1.0) * smoothstep(0.62, 0.78, c) * 0.12;
  float toSun = max(dot(normalize(p + vec2(1e-4)), normalize(uSunDir.xz)), 0.0);
  col += uGlow * pow(toSun, 5.0) * puff * 0.3;
  vec2 g = p * 0.9 + vec2(0.0, uTime * 0.3);
  vec2 id = floor(g);
  float rnd = hash21(id);
  float sparkle = step(0.94, rnd) * smoothstep(0.1, 0.0, length(fract(g) - 0.5))
    * max(0.0, sin(uTime * (1.5 + rnd * 3.0) + rnd * 40.0));
  col += vec3(1.0, 0.92, 0.7) * sparkle * 0.8;
  col = mix(col, uHaze * 1.2, smoothstep(60.0, 240.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Desert dunes at sunset: long warped ridges, fine ripples, the sunny flanks glowing. */
const DUNES_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  float warp = vnoise(p * 0.035) * 7.0 + vnoise(p * 0.09 + 5.0) * 2.0;
  float ridge = sin(p.x * 0.16 + p.y * 0.06 + warp);
  float flank = 0.5 + 0.5 * ridge;
  vec3 col = mix(uNadir * 1.2, uHaze * 1.25, smoothstep(0.0, 1.0, flank));
  // The crest of every dune catches the sun.
  col += uGlow * smoothstep(0.86, 0.98, flank) * 0.18;
  float ripple = sin(p.x * 2.2 + p.y * 0.9 + vnoise(p * 0.5) * 5.0) * 0.5 + 0.5;
  col *= 0.93 + 0.07 * ripple;
  // Wind lifts a little sand off the crests.
  float blown = vnoise(p * 0.2 + vec2(uTime * 0.4, 0.0)) * smoothstep(0.7, 1.0, flank);
  col += uHaze * blown * 0.08;
  float toSun = max(dot(normalize(p + vec2(1e-4)), normalize(uSunDir.xz)), 0.0);
  col += uGlow * pow(toSun, 8.0) * 0.12;
  col = mix(col, uHaze, smoothstep(55.0, 230.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The surface of an alien planet: violet rock, craters, glowing pools and crystal veins. */
const CRATER_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  float rock = vnoise(p * 0.06) * 0.6 + vnoise(p * 0.22 + 9.0) * 0.4;
  vec3 col = mix(uNadir * 0.9, uNadir * 1.9 + vec3(0.03, 0.0, 0.05), rock);
  vec2 g = p / 6.0;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float rnd = hash21(id);
  vec2 off = (vec2(hash21(id + 2.7), hash21(id + 6.1)) - 0.5) * 0.4;
  float r = 0.12 + 0.22 * rnd;
  float d = length(f - off);
  float bowl = smoothstep(r, r * 0.75, d);
  float rim = smoothstep(r * 1.3, r, d) - bowl;
  col *= 1.0 - bowl * 0.35 + rim * 0.45;
  float pulse = 0.7 + 0.3 * sin(uTime * 1.3 + rnd * 30.0);
  col += vec3(0.1, 0.95, 0.8) * step(0.82, rnd) * smoothstep(r * 0.6, r * 0.2, d) * 0.45 * pulse;
  float vein = smoothstep(0.025, 0.0, abs(vnoise(p * 0.07 + 3.0) - 0.5));
  col += vec3(0.7, 0.3, 1.0) * vein * (0.3 + 0.15 * sin(uTime * 0.9 + p.x * 0.1));
  col = mix(col, uHaze, smoothstep(55.0, 230.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Woods of firs seen from above, for the valley of the castle and the one under the mountain. */
const FIRS = /* glsl */ `
// One layer of firs seen from above: x = how much of a tree covers the point, y = how high up the tree it is.
vec2 firs(vec2 p, float size, float density) {
  vec2 g = p / size;
  vec2 id = floor(g);
  vec2 best = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(float(i), float(j));
      float rnd = hash21(c + size);
      if (rnd > density) continue;
      vec2 o = c + 0.5 + (vec2(hash21(c + 2.3), hash21(c + 8.1)) - 0.5) * 0.7;
      vec2 q = g - o;
      float a = atan(q.y, q.x) + rnd * 6.0;
      // Tiers of branches: a star of many ragged points, one inside the other.
      float r = (0.46 + 0.26 * rnd) * (0.84 + 0.1 * cos(a * 11.0) + 0.06 * cos(a * 7.0 + rnd * 9.0));
      float h = 1.0 - length(q) / r;
      if (h > best.y) best = vec2(1.0, h);
    }
  }
  return best;
}
`;

/**
 * The caves under a mine: terraces of dark rock going down to a lake that glows
 * from below, veins of gold, clusters of crystals breathing light, and galleries lit
 * by rows of lanterns with a cart track along them.
 */
const CAVE_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
float depthAt(vec2 p) {
  return vnoise(p * 0.07 + 3.0) * 0.65 + vnoise(p * 0.19 + 11.0) * 0.25 + vnoise(p * 0.6) * 0.1;
}
// A gallery: x = how close to its track, y = how far along it.
vec2 gallery(vec2 p, float at, float phase) {
  float bend = p.y - at - sin(p.x * 0.16 + phase) * 2.6 - sin(p.x * 0.41 + phase * 2.0) * 0.7;
  return vec2(bend, p.x);
}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  float h = depthAt(p);
  // Terraces: a lit edge at the lip of each step, shade right under it.
  float steps = h * 9.0;
  float level = floor(steps);
  float edge = fract(steps);
  float grain = vnoise(p * 1.7) * 0.6 + vnoise(p * 4.3) * 0.4;
  vec3 rock = mix(uNadir * 0.7, uHaze * 1.15, clamp(level / 8.0, 0.0, 1.0));
  rock *= 0.72 + 0.5 * grain;
  rock *= 0.62 + 0.38 * smoothstep(0.0, 0.3, edge);
  rock += uGlow * 0.09 * smoothstep(0.86, 1.0, edge) * (0.4 + grain);
  vec3 col = rock;

  // Veins of gold in the rock, glinting here and there.
  float vein = smoothstep(0.018, 0.0, abs(vnoise(p * 0.21 + 31.0) - 0.5)) * smoothstep(0.45, 0.7, vnoise(p * 0.5 + 5.0));
  float glint = pow(vnoise(p * 6.0 + vec2(uTime * 0.25, 0.0)), 4.0);
  col += vec3(1.0, 0.62, 0.16) * vein * (0.3 + 1.6 * glint);

  // The lake in the deepest places: still water, lit from below.
  float lake = smoothstep(0.36, 0.32, h);
  float ripple = vnoise(p * 1.1 + vec2(uTime * 0.12, -uTime * 0.09)) * 0.6 + vnoise(p * 2.7 - uTime * 0.14) * 0.4;
  float net = smoothstep(0.09, 0.0, abs(ripple - 0.5));
  vec3 water = mix(vec3(0.01, 0.12, 0.16), vec3(0.03, 0.42, 0.46), smoothstep(0.34, 0.16, h));
  water += vec3(0.12, 0.6, 0.62) * net * 0.32;
  col = mix(col, water, lake);
  col += vec3(0.05, 0.5, 0.5) * smoothstep(0.05, 0.0, abs(h - 0.345)) * 0.3;

  // Clusters of crystals: a few facets around a point, and the light they give.
  vec2 g = p / 5.2;
  vec2 id = floor(g);
  float rnd = hash21(id + 3.3);
  vec2 off = (vec2(hash21(id + 1.9), hash21(id + 7.4)) - 0.5) * 0.55;
  vec2 q = (fract(g) - 0.5 - off) * 5.2;
  float a = atan(q.y, q.x) + rnd * 6.0;
  float star = 0.32 + 0.3 * pow(abs(cos(a * 2.5)), 6.0) + 0.16 * pow(abs(cos(a * 3.5 + 1.0)), 8.0);
  float here = step(0.6, rnd) * (1.0 - lake);
  float r = length(q);
  vec3 tint = rnd > 0.8 ? vec3(0.72, 0.36, 1.0) : vec3(0.2, 0.85, 1.0);
  float breath = 0.75 + 0.25 * sin(uTime * (0.7 + rnd) + rnd * 40.0);
  col += tint * here * smoothstep(2.3, 0.0, r) * smoothstep(2.3, 0.0, r) * 0.34 * breath;
  float facet = 0.6 + 0.4 * step(0.0, sin(a * 5.0));
  col = mix(col, tint * facet * (0.75 + 0.6 * breath), here * smoothstep(star, star * 0.86, r));

  // The galleries: a cart track and a lantern every few steps.
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 t = gallery(i == 1 ? p.yx : p, i == 0 ? -10.5 : i == 1 ? -14.0 : 13.0, 0.7 + fi * 1.9);
    float on = 1.0 - lake * 0.85;
    float bed = smoothstep(0.75, 0.5, abs(t.x));
    float sleeper = step(0.62, fract(t.y * 1.8)) * smoothstep(0.46, 0.4, abs(t.x));
    float rail = smoothstep(0.05, 0.02, abs(abs(t.x) - 0.26));
    col = mix(col, uHaze * 0.62, bed * 0.8 * on);
    col = mix(col, vec3(0.2, 0.11, 0.055), sleeper * 0.85);
    col = mix(col, vec3(0.42, 0.38, 0.4), rail);
    vec2 lamp = vec2(t.x - 0.85, (fract(t.y / 4.6) - 0.5) * 4.6);
    float ld = length(lamp);
    float flick = 0.88 + 0.12 * sin(uTime * 3.1 + floor(t.y / 4.6) * 17.0);
    float pool = smoothstep(2.4, 0.0, ld);
    col += vec3(1.0, 0.52, 0.16) * pool * pool * 0.62 * flick;
    col = mix(col, vec3(1.7, 1.15, 0.5), smoothstep(0.13, 0.07, ld));
  }

  // Dust hanging in the galleries, and the dark closing in.
  float dust = vnoise(p * 0.06 + vec2(uTime * 0.03, uTime * 0.015));
  col = mix(col, uHaze * 0.9, smoothstep(0.55, 0.95, dust) * 0.35);
  col = mix(col, uNadir * 0.55, smoothstep(24.0, 95.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The valley around the castle: fir forests in the fog, a few lit windows, a river that shines red under the moon. */
const FOREST_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
${FIRS}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  // The river winds through the valley; the moon turns it red.
  float bend = p.y + sin(p.x * 0.11) * 6.0 + sin(p.x * 0.041 + 1.7) * 9.0 - 9.0;
  float bank = abs(bend) / (0.9 + 0.6 * vnoise(p * 0.12));
  float river = smoothstep(1.0, 0.82, bank);
  float hills = vnoise(p * 0.045 + 3.0) * 0.6 + vnoise(p * 0.13) * 0.4;
  vec3 col = mix(uNadir * 1.1, uHaze * 0.72, hills * 0.8);

  float wood = smoothstep(1.0, 1.35, bank) * smoothstep(0.2, 0.45, hills + 0.12);
  vec2 small = firs(p, 0.72, 0.85 * wood);
  vec2 tall = firs(p + 31.0, 1.15, 0.6 * wood);
  // Dark at the foot, tier over tier up to a tip that catches the blood-red moonlight.
  vec3 bark = vec3(0.008, 0.016, 0.024);
  vec3 needles = vec3(0.02, 0.055, 0.058);
  float tierS = 0.75 + 0.25 * step(0.5, fract(small.y * 3.0));
  float tierT = 0.75 + 0.25 * step(0.5, fract(tall.y * 4.0));
  col = mix(col, mix(bark, needles, small.y) * tierS + vec3(0.1, 0.02, 0.03) * pow(small.y, 3.0), small.x);
  col = mix(col, mix(bark, needles * 1.3, tall.y) * tierT + vec3(0.2, 0.05, 0.06) * pow(tall.y, 3.0), tall.x);

  float ripple = 0.6 + 0.4 * sin(p.x * 3.1 + bend * 5.0 - uTime * 1.6 + vnoise(p * 1.3) * 5.0);
  vec3 water = uNadir * 1.6 + uGlow * vec3(0.3, 0.1, 0.12) * (0.2 + 0.75 * ripple * smoothstep(0.8, 0.0, bank));
  col = mix(col, water, river);

  // A few lit windows of the hamlets in the clearings.
  vec2 g = p / 3.6;
  vec2 id = floor(g);
  float rnd = hash21(id + 5.5);
  vec2 off = (vec2(hash21(id + 1.1), hash21(id + 7.9)) - 0.5) * 0.6;
  float d = length(fract(g) - 0.5 - off);
  float on = step(0.86, rnd) * (1.0 - river);
  float flick = 0.8 + 0.2 * sin(uTime * (1.2 + rnd * 2.0) + rnd * 50.0);
  float halo = smoothstep(0.34, 0.0, d);
  col += vec3(1.0, 0.55, 0.2) * on * flick * (smoothstep(0.045, 0.015, d) * 1.5 + halo * halo * 0.25);

  float fog = vnoise(p * 0.05 + vec2(uTime * 0.035, 0.0)) * 0.6 + vnoise(p * 0.15 - vec2(uTime * 0.025, uTime * 0.04)) * 0.4;
  fog = smoothstep(0.42, 0.9, fog);
  col = mix(col, uHaze * 1.25 + vec3(0.03, 0.02, 0.05), fog * 0.6);
  col = mix(col, uHaze, smoothstep(50.0, 220.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * A mountain valley under the snow at the blue hour: rolling snowfields that catch
 * the last light on one side, woods of firs with their tips in white, a frozen lake,
 * the double tracks of skis, and cabins with warm windows.
 */
const SNOW_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
${FIRS}
float relief(vec2 p) {
  return vnoise(p * 0.055 + 4.0) * 4.6 + vnoise(p * 0.16) * 1.5 + vnoise(p * 0.5 + 9.0) * 0.28;
}
// The two parallel lines a skier leaves, weaving downhill along x.
float skiTrack(vec2 p, float at, float phase) {
  float bend = p.y - at - sin(p.x * 0.42 + phase) * 1.5 - sin(p.x * 0.13 + phase * 2.0) * 2.4;
  float slope = 1.0 + abs(cos(p.x * 0.42 + phase)) * 0.4;
  float w = 0.05;
  return (smoothstep(w, w * 0.4, abs(bend - 0.1 * slope)) + smoothstep(w, w * 0.4, abs(bend + 0.1 * slope)));
}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  float h = relief(p);
  vec2 slope = vec2(relief(p + vec2(0.35, 0.0)) - h, relief(p + vec2(0.0, 0.35)) - h) / 0.35;
  // The light comes low from the side where the sun went down.
  float lit = clamp(0.5 + dot(slope, -normalize(uSunDir.xz)) * 0.9, 0.0, 1.0);
  vec3 shade = uNadir * 0.82;
  vec3 snow = mix(shade, uHaze * 0.92, smoothstep(0.15, 0.75, lit));
  snow += uGlow * vec3(0.34, 0.17, 0.12) * smoothstep(0.62, 1.0, lit);
  snow *= 0.94 + 0.12 * vnoise(p * 2.1);

  // A frozen lake, swept by the wind, cracked.
  vec2 lp = p - vec2(-15.0, 9.0);
  float shore = length(lp * vec2(0.75, 1.0)) - 7.0 - (vnoise(p * 0.24) - 0.5) * 4.0;
  float lake = smoothstep(0.3, -0.3, shore);
  float veins = abs(vnoise(p * 0.55 + 20.0) - 0.5);
  vec3 ice = mix(vec3(0.05, 0.2, 0.36), vec3(0.16, 0.42, 0.6), vnoise(p * vec2(0.14, 0.4) + 6.0));
  ice = mix(ice, uHaze, smoothstep(0.022, 0.006, veins) * 0.5);
  ice = mix(ice, snow, smoothstep(0.5, 0.72, vnoise(p * vec2(0.2, 0.5) + 2.0)) * 0.75);

  float tracks = skiTrack(p, -9.0, 0.6) + skiTrack(p, 14.5, 2.9) + skiTrack(p * vec2(1.0, -1.0), 21.0, 1.7);
  vec3 col = mix(snow, shade * 0.72, clamp(tracks, 0.0, 1.0) * 0.6);
  col = mix(col, ice, lake);

  float wood = smoothstep(0.52, 0.66, vnoise(p * 0.075 + 14.0)) * smoothstep(0.2, 1.4, shore);
  vec2 small = firs(p, 0.8, 0.75 * wood);
  vec2 tall = firs(p + 31.0, 1.25, 0.6 * wood);
  vec3 needles = vec3(0.008, 0.075, 0.07);
  // Snow lies on the outer edge of every tier and on the tip.
  float whiteS = smoothstep(0.45, 0.1, fract(small.y * 3.0)) * 0.8 + smoothstep(0.7, 1.0, small.y);
  float whiteT = smoothstep(0.45, 0.1, fract(tall.y * 4.0)) * 0.85 + smoothstep(0.7, 1.0, tall.y);
  col = mix(col, mix(needles, uHaze * 0.85, clamp(whiteS, 0.0, 0.85)), small.x);
  col = mix(col, mix(needles * 1.2, uHaze * 0.95, clamp(whiteT, 0.0, 0.9)), tall.x);

  // Cabins: a snowy roof with its ridge, and the light of the windows on the snow around it.
  vec2 g = p / 7.4;
  vec2 id = floor(g);
  float rnd = hash21(id + 5.5);
  vec2 off = (vec2(hash21(id + 1.1), hash21(id + 7.9)) - 0.5) * 0.5;
  vec2 q = (fract(g) - 0.5 - off) * 7.4;
  float turn = rnd * 6.0;
  q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * q;
  float here = step(0.62, rnd) * (1.0 - lake);
  float roof = here * step(abs(q.x), 0.62) * step(abs(q.y), 0.46);
  float glowD = length(max(abs(q) - vec2(0.6, 0.42), 0.0));
  float flick = 0.88 + 0.12 * sin(uTime * (0.8 + rnd) + rnd * 50.0);
  float warm = smoothstep(1.5, 0.0, glowD);
  col += vec3(1.0, 0.5, 0.16) * here * flick * warm * warm * 0.75;
  vec3 tile = mix(shade * 0.9, uHaze * 1.05, step(0.0, q.y)) * (1.0 - 0.45 * smoothstep(0.04, 0.0, abs(q.y)));
  col = mix(col, tile, roof);

  // Low clouds crossing the valley.
  float fog = vnoise(p * 0.05 + vec2(uTime * 0.04, 0.0)) * 0.6 + vnoise(p * 0.14 - vec2(uTime * 0.03, uTime * 0.02)) * 0.4;
  col = mix(col, uHaze * 1.05, smoothstep(0.5, 0.95, fog) * 0.55);
  col = mix(col, uHaze, smoothstep(45.0, 210.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** A huge circuit board: chips, traces and pads, with pulses of light running along the traces. */
const CIRCUIT_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  vec3 board = uNadir * 1.4;
  vec3 trace = uHaze * 1.6;
  vec3 col = board * (0.9 + 0.2 * vnoise(p * 0.1));
  vec2 g = p / 1.4;
  vec2 id = floor(g);
  vec2 f = fract(g);
  float rnd = hash21(id);
  float horizontal = step(0.5, rnd);
  float across = mix(f.x, f.y, horizontal);
  float along = mix(f.y, f.x, horizontal);
  float used = step(0.3, hash21(id + 2.0));
  float line = smoothstep(0.07, 0.03, abs(across - 0.5)) * used;
  float pad = step(0.82, hash21(id + 4.0)) * smoothstep(0.2, 0.15, length(f - 0.5));
  col = mix(col, trace, line * 0.55 + pad * 0.7);
  float run = fract(along * 0.5 - uTime * 0.35 + rnd * 7.0 + (id.x + id.y) * 0.13);
  float pulse = smoothstep(0.12, 0.0, abs(run - 0.5));
  col += uGlow * pulse * line * 1.1;
  // Chips: dark blocks with a light rim, on a coarser grid.
  vec2 cg = p / 9.0;
  vec2 cid = floor(cg);
  vec2 cf = fract(cg) - 0.5;
  float chip = step(0.6, hash21(cid + 11.0));
  vec2 hsz = vec2(0.18 + 0.12 * hash21(cid + 3.0), 0.14 + 0.1 * hash21(cid + 8.0));
  vec2 q = abs(cf) - hsz;
  float inside = step(max(q.x, q.y), 0.0) * chip;
  float edge = smoothstep(0.02, 0.0, abs(max(q.x, q.y))) * chip;
  col = mix(col, board * 0.45, inside);
  col += trace * edge * 0.5;
  float led = inside * step(0.5, hash21(cid + 1.0)) * smoothstep(0.03, 0.0, length(cf - hsz * 0.6));
  col += uGlow * led * (0.6 + 0.4 * sin(uTime * 3.0 + hash21(cid) * 20.0));
  col = mix(col, uHaze * 0.7, smoothstep(55.0, 230.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The schedule of the fireworks, shared by the bursts and by the bay that mirrors
 * them: every slot climbs, bursts and dies over and over, each time somewhere
 * else around the stage, in other colours. Everything follows from uTime.
 */
const FIREWORKS_COMMON = /* glsl */ `
uniform float uCalm;
const float FW_SLOTS = 7.0;
/** Seconds the rocket climbs before it bursts. */
const float FW_CLIMB = 0.75;
/** Seconds a burst lasts at most. */
const float FW_LIFE = 2.3;
float fwHash(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
// Seconds into the current round of slot s, and the number of that round.
vec2 fwCycle(float s) {
  float period = 3.4 + fwHash(s * 7.13 + 0.5) * 2.6;
  float shifted = uTime + fwHash(s * 3.71 + 1.7) * period;
  float cycle = floor(shifted / period);
  return vec2(shifted - cycle * period, cycle);
}
float fwKey(float s, float cycle) {
  return s * 17.31 + mod(cycle, 997.0) * 3.17;
}
// Where a round bursts: on a wide ring around the stage, below its floor.
vec3 fwCentre(float k) {
  float a = fwHash(k) * 6.2831853;
  float r = fwHash(k + 1.37);
  return vec3(cos(a) * (13.5 + r * 11.0), -1.4 - fwHash(k + 2.71) * 3.4, sin(a) * (12.0 + r * 11.0));
}
vec3 fwColour(float k) {
  float c = floor(fwHash(k) * 6.0);
  if (c < 1.0) return vec3(1.0, 0.76, 0.28);
  if (c < 2.0) return vec3(1.0, 0.3, 0.78);
  if (c < 3.0) return vec3(1.0, 0.3, 0.22);
  if (c < 4.0) return vec3(0.42, 1.0, 0.5);
  if (c < 5.0) return vec3(0.42, 0.72, 1.0);
  return vec3(1.0, 0.95, 0.86);
}
// With reduced motion only every other slot fires, and none of them flashes.
float fwOn(float s) {
  return uCalm > 0.5 && mod(s, 2.0) > 0.5 ? 0.0 : 1.0;
}
`;

/**
 * Napoli: the bay at night. The city of lights curves round its far shore and
 * climbs the hills, lamps run along the promenade, the water trembles with the
 * lights of the shore and lights up under every burst of the fireworks.
 */
const BAY_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
${FIREWORKS_COMMON}
vec3 cityLights(vec2 p, float cellSize, float density, float radius) {
  vec2 g = p / cellSize;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float rnd = hash21(id);
  vec2 off = (vec2(hash21(id + 1.7), hash21(id + 9.2)) - 0.5) * 0.7;
  float lit = step(1.0 - density, rnd);
  float d = length(f - off);
  vec3 warm = mix(vec3(1.0, 0.52, 0.22), vec3(1.0, 0.88, 0.6), hash21(id + 3.3));
  float halo = smoothstep(radius * 4.0, 0.0, d);
  return warm * lit * (smoothstep(radius, radius * 0.25, d) * 1.5 + halo * halo * 0.25);
}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  vec3 toEye = normalize(cameraPosition - vWorld);
  // The shore: the sea opens towards the near side, the land wraps round the far one.
  float coast = length((p - vec2(4.0, 16.0)) * vec2(0.72, 1.0)) - 42.0
    + (vnoise(p * 0.07) - 0.5) * 8.0 + (vnoise(p * 0.3 + 5.0) - 0.5) * 1.6;
  float land = smoothstep(-0.25, 0.25, coast);

  float swell = sin(p.x * 0.5 + uTime * 0.5) * 0.3 + sin(p.y * 0.72 - uTime * 0.38) * 0.3
    + (vnoise(p * 0.9 + vec2(uTime * 0.22, -uTime * 0.16)) - 0.5) * 0.6;
  vec3 sea = mix(uNadir * 1.05, uNadir * 1.75 + vec3(0.0, 0.03, 0.07), 0.5 + swell * 0.5);
  float fresnel = pow(1.0 - max(toEye.y, 0.0), 2.6);
  sea = mix(sea, uHaze * 1.4, fresnel * 0.55);
  float shore = smoothstep(-12.0, 0.0, coast);
  float tremble = vnoise(vec2(p.x * 0.9, p.y * 4.0) + vec2(0.0, uTime * 0.7)) * vnoise(p * 2.3 - uTime * 0.3);
  sea += uGlow * shore * shore * (0.06 + 0.5 * tremble);
  vec2 gg = p * 1.6 + vec2(swell * 0.8, -swell * 0.6);
  vec2 gid = floor(gg);
  float grnd = hash21(gid);
  float glint = step(0.94, grnd) * smoothstep(0.2, 0.0, length(fract(gg) - 0.5))
    * max(0.0, sin(uTime * (1.5 + grnd * 3.0) + grnd * 50.0));
  sea += vec3(0.75, 0.85, 1.0) * glint * 0.4;
  for (float s = 0.0; s < FW_SLOTS; s += 1.0) {
    vec2 cyc = fwCycle(s);
    float tt = cyc.x - FW_CLIMB;
    if (tt < 0.0 || tt > FW_LIFE) continue;
    float k = fwKey(s, cyc.y);
    vec3 c = fwCentre(k);
    float fade = 1.0 - tt / FW_LIFE;
    float r = 2.2 + 3.0 * (1.0 - exp(-2.6 * tt));
    vec2 to = p - c.xz;
    float g = exp(-dot(to, to) / (r * r));
    float flash = 1.0 + 2.2 * exp(-tt * 9.0) * (1.0 - uCalm);
    sea += fwColour(k + 9.9) * g * fade * fade * 0.42 * flash * fwOn(s) * (1.0 - uCalm * 0.4);
  }

  float hills = vnoise(p * 0.04) * 0.6 + vnoise(p * 0.13 + 3.0) * 0.4;
  vec3 ground = mix(uNadir * 0.7, uNadir * 1.5 + vec3(0.03, 0.0, 0.04), hills);
  float inland = clamp(coast / 26.0, 0.0, 1.0);
  float density = mix(0.78, 0.1, inland) * (0.55 + 0.45 * vnoise(p * 0.09 + 11.0));
  vec3 lights = cityLights(p, 0.8, density, 0.15) + cityLights(p + 17.0, 1.6, density * 0.6, 0.12) * 0.8;
  float promenade = smoothstep(1.6, 0.5, abs(coast - 1.2));
  vec2 lg = p * 1.25;
  float lamp = smoothstep(0.24, 0.06, length(fract(lg) - 0.5)) * promenade;
  vec3 city = ground + lights + vec3(1.0, 0.84, 0.52) * lamp * 1.2 + uGlow * (promenade * 0.1 + (1.0 - inland) * 0.05);

  vec3 col = mix(sea, city, land);
  col = mix(col, uHaze, smoothstep(70.0, 250.0, dist));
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

const VILLAGE_DEPTH = 46;

/** How far below the stage each kind of land lies ('water' takes the level of its theme). */
const GROUND_DEPTH: Readonly<Record<Exclude<GroundKind, 'water'>, number>> = {
  village: VILLAGE_DEPTH,
  mist: 6,
  maze: 7,
  clouds: 8,
  snow: 9,
  cave: 9,
  dunes: 4.5,
  crater: 11,
  forest: 10,
  circuit: 9,
};

const GROUND_FRAGMENTS: Readonly<Record<GroundKind, string>> = {
  village: VILLAGE_FRAGMENT,
  water: WATER_FRAGMENT,
  mist: MIST_FRAGMENT,
  maze: MAZE_FRAGMENT,
  clouds: CLOUDS_FRAGMENT,
  snow: SNOW_FRAGMENT,
  cave: CAVE_FRAGMENT,
  dunes: DUNES_FRAGMENT,
  crater: CRATER_FRAGMENT,
  forest: FOREST_FRAGMENT,
  circuit: CIRCUIT_FRAGMENT,
};

/** Where the moon or planet of a theme hangs: high up, on the side opposite the afterglow. */
const ORB_DIRECTION = new Vector3(0.62, 0.42, -0.66).normalize();

export class SkyView {
  private readonly scene: Scene;
  private readonly dome: Mesh<SphereGeometry, ShaderMaterial>;
  /** One disc per kind of land; only the one of the current theme is visible. */
  private readonly grounds = new Map<GroundKind, Mesh<CircleGeometry, ShaderMaterial>>();
  /** The bay of Naples, shown in place of the ground of the themes in BAY_THEMES. */
  private readonly bay: Mesh<CircleGeometry, ShaderMaterial>;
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
    const disc = (
      fragmentShader: string,
      uniforms: Record<string, { value: unknown }>,
    ): Mesh<CircleGeometry, ShaderMaterial> => {
      const ground = new Mesh(
        new CircleGeometry(280, 48).rotateX(-Math.PI / 2),
        new ShaderMaterial({ vertexShader: GROUND_VERTEX, fragmentShader, uniforms }),
      );
      ground.frustumCulled = false;
      ground.renderOrder = 9;
      ground.visible = false;
      scene.add(ground);
      return ground;
    };
    for (const [kind, fragmentShader] of Object.entries(GROUND_FRAGMENTS) as [GroundKind, string][]) {
      const ground = disc(fragmentShader, shared);
      if (kind !== 'water') ground.position.y = -GROUND_DEPTH[kind];
      this.grounds.set(kind, ground);
    }
    this.bay = disc(BAY_FRAGMENT, { ...shared, uCalm: this.calm });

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

  setTheme(spec: ThemeSpec): void {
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
    const bay = BAY_THEMES.has(spec.id);
    for (const [kind, ground] of this.grounds) ground.visible = !bay && kind === spec.ground;
    this.grounds.get('water')!.position.y = spec.waterLevel;
    this.bay.visible = bay;
    this.bay.position.y = spec.waterLevel;
    this.fireworks.visible = bay;
    this.snowfall.visible = spec.ground === 'snow';
    this.fireworks.material.uniforms.uWaterY!.value = spec.waterLevel;
  }

  update(camera: PerspectiveCamera, time: number): void {
    this.dome.material.uniforms.uTime!.value = time;
    this.calm.value = this.motion?.matches ? 1 : 0;
    this.dome.matrix.makeTranslation(camera.position.x, camera.position.y, camera.position.z);
    this.dome.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.dome, ...this.grounds.values(), this.bay, this.fireworks, this.snowfall]) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
