/**
 * "Napoli" (world 2 of the adventure, Pulcinella): an alley of Naples on New
 * Year's Eve, floating over the bay. Basoli of grey lava stone, pillars of
 * yellow tuff with a lit votive niche and a red lucky horn on top, low houses
 * with little iron balconies and lit windows, crates of fireworks; arches of
 * festive lights, laundry hung between the houses, red horns and a stall of
 * nativity figures around the stage, Vesuvius across the bay far below.
 * (The fireworks over the bay belong to the sky, see sky.ts.)
 */
import { BoxGeometry, Matrix4, PlaneGeometry, type BufferGeometry, type Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import type { Rng } from '../../core/math';
import { ball, cyl, lathe, mergeParts, part, rbox, remapUv, shadeVertical, xf } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintAshlar, paintBasoli, paintCrateSide, paintFacades, type FacadeWindow } from '../painters';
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
  id: 'napoli',
  sky: {
    zenith: 0x060a26,
    upper: 0x15205a,
    horizon: 0x5c3a6c,
    glow: 0xffa860,
    haze: 0x1c2448,
    nadir: 0x0a1230,
    stars: 0.7,
  },
  light: {
    keyColor: 0xffe2c4,
    keyIntensity: 2.35,
    hemiSky: 0x9ca2e8,
    hemiGround: 0xb27454,
    hemiIntensity: 1.6,
    rimColor: 0xff6ad0,
    rimIntensity: 0.7,
  },
  // The bay of Naples: the sky draws it as a night sea along a city of lights (see sky.ts).
  ground: 'water',
  waterLevel: -7,
  floorTintA: [1, 1, 1],
  floorTintB: [0.9, 0.9, 0.96],
  floorTurn: 'random',
  crateDebris: [0xb5854e, 0x8a5a30, 0xd8a868, 0xe0383a, 0xf2c14e],
  festive: false,
  bulbs: [],
  pennants: [],
};

const PIPERNO = 0x5f616a;
const PIPERNO_LIGHT = 0x80828c;
const STUCCO = 0xf1e6d0;
const PINK = 0xe49a86;
const IRON = 0x25242c;
const HORN = 0xd81e2a;
const GOLD = 0xf2c14e;
const TERRACOTTA = 0xb85a32;
const WOOD = 0x7a5232;
const WOOD_DARK = 0x4e3420;
const SHUTTER = 0x3d7a58;
const LAMP = 0xffc070;
const VOTIVE = 0xff6a3a;
/** The bulbs of the luminarie: mostly warm white, a few coloured ones. */
const BULBS = [0xffe08a, 0xfff2c8, 0xffe08a, 0xffb85a, 0xff8ad8, 0x8ad8ff] as const;
const CLOTHES = [0xf4f1ea, 0x8cc4f0, 0xf08aa8, 0xffd860, 0xe04848, 0x9ad07a, 0xffffff, 0xb08ae0] as const;
const ROBES = [0x3a5ab8, 0xc83a3a, 0xe8c070, 0x6a9a4a, 0x8a4ab0, 0xf2ece0] as const;
const ROCKETS = [0xe0383a, 0xf2c14e, 0x3aa86a, 0x4a6ad8, 0xe8e2d4] as const;

/** Size of a border wall and where the window sits on each of its sides. */
const HOUSE_H = 0.62;
const HOUSE_W = 0.96;
const WINDOW: FacadeWindow = { base: 0.24, width: 0.27, bottom: 0.36, top: 0.82 };

/** Applies a placement to every part (they are built around their own origin). */
function placed(parts: BufferGeometry[], m: Matrix4): BufferGeometry[] {
  for (const p of parts) p.applyMatrix4(m);
  return parts;
}

/** A transform that turns by `yaw`, then sways by `sway` around the turned X axis. */
function yawSway(x: number, y: number, z: number, yaw: number, sway: number): Matrix4 {
  return new Matrix4().makeRotationY(yaw).multiply(new Matrix4().makeRotationX(sway)).setPosition(x, y, z);
}

/**
 * A lucky horn (corno): a red horn standing on a gold cap at (x, y, z), leaning
 * by `lean` and curling by `bend` towards `yaw` as it narrows to its point.
 */
function horn(
  x: number,
  y: number,
  z: number,
  length: number,
  yaw: number,
  radial = 8,
  bend = 1.15,
  lean = 0,
): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const r0 = length * 0.2;
  const rho = length / bend;
  const at = (t: number): [number, number] => [rho * (1 - Math.cos(bend * t)), rho * Math.sin(bend * t)];
  const segments = 5;
  parts.push(part(cyl(r0 * 1.08, r0 * 1.15, length * 0.12, radial), GOLD, xf(0, length * 0.06, 0)));
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const [x0, y0] = at(t0);
    const [x1, y1] = at(t1);
    const len = Math.hypot(x1 - x0, y1 - y0) * 1.04;
    const tilt = Math.atan2(x1 - x0, y1 - y0);
    parts.push(
      part(
        cyl(r0 * (1 - t1 * 0.94), r0 * (1 - t0 * 0.94), len, radial),
        HORN,
        xf((x0 + x1) / 2, length * 0.12 + (y0 + y1) / 2, 0, 0, 0, -tilt),
      ),
    );
  }
  placed(parts, xf(0, 0, 0, 0, 0, -lean));
  return placed(parts, xf(x, y, z, 0, yaw, 0));
}

/** A luminaria: an arch of bulbs on a thin wooden frame, facing +Z turned by `yaw`, its feet at y = 0. */
function luminaria(d: Dressing, rng: Rng, x: number, z: number, width: number, height: number, yaw: number): void {
  const m = xf(x, 0, z, 0, yaw, 0);
  const solid: BufferGeometry[] = [];
  const lit: BufferGeometry[] = [];
  const hw = width / 2;
  const legs = height - hw;
  const spacing = 0.13;
  const bulb = (lx: number, ly: number, color: number, size = 0.028): void => {
    lit.push(brighten(part(ball(size, 6, 4), color, xf(lx, ly, 0.03)), 1.7));
  };
  const warm = rng.next() < 0.5 ? 0xffe08a : 0xfff2c8;
  const accent = rng.pick(BULBS);
  // Legs: posts with a row of bulbs.
  for (const side of [-1, 1]) {
    solid.push(part(new BoxGeometry(0.035, legs, 0.035), WOOD_DARK, xf(side * hw, legs / 2, 0)));
    for (let y = 0.25; y < legs; y += spacing) bulb(side * hw, y, warm);
  }
  // The arch: a frame of short slats and two rows of bulbs, the inner one in the accent colour.
  const steps = Math.max(8, Math.round((Math.PI * hw) / spacing));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    const ax = Math.cos(a) * hw;
    const ay = legs + Math.sin(a) * hw;
    bulb(ax, ay, warm);
    if (i < steps) {
      const b = ((i + 0.5) / steps) * Math.PI;
      solid.push(
        part(
          new BoxGeometry(0.03, (Math.PI * hw) / steps + 0.01, 0.03),
          WOOD_DARK,
          xf(Math.cos(b) * hw, legs + Math.sin(b) * hw, 0, 0, 0, b),
        ),
      );
    }
    if (i % 2 === 0 && i > 0 && i < steps) {
      bulb(Math.cos(a) * hw * 0.68, legs + Math.sin(a) * hw * 0.68, accent, 0.024);
    }
  }
  // A star in the keystone, and a crossbar of bulbs where the arch begins.
  bulb(0, legs + hw * 0.32, 0xfff6d8, 0.045);
  for (let k = 0; k < 5; k++) {
    const a = Math.PI / 2 + (k / 5) * Math.PI * 2;
    bulb(Math.cos(a) * 0.1, legs + hw * 0.32 + Math.sin(a) * 0.1, warm, 0.022);
  }
  solid.push(part(new BoxGeometry(width, 0.03, 0.03), WOOD_DARK, xf(0, legs, 0)));
  for (let lx = -hw + spacing; lx < hw - spacing * 0.5; lx += spacing) bulb(lx, legs, accent, 0.022);
  d.solid.push(...placed(solid, m));
  d.glowing.push(...placed(lit, m));
  // A few halos are enough to light the whole arch.
  const halos: [number, number][] = [
    [-hw, legs * 0.45],
    [hw, legs * 0.45],
    [-hw * 0.7, legs + hw * 0.7],
    [hw * 0.7, legs + hw * 0.7],
    [0, legs + hw * 0.32],
  ];
  for (const [hx, hy] of halos) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    d.halo(x + hx * c + 0.04 * s, hy, z - hx * s + 0.04 * c, 0xffc870, 0.5);
  }
}

/** A sagging washing line from a to b, with laundry pegged along it. */
function laundry(d: Dressing, rng: Rng, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
  const dx = bx - ax;
  const dz = bz - az;
  const length = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dz, dx);
  const sag = 0.05 + length * 0.04;
  const at = (t: number): [number, number, number] => [
    ax + dx * t,
    ay + (by - ay) * t - Math.sin(Math.PI * t) * sag,
    az + dz * t,
  ];
  const pieces = 4;
  for (let i = 0; i < pieces; i++) {
    const [x0, y0, z0] = at(i / pieces);
    const [x1, y1, z1] = at((i + 1) / pieces);
    const seg = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    const pitch = Math.atan2(y1 - y0, Math.hypot(x1 - x0, z1 - z0));
    d.solid.push(
      part(
        new BoxGeometry(seg + 0.01, 0.008, 0.008),
        0xd8d2c4,
        new Matrix4()
          .makeRotationY(yaw)
          .multiply(new Matrix4().makeRotationZ(pitch))
          .setPosition((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
      ),
    );
  }
  let t = 0.06 + rng.next() * 0.05;
  while (t < 0.92) {
    const kind = rng.next();
    const color = rng.pick(CLOTHES);
    const [x, y, z] = at(t);
    const sway = rng.signed() * 0.25;
    let w: number;
    if (kind < 0.3) {
      // A sheet.
      w = 0.3 + rng.next() * 0.12;
      const h = 0.26 + rng.next() * 0.1;
      d.solid.push(part(new BoxGeometry(w, h, 0.012), color, yawSway(x, y - h / 2, z, yaw, sway)));
    } else if (kind < 0.65) {
      // A shirt: the body and the sleeves.
      w = 0.2;
      d.solid.push(part(new BoxGeometry(0.17, 0.2, 0.012), color, yawSway(x, y - 0.11, z, yaw, sway)));
      d.solid.push(part(new BoxGeometry(0.28, 0.06, 0.014), color, yawSway(x, y - 0.04, z, yaw, sway)));
    } else if (kind < 0.85) {
      // A towel with a stripe.
      w = 0.16;
      d.solid.push(part(new BoxGeometry(0.14, 0.22, 0.012), color, yawSway(x, y - 0.11, z, yaw, sway)));
      d.solid.push(part(new BoxGeometry(0.142, 0.03, 0.014), 0xe04848, yawSway(x, y - 0.17, z, yaw, sway)));
    } else {
      // A pair of socks.
      w = 0.14;
      for (const off of [-0.035, 0.035]) {
        const sx = x + Math.cos(yaw) * off;
        const sz = z - Math.sin(yaw) * off;
        d.solid.push(part(new BoxGeometry(0.04, 0.13, 0.014), color, yawSway(sx, y - 0.065, sz, yaw, sway)));
      }
    }
    t += (w + 0.06 + rng.next() * 0.08) / length;
  }
}

/** A tall narrow house front facing +Z, its windows lit or shuttered, little balconies on the upper floors. */
function palazzo(d: Dressing, rng: Rng, x: number, z: number, width: number, floors: number, plaster: number): void {
  const depth = 0.5;
  const ground = 0.45;
  const storey = 0.62;
  const height = ground + floors * storey + 0.12;
  const front = z + depth / 2;
  d.solid.push(shadeVertical(part(rbox(width, height, depth, 0.03), plaster, xf(x, height / 2, z)), 0, height, 0.62));
  d.solid.push(part(rbox(width + 0.05, ground, depth + 0.05, 0.02), PIPERNO, xf(x, ground / 2, z)));
  // A cornice under the roof terrace, with its railing.
  d.solid.push(part(rbox(width + 0.1, 0.08, depth + 0.1, 0.02), STUCCO, xf(x, height + 0.02, z)));
  d.solid.push(part(new BoxGeometry(width, 0.02, 0.02), IRON, xf(x, height + 0.2, front)));
  for (let bx = -width / 2 + 0.05; bx <= width / 2 - 0.04; bx += 0.12) {
    d.solid.push(part(new BoxGeometry(0.012, 0.14, 0.012), IRON, xf(x + bx, height + 0.13, front)));
  }
  // The street door: an arch of stone around a dark wooden door.
  const doorX = x + (rng.next() < 0.5 ? -1 : 1) * width * 0.22;
  d.solid.push(part(rbox(0.36, 0.4, 0.04, 0.02), PIPERNO_LIGHT, xf(doorX, 0.2, front + 0.02)));
  d.solid.push(part(rbox(0.26, 0.34, 0.03, 0.01), WOOD_DARK, xf(doorX, 0.17, front + 0.035)));
  const columns = Math.max(1, Math.floor(width / 0.62));
  for (let f = 0; f < floors; f++) {
    const y0 = ground + f * storey;
    d.solid.push(part(new BoxGeometry(width + 0.02, 0.03, 0.04), STUCCO, xf(x, y0, front + 0.01)));
    for (let c = 0; c < columns; c++) {
      const wx = x + (c - (columns - 1) / 2) * (width / columns);
      const lit = rng.next() < 0.65;
      const wy = y0 + 0.32;
      d.solid.push(part(new BoxGeometry(0.28, 0.4, 0.02), STUCCO, xf(wx, wy, front + 0.005)));
      if (lit) {
        const tv = rng.next() < 0.15;
        d.glowing.push(
          brighten(part(new PlaneGeometry(0.2, 0.32), tv ? 0x9ad0ff : LAMP, xf(wx, wy, front + 0.018)), 1.25),
        );
        for (const side of [-1, 1]) {
          d.solid.push(part(new BoxGeometry(0.11, 0.34, 0.02), SHUTTER, xf(wx + side * 0.2, wy, front + 0.02)));
        }
        if (rng.next() < 0.5) d.halo(wx, wy, front + 0.12, tv ? 0x9ad0ff : 0xffb060, 0.3);
      } else {
        d.solid.push(part(new BoxGeometry(0.21, 0.33, 0.02), SHUTTER, xf(wx, wy, front + 0.016)));
      }
      if (f > 0) {
        d.solid.push(part(new BoxGeometry(0.36, 0.025, 0.12), PIPERNO_LIGHT, xf(wx, y0 + 0.11, front + 0.06)));
        d.solid.push(part(new BoxGeometry(0.36, 0.015, 0.015), IRON, xf(wx, y0 + 0.24, front + 0.115)));
        for (let k = -2; k <= 2; k++) {
          d.solid.push(part(new BoxGeometry(0.01, 0.12, 0.01), IRON, xf(wx + k * 0.085, y0 + 0.18, front + 0.115)));
        }
      }
    }
  }
}

/** A stall of nativity figures facing +Z turned by `yaw`: a counter, a lit grotto with its comet, shelves of figures, a striped awning. */
function nativityStall(d: Dressing, rng: Rng, x: number, z: number, yaw: number): void {
  const m = xf(x, 0, z, 0, yaw, 0);
  const solid: BufferGeometry[] = [];
  const lit: BufferGeometry[] = [];
  const figure = (fx: number, fy: number, fz: number, s: number): void => {
    solid.push(part(cyl(0.018 * s, 0.03 * s, 0.07 * s, 6), rng.pick(ROBES), xf(fx, fy + 0.035 * s, fz)));
    solid.push(part(ball(0.016 * s, 6, 4), 0xf0c8a0, xf(fx, fy + 0.085 * s, fz)));
  };
  // The counter and the back board with two shelves.
  solid.push(shadeVertical(part(rbox(0.9, 0.42, 0.38, 0.02), WOOD, xf(0, 0.21, 0)), 0, 0.42, 0.65));
  solid.push(part(rbox(0.92, 0.03, 0.4, 0.01), WOOD_DARK, xf(0, 0.435, 0)));
  solid.push(part(rbox(0.9, 0.62, 0.04, 0.01), WOOD_DARK, xf(0, 0.76, -0.18)));
  for (const sy of [0.66, 0.86]) {
    solid.push(part(new BoxGeometry(0.86, 0.02, 0.1), WOOD, xf(0, sy, -0.13)));
    for (let fx = -0.36; fx <= 0.36; fx += 0.09) figure(fx + rng.signed() * 0.01, sy + 0.01, -0.12, 0.9);
  }
  // The grotto: lumps of cork, the holy family under a little roof, the comet above.
  for (const [gx, gy, gr] of [
    [-0.2, 0.5, 0.12],
    [0.22, 0.49, 0.1],
    [0.0, 0.62, 0.13],
  ] as const) {
    solid.push(part(ball(gr, 7, 5), 0x6a4a34, xf(gx, gy, 0.02, 0, 0, 0, 1, 0.8, 0.8)));
  }
  solid.push(part(new BoxGeometry(0.28, 0.02, 0.16), 0x8a6a40, xf(0, 0.62, 0.12, 0.2, 0, 0)));
  lit.push(brighten(part(new PlaneGeometry(0.22, 0.14), 0xffb060, xf(0, 0.52, 0.1)), 1.1));
  for (const fx of [-0.07, 0, 0.07]) figure(fx, 0.45, 0.13, 1);
  lit.push(brighten(part(ball(0.03, 6, 4), 0xfff2b0, xf(0.05, 0.86, 0.1)), 2));
  for (let k = 1; k <= 3; k++) {
    lit.push(brighten(part(ball(0.012, 4, 3), 0xffd870, xf(0.05 - k * 0.04, 0.86 + k * 0.02, 0.1)), 1.6));
  }
  // The awning on two poles, red and white.
  for (const side of [-1, 1]) solid.push(part(cyl(0.015, 0.015, 1.15, 5), WOOD_DARK, xf(side * 0.44, 0.575, 0.18)));
  for (let k = 0; k < 6; k++) {
    solid.push(
      part(
        new BoxGeometry(0.16, 0.015, 0.5),
        k % 2 === 0 ? 0xd8303a : 0xf4ecdc,
        xf(-0.4 + k * 0.16, 1.12, 0.02, 0.28, 0, 0),
      ),
    );
  }
  d.solid.push(...placed(solid, m));
  d.glowing.push(...placed(lit, m));
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  d.halo(x + 0.1 * s, 0.6, z + 0.1 * c, 0xffb060, 0.6);
  d.halo(x + 0.05 * c + 0.1 * s, 0.86, z - 0.05 * s + 0.1 * c, 0xfff2b0, 0.5);
}

/** A stack of firework boxes wrapped in coloured paper. */
function fireworkBoxes(d: Dressing, rng: Rng, x: number, z: number): void {
  let y = 0;
  for (let i = 0; i < 2 + rng.int(2); i++) {
    const w = 0.34 - i * 0.06;
    const h = 0.12 + rng.next() * 0.06;
    const yaw = rng.signed() * 0.4;
    d.solid.push(part(rbox(w, h, w * 0.8, 0.01), rng.pick(ROCKETS), xf(x, y + h / 2, z, 0, yaw, 0)));
    d.solid.push(part(new BoxGeometry(w + 0.004, 0.03, w * 0.8 + 0.004), STUCCO, xf(x, y + h / 2, z, 0, yaw, 0)));
    y += h;
  }
}

/** Vesuvius across the bay: the cone with its crater and the older ridge of the Somma, towns at its foot. */
function vesuvius(d: Dressing, x: number, y: number, z: number, scale: number): void {
  const cone = lathe(
    [
      [15, 0],
      [11, 1.5],
      [7.6, 3.6],
      [4.9, 5.8],
      [3.1, 7.6],
      [2.4, 8.3],
      [1.9, 8.15],
      [1.1, 7.6],
      [0, 7.5],
    ],
    32,
  );
  d.solid.push(shadeVertical(part(cone, 0x3a3450, xf(x, y, z, 0, 0, 0, scale)), y, y + 8.3 * scale, 0.5, 1.05));
  const somma = lathe(
    [
      [13, 0],
      [9.5, 1.6],
      [6.4, 3.8],
      [4.6, 5.6],
      [3.6, 6.1],
      [2.2, 5.6],
      [0, 5.4],
    ],
    24,
  );
  d.solid.push(
    shadeVertical(
      part(somma, 0x2e2a44, xf(x - 4.2 * scale, y, z - 3.4 * scale, 0, 0, 0, scale)),
      y,
      y + 6.1 * scale,
      0.5,
      1,
    ),
  );
  // Towns at its foot: a scatter of warm windows on the lowest slope (radius 11 to 15, height 1.5 to 0).
  for (let i = 0; i < 26; i++) {
    const a = 0.9 + (i / 26) * 2.6;
    const r = 11.4 + ((i * 7) % 5) * 0.75;
    const lift = (1.5 * (15 - r)) / 4 + 0.12;
    const color = i % 4 === 0 ? 0xfff2c8 : 0xffb050;
    d.glowing.push(
      brighten(
        part(ball(0.09, 4, 3), color, xf(x + Math.cos(a) * r * scale, y + lift * scale, z + Math.sin(a) * r * scale)),
        1.5,
      ),
    );
  }
}

export function createNapoliKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintBasoli(256, ['#6c6a72', '#615f68', '#76737c', '#5a5961', '#686470'], '#26222c'), {
      anisotropy,
    }),
  );
  const tuffMap = bag.add(
    paintingToTexture(
      paintAshlar(256, ['#e2bc66', '#d8b05a', '#e8c674', '#cfa650'], '#8a6a36', 4, 269, 'rgba(110,80,30,0.3)'),
      { anisotropy, repeat: true },
    ),
  );
  const facadeMap = bag.add(
    paintingToTexture(
      paintFacades(
        256,
        Math.round((256 * HOUSE_H) / HOUSE_W),
        {
          plaster: '#e39a7c',
          stains: ['#d0866a', '#eeb08e', '#c97e64', '#e8a888'],
          stone: '#6c6e76',
          shutter: '#3d7a58',
          lampTop: '#ffe6a8',
          lampBottom: '#ffa84a',
        },
        WINDOW,
      ),
      { anisotropy },
    ),
  );
  const crateMap = bag.add(
    paintingToTexture(paintCrateSide(256, ['#c99a5c', '#bd8e52', '#d2a466'], '#8a5a2c', '#4a2e16', 'star', '#e8443a'), {
      anisotropy,
    }),
  );
  const walkMap = bag.add(
    paintingToTexture(paintBasoli(256, ['#5e5c64', '#55545c', '#67656d', '#5a5860'], '#221f28'), {
      anisotropy,
      repeat: true,
    }),
  );
  const sideMap = bag.add(
    paintingToTexture(paintAshlar(256, ['#c9a04e', '#bf9646', '#d1aa58', '#b88e40'], '#6e5428', 3, 263, null), {
      anisotropy,
      repeat: true,
    }),
  );

  const plain = bag.add(paintedMaterial());
  const glow = glowMaterial(bag);
  const tuffMaterial = bag.add(paintedMaterial(tuffMap));
  const facadeMaterial = bag.add(paintedMaterial(facadeMap));
  const crateMaterial = bag.add(paintedMaterial(crateMap));
  const halo = haloTexture(bag);

  // Border: a low house, a window on every side (two lit with the shutters open, two shuttered),
  // a balcony under each, a stone cornice and a roof of terracotta. Turned at random, so that
  // the lit windows fall here and there.
  const walls: BufferGeometry[] = [];
  const balconies: BufferGeometry[] = [];
  const panes: BufferGeometry[] = [];
  const paneW = HOUSE_W * WINDOW.width;
  const paneY0 = HOUSE_H * WINDOW.bottom;
  const paneY1 = HOUSE_H * WINDOW.top;
  for (let k = 0; k < 4; k++) {
    const lit = k % 2 === 0;
    const face = xf(0, 0, 0, 0, (k * Math.PI) / 2, 0);
    const wall = part(remapUv(new PlaneGeometry(HOUSE_W, HOUSE_H), lit ? 0 : 0.5, 0, lit ? 0.5 : 1, 1), 0xffffff);
    walls.push(wall.applyMatrix4(xf(0, HOUSE_H / 2, HOUSE_W / 2)).applyMatrix4(face));
    if (lit) {
      panes.push(
        part(
          new PlaneGeometry(paneW, paneY1 - paneY0),
          LAMP,
          xf(0, (paneY0 + paneY1) / 2, HOUSE_W / 2 + 0.004),
        ).applyMatrix4(face),
      );
    }
    const front = HOUSE_W / 2 + 0.1;
    const rail: BufferGeometry[] = [
      part(new BoxGeometry(0.36, 0.022, 0.11), PIPERNO_LIGHT, xf(0, paneY0 - 0.012, HOUSE_W / 2 + 0.05)),
      part(new BoxGeometry(0.36, 0.014, 0.014), IRON, xf(0, paneY0 + 0.1, front)),
    ];
    for (const bx of [-0.17, -0.06, 0.06, 0.17]) {
      rail.push(part(new BoxGeometry(0.01, 0.1, 0.01), IRON, xf(bx, paneY0 + 0.05, front)));
    }
    balconies.push(...rail.map((g) => g.applyMatrix4(face)));
  }
  const houseWalls = bag.add(shadeVertical(mergeParts(walls), 0, HOUSE_H, 0.72));
  const houseTop = bag.add(
    mergeParts([
      part(rbox(1.0, 0.07, 1.0, 0.02), 0x9a9ca6, xf(0, HOUSE_H + 0.03, 0)),
      part(rbox(0.88, 0.04, 0.88, 0.015), 0xc08a70, xf(0, HOUSE_H + 0.08, 0)),
      ...balconies,
    ]),
  );
  const housePanes = bag.add(brighten(mergeParts(panes), 1.25));

  // Inner wall: a pillar of yellow tuff on a base of grey stone, a pink cornice, a votive niche
  // lit on its front and a red lucky horn on top.
  const pillar = bag.add(shadeVertical(part(rbox(0.8, 0.72, 0.8, 0.03), 0xffffff, xf(0, 0.5, 0)), 0.14, 0.86, 0.72));
  const pillarDress = bag.add(
    shadeVertical(
      mergeParts([
        part(rbox(0.9, 0.16, 0.9, 0.03), PIPERNO, xf(0, 0.08, 0)),
        part(rbox(0.84, 0.1, 0.84, 0.02), PINK, xf(0, 0.83, 0)),
        part(rbox(0.92, 0.07, 0.92, 0.025), PIPERNO_LIGHT, xf(0, 0.905, 0)),
        part(rbox(0.84, 0.04, 0.84, 0.015), 0xd8cbb0, xf(0, 0.955, 0)),
        // The niche: a stucco frame, a blue hollow, a little statue in white and blue, flowers.
        part(rbox(0.3, 0.36, 0.05, 0.02), STUCCO, xf(0, 0.55, 0.405)),
        part(rbox(0.2, 0.26, 0.02, 0.01), 0x2a3a78, xf(0, 0.54, 0.43)),
        part(cyl(0.025, 0.045, 0.13, 7), 0xf2ece0, xf(0, 0.505, 0.45)),
        part(ball(0.025, 6, 4), 0xf2ece0, xf(0, 0.6, 0.45)),
        part(rbox(0.22, 0.03, 0.08, 0.01), STUCCO, xf(0, 0.415, 0.45)),
        part(ball(0.022, 5, 4), 0xff5a7a, xf(-0.07, 0.445, 0.47)),
        part(ball(0.022, 5, 4), 0xfff0f0, xf(0.075, 0.445, 0.47)),
        ...horn(-0.1, 0.97, 0.02, 0.5, 0, 8, 1.8, 0.35),
      ]),
      0,
      1.3,
      0.72,
    ),
  );
  const votive = bag.add(
    mergeParts([
      brighten(part(cyl(0.022, 0.018, 0.04, 7), VOTIVE, xf(0.0, 0.445, 0.475)), 1.9),
      brighten(part(new PlaneGeometry(0.16, 0.2), 0xffc070, xf(0, 0.56, 0.445)), 0.55),
    ]),
  );

  // Crate: a wooden crate of fireworks with a star on every side, a bouquet of three big
  // rockets tied together standing in it.
  const crateBox = bag.add(shadeVertical(part(rbox(0.78, 0.46, 0.78, 0.04), 0xffffff, xf(0, 0.23, 0)), 0, 0.46, 0.76));
  const rockets: BufferGeometry[] = [
    part(cyl(0.135, 0.135, 0.05, 10), GOLD, xf(0, 0.53, 0)),
    part(cyl(0.012, 0.012, 0.16, 4), 0x2a2220, xf(0.16, 0.5, 0.05, 0, 0, -1.1)),
  ];
  for (const [yaw, body, tip] of [
    [0.4, 0xd8303a, GOLD],
    [2.5, GOLD, 0xd8303a],
    [4.6, 0x4a6ad8, STUCCO],
  ] as const) {
    const rocket = [
      part(cyl(0.06, 0.06, 0.34, 8), body, xf(0, 0.17, 0)),
      part(cyl(0.062, 0.062, 0.04, 8), STUCCO, xf(0, 0.25, 0)),
      part(cyl(0, 0.068, 0.12, 8), tip, xf(0, 0.4, 0)),
    ];
    placed(rocket, xf(0.065, 0, 0, 0, 0, -0.2));
    rockets.push(...placed(rocket, xf(0, 0.44, 0, 0, yaw, 0)));
  }
  const crateTop = bag.add(mergeParts(rockets));

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x34303a, bag) },
    borderWall: {
      layers: [
        { geometry: houseWalls, material: facadeMaterial },
        { geometry: houseTop, material: plain },
        { geometry: housePanes, material: glow },
      ],
      height: HOUSE_H + 0.11,
      turn: true,
    },
    innerWall: {
      layers: [
        { geometry: pillar, material: tuffMaterial },
        { geometry: pillarDress, material: plain },
        { geometry: votive, material: glow },
      ],
      height: 1.3,
      turn: false,
    },
    crate: {
      layers: [
        { geometry: crateBox, material: crateMaterial },
        { geometry: crateTop, material: plain },
      ],
      height: 0.88,
      turn: true,
    },
    stageTop: bag.add(paintedMaterial(walkMap)),
    stageSide: bag.add(paintedMaterial(sideMap)),
    stageDepth: 1.4,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const d = new Dressing();
      const inner = layout.halfX + 0.1;
      const outer = layout.outerX - 0.1;
      const sideX = (inner + outer) / 2;
      const span = outer - inner;
      // The side alleys: arches of lights one after the other, washing hung between them,
      // stalls, boxes of fireworks and pots along the way.
      const arches: number[] = [];
      for (let z = -layout.halfZ + 1.6; z <= layout.halfZ - 2.4; z += 4.6) arches.push(z);
      for (const side of [-1, 1]) {
        for (const z of arches) luminaria(d, rng, side * sideX, z, span, 1.75, 0);
        for (let i = 0; i < arches.length - 1; i++) {
          const z0 = arches[i]! + 0.05;
          const z1 = arches[i + 1]! - 0.05;
          laundry(d, rng, side * outer, 1.42, z0, side * outer, 1.42, z1);
        }
        // Between the arches: a nativity stall on one side, boxes of fireworks on the other, then pots
        // of greens with a little horn stuck in them; down at the near end only low boxes.
        const between = arches.slice(1).map((z, i) => (arches[i]! + z) / 2);
        between.forEach((z, i) => {
          if (i === 0) {
            if (side < 0) nativityStall(d, rng, side * (sideX + 0.08), z, Math.PI / 2);
            else fireworkBoxes(d, rng, side * sideX, z);
            return;
          }
          d.solid.push(part(cyl(0.13, 0.1, 0.18, 10), TERRACOTTA, xf(side * sideX, 0.09, z)));
          d.solid.push(part(ball(0.13, 8, 6), 0x4a8a3e, xf(side * sideX, 0.24, z, 0, 0, 0, 1, 0.8, 1)));
          d.solid.push(...horn(side * sideX, 0.3, z, 0.18, side > 0 ? Math.PI : 0, 6));
        });
        const last = arches[arches.length - 1]!;
        fireworkBoxes(d, rng, side * sideX, (last + layout.halfZ) / 2 + 0.3);
      }

      // Behind the far wall: two narrow houses with washing hung across between them, the great
      // arch of lights in the middle, a stall, boxes of fireworks.
      const backZ = -(layout.halfZ + 0.62);
      const houseZ = backZ - 0.18;
      const leftX = -layout.halfX * 0.62;
      const rightX = layout.halfX * 0.56;
      palazzo(d, rng, leftX, houseZ, 2.6, 3, 0xe8b45a);
      palazzo(d, rng, rightX, houseZ, 2.2, 3, 0xd88a74);
      laundry(d, rng, leftX + 1.3, 1.62, houseZ + 0.3, rightX - 1.1, 1.62, houseZ + 0.3);
      laundry(d, rng, leftX + 1.3, 1.08, houseZ + 0.3, rightX - 1.1, 1.08, houseZ + 0.3);
      luminaria(d, rng, (leftX + rightX) / 2 + 0.2, backZ + 0.32, 2.6, 2.3, 0);
      nativityStall(d, rng, layout.halfX - 1.0, backZ + 0.05, 0);
      nativityStall(d, rng, -layout.halfX + 0.9, backZ + 0.05, 0);
      fireworkBoxes(d, rng, rightX + 1.6, backZ + 0.2);

      // Red horns at the corners: tall at the back, small at the front where they could hide a player.
      for (const side of [-1, 1]) {
        const cx = side * sideX;
        const bz = -(layout.halfZ + 0.56);
        d.solid.push(shadeVertical(part(rbox(0.42, 0.34, 0.42, 0.03), PIPERNO_LIGHT, xf(cx, 0.17, bz)), 0, 0.34, 0.7));
        d.solid.push(...horn(cx, 0.34, bz, 0.8, side > 0 ? Math.PI : 0, 10));
        d.halo(cx, 0.8, bz + 0.2, 0xff4a4a, 0.35);
        const fz = layout.halfZ + 0.58;
        d.solid.push(part(rbox(0.3, 0.1, 0.3, 0.02), PIPERNO_LIGHT, xf(cx, 0.05, fz)));
        d.solid.push(...horn(cx, 0.1, fz, 0.32, side > 0 ? Math.PI : 0));
      }

      // Along the front, low: little red glass lights and strings of firecrackers.
      const frontZ = layout.halfZ + 0.6;
      for (let x = -layout.halfX + 1.6; x <= layout.halfX - 1.6; x += 2.3) {
        const lx = x + rng.signed() * 0.2;
        d.solid.push(part(cyl(0.05, 0.05, 0.02, 8), PIPERNO_LIGHT, xf(lx, 0.01, frontZ)));
        d.glowing.push(brighten(part(cyl(0.04, 0.035, 0.08, 8), 0xff4a3a, xf(lx, 0.06, frontZ)), 1.6));
        d.halo(lx, 0.12, frontZ, 0xff6a40, 0.45);
        const fx = lx + 0.9;
        for (let k = 0; k < 6; k++) {
          d.solid.push(
            part(
              cyl(0.012, 0.012, 0.07, 5),
              0xd8303a,
              xf(fx + k * 0.05, 0.014, frontZ + Math.sin(k) * 0.04, 0, 0.4, Math.PI / 2),
            ),
          );
        }
      }

      // Far below: Vesuvius across the bay.
      const sea = SPEC.waterLevel;
      vesuvius(d, layout.outerX + 9, sea, -(layout.outerZ + 24), 1);
      return d.build(roundBag, plain, glow, halo, 0.9);
    },
  };
}
