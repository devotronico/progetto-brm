/**
 * "Villa" (world 2 of the adventure, the ghosts): the ballroom of a haunted
 * villa with its roof torn off, by moonlight. A checkered marble floor inlaid
 * with brass, low walls of damask and dark wood, grandfather clocks for
 * pillars, steamer trunks for crates; around it portraits whose eyes glow, tall
 * windows, a fireplace burning blue, a grand piano, suits of armour and candles
 * that float by themselves; the hedge maze of the gardens lies below in the fog.
 */
import { PlaneGeometry, type BufferGeometry, type Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import type { Rng } from '../../core/math';
import { ball, cyl, dome, lathe, mergeParts, part, rbox, shadeVertical, torus, xf } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintAshlar, paintDeck, paintMarble, paintTrunkSide, paintWainscot } from '../painters';
import {
  createTileGeometry,
  paintedMaterial,
  tileMaterials,
  type KitEnv,
  type StageLayout,
  type ThemeKit,
  type ThemeSpec,
} from '../themeKit';
import { brighten, Dressing, glowMaterial, haloTexture } from './dressing';

const SPEC: ThemeSpec = {
  id: 'villa',
  sky: {
    zenith: 0x0b0720,
    upper: 0x211745,
    horizon: 0x57407e,
    glow: 0xb7a0ff,
    haze: 0x3a3160,
    nadir: 0x0f0b22,
    stars: 1.1,
    orb: { color: 0xf0eaff, size: 0.15, ring: false },
  },
  light: {
    keyColor: 0xd9d6ff,
    keyIntensity: 2.45,
    hemiSky: 0x9d92e6,
    hemiGround: 0x5a3f5c,
    hemiIntensity: 1.85,
    rimColor: 0xff9ad0,
    rimIntensity: 0.6,
  },
  ground: 'maze',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.66, 0.57, 0.74],
  floorTurn: 'random',
  crateDebris: [0x9a5a34, 0x6a3a26, 0xc89a5a, 0xd8a648],
  festive: false,
  bulbs: [],
  pennants: [],
};

const WOOD = 0x5a3444;
const WOOD_LIGHT = 0x7c4c58;
const WOOD_DARK = 0x33202e;
/** The clocks are of the same dark plum wood as the walls, a shade lighter: brown is for the trunks. */
const PLUM = 0x6a3d5c;
const PLUM_LIGHT = 0x835072;
const GOLD = 0xd8a648;
const GOLD_DARK = 0x8f652a;
const BRASS = 0xb8863c;
const WAX = 0xf0e8d4;
const STEEL = 0x8d93ac;
const STEEL_DARK = 0x4c5068;
const VELVET = 0x7c1f42;
const VELVET_DARK = 0x521430;
const MARBLE = 0xcfc4d8;
const FLAME = 0xffc068;
const COLD_FLAME = 0x7ab0ff;
const MOONLIGHT = 0x9fb4ff;
const GAZE = 0xff5a8c;
const BONE = 0xe8e0cc;
const PAPER = 0x4a2f63;

/** A flame at (x, y, z): warm like a candle, or cold and blue. */
function flame(d: Dressing, x: number, y: number, z: number, size = 0.034, color = FLAME, halo = 0.55): void {
  d.glowing.push(brighten(part(ball(size, 8, 6), color, xf(x, y, z, 0, 0, 0, 1, 1.75, 1)), 1.7));
  d.halo(x, y, z, color === FLAME ? 0xff9a40 : color, halo);
}

/** A candelabrum standing on the floor: a stem on three feet and five candles, the middle one higher. */
function candelabrum(d: Dressing, x: number, z: number, yaw: number, height = 0.86): void {
  d.solid.push(part(cyl(0.03, 0.14, 0.07, 9), BRASS, xf(x, 0.035, z)));
  d.solid.push(part(cyl(0.018, 0.026, height, 8), BRASS, xf(x, height / 2, z)));
  d.solid.push(part(ball(0.045, 8, 6), GOLD, xf(x, height * 0.55, z)));
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  d.solid.push(part(torus(0.2, 0.014, 5, 16, Math.PI), BRASS, xf(x, height + 0.02, z, 0, yaw, Math.PI)));
  d.solid.push(part(torus(0.1, 0.012, 5, 12, Math.PI), BRASS, xf(x, height + 0.02, z, 0, yaw, Math.PI)));
  for (const [off, lift] of [
    [-0.2, 0],
    [-0.1, 0.02],
    [0, 0.09],
    [0.1, 0.02],
    [0.2, 0],
  ] as const) {
    const cx = x + off * c;
    const cz = z - off * s;
    d.solid.push(part(cyl(0.02, 0.022, 0.12, 7), WAX, xf(cx, height + 0.07 + lift, cz)));
    flame(d, cx, height + 0.165 + lift, cz, 0.024, FLAME, off === 0 ? 0.8 : 0.32);
  }
}

/** A suit of armour on its plinth, a halberd in its hand, facing +Z turned by `yaw`; a light in its visor. */
function armour(d: Dressing, x: number, z: number, yaw: number): void {
  const m = xf(x, 0, z, 0, yaw, 0);
  const solid = [
    part(rbox(0.42, 0.14, 0.42, 0.03), MARBLE, xf(0, 0.07, 0)),
    part(rbox(0.1, 0.34, 0.12, 0.04), STEEL, xf(-0.075, 0.31, 0)),
    part(rbox(0.1, 0.34, 0.12, 0.04), STEEL, xf(0.075, 0.31, 0)),
    part(cyl(0.15, 0.17, 0.1, 10), STEEL_DARK, xf(0, 0.5, 0)),
    part(
      lathe(
        [
          [0, 0.5],
          [0.11, 0.52],
          [0.165, 0.7],
          [0.1, 0.84],
          [0, 0.86],
        ],
        12,
      ),
      STEEL,
    ),
    part(ball(0.075, 8, 6), STEEL, xf(-0.185, 0.78, 0)),
    part(ball(0.075, 8, 6), STEEL, xf(0.185, 0.78, 0)),
    part(cyl(0.04, 0.035, 0.26, 8), STEEL_DARK, xf(-0.2, 0.62, 0.02, 0, 0, -0.08)),
    part(cyl(0.04, 0.035, 0.24, 8), STEEL_DARK, xf(0.21, 0.63, 0.05, -0.5, 0, 0.08)),
    part(ball(0.105, 12, 9), STEEL, xf(0, 0.965, 0, 0, 0, 0, 0.92, 1.12, 1)),
    part(rbox(0.15, 0.022, 0.05, 0.008), 0x14121c, xf(0, 0.985, 0.088)),
    part(cyl(0.006, 0.03, 0.16, 6), VELVET, xf(0, 1.14, -0.04, -0.4, 0, 0)),
    // The halberd.
    part(cyl(0.014, 0.014, 1.3, 6), WOOD, xf(0.24, 0.72, 0.14)),
    part(rbox(0.16, 0.16, 0.02, 0.01), STEEL, xf(0.3, 1.24, 0.14, 0, 0, Math.PI / 4)),
    part(cyl(0, 0.022, 0.16, 5), STEEL, xf(0.24, 1.44, 0.14)),
  ];
  const lit = [-0.036, 0.036].map((ex) => brighten(part(ball(0.013, 6, 4), COLD_FLAME, xf(ex, 0.985, 0.112)), 2));
  for (const g of solid) d.solid.push(g.applyMatrix4(m));
  for (const g of lit) d.glowing.push(g.applyMatrix4(m));
  d.halo(x + Math.sin(yaw) * 0.12, 0.985, z + Math.cos(yaw) * 0.12, COLD_FLAME, 0.25);
}

/** A high-backed chair, facing +Z turned by `yaw`. */
function chair(d: Dressing, x: number, z: number, yaw: number): void {
  const m = xf(x, 0, z, 0, yaw, 0);
  const parts = [
    part(rbox(0.32, 0.06, 0.32, 0.02), VELVET, xf(0, 0.29, 0)),
    part(rbox(0.32, 0.5, 0.05, 0.02), WOOD, xf(0, 0.55, -0.15)),
    part(rbox(0.22, 0.34, 0.03, 0.015), VELVET, xf(0, 0.55, -0.12)),
    part(ball(0.04, 8, 6), GOLD, xf(0, 0.82, -0.15)),
  ];
  for (const lx of [-0.13, 0.13]) {
    for (const lz of [-0.13, 0.13]) parts.push(part(cyl(0.02, 0.016, 0.27, 6), WOOD_DARK, xf(lx, 0.135, lz)));
  }
  for (const g of parts) d.solid.push(g.applyMatrix4(m));
}

/** A grand piano with its lid up and its keys showing, facing +Z turned by `yaw`: the waltz comes from there. */
function piano(d: Dressing, x: number, z: number, yaw: number): void {
  const m = xf(x, 0, z, 0, yaw, 0);
  const BLACK = 0x241a2c;
  const parts: BufferGeometry[] = [
    part(rbox(0.94, 0.17, 0.42, 0.03), BLACK, xf(0, 0.44, 0.18)),
    part(cyl(0.3, 0.3, 0.17, 20), BLACK, xf(-0.17, 0.44, -0.2, 0, 0, 0, 1, 1, 1.25)),
    part(rbox(0.6, 0.17, 0.5, 0.03), BLACK, xf(-0.17, 0.44, -0.08)),
    part(rbox(0.86, 0.025, 0.12, 0.008), BONE, xf(0, 0.5, 0.4)),
    // The lid, propped open.
    part(rbox(0.72, 0.03, 0.7, 0.015), WOOD_DARK, xf(-0.3, 0.75, -0.1, 0, 0, 0.75)),
    part(cyl(0.01, 0.01, 0.42, 5), GOLD_DARK, xf(0.12, 0.7, 0.1, 0, 0, 0.2)),
    part(rbox(0.44, 0.2, 0.02, 0.008), WOOD, xf(0, 0.63, 0.22, -0.25, 0, 0)),
    part(rbox(0.3, 0.14, 0.012, 0.004), BONE, xf(0, 0.64, 0.235, -0.25, 0, 0)),
    // The stool.
    part(cyl(0.14, 0.14, 0.05, 12), VELVET, xf(0.02, 0.3, 0.72)),
    part(cyl(0.025, 0.08, 0.28, 8), WOOD_DARK, xf(0.02, 0.14, 0.72)),
  ];
  for (let i = 0; i < 17; i++) {
    if (i % 7 === 2 || i % 7 === 6) continue;
    parts.push(part(rbox(0.022, 0.02, 0.07, 0.005), 0x120c18, xf(-0.4 + i * 0.05, 0.52, 0.375)));
  }
  for (const [lx, lz] of [
    [-0.38, 0.26],
    [0.38, 0.26],
    [-0.17, -0.42],
  ] as const) {
    parts.push(part(cyl(0.035, 0.025, 0.36, 8), BLACK, xf(lx, 0.18, lz)));
  }
  for (const g of parts) d.solid.push(g.applyMatrix4(m));
}

/** A portrait in a gold frame on the back wall: a pale face in the dark, and eyes that follow you. */
function portrait(d: Dressing, rng: Rng, x: number, y: number, z: number, w: number, h: number): void {
  const robe = rng.pick([VELVET_DARK, 0x24405a, 0x2c4a38, 0x4a3a1c]);
  d.solid.push(part(rbox(w + 0.12, h + 0.12, 0.05, 0.02), GOLD, xf(x, y, z)));
  d.solid.push(part(rbox(w + 0.03, h + 0.03, 0.05, 0.01), GOLD_DARK, xf(x, y, z + 0.008)));
  d.solid.push(part(new PlaneGeometry(w, h), 0x1d1626, xf(x, y, z + 0.036)));
  d.solid.push(part(cyl(w * 0.16, w * 0.42, h * 0.4, 10), robe, xf(x, y - h * 0.3, z + 0.036, 0, 0, 0, 1, 1, 0.1)));
  d.solid.push(part(ball(w * 0.17, 10, 8), 0xc8bccb, xf(x, y + h * 0.08, z + 0.04, 0, 0, 0, 1, 1.25, 0.15)));
  // A hat, a wig or nothing.
  const head = rng.next();
  if (head < 0.35) {
    d.solid.push(part(rbox(w * 0.5, h * 0.03, 0.01, 0.003), 0x0e0a14, xf(x, y + h * 0.2, z + 0.05)));
    d.solid.push(part(rbox(w * 0.3, h * 0.17, 0.01, 0.003), 0x0e0a14, xf(x, y + h * 0.29, z + 0.05)));
  } else if (head < 0.7) {
    d.solid.push(part(ball(w * 0.23, 10, 8), 0x8a7a94, xf(x, y + h * 0.17, z + 0.034, 0, 0, 0, 1, 1, 0.12)));
  }
  for (const side of [-1, 1]) {
    d.glowing.push(brighten(part(ball(w * 0.032, 6, 4), GAZE, xf(x + side * w * 0.07, y + h * 0.1, z + 0.065)), 1.9));
  }
  d.halo(x, y + h * 0.1, z + 0.12, GAZE, 0.26);
}

/** A tall arched window, moonlight behind its panes, heavy curtains gathered to the sides. */
function tallWindow(d: Dressing, x: number, z: number, w: number, h: number): void {
  const y0 = 0.42;
  const front = z + 0.03;
  d.solid.push(part(rbox(w + 0.14, h + 0.1, 0.05, 0.02), WOOD_LIGHT, xf(x, y0 + h / 2, z)));
  d.solid.push(part(cyl(w / 2 + 0.07, w / 2 + 0.07, 0.05, 20), WOOD_LIGHT, xf(x, y0 + h, z, Math.PI / 2, 0, 0)));
  d.glowing.push(brighten(part(new PlaneGeometry(w, h), MOONLIGHT, xf(x, y0 + h / 2, front)), 0.85));
  d.glowing.push(brighten(part(cyl(w / 2, w / 2, 0.01, 20), MOONLIGHT, xf(x, y0 + h, front, Math.PI / 2, 0, 0)), 0.85));
  for (const bx of [-w / 6, w / 6]) {
    d.solid.push(
      part(rbox(0.024, h + w * 0.42, 0.02, 0.005), WOOD_DARK, xf(x + bx, y0 + (h + w * 0.42) / 2, front + 0.01)),
    );
  }
  for (let k = 1; k <= 3; k++) {
    d.solid.push(part(rbox(w, 0.024, 0.02, 0.005), WOOD_DARK, xf(x, y0 + (h * k) / 3, front + 0.01)));
  }
  for (const side of [-1, 1]) {
    const cx = x + side * (w / 2 + 0.05);
    d.solid.push(
      part(cyl(0.05, 0.1, h * 0.62, 9), VELVET, xf(cx, y0 + h * 0.75, front + 0.05, 0, 0, side * 0.1, 1, 1, 0.6)),
    );
    d.solid.push(
      part(
        cyl(0.1, 0.05, h * 0.42, 9),
        VELVET_DARK,
        xf(cx + side * 0.05, y0 + h * 0.2, front + 0.05, 0, 0, 0, 1, 1, 0.6),
      ),
    );
    d.solid.push(
      part(torus(0.055, 0.014, 5, 10), GOLD, xf(cx + side * 0.03, y0 + h * 0.42, front + 0.05, Math.PI / 2, 0, 0)),
    );
  }
  d.halo(x, y0 + h * 0.75, front + 0.2, MOONLIGHT, 0.8);
}

/** The fireplace of the hall: a mantel of marble with a clock, a fire that burns blue. */
function fireplace(d: Dressing, x: number, z: number): void {
  const front = z + 0.16;
  d.solid.push(part(rbox(1.16, 0.84, 0.36, 0.03), MARBLE, xf(x, 0.42, z)));
  d.solid.push(part(rbox(1.36, 0.08, 0.48, 0.02), 0xe2d8ea, xf(x, 0.88, z + 0.02)));
  d.solid.push(part(rbox(0.72, 0.58, 0.06, 0.02), 0x120c1a, xf(x, 0.31, front)));
  for (const side of [-1, 1]) {
    d.solid.push(part(cyl(0.055, 0.065, 0.72, 10), 0xe2d8ea, xf(x + side * 0.46, 0.4, front + 0.04)));
    d.solid.push(part(rbox(0.16, 0.08, 0.16, 0.02), 0xe2d8ea, xf(x + side * 0.46, 0.04, front + 0.04)));
    d.solid.push(part(cyl(0.02, 0.022, 0.14, 7), WAX, xf(x + side * 0.52, 0.99, front - 0.04)));
    flame(d, x + side * 0.52, 1.1, front - 0.04, 0.026, FLAME, 0.4);
  }
  d.solid.push(part(cyl(0.035, 0.035, 0.44, 7), WOOD_DARK, xf(x, 0.07, front + 0.05, 0, 0, Math.PI / 2)));
  for (const [fx, fy, size] of [
    [-0.16, 0.18, 0.07],
    [0, 0.24, 0.1],
    [0.15, 0.17, 0.065],
    [-0.07, 0.15, 0.06],
    [0.08, 0.15, 0.06],
  ] as const) {
    d.glowing.push(
      brighten(part(ball(size, 9, 7), COLD_FLAME, xf(x + fx, fy, front + 0.05, 0, 0, 0, 0.8, 1.7, 0.5)), 1.6),
    );
  }
  d.halo(x, 0.28, front + 0.16, COLD_FLAME, 1.2);
  // The mantel clock: a dome with a pale dial.
  d.solid.push(part(rbox(0.26, 0.06, 0.16, 0.02), GOLD_DARK, xf(x, 0.95, z + 0.06)));
  d.solid.push(part(cyl(0.12, 0.12, 0.12, 16), GOLD, xf(x, 1.08, z + 0.06, Math.PI / 2, 0, 0)));
  d.glowing.push(brighten(part(cyl(0.09, 0.09, 0.01, 16), 0xfff0cc, xf(x, 1.08, z + 0.125, Math.PI / 2, 0, 0)), 0.95));
}

export function createVillaKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintMarble(256, '#a48fae', ['#d9cce0', '#6a5678', '#e6dcea', '#57446a'], '#b48a4a'), {
      anisotropy,
    }),
  );
  const wallMap = bag.add(
    paintingToTexture(paintWainscot(256, '#4e3269', '#6d4a8c', '#5e3646', '#c4933f'), { anisotropy }),
  );
  const trunkMap = bag.add(paintingToTexture(paintTrunkSide(256, '#94502f', '#c08a50', '#dcae52'), { anisotropy }));
  const boardsMap = bag.add(
    paintingToTexture(paintDeck(256, ['#523247', '#48293d', '#5a3a4e', '#432638'], '#1e1020'), {
      anisotropy,
      repeat: true,
    }),
  );
  const sideMap = bag.add(
    paintingToTexture(paintAshlar(256, ['#4a3f63', '#433858', '#53476c'], '#1c1530', 3, 283, 'rgba(50,80,80,0.4)'), {
      anisotropy,
      repeat: true,
    }),
  );

  const plain = bag.add(paintedMaterial());
  const glow = glowMaterial(bag);
  const wallMaterial = bag.add(paintedMaterial(wallMap));
  const trunkMaterial = bag.add(paintedMaterial(trunkMap));
  const halo = haloTexture(bag);

  // Border: a low length of the ballroom's wall, papered and panelled, under a cornice with a gold bead.
  const borderBlock = bag.add(
    shadeVertical(part(rbox(0.96, 0.62, 0.96, 0.03), 0xffffff, xf(0, 0.31, 0)), 0, 0.62, 0.72),
  );
  const borderTop = bag.add(
    mergeParts([
      part(rbox(1.0, 0.08, 1.0, 0.03), WOOD_LIGHT, xf(0, 0.64, 0)),
      part(rbox(0.9, 0.05, 0.9, 0.02), GOLD_DARK, xf(0, 0.685, 0)),
      part(rbox(0.8, 0.05, 0.8, 0.02), WOOD, xf(0, 0.71, 0)),
    ]),
  );

  // Inner wall: a grandfather clock on a panelled plinth, its dial and its pendulum lit from inside.
  const plinth = bag.add(shadeVertical(part(rbox(0.88, 0.36, 0.88, 0.04), 0xffffff, xf(0, 0.18, 0)), 0, 0.36, 0.72));
  const clock = bag.add(
    shadeVertical(
      mergeParts([
        part(rbox(0.94, 0.06, 0.94, 0.025), WOOD_LIGHT, xf(0, 0.375, 0)),
        part(rbox(0.84, 0.04, 0.84, 0.015), GOLD_DARK, xf(0, 0.395, 0)),
        part(rbox(0.77, 0.04, 0.77, 0.015), WOOD, xf(0, 0.402, 0)),
        part(rbox(0.6, 0.08, 0.48, 0.025), PLUM, xf(0, 0.44, 0)),
        part(rbox(0.46, 0.44, 0.36, 0.025), PLUM, xf(0, 0.68, 0)),
        part(rbox(0.58, 0.05, 0.46, 0.02), PLUM_LIGHT, xf(0, 0.905, 0)),
        part(rbox(0.52, 0.32, 0.4, 0.03), PLUM, xf(0, 1.07, 0)),
        part(cyl(0.26, 0.26, 0.4, 18), PLUM, xf(0, 1.21, 0, Math.PI / 2, 0, 0, 1, 1, 0.55)),
        part(torus(0.155, 0.022, 6, 22), GOLD, xf(0, 1.09, 0.205)),
        part(ball(0.045, 8, 6), GOLD, xf(0, 1.385, 0)),
        part(ball(0.035, 8, 6), GOLD, xf(-0.2, 1.31, 0.05)),
        part(ball(0.035, 8, 6), GOLD, xf(0.2, 1.31, 0.05)),
        // The door of the pendulum, in gold.
        part(rbox(0.24, 0.36, 0.02, 0.01), GOLD_DARK, xf(0, 0.68, 0.178)),
      ]),
      0.35,
      1.3,
      0.72,
    ),
  );
  const dial = bag.add(
    mergeParts([
      brighten(part(cyl(0.145, 0.145, 0.012, 22), 0xffeec4, xf(0, 1.09, 0.202, Math.PI / 2, 0, 0)), 0.92),
      brighten(part(rbox(0.19, 0.3, 0.01, 0.004), 0x5a4a8c, xf(0, 0.68, 0.188)), 0.6),
      brighten(part(cyl(0.05, 0.05, 0.012, 14), 0xffd070, xf(0.03, 0.6, 0.198, Math.PI / 2, 0, 0)), 1.1),
      part(rbox(0.014, 0.2, 0.01, 0.003), 0xc89a50, xf(0.014, 0.71, 0.196, 0, 0, 0.14)),
      // Three minutes to midnight.
      part(rbox(0.018, 0.085, 0.01, 0.003), 0x1a1024, xf(-0.004, 1.125, 0.212, 0, 0, 0.08)),
      part(rbox(0.013, 0.12, 0.01, 0.003), 0x1a1024, xf(-0.019, 1.145, 0.212, 0, 0, 0.32)),
    ]),
  );

  // Crate: a steamer trunk with a rounded lid, straps and a few travel labels.
  const trunk = bag.add(shadeVertical(part(rbox(0.82, 0.44, 0.66, 0.03), 0xffffff, xf(0, 0.22, 0)), 0, 0.44, 0.74));
  const lid = bag.add(
    mergeParts([
      part(rbox(0.86, 0.05, 0.7, 0.02), 0xc08a50, xf(0, 0.455, 0)),
      part(cyl(0.33, 0.33, 0.82, 20), 0x94502f, xf(0, 0.47, 0, 0, 0, Math.PI / 2, 0.46, 1, 1)),
      ...[-0.27, 0.27].map((x) =>
        part(cyl(0.342, 0.342, 0.08, 20), 0xc08a50, xf(x, 0.47, 0, 0, 0, Math.PI / 2, 0.47, 1, 1)),
      ),
      ...[-0.4, 0.4].map((x) =>
        part(cyl(0.338, 0.338, 0.04, 20), 0xdcae52, xf(x, 0.47, 0, 0, 0, Math.PI / 2, 0.47, 1, 1)),
      ),
      part(rbox(0.2, 0.03, 0.06, 0.012), 0x241018, xf(0, 0.64, 0)),
      part(rbox(0.13, 0.012, 0.1, 0.004), 0xe8dcc0, xf(0.1, 0.612, 0.13, 0.42, 0.25, 0)),
      part(rbox(0.1, 0.012, 0.09, 0.004), 0x4a86a8, xf(-0.12, 0.618, 0.12, 0.38, -0.3, 0)),
    ]),
  );

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x2a1f38, bag) },
    borderWall: {
      layers: [
        { geometry: borderBlock, material: wallMaterial },
        { geometry: borderTop, material: plain },
      ],
      height: 0.735,
      turn: false,
    },
    innerWall: {
      layers: [
        { geometry: plinth, material: wallMaterial },
        { geometry: clock, material: plain },
        { geometry: dial, material: glow },
      ],
      height: 1.4,
      turn: false,
    },
    crate: {
      layers: [
        { geometry: trunk, material: trunkMaterial },
        { geometry: lid, material: plain },
      ],
      height: 0.64,
      // The trunks all show their lock: turned sideways they would not fill their cell.
      turn: false,
    },
    stageTop: bag.add(paintedMaterial(boardsMap)),
    stageSide: bag.add(paintedMaterial(sideMap)),
    stageDepth: 1.4,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const d = new Dressing();
      const sideX = layout.halfX + 0.62;
      // The side galleries: a red carpet with gold borders, suits of armour, chairs and candelabra along it.
      for (const side of [-1, 1]) {
        const length = layout.halfZ * 2 - 0.2;
        d.solid.push(part(rbox(0.74, 0.02, length, 0.008), VELVET, xf(side * sideX, 0.008, 0)));
        for (const off of [-0.32, 0.32]) {
          d.solid.push(part(rbox(0.035, 0.024, length - 0.1, 0.006), GOLD_DARK, xf(side * sideX + off, 0.008, 0)));
        }
        let k = side > 0 ? 1 : 0;
        for (let z = -layout.halfZ + 1.3; z <= layout.halfZ - 0.9; z += 1.75, k++) {
          const yaw = (-side * Math.PI) / 2;
          if (k % 3 === 0) armour(d, side * (sideX + 0.08), z, yaw);
          else if (k % 3 === 1) candelabrum(d, side * (sideX + 0.05), z, yaw, 0.78 + rng.next() * 0.12);
          else chair(d, side * (sideX + 0.1), z, yaw + rng.signed() * 0.3);
        }
      }
      // The far wall of the ballroom, papered in damask over dark panels, broken off at the top.
      const backZ = -(layout.halfZ + 0.78);
      const wide = layout.halfX * 2 + 0.6;
      const panels = Math.max(6, Math.round(wide / 0.9));
      const panelW = wide / panels;
      for (let i = 0; i < panels; i++) {
        const px = -wide / 2 + panelW * (i + 0.5);
        // The nearer the middle the higher it still stands.
        const h = 1.72 + 0.22 * Math.cos((px / wide) * Math.PI) + rng.signed() * 0.13;
        d.solid.push(shadeVertical(part(rbox(panelW + 0.01, h, 0.14, 0.015), PAPER, xf(px, h / 2, backZ)), 0, h, 0.62));
        d.solid.push(part(rbox(panelW + 0.012, 0.46, 0.18, 0.015), WOOD, xf(px, 0.23, backZ)));
        d.solid.push(part(rbox(panelW * 0.72, 0.28, 0.02, 0.01), WOOD_LIGHT, xf(px, 0.24, backZ + 0.095)));
        d.solid.push(part(rbox(panelW + 0.012, 0.045, 0.21, 0.012), GOLD_DARK, xf(px, 0.48, backZ)));
      }
      // On it: the fireplace, a tall window on each side, then portraits, large and small.
      const front = backZ + 0.09;
      fireplace(d, 0, backZ + 0.22);
      portrait(d, rng, 0, 1.52, front, 0.42, 0.44);
      let slot = 0;
      for (let x = 1.45; x <= layout.halfX - 0.35; x += 1.2, slot++) {
        for (const side of [-1, 1]) {
          if (slot % 2 === 0) tallWindow(d, side * x, front - 0.02, 0.56, 0.78);
          else if ((slot + (side > 0 ? 1 : 0)) % 4 < 2) portrait(d, rng, side * x, 1.12, front, 0.46, 0.6);
          else {
            portrait(d, rng, side * x - 0.22, 1.26, front, 0.26, 0.32);
            portrait(d, rng, side * x + 0.24, 1.02, front, 0.3, 0.38);
          }
        }
      }
      piano(d, -layout.halfX + 0.75, backZ + 0.72 - 0.28, 0.35);
      candelabrum(d, layout.halfX - 0.7, backZ + 0.42, 0, 0.95);
      // A row of low candles along the front, so that they never hide the playfield.
      const frontZ = layout.halfZ + 0.58;
      for (let x = -layout.halfX + 1.2; x <= layout.halfX - 1.2; x += 2.3) {
        const cx = x + rng.signed() * 0.2;
        const h = 0.07 + rng.next() * 0.08;
        d.solid.push(part(cyl(0.07, 0.09, 0.025, 10), BRASS, xf(cx, 0.012, frontZ)));
        d.solid.push(part(cyl(0.033, 0.037, h, 8), WAX, xf(cx, 0.02 + h / 2, frontZ)));
        flame(d, cx, 0.06 + h, frontZ);
      }
      // Candles that float by themselves over the galleries, and a skull that keeps them company.
      for (let i = 0; i < 9; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (sideX + rng.signed() * 0.3);
        const z = -layout.halfZ + 0.4 + ((i + rng.next() * 0.6) / 9) * layout.halfZ * 1.8;
        const y = 1.35 + rng.next() * 0.7;
        d.solid.push(part(cyl(0.026, 0.028, 0.15, 7), WAX, xf(x, y, z)));
        flame(d, x, y + 0.115, z, 0.026, i % 3 === 0 ? COLD_FLAME : FLAME, 0.6);
      }
      const sx = layout.halfX - 1.7;
      d.solid.push(part(dome(0.09, 12, 6), BONE, xf(sx, 0.07, frontZ)));
      d.solid.push(part(rbox(0.11, 0.07, 0.1, 0.025), BONE, xf(sx, 0.045, frontZ + 0.03)));
      for (const ex of [-0.032, 0.032]) {
        d.solid.push(part(ball(0.021, 6, 5), 0x120c1a, xf(sx + ex, 0.09, frontZ + 0.078)));
      }
      return d.build(roundBag, plain, glow, halo, 0.9);
    },
  };
}
