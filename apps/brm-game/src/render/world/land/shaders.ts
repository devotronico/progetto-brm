/**
 * Shaders of the land around the stage: one for its shapes, a variant of it for
 * what is painted on the ground, one for halos, smoke and fireflies. Surfaces
 * get their detail here - roof tiles, windows, leaves, planks - drawn on top of
 * the vertex colours from the coordinates of the face, so there are no textures.
 */
import { MAX_RIGS, PAT } from './builder';

/** Noise, haze and fog, shared with the shaders of the grounds (grounds.ts). */
export const LAND_COMMON = /* glsl */ `
uniform vec3 uHaze;
uniform vec3 uNadir;
uniform vec3 uGlow;
uniform vec3 uSunDir;
uniform float uTime;
/** Distances from the stage at which the haze begins and at which it hides everything. */
uniform vec2 uHazeRange;
/** How much of the haze lies over everything: the air between the stage and the land. */
uniform float uVeil;
/** Low fog: colour, then how thick it is and how high it reaches. */
uniform vec3 uFogColor;
uniform vec2 uFog;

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

/** Drifting banks of fog that swallow the foot of things; height is measured from the ground. */
vec3 withFog(vec3 col, vec2 p, float height) {
  if (uFog.x <= 0.0) return col;
  float bank = vnoise(p * 0.09 + vec2(uTime * 0.045, 0.0)) * 0.62 + vnoise(p * 0.24 - vec2(uTime * 0.02, uTime * 0.06)) * 0.38;
  float thick = smoothstep(0.26, 0.82, bank) * (1.0 - smoothstep(0.0, uFog.y, height));
  return mix(col, uFogColor, uFog.x * thick);
}

vec3 withHaze(vec3 col, vec2 p) {
  return mix(col, uHaze, uVeil + (1.0 - uVeil) * smoothstep(uHazeRange.x, uHazeRange.y, length(p)));
}
`;

/**
 * The highest quality draws the scene once more, without tone mapping, to find what
 * shines and make it glow (core/post.ts). There the land shines less than it does on
 * the screen: its lamps keep a soft glow, and the brightest ones stay behind the stage.
 */
const SHINE = /* glsl */ `
#ifdef TONE_MAPPING
  #define SHINE 1.0
#else
  #define SHINE 0.55
#endif
`;

const RIG_VERTEX = /* glsl */ `
uniform mat4 uRig[${MAX_RIGS}];
/** Size of the land against the one it is modelled in: patterns, haze and fog are measured in its own units. */
uniform float uFit;
vec3 toLinear(vec3 c) {
  return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878);
}
`;

export const LAND_VERTEX = /* glsl */ `
${RIG_VERTEX}
attribute vec4 aNormal;
attribute vec4 aColor;
attribute vec4 aLamp;
varying vec3 vWorld;
varying float vHeight;
varying vec3 vFace;
varying vec4 vTint;
varying vec3 vLamp;
varying vec2 vCell;
varying float vPattern;
void main() {
  int rig = int(aLamp.w * 255.0 + 0.5);
  vec4 local = vec4(position, 1.0);
  vec3 face = aNormal.xyz;
  if (rig > 0) {
    local = uRig[rig] * local;
    #ifndef DECAL
      face = mat3(uRig[rig]) * face;
    #endif
  }
  vec4 world = modelMatrix * local;
  vWorld = world.xyz / uFit;
  vHeight = local.y;
  vFace = face;
  vTint = vec4(toLinear(aColor.rgb), aColor.a);
  vLamp = aLamp.rgb;
  vCell = uv;
  vPattern = aNormal.w * 127.0;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const LAND_FRAGMENT = /* glsl */ `
${LAND_COMMON}
${SHINE}
uniform vec3 uKeyDir;
uniform vec3 uKey;
uniform vec3 uSky;
uniform vec3 uBounce;
/** The afterglow, coming low from where the sun went down. */
uniform vec3 uBack;
uniform vec3 uWindow;
uniform vec3 uShutter;
/** Share of the windows with the light on. */
uniform float uLit;
uniform float uLampGain;
varying vec3 vWorld;
varying float vHeight;
varying vec3 vFace;
varying vec4 vTint;
varying vec3 vLamp;
varying vec2 vCell;
varying float vPattern;

/** 1 where a pattern of this frequency can still be seen, 0 where it would only shimmer. */
float seen(vec2 scaled) {
  vec2 w = fwidth(scaled);
  return clamp(1.35 - 1.7 * max(w.x, w.y), 0.0, 1.0);
}

void surface(int pat, inout vec3 base, inout vec3 shine, inout vec3 n) {
  vec2 p = vWorld.xz;
  if (pat == ${PAT.tiles}) {
    vec2 q = vCell * vec2(3.4, 3.8);
    float show = seen(q);
    float row = floor(q.y);
    q.x += 0.5 * mod(row, 2.0);
    vec2 f = fract(q);
    float lip = 0.7 + 0.42 * smoothstep(0.0, 0.55, f.y);
    float round_ = 0.84 + 0.2 * sin(f.x * 3.14159);
    float own = 0.86 + 0.28 * hash21(vec2(floor(q.x), row));
    base *= mix(1.0, lip * round_ * own, show);
  } else if (pat == ${PAT.leaves}) {
    vec2 q = vWorld.xz + vec2(vWorld.y * 0.83, -vWorld.y * 0.61);
    float clump = vnoise(q * 2.6);
    float leaf = vnoise(q * 8.5 + 3.0);
    float show = seen(q * 8.5);
    base *= 0.62 + 0.5 * clump + 0.3 * mix(0.5, leaf, show);
    base += base * smoothstep(0.72, 0.95, leaf) * 0.35 * show;
  } else if (pat == ${PAT.planks}) {
    float q = vCell.y * 4.2;
    float show = seen(vec2(q));
    float seam = smoothstep(0.0, 0.16, fract(q));
    base *= mix(0.9, (0.55 + 0.45 * seam) * (0.86 + 0.26 * hash21(vec2(floor(q), 3.0))), show);
  } else if (pat == ${PAT.bricks}) {
    vec2 q = vCell * vec2(2.2, 4.0);
    float show = seen(q);
    float row = floor(q.y);
    q.x += 0.5 * mod(row, 2.0);
    vec2 f = fract(q);
    float joint = min(smoothstep(0.0, 0.1, min(f.x, 1.0 - f.x)), smoothstep(0.0, 0.16, min(f.y, 1.0 - f.y)));
    base *= mix(0.95, (0.62 + 0.38 * joint) * (0.84 + 0.3 * hash21(vec2(floor(q.x), row))), show);
  } else if (pat == ${PAT.windows} || pat == ${PAT.shutters}) {
    vec2 id = floor(vCell);
    vec2 f = fract(vCell) - 0.5;
    vec2 w = fwidth(vCell);
    float aa = max(w.x, w.y) * 0.75 + 0.004;
    float show = seen(vCell);
    float seed = vTint.a * 97.0;
    float on = step(hash21(id + seed + 3.1), uLit);
    vec2 q = abs(f - vec2(0.0, 0.02)) - vec2(0.19, 0.26);
    float d = max(q.x, q.y);
    float pane = 1.0 - smoothstep(-aa, aa, d);
    float frame = (1.0 - smoothstep(-aa, aa, d - 0.055)) - pane;
    float sill = (1.0 - smoothstep(-aa, aa, abs(f.y + 0.32) - 0.035)) * (1.0 - smoothstep(-aa, aa, abs(f.x) - 0.28));
    float bars = min(smoothstep(0.0, aa + 0.02, abs(f.x)), smoothstep(0.0, aa + 0.02, abs(f.y - 0.06)));
    vec3 trim = min(base * 1.5 + 0.03, vec3(1.0));
    base *= 0.93 + 0.12 * vnoise(vCell * 3.0 + seed);
    if (pat == ${PAT.shutters}) {
      float leaf = 1.0 - smoothstep(-aa, aa, max(abs(abs(f.x) - 0.325) - 0.095, abs(f.y - 0.02) - 0.27));
      base = mix(base, uShutter * (0.75 + 0.35 * step(0.5, fract(f.y * 13.0))), leaf * show);
    } else {
      base = mix(base, trim, frame * show);
    }
    base = mix(base, trim, sill * show);
    float glass = pane * show;
    vec3 warm = uWindow * mix(vec3(1.0), vec3(1.0, 0.7, 0.42), hash21(id.yx + seed));
    base = mix(base, uSky * 0.22 + vec3(0.004, 0.006, 0.02), glass * (1.0 - on));
    base *= 1.0 - glass * on;
    shine += warm * glass * on * (0.62 + 0.5 * bars) * (0.8 + 0.5 * (0.3 - f.y));
    shine += uWindow * uLit * 0.09 * (1.0 - show);
  } else if (pat == ${PAT.water}) {
    float a = vnoise(p * 1.5 + vec2(uTime * 0.16, -uTime * 0.1));
    float b = vnoise(p * 3.6 - vec2(uTime * 0.2, uTime * 0.13));
    float net = smoothstep(0.1, 0.0, abs(a * 0.6 + b * 0.4 - 0.5));
    base *= 0.8 + 0.4 * a;
    shine += (uSky * 0.35 + uGlow * 0.1) * net * 0.5 + uSky * 0.05;
  } else if (pat == ${PAT.rock}) {
    vec2 q = vWorld.xz * 1.3 + vWorld.y * vec2(0.4, 1.7);
    float a = vnoise(q);
    float b = vnoise(q * 3.7 + 9.0);
    float crack = smoothstep(0.05, 0.0, abs(vnoise(q * 1.7 + 21.0) - 0.5));
    base *= 0.68 + 0.42 * a + 0.24 * b;
    base *= 1.0 - 0.32 * crack * seen(q * 3.7);
  } else if (pat == ${PAT.panels}) {
    vec2 q = vCell * 1.15;
    float show = seen(q * 2.0);
    vec2 f = abs(fract(q) - 0.5);
    float seam = smoothstep(0.5, 0.45, max(f.x, f.y));
    float bolt = smoothstep(0.05, 0.03, length(f - 0.4));
    base *= mix(1.0, (0.55 + 0.45 * seam) * (0.88 + 0.22 * hash21(floor(q))) + 0.35 * bolt, show);
  } else if (pat == ${PAT.stripes}) {
    float band = step(0.5, fract(vCell.x * 1.6));
    base = mix(base, vec3(0.86, 0.8, 0.74), band * 0.9);
  } else if (pat == ${PAT.grass}) {
    float a = vnoise(p * 0.22);
    float b = vnoise(p * 1.4 + 7.0);
    float c = vnoise(p * vec2(7.0, 4.0));
    float show = seen(p * 7.0);
    base *= 0.66 + 0.34 * a + 0.26 * b + 0.22 * mix(0.5, c, show);
    float bloom = step(0.955, hash21(floor(p * 3.1))) * smoothstep(0.3, 0.12, length(fract(p * 3.1) - 0.5));
    base += vec3(0.3, 0.22, 0.26) * bloom * show * uSky;
  } else if (pat == ${PAT.sand}) {
    float warp = vnoise(p * 0.45) * 5.0 + vnoise(p * 0.12) * 9.0;
    float phase = p.x * 2.6 + p.y * 1.1 + warp;
    float show = seen(vec2(phase * 0.32));
    float wave = sin(phase);
    base *= 0.95 + 0.1 * wave * show + 0.1 * (vnoise(p * 0.8) - 0.5);
    base *= 0.96 + 0.08 * hash21(floor(p * 24.0)) * seen(p * 24.0);
    n.x -= cos(phase) * 0.13 * show;
  } else if (pat == ${PAT.snow}) {
    float a = vnoise(p * 0.5);
    float b = vnoise(p * 2.3 + 5.0);
    base *= 0.93 + 0.07 * a + 0.06 * b;
    vec2 g = p * 9.0;
    float spark = step(0.965, hash21(floor(g))) * smoothstep(0.45, 0.1, length(fract(g) - 0.5)) * seen(g);
    shine += uSky * spark * 0.3 * (0.6 + 0.4 * sin(uTime * 1.3 + hash21(floor(g) + 5.0) * 40.0));
  } else if (pat == ${PAT.cobbles}) {
    vec2 q = vCell * vec2(3.1, 3.7);
    float show = seen(q);
    float row = floor(q.y);
    q.x += 0.5 * mod(row, 2.0);
    vec2 f = fract(q) - 0.5;
    float stone = smoothstep(0.52, 0.34, length(max(abs(f) - 0.2, 0.0)) + 0.2);
    base *= mix(0.95, (0.6 + 0.45 * stone) * (0.82 + 0.36 * hash21(vec2(floor(q.x), row))), show);
  }
}

void main() {
  vec3 base = vTint.rgb;
  vec3 shine = vec3(0.0);
  int pat = int(vPattern + 0.5);
  #ifdef DECAL
    float add = vFace.x;
    vec3 n = vec3(0.0, 1.0, 0.0);
    surface(pat, base, shine, n);
    vec3 light = uSky + uKey * uKeyDir.y + vLamp * vLamp * uLampGain;
    vec3 col = mix(base * light + shine, base, add);
    col = mix(withFog(col, vWorld.xz, vHeight), col, add);
    col = mix(col, uHaze, uVeil * (1.0 - add));
    float reach = smoothstep(uHazeRange.x, uHazeRange.y, length(vWorld.xz));
    float a = vTint.a * mix(1.0 - reach, 1.0 - reach * 0.9, add);
    gl_FragColor = vec4(col * SHINE, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
  #else
    vec3 n = normalize(vFace);
    if (!gl_FrontFacing) n = -n;
    surface(pat, base, shine, n);
    n = normalize(n);
    vec3 light = mix(uBounce, uSky, 0.5 + 0.5 * n.y);
    light += uKey * max(dot(n, uKeyDir), 0.0);
    light += uBack * max(dot(n, normalize(uSunDir + vec3(0.0, 0.45, 0.0))), 0.0);
    light += vLamp * vLamp * uLampGain;
    float glow = pat == ${PAT.windows} || pat == ${PAT.shutters} ? 0.0 : vTint.a;
    vec3 col = mix(base * light, base * 1.7, glow) + shine;
    col = mix(withFog(col, vWorld.xz, vHeight), col, glow * 0.6);
    col = withHaze(col, vWorld.xz);
    gl_FragColor = vec4(col * SHINE, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  #endif
}
`;

export const GLOW_VERTEX = /* glsl */ `
${RIG_VERTEX}
uniform float uTime;
uniform float uCalm;
uniform float uHalfHeight;
uniform float uScale;
uniform vec2 uHazeRange;
attribute float aRig;
/** rgb and strength. */
attribute vec4 aColor;
/** x: size, y: kind (0 halo, 1 smoke, 2 wandering light, 3 blinking light), z: phase, w: rise or roam. */
attribute vec4 aTrait;
varying vec4 vColor;
varying float vSmoke;
void main() {
  vec3 p = position;
  int rig = int(aRig + 0.5);
  if (rig > 0) p = (uRig[rig] * vec4(p, 1.0)).xyz;
  float size = aTrait.x;
  float kind = aTrait.y;
  float phase = aTrait.z;
  float a = aColor.a;
  vSmoke = 0.0;
  if (kind < 0.5) {
    a *= 1.0 - (0.13 + 0.13 * sin(uTime * (1.7 + phase * 3.1) + phase * 50.0)) * (1.0 - uCalm);
  } else if (kind < 1.5) {
    float t = fract(phase + uTime * mix(0.085, 0.03, uCalm));
    p += vec3(0.42 * t * t * aTrait.w + sin(phase * 31.0 + t * 5.0) * 0.1, t * aTrait.w, -0.22 * t * t * aTrait.w);
    size *= 0.4 + 1.3 * t;
    a *= smoothstep(0.0, 0.14, t) * (1.0 - t) * (1.0 - t * 0.5);
    vSmoke = 1.0;
  } else if (kind < 2.5) {
    float t = uTime * mix(0.42, 0.12, uCalm);
    p += aTrait.w * vec3(sin(t * 1.3 + phase * 40.0), 0.45 * sin(t * 1.9 + phase * 71.0), cos(t * 1.1 + phase * 23.0));
    float beat = 0.5 + 0.5 * sin(uTime * (0.9 + phase) + phase * 60.0);
    a *= mix(0.25 + 0.75 * beat * beat, 0.6, uCalm);
  } else {
    a *= mix(smoothstep(0.42, 0.5, fract(uTime * (0.35 + 0.4 * phase) + phase)), 0.6, uCalm);
  }
  vec4 world = modelMatrix * vec4(p, 1.0);
  vec4 mv = viewMatrix * world;
  gl_PointSize = min(size * uScale * projectionMatrix[1][1] * uHalfHeight / -mv.z, 512.0);
  // A little closer to the eye than it is: the lamp itself must not hide its own halo.
  gl_Position = projectionMatrix * vec4(mv.xyz * (1.0 - 0.45 * uScale / length(mv.xyz)), 1.0);
  a *= 1.0 - 0.92 * smoothstep(uHazeRange.x, uHazeRange.y, length(world.xz) / uFit);
  vColor = vec4(toLinear(aColor.rgb), a);
}
`;

export const GLOW_FRAGMENT = /* glsl */ `
${SHINE}
varying vec4 vColor;
varying float vSmoke;
void main() {
  float d = length(gl_PointCoord * 2.0 - 1.0);
  if (d > 1.0) discard;
  float s = 1.0 - d;
  float halo = s * s * 0.55 + pow(s, 7.0) * 1.1;
  float a = vColor.a * mix(halo, smoothstep(0.0, 0.75, s), vSmoke);
  gl_FragColor = vec4(vColor.rgb * SHINE, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * vSmoke);
}
`;
