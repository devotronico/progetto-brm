/**
 * The enemy generator of a map of the adventure: one model per world (it
 * follows the kind of enemy it sends out), drawn on the cell the sim keeps as
 * Wall while it stands. It breathes with a slow pulse, glows brighter and draws
 * motes in as the next enemy is due, flinches and cracks when a blast reaches
 * it - the cracks spread as its hits run out - and bursts into debris when it is
 * destroyed, leaving a low heap of smouldering rubble behind. A ring of light
 * on the floor marks it as the thing to blow up; it turns faster and brightens
 * as the next enemy is due.
 */
import {
  AdditiveBlending,
  Color,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  Shape,
  Vector2,
  type BufferGeometry,
  type CanvasTexture,
  type Scene,
} from 'three';
import { createPainting, paintingToTexture } from '../core/canvas';
import type { EnemyKind, GameEvent, GameState } from '../../sim/types';
import { clamp01, damp, easeOutBack, TAU, type Rng } from '../core/math';
import { ball, cyl, lathe, mergeParts, part, rbox, shadeVertical, torus, xf } from '../core/model';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';

/** Seconds a hit keeps the generator shaking and its core blazing white. */
const HIT_SECONDS = 0.35;
/** The last stretch of the cooldown, in ticks, during which it visibly gathers the next enemy. */
const CHARGE_TICKS = 75;
/** Seconds the core flares after sending out an enemy. */
const SPAWN_FLARE_SECONDS = 0.4;
const CRACK_COUNT = 6;
/** The generator is a little larger than a cell: it is the target of the map. */
const SCALE = 1.2;
/** Seconds the rubble keeps smoking. */
const SMOULDER_SECONDS = 5;
/** Side of the ring of light on the floor (world units). */
const AURA_SIZE = 2;

const _white = new Color(1, 1, 1);
const _color = new Color();

/** A world's generator: the solid body, the glowing part, where its cracks go, what it leaves behind. */
interface GeneratorLook {
  readonly body: BufferGeometry;
  /** The glowing part (a portal, a brew, an eye, an egg, a lens), drawn with the core material. */
  readonly core: BufferGeometry;
  /** Something of the core that floats and turns above or in front of the body (optional). */
  readonly orb: BufferGeometry | null;
  readonly orbY: number;
  /** Height of the middle of the glowing part, for the effects. */
  readonly coreY: number;
  readonly height: number;
  /** Colour of the glow (HDR: over 1 it blooms). */
  readonly glow: Color;
  /** Colour of its sparks and motes. */
  readonly spark: Color;
  /** Colour of the cracks: they leak the glow, or show dark on a glowing shell. */
  readonly crack: Color;
  /** Colours of the chips and debris. */
  readonly palette: readonly Color[];
  readonly cracks: readonly Matrix4[];
  readonly rubble: BufferGeometry;
}

/** The ring of light under a generator: a band with ticks and a soft inner glow, white on black (additive). */
function paintAura(size: number): CanvasTexture {
  const p = createPainting(size);
  const { ctx } = p;
  const c = size / 2;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  const glow = ctx.createRadialGradient(c, c, c * 0.25, c, c, c * 0.95);
  glow.addColorStop(0, 'rgba(255,255,255,0)');
  glow.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  glow.addColorStop(0.8, 'rgba(255,255,255,0.05)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = size * 0.022;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.8, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = size * 0.01;
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.66, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineCap = 'round';
  ctx.lineWidth = size * 0.026;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const r0 = c * (i % 3 === 0 ? 0.84 : 0.86);
    const r1 = c * (i % 3 === 0 ? 0.95 : 0.91);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.stroke();
  }
  return paintingToTexture(p);
}

/** One crack: a jagged line of three thin slivers, ~0.26 long, on the XY plane (it faces +Z). */
function buildCrack(): BufferGeometry {
  return mergeParts([
    part(rbox(0.028, 0.11, 0.012, 0.004), 0xffffff, xf(0, 0.06, 0, 0, 0, 0.45)),
    part(rbox(0.024, 0.1, 0.012, 0.004), 0xffffff, xf(-0.02, -0.025, 0, 0, 0, -0.35)),
    part(rbox(0.02, 0.08, 0.012, 0.004), 0xffffff, xf(0.012, -0.1, 0, 0, 0, 0.3)),
    part(rbox(0.016, 0.06, 0.012, 0.004), 0xffffff, xf(0.05, 0.02, 0, 0, 0, 1.2)),
  ]);
}

/** A low heap of broken pieces in the colours of the body (deterministic). */
function buildRubble(palette: readonly number[]): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const pieces: readonly [number, number, number, number, number][] = [
    [-0.22, -0.18, 0.24, 0.1, 0.4],
    [0.18, -0.2, 0.2, 0.12, -0.6],
    [0.05, 0.15, 0.28, 0.09, 1.1],
    [-0.25, 0.2, 0.16, 0.08, 0.2],
    [0.27, 0.16, 0.18, 0.1, -0.3],
    [0, -0.02, 0.22, 0.14, 0.8],
    [-0.08, 0.32, 0.12, 0.06, 0.5],
    [0.32, -0.02, 0.12, 0.07, 1.4],
  ];
  pieces.forEach(([x, z, size, height, turn], i) => {
    parts.push(
      part(
        rbox(size, height, size * 0.8, 0.02),
        palette[i % palette.length]!,
        xf(x, height / 2, z, (i % 3) * 0.12, turn, (i % 2) * 0.15),
      ),
    );
  });
  return shadeVertical(mergeParts(parts), 0, 0.15, 0.55);
}

/** A crack placed on a surface at (x, y, z), turned `ry` around Y (0 = facing +Z) and `rz` in its plane. */
const crackAt = (x: number, y: number, z: number, ry: number, rz: number, size = 1): Matrix4 =>
  xf(x, y, z, 0, ry, rz, size);

// ───────────────────────────── the looks ─────────────────────────────

/** Cimitero: a little stone crypt whose doorway is a portal of green mist. */
function buildCrypt(): GeneratorLook {
  const STONE = 0x7a7686;
  const STONE_DARK = 0x4c4858;
  const MOSS = 0x587a40;
  const RECESS = 0x15131c;
  const parts = [
    part(rbox(0.94, 0.1, 0.9, 0.03), STONE_DARK, xf(0, 0.05, 0)),
    part(rbox(0.66, 0.06, 0.18, 0.02), STONE, xf(0, 0.13, 0.33)),
    part(rbox(0.84, 0.92, 0.2, 0.03), STONE, xf(0, 0.56, -0.33)),
    part(rbox(0.5, 0.78, 0.06, 0.01), RECESS, xf(0, 0.5, -0.21)),
    part(rbox(0.17, 0.86, 0.17, 0.03), STONE, xf(-0.33, 0.53, 0.0)),
    part(rbox(0.17, 0.86, 0.17, 0.03), STONE, xf(0.33, 0.53, 0.0)),
    part(rbox(0.22, 0.06, 0.22, 0.02), STONE_DARK, xf(-0.33, 0.13, 0)),
    part(rbox(0.22, 0.06, 0.22, 0.02), STONE_DARK, xf(0.33, 0.13, 0)),
    part(rbox(0.92, 0.16, 0.42, 0.03), STONE, xf(0, 1.02, -0.12)),
    // The pediment: a squat triangle of stone over the lintel.
    part(cyl(0.34, 0.34, 0.36, 3), STONE_DARK, xf(0, 1.12, -0.12, -Math.PI / 2, 0, 0, 1, 1, 0.42)),
    part(rbox(0.07, 0.34, 0.07, 0.015), STONE, xf(0, 1.38, -0.12)),
    part(rbox(0.22, 0.07, 0.07, 0.015), STONE, xf(0, 1.44, -0.12)),
    part(rbox(0.26, 0.04, 0.22, 0.02), MOSS, xf(-0.28, 1.11, 0.02, 0, 0.3, 0)),
    part(rbox(0.16, 0.035, 0.12, 0.015), MOSS, xf(0.36, 0.1, 0.36, 0, -0.4, 0)),
    part(rbox(0.12, 0.3, 0.05, 0.015), MOSS, xf(0.36, 0.3, 0.09)),
  ];
  // An arched doorway of mist, a brighter swirl in the middle.
  const core = mergeParts([
    part(rbox(0.44, 0.5, 0.03, 0.012), 0xffffff, xf(0, 0.39, -0.17)),
    part(cyl(0.22, 0.22, 0.03, 18), 0xffffff, xf(0, 0.63, -0.17, Math.PI / 2, 0, 0)),
    part(ball(0.1, 10, 8), 0xffffff, xf(0, 0.5, -0.15, 0, 0, 0, 1.6, 2.4, 0.3)),
  ]);
  return {
    body: shadeVertical(mergeParts(parts), 0, 1.2, 0.55),
    core,
    orb: null,
    orbY: 0,
    coreY: 0.5,
    height: 1.45,
    glow: new Color(0.42, 2.3, 0.55),
    spark: new Color(0.5, 1, 0.42),
    crack: new Color(0.5, 2.4, 0.55),
    palette: [new Color(STONE), new Color(STONE_DARK), new Color(MOSS)],
    cracks: [
      crackAt(-0.33, 0.36, 0.09, 0, 0.2),
      crackAt(0.33, 0.7, 0.09, 0, -0.3),
      crackAt(-0.2, 1.02, 0.095, 0, 1.3),
      crackAt(0.24, 1.0, 0.095, 0, -1.1),
      crackAt(0.33, 0.3, 0.09, 0, 2.6),
      crackAt(-0.33, 0.78, 0.09, 0, 3.4),
    ],
    rubble: buildRubble([STONE, STONE_DARK, STONE, MOSS]),
  };
}

/**
 * Villa: a haunted looking glass, taller than the automata: an oval mirror in a
 * carved gold frame on a dark wooden stand, a crest with a skull on top, a
 * candelabrum on each side. The glass is a pool of cold violet light with a
 * hollow, wailing face behind it: that is where the ghosts come from.
 */
function buildMirror(): GeneratorLook {
  const WOOD = 0x4a2c3a;
  const WOOD_DARK = 0x2e1b28;
  const GOLD = 0xd8a648;
  const GOLD_DARK = 0x94682c;
  const BRASS = 0xb8863c;
  const WAX = 0xf0e8d4;
  const BONE = 0xe6dcc4;
  const VOID = 0x1a1230;
  const GLASS_Y = 0.8;
  const parts: BufferGeometry[] = [
    // The stand: a stepped base, two feet and the board behind the glass.
    part(rbox(0.94, 0.1, 0.9, 0.03), WOOD_DARK, xf(0, 0.05, 0)),
    part(rbox(0.74, 0.1, 0.46, 0.03), WOOD, xf(0, 0.14, -0.04)),
    part(rbox(0.46, 0.14, 0.2, 0.03), WOOD, xf(0, 0.25, -0.05)),
    part(cyl(0.36, 0.36, 0.07, 28), WOOD_DARK, xf(0, GLASS_Y, -0.08, Math.PI / 2, 0, 0, 1, 1, 1.4)),
    // The frame: a thick gold oval with a thinner, darker one inside.
    part(torus(0.36, 0.055, 8, 32), GOLD, xf(0, GLASS_Y, -0.02, 0, 0, 0, 1, 1.4, 1)),
    part(torus(0.31, 0.022, 6, 32), GOLD_DARK, xf(0, GLASS_Y, 0.01, 0, 0, 0, 1, 1.42, 1)),
    // The crest: two scrolls and a little skull.
    part(torus(0.075, 0.026, 6, 14), GOLD, xf(-0.12, GLASS_Y + 0.56, -0.02)),
    part(torus(0.075, 0.026, 6, 14), GOLD, xf(0.12, GLASS_Y + 0.56, -0.02)),
    part(ball(0.085, 12, 9), BONE, xf(0, GLASS_Y + 0.6, 0.02, 0, 0, 0, 1, 1, 0.85)),
    part(rbox(0.09, 0.06, 0.07, 0.02), BONE, xf(0, GLASS_Y + 0.53, 0.035)),
    part(ball(0.024, 8, 6), VOID, xf(-0.032, GLASS_Y + 0.605, 0.082)),
    part(ball(0.024, 8, 6), VOID, xf(0.032, GLASS_Y + 0.605, 0.082)),
    // The face in the glass: hollow eyes, slanting down, and a mouth wide open.
    part(ball(0.06, 12, 8), VOID, xf(-0.105, GLASS_Y + 0.1, 0.025, 0, 0, 0.35, 0.85, 1.5, 0.2)),
    part(ball(0.06, 12, 8), VOID, xf(0.105, GLASS_Y + 0.1, 0.025, 0, 0, -0.35, 0.85, 1.5, 0.2)),
    part(ball(0.075, 12, 8), VOID, xf(0, GLASS_Y - 0.15, 0.025, 0, 0, 0, 0.85, 1.7, 0.2)),
  ];
  const flames: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    // Four gold leaves around the oval, and a candelabrum of three on the front corner.
    for (const angle of [0.55, -0.55]) {
      const lx = side * Math.cos(angle) * 0.4;
      const ly = GLASS_Y + Math.sin(angle) * 0.56;
      parts.push(part(ball(0.06, 8, 6), GOLD, xf(lx, ly, 0, 0, 0, side * angle, 1.5, 0.7, 0.7)));
    }
    const cx = side * 0.36;
    const cz = 0.28;
    parts.push(part(cyl(0.05, 0.09, 0.05, 10), BRASS, xf(cx, 0.12, cz)));
    parts.push(part(cyl(0.02, 0.026, 0.34, 8), BRASS, xf(cx, 0.3, cz)));
    parts.push(part(rbox(0.2, 0.025, 0.03, 0.01), BRASS, xf(cx, 0.43, cz)));
    for (const [dx, h] of [
      [-0.085, 0.09],
      [0, 0.15],
      [0.085, 0.09],
    ] as const) {
      parts.push(part(cyl(0.024, 0.026, h, 8), WAX, xf(cx + dx, 0.44 + h / 2, cz)));
      flames.push(part(ball(0.025, 8, 6), 0xffffff, xf(cx + dx, 0.475 + h, cz, 0, 0, 0, 1, 1.8, 1)));
    }
  }
  const core = mergeParts([
    part(cyl(0.32, 0.32, 0.02, 28), 0xffffff, xf(0, GLASS_Y, -0.02, Math.PI / 2, 0, 0, 1, 1, 1.42)),
    ...flames,
  ]);
  return {
    body: shadeVertical(mergeParts(parts), 0, 1.1, 0.6),
    core,
    orb: null,
    orbY: 0,
    coreY: GLASS_Y,
    height: 1.5,
    glow: new Color(1.0, 1.05, 2.5),
    spark: new Color(0.66, 0.72, 1),
    crack: new Color(1.9, 2.0, 2.8),
    palette: [new Color(GOLD), new Color(WOOD), new Color(0xb8c4ff), new Color(WOOD_DARK)],
    cracks: [
      crackAt(-0.17, GLASS_Y - 0.14, 0.03, 0, 0.5),
      crackAt(0.2, GLASS_Y + 0.26, 0.03, 0, -0.4),
      crackAt(0.18, GLASS_Y - 0.2, 0.03, 0, 1.2),
      crackAt(-0.2, GLASS_Y + 0.28, 0.03, 0, 2.3),
      crackAt(0, GLASS_Y + 0.34, 0.03, 0, -1.2),
      crackAt(-0.1, 0.25, 0.06, 0, 1.4, 0.9),
    ],
    rubble: buildRubble([GOLD, WOOD, 0xb8c4ff, WOOD_DARK]),
  };
}

/**
 * Napoli: a little puppet booth, the guarattelle of the alleys: a wooden teatrino
 * striped red and white, red curtains drawn aside from a stage window that glows
 * like footlights, a scalloped gold valance, and on top, as its crest, the mask
 * of Pulcinella with its tall white hat; its eyes glow with the window.
 */
function buildTeatrino(): GeneratorLook {
  const WOOD = 0x8a5530;
  const WOOD_DARK = 0x5c3520;
  const RED = 0xc8283a;
  const RED_DARK = 0x8e1a2a;
  const WHITE = 0xf2ece0;
  const CREAM = 0xd8d0bd;
  const GOLD = 0xe0b04a;
  const MASK = 0x1d1a20;
  const RECESS = 0x1a1016;
  const parts: BufferGeometry[] = [
    part(rbox(0.94, 0.1, 0.9, 0.03), WOOD_DARK, xf(0, 0.05, 0)),
    // The booth: a box of wood under the cloth, a ledge, the frame of the window and its dark back.
    part(rbox(0.8, 0.5, 0.62, 0.03), WOOD, xf(0, 0.35, -0.02)),
    part(rbox(0.84, 0.05, 0.66, 0.02), WOOD_DARK, xf(0, 0.62, -0.02)),
    part(rbox(0.8, 0.44, 0.1, 0.02), WOOD, xf(0, 0.86, -0.28)),
    part(rbox(0.12, 0.44, 0.5, 0.02), WOOD, xf(-0.34, 0.86, -0.05)),
    part(rbox(0.12, 0.44, 0.5, 0.02), WOOD, xf(0.34, 0.86, -0.05)),
    part(rbox(0.5, 0.36, 0.04, 0.01), RECESS, xf(0, 0.85, -0.22)),
    // The playboard under the window, and the roof of the booth.
    part(rbox(0.6, 0.05, 0.12, 0.015), WOOD_DARK, xf(0, 0.665, 0.2)),
    part(rbox(0.9, 0.07, 0.7, 0.025), RED_DARK, xf(0, 1.115, -0.04)),
    part(rbox(0.8, 0.04, 0.6, 0.015), WOOD_DARK, xf(0, 1.065, -0.04)),
  ];
  // Red and white stripes on the cloth that wraps the lower booth: front and sides.
  for (let i = 0; i < 8; i++) {
    parts.push(part(rbox(0.1, 0.48, 0.02, 0.006), i % 2 === 0 ? RED : WHITE, xf(-0.35 + i * 0.1, 0.35, 0.3)));
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      parts.push(
        part(rbox(0.02, 0.48, 0.1, 0.006), i % 2 === 0 ? WHITE : RED, xf(side * 0.405, 0.35, -0.27 + i * 0.1)),
      );
    }
    // A curtain gathered to each side of the window, tied with a gold cord.
    parts.push(part(cyl(0.05, 0.085, 0.38, 10), RED, xf(side * 0.24, 0.85, 0.2, 0, 0, side * 0.05)));
    parts.push(part(ball(0.06, 10, 8), RED_DARK, xf(side * 0.25, 1.02, 0.2, 0, 0, 0, 1.4, 0.7, 1)));
    parts.push(part(torus(0.06, 0.014, 6, 12), GOLD, xf(side * 0.24, 0.79, 0.2, Math.PI / 2, 0, 0)));
  }
  // The scalloped valance across the top of the window.
  parts.push(part(rbox(0.62, 0.07, 0.04, 0.015), GOLD, xf(0, 1.02, 0.22)));
  for (let i = 0; i < 5; i++) {
    parts.push(part(ball(0.06, 8, 6), RED, xf(-0.24 + i * 0.12, 0.975, 0.22, 0, 0, 0, 1, 0.75, 0.4)));
  }
  // The crest: the face of Pulcinella under its black half-mask and long nose, the tall hat bent back.
  parts.push(part(ball(0.13, 14, 10), WHITE, xf(0, 1.27, 0.06, 0, 0, 0, 1, 1.05, 0.72)));
  parts.push(part(rbox(0.27, 0.1, 0.08, 0.04), MASK, xf(0, 1.3, 0.13)));
  parts.push(part(cyl(0.016, 0.036, 0.14, 8), MASK, xf(0, 1.255, 0.21, 2.1, 0, 0)));
  parts.push(part(ball(0.045, 10, 6), RED_DARK, xf(0, 1.19, 0.13, 0, 0, 0, 1.4, 0.55, 0.5)));
  parts.push(part(cyl(0.018, 0.13, 0.3, 12), WHITE, xf(0, 1.5, 0.0, -0.32, 0, 0.14)));
  parts.push(part(torus(0.125, 0.02, 6, 16), CREAM, xf(0, 1.37, 0.04, Math.PI / 2 - 0.32, 0, 0)));
  // The warm backdrop seen through the window, the footlights on the playboard and the eyes of the mask.
  const core = mergeParts([
    part(rbox(0.46, 0.3, 0.02, 0.01), 0xffffff, xf(0, 0.84, -0.19)),
    part(ball(0.022, 8, 6), 0xffffff, xf(-0.06, 1.31, 0.172)),
    part(ball(0.022, 8, 6), 0xffffff, xf(0.06, 1.31, 0.172)),
    ...[-0.2, -0.1, 0, 0.1, 0.2].map((x) => part(ball(0.02, 8, 6), 0xffffff, xf(x, 0.7, 0.2))),
  ]);
  return {
    body: shadeVertical(mergeParts(parts), 0, 1.1, 0.58),
    core,
    orb: null,
    orbY: 0,
    coreY: 0.84,
    height: 1.62,
    glow: new Color(2.4, 1.6, 0.7),
    spark: new Color(1, 0.8, 0.42),
    crack: new Color(2.4, 1.5, 0.6),
    palette: [new Color(RED), new Color(WHITE), new Color(WOOD), new Color(GOLD)],
    cracks: [
      crackAt(-0.22, 0.45, 0.312, 0, 0.3),
      crackAt(0.2, 0.27, 0.312, 0, -0.4),
      crackAt(0.415, 0.42, -0.05, Math.PI / 2, 1.1),
      crackAt(-0.415, 0.3, 0.1, -Math.PI / 2, -0.7),
      crackAt(0.05, 0.47, 0.312, 0, 2.4),
      crackAt(0.4, 0.88, -0.06, Math.PI / 2, 0.8, 0.8),
    ],
    rubble: buildRubble([RED, WHITE, WOOD, GOLD]),
  };
}

/** Fiaba: an iron cauldron over a log fire, brimming with glowing pink brew, a crystal turning above it. */
function buildCauldron(): GeneratorLook {
  const IRON = 0x36313f;
  const IRON_HI = 0x5d566c;
  const WOOD = 0x7b4a2a;
  const EMBER = 0xe0702a;
  const GOLD = 0xd8a640;
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.3;
    parts.push(part(rbox(0.56, 0.08, 0.09, 0.03), WOOD, xf(0, 0.05 + i * 0.012, 0, 0, a, 0)));
    parts.push(part(cyl(0.035, 0.028, 0.24, 8), IRON, xf(Math.cos(a) * 0.25, 0.12, Math.sin(a) * 0.25, 0, 0, 0)));
  }
  parts.push(part(ball(0.12, 10, 6), EMBER, xf(0, 0.06, 0, 0, 0, 0, 1.4, 0.35, 1.4)));
  parts.push(
    part(
      lathe(
        [
          [0, 0.17],
          [0.2, 0.17],
          [0.33, 0.22],
          [0.42, 0.36],
          [0.43, 0.48],
          [0.39, 0.6],
          [0.36, 0.66],
          [0, 0.66],
        ],
        22,
      ),
      IRON,
    ),
  );
  parts.push(part(torus(0.37, 0.045, 8, 28), IRON_HI, xf(0, 0.665, 0, Math.PI / 2)));
  parts.push(part(torus(0.43, 0.018, 6, 28), GOLD, xf(0, 0.46, 0, Math.PI / 2)));
  parts.push(part(torus(0.07, 0.018, 6, 12), IRON_HI, xf(-0.45, 0.55, 0, 0, Math.PI / 2, 0)));
  parts.push(part(torus(0.07, 0.018, 6, 12), IRON_HI, xf(0.45, 0.55, 0, 0, Math.PI / 2, 0)));
  const core = mergeParts([
    part(cyl(0.34, 0.34, 0.03, 22), 0xffffff, xf(0, 0.675, 0)),
    part(ball(0.08, 10, 6), 0xffffff, xf(0.12, 0.7, 0.06, 0, 0, 0, 1, 0.7, 1)),
    part(ball(0.06, 10, 6), 0xffffff, xf(-0.14, 0.7, -0.05, 0, 0, 0, 1, 0.7, 1)),
    part(ball(0.05, 10, 6), 0xffffff, xf(-0.02, 0.69, 0.16, 0, 0, 0, 1, 0.6, 1)),
    // Brew running down over the rim.
    part(ball(0.05, 8, 6), 0xffffff, xf(0.3, 0.6, 0.2, 0, 0, 0, 0.7, 1.6, 0.7)),
    part(ball(0.04, 8, 6), 0xffffff, xf(-0.33, 0.58, 0.14, 0, 0, 0, 0.7, 1.8, 0.7)),
  ]);
  const orb = mergeParts([
    part(cyl(0, 0.1, 0.16, 6), 0xffffff, xf(0, 0.08, 0)),
    part(cyl(0.1, 0, 0.12, 6), 0xffffff, xf(0, -0.06, 0)),
  ]);
  return {
    body: shadeVertical(mergeParts(parts), 0, 0.7, 0.5),
    core,
    orb,
    orbY: 1.08,
    coreY: 0.72,
    height: 1.25,
    glow: new Color(2.1, 0.55, 1.75),
    spark: new Color(1, 0.45, 0.85),
    crack: new Color(2.2, 0.6, 1.8),
    palette: [new Color(IRON), new Color(IRON_HI), new Color(WOOD), new Color(GOLD)],
    cracks: [0.2, -0.55, 0.9, -1.2, 0.45, -0.15].map((a, i) =>
      crackAt(Math.sin(a) * 0.43, 0.32 + (i % 3) * 0.1, Math.cos(a) * 0.43, a, i * 1.3),
    ),
    rubble: buildRubble([IRON, IRON_HI, WOOD, IRON]),
  };
}

/**
 * Miniera: the mouth of a shaft in a heap of rock, framed in timber, a warm light
 * coming up from the bottom of it; pickaxes crossed over the beam, a barrel of black
 * powder and crystals at its sides, and a nugget of gold turning above.
 */
function buildShaft(): GeneratorLook {
  const ROCK = 0x6d5b56;
  const ROCK_DARK = 0x4a3d3e;
  const EARTH = 0x80553a;
  const TIMBER = 0x9a683c;
  const TIMBER_DARK = 0x5e3d24;
  const IRON = 0x8d96a5;
  const CRYSTAL = 0x62dcea;
  const parts: BufferGeometry[] = [part(cyl(0.5, 0.56, 0.1, 20), EARTH, xf(0, 0.05, -0.02))];
  // The heap of rock: boulders closing in on the top.
  for (let i = 0; i < 26; i++) {
    const up = i / 26;
    const a = i * 2.399 + 0.4;
    const d = 0.4 * Math.sqrt(1 - up * 0.92);
    // The mouth stays clear.
    if (up < 0.62 && Math.cos(a - Math.PI / 2) > 0.45) continue;
    const r = 0.21 - 0.05 * up;
    const color = i % 3 === 0 ? ROCK_DARK : i % 5 === 0 ? EARTH : ROCK;
    parts.push(
      part(
        ball(r, 6, 5),
        color,
        xf(Math.cos(a) * d, 0.12 + up * 0.66, Math.sin(a) * d - 0.08, i, i * 1.3, 0, 1.1, 0.95, 1),
      ),
    );
  }
  // The frame: two posts, a beam, two braces.
  for (const side of [-1, 1]) {
    parts.push(part(rbox(0.1, 0.6, 0.12, 0.018), TIMBER, xf(side * 0.27, 0.32, 0.4, 0, 0, side * 0.06)));
    parts.push(part(rbox(0.07, 0.2, 0.08, 0.012), TIMBER_DARK, xf(side * 0.19, 0.55, 0.41, 0, 0, side * -0.8)));
    // The pickaxes, crossed: handle and head.
    const pick = xf(0, 0.73, 0.47, -0.12, 0, side * 0.95);
    parts.push(part(cyl(0.017, 0.02, 0.5, 7), TIMBER, pick.clone()));
    parts.push(part(torus(0.17, 0.022, 6, 12, 1.5), IRON, pick.clone().multiply(xf(0, 0.07, 0, 0, 0, 0.82))));
  }
  parts.push(part(rbox(0.76, 0.12, 0.15, 0.022), TIMBER_DARK, xf(0, 0.66, 0.4, 0, 0, -0.02)));
  // A barrel of black powder, its hoops, and crystals pushing out of the rock.
  parts.push(part(cyl(0.1, 0.1, 0.24, 12), 0xa23a2c, xf(-0.45, 0.17, 0.33)));
  for (const y of [0.09, 0.25])
    parts.push(part(torus(0.102, 0.012, 5, 14), IRON, xf(-0.45, y, 0.33, Math.PI / 2, 0, 0)));
  for (const [x, z, h, lean] of [
    [0.45, 0.32, 0.36, -0.3],
    [0.53, 0.2, 0.26, -0.55],
    [0.4, 0.42, 0.2, -0.1],
    [-0.52, 0.02, 0.3, 0.5],
  ] as const) {
    parts.push(part(cyl(0, 0.055, h * 0.45, 6), CRYSTAL, xf(x, 0.05, z, 0.12, 0, lean).multiply(xf(0, h * 0.86, 0))));
    parts.push(
      part(cyl(0.055, 0.04, h * 0.65, 6), CRYSTAL, xf(x, 0.05, z, 0.12, 0, lean).multiply(xf(0, h * 0.32, 0))),
    );
  }
  const core = mergeParts([
    part(rbox(0.44, 0.5, 0.02, 0.008), 0xffffff, xf(0, 0.34, 0.38)),
    // The light it throws on the ground in front.
    part(cyl(0.2, 0.2, 0.012, 18), 0xffffff, xf(0, 0.104, 0.44, 0, 0, 0, 1, 1, 0.6)),
  ]);
  const nugget = [part(ball(0.14, 6, 5), 0xffffff, xf(0, 0, 0, 0.3, 0.2, 0.1, 1.15, 0.9, 0.95))];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    nugget.push(
      part(ball(0.075, 5, 4), 0xffffff, xf(Math.cos(a) * 0.12, 0.05 * Math.sin(i * 2.3), Math.sin(a) * 0.1, i, i, 0)),
    );
  }
  return {
    body: shadeVertical(mergeParts(parts), 0, 0.75, 0.62),
    core,
    orb: mergeParts(nugget),
    orbY: 1.14,
    coreY: 0.42,
    height: 1.3,
    glow: new Color(2.3, 1.25, 0.32),
    spark: new Color(1, 0.76, 0.3),
    crack: new Color(2.6, 1.2, 0.25),
    palette: [new Color(ROCK), new Color(ROCK_DARK), new Color(TIMBER), new Color(EARTH)],
    cracks: [
      crackAt(-0.36, 0.42, 0.24, -0.8, 0.3),
      crackAt(0.37, 0.42, 0.24, 0.85, -0.6),
      crackAt(-0.17, 0.74, 0.2, -0.35, 2.1, 0.9),
      crackAt(0.18, 0.78, 0.18, 0.45, 1.1, 0.9),
      crackAt(-0.52, 0.26, 0.0, -1.3, -0.7),
      crackAt(0.0, 0.67, 0.485, 0, 1.6, 0.7),
    ],
    rubble: buildRubble([ROCK, ROCK_DARK, TIMBER, EARTH]),
  };
}

/**
 * Montagna: an igloo of blocks of snow, its tunnel facing the camera with a cold
 * light at the end of it; crystals of ice around it, skis stuck in the snow behind,
 * and a great snowflake turning above.
 */
function buildIgloo(): GeneratorLook {
  const SNOW = 0xf0f6ff;
  const SNOW_BLUE = 0xd3e4f6;
  const SEAM = 0x86a8cc;
  const ICE = 0x8fd6f5;
  const SKI = 0xd8383c;
  const WOOD = 0x8a5a34;
  const R = 0.47;
  const parts: BufferGeometry[] = [part(cyl(0.5, 0.54, 0.09, 24), SNOW_BLUE, xf(0, 0.045, -0.04))];
  // Courses of blocks closing in on the top, over a dome of darker joints: an ellipse, TALL times as high as it is wide.
  const TALL = 1.32;
  parts.push(part(ball(R * 0.97, 24, 16), SEAM, xf(0, 0.09, -0.05, 0, 0, 0, 1, TALL, 1)));
  const courses = 5;
  for (let row = 0; row < courses; row++) {
    const step = ((Math.PI / 2) * 0.9) / courses;
    const up = (row + 0.5) * step;
    const count = Math.max(4, Math.round(12 * Math.cos(up)));
    const r = R * Math.cos(up);
    const y = 0.09 + R * TALL * Math.sin(up);
    // How far the wall leans back there, and how long a course is along it.
    const tilt = Math.atan2(Math.sin(up) / TALL, Math.cos(up));
    const tall = Math.hypot(R * Math.sin(up), R * TALL * Math.cos(up)) * step * 0.92;
    const width = 2 * r * Math.tan(Math.PI / count) * 0.93;
    for (let i = 0; i < count; i++) {
      const a = ((i + (row % 2) * 0.5) / count) * TAU + 0.26;
      // The tunnel goes in at the front.
      if (row < 3 && Math.cos(a) > 0.86) continue;
      parts.push(
        part(
          rbox(width, tall, 0.075, 0.022),
          (i + row) % 3 === 0 ? SNOW_BLUE : SNOW,
          xf(0, 0, -0.05, 0, a, 0).multiply(xf(0, y, r, -tilt, 0, 0)),
        ),
      );
    }
  }
  parts.push(part(cyl(0.09, 0.13, 0.06, 10), SNOW, xf(0, 0.71, -0.05)));
  // The tunnel: an arch of blocks standing out of the dome.
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * Math.PI;
    parts.push(
      part(
        rbox(0.1, 0.125, 0.24, 0.024),
        i % 2 === 0 ? SNOW : SNOW_BLUE,
        xf(Math.cos(a) * 0.25, 0.16 + Math.sin(a) * 0.25, 0.44, 0, 0, a),
      ),
    );
  }
  for (const side of [-1, 1]) parts.push(part(rbox(0.1, 0.15, 0.24, 0.024), SNOW, xf(side * 0.25, 0.07, 0.44)));
  // Two skis stuck in the snow behind it, one at each side, their tips curling.
  for (const side of [-1, 1]) {
    const m = xf(side * 0.36, 0.02, -0.36, -0.05, 0, side * -0.16);
    parts.push(part(rbox(0.075, 0.9, 0.022, 0.01), side < 0 ? SKI : 0xf2b33a, m.clone().multiply(xf(0, 0.45, 0))));
    parts.push(part(rbox(0.07, 0.13, 0.02, 0.009), SNOW, m.clone().multiply(xf(0, 0.95, 0.025, 0.42, 0, 0))));
    parts.push(part(rbox(0.09, 0.1, 0.04, 0.012), WOOD, m.clone().multiply(xf(0, 0.55, 0.012))));
  }
  // Crystals of ice pushing out of the snow.
  for (const [x, z, h, lean] of [
    [-0.46, 0.26, 0.34, 0.3],
    [-0.52, 0.12, 0.22, 0.5],
    [0.47, 0.28, 0.28, -0.35],
    [0.54, 0.08, 0.36, -0.28],
    [0.4, 0.42, 0.17, -0.2],
  ] as const) {
    parts.push(part(cyl(0, 0.055, h * 0.45, 6), ICE, xf(x, 0, z, 0.12, 0, lean).multiply(xf(0, h * 0.86, 0))));
    parts.push(part(cyl(0.055, 0.04, h * 0.65, 6), ICE, xf(x, 0, z, 0.12, 0, lean).multiply(xf(0, h * 0.32, 0))));
  }
  const core = mergeParts([
    // The light that fills the mouth of the tunnel and spills on the snow before it.
    part(cyl(0.2, 0.2, 0.02, 20), 0xffffff, xf(0, 0.17, 0.52, Math.PI / 2, 0, 0)),
    part(rbox(0.4, 0.17, 0.02, 0.005), 0xffffff, xf(0, 0.085, 0.52)),
    part(cyl(0.17, 0.17, 0.012, 18), 0xffffff, xf(0, 0.012, 0.6, 0, 0, 0, 1, 1, 0.6)),
  ]);
  const flake: BufferGeometry[] = [part(cyl(0.045, 0.045, 0.022, 6), 0xffffff, xf(0, 0, 0, Math.PI / 2, 0, 0))];
  for (let i = 0; i < 6; i++) {
    const arm = xf(0, 0, 0, 0, 0, (i / 6) * TAU);
    flake.push(part(rbox(0.026, 0.2, 0.02, 0.006), 0xffffff, arm.clone().multiply(xf(0, 0.11, 0))));
    for (const side of [-1, 1]) {
      flake.push(
        part(
          rbox(0.018, 0.075, 0.018, 0.005),
          0xffffff,
          arm.clone().multiply(xf(side * 0.026, 0.155, 0, 0, 0, side * -0.9)),
        ),
      );
    }
  }
  return {
    body: shadeVertical(mergeParts(parts), 0, 0.75, 0.66),
    core,
    orb: mergeParts(flake),
    orbY: 1.13,
    coreY: 0.42,
    height: 1.3,
    glow: new Color(0.36, 1.25, 2.3),
    spark: new Color(0.5, 0.85, 1),
    crack: new Color(0.3, 1.3, 2.5),
    palette: [new Color(SNOW), new Color(SNOW_BLUE), new Color(ICE), new Color(SEAM)],
    cracks: [
      crackAt(-0.33, 0.43, 0.28, -0.8, 0.3),
      crackAt(0.35, 0.4, 0.26, 0.85, -0.6),
      crackAt(-0.14, 0.62, 0.25, -0.35, 2.1, 0.9),
      crackAt(0.18, 0.59, 0.26, 0.45, 1.1, 0.9),
      crackAt(-0.5, 0.25, 0.06, -1.3, -0.7),
      crackAt(0.0, 0.45, 0.58, 0, 1.6, 0.7),
    ],
    rubble: buildRubble([SNOW, SNOW_BLUE, ICE, SNOW]),
  };
}

/** Deserto: an obelisk on a stepped sandstone shrine, a glowing eye carved in its face. */
function buildObelisk(): GeneratorLook {
  const SAND = 0xd6b47c;
  const SAND_DARK = 0xa98650;
  const GOLD = 0xe8b640;
  const LAPIS = 0x2c4f9e;
  const parts = [
    part(rbox(0.94, 0.12, 0.94, 0.02), SAND_DARK, xf(0, 0.06, 0)),
    part(rbox(0.72, 0.12, 0.72, 0.02), SAND, xf(0, 0.18, 0)),
    part(cyl(0.17, 0.25, 0.96, 4), SAND, xf(0, 0.72, 0, 0, Math.PI / 4, 0)),
    part(cyl(0.245, 0.25, 0.07, 4), LAPIS, xf(0, 0.31, 0, 0, Math.PI / 4, 0)),
    part(cyl(0.2, 0.205, 0.05, 4), GOLD, xf(0, 1.06, 0, 0, Math.PI / 4, 0)),
    part(cyl(0, 0.175, 0.18, 4), GOLD, xf(0, 1.29, 0, 0, Math.PI / 4, 0)),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      part(
        lathe(
          [
            [0, 0],
            [0.06, 0.01],
            [0.08, 0.08],
            [0.06, 0.16],
            [0.035, 0.18],
            [0, 0.2],
          ],
          10,
        ),
        side < 0 ? GOLD : SAND_DARK,
        xf(side * 0.36, 0.24, 0.32),
      ),
    );
    parts.push(part(ball(0.035, 8, 6), GOLD, xf(side * 0.36, 0.46, 0.32)));
  }
  const core = mergeParts([
    part(ball(0.1, 14, 8), 0xffffff, xf(0, 0.8, 0.15, 0, 0, 0, 1.25, 0.62, 0.25)),
    part(rbox(0.024, 0.16, 0.02, 0.008), 0xffffff, xf(0.02, 0.66, 0.155, 0, 0, 0.25)),
    part(rbox(0.12, 0.02, 0.02, 0.008), 0xffffff, xf(0.1, 0.735, 0.155, 0, 0, -0.35)),
    part(cyl(0.05, 0.05, 0.02, 14), 0xffffff, xf(0, 0.98, 0.135, Math.PI / 2, 0, 0)),
  ]);
  return {
    body: shadeVertical(mergeParts(parts), 0, 1.0, 0.6),
    core,
    orb: null,
    orbY: 0,
    coreY: 0.82,
    height: 1.4,
    glow: new Color(2.3, 1.45, 0.42),
    spark: new Color(1, 0.78, 0.35),
    crack: new Color(2.3, 1.45, 0.42),
    palette: [new Color(SAND), new Color(SAND_DARK), new Color(GOLD)],
    cracks: [
      crackAt(-0.06, 0.48, 0.17, 0, 0.3),
      crackAt(0.08, 0.95, 0.135, 0, -0.4),
      crackAt(0.17, 0.6, 0.02, Math.PI / 2, 1.2),
      crackAt(-0.17, 0.75, 0.0, -Math.PI / 2, -0.8),
      crackAt(0.25, 0.18, 0.37, 0, 1.5, 0.8),
      crackAt(-0.06, 0.58, 0.165, 0, 2.8),
    ],
    rubble: buildRubble([SAND, SAND_DARK, SAND, GOLD]),
  };
}

/** Astronave: a dark hatchery cradle whose three claws hold a glowing alien egg. */
function buildHatchery(): GeneratorLook {
  const HULL = 0x4c4868;
  const HULL_DARK = 0x2e2b42;
  const CHROME = 0xbac0d2;
  const VIOLET = 0x8a5be0;
  const parts = [
    part(cyl(0.44, 0.47, 0.12, 24), HULL_DARK, xf(0, 0.06, 0)),
    part(torus(0.41, 0.035, 8, 32), CHROME, xf(0, 0.13, 0, Math.PI / 2)),
    part(cyl(0.3, 0.36, 0.1, 20), HULL, xf(0, 0.17, 0)),
  ];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 6;
    const claw = new Matrix4()
      .makeTranslation(Math.cos(a) * 0.36, 0.2, Math.sin(a) * 0.36)
      .multiply(new Matrix4().makeRotationY(-a))
      .multiply(new Matrix4().makeRotationZ(0.2));
    parts.push(part(rbox(0.09, 0.66, 0.13, 0.04), HULL, claw.clone().multiply(xf(0, 0.33, 0))));
    parts.push(part(ball(0.05, 8, 6), VIOLET, claw.clone().multiply(xf(0, 0.68, 0))));
    parts.push(part(rbox(0.03, 0.4, 0.14, 0.01), CHROME, claw.clone().multiply(xf(0.045, 0.3, 0))));
  }
  const core = mergeParts([part(ball(0.25, 18, 14), 0xffffff, xf(0, 0.52, 0, 0, 0, 0, 1, 1.38, 1))]);
  return {
    body: shadeVertical(mergeParts(parts), 0, 0.8, 0.55),
    core,
    orb: null,
    orbY: 0,
    coreY: 0.52,
    height: 1.0,
    glow: new Color(0.5, 1.95, 2.5),
    spark: new Color(0.42, 0.95, 1),
    crack: new Color(0.1, 0.03, 0.22),
    palette: [new Color(HULL), new Color(CHROME), new Color(VIOLET)],
    cracks: [0.15, -0.5, 0.75, -0.95, 0.4, -0.2].map((a, i) =>
      crackAt(Math.sin(a) * 0.25, 0.42 + (i % 3) * 0.14, Math.cos(a) * 0.25, a, i * 1.1, 0.8),
    ),
    rubble: buildRubble([HULL, HULL_DARK, CHROME, VIOLET]),
  };
}

/**
 * Castello: the coffin of the Count, standing open in a gothic arch of black
 * stone: mahogany edged in gold, a lining of crimson satin that glows, the lid
 * leaning aside with its gold cross, a bat of gold spread over the arch, a tall
 * candle on each side.
 */
function buildCoffin(): GeneratorLook {
  const STONE = 0x6e6484;
  const STONE_DARK = 0x443b58;
  const WOOD = 0x8a3a2c;
  const WOOD_DARK = 0x5a2320;
  const GOLD = 0xe6b04a;
  const WAX = 0xf4ead8;
  /** The outline of a coffin: narrow at the head, wide at the shoulders, narrow at the feet. */
  const casket = (width: number, height: number, depth: number, color: number, at: Matrix4): BufferGeometry => {
    const w = width / 2;
    const shape = new Shape([
      new Vector2(-w * 0.62, height),
      new Vector2(-w, height * 0.72),
      new Vector2(-w * 0.6, 0),
      new Vector2(w * 0.6, 0),
      new Vector2(w, height * 0.72),
      new Vector2(w * 0.62, height),
    ]);
    return part(new ExtrudeGeometry(shape, { depth, bevelEnabled: false }), color, at);
  };
  const parts: BufferGeometry[] = [
    part(rbox(0.94, 0.12, 0.86, 0.03), STONE_DARK, xf(0, 0.06, 0)),
    part(rbox(0.8, 0.08, 0.7, 0.025), STONE, xf(0, 0.15, 0)),
    // The arch behind: two pillars and a pointed top.
    part(rbox(0.13, 0.86, 0.2, 0.025), STONE, xf(-0.36, 0.6, -0.22)),
    part(rbox(0.13, 0.86, 0.2, 0.025), STONE, xf(0.36, 0.6, -0.22)),
    part(rbox(0.17, 0.07, 0.24, 0.02), STONE_DARK, xf(-0.36, 1.03, -0.22)),
    part(rbox(0.17, 0.07, 0.24, 0.02), STONE_DARK, xf(0.36, 1.03, -0.22)),
    part(rbox(0.13, 0.52, 0.18, 0.025), STONE, xf(-0.19, 1.22, -0.22, 0, 0, -0.82)),
    part(rbox(0.13, 0.52, 0.18, 0.025), STONE, xf(0.19, 1.22, -0.22, 0, 0, 0.82)),
    part(rbox(0.6, 1.0, 0.06, 0.02), STONE_DARK, xf(0, 0.66, -0.28)),
    // The coffin: gold edge, mahogany, a dark inside.
    casket(0.62, 0.98, 0.16, WOOD, xf(0, 0.19, -0.16, -0.06, 0, 0)),
    casket(0.665, 1.02, 0.03, GOLD, xf(0, 0.18, -0.035, -0.06, 0, 0)),
    casket(0.52, 0.88, 0.02, WOOD_DARK, xf(0, 0.235, 0.0, -0.06, 0, 0)),
    // The lid, leaning on the right pillar.
    casket(0.44, 0.76, 0.05, WOOD, xf(0.36, 0.19, 0.18, -0.24, 0.42, -0.1)),
    casket(0.36, 0.66, 0.02, WOOD_DARK, xf(0.385, 0.225, 0.222, -0.24, 0.42, -0.1)),
    part(rbox(0.035, 0.34, 0.02, 0.006), GOLD, xf(0.435, 0.6, 0.165, -0.24, 0.42, -0.1)),
    part(rbox(0.17, 0.035, 0.02, 0.006), GOLD, xf(0.437, 0.67, 0.15, -0.24, 0.42, -0.1)),
    // The crest: a bat of gold with its wings spread over the point of the arch.
    part(ball(0.06, 10, 8), GOLD, xf(0, 1.44, -0.16, 0, 0, 0, 1, 1.25, 0.8)),
    part(ball(0.048, 10, 8), GOLD, xf(0, 1.52, -0.13)),
    part(cyl(0, 0.018, 0.06, 5), GOLD, xf(-0.027, 1.575, -0.13, 0, 0, 0.2)),
    part(cyl(0, 0.018, 0.06, 5), GOLD, xf(0.027, 1.575, -0.13, 0, 0, -0.2)),
  ];
  for (const side of [-1, 1]) {
    for (const [dx, dy, length, tilt] of [
      [0.13, 0.06, 0.24, 0.5],
      [0.14, 0.01, 0.22, 0.1],
      [0.11, -0.03, 0.16, -0.35],
    ] as const) {
      parts.push(part(rbox(length, 0.035, 0.022, 0.01), GOLD, xf(side * dx, 1.45 + dy, -0.16, 0, 0, side * tilt)));
    }
    parts.push(part(cyl(0.05, 0.065, 0.05, 10), GOLD, xf(side * 0.37, 0.215, side < 0 ? 0.2 : -0.02)));
  }
  parts.push(part(cyl(0.032, 0.036, 0.36, 9), WAX, xf(-0.37, 0.41, 0.2)));
  const core = mergeParts([
    // The satin inside, quilted: rows of soft cushions.
    ...[0, 1, 2, 3, 4].flatMap((row) =>
      (row % 2 === 0 ? [-0.075, 0.075] : [-0.13, 0, 0.13]).map((x) =>
        part(
          ball(0.078, 10, 8),
          0xffffff,
          xf(x * (row > 2 ? 1.15 : 1), 0.36 + row * 0.15, 0.03 - row * 0.009, 0, 0, 0, 1, 1.05, 0.34),
        ),
      ),
    ),
    part(ball(0.026, 8, 6), 0xffffff, xf(-0.37, 0.635, 0.2, 0, 0, 0, 1, 1.9, 1)),
    part(ball(0.014, 6, 4), 0xffffff, xf(-0.018, 1.53, -0.088)),
    part(ball(0.014, 6, 4), 0xffffff, xf(0.018, 1.53, -0.088)),
  ]);
  return {
    body: shadeVertical(mergeParts(parts), 0, 1.2, 0.6),
    core,
    orb: null,
    orbY: 0,
    coreY: 0.66,
    height: 1.6,
    glow: new Color(2.3, 0.34, 0.5),
    spark: new Color(1, 0.22, 0.32),
    crack: new Color(2.4, 0.5, 0.6),
    palette: [new Color(WOOD), new Color(STONE), new Color(GOLD), new Color(0xc81e3c)],
    cracks: [
      crackAt(-0.36, 0.75, -0.115, 0, 0.4),
      crackAt(-0.27, 0.95, 0.0, 0, -0.5, 0.9),
      crackAt(0.36, 0.42, 0.275, 0.42, 1.0, 0.9),
      crackAt(0.24, 1.2, -0.125, 0, -0.7),
      crackAt(-0.22, 1.24, -0.125, 0, 2.2),
      crackAt(-0.2, 0.06, 0.435, 0, 1.6, 0.8),
    ],
    rubble: buildRubble([WOOD, STONE, GOLD, STONE_DARK]),
  };
}

/** Laboratorio: the core of an AI, a steel cabinet with a big red lens, vents and hazard stripes. */
function buildAiCore(): GeneratorLook {
  const STEEL = 0x8f96a4;
  const STEEL_DARK = 0x3f4551;
  const ORANGE = 0xf08a2c;
  const BLACK = 0x22252b;
  const parts = [
    part(rbox(0.92, 0.12, 0.92, 0.03), STEEL_DARK, xf(0, 0.06, 0)),
    part(rbox(0.68, 0.92, 0.58, 0.06), STEEL, xf(0, 0.58, -0.02)),
    part(rbox(0.74, 0.08, 0.64, 0.03), STEEL_DARK, xf(0, 1.08, -0.02)),
    part(cyl(0.23, 0.23, 0.06, 24), BLACK, xf(0, 0.66, 0.28, Math.PI / 2, 0, 0)),
    part(torus(0.215, 0.026, 8, 28), STEEL_DARK, xf(0, 0.66, 0.31)),
    part(cyl(0.018, 0.018, 0.3, 6), STEEL_DARK, xf(-0.22, 1.26, -0.1)),
    part(cyl(0.018, 0.018, 0.2, 6), STEEL_DARK, xf(0.24, 1.21, 0.05)),
    part(ball(0.04, 8, 6), ORANGE, xf(-0.22, 1.42, -0.1)),
    part(ball(0.035, 8, 6), ORANGE, xf(0.24, 1.32, 0.05)),
  ];
  for (let i = 0; i < 6; i++) {
    parts.push(
      part(rbox(0.12, 0.05, 0.02, 0.005), i % 2 === 0 ? ORANGE : BLACK, xf(-0.3 + i * 0.12, 0.06, 0.465, 0, 0, 0.5)),
    );
  }
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      parts.push(part(rbox(0.02, 0.035, 0.38, 0.008), STEEL_DARK, xf(side * 0.345, 0.38 + i * 0.12, -0.02)));
    }
  }
  const core = mergeParts([
    part(cyl(0.155, 0.155, 0.03, 24), 0xffffff, xf(0, 0.66, 0.315, Math.PI / 2, 0, 0)),
    part(rbox(0.44, 0.03, 0.012, 0.006), 0xffffff, xf(0, 0.98, 0.27)),
    part(rbox(0.44, 0.03, 0.012, 0.006), 0xffffff, xf(0, 0.34, 0.27)),
  ]);
  const orb = mergeParts([
    part(torus(0.25, 0.012, 6, 32, Math.PI * 1.2), 0xffffff, xf(0, 0, 0)),
    part(ball(0.025, 6, 4), 0xffffff, xf(0.25, 0, 0)),
  ]);
  return {
    body: shadeVertical(mergeParts(parts), 0, 1.1, 0.6),
    core,
    orb,
    orbY: 0.66,
    coreY: 0.66,
    height: 1.45,
    glow: new Color(2.4, 0.5, 0.28),
    spark: new Color(1, 0.45, 0.22),
    crack: new Color(2.4, 0.9, 0.3),
    palette: [new Color(STEEL), new Color(STEEL_DARK), new Color(ORANGE)],
    cracks: [
      crackAt(-0.22, 0.9, 0.275, 0, 0.4),
      crackAt(0.24, 0.4, 0.275, 0, -0.5),
      crackAt(0.345, 0.75, 0.05, Math.PI / 2, 1.0),
      crackAt(-0.345, 0.55, -0.1, -Math.PI / 2, -0.7),
      crackAt(0.2, 0.92, 0.275, 0, 2.2),
      crackAt(-0.25, 0.3, 0.275, 0, 1.6),
    ],
    rubble: buildRubble([STEEL, STEEL_DARK, ORANGE, BLACK]),
  };
}

const BUILDERS: Readonly<Record<EnemyKind, () => GeneratorLook>> = {
  zombie: buildCrypt,
  ghost: buildMirror,
  pulcinella: buildTeatrino,
  slime: buildCauldron,
  snowman: buildIgloo,
  mole: buildShaft,
  mummy: buildObelisk,
  alien: buildHatchery,
  vampire: buildCoffin,
  robot: buildAiCore,
};

// ───────────────────────────── the view ─────────────────────────────

export interface GeneratorProbe {
  kind: EnemyKind;
  cx: number;
  cy: number;
  hp: number;
  maxHp: number;
  /** Is the model on stage (false once destroyed)? */
  standing: boolean;
  rubble: boolean;
  /** 0..1: how far it has gathered its next enemy. */
  charge: number;
  cracks: number;
  x: number;
  z: number;
}

export class GeneratorView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly looks = new Map<EnemyKind, GeneratorLook>();
  private readonly crackGeometry = buildCrack();
  private readonly bodyMaterial = new MeshPhongMaterial({ vertexColors: true, shininess: 26, specular: 0x302c3a });
  private readonly coreMaterial = new MeshBasicMaterial({ color: new Color() });
  private readonly crackMaterial = new MeshBasicMaterial({ color: new Color() });
  private readonly root = new Group();
  private readonly frame = new Group();
  private readonly body = new Mesh(undefined, this.bodyMaterial);
  private readonly core = new Mesh(undefined, this.coreMaterial);
  private readonly orb = new Mesh(undefined, this.coreMaterial);
  private readonly cracks: Mesh[] = [];
  private readonly rubble = new Mesh(undefined, this.bodyMaterial);
  private readonly auraTexture = paintAura(256);
  private readonly auraMaterial = new MeshBasicMaterial({
    map: this.auraTexture,
    color: new Color(),
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly aura = new Mesh(new PlaneGeometry(AURA_SIZE, AURA_SIZE).rotateX(-Math.PI / 2), this.auraMaterial);
  /** Seconds since it was destroyed (the rubble smokes for a while). */
  private ruin = SMOULDER_SECONDS;
  private look: GeneratorLook | null = null;
  private kind: EnemyKind = 'zombie';
  private cx = 0;
  private cy = 0;
  private hp = 0;
  private maxHp = 1;
  private cooldown = 0;
  private standing = false;
  private charge = 0;
  private hit = 0;
  private flare = 0;
  private flicker = 0;
  private wispIn = 0;
  private moteIn = 0;
  private time = 0;
  /** Reduced motion: no shaking, no flicker. */
  calm = false;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
    for (let i = 0; i < CRACK_COUNT; i++) {
      const crack = new Mesh(this.crackGeometry, this.crackMaterial);
      crack.matrixAutoUpdate = false;
      crack.visible = false;
      this.cracks.push(crack);
    }
    this.body.receiveShadow = true;
    this.rubble.receiveShadow = true;
    this.frame.add(this.body, this.core, this.orb, ...this.cracks);
    this.frame.scale.setScalar(SCALE);
    this.rubble.scale.setScalar(SCALE);
    this.aura.position.y = 0.014;
    this.aura.renderOrder = 2;
    this.root.add(this.frame, this.rubble, this.aura);
    this.root.visible = false;
    scene.add(this.root);
  }

  setShadows(enabled: boolean): void {
    this.body.castShadow = enabled;
    this.rubble.castShadow = enabled;
  }

  private lookOf(kind: EnemyKind): GeneratorLook {
    let look = this.looks.get(kind);
    if (!look) {
      look = BUILDERS[kind]();
      this.looks.set(kind, look);
    }
    return look;
  }

  /** A new round: on stage when the map has a generator, standing or already in ruins. */
  startRound(state: GameState, arena: ArenaView): void {
    const generator = state.adventure?.generator ?? null;
    this.time = 0;
    this.hit = 0;
    this.flare = 0;
    this.flicker = 0;
    this.ruin = SMOULDER_SECONDS;
    if (!generator) {
      this.root.visible = false;
      this.look = null;
      return;
    }
    const look = this.lookOf(generator.kind);
    this.look = look;
    this.kind = generator.kind;
    this.cx = generator.cx;
    this.cy = generator.cy;
    this.maxHp = Math.max(1, generator.maxHp);
    this.body.geometry = look.body;
    this.core.geometry = look.core;
    this.orb.geometry = look.orb ?? look.core;
    this.orb.visible = look.orb !== null;
    this.rubble.geometry = look.rubble;
    this.crackMaterial.color.copy(look.crack);
    look.cracks.forEach((matrix, i) => {
      const crack = this.cracks[i];
      if (crack) crack.matrix.copy(matrix);
    });
    this.root.position.set(arena.cellX(generator.cx), 0, arena.cellZ(generator.cy));
    this.root.visible = true;
    this.read(state);
    this.charge = this.chargeTarget();
  }

  private read(state: GameState): void {
    const generator = state.adventure?.generator;
    if (!generator) return;
    this.hp = generator.hp;
    this.cooldown = generator.cooldown;
    this.standing = generator.hp > 0;
    this.frame.visible = this.standing;
    this.aura.visible = this.standing;
    this.rubble.visible = !this.standing;
    const damage = 1 - this.hp / this.maxHp;
    const shown = this.standing ? Math.min(CRACK_COUNT, Math.ceil(damage * CRACK_COUNT - 1e-6)) : 0;
    this.cracks.forEach((crack, i) => {
      crack.visible = i < shown;
    });
  }

  private chargeTarget(): number {
    if (!this.standing) return 0;
    return clamp01(1 - this.cooldown / CHARGE_TICKS);
  }

  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView): void {
    const look = this.look;
    if (!look) return;
    this.read(state);
    const x = arena.cellX(this.cx);
    const z = arena.cellZ(this.cy);
    const coreY = look.coreY * SCALE;
    for (const event of events) {
      if (event.type === 'generatorHit') {
        this.hit = HIT_SECONDS;
        this.effects.generatorHit(x, coreY, z, look.palette, look.spark);
      } else if (event.type === 'generatorDestroyed') {
        this.hit = 0;
        this.ruin = 0;
        this.effects.generatorBurst(x, coreY, z, look.palette, look.spark);
      } else if (event.type === 'enemySpawned') {
        this.flare = SPAWN_FLARE_SECONDS;
        this.charge = 0;
        this.effects.enemySpawn(
          arena.cellX(event.fromX),
          coreY,
          arena.cellZ(event.fromY),
          arena.cellX(event.x),
          arena.cellZ(event.y),
          look.spark,
        );
      }
    }
  }

  /** Shows the hidden parts for a moment, so that their shaders get compiled; returns the undo. */
  prepare(): () => void {
    if (!this.look) return () => undefined;
    const hidden = [this.frame, this.rubble, this.aura, ...this.cracks].filter((object) => !object.visible);
    for (const object of hidden) object.visible = true;
    return () => {
      for (const object of hidden) object.visible = false;
    };
  }

  probe(): GeneratorProbe | null {
    if (!this.look) return null;
    return {
      kind: this.kind,
      cx: this.cx,
      cy: this.cy,
      hp: this.hp,
      maxHp: this.maxHp,
      standing: this.frame.visible && this.root.visible,
      rubble: this.rubble.visible,
      charge: this.charge,
      cracks: this.cracks.filter((crack) => crack.visible).length,
      x: this.root.position.x,
      z: this.root.position.z,
    };
  }

  update(dt: number): void {
    const look = this.look;
    if (!look || !this.root.visible) return;
    this.time += dt;
    const time = this.time;
    if (!this.standing) {
      const x = this.root.position.x;
      const z = this.root.position.z;
      this.effects.blobs.add(x, z, 0.6 * SCALE);
      // The rubble smokes for a while, less and less.
      this.ruin += dt;
      if (this.ruin < SMOULDER_SECONDS) {
        this.wispIn -= dt * 5 * (1 - this.ruin / SMOULDER_SECONDS);
        if (this.wispIn <= 0) {
          this.wispIn += 1;
          this.effects.generatorWisp(x, 0.2, z, look.spark);
        }
      }
      return;
    }
    this.charge = damp(this.charge, this.chargeTarget(), 8, dt);
    this.hit = Math.max(0, this.hit - dt);
    this.flare = Math.max(0, this.flare - dt);
    const hit = this.hit / HIT_SECONDS;
    const damage = 1 - this.hp / this.maxHp;
    const charge = this.charge;

    // Shaken by a hit, trembling as the next enemy comes through.
    const shake = this.calm ? 0 : hit * 0.06 + charge * charge * 0.012;
    this.frame.position.set(Math.sin(time * 71) * shake, 0, Math.cos(time * 63) * shake);
    this.frame.rotation.set(Math.sin(time * 53) * shake * 0.6, 0, Math.cos(time * 47) * shake * 0.6);

    // The glow: a slow breath, brighter as the charge builds, a flare when an enemy leaves, white on a hit.
    if (!this.calm && damage > 0 && this.flicker <= 0 && this.rng.next() < damage * dt * 3) {
      this.flicker = 0.05 + this.rng.next() * 0.08;
    }
    this.flicker = Math.max(0, this.flicker - dt);
    const breath = 0.5 + 0.5 * Math.sin(time * (2 + 6 * charge));
    let level = 0.55 + 0.2 * breath + 0.75 * charge * charge + 1.2 * (this.flare / SPAWN_FLARE_SECONDS);
    if (this.flicker > 0) level *= 0.2;
    _color
      .copy(look.glow)
      .multiplyScalar(level)
      .lerp(_white, Math.min(1, hit * 1.4) * 0.8);
    if (hit > 0) _color.multiplyScalar(1 + hit * 1.5);
    this.coreMaterial.color.copy(_color);
    this.crackMaterial.color.copy(look.crack).multiplyScalar(0.7 + 0.5 * breath + hit);
    // The ring on the floor: turning, faster and brighter as the next enemy is due.
    this.aura.rotation.y = this.calm ? 0 : -time * (0.35 + 2.2 * charge * charge);
    const auraLevel =
      0.22 + 0.1 * breath + 0.45 * charge * charge + 0.6 * (this.flare / SPAWN_FLARE_SECONDS) + hit * 0.4;
    this.auraMaterial.color.copy(look.glow).multiplyScalar(auraLevel);

    // The kind's own motion of its glowing part.
    switch (this.kind) {
      case 'slime':
        this.core.scale.set(1, 1 + 0.25 * Math.sin(time * 3.2) + charge * 0.4, 1);
        this.core.position.y = (this.core.scale.y - 1) * -0.6;
        break;
      case 'alien': {
        const pulse = 1 + 0.04 * Math.sin(time * (2.5 + 7 * charge)) + charge * 0.06;
        this.core.scale.set(pulse, pulse, pulse);
        this.core.position.y = (1 - pulse) * 0.52;
        break;
      }
      case 'zombie':
        this.core.scale.set(1 + 0.04 * Math.sin(time * 4.1), 1, 1);
        break;
      default:
        this.core.scale.set(1, 1, 1);
        this.core.position.y = 0;
    }
    if (look.orb) {
      if (this.kind === 'robot') {
        this.orb.position.set(0, look.orbY, 0.33);
        this.orb.rotation.set(0, 0, time * (1.2 + 5 * charge));
      } else {
        this.orb.position.set(0, look.orbY + Math.sin(time * 1.6) * 0.05, 0);
        this.orb.rotation.set(0, time * (0.9 + 3 * charge), 0);
        const s = easeOutBack(clamp01(1 - this.flare / SPAWN_FLARE_SECONDS)) * 0.25 + 0.75;
        this.orb.scale.setScalar(s);
      }
    }

    const x = this.root.position.x;
    const z = this.root.position.z;
    // Motes drawn in while it charges; smoke and sparks from a damaged one.
    this.moteIn -= dt * charge * charge * 14;
    if (this.moteIn <= 0) {
      this.moteIn += 1;
      if (charge > 0.2) this.effects.generatorMote(x, look.coreY * SCALE, z, look.spark);
    }
    this.wispIn -= dt * damage * 4;
    if (this.wispIn <= 0) {
      this.wispIn += 1;
      if (damage > 0) this.effects.generatorWisp(x, look.height * SCALE * (0.6 + this.rng.next() * 0.4), z, look.spark);
    }
    this.effects.blobs.add(x, z, 0.95 * SCALE);
  }

  dispose(): void {
    this.scene.remove(this.root);
    for (const look of this.looks.values()) {
      look.body.dispose();
      look.core.dispose();
      look.orb?.dispose();
      look.rubble.dispose();
    }
    this.looks.clear();
    this.crackGeometry.dispose();
    this.bodyMaterial.dispose();
    this.coreMaterial.dispose();
    this.crackMaterial.dispose();
    this.aura.geometry.dispose();
    this.auraMaterial.dispose();
    this.auraTexture.dispose();
  }
}
