/**
 * What the ground far below the stage looks like in every world: one shader on a
 * wide disc each, without textures. The things that stand on it are modelled in
 * land/.
 */
import type { GroundKind } from './themeKit';
import { COAST_GLSL } from './land/coast';
import { LAND_COMMON } from './land/shaders';

export const GROUND_VERTEX = /* glsl */ `
/** Size of the land against the one it is modelled in: the ground is painted in the same units. */
uniform float uFit;
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz / uFit;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const GROUND_COMMON = /* glsl */ `
${LAND_COMMON}
uniform vec3 uKeyDir;
uniform vec3 uKey;
uniform vec3 uSky;
uniform float uFit;
/** A surface colour under the same light as the things that stand on the ground; tilt is the slope of its relief. */
vec3 lit(vec3 base, vec2 tilt) {
  vec3 n = normalize(vec3(-tilt.x, 1.0, -tilt.y));
  return base * (uSky + uKey * max(dot(n, uKeyDir), 0.0));
}
varying vec3 vWorld;
`;

/** The country around a town: a patchwork of fields between hedges, the lights of other villages far away. */
const TOWN_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  vec2 q = p + 9.0 * vec2(vnoise(p * 0.045), vnoise(p * 0.045 + 17.0));
  vec2 size = vec2(12.0, 8.5);
  vec2 g = q / size;
  g.x += hash21(vec2(floor(g.y), 2.0));
  vec2 id = floor(g);
  vec2 f = fract(g);
  float rnd = hash21(id + 1.3);
  vec3 crop = rnd < 0.3 ? vec3(0.09, 0.17, 0.08) : rnd < 0.5 ? vec3(0.4, 0.3, 0.11) : rnd < 0.68 ? vec3(0.16, 0.09, 0.07) : vec3(0.06, 0.13, 0.08);
  float along = (hash21(id + 7.7) > 0.5 ? q.x : q.y) * 5.5;
  crop *= 0.94 + 0.2 * sin(along) * clamp(1.3 - fwidth(along) * 0.6, 0.0, 1.0) + 0.4 * (vnoise(p * 0.8) - 0.5);
  vec2 e = min(f, 1.0 - f) * size;
  float edge = min(e.x, e.y) + (vnoise(p * 2.2) - 0.5) * 0.5;
  crop = mix(crop, vec3(0.2, 0.15, 0.12), smoothstep(1.0, 0.8, edge));
  crop = mix(crop, vec3(0.025, 0.06, 0.04) * (0.7 + 0.8 * vnoise(p * 5.0)), smoothstep(0.55, 0.3, edge));
  vec3 col = lit(crop, vec2(0.0));

  // Other villages, too far away to be more than lights.
  float town = smoothstep(0.6, 0.8, vnoise(p * 0.05 + 7.3)) * smoothstep(54.0, 70.0, dist);
  vec2 w = p / 1.6;
  vec2 wid = floor(w);
  float on = step(hash21(wid), 0.6 * town);
  float d = length(fract(w) - 0.5 - (vec2(hash21(wid + 1.7), hash21(wid + 9.2)) - 0.5) * 0.7);
  col += vec3(1.0, 0.66, 0.3) * on * (smoothstep(0.2, 0.05, d) * 1.2 + smoothstep(0.5, 0.0, d) * 0.12);

  float mist = smoothstep(0.45, 0.85, vnoise(p * 0.022 + vec2(uTime * 0.012, 4.0)) * 0.7 + vnoise(p * 0.07 - vec2(0.0, uTime * 0.02)) * 0.3);
  col = mix(col, uHaze * 0.9, mist * 0.4 * smoothstep(34.0, 80.0, dist));
  col = withHaze(col, p);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The lawns of a park at dusk: mown in stripes, dotted with flowers, woods beyond. */
const PARK_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float dist = length(p);
  float big = vnoise(p * 0.06 + 3.0);
  float blades = vnoise(p * vec2(6.0, 3.5));
  float show = clamp(1.3 - fwidth(p.x * 6.0) * 0.8, 0.0, 1.0);
  float stripe = smoothstep(-0.25, 0.25, sin((p.x * 0.8 + p.y * 0.6) * 1.5));
  vec3 grass = mix(vec3(0.09, 0.26, 0.09), vec3(0.2, 0.42, 0.12), big);
  grass *= 0.74 + 0.4 * stripe + 0.5 * (mix(0.5, blades, show) - 0.5) + 0.4 * (vnoise(p * 0.7) - 0.5);
  // Drifts of flowers in the grass.
  vec2 g = p * 2.7;
  vec2 id = floor(g);
  float rnd = hash21(id);
  float drift = smoothstep(0.58, 0.8, vnoise(p * 0.17 + 21.0));
  float petal = smoothstep(0.24, 0.12, length(fract(g) - 0.5 - (vec2(hash21(id + 2.1), hash21(id + 5.3)) - 0.5) * 0.5));
  vec3 tint = rnd < 0.33 ? vec3(0.9, 0.75, 0.3) : rnd < 0.66 ? vec3(0.85, 0.35, 0.55) : vec3(0.85, 0.82, 0.95);
  grass = mix(grass, tint, petal * step(hash21(id + 8.8), 0.5 * drift) * show * 0.85);
  vec3 col = lit(grass, vec2(0.0));
  float mist = smoothstep(0.5, 0.9, vnoise(p * 0.04 + vec2(uTime * 0.02, 4.0)));
  col = mix(col, uHaze * 0.9, mist * 0.25);
  col = withHaze(col, p);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The streets at the foot of the houses: dark paving, the glow of the city rising from them. */
const CITY_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  vec3 paving = vec3(0.1, 0.08, 0.13) * (0.8 + 0.4 * vnoise(p * 1.3)) * (0.9 + 0.2 * hash21(floor(p * 2.4)));
  vec3 col = lit(paving, vec2(0.0));
  col += uGlow * (0.05 + 0.1 * smoothstep(0.3, 0.8, vnoise(p * 0.11 + 5.0)));
  col = withHaze(col, p);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SEA_COMMON = /* glsl */ `
/** The sea at night: two layers of waves bending each other, bright where their crests meet. Alpha is the height of the wave. */
vec4 sea(vec2 p) {
  float dist = length(p);
  vec2 warp = vec2(vnoise(p * 0.32 + uTime * 0.06), vnoise(p * 0.32 + 9.0 - uTime * 0.05));
  float wide = vnoise(p * 0.5 + warp * 2.4 + vec2(uTime * 0.11, 0.0));
  float narrow = vnoise(p * 1.3 - warp * 2.0 + vec2(5.0, uTime * 0.17));
  float swell = (wide * 0.62 + narrow * 0.38 - 0.5) * 2.0;
  float bed = vnoise(p * 0.08 + 30.0);
  vec3 deep = mix(vec3(0.008, 0.03, 0.12), vec3(0.01, 0.07, 0.17), bed);
  vec3 shallow = mix(vec3(0.02, 0.13, 0.3), vec3(0.03, 0.24, 0.36), bed);
  vec3 col = mix(deep, shallow, smoothstep(-0.75, 0.75, swell));
  float near = 1.0 - smoothstep(22.0, 60.0, dist);
  float crest = smoothstep(0.075, 0.0, abs(swell - 0.16)) * smoothstep(0.38, 0.62, narrow);
  float ripple = sin(p.x * 1.7 + p.y * 4.6 + warp.x * 11.0 + uTime * 0.9) * sin(p.x * 0.7 - p.y * 1.1 + warp.y * 7.0);
  col += vec3(0.2, 0.42, 0.62) * (crest * 0.42 + max(ripple, 0.0) * 0.07) * (0.25 + 0.75 * near);
  float fresnel = pow(1.0 - max(normalize(cameraPosition - vWorld * uFit).y, 0.0), 2.6);
  col = mix(col, uHaze * 1.25, fresnel * 0.65);
  vec2 g = p * 1.6 + vec2(swell * 0.8, -swell * 0.6);
  float rnd = hash21(floor(g));
  float glint = step(0.93, rnd) * smoothstep(0.2, 0.0, length(fract(g) - 0.5)) * max(0.0, sin(uTime * (1.5 + rnd * 3.0) + rnd * 50.0));
  return vec4(col + vec3(0.75, 0.85, 1.0) * glint * 0.5, swell);
}
`;

/** Evening sea: slow swell, the afterglow mirrored towards the horizon and a few glints. */
const WATER_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
${SEA_COMMON}
void main() {
  vec2 p = vWorld.xz;
  vec4 water = sea(p);
  vec3 col = water.rgb;
  float toSun = max(dot(normalize(p + vec2(1e-4)), normalize(uSunDir.xz)), 0.0);
  col += uGlow * pow(toSun, 9.0) * smoothstep(8.0, 120.0, length(p)) * (0.22 + 0.18 * water.a);
  col = withHaze(col, p);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The soil of the graveyard: thin grass, bare earth and dead leaves under rolling fog. */
const MIST_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float patch_ = vnoise(p * 0.16) * 0.6 + vnoise(p * 0.52 + 3.0) * 0.4;
  float blades = vnoise(p * vec2(7.0, 4.0));
  float show = clamp(1.3 - fwidth(p.x * 7.0) * 0.8, 0.0, 1.0);
  vec3 grass = vec3(0.07, 0.15, 0.09) * (0.7 + 0.6 * mix(0.5, blades, show));
  vec3 earth = vec3(0.15, 0.11, 0.1) * (0.75 + 0.5 * vnoise(p * 2.6));
  vec3 soil = mix(earth, grass, smoothstep(0.36, 0.54, patch_));
  // Dead leaves blown about.
  vec2 g = p * 2.9;
  vec2 id = floor(g);
  float rnd = hash21(id);
  float leaf = step(0.8, rnd) * smoothstep(0.2, 0.12, length((fract(g) - 0.5 - (vec2(hash21(id + 1.3), hash21(id + 4.1)) - 0.5) * 0.6) * vec2(1.0, 1.6)));
  soil = mix(soil, mix(vec3(0.3, 0.13, 0.06), vec3(0.32, 0.22, 0.08), hash21(id + 9.0)), leaf * show * 0.8);
  vec3 col = lit(soil, vec2(0.0));
  col = withFog(col, p, 0.0);
  col = withHaze(col, p);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The gravel between the hedges of the haunted villa, raked, with moss and moonlit fog. */
const MAZE_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float grit = vnoise(p * 9.0) * 0.6 + hash21(floor(p * 17.0)) * 0.4;
  float show = clamp(1.4 - fwidth(p.x * 9.0) * 0.8, 0.0, 1.0);
  float rake = sin((p.x + p.y) * 9.0 + vnoise(p * 0.7) * 4.0);
  vec3 gravel = mix(vec3(0.3, 0.27, 0.33), vec3(0.42, 0.38, 0.44), vnoise(p * 0.3)) * (0.8 + show * (0.34 * (grit - 0.5) + 0.05 * rake));
  float moss = smoothstep(0.58, 0.78, vnoise(p * 0.55 + 11.0) * 0.7 + vnoise(p * 2.1) * 0.3);
  gravel = mix(gravel, vec3(0.09, 0.17, 0.12) * (0.7 + 0.6 * grit), moss * 0.75);
  vec3 col = lit(gravel, vec2(0.0));
  col = withFog(col, p, 0.0);
  col = withHaze(col, p);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** A slow sea of pastel clouds, their tops lit by the sunset, sparkles drifting over them. */
const CLOUDS_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
/** Height of the sea of clouds: round heaps with sharp folds between them, drifting. */
float billow(vec2 p) {
  p += vec2(uTime * 0.1, uTime * 0.035);
  vec2 warp = vec2(vnoise(p * 0.09), vnoise(p * 0.09 + 13.0)) * 5.0;
  float big = vnoise((p + warp) * 0.11);
  float mid = 1.0 - abs(vnoise((p + warp * 0.6) * 0.27 + 4.0) * 2.0 - 1.0);
  float fine = 1.0 - abs(vnoise((p - warp * 0.3) * 0.8 + 9.0) * 2.0 - 1.0);
  return big * 0.56 + mid * 0.3 + fine * 0.14;
}
void main() {
  vec2 p = vWorld.xz;
  float h = billow(p);
  vec2 tilt = vec2(billow(p + vec2(0.4, 0.0)) - h, billow(p + vec2(0.0, 0.4)) - h) * 6.0;
  vec3 cloud = mix(vec3(0.4, 0.3, 0.68), vec3(0.76, 0.6, 0.84), smoothstep(0.38, 0.78, h));
  // Through the gaps, the night over the country below and its few lights.
  vec3 below = vec3(0.045, 0.03, 0.17);
  vec2 g = p * 1.1;
  float rnd = hash21(floor(g));
  below += vec3(1.0, 0.72, 0.4) * step(0.9, rnd) * smoothstep(0.16, 0.0, length(fract(g) - 0.5)) * 0.7;
  vec3 col = mix(below, lit(cloud, tilt), smoothstep(0.3, 0.5, h));
  float toSun = max(dot(normalize(p + vec2(1e-4)), normalize(uSunDir.xz)), 0.0);
  col += uGlow * pow(toSun, 5.0) * smoothstep(0.45, 0.8, h) * 0.16;
  col = withHaze(col, p);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The lake at the bottom of the mine: still water, lit from below, gold dust glinting in it. */
const CAVE_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
void main() {
  vec2 p = vWorld.xz;
  float bed = vnoise(p * 0.09 + 5.0) * 0.7 + vnoise(p * 0.3) * 0.3;
  float ripple = vnoise(p * 0.9 + vec2(uTime * 0.12, -uTime * 0.09)) * 0.6 + vnoise(p * 2.3 - uTime * 0.14) * 0.4;
  float net = smoothstep(0.075, 0.0, abs(ripple - 0.5));
  vec3 col = mix(vec3(0.004, 0.07, 0.11), vec3(0.015, 0.3, 0.34), smoothstep(0.3, 0.75, bed));
  col += vec3(0.1, 0.55, 0.58) * net * 0.3;
  vec2 g = p * 2.1;
  float rnd = hash21(floor(g));
  col += vec3(1.0, 0.7, 0.25) * step(0.93, rnd) * smoothstep(0.24, 0.0, length(fract(g) - 0.5)) * max(0.0, sin(uTime * (0.8 + rnd) + rnd * 60.0));
  col = withFog(col, p, 0.0);
  col = withHaze(col, p);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * A circuit board without end. On every square the tracks run straight, or turn
 * at 45 degrees from one side to the next; they leave a square always at the same
 * points, so that they meet, and end in a ring of tin where the next one is empty.
 */
const CIRCUIT_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
/** Distance from the tracks of the square, where q runs from 0 to 1. */
float tracks(vec2 q, float kind) {
  if (kind < 0.3) {
    vec2 d = min(abs(q - 0.25), min(abs(q - 0.5), abs(q - 0.75)));
    return min(d.x, d.y);
  }
  if (kind > 0.65) q.x = 1.0 - q.x;
  float d = abs(q.y - q.x);
  return min(abs(d - 0.25), min(abs(d - 0.5), abs(d - 0.75))) * 0.7071;
}
float used(vec2 id) {
  return step(0.34, hash21(id + 2.0));
}
void main() {
  vec2 p = vWorld.xz;
  float size = 1.7;
  vec2 g = p / size;
  vec2 id = floor(g);
  vec2 q = fract(g);
  float w = max(fwidth(g.x), fwidth(g.y));
  float show = clamp(1.4 - 7.0 * w, 0.0, 1.0);
  // Solder mask, darker where there is no copper under it.
  float plane = smoothstep(0.52, 0.55, vnoise(floor(p * 0.55) * 0.31));
  vec3 mask = mix(vec3(0.004, 0.034, 0.05), vec3(0.006, 0.055, 0.07), plane);
  vec2 weave = p * 5.0;
  mask *= 0.92 + 0.16 * step(0.5, fract((weave.x + weave.y) * 0.5)) * plane * clamp(1.4 - 3.0 * fwidth(weave.x), 0.0, 1.0);
  vec3 col = mask * (0.86 + 0.3 * vnoise(p * 0.12));

  float here = used(id);
  float line = smoothstep(0.034 + w, 0.034 - w * 0.4, tracks(q, hash21(id))) * here;
  vec3 copper = vec3(0.012, 0.15, 0.17);
  // Waves of data light the tracks up as they pass.
  float wave = fract(p.x * 0.045 + p.y * 0.028 + vnoise(p * 0.07) * 1.7 - uTime * 0.12);
  float pulse = smoothstep(0.1, 0.0, abs(wave - 0.5));
  col = mix(col, copper + uGlow * pulse * 0.55, line * show);
  col = mix(col, mix(col, copper, 0.3), (1.0 - show) * 0.7);

  // Where a track ends, a ring: on the sides towards an empty square, at the three places where tracks cross them.
  vec2 far = step(0.5, q);
  vec2 toward = far * 2.0 - 1.0;
  float endX = abs(here - used(id + vec2(toward.x, 0.0)));
  float endY = abs(here - used(id + vec2(0.0, toward.y)));
  float slotX = clamp(floor(q.x * 4.0 + 0.5), 1.0, 3.0) * 0.25;
  float slotY = clamp(floor(q.y * 4.0 + 0.5), 1.0, 3.0) * 0.25;
  float ring = min(mix(9.0, length(vec2(q.x - far.x, q.y - slotY)), endX), mix(9.0, length(vec2(q.x - slotX, q.y - far.y)), endY));
  vec3 tin = vec3(0.46, 0.3, 0.1);
  col = mix(col, tin, smoothstep(0.085 + w, 0.085 - w, ring) * show);
  col = mix(col, vec3(0.002, 0.006, 0.01), smoothstep(0.036 + w, 0.036 - w, ring) * show);

  // Small parts with their print around them on the empty squares.
  float rnd = hash21(id + 9.0);
  if (here < 0.5 && rnd > 0.25) {
    vec2 c = q - 0.5;
    if (rnd > 0.62) c = c.yx;
    c.y = abs(c.y) - (rnd > 0.45 ? 0.17 : 0.0);
    vec2 a = abs(c);
    float print = max(a.x - 0.33, a.y - 0.125);
    col = mix(col, vec3(0.34, 0.42, 0.46), smoothstep(0.013 + w, 0.0, abs(print)) * 0.6 * show);
    float body = max(a.x - 0.24, a.y - 0.075);
    vec3 part_ = a.x > 0.16 ? vec3(0.4, 0.42, 0.46) : (hash21(id + 4.0) > 0.5 ? vec3(0.02, 0.022, 0.03) : vec3(0.26, 0.15, 0.07));
    col = mix(col, part_, smoothstep(w, -w, body) * show);
  }
  col = withHaze(col, p);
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
export const FIREWORKS_COMMON = /* glsl */ `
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
/** Napoli: the bay at night, trembling with the lights of the shore and with the colours of the bursts above it. */
export const BAY_FRAGMENT = /* glsl */ `
${GROUND_COMMON}
${SEA_COMMON}
${FIREWORKS_COMMON}
${COAST_GLSL}
void main() {
  vec2 p = vWorld.xz;
  vec3 col = sea(p).rgb * vec3(0.8, 0.72, 0.95);
  // The city trembles in the water along its shore.
  float coast = coastAt(p);
  float shore = smoothstep(-13.0, 0.0, coast);
  float tremble = vnoise(vec2(p.x * 1.1, p.y * 4.2) + vec2(0.0, uTime * 0.7)) * vnoise(p * 2.3 - uTime * 0.3);
  col += uGlow * shore * shore * (0.05 + 0.62 * tremble);
  col += vec3(0.5, 0.6, 0.8) * smoothstep(0.9, 0.2, abs(coast + 0.7 + sin(uTime * 0.7 + p.x) * 0.2)) * 0.16;
  for (float s = 0.0; s < FW_SLOTS; s += 1.0) {
    vec2 cyc = fwCycle(s);
    float tt = cyc.x - FW_CLIMB;
    if (tt < 0.0 || tt > FW_LIFE) continue;
    float k = fwKey(s, cyc.y);
    vec3 c = fwCentre(k);
    float fade = 1.0 - tt / FW_LIFE;
    float r = 2.2 + 3.0 * (1.0 - exp(-2.6 * tt));
    vec2 to = p * uFit - c.xz;
    float g = exp(-dot(to, to) / (r * r));
    float flash = 1.0 + 2.2 * exp(-tt * 9.0) * (1.0 - uCalm);
    col += fwColour(k + 9.9) * g * fade * fade * 0.42 * flash * fwOn(s) * (1.0 - uCalm * 0.4);
  }
  col = withHaze(col, p);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Under a land with its own relief: nothing of the ground shows but the haze beyond its edge. */
const HAZE_FRAGMENT = /* glsl */ `
uniform vec3 uHaze;
void main() {
  gl_FragColor = vec4(uHaze, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const GROUND_FRAGMENTS: Readonly<Record<GroundKind, string>> = {
  town: TOWN_FRAGMENT,
  park: PARK_FRAGMENT,
  city: CITY_FRAGMENT,
  water: WATER_FRAGMENT,
  mist: MIST_FRAGMENT,
  maze: MAZE_FRAGMENT,
  clouds: CLOUDS_FRAGMENT,
  snow: HAZE_FRAGMENT,
  cave: CAVE_FRAGMENT,
  dunes: HAZE_FRAGMENT,
  crater: HAZE_FRAGMENT,
  forest: HAZE_FRAGMENT,
  circuit: CIRCUIT_FRAGMENT,
};
