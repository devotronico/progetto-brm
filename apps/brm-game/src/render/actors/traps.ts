/**
 * The traps of the adventure, one look per world:
 *
 *   hands  (cimitero)     a grave whose slab splits open for two skeletal hands
 *   chandelier (villa)    a broken star of marble; the chandelier that hangs over it
 *                         creaks, sways and crashes down, then is hauled up again
 *   rocket (napoli)       a rack of firework tubes on a wall: a rocket streaks down
 *                         the line and a shower of coloured stars rains on it
 *   fire   (fiaba)        a stone dragon's head on a wall, breathing a jet of fire
 *   avalanche (montagna)  snow heaped behind a fence on a wall: it swells, crumbles,
 *                         breaks loose and comes down the whole line
 *   cart   (miniera)      a tunnel in a wall and rails down the line: a train of
 *                         carts loaded with ore rolls out over all of it
 *   sand   (deserto)      a patch of quicksand that whirls and opens a pit
 *   beam   (astronave)    a landing pad; a small saucer comes down and beams it
 *   lance  (castello)     a suit of armour in a niche of a wall: it draws its lance
 *                         back, its visor alight, and thrusts it down the whole line
 *   laser  (laboratorio)  a turret on a wall that shoots a laser barrier
 *
 * Every trap is drawn from the state: idle it sits there, calm; in its warning
 * the exact cells it is about to strike are marked with hazard stripes in the
 * trap's colour that grow brighter and blink faster; while it strikes the
 * lethal effect covers those cells, outlined by a glowing border. Line traps
 * (rocket, fire, avalanche, cart, lance, laser) stand on the face of their wall cell.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Vector3,
  type BufferGeometry,
  type CanvasTexture,
  type Material,
  type Object3D,
  type Scene,
} from 'three';
import { ADVENTURE, LINE_TRAPS, TRAP, type TrapKind } from '../../config';
import {
  CELL,
  DIR_DX,
  DIR_DY,
  type CellPos,
  type Dir,
  type GameEvent,
  type GameState,
  type TrapStage,
} from '../../sim/types';
import { createPainting, paintingToTexture } from '../core/canvas';
import { clamp01, damp, easeOutBack, easeOutCubic, hash2, lerp, TAU, type Rng } from '../core/math';
import { ball, cyl, dome, lathe, mergeParts, part, rbox, shadeVertical, torus, xf } from '../core/model';
import type { Effects } from '../fx/effects';
import type { SpriteStyle } from '../fx/sprites';
import type { ArenaView } from '../world/arena';

/** Heading of each sim direction (Up, Right, Down, Left): a model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
/** Height of the line traps' mouths above the floor (they fit on the low border walls too). */
const MOUTH_Y = 0.37;
/** How far the dragon's snout and the turret's barrel stick out of the wall's face (local Z). */
const DRAGON_TIP = 0.86;
const TURRET_TIP = 0.86;
/** How far the mouths of the firework tubes stick out of the wall's face, and their upward tilt. */
const LAUNCHER_TIP = 0.81;
const TUBE_TILT = 0.12;
/** The lance: where its shaft leaves the guard, how long its steel point is, how far the point sticks out at rest. */
const LANCE_BASE = 0.62;
const LANCE_POINT = 0.2;
const LANCE_TIP = 0.94;
/** How far it is drawn back before it strikes, and the seconds of the thrust and of the way back. */
const LANCE_DRAW = 0.14;
const LANCE_THRUST = 0.09;
const LANCE_RETURN = 0.5;
/** The snow on its fence: how far the heap sticks out of the wall's face. */
const DRIFT_TIP = 0.86;
/** Seconds the avalanche takes to run down the line, and to settle and melt away after it. */
const AVALANCHE_RUN = 0.2;
const AVALANCHE_SETTLE = 0.45;
/** Cells a front of snow takes to rise to its full height. */
const AVALANCHE_FRONT = 0.8;
/** The mine carts: seconds they take to run out to the end of the line, and to be hauled back into the tunnel. */
const CART_RUN = 0.17;
const CART_RETURN = 0.55;
/** How far the first one peeps out of the tunnel in the warning (its middle, from the middle of the wall). */
const CART_HIDDEN = -0.35;
const CART_PEEP = 0.2;
/** How far the arch of the tunnel sticks out of the wall's face. */
const TUNNEL_TIP = 0.72;
/** Seconds the rocket takes to streak down the whole line. */
const ROCKET_FLIGHT = 0.16;
/** The fuse of the firework tubes, from where it enters them to its loose end (it burns from the end). */
const FUSE_PATH: readonly (readonly [number, number, number])[] = [
  [0.0, MOUTH_Y - 0.06, 0.55],
  [0.11, MOUTH_Y - 0.08, 0.57],
  [0.21, MOUTH_Y - 0.15, 0.6],
  [0.22, MOUTH_Y - 0.26, 0.63],
];
/** Where the saucer of a beam waits, and where it hovers to strike. */
const SAUCER_HIGH = 3.4;
const SAUCER_LOW = 1.7;
/** Where the chandelier hangs out of sight, how far down (0..1) it comes while it creaks, and how fast it falls. */
const CHANDELIER_HIGH = 3.5;
const CHANDELIER_LOOSE = 0.32;
const CHANDELIER_FALL = 0.13;
/** The skeletal hands: their size, and their height hidden in the grave and risen. */
const HANDS_SCALE = 1.6;
const HANDS_LOW = -0.72;
const HANDS_HIGH = 0.02;

/** Colour of each trap's hazard stripes and strike border (over 1 it blooms). */
const HAZARD: Readonly<Record<TrapKind, Color>> = {
  hands: new Color(0.35, 1.15, 0.3),
  chandelier: new Color(1.3, 0.92, 0.36),
  rocket: new Color(1.3, 0.3, 1.05),
  fire: new Color(1.35, 0.45, 0.08),
  avalanche: new Color(0.35, 0.85, 1.45),
  cart: new Color(1.4, 0.72, 0.12),
  sand: new Color(1.15, 0.72, 0.22),
  beam: new Color(0.3, 1.0, 1.3),
  lance: new Color(1.02, 1.02, 1.42),
  laser: new Color(1.4, 0.1, 0.16),
};
/** Height of the hazard frame over each kind's floor. */
const HAZARD_Y: Readonly<Record<TrapKind, number>> = {
  hands: 0.047,
  chandelier: 0.018,
  rocket: 0.012,
  fire: 0.012,
  avalanche: 0.012,
  cart: 0.05,
  sand: 0.018,
  beam: 0.018,
  lance: 0.012,
  laser: 0.012,
};

const SOIL = new Color(0.36, 0.3, 0.26);
const SAND = new Color(0.88, 0.72, 0.45);
const PLASTER = new Color(0.7, 0.64, 0.74);
const CANDLE_GLOW = new Color(1, 0.72, 0.32);
const CRYSTAL_GLOW = new Color(0.72, 0.84, 1);
const BEAM_GLOW = new Color(0.45, 1, 1);
const FIRE_GLOW = new Color(1, 0.55, 0.15);
const LASER_GLOW = new Color(1, 0.1, 0.16);
const POWDER = new Color(0.93, 0.97, 1);
const FROST_SPARK = new Color(0.6, 0.88, 1);
const COAL_DUST = new Color(0.5, 0.4, 0.33);
const RAIL_SPARK = new Color(1, 0.7, 0.26);
const GOLD_SPARK = new Color(1, 0.84, 0.34);
const VISOR_GLOW = new Color(1, 0.12, 0.14);
const STEEL_SPARK = new Color(0.86, 0.88, 1);
const ROCKET_GLOW = new Color(1, 0.74, 0.3);
const ROCKET_MAGENTA = new Color(1, 0.3, 0.85);
/** The stars that rain on the cells a rocket strikes. */
const STAR_COLORS: readonly Color[] = [
  new Color(1, 0.3, 0.85),
  new Color(1, 0.78, 0.3),
  new Color(0.4, 0.82, 1),
  new Color(0.5, 1, 0.5),
  new Color(1, 0.36, 0.3),
];
const SMOKE_WISP = new Color(0.6, 0.58, 0.68);
/** The stars that a rocket rains on the line it strikes: big, twinkling, falling slowly. */
const RAIN_STAR: SpriteStyle = {
  shape: 1,
  life: [0.4, 0.75],
  size: [0.36, 0.08],
  gravity: 2.2,
  drag: 1.4,
  stretch: 0,
  spin: 4,
  intensity: 2.4,
  alpha: 1,
  fadeIn: 0.05,
  twinkle: 0.6,
  bounce: false,
};
/** The thin wisp of smoke that rises from the firework tubes at rest. */
const WISP: SpriteStyle = {
  shape: 2,
  life: [1.2, 1.8],
  size: [0.08, 0.34],
  gravity: -0.5,
  drag: 1.2,
  stretch: 0,
  spin: 0.5,
  intensity: 1,
  alpha: 0.2,
  fadeIn: 0.2,
  twinkle: 0,
  bounce: false,
};

const _matrix = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _color = new Color();

// ───────────────────────────── textures ─────────────────────────────

/**
 * The warning on a cell about to be struck: hazard stripes inside a rounded
 * frame, white and dark on transparent (alpha blended, tinted by the trap's
 * colour), so that it reads on dark and bright floors alike.
 */
function paintHazard(size: number): CanvasTexture {
  const p = createPainting(size);
  const { ctx } = p;
  ctx.clearRect(0, 0, size, size);
  const inset = size * 0.08;
  const frame = (): void => {
    ctx.beginPath();
    ctx.roundRect(inset, inset, size - inset * 2, size - inset * 2, size * 0.12);
  };
  ctx.save();
  frame();
  ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = size * 0.09;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(size * (i * 0.25), size);
    ctx.lineTo(size * (i * 0.25 + 1), 0);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = size * 0.1;
  frame();
  ctx.stroke();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = size * 0.055;
  frame();
  ctx.stroke();
  return paintingToTexture(p);
}

/** The border of a cell being struck: a bright rounded frame with a soft glow inside, white on black (additive). */
function paintStrikeFrame(size: number): CanvasTexture {
  const p = createPainting(size);
  const { ctx } = p;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  const inset = size * 0.08;
  ctx.save();
  ctx.shadowColor = '#fff';
  ctx.shadowBlur = size * 0.1;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = size * 0.06;
  ctx.beginPath();
  ctx.roundRect(inset, inset, size - inset * 2, size - inset * 2, size * 0.12);
  ctx.stroke();
  ctx.restore();
  return paintingToTexture(p);
}

/** Quicksand seen from above: rippled sand curling into a darker middle. */
function paintQuicksand(size: number): CanvasTexture {
  const p = createPainting(size);
  const { ctx } = p;
  const c = size / 2;
  const base = ctx.createRadialGradient(c, c, 0, c, c, c);
  base.addColorStop(0, '#6e5230');
  base.addColorStop(0.45, '#a8834f');
  base.addColorStop(1, '#d9b779');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 4; arm++) {
    ctx.strokeStyle = arm % 2 === 0 ? 'rgba(90, 62, 30, 0.55)' : 'rgba(240, 214, 160, 0.45)';
    ctx.lineWidth = size * 0.035;
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const a = (arm / 4) * TAU + t * TAU * 1.3;
      const r = c * (0.95 - 0.85 * t);
      const x = c + Math.cos(a) * r;
      const y = c + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return paintingToTexture(p);
}

/** The pit that opens in the quicksand: dark in the middle, fading out (on transparent). */
function paintPit(size: number): CanvasTexture {
  const p = createPainting(size);
  const { ctx } = p;
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(18, 10, 4, 1)');
  g.addColorStop(0.5, 'rgba(50, 32, 14, 0.9)');
  g.addColorStop(1, 'rgba(110, 80, 40, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return paintingToTexture(p);
}

/** An inlaid star of pale and dark marble, cracked by everything that has crashed onto it. */
function paintRosette(size: number): CanvasTexture {
  const p = createPainting(size);
  const { ctx } = p;
  const c = size / 2;
  ctx.fillStyle = '#54405f';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#c9a25a';
  ctx.beginPath();
  ctx.arc(c, c, c * 0.97, 0, TAU);
  ctx.arc(c, c, c * 0.88, 0, TAU, true);
  ctx.fill();
  // Two four-pointed stars, one over the other, each point half light and half dark.
  for (const [turn, reach, light, dark] of [
    [Math.PI / 4, 0.62, '#9c86a6', '#6f5a7c'],
    [0, 0.84, '#e6dcea', '#a892b4'],
  ] as const) {
    for (let i = 0; i < 4; i++) {
      const a = turn + (i / 4) * TAU;
      const tip: [number, number] = [c + Math.cos(a) * c * reach, c + Math.sin(a) * c * reach];
      for (const side of [-1, 1]) {
        const b = a + side * (Math.PI / 4);
        ctx.fillStyle = side < 0 ? light : dark;
        ctx.beginPath();
        ctx.moveTo(c, c);
        ctx.lineTo(c + Math.cos(b) * c * reach * 0.3, c + Math.sin(b) * c * reach * 0.3);
        ctx.lineTo(...tip);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  // Cracks running out of the middle.
  ctx.strokeStyle = 'rgba(30,16,40,0.8)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    let a = (i / 7) * TAU + 0.4 * hash2(i, 3);
    let r = c * 0.06;
    ctx.lineWidth = size * 0.014;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    for (let k = 0; k < 4; k++) {
      a += (hash2(i, k + 11) - 0.5) * 0.7;
      r += c * (0.1 + 0.12 * hash2(k, i + 5));
      ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    ctx.stroke();
  }
  return paintingToTexture(p);
}

/** A landing pad of dark steel: rings, a cross in the middle and four chevrons pointing in. */
function paintPad(size: number): CanvasTexture {
  const p = createPainting(size);
  const { ctx } = p;
  const c = size / 2;
  ctx.fillStyle = '#3b3d4c';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#7d8296';
  ctx.lineWidth = size * 0.03;
  for (const r of [0.92, 0.6, 0.3]) {
    ctx.beginPath();
    ctx.arc(c, c, c * r, 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = '#d9c84a';
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate((i / 4) * TAU);
    ctx.beginPath();
    ctx.moveTo(-size * 0.07, -c * 0.85);
    ctx.lineTo(0, -c * 0.68);
    ctx.lineTo(size * 0.07, -c * 0.85);
    ctx.lineTo(size * 0.07, -c * 0.78);
    ctx.lineTo(0, -c * 0.61);
    ctx.lineTo(-size * 0.07, -c * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#9aa0b4';
  ctx.fillRect(c - size * 0.02, c - c * 0.2, size * 0.04, c * 0.4);
  ctx.fillRect(c - c * 0.2, c - size * 0.02, c * 0.4, size * 0.04);
  return paintingToTexture(p);
}

/**
 * Tongues of flame along V (white on black), tiling in V so that they can run.
 * `floor` lifts the black between the tongues (the body of the jet uses it as
 * alpha and must stay mostly solid; the additive core does not).
 */
function paintFlame(width: number, height: number, floor: number): CanvasTexture {
  const p = createPainting(width, height);
  const { ctx } = p;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  let seed = 7;
  const next = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 26; i++) {
    const x = next() * width;
    const y = next() * height;
    const w = width * (0.06 + next() * 0.12);
    const h = height * (0.2 + next() * 0.35);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(255,255,255,${0.5 + next() * 0.5})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    for (const dy of [-height, 0, height]) {
      ctx.beginPath();
      ctx.ellipse(x, y + h / 2 + dy, w, h / 2, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = `rgba(255,255,255,${floor})`;
  ctx.fillRect(0, 0, width, height);
  const texture = paintingToTexture(p);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
}

/** The column of a tractor beam: brighter at the bottom, with rings of light (white on black, additive). */
function paintColumn(width: number, height: number): CanvasTexture {
  const p = createPainting(width, height);
  const { ctx } = p;
  const g = ctx.createLinearGradient(0, height, 0, 0);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.7, '#777777');
  g.addColorStop(1, '#333333');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < 8; i++) ctx.fillRect(0, (i / 8) * height, width, height * 0.05);
  const texture = paintingToTexture(p);
  texture.wrapT = RepeatWrapping;
  return texture;
}

/** Glitter along V: little stars and dots, white on black (additive), tiling in V so that it can run. */
function paintGlitter(width: number, height: number): CanvasTexture {
  const p = createPainting(width, height);
  const { ctx } = p;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  let seed = 11;
  const next = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const x = next() * width;
    const y = next() * height;
    const r = width * (0.03 + next() * 0.07);
    const star = next() < 0.4;
    for (const dy of [-height, 0, height]) {
      const g = ctx.createRadialGradient(x, y + dy, 0, x, y + dy, r);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y + dy - r, r * 2, r * 2);
      if (star) {
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillRect(x - r * 1.6, y + dy - 0.6, r * 3.2, 1.2);
        ctx.fillRect(x - 0.6, y + dy - r * 1.6, 1.2, r * 3.2);
      }
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  const texture = paintingToTexture(p);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
}

// ───────────────────────────── models ─────────────────────────────

/** A geometry whose vertex colours fade along local Z, from `near` at z = 0 to `far` at z = 1. */
function fadeAlongZ(geometry: BufferGeometry, near: number, far: number): BufferGeometry {
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const t = clamp01(position.getZ(i));
    const v = near + (far - near) * t;
    colors[i * 3] = v;
    colors[i * 3 + 1] = v;
    colors[i * 3 + 2] = v;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

/** Vertex colours with alpha for a jet of fire along local Z (0..1): orange and solid at the mouth, red and gone at the tip. */
function fireAlongZ(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    const t = clamp01(position.getZ(i));
    colors[i * 4] = 1 - 0.12 * t;
    colors[i * 4 + 1] = 0.6 - 0.48 * t;
    colors[i * 4 + 2] = 0.14 - 0.11 * t;
    colors[i * 4 + 3] = 1 - t * t;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 4));
  return geometry;
}

/** Vertex colours along local Z (0..1) for a rocket's trail: gold at the tubes, magenta down the line. */
function glitterAlongZ(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const t = clamp01(position.getZ(i));
    colors[i * 3] = 1;
    colors[i * 3 + 1] = 0.78 - 0.5 * t;
    colors[i * 3 + 2] = 0.3 + 0.55 * t;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

/** A rod of radius `r` from a to b. */
function rod(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  r: number,
  color: number,
): BufferGeometry {
  const from = new Vector3(...a);
  const to = new Vector3(...b);
  const length = from.distanceTo(to);
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
  const m = new Matrix4().compose(from.clone().lerp(to, 0.5), turn, new Vector3(1, 1, 1));
  return part(cyl(r, r, length + r, 5), color, m);
}

/** Where the burning end of the fuse is (local), `u` from the tubes (0) to the loose end (1). */
function fusePoint(u: number, out: Vector3): Vector3 {
  const segments = FUSE_PATH.length - 1;
  const at = clamp01(u) * segments;
  const i = Math.min(segments - 1, Math.floor(at));
  const t = at - i;
  const a = FUSE_PATH[i]!;
  const b = FUSE_PATH[i + 1]!;
  return out.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
}

interface TrapModels {
  // hands
  readonly soil: BufferGeometry;
  readonly slab: BufferGeometry;
  readonly gap: BufferGeometry;
  readonly hands: BufferGeometry;
  // chandelier
  readonly rosette: BufferGeometry;
  readonly shards: BufferGeometry;
  readonly chandelier: BufferGeometry;
  readonly chandelierLights: BufferGeometry;
  // sand
  readonly sandDisc: BufferGeometry;
  readonly sandRim: BufferGeometry;
  // beam
  readonly padDisc: BufferGeometry;
  readonly padLights: BufferGeometry;
  readonly saucer: BufferGeometry;
  readonly saucerLights: BufferGeometry;
  readonly column: BufferGeometry;
  readonly ring: BufferGeometry;
  // rocket
  readonly launcher: BufferGeometry;
  readonly launcherMouths: BufferGeometry;
  readonly fuseSpark: BufferGeometry;
  readonly rocket: BufferGeometry;
  readonly rocketFlame: BufferGeometry;
  readonly trail: BufferGeometry;
  // fire
  readonly dragon: BufferGeometry;
  readonly dragonEyes: BufferGeometry;
  readonly jet: BufferGeometry;
  readonly jetCore: BufferGeometry;
  // avalanche
  readonly fence: BufferGeometry;
  readonly drift: BufferGeometry;
  readonly heap: BufferGeometry;
  // cart
  readonly tunnel: BufferGeometry;
  readonly tunnelLamp: BufferGeometry;
  readonly rails: BufferGeometry;
  readonly wagon: BufferGeometry;
  // lance
  readonly knight: BufferGeometry;
  readonly visor: BufferGeometry;
  readonly lanceShaft: BufferGeometry;
  readonly lancePoint: BufferGeometry;
  // laser
  readonly turret: BufferGeometry;
  readonly turretLens: BufferGeometry;
  readonly ray: BufferGeometry;
  // shared
  readonly hazard: BufferGeometry;
}

function buildHands(): BufferGeometry {
  const BONE = 0xf4ecd4;
  const BONE_DARK = 0xc9bd98;
  const hand = (x: number, z: number, rx: number, rz: number, ry: number): BufferGeometry[] => {
    const base = xf(x, 0, z, rx, ry, rz);
    const at = (m: Matrix4): Matrix4 => base.clone().multiply(m);
    const parts = [
      part(cyl(0.036, 0.03, 0.4, 8), BONE_DARK, at(xf(0, -0.06, 0))),
      part(ball(0.046, 8, 6), BONE, at(xf(0, 0.15, 0))),
      part(rbox(0.14, 0.14, 0.05, 0.02), BONE, at(xf(0, 0.22, 0))),
    ];
    for (let f = 0; f < 4; f++) {
      const fx = -0.05 + f * 0.034;
      parts.push(part(cyl(0.016, 0.014, 0.11, 6), BONE, at(xf(fx, 0.33, 0.012, -0.35, 0, (f - 1.5) * 0.12))));
      parts.push(part(cyl(0.013, 0.011, 0.08, 6), BONE, at(xf(fx * 1.2, 0.42, 0.05, -0.9, 0, (f - 1.5) * 0.14))));
    }
    parts.push(part(cyl(0.016, 0.014, 0.11, 6), BONE, at(xf(0.085, 0.22, 0.01, 0, 0, -0.9))));
    return parts;
  };
  return mergeParts([...hand(-0.14, 0.07, -0.15, 0.22, 0.4), ...hand(0.15, -0.09, 0.2, -0.28, -0.5)]);
}

/** A brass chandelier with eight candles and strings of crystal, on its chain; origin at its lowest point. */
function buildChandelier(): { solid: BufferGeometry; lights: BufferGeometry } {
  const BRASS = 0xd8a040;
  const BRASS_DARK = 0x8a5e24;
  const CRYSTAL = 0xcfe0ff;
  const WAX = 0xf4ecd8;
  const CHAIN = 0x6a5030;
  const solid: BufferGeometry[] = [
    part(ball(0.06, 10, 8), CRYSTAL, xf(0, 0.06, 0, 0, 0, 0, 1, 1.2, 1)),
    part(
      lathe(
        [
          [0, 0.1],
          [0.05, 0.12],
          [0.13, 0.2],
          [0.06, 0.28],
          [0.09, 0.36],
          [0.035, 0.46],
          [0.05, 0.54],
          [0, 0.58],
        ],
        14,
      ),
      BRASS,
    ),
    part(torus(0.36, 0.024, 6, 32), BRASS, xf(0, 0.24, 0, Math.PI / 2, 0, 0)),
    part(torus(0.19, 0.018, 6, 24), BRASS_DARK, xf(0, 0.4, 0, Math.PI / 2, 0, 0)),
  ];
  const lights: BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    solid.push(rod([c * 0.1, 0.22, s * 0.1], [c * 0.36, 0.24, s * 0.36], 0.013, BRASS));
    solid.push(part(cyl(0.045, 0.025, 0.035, 8), BRASS_DARK, xf(c * 0.36, 0.275, s * 0.36)));
    solid.push(part(cyl(0.022, 0.024, 0.11, 7), WAX, xf(c * 0.36, 0.345, s * 0.36)));
    lights.push(part(ball(0.026, 7, 5), 0xffffff, xf(c * 0.36, 0.43, s * 0.36, 0, 0, 0, 1, 1.7, 1)));
    // Drops of crystal under the ring, between the candles, and a string of beads up to the small ring.
    const b = a + TAU / 16;
    const drop = part(cyl(0.026, 0, 0.09, 5), CRYSTAL, xf(Math.cos(b) * 0.36, 0.17, Math.sin(b) * 0.36));
    solid.push(drop, part(cyl(0.02, 0, 0.07, 5), CRYSTAL, xf(c * 0.19, 0.345, s * 0.19)));
    solid.push(part(ball(0.017, 5, 4), CRYSTAL, xf(c * 0.27, 0.31, s * 0.27)));
  }
  // The chain it hangs from, up and out of sight.
  for (let i = 0; i < 36; i++) {
    const turn = i % 2 === 0 ? 0 : Math.PI / 2;
    solid.push(part(torus(0.034, 0.011, 4, 8), CHAIN, xf(0, 0.62 + i * 0.1, 0, 0, turn, 0, 0.75, 1.7, 1)));
  }
  return { solid: mergeParts(solid), lights: mergeParts(lights) };
}

/**
 * The bust of a suit of armour in a niche of black stone, a plume of crimson on
 * its helmet, the guard of a lance in front of its breastplate; the lights
 * behind its visor; the shaft of the lance, one unit long from z = 0 so that it
 * can be stretched down the line, in a spiral of crimson and bone; its point.
 */
function buildKnight(): Pick<TrapModels, 'knight' | 'visor' | 'lanceShaft' | 'lancePoint'> {
  const STEEL = 0xa9b0c8;
  const STEEL_LIGHT = 0xd2d8ea;
  const STEEL_DARK = 0x565c76;
  const GOLD = 0xe0ac46;
  const CRIMSON = 0xc01f3c;
  const CRIMSON_DARK = 0x7c1430;
  const BONE = 0xf0e4d6;
  const NICHE = 0x2a2236;
  const Y = MOUTH_Y;
  const knight = [
    part(rbox(0.66, 0.6, 0.04, 0.04), GOLD, xf(0, Y + 0.05, 0.475)),
    part(rbox(0.6, 0.54, 0.05, 0.04), NICHE, xf(0, Y + 0.05, 0.485)),
    // Breastplate with its ridge, gorget, shoulders.
    part(ball(0.19, 14, 10), STEEL, xf(0, Y - 0.02, 0.5, 0, 0, 0, 0.98, 1.05, 0.62)),
    part(rbox(0.026, 0.28, 0.03, 0.01), STEEL_LIGHT, xf(0, Y - 0.02, 0.612)),
    part(torus(0.095, 0.026, 6, 16), STEEL_DARK, xf(0, Y + 0.155, 0.53, Math.PI / 2, 0, 0)),
    part(ball(0.095, 10, 8), STEEL_LIGHT, xf(-0.215, Y + 0.09, 0.53, 0, 0, 0, 1, 0.9, 0.9)),
    part(ball(0.095, 10, 8), STEEL_LIGHT, xf(0.215, Y + 0.09, 0.53, 0, 0, 0, 1, 0.9, 0.9)),
    part(torus(0.082, 0.012, 5, 14), GOLD, xf(-0.215, Y + 0.075, 0.53, Math.PI / 2, 0, 0)),
    part(torus(0.082, 0.012, 5, 14), GOLD, xf(0.215, Y + 0.075, 0.53, Math.PI / 2, 0, 0)),
    // Its forearms, closed on the shaft.
    part(cyl(0.048, 0.055, 0.22, 8), STEEL, xf(-0.14, Y - 0.03, 0.6, 1.1, 0, -0.85)),
    part(cyl(0.048, 0.055, 0.22, 8), STEEL, xf(0.14, Y - 0.03, 0.6, 1.1, 0, 0.85)),
    // The helmet: a skull, a visor that comes to a beak, a crest and a plume.
    part(ball(0.125, 14, 10), STEEL, xf(0, Y + 0.275, 0.54, 0, 0, 0, 0.94, 1.12, 1)),
    part(cyl(0.02, 0.098, 0.14, 8), STEEL_LIGHT, xf(0, Y + 0.245, 0.655, Math.PI / 2, 0, 0, 1, 1, 0.72)),
    part(rbox(0.19, 0.036, 0.09, 0.012), 0x120c18, xf(0, Y + 0.31, 0.63)),
    part(rbox(0.03, 0.05, 0.24, 0.012), GOLD, xf(0, Y + 0.41, 0.53)),
    part(ball(0.06, 10, 8), CRIMSON, xf(0, Y + 0.475, 0.5, 0.3, 0, 0, 0.75, 1.15, 1.5)),
    part(ball(0.05, 9, 7), CRIMSON_DARK, xf(0, Y + 0.42, 0.405 + 0.02, 0.8, 0, 0, 0.7, 1.4, 0.9)),
    // The guard of the lance: a cone of steel rimmed in gold.
    part(cyl(0.05, 0.14, 0.1, 16), STEEL, xf(0, Y, 0.66, -Math.PI / 2, 0, 0)),
    part(torus(0.138, 0.014, 6, 20), GOLD, xf(0, Y, 0.705)),
  ];
  const visor = mergeParts([
    part(ball(0.022, 8, 6), 0xffffff, xf(-0.048, Y + 0.31, 0.676, 0, 0, 0, 1.4, 0.7, 0.6)),
    part(ball(0.022, 8, 6), 0xffffff, xf(0.048, Y + 0.31, 0.676, 0, 0, 0, 1.4, 0.7, 0.6)),
  ]);
  const shaft: BufferGeometry[] = [];
  const bands = 10;
  for (let i = 0; i < bands; i++) {
    const color = i % 2 === 0 ? CRIMSON : BONE;
    // A little thinner towards the point.
    const r = 0.056 - 0.016 * (i / bands);
    shaft.push(part(cyl(r - 0.0016, r, 1 / bands, 10, true), color, xf(0, 0, (i + 0.5) / bands, Math.PI / 2, 0, 0)));
  }
  const lancePoint = mergeParts([
    part(cyl(0.05, 0.05, 0.035, 12), GOLD, xf(0, 0, 0.012, Math.PI / 2, 0, 0)),
    part(
      cyl(0, 0.064, LANCE_POINT - 0.03, 8),
      STEEL_LIGHT,
      xf(0, 0, 0.03 + (LANCE_POINT - 0.03) / 2, Math.PI / 2, 0, 0),
    ),
  ]);
  return {
    knight: shadeVertical(mergeParts(knight), Y - 0.24, Y + 0.3, 0.62),
    visor,
    lanceShaft: mergeParts(shaft),
    lancePoint,
  };
}

/**
 * The fence of an avalanche: stakes and planks on the wall's face with icicles
 * under them; the drift of snow heaped on it (origin on the wall's face, at the
 * height of the mouth, so that it can swell); a heap of the avalanche, one cell
 * long: lumps of snow of every size, with a rock and a broken branch in it.
 */
function buildAvalanche(): Pick<TrapModels, 'fence' | 'drift' | 'heap'> {
  const SNOW = 0xf3f8ff;
  const SNOW_BLUE = 0xd2e3f7;
  const SNOW_DEEP = 0xa9c6e6;
  const WOOD = 0x8a5a36;
  const WOOD_DARK = 0x573621;
  const ICE = 0xa8e2fa;
  const Y = MOUTH_Y;
  const fence = [
    part(rbox(0.8, 0.05, 0.34, 0.015), WOOD, xf(0, Y - 0.13, 0.63)),
    part(rbox(0.74, 0.07, 0.035, 0.012), WOOD, xf(0, Y - 0.055, 0.79, 0.12, 0, 0.02)),
    part(rbox(0.03, 0.2, 0.03, 0.008), WOOD_DARK, xf(-0.27, Y - 0.2, 0.58, -0.8, 0, 0)),
    part(rbox(0.03, 0.2, 0.03, 0.008), WOOD_DARK, xf(0.27, Y - 0.2, 0.58, -0.8, 0, 0)),
  ];
  for (const x of [-0.33, 0, 0.33]) fence.push(part(cyl(0.022, 0.026, 0.2, 7), WOOD_DARK, xf(x, Y - 0.06, 0.8)));
  for (let i = 0; i < 7; i++) {
    const h = 0.07 + 0.06 * hash2(i, 4);
    fence.push(part(cyl(0.017, 0, h, 5), ICE, xf(-0.33 + i * 0.11, Y - 0.155 - h / 2, 0.77 + 0.02 * hash2(i, 9))));
  }
  const lump = (x: number, y: number, z: number, r: number, color: number, flat = 0.85): BufferGeometry =>
    part(ball(r, 10, 7), color, xf(x, y, z, 0, x * 9, 0, 1.1, flat, 1));
  const drift = mergeParts([
    lump(-0.24, -0.03, 0.13, 0.17, SNOW_BLUE),
    lump(0.24, -0.02, 0.13, 0.18, SNOW_BLUE),
    lump(0, 0.02, 0.14, 0.21, SNOW),
    lump(-0.15, 0.1, 0.1, 0.15, SNOW),
    lump(0.16, 0.11, 0.09, 0.15, SNOW),
    lump(0.02, 0.19, 0.07, 0.12, SNOW),
    lump(-0.31, 0.06, 0.06, 0.1, SNOW),
    lump(0.32, 0.07, 0.06, 0.09, SNOW),
    lump(-0.08, -0.04, 0.29, 0.085, SNOW),
    lump(0.13, -0.05, 0.28, 0.075, SNOW_BLUE),
  ]);
  const heap: BufferGeometry[] = [];
  for (let i = 0; i < 17; i++) {
    const x = (hash2(i, 21) - 0.5) * 0.66;
    const z = (hash2(i, 22) - 0.5) * 0.86;
    const r = 0.1 + 0.1 * hash2(i, 23);
    const y = r * 0.6 + (0.34 - Math.abs(x) * 0.5) * hash2(i, 24);
    heap.push(lump(x, y, z, r, i % 4 === 0 ? SNOW_DEEP : i % 3 === 0 ? SNOW_BLUE : SNOW, 0.92));
  }
  heap.push(part(rbox(0.15, 0.12, 0.13, 0.03), 0x66708a, xf(0.2, 0.3, 0.16, 0.5, 0.4, 0.3)));
  heap.push(part(cyl(0.014, 0.02, 0.34, 5), WOOD_DARK, xf(-0.17, 0.36, -0.14, 0.7, 0.3, 0.9)));
  return {
    fence: shadeVertical(mergeParts(fence), Y - 0.28, Y + 0.02, 0.62),
    drift: shadeVertical(drift, -0.18, 0.2, 0.74),
    heap: shadeVertical(mergeParts(heap), 0, 0.42, 0.68),
  };
}

/**
 * The tunnel of the mine carts: a mouth of timber on the wall's face, dark inside,
 * with a signal lamp over it; a cell of rails on their sleepers; a cart as long as
 * a cell, iron-bound, heaped with ore, gold and a crystal or two.
 */
function buildCart(): Pick<TrapModels, 'tunnel' | 'tunnelLamp' | 'rails' | 'wagon'> {
  const TIMBER = 0x8f6038;
  const TIMBER_DARK = 0x5a3a22;
  const IRON = 0x59606e;
  const IRON_LIGHT = 0x9aa3b2;
  const ORE = 0x4b4350;
  const GOLD = 0xffc23a;
  const CRYSTAL = 0x5fd8e8;
  const tunnel = [
    part(rbox(0.66, 0.52, 0.04, 0.01), 0x0b0809, xf(0, 0.27, 0.5)),
    part(rbox(0.12, 0.58, 0.2, 0.02), TIMBER, xf(-0.38, 0.29, 0.58, 0, 0, -0.05)),
    part(rbox(0.12, 0.58, 0.2, 0.02), TIMBER, xf(0.38, 0.29, 0.58, 0, 0, 0.05)),
    part(rbox(0.96, 0.13, 0.24, 0.025), TIMBER_DARK, xf(0, 0.61, 0.58, 0, 0, 0.015)),
  ];
  for (const side of [-1, 1]) {
    tunnel.push(part(rbox(0.08, 0.24, 0.1, 0.015), TIMBER_DARK, xf(side * 0.28, 0.5, 0.58, 0, 0, side * -0.75)));
    tunnel.push(part(cyl(0.02, 0.02, 0.03, 7), IRON_LIGHT, xf(side * 0.38, 0.61, 0.705, Math.PI / 2, 0, 0)));
  }
  tunnel.push(part(cyl(0.07, 0.08, 0.05, 12), IRON, xf(0, 0.69, 0.6)));
  const rails: BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const lean = (hash2(i, 31) - 0.5) * 0.12;
    rails.push(
      part(rbox(0.74, 0.024, 0.11, 0.008), i === 1 ? TIMBER : TIMBER_DARK, xf(0, 0.012, (i - 1) / 3, 0, lean)),
    );
  }
  for (const side of [-1, 1]) rails.push(part(rbox(0.045, 0.036, 1.0, 0.006), IRON_LIGHT, xf(side * 0.23, 0.036, 0)));
  const wagon = [
    // The tub: narrower at the bottom, bands and a rim of iron.
    part(cyl(0.42, 0.31, 0.3, 4), 0x7d5836, xf(0, 0.27, 0, 0, Math.PI / 4, 0, 1, 1, 1.34)),
    part(rbox(0.64, 0.05, 0.86, 0.016), IRON, xf(0, 0.42, 0)),
    part(rbox(0.5, 0.05, 0.74, 0.014), IRON, xf(0, 0.12, 0)),
    part(rbox(0.09, 0.05, 0.12, 0.012), IRON, xf(0, 0.14, 0.45)),
  ];
  for (const side of [-1, 1]) {
    for (const z of [-0.2, 0.2]) {
      wagon.push(part(cyl(0.095, 0.095, 0.045, 12), IRON, xf(side * 0.23, 0.13, z, 0, 0, Math.PI / 2)));
      wagon.push(part(cyl(0.035, 0.035, 0.055, 8), IRON_LIGHT, xf(side * 0.235, 0.13, z, 0, 0, Math.PI / 2)));
    }
    wagon.push(part(rbox(0.035, 0.3, 0.05, 0.01), IRON, xf(side * 0.27, 0.28, 0, 0, 0, side * -0.26)));
  }
  for (let i = 0; i < 15; i++) {
    const x = (hash2(i, 41) - 0.5) * 0.44;
    const z = (hash2(i, 42) - 0.5) * 0.66;
    const r = 0.085 + 0.055 * hash2(i, 43);
    const color = i % 5 === 1 ? GOLD : i % 3 === 0 ? 0x6a5f6c : ORE;
    const y = 0.44 + (0.12 - Math.abs(x) * 0.25) * hash2(i, 44);
    wagon.push(part(ball(r, 6, 4), color, xf(x, y, z, i, i * 1.7, 0, 1.1, 0.85, 1)));
  }
  wagon.push(part(cyl(0, 0.05, 0.2, 5), CRYSTAL, xf(0.12, 0.6, -0.1, 0.3, 0, -0.4)));
  wagon.push(part(cyl(0, 0.04, 0.15, 5), CRYSTAL, xf(0.06, 0.58, -0.05, -0.2, 0.5, 0.3)));
  return {
    tunnel: shadeVertical(mergeParts(tunnel), 0, 0.6, 0.66),
    tunnelLamp: part(ball(0.062, 12, 8), 0xffffff, xf(0, 0.74, 0.6)),
    rails: mergeParts(rails),
    wagon: shadeVertical(mergeParts(wagon), 0.02, 0.5, 0.66),
  };
}

function buildModels(): TrapModels {
  const STONE = 0x8a8696;
  const STONE_DARK = 0x5b5866;
  const DIRT = 0x3d2f26;
  const DRAGON = 0x3f9a5c;
  const DRAGON_DARK = 0x2a6440;
  const HORN = 0xf0d68a;
  const GOLD = 0xd9a53a;
  const STEEL = 0x8f96a4;
  const STEEL_DARK = 0x3f4551;
  const ORANGE = 0xf08a2c;
  const BLACK = 0x22252b;
  const CHROME = 0xc2c8d8;
  const HULL = 0x6c6f86;

  const soil: BufferGeometry[] = [part(rbox(0.8, 0.04, 0.82, 0.02), DIRT, xf(0, 0.02, 0))];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.3;
    const r = 0.38 + (i % 3) * 0.02;
    soil.push(
      part(
        rbox(0.07, 0.05, 0.06, 0.02),
        i % 2 ? STONE : STONE_DARK,
        xf(Math.cos(a) * r, 0.03, Math.sin(a) * r, 0, a, 0),
      ),
    );
  }
  const slab = mergeParts([
    part(rbox(0.32, 0.05, 0.62, 0.015), STONE, xf(0.16, 0.025, 0)),
    part(rbox(0.04, 0.012, 0.3, 0.004), STONE_DARK, xf(0.2, 0.052, -0.05)),
    part(rbox(0.12, 0.012, 0.04, 0.004), STONE_DARK, xf(0.2, 0.052, -0.12)),
  ]);

  // Splinters of crystal and plaster left around the star by the falls before.
  const shards: BufferGeometry[] = [];
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * TAU + hash2(i, 1) * 0.3;
    const r = 0.36 + hash2(i, 2) * 0.09;
    const size = 0.03 + hash2(i, 3) * 0.03;
    const color = i % 3 === 0 ? 0xd8a040 : i % 3 === 1 ? 0xcfe0ff : 0xe8e0ee;
    shards.push(
      part(cyl(0, size * 0.6, size * 1.6, 4), color, xf(Math.cos(a) * r, 0.018, Math.sin(a) * r, 1.4, a * 3, 0.4)),
    );
  }
  const chandelier = buildChandelier();

  const sandRim: BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    sandRim.push(
      part(
        rbox(0.09, 0.05, 0.07, 0.025),
        i % 3 ? 0xb8925a : 0x8c6a3c,
        xf(Math.cos(a) * 0.45, 0.02, Math.sin(a) * 0.45, 0, a, 0),
      ),
    );
  }

  const padLights: BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    padLights.push(
      part(ball(0.03, 8, 6), 0xffffff, xf(Math.cos(a) * 0.4, 0.02, Math.sin(a) * 0.4, 0, 0, 0, 1, 0.6, 1)),
    );
  }
  const saucer = mergeParts([
    part(
      lathe(
        [
          [0, -0.06],
          [0.18, -0.06],
          [0.36, 0],
          [0.3, 0.05],
          [0, 0.06],
        ],
        24,
      ),
      HULL,
    ),
    part(torus(0.34, 0.02, 6, 32), CHROME, xf(0, 0.005, 0, Math.PI / 2)),
    part(dome(0.14, 16, 6), 0x9fe2ff, xf(0, 0.05, 0)),
  ]);
  const saucerLights: BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    saucerLights.push(part(ball(0.025, 6, 4), 0xffffff, xf(Math.cos(a) * 0.26, -0.035, Math.sin(a) * 0.26)));
  }
  saucerLights.push(part(cyl(0.1, 0.1, 0.02, 16), 0xffffff, xf(0, -0.065, 0)));

  const dragon = [
    // A shield on the wall's face, rimmed in gold.
    part(rbox(0.6, 0.5, 0.03, 0.05), GOLD, xf(0, MOUTH_Y + 0.05, 0.47)),
    part(rbox(0.52, 0.42, 0.06, 0.04), DRAGON_DARK, xf(0, MOUTH_Y + 0.05, 0.49)),
    // Head, snout, jaw and brow.
    part(rbox(0.33, 0.27, 0.25, 0.08), DRAGON, xf(0, MOUTH_Y + 0.06, 0.62)),
    part(rbox(0.23, 0.15, 0.2, 0.05), DRAGON, xf(0, MOUTH_Y + 0.01, 0.77)),
    part(rbox(0.21, 0.06, 0.19, 0.02), DRAGON_DARK, xf(0, MOUTH_Y - 0.085, 0.75)),
    part(rbox(0.28, 0.05, 0.07, 0.02), DRAGON_DARK, xf(0, MOUTH_Y + 0.165, 0.7)),
    // Gold horns and frills.
    part(cyl(0, 0.045, 0.24, 6), HORN, xf(-0.12, MOUTH_Y + 0.24, 0.56, -0.75, 0, 0.35)),
    part(cyl(0, 0.045, 0.24, 6), HORN, xf(0.12, MOUTH_Y + 0.24, 0.56, -0.75, 0, -0.35)),
    part(cyl(0, 0.04, 0.14, 5), GOLD, xf(-0.2, MOUTH_Y + 0.04, 0.6, 0, 0, 1.2)),
    part(cyl(0, 0.04, 0.14, 5), GOLD, xf(0.2, MOUTH_Y + 0.04, 0.6, 0, 0, -1.2)),
    // Fangs and nostrils.
    part(cyl(0, 0.022, 0.06, 5), HORN, xf(-0.06, MOUTH_Y - 0.05, 0.85, Math.PI, 0, 0)),
    part(cyl(0, 0.022, 0.06, 5), HORN, xf(0.06, MOUTH_Y - 0.05, 0.85, Math.PI, 0, 0)),
    part(ball(0.022, 6, 4), BLACK, xf(-0.055, MOUTH_Y + 0.055, 0.87)),
    part(ball(0.022, 6, 4), BLACK, xf(0.055, MOUTH_Y + 0.055, 0.87)),
  ];
  const dragonEyes = mergeParts([
    part(ball(0.036, 8, 6), 0xffffff, xf(-0.095, MOUTH_Y + 0.11, 0.735, 0, 0, 0, 1, 0.7, 1)),
    part(ball(0.036, 8, 6), 0xffffff, xf(0.095, MOUTH_Y + 0.11, 0.735, 0, 0, 0, 1, 0.7, 1)),
    part(rbox(0.14, 0.03, 0.02, 0.008), 0xffffff, xf(0, MOUTH_Y - 0.045, 0.86)),
  ]);

  const turret = [
    part(rbox(0.5, 0.42, 0.07, 0.04), STEEL_DARK, xf(0, MOUTH_Y + 0.02, 0.49)),
    part(rbox(0.3, 0.24, 0.21, 0.05), STEEL, xf(0, MOUTH_Y, 0.61)),
    part(cyl(0.05, 0.065, 0.17, 12), BLACK, xf(0, MOUTH_Y, 0.77, Math.PI / 2, 0, 0)),
    part(torus(0.055, 0.012, 6, 14), STEEL, xf(0, MOUTH_Y, 0.845)),
  ];
  for (let i = 0; i < 5; i++) {
    turret.push(
      part(
        rbox(0.08, 0.045, 0.015, 0.005),
        i % 2 ? BLACK : ORANGE,
        xf(-0.17 + i * 0.085, MOUTH_Y - 0.15, 0.53, 0, 0, 0.5),
      ),
    );
  }
  const turretLens = mergeParts([
    part(cyl(0.038, 0.038, 0.02, 12), 0xffffff, xf(0, MOUTH_Y, 0.858, Math.PI / 2, 0, 0)),
    part(rbox(0.07, 0.025, 0.02, 0.008), 0xffffff, xf(0.06, MOUTH_Y + 0.115, 0.62)),
  ]);

  // The rocket launcher: three paper tubes on a little shelf, strapped to a board on the wall.
  const TUBE = 0xd8303a;
  const PAPER = 0xf4ecd8;
  const WOOD = 0x8a5a34;
  const WOOD_DARK = 0x5a3a22;
  const tubeAt = (d: number): [number, number] => [MOUTH_Y + d * Math.sin(TUBE_TILT), 0.66 + d * Math.cos(TUBE_TILT)];
  const launcher = [
    part(rbox(0.46, 0.36, 0.04, 0.015), WOOD_DARK, xf(0, MOUTH_Y + 0.01, 0.49)),
    part(rbox(0.42, 0.035, 0.3, 0.01), WOOD, xf(0, MOUTH_Y - 0.08, 0.65)),
    part(rbox(0.03, 0.2, 0.03, 0.008), WOOD, xf(-0.17, MOUTH_Y - 0.17, 0.58, -0.7, 0, 0)),
    part(rbox(0.03, 0.2, 0.03, 0.008), WOOD, xf(0.17, MOUTH_Y - 0.17, 0.58, -0.7, 0, 0)),
    part(rbox(0.4, 0.025, 0.045, 0.008), BLACK, xf(0, MOUTH_Y + 0.075, 0.62)),
  ];
  const mouths: BufferGeometry[] = [];
  for (const tx of [-0.12, 0, 0.12]) {
    const [ty, tz] = tubeAt(0);
    launcher.push(part(cyl(0.055, 0.055, 0.32, 10), TUBE, xf(tx, ty, tz, Math.PI / 2 - TUBE_TILT, 0, 0)));
    const [by, bz] = tubeAt(0.02);
    launcher.push(part(cyl(0.057, 0.057, 0.05, 10), PAPER, xf(tx, by, bz, Math.PI / 2 - TUBE_TILT, 0, 0)));
    const [ry, rz] = tubeAt(0.15);
    launcher.push(part(torus(0.05, 0.012, 5, 12), GOLD, xf(tx, ry, rz, -TUBE_TILT, 0, 0)));
    const [my, mz] = tubeAt(0.152);
    mouths.push(part(cyl(0.043, 0.043, 0.012, 10), 0xffffff, xf(tx, my, mz, Math.PI / 2 - TUBE_TILT, 0, 0)));
  }
  for (let i = 0; i < FUSE_PATH.length - 1; i++) launcher.push(rod(FUSE_PATH[i]!, FUSE_PATH[i + 1]!, 0.009, 0x2a2220));
  const rocket = mergeParts([
    part(cyl(0.036, 0.036, 0.2, 8), TUBE, xf(0, 0, -0.1, Math.PI / 2, 0, 0)),
    part(cyl(0.038, 0.038, 0.04, 8), PAPER, xf(0, 0, -0.07, Math.PI / 2, 0, 0)),
    part(cyl(0, 0.042, 0.08, 8), GOLD, xf(0, 0, 0.04, Math.PI / 2, 0, 0)),
    part(cyl(0.007, 0.007, 0.3, 4), WOOD, xf(0.03, 0, -0.33, Math.PI / 2, 0, 0)),
  ]);

  const cone = (): BufferGeometry =>
    new CylinderGeometry(0.38, 0.1, 1, 16, 6, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const jet = fireAlongZ(cone());
  const jetCore = fadeAlongZ(cone(), 1, 0.1);
  const column = new CylinderGeometry(0.13, 0.42, 1, 24, 1, true).translate(0, 0.5, 0);

  return {
    soil: shadeVertical(mergeParts(soil), 0, 0.06, 0.7),
    slab,
    gap: rbox(0.6, 0.01, 0.6, 0.004),
    hands: buildHands(),
    rosette: new CircleGeometry(0.44, 36).rotateX(-Math.PI / 2),
    shards: mergeParts(shards),
    chandelier: shadeVertical(chandelier.solid, 0, 0.5, 0.7),
    chandelierLights: chandelier.lights,
    sandDisc: new CircleGeometry(0.44, 36).rotateX(-Math.PI / 2),
    sandRim: mergeParts(sandRim),
    padDisc: new CircleGeometry(0.44, 36).rotateX(-Math.PI / 2),
    padLights: mergeParts(padLights),
    saucer: shadeVertical(saucer, -0.06, 0.1, 0.55),
    saucerLights: mergeParts(saucerLights),
    column,
    ring: torus(0.3, 0.018, 6, 32).rotateX(Math.PI / 2),
    launcher: shadeVertical(mergeParts(launcher), MOUTH_Y - 0.28, MOUTH_Y + 0.15, 0.6),
    launcherMouths: mergeParts(mouths),
    fuseSpark: ball(0.03, 8, 6),
    rocket,
    rocketFlame: new CylinderGeometry(0.05, 0, 0.22, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.31),
    trail: glitterAlongZ(new CylinderGeometry(0.3, 0.12, 1, 14, 4, true).rotateX(Math.PI / 2).translate(0, 0, 0.5)),
    dragon: shadeVertical(mergeParts(dragon), MOUTH_Y - 0.2, MOUTH_Y + 0.25, 0.6),
    dragonEyes,
    jet,
    jetCore,
    ...buildAvalanche(),
    ...buildCart(),
    ...buildKnight(),
    turret: shadeVertical(mergeParts(turret), MOUTH_Y - 0.17, MOUTH_Y + 0.17, 0.65),
    turretLens,
    ray: new BoxGeometry(1, 1, 1).translate(0, 0, 0.5),
    hazard: new PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2),
  };
}

// ───────────────────────────── the view ─────────────────────────────

interface TrapActor {
  readonly kind: TrapKind;
  readonly cx: number;
  readonly cy: number;
  readonly dir: Dir;
  readonly root: Group;
  stage: TrapStage;
  /** 0..1 through the current stage, from the sim's timer. */
  progress: number;
  cells: CellPos[];
  /** Glowing parts (eyes, lens, lights): their own material, so that each trap glows on its own beat. */
  readonly glow: MeshBasicMaterial;
  /** The lethal effect (fire jet, laser, beam column): its own material. */
  readonly strike: MeshBasicMaterial | null;
  /** The jet of fire's bright core (additive). */
  readonly strikeCore: MeshBasicMaterial | null;
  readonly meshes: Record<string, Mesh>;
  /** Visual state, eased: how far the hands are up, the saucer down, the pit open... */
  rise: number;
  spin: number;
  emitIn: number;
  /**
   * Rocket, chandelier and avalanche: seconds since it struck (0 when it is not striking); lance: how
   * far the last thrust went.
   */
  clock: number;
  seed: number;
  /** Avalanche and carts: the cells the last one covered. */
  covered: number;
}

/** The parts of the traps that throw a shadow. */
const SHADOW_CASTERS = [
  'dragon',
  'turret',
  'launcher',
  'rocket',
  'saucer',
  'chandelier',
  'hands',
  'slabL',
  'slabR',
  'fence',
  'drift',
  'heaps',
  'tunnel',
  'wagons',
  'knight',
  'shaft',
  'point',
] as const;

export interface TrapProbe {
  kind: TrapKind;
  cx: number;
  cy: number;
  stage: TrapStage;
  cells: number;
  /** 0..1: how far its striking effect is out (hands up, saucer down, pit open, jet or laser on). */
  rise: number;
  /** Is the lethal effect drawn right now? */
  striking: boolean;
}

export class TrapsView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly models = buildModels();
  private readonly solid = new MeshPhongMaterial({ vertexColors: true, shininess: 18, specular: 0x2c2a34 });
  private readonly snow = new MeshPhongMaterial({
    vertexColors: true,
    shininess: 20,
    specular: 0x3c4c62,
    emissive: new Color(0.015, 0.025, 0.05),
  });
  private readonly steel = new MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x8a90a8 });
  private readonly hazardTexture = paintHazard(128);
  private readonly strikeTexture = paintStrikeFrame(128);
  private readonly sandTexture = paintQuicksand(256);
  private readonly pitTexture = paintPit(128);
  private readonly padTexture = paintPad(256);
  private readonly rosetteTexture = paintRosette(256);
  private readonly flameTexture = paintFlame(64, 128, 0.25);
  private readonly flameBodyTexture = paintFlame(64, 128, 0.62);
  private readonly columnTexture = paintColumn(16, 128);
  private readonly glitterTexture = paintGlitter(64, 128);
  /** The burning end of a fuse and the exhaust of a rocket: hot gold, additive. */
  private readonly sparkMaterial = new MeshBasicMaterial({
    color: new Color(2.4, 1.6, 0.6),
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  private readonly sandMaterial = new MeshPhongMaterial({ map: this.sandTexture, shininess: 4 });
  private readonly padMaterial = new MeshPhongMaterial({ map: this.padTexture, shininess: 50, specular: 0x8088a0 });
  private readonly rosetteMaterial = new MeshPhongMaterial({
    map: this.rosetteTexture,
    shininess: 60,
    specular: 0x5a5068,
  });
  private readonly pitMaterial = new MeshBasicMaterial({
    map: this.pitTexture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  private readonly hazardMaterial = new MeshBasicMaterial({
    map: this.hazardTexture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  private readonly strikeFrameMaterial = new MeshBasicMaterial({
    map: this.strikeTexture,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  private readonly laserCoreMaterial = new MeshBasicMaterial({
    color: new Color(2.4, 1.1, 1.1),
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  private readonly ringMaterial = new MeshBasicMaterial({
    color: new Color(0.6, 2, 2.2),
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  /** Hazard stripes on the cells of traps in their warning, glowing borders on those of traps striking. */
  private hazard: InstancedMesh | null = null;
  private strikeFrames: InstancedMesh | null = null;
  private capacity = 0;
  private actors: TrapActor[] = [];
  private shadows = false;
  private time = 0;
  /** Reduced motion: frames ramp up without blinking, nothing shakes. */
  calm = false;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
  }

  setShadows(enabled: boolean): void {
    this.shadows = enabled;
    for (const actor of this.actors) this.applyShadows(actor);
  }

  private applyShadows(actor: TrapActor): void {
    for (const name of SHADOW_CASTERS) {
      const mesh = actor.meshes[name];
      if (mesh) mesh.castShadow = this.shadows;
    }
  }

  // ───────────────────────────── rounds ─────────────────────────────

  startRound(state: GameState, arena: ArenaView): void {
    this.clearActors();
    this.time = 0;
    const traps = state.adventure?.traps ?? [];
    const size = state.cols * state.rows;
    if (traps.length > 0 && size > this.capacity) {
      this.disposeHazard();
      this.capacity = size;
      this.hazard = this.createFrames(this.hazardMaterial, size);
      this.strikeFrames = this.createFrames(this.strikeFrameMaterial, size);
    }
    for (const mesh of [this.hazard, this.strikeFrames]) {
      if (!mesh) continue;
      mesh.count = 0;
      mesh.visible = false;
    }
    traps.forEach((trap) => {
      const longest = Math.max(state.cols, state.rows);
      const actor = this.build(trap.kind, trap.cx, trap.cy, trap.dir, arena, longest, railLength(state, trap));
      actor.stage = trap.stage;
      actor.cells = trap.cells.map(({ cx, cy }) => ({ cx, cy }));
      actor.progress = progressOf(trap.kind, trap.stage, trap.timer);
      actor.rise = trap.stage === 'active' ? 1 : 0;
      // A rocket already striking has already flown.
      actor.clock = trap.stage === 'active' ? 1 : 0;
      this.actors.push(actor);
    });
  }

  private createFrames(material: Material, size: number): InstancedMesh {
    const mesh = new InstancedMesh(this.models.hazard, material, size);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    // Coloured now, so that the shader with per-instance colours is the one compiled up front.
    mesh.setColorAt(0, _color.setRGB(0, 0, 0));
    this.scene.add(mesh);
    return mesh;
  }

  /** `longest`: the cells of the longest line a trap can strike on this map; `rails`: the cells of the line of this one, up to a wall. */
  private build(
    kind: TrapKind,
    cx: number,
    cy: number,
    dir: Dir,
    arena: ArenaView,
    longest: number,
    rails: number,
  ): TrapActor {
    const m = this.models;
    const root = new Group();
    const line = LINE_TRAPS.includes(kind);
    root.position.set(arena.cellX(cx), 0, arena.cellZ(cy));
    root.rotation.y = line ? FACING_YAW[dir]! : Math.floor(hash2(cx, cy) * 4) * (Math.PI / 2);
    const glow = new MeshBasicMaterial({ color: new Color() });
    let strike: MeshBasicMaterial | null = null;
    let strikeCore: MeshBasicMaterial | null = null;
    const meshes: Record<string, Mesh> = {};
    const add = (name: string, geometry: BufferGeometry, material: Material, parent: Object3D = root): Mesh => {
      const mesh = new Mesh(geometry, material);
      mesh.receiveShadow = true;
      parent.add(mesh);
      meshes[name] = mesh;
      return mesh;
    };
    switch (kind) {
      case 'hands': {
        add('soil', m.soil, this.solid);
        const left = new Group();
        left.position.set(-0.33, 0.035, 0);
        root.add(left);
        add('slabL', m.slab, this.solid, left);
        const right = new Group();
        right.position.set(0.33, 0.035, 0);
        right.rotation.y = Math.PI;
        root.add(right);
        add('slabR', m.slab, this.solid, right);
        // The grave's light, through the gap between the halves of the slab.
        add('gap', m.gap, glow).position.y = 0.04;
        const hands = add('hands', m.hands, this.solid);
        hands.scale.setScalar(HANDS_SCALE);
        hands.position.y = HANDS_LOW;
        hands.visible = false;
        break;
      }
      case 'chandelier': {
        add('rosette', m.rosette, this.rosetteMaterial).position.y = 0.008;
        add('shards', m.shards, this.solid);
        const chandelier = add('chandelier', m.chandelier, this.solid);
        chandelier.position.y = CHANDELIER_HIGH;
        chandelier.visible = false;
        add('chandelierLights', m.chandelierLights, glow, chandelier);
        break;
      }
      case 'sand': {
        add('disc', m.sandDisc, this.sandMaterial).position.y = 0.008;
        add('rim', m.sandRim, this.solid);
        const pit = add('pit', m.sandDisc, this.pitMaterial);
        pit.position.y = 0.014;
        pit.scale.setScalar(0.001);
        pit.renderOrder = 2;
        break;
      }
      case 'beam': {
        add('pad', m.padDisc, this.padMaterial).position.y = 0.008;
        add('padLights', m.padLights, glow);
        strike = new MeshBasicMaterial({
          map: this.columnTexture,
          color: new Color(),
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
          side: DoubleSide,
        });
        const column = add('column', m.column, strike);
        column.visible = false;
        column.renderOrder = 5;
        for (const name of ['ring0', 'ring1']) {
          const ring = add(name, m.ring, this.ringMaterial);
          ring.visible = false;
          ring.renderOrder = 6;
        }
        const saucer = add('saucer', m.saucer, this.solid);
        saucer.position.y = SAUCER_HIGH;
        saucer.visible = false;
        add('saucerLights', m.saucerLights, glow, saucer);
        break;
      }
      case 'rocket': {
        add('launcher', m.launcher, this.solid);
        add('mouths', m.launcherMouths, glow);
        add('fuse', m.fuseSpark, this.sparkMaterial).visible = false;
        // The trail: glitter running down the line (additive), a hot core where the rocket passed.
        strike = new MeshBasicMaterial({
          map: this.glitterTexture,
          color: new Color(),
          vertexColors: true,
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
          side: DoubleSide,
        });
        strikeCore = new MeshBasicMaterial({
          color: new Color(),
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
        });
        const trail = add('trail', m.trail, strike);
        trail.visible = false;
        trail.renderOrder = 5;
        const core = add('trailCore', m.ray, strikeCore);
        core.visible = false;
        core.renderOrder = 6;
        const rocket = add('rocket', m.rocket, this.solid);
        rocket.visible = false;
        add('rocketFlame', m.rocketFlame, this.sparkMaterial, rocket).renderOrder = 6;
        break;
      }
      case 'fire': {
        add('dragon', m.dragon, this.solid);
        add('eyes', m.dragonEyes, glow);
        // The body of the jet is alpha blended (it stays orange on a bright floor), its core additive.
        strike = new MeshBasicMaterial({
          alphaMap: this.flameBodyTexture,
          color: new Color(),
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
        });
        strikeCore = new MeshBasicMaterial({
          map: this.flameTexture,
          color: new Color(),
          vertexColors: true,
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
          side: DoubleSide,
        });
        const outer = add('jet', m.jet, strike);
        outer.visible = false;
        outer.renderOrder = 5;
        const inner = add('jetCore', m.jetCore, strikeCore);
        inner.visible = false;
        inner.renderOrder = 6;
        break;
      }
      case 'avalanche': {
        add('fence', m.fence, this.solid);
        add('drift', m.drift, this.snow).position.set(0, MOUTH_Y, 0.5);
        // The avalanche: a heap of snow for every cell it covers.
        const heaps = new InstancedMesh(m.heap, this.snow, longest);
        heaps.instanceMatrix.setUsage(DynamicDrawUsage);
        heaps.frustumCulled = false;
        heaps.receiveShadow = true;
        heaps.visible = false;
        root.add(heaps);
        meshes.heaps = heaps;
        break;
      }
      case 'cart': {
        add('tunnel', m.tunnel, this.solid);
        add('signal', m.tunnelLamp, glow);
        const line = (name: string, geometry: BufferGeometry, material: Material, count: number): InstancedMesh => {
          const mesh = new InstancedMesh(geometry, material, count);
          mesh.frustumCulled = false;
          mesh.receiveShadow = true;
          root.add(mesh);
          meshes[name] = mesh;
          return mesh;
        };
        const track = line('rails', m.rails, this.steel, Math.max(1, rails));
        for (let i = 0; i < rails; i++) track.setMatrixAt(i, _matrix.makeTranslation(0, 0, i + 1));
        track.count = rails;
        // The train: a cart for every cell of the line, and the one still in the mouth of the tunnel.
        const wagons = line('wagons', m.wagon, this.solid, longest + 1);
        wagons.instanceMatrix.setUsage(DynamicDrawUsage);
        wagons.visible = false;
        break;
      }
      case 'lance': {
        add('knight', m.knight, this.steel);
        add('visor', m.visor, glow);
        add('shaft', m.lanceShaft, this.solid).position.set(0, MOUTH_Y, LANCE_BASE);
        add('point', m.lancePoint, this.steel).position.set(0, MOUTH_Y, LANCE_TIP - LANCE_POINT);
        break;
      }
      case 'laser': {
        add('turret', m.turret, this.solid);
        add('lens', m.turretLens, glow);
        strike = new MeshBasicMaterial({
          color: new Color(),
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
        });
        const ray = add('ray', m.ray, strike);
        ray.visible = false;
        ray.renderOrder = 5;
        const core = add('rayCore', m.ray, this.laserCoreMaterial);
        core.visible = false;
        core.renderOrder = 6;
        break;
      }
    }
    this.scene.add(root);
    const actor: TrapActor = {
      kind,
      cx,
      cy,
      dir,
      root,
      stage: 'idle',
      progress: 0,
      cells: [],
      glow,
      strike,
      strikeCore,
      meshes,
      rise: 0,
      spin: 0,
      emitIn: 0,
      clock: 0,
      seed: hash2(cx * 3 + 1, cy * 7 + 2) * 10,
      covered: 0,
    };
    this.applyShadows(actor);
    return actor;
  }

  private clearActors(): void {
    for (const actor of this.actors) {
      this.scene.remove(actor.root);
      actor.glow.dispose();
      actor.strike?.dispose();
      actor.strikeCore?.dispose();
      for (const mesh of Object.values(actor.meshes)) if (mesh instanceof InstancedMesh) mesh.dispose();
    }
    this.actors = [];
  }

  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView): void {
    const traps = state.adventure?.traps;
    if (!traps) return;
    traps.forEach((trap, i) => {
      const actor = this.actors[i];
      if (!actor) return;
      if (trap.stage !== actor.stage || trap.cells.length !== actor.cells.length) {
        actor.cells = trap.cells.map(({ cx, cy }) => ({ cx, cy }));
      }
      actor.stage = trap.stage;
      actor.progress = progressOf(trap.kind, trap.stage, trap.timer);
    });
    for (const event of events) {
      if (event.type === 'trapWarning') this.onWarning(this.actors[event.trap], arena);
      else if (event.type === 'trapStruck') this.onStrike(this.actors[event.trap], arena);
      else if (event.type === 'playerDied' && event.cause === 'trap') this.onVictim(event.x, event.y, arena);
    }
  }

  private onWarning(actor: TrapActor | undefined, arena: ArenaView): void {
    if (!actor) return;
    const x = arena.cellX(actor.cx);
    const z = arena.cellZ(actor.cy);
    switch (actor.kind) {
      case 'hands':
        this.effects.trapDust(x, z, SOIL, 4);
        break;
      case 'chandelier':
        // A little plaster comes down first.
        this.effects.trapDust(x, z, PLASTER, 3);
        break;
      case 'sand':
        this.effects.trapDust(x, z, SAND, 4, 0.8);
        break;
      case 'rocket': {
        // The fuse is lit: a spit of sparks and a puff at its loose end.
        const [fx, fy, fz] = this.local(actor, fusePoint(1, _pos), arena);
        this.effects.trapSparks(fx, fy, fz, ROCKET_GLOW, 4, 0.9);
        this.effects.smoke.emit(WISP, fx, fy, fz, 0, 0.4, 0, SMOKE_WISP, 1.4);
        break;
      }
      case 'fire': {
        const [mx, mz] = this.mouth(actor, arena);
        this.effects.trapSparks(mx, MOUTH_Y, mz, FIRE_GLOW, 4, 0.8);
        break;
      }
      case 'avalanche': {
        // The first crumbs come off the drift.
        const [mx, mz] = this.mouth(actor, arena);
        this.effects.trapDust(mx, mz, POWDER, 4);
        break;
      }
      case 'cart': {
        // The rails start to ring and the first dust comes out of the tunnel.
        const [mx, mz] = this.mouth(actor, arena);
        this.effects.trapDust(mx, mz, COAL_DUST, 4);
        break;
      }
      case 'lance': {
        // Iron grates on iron as it couches the lance.
        const [mx, mz] = this.mouth(actor, arena);
        this.effects.trapSparks(mx, MOUTH_Y, mz, STEEL_SPARK, 4, 0.7);
        break;
      }
      case 'laser': {
        const [mx, mz] = this.mouth(actor, arena);
        this.effects.trapSparks(mx, MOUTH_Y, mz, LASER_GLOW, 3, 0.6);
        break;
      }
      case 'beam':
        break;
    }
  }

  private onStrike(actor: TrapActor | undefined, arena: ArenaView): void {
    if (!actor) return;
    const x = arena.cellX(actor.cx);
    const z = arena.cellZ(actor.cy);
    switch (actor.kind) {
      case 'hands':
        this.effects.trapDust(x, z, SOIL, 10);
        if (!this.calm) this.effects.shake(0.05);
        break;
      case 'sand':
        this.effects.trapDust(x, z, SAND, 12, 0.9);
        break;
      case 'chandelier':
        // The crash comes when it reaches the floor (updateChandelier).
        break;
      case 'beam':
        this.effects.lights.flash(x, 1, z, BEAM_GLOW, 6, 0.3);
        break;
      case 'rocket': {
        const [mx, mz] = this.mouth(actor, arena);
        this.effects.lights.flash(mx, MOUTH_Y + 0.3, mz, ROCKET_GLOW, this.calm ? 3.5 : 7, 0.3);
        this.effects.trapSparks(mx, MOUTH_Y + 0.03, mz, ROCKET_GLOW, 6, 1.2);
        this.effects.smoke.emit(WISP, mx, MOUTH_Y + 0.05, mz, 0, 0.5, 0, SMOKE_WISP, 2);
        if (!this.calm) this.effects.shake(0.04);
        break;
      }
      case 'fire': {
        const [mx, mz] = this.mouth(actor, arena);
        this.effects.lights.flash(mx, MOUTH_Y + 0.3, mz, FIRE_GLOW, 9, 0.35);
        if (!this.calm) this.effects.shake(0.06);
        break;
      }
      case 'avalanche': {
        const [mx, mz] = this.mouth(actor, arena);
        this.effects.trapDust(mx, mz, POWDER, 9);
        if (!this.calm) this.effects.shake(0.1);
        break;
      }
      case 'cart': {
        const [mx, mz] = this.mouth(actor, arena);
        this.effects.trapDust(mx, mz, COAL_DUST, 10);
        this.effects.trapSparks(mx, 0.12, mz, RAIL_SPARK, 8, 1.8);
        this.effects.lights.flash(mx, 0.7, mz, RAIL_SPARK, this.calm ? 3 : 6, 0.25);
        if (!this.calm) this.effects.shake(0.1);
        break;
      }
      case 'lance':
        // The clash comes when the point reaches the end of the line (updateLance).
        if (!this.calm) this.effects.shake(0.05);
        break;
      case 'laser': {
        const [mx, mz] = this.mouth(actor, arena);
        this.effects.lights.flash(mx, MOUTH_Y + 0.3, mz, LASER_GLOW, 6, 0.25);
        break;
      }
    }
  }

  /** A player taken by a trap: the trap's own touch on top of the usual burst. */
  private onVictim(px: number, py: number, arena: ArenaView): void {
    const cx = Math.round(px);
    const cy = Math.round(py);
    const actor = this.actors.find((a) => a.cells.some((c) => c.cx === cx && c.cy === cy));
    if (!actor) return;
    const x = arena.cellX(px);
    const z = arena.cellZ(py);
    switch (actor.kind) {
      case 'hands':
        this.effects.trapDust(x, z, SOIL, 12);
        break;
      case 'chandelier':
        this.effects.trapDust(x, z, PLASTER, 10);
        this.effects.trapSparks(x, 0.4, z, CRYSTAL_GLOW, 12, 2);
        break;
      case 'sand':
        this.effects.trapDust(x, z, SAND, 16, 0.9);
        break;
      case 'beam':
        this.effects.warp(x, z, false);
        break;
      case 'rocket':
        for (const color of STAR_COLORS) this.effects.trapSparks(x, 0.4, z, color, 3, 2);
        break;
      case 'fire':
        this.effects.trapSparks(x, 0.4, z, FIRE_GLOW, 14, 2);
        break;
      case 'avalanche':
        this.effects.trapDust(x, z, POWDER, 16);
        this.effects.trapSparks(x, 0.4, z, FROST_SPARK, 12, 2);
        break;
      case 'cart':
        this.effects.trapDust(x, z, COAL_DUST, 12);
        this.effects.trapSparks(x, 0.4, z, GOLD_SPARK, 14, 2.2);
        break;
      case 'lance':
        this.effects.trapSparks(x, MOUTH_Y, z, STEEL_SPARK, 10, 2.2);
        this.effects.trapSparks(x, MOUTH_Y, z, VISOR_GLOW, 8, 1.8);
        break;
      case 'laser':
        this.effects.laserHit(x, MOUTH_Y, z, true);
        break;
    }
  }

  /** World position of a line trap's mouth. */
  private mouth(actor: TrapActor, arena: ArenaView): [number, number] {
    const tip =
      actor.kind === 'fire'
        ? DRAGON_TIP
        : actor.kind === 'rocket'
          ? LAUNCHER_TIP
          : actor.kind === 'avalanche'
            ? DRIFT_TIP
            : actor.kind === 'cart'
              ? TUNNEL_TIP
              : actor.kind === 'lance'
                ? LANCE_TIP
                : TURRET_TIP;
    return [arena.cellX(actor.cx) + DIR_DX[actor.dir]! * tip, arena.cellZ(actor.cy) + DIR_DY[actor.dir]! * tip];
  }

  /** World position of a point given in a line trap's own frame (it faces +Z). */
  private local(actor: TrapActor, p: Vector3, arena: ArenaView): [number, number, number] {
    const yaw = FACING_YAW[actor.dir]!;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return [arena.cellX(actor.cx) + p.x * c + p.z * s, p.y, arena.cellZ(actor.cy) - p.x * s + p.z * c];
  }

  /** Shows every hidden part for a moment, so that its shader gets compiled; returns the undo. */
  prepare(): () => void {
    const hidden: { visible: boolean }[] = [];
    for (const actor of this.actors) {
      for (const mesh of Object.values(actor.meshes)) if (!mesh.visible) hidden.push(mesh);
    }
    for (const mesh of [this.hazard, this.strikeFrames]) if (mesh && !mesh.visible) hidden.push(mesh);
    for (const object of hidden) object.visible = true;
    return () => {
      for (const object of hidden) object.visible = false;
    };
  }

  probe(): TrapProbe[] {
    return this.actors.map((actor) => ({
      kind: actor.kind,
      cx: actor.cx,
      cy: actor.cy,
      stage: actor.stage,
      cells: actor.cells.length,
      rise: actor.rise,
      striking: this.striking(actor),
    }));
  }

  private striking(actor: TrapActor): boolean {
    const m = actor.meshes;
    switch (actor.kind) {
      case 'hands':
        return actor.rise > 0.5;
      case 'chandelier':
        return actor.rise > 0.9;
      case 'sand':
        return actor.rise > 0.5;
      case 'beam':
        return m.ring0?.visible === true;
      case 'rocket':
        return m.trail?.visible === true;
      case 'fire':
        return m.jet?.visible === true;
      case 'avalanche':
        return m.heaps?.visible === true && actor.stage === 'active';
      case 'cart':
        return m.wagons?.visible === true && actor.stage === 'active';
      case 'lance':
        return actor.rise > 0.9;
      case 'laser':
        return m.rayCore?.visible === true;
    }
  }

  // ───────────────────────────── frames ─────────────────────────────

  update(dt: number, arena: ArenaView): void {
    this.time += dt;
    const time = this.time;
    this.flameTexture.offset.y = -time * 2.2;
    this.flameBodyTexture.offset.y = -time * 1.7;
    this.columnTexture.offset.y = -time * 0.8;
    this.glitterTexture.offset.y = -time * 1.4;
    for (const actor of this.actors) {
      switch (actor.kind) {
        case 'hands':
          this.updateHands(actor, dt, time, arena);
          break;
        case 'chandelier':
          this.updateChandelier(actor, dt, time, arena);
          break;
        case 'sand':
          this.updateSand(actor, dt, time, arena);
          break;
        case 'beam':
          this.updateBeam(actor, dt, time, arena);
          break;
        case 'rocket':
          this.updateRocket(actor, dt, time, arena);
          break;
        case 'fire':
          this.updateFire(actor, dt, time, arena);
          break;
        case 'avalanche':
          this.updateAvalanche(actor, dt, time, arena);
          break;
        case 'cart':
          this.updateCart(actor, dt, time, arena);
          break;
        case 'lance':
          this.updateLance(actor, dt, time, arena);
          break;
        case 'laser':
          this.updateLaser(actor, dt, time, arena);
          break;
      }
    }
    this.updateHazard(time, arena);
  }

  /** How bright a trap's hazard stripes (warning) or strike border (active) are right now (0 = none). */
  private hazardLevel(actor: TrapActor, time: number): number {
    if (actor.stage === 'idle') return 0;
    if (actor.stage === 'active') return 1.3 + (this.calm ? 0 : 0.25 * Math.sin(time * 34 + actor.seed));
    const p = actor.progress;
    const blink = this.calm ? 1 : 0.55 + 0.45 * Math.sin(time * (9 + 16 * p) + actor.seed);
    return (0.45 + 0.85 * p) * blink;
  }

  private updateHazard(time: number, arena: ArenaView): void {
    const warnings = this.hazard;
    const strikes = this.strikeFrames;
    if (!warnings || !strikes) return;
    let warned = 0;
    let struck = 0;
    for (const actor of this.actors) {
      const level = this.hazardLevel(actor, time);
      if (level <= 0) continue;
      const active = actor.stage === 'active';
      const mesh = active ? strikes : warnings;
      _color.copy(HAZARD[actor.kind]).multiplyScalar(level);
      const y = HAZARD_Y[actor.kind];
      const pulse = !active && !this.calm ? 1 + 0.03 * Math.sin(time * 12) : 1;
      for (const { cx, cy } of actor.cells) {
        const index = active ? struck : warned;
        if (index >= this.capacity) break;
        _quat.identity();
        _matrix.compose(_pos.set(arena.cellX(cx), y, arena.cellZ(cy)), _quat, _scale.set(pulse, 1, pulse));
        mesh.setMatrixAt(index, _matrix);
        mesh.setColorAt(index, _color);
        if (active) struck += 1;
        else warned += 1;
      }
    }
    for (const [mesh, count] of [
      [warnings, warned],
      [strikes, struck],
    ] as const) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateHands(actor: TrapActor, dt: number, time: number, arena: ArenaView): void {
    const { slabL, slabR, hands, gap } = actor.meshes;
    if (!slabL || !slabR || !hands || !gap) return;
    const warning = actor.stage === 'warning';
    const active = actor.stage === 'active';
    // Up fast, down slow.
    actor.rise = active ? Math.min(1, actor.rise + dt / 0.12) : Math.max(0, actor.rise - dt / 0.35);
    const up = active ? easeOutBack(actor.rise) : actor.rise;
    hands.visible = actor.rise > 0.001;
    hands.position.y = HANDS_LOW + (HANDS_HIGH - HANDS_LOW) * up;
    // A sickly light leaks from the grave as it is about to open.
    const flicker = this.calm ? 1 : 0.8 + 0.2 * Math.sin(time * 23 + actor.seed);
    const light = active ? 0.95 * flicker : warning ? (0.25 + 1.4 * actor.progress) * flicker : 0.08;
    actor.glow.color.copy(HAZARD.hands).multiplyScalar(light);
    hands.rotation.set(
      0,
      active && !this.calm ? Math.sin(time * 9 + actor.seed) * 0.12 : 0,
      active && !this.calm ? Math.sin(time * 13 + actor.seed) * 0.06 : 0,
    );
    // The slab trembles in the warning and flies open when the hands come up.
    const tremble = warning && !this.calm ? Math.sin(time * 48 + actor.seed) * 0.03 * actor.progress : 0;
    const open = Math.min(1, actor.rise * 1.6) * 1.15;
    slabL.parent!.rotation.z = open + tremble;
    slabR.parent!.rotation.z = open - tremble;
    actor.emitIn -= dt;
    if (warning && actor.emitIn <= 0) {
      actor.emitIn = 0.35 - 0.2 * actor.progress;
      this.effects.trapDust(arena.cellX(actor.cx), arena.cellZ(actor.cy), SOIL, 1.5);
    }
    if (actor.rise > 0.05) this.effects.blobs.add(actor.root.position.x, actor.root.position.z, 0.5 * actor.rise);
  }

  /**
   * It hangs out of sight; in the warning it slips down a little and sways, its
   * chain creaking and its shadow growing on the star; it drops like a stone,
   * lies there while it strikes, and is hauled up again.
   */
  private updateChandelier(actor: TrapActor, dt: number, time: number, arena: ArenaView): void {
    const { chandelier } = actor.meshes;
    if (!chandelier) return;
    const warning = actor.stage === 'warning';
    const active = actor.stage === 'active';
    const x = arena.cellX(actor.cx);
    const z = arena.cellZ(actor.cy);
    if (active) {
      actor.clock += dt;
      const fall = Math.min(1, actor.clock / CHANDELIER_FALL);
      const before = actor.rise;
      actor.rise = Math.max(actor.rise, CHANDELIER_LOOSE + (1 - CHANDELIER_LOOSE) * fall * fall);
      if (before < 1 && actor.rise >= 1) this.chandelierCrash(x, z);
    } else {
      actor.clock = 0;
      const target = warning ? CHANDELIER_LOOSE * easeOutCubic(actor.progress) : 0;
      actor.rise = damp(actor.rise, target, warning ? 9 : 2.6, dt);
    }
    const landed = actor.rise >= 1;
    chandelier.visible = actor.rise > 0.02;
    chandelier.position.y = CHANDELIER_HIGH * (1 - actor.rise) + 0.02;
    // It swings wider and wider as the chain gives; on the floor it lies a little askew.
    const swing =
      this.calm || active ? 0 : (warning ? 0.05 + 0.1 * actor.progress : 0.05) * Math.min(1, actor.rise * 5);
    chandelier.rotation.set(
      landed ? 0.05 : Math.sin(time * 5.2 + actor.seed) * swing,
      actor.seed,
      landed ? -0.07 : Math.cos(time * 4.1 + actor.seed) * swing,
    );
    const flicker = this.calm ? 1 : 0.85 + 0.15 * Math.sin(time * 19 + actor.seed) * Math.sin(time * 7.3);
    actor.glow.color.copy(CANDLE_GLOW).multiplyScalar((active ? 2.6 : 1.9) * flicker);
    actor.emitIn -= dt;
    if (warning && actor.emitIn <= 0) {
      actor.emitIn = 0.32 - 0.2 * actor.progress;
      this.effects.trapDust(x, z, PLASTER, 1);
    }
    // Its shadow grows on the star as it comes down.
    if (chandelier.visible) this.effects.blobs.add(x, z, 0.35 + 0.75 * actor.rise);
  }

  private chandelierCrash(x: number, z: number): void {
    this.effects.trapDust(x, z, PLASTER, 14);
    this.effects.trapSparks(x, 0.35, z, CRYSTAL_GLOW, 12, 2.2);
    this.effects.trapSparks(x, 0.3, z, CANDLE_GLOW, 6, 1.6);
    this.effects.lights.flash(x, 0.9, z, CANDLE_GLOW, this.calm ? 3 : 6, 0.3);
    if (!this.calm) this.effects.shake(0.09);
  }

  private updateSand(actor: TrapActor, dt: number, _time: number, arena: ArenaView): void {
    const { disc, pit } = actor.meshes;
    if (!disc || !pit) return;
    const warning = actor.stage === 'warning';
    const active = actor.stage === 'active';
    const speed = active ? 5.5 : warning ? 0.6 + 3 * actor.progress : 0.25;
    actor.spin += dt * speed * (this.calm ? 0.4 : 1);
    disc.rotation.y = -actor.spin;
    pit.rotation.y = -actor.spin * 1.3;
    const target = active ? 1 : warning ? 0.25 * actor.progress : 0;
    actor.rise = damp(actor.rise, target, active ? 12 : 4, dt);
    pit.scale.setScalar(Math.max(0.001, 0.15 + 0.85 * actor.rise));
    pit.visible = actor.rise > 0.01;
    actor.emitIn -= dt;
    if ((warning || active) && actor.emitIn <= 0) {
      actor.emitIn = active ? 0.06 : 0.3 - 0.2 * actor.progress;
      this.effects.trapDust(arena.cellX(actor.cx), arena.cellZ(actor.cy), SAND, active ? 2 : 1, 0.9);
    }
  }

  private updateBeam(actor: TrapActor, dt: number, time: number, arena: ArenaView): void {
    const { saucer, column, ring0, ring1 } = actor.meshes;
    if (!saucer || !column || !ring0 || !ring1) return;
    const warning = actor.stage === 'warning';
    const active = actor.stage === 'active';
    // The saucer comes down during the warning, hovers while it beams, then flies off.
    const target = active ? 1 : warning ? easeOutCubic(actor.progress) : 0;
    actor.rise = damp(actor.rise, target, warning || active ? 10 : 2.2, dt);
    const hover = this.calm ? 0 : Math.sin(time * 2.4 + actor.seed) * 0.05;
    const y = SAUCER_HIGH + (SAUCER_LOW - SAUCER_HIGH) * actor.rise + hover;
    saucer.visible = actor.rise > 0.02;
    saucer.position.y = y;
    saucer.rotation.y = time * (1 + 3 * actor.rise);
    // Lights: pad markers blinking faster as it comes, the saucer's belly glowing.
    const blink = this.calm ? 1 : 0.5 + 0.5 * Math.sin(time * (3 + 14 * actor.rise) + actor.seed);
    const level =
      actor.stage === 'idle' ? 0.35 + 0.25 * blink : 0.6 + 1.4 * blink * Math.max(actor.progress, active ? 1 : 0);
    actor.glow.color.copy(BEAM_GLOW).multiplyScalar(level * 1.6);
    // The column: a faint guide in the warning, the full beam while it strikes.
    const strike = actor.strike;
    const beam = active ? 1 : warning ? 0.15 * actor.progress : 0;
    column.visible = saucer.visible && beam > 0.01;
    if (column.visible && strike) {
      const height = Math.max(0.05, y - 0.06);
      const width = active ? 1 + (this.calm ? 0 : 0.05 * Math.sin(time * 25)) : 0.35 + 0.3 * actor.progress;
      column.scale.set(width, height, width);
      strike.color.copy(BEAM_GLOW).multiplyScalar(active ? 1.6 : beam * 1.8);
    }
    for (const [i, ring] of [ring0, ring1].entries()) {
      ring.visible = column.visible && active;
      if (!ring.visible) continue;
      const t = (time * 0.9 + i * 0.5) % 1;
      ring.position.y = t * (y - 0.1);
      ring.scale.setScalar(1.25 - 0.85 * t);
    }
    actor.emitIn -= dt;
    if (active && actor.emitIn <= 0) {
      actor.emitIn = 0.05;
      const x = arena.cellX(actor.cx);
      const z = arena.cellZ(actor.cy);
      this.effects.trapSparks(x, 0.1 + this.rng.next() * 0.4, z, BEAM_GLOW, 1, 3);
    }
    if (saucer.visible) this.effects.blobs.add(actor.root.position.x, actor.root.position.z, 0.3 + 0.5 * actor.rise);
  }

  private updateRocket(actor: TrapActor, dt: number, time: number, arena: ArenaView): void {
    const { trail, trailCore, rocket, fuse } = actor.meshes;
    const strike = actor.strike;
    const core = actor.strikeCore;
    if (!trail || !trailCore || !rocket || !fuse || !strike || !core) return;
    const warning = actor.stage === 'warning';
    const active = actor.stage === 'active';
    const before = actor.clock;
    actor.clock = active ? actor.clock + dt : 0;
    const length = Math.max(0, actor.cells.length + 0.5 - LAUNCHER_TIP + 0.05);
    const flight = clamp01(actor.clock / ROCKET_FLIGHT);
    const reach = length * easeOutCubic(flight);
    actor.rise = active ? easeOutCubic(flight) : 0;
    // The mouths of the tubes: dark at rest, hotter as the fuse burns down, bright as they fire.
    const blink = this.calm ? 1 : 0.6 + 0.4 * Math.sin(time * (6 + 20 * actor.progress) + actor.seed);
    const heat = active ? 2.4 - 1.2 * actor.progress : warning ? (0.3 + 1.6 * actor.progress) * blink : 0.12;
    actor.glow.color.copy(ROCKET_GLOW).multiplyScalar(heat);
    // The fuse burns from its loose end up to the tubes during the warning.
    fuse.visible = warning;
    if (warning) {
      fusePoint(1 - actor.progress, fuse.position);
      fuse.scale.setScalar(this.calm ? 1 : 0.75 + 0.5 * Math.abs(Math.sin(time * 37 + actor.seed)));
    }
    // The strike: the rocket streaks down the line, its trail of glitter stays lit over the struck cells.
    const on = active && length > 0;
    trail.visible = on;
    trailCore.visible = on;
    rocket.visible = on && flight < 1;
    const [mx, mz] = this.mouth(actor, arena);
    const dx = DIR_DX[actor.dir]!;
    const dz = DIR_DY[actor.dir]!;
    if (on) {
      const y = MOUTH_Y + 0.03;
      const shown = Math.max(0.01, reach);
      trail.position.set(0, y, LAUNCHER_TIP);
      trail.scale.set(1, 1, shown);
      trailCore.position.set(0, y, LAUNCHER_TIP);
      trailCore.scale.set(0.045, 0.045, shown);
      rocket.position.set(0, y, LAUNCHER_TIP + reach);
      const flicker = this.calm ? 1 : 0.82 + 0.18 * Math.sin(time * 41 + actor.seed) * Math.sin(time * 17);
      const fade = 1 - 0.45 * actor.progress;
      strike.color.setScalar(2.1 * fade * flicker);
      core.color.setRGB(2.2, 1.3, 1.5).multiplyScalar(fade * (flight < 1 ? 1 : 0.6));
      if (flight < 1) this.effects.trapSparks(mx + dx * reach, y, mz + dz * reach, ROCKET_GLOW, 1, 0.4);
      // At the end of the line the rocket bursts into stars.
      if (before < ROCKET_FLIGHT && actor.clock >= ROCKET_FLIGHT) {
        const ex = mx + dx * length;
        const ez = mz + dz * length;
        for (const color of STAR_COLORS.slice(0, 3)) this.effects.trapSparks(ex, y + 0.25, ez, color, 4, 1.6);
        this.effects.lights.flash(ex, 0.9, ez, ROCKET_MAGENTA, this.calm ? 3 : 6, 0.25);
      }
    }
    actor.emitIn -= dt;
    if (actor.emitIn > 0) return;
    if (on) {
      // Stars rain all over the struck cells for as long as they are deadly.
      actor.emitIn = this.calm ? 0.05 : 0.025;
      const r = this.rng;
      for (let i = 0; i < 2; i++) {
        const t = r.next() * reach;
        const color = STAR_COLORS[r.int(STAR_COLORS.length)]!;
        this.effects.sparks.emit(
          RAIN_STAR,
          mx + dx * t + r.signed() * 0.3,
          0.55 + r.next() * 0.5,
          mz + dz * t + r.signed() * 0.3,
          r.signed() * 0.5,
          r.next() * 0.6,
          r.signed() * 0.5,
          color,
        );
      }
      if (r.next() < 0.3) {
        const t = r.next() * reach;
        this.effects.trapSparks(mx + dx * t, 0.4, mz + dz * t, STAR_COLORS[r.int(STAR_COLORS.length)]!, 2, 1.2);
      }
    } else if (warning) {
      actor.emitIn = (this.calm ? 0.2 : 0.12) - 0.07 * actor.progress;
      const [fx, fy, fz] = this.local(actor, fuse.position, arena);
      this.effects.trapSparks(fx, fy, fz, ROCKET_GLOW, 1, 0.9);
    } else if (!active) {
      // At rest, a thin wisp of smoke from the tubes.
      actor.emitIn = 0.7 + this.rng.next() * 0.5;
      this.effects.smoke.emit(WISP, mx, MOUTH_Y + 0.05, mz, dx * 0.12, 0.25, dz * 0.12, SMOKE_WISP, 1);
    }
  }

  private updateFire(actor: TrapActor, dt: number, time: number, arena: ArenaView): void {
    const { jet, jetCore } = actor.meshes;
    const strike = actor.strike;
    const core = actor.strikeCore;
    if (!jet || !jetCore || !strike || !core) return;
    const warning = actor.stage === 'warning';
    const active = actor.stage === 'active';
    const eyes = active ? 2.6 : warning ? 0.5 + 2 * actor.progress : 0.25;
    const flick = this.calm ? 1 : 0.85 + 0.15 * Math.sin(time * 31 + actor.seed);
    actor.glow.color.copy(FIRE_GLOW).multiplyScalar(eyes * flick);
    actor.rise = damp(actor.rise, active ? 1 : 0, active ? 20 : 10, dt);
    const length = Math.max(0, actor.cells.length + 0.5 - DRAGON_TIP + 0.05);
    const on = actor.rise > 0.02 && length > 0;
    jet.visible = on;
    jetCore.visible = on;
    if (on) {
      const wobble = this.calm ? 1 : 1 + 0.12 * Math.sin(time * 37 + actor.seed) + 0.08 * Math.sin(time * 53);
      const reach = length * actor.rise;
      jet.position.set(0, MOUTH_Y - 0.02, DRAGON_TIP);
      jet.scale.set(wobble, wobble, reach);
      jetCore.position.copy(jet.position);
      jetCore.scale.set(wobble * 0.42, wobble * 0.42, reach * 0.9);
      // The body: orange to deep red, a touch over 1 so that it blooms; the core: hot yellow.
      strike.color.setScalar(1.15);
      strike.opacity = actor.rise;
      core.color.setRGB(1.5, 0.85, 0.22).multiplyScalar(actor.rise);
    }
    actor.emitIn -= dt;
    const [mx, mz] = this.mouth(actor, arena);
    if (active && length > 0) {
      this.effects.fireJet(mx, MOUTH_Y, mz, DIR_DX[actor.dir]!, DIR_DY[actor.dir]!, length);
    } else if (warning && actor.emitIn <= 0) {
      actor.emitIn = 0.3 - 0.2 * actor.progress;
      this.effects.trapSparks(mx, MOUTH_Y, mz, FIRE_GLOW, 1, 0.8);
    }
  }

  /**
   * At rest the point of the lance looks out of the niche; in the warning the
   * armour draws it back, trembling, and its visor lights up; it strikes down
   * the whole line in a blink, stays out for as long as it is deadly, and is
   * pulled in again.
   */
  /**
   * The snow on the fence swells and trembles in the warning, then its front runs
   * down the line leaving a heap on every cell; the heaps churn while they are
   * lethal, sink when it is over, and new snow gathers on the fence.
   */
  private updateAvalanche(actor: TrapActor, dt: number, time: number, arena: ArenaView): void {
    const { drift, heaps } = actor.meshes;
    if (!drift || !(heaps instanceof InstancedMesh)) return;
    const warning = actor.stage === 'warning';
    const active = actor.stage === 'active' && actor.cells.length > 0;
    if (active) actor.covered = Math.min(actor.cells.length, heaps.instanceMatrix.count);
    actor.clock = active ? actor.clock + dt : 0;
    // How much of it is there: all of it at once when it comes down, then it settles.
    actor.rise = active ? 1 : Math.max(0, actor.rise - dt / AVALANCHE_SETTLE);
    const { covered } = actor;
    const front = active ? (actor.clock / AVALANCHE_RUN) * (covered + AVALANCHE_FRONT) : covered + AVALANCHE_FRONT;
    const run = active && front < covered + AVALANCHE_FRONT;

    // The drift: gone with the avalanche, back little by little.
    const tremble = warning && !this.calm ? Math.sin(time * 46 + actor.seed) * 0.02 * actor.progress : 0;
    actor.spin = active ? 0 : Math.min(1, actor.spin + dt / 1.6);
    const heap = 0.25 + 0.75 * easeOutCubic(actor.spin);
    const swell = warning ? 0.32 * easeOutCubic(actor.progress) : 0;
    drift.scale.set(heap * (1 + swell * 0.35), heap * (1 + swell), heap * (1 + swell));
    drift.position.set(tremble, MOUTH_Y + tremble * 0.5, 0.5);
    drift.rotation.x = swell * 0.35;

    heaps.visible = actor.rise > 0.001 && covered > 0;
    if (heaps.visible) {
      const sink = actor.rise * actor.rise * (3 - 2 * actor.rise);
      for (let i = 0; i < covered; i++) {
        const up = clamp01((front - i) / AVALANCHE_FRONT);
        const churn = active && !this.calm ? Math.sin(time * 21 + i * 1.7 + actor.seed) : 0;
        const crest = run ? Math.max(0, 1 - Math.abs(front - i - 0.6) * 0.8) * 0.35 : 0;
        const h = Math.max(0.001, up * (0.9 + crest + churn * 0.07) * sink);
        // Every other heap is turned around, so that they do not look alike.
        _quat.setFromAxisAngle(_pos.set(0, 1, 0), (i % 2) * Math.PI + churn * 0.05);
        const wide = Math.max(0.001, (0.5 + 0.5 * up) * (0.6 + 0.4 * sink));
        _matrix.compose(_pos.set(churn * 0.02, 0, i + 1), _quat, _scale.set(wide, h, Math.max(0.001, up)));
        heaps.setMatrixAt(i, _matrix);
      }
      heaps.count = covered;
      heaps.instanceMatrix.needsUpdate = true;
    }

    actor.emitIn -= dt;
    if (actor.emitIn > 0) return;
    const dx = DIR_DX[actor.dir]!;
    const dz = DIR_DY[actor.dir]!;
    if (warning) {
      actor.emitIn = 0.24 - 0.16 * actor.progress;
      const [mx, mz] = this.mouth(actor, arena);
      this.effects.trapDust(mx, mz, POWDER, 1.2);
    } else if (active) {
      // A cloud of powder rolls with the front, then hangs over the whole of it.
      actor.emitIn = run ? 0.016 : 0.05;
      const at = run ? Math.min(covered, front) : 0.6 + this.rng.next() * covered;
      this.effects.trapDust(arena.cellX(actor.cx) + dx * at, arena.cellZ(actor.cy) + dz * at, POWDER, run ? 4 : 1.6);
    }
  }

  private updateLance(actor: TrapActor, dt: number, time: number, arena: ArenaView): void {
    const { shaft, point } = actor.meshes;
    if (!shaft || !point) return;
    const warning = actor.stage === 'warning';
    const active = actor.stage === 'active' && actor.cells.length > 0;
    const before = actor.rise;
    actor.rise = active ? Math.min(1, before + dt / LANCE_THRUST) : Math.max(0, before - dt / LANCE_RETURN);
    const far = actor.cells.length + 0.48;
    if (active) actor.clock = far;
    // On the way back the cells are gone: it returns from where it was.
    const reach = active ? far : actor.clock;
    const out = active ? actor.rise * actor.rise : actor.rise * actor.rise * (3 - 2 * actor.rise);
    const drawn = warning ? LANCE_DRAW * easeOutCubic(actor.progress) : 0;
    const tremble = warning && !this.calm ? Math.sin(time * 52 + actor.seed) * 0.012 * actor.progress : 0;
    const tip = Math.max(LANCE_TIP, reach) * out + (LANCE_TIP - drawn + tremble) * (1 - out);
    point.position.z = tip - LANCE_POINT;
    shaft.scale.z = Math.max(0.02, tip - LANCE_POINT - LANCE_BASE);
    // It quivers for a moment at the end of the thrust.
    const quiver = active && !this.calm ? Math.sin(time * 70) * 0.006 * (1 - actor.progress) : 0;
    shaft.position.y = MOUTH_Y + quiver;
    point.position.y = MOUTH_Y + quiver;
    const blink = this.calm ? 1 : 0.7 + 0.3 * Math.sin(time * (5 + 20 * actor.progress) + actor.seed);
    const level = active ? 3 : warning ? (0.5 + 2.2 * actor.progress) * blink : 0.22;
    actor.glow.color.copy(VISOR_GLOW).multiplyScalar(level);
    if (active && before < 1 && actor.rise >= 1) {
      const x = arena.cellX(actor.cx) + DIR_DX[actor.dir]! * far;
      const z = arena.cellZ(actor.cy) + DIR_DY[actor.dir]! * far;
      this.effects.trapSparks(x, MOUTH_Y, z, STEEL_SPARK, 9, 1.8);
      this.effects.lights.flash(x, MOUTH_Y + 0.3, z, STEEL_SPARK, this.calm ? 2.5 : 5, 0.2);
    }
    actor.emitIn -= dt;
    if (warning && actor.emitIn <= 0) {
      actor.emitIn = 0.26 - 0.16 * actor.progress;
      const [mx, mz] = this.mouth(actor, arena);
      this.effects.trapSparks(mx, MOUTH_Y, mz, STEEL_SPARK, 1, 0.8);
    }
  }

  /**
   * The carts peep out of the tunnel and shake in the warning, the lamp over it
   * blinking faster and faster; then the whole train runs out to the end of the line,
   * a cart on every cell, rattles there for as long as it is lethal, and is hauled back in.
   */
  private updateCart(actor: TrapActor, dt: number, time: number, arena: ArenaView): void {
    const { wagons } = actor.meshes;
    if (!(wagons instanceof InstancedMesh)) return;
    const warning = actor.stage === 'warning';
    const active = actor.stage === 'active' && actor.cells.length > 0;
    if (active) actor.covered = Math.min(actor.cells.length, wagons.instanceMatrix.count - 1);
    const before = actor.rise;
    actor.rise = active ? Math.min(1, before + dt / CART_RUN) : Math.max(0, before - dt / CART_RETURN);
    const peep = warning ? easeOutCubic(actor.progress) : 0;
    const rest = lerp(CART_HIDDEN, CART_PEEP, peep);
    const out = active ? actor.rise : actor.rise * actor.rise * (3 - 2 * actor.rise);
    const front = lerp(rest, actor.covered, out);
    const shaking = this.calm ? 0 : active ? 1 : 0.7 * peep;

    let count = 0;
    for (let i = 0; i <= actor.covered; i++) {
      const z = front - i;
      // Deep in the wall it would only stick out of the back of it.
      if (z <= CART_HIDDEN + 0.01) break;
      const rattle = Math.sin(time * 43 + i * 2.1 + actor.seed) * shaking;
      _quat.setFromAxisAngle(_pos.set(0, 0, 1), rattle * 0.035);
      _matrix.compose(_pos.set(0, 0.02 + Math.abs(rattle) * 0.018, z), _quat, _scale.setScalar(1));
      wagons.setMatrixAt(count++, _matrix);
    }
    wagons.count = count;
    wagons.visible = count > 0;
    if (count > 0) wagons.instanceMatrix.needsUpdate = true;

    const blink = this.calm ? 1 : 0.5 + 0.5 * Math.sin(time * (5 + 22 * actor.progress) + actor.seed);
    actor.glow.color.copy(RAIL_SPARK).multiplyScalar(active ? 3 : warning ? 0.5 + 2.4 * actor.progress * blink : 0.35);

    const dx = DIR_DX[actor.dir]!;
    const dz = DIR_DY[actor.dir]!;
    const px = arena.cellX(actor.cx);
    const pz = arena.cellZ(actor.cy);
    if (active && before < 1 && actor.rise >= 1) {
      // The buffers bang at the end of the line.
      const end = actor.covered + 0.42;
      this.effects.trapSparks(px + dx * end, 0.2, pz + dz * end, RAIL_SPARK, 9, 2);
    }
    actor.emitIn -= dt;
    if (actor.emitIn > 0) return;
    if (warning) {
      actor.emitIn = 0.22 - 0.15 * actor.progress;
      this.effects.trapDust(px + dx * TUNNEL_TIP, pz + dz * TUNNEL_TIP, COAL_DUST, 1);
    } else if (active) {
      actor.emitIn = 0.035;
      const at = 0.6 + this.rng.next() * actor.covered;
      const side = this.rng.next() < 0.5 ? -0.24 : 0.24;
      this.effects.trapSparks(px + dx * at + dz * side, 0.06, pz + dz * at + dx * side, RAIL_SPARK, 1, 1.1);
    }
  }

  private updateLaser(actor: TrapActor, dt: number, time: number, arena: ArenaView): void {
    const { ray, rayCore } = actor.meshes;
    const strike = actor.strike;
    if (!ray || !rayCore || !strike) return;
    const warning = actor.stage === 'warning';
    const active = actor.stage === 'active';
    const blink = this.calm ? 1 : 0.5 + 0.5 * Math.sin(time * (4 + 22 * actor.progress) + actor.seed);
    const lens = active ? 3 : warning ? 0.6 + 2 * actor.progress * blink : 0.3 + 0.2 * blink;
    actor.glow.color.copy(LASER_GLOW).multiplyScalar(lens);
    const length = Math.max(0, actor.cells.length + 0.5 - TURRET_TIP + 0.03);
    // The warning: a thin flickering aim line; the strike: a fat bright beam with a white core.
    ray.visible = (warning || active) && length > 0;
    rayCore.visible = active && length > 0;
    actor.rise = active ? 1 : warning ? actor.progress * 0.3 : 0;
    if (ray.visible) {
      const width = active ? 0.11 + (this.calm ? 0 : 0.025 * Math.sin(time * 40)) : 0.016 + 0.02 * actor.progress;
      ray.position.set(0, MOUTH_Y, TURRET_TIP);
      ray.scale.set(width, width, length);
      const flicker = this.calm ? 1 : 0.75 + 0.25 * Math.sin(time * 60 + actor.seed);
      strike.color.copy(LASER_GLOW).multiplyScalar(active ? 2.4 : (0.6 + 1.2 * actor.progress) * flicker);
    }
    if (rayCore.visible) {
      rayCore.position.copy(ray.position);
      rayCore.scale.set(0.035, 0.035, length);
    }
    actor.emitIn -= dt;
    if (active && length > 0 && actor.emitIn <= 0) {
      actor.emitIn = 0.07;
      const [mx, mz] = this.mouth(actor, arena);
      const dx = DIR_DX[actor.dir]!;
      const dz = DIR_DY[actor.dir]!;
      this.effects.trapSparks(mx + dx * length, MOUTH_Y, mz + dz * length, LASER_GLOW, 2, 1.2);
    }
  }

  private disposeHazard(): void {
    for (const mesh of [this.hazard, this.strikeFrames]) {
      if (!mesh) continue;
      this.scene.remove(mesh);
      mesh.dispose();
    }
    this.hazard = null;
    this.strikeFrames = null;
  }

  dispose(): void {
    this.clearActors();
    this.disposeHazard();
    for (const geometry of Object.values(this.models)) geometry.dispose();
    this.solid.dispose();
    this.steel.dispose();
    this.snow.dispose();
    this.sandMaterial.dispose();
    this.padMaterial.dispose();
    this.rosetteMaterial.dispose();
    this.rosetteTexture.dispose();
    this.pitMaterial.dispose();
    this.hazardMaterial.dispose();
    this.strikeFrameMaterial.dispose();
    this.laserCoreMaterial.dispose();
    this.ringMaterial.dispose();
    this.hazardTexture.dispose();
    this.strikeTexture.dispose();
    this.sandTexture.dispose();
    this.pitTexture.dispose();
    this.padTexture.dispose();
    this.flameTexture.dispose();
    this.flameBodyTexture.dispose();
    this.columnTexture.dispose();
    this.glitterTexture.dispose();
    this.sparkMaterial.dispose();
  }
}

/** 0..1 through a stage, from the sim's timer (idle counts as 0). */
/** How many cells of rails a cart trap has in front of it: as far as it could strike with no crate in the way. */
function railLength(state: GameState, trap: Readonly<{ kind: TrapKind; cx: number; cy: number; dir: Dir }>): number {
  if (trap.kind !== 'cart') return 0;
  let n = 0;
  while (n < ADVENTURE.lineLength) {
    const cell =
      state.grid[(trap.cy + DIR_DY[trap.dir]! * (n + 1)) * state.cols + trap.cx + DIR_DX[trap.dir]! * (n + 1)];
    if (cell === undefined || cell === CELL.Wall) break;
    n += 1;
  }
  return n;
}

function progressOf(kind: TrapKind, stage: TrapStage, timer: number): number {
  if (stage === 'warning') return clamp01(1 - timer / TRAP[kind].warn);
  if (stage === 'active') return clamp01(1 - timer / TRAP[kind].active);
  return 0;
}
