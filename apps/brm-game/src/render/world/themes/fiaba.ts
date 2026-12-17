/**
 * "Fiaba" (world 2 of the adventure, the slimes): a dreamy fairy-tale castle at
 * dusk, over a sea of pastel clouds. Pastel paving in bright moss, castle walls
 * with merlons, little round towers with pointed roofs, treasure chests; giant
 * spotted mushrooms, banners, corner towers, floating islands and sparkles.
 */
import type { Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import type { Rng } from '../../core/math';
import { ball, cyl, dome, mergeParts, part, rbox, shadeVertical, xf } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintAshlar, paintChestSide, paintPavers, paintSlabs } from '../painters';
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
  id: 'fiaba',
  sky: {
    zenith: 0x2b2a72,
    upper: 0x6c4fb0,
    horizon: 0xffa8cc,
    glow: 0xffd8a0,
    haze: 0xb391dc,
    nadir: 0x5a4a98,
    stars: 1.5,
    orb: { color: 0xffe8f4, size: 0.15, ring: false },
  },
  light: {
    keyColor: 0xfff0f4,
    keyIntensity: 2.4,
    hemiSky: 0xd9c9ff,
    hemiGround: 0xa9e0b4,
    hemiIntensity: 1.7,
    rimColor: 0xff9ad6,
    rimIntensity: 0.6,
  },
  ground: 'clouds',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.9, 0.87, 0.95],
  floorTurn: 'random',
  crateDebris: [0x9a5a30, 0x7a4424, 0xf2c14e, 0xb87a44],
  festive: false,
  bulbs: [],
  pennants: [],
};

const CASTLE = 0xd3cde3;
const CASTLE_DARK = 0xa59dc0;
const ROOFS = [0x5b7be0, 0xe8689f, 0x8a64d6] as const;
const GOLD = 0xf2c14e;
const STEM = 0xf4ead6;
const CAPS = [0xe8434f, 0xa86ae0, 0xff8fb8] as const;
const SPARKLE = 0xfff2b0;

/** A giant mushroom: a pale stem and a spotted cap. */
function mushroom(d: Dressing, rng: Rng, x: number, z: number, s: number): void {
  const cap = rng.pick(CAPS);
  d.solid.push(part(cyl(0.09, 0.13, 0.5, 10), STEM, xf(x, 0.25 * s, z, 0, 0, 0, s)));
  d.solid.push(part(dome(0.32, 16, 6), cap, xf(x, 0.48 * s, z, 0, 0, 0, s, 0.7 * s, s)));
  d.solid.push(part(cyl(0.3, 0.3, 0.03, 16), 0xf0dccc, xf(x, 0.48 * s, z, 0, 0, 0, s)));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng.next();
    const up = 0.5 + rng.next() * 0.35;
    const r = 0.32 * Math.cos(up) * s;
    const y = 0.48 * s + 0.32 * 0.7 * Math.sin(up) * s;
    d.solid.push(
      part(ball(0.045 * s, 6, 4), 0xffffff, xf(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, 0, 0, 1, 0.5, 1)),
    );
  }
}

/** A tower of the castle: stone drum, a ring of merlons, a pointed roof with a pennon. */
function tower(d: Dressing, x: number, z: number, radius: number, height: number, roof: number): void {
  d.solid.push(
    shadeVertical(part(cyl(radius, radius * 1.08, height, 16), CASTLE, xf(x, height / 2, z)), 0, height, 0.7),
  );
  d.solid.push(part(cyl(radius * 1.12, radius * 1.12, 0.12, 16), CASTLE_DARK, xf(x, height + 0.06, z)));
  d.solid.push(part(cyl(0, radius * 1.25, radius * 2.2, 16), roof, xf(x, height + 0.12 + radius * 1.1, z)));
  const top = height + 0.12 + radius * 2.2;
  d.solid.push(part(cyl(0.015, 0.015, 0.4, 5), 0x6b5a4a, xf(x, top + 0.2, z)));
  d.solid.push(
    part(rbox(0.26, 0.14, 0.02, 0.005), roof === ROOFS[1] ? ROOFS[0] : ROOFS[1], xf(x + 0.14, top + 0.32, z)),
  );
  d.glowing.push(brighten(part(ball(0.05, 8, 6), GOLD, xf(x, top + 0.02, z)), 1.2));
}

/** An island of turf and rock floating beside the stage, a tiny tree on it. */
function island(d: Dressing, rng: Rng, x: number, y: number, z: number, s: number): void {
  d.solid.push(part(cyl(0.7 * s, 0.05, 1.1 * s, 9), 0x8c7aa8, xf(x, y - 0.55 * s, z, 0, rng.next(), 0)));
  d.solid.push(part(cyl(0.74 * s, 0.7 * s, 0.14 * s, 12), 0x7fcf8a, xf(x, y + 0.05 * s, z)));
  d.solid.push(part(cyl(0.04 * s, 0.06 * s, 0.5 * s, 6), 0x8a5a3a, xf(x + 0.15 * s, y + 0.37 * s, z)));
  d.solid.push(part(ball(0.28 * s, 10, 8), 0xff9ac8, xf(x + 0.15 * s, y + 0.75 * s, z)));
}

export function createFiabaKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintPavers(256, ['#ecdcf4', '#f8d9e6', '#dfe7f8', '#f4e8d2'], '#79c986', '#ffffff'), {
      anisotropy,
    }),
  );
  const stoneMap = bag.add(
    paintingToTexture(paintAshlar(256, ['#cfc8e2', '#c3bbd8', '#d9d3ea', '#bab1cf'], '#8c84a8', 3, 233, null), {
      anisotropy,
      repeat: true,
    }),
  );
  const chestMap = bag.add(
    paintingToTexture(paintChestSide(256, ['#a8643a', '#9a5a32', '#b06c40', '#94552e'], '#e2b23e', '#fff0b0'), {
      anisotropy,
    }),
  );
  const pathMap = bag.add(
    paintingToTexture(paintSlabs(256, ['#f0e4f6', '#e6d9f1', '#f6edf8', '#ece0f4'], '#b8a5cf'), {
      anisotropy,
      repeat: true,
    }),
  );
  const sideMap = bag.add(
    paintingToTexture(paintAshlar(256, ['#a99fc4', '#9f95bb', '#b3aacd'], '#6e6690', 2, 239, null), {
      anisotropy,
      repeat: true,
    }),
  );

  const plain = bag.add(paintedMaterial());
  const glow = glowMaterial(bag);
  const stoneMaterial = bag.add(paintedMaterial(stoneMap));
  const chestMaterial = bag.add(paintedMaterial(chestMap));
  const halo = haloTexture(bag);

  // Border: a castle wall with a merlon on every corner of the cell.
  const borderBlock = bag.add(
    shadeVertical(part(rbox(0.96, 0.48, 0.96, 0.04), 0xffffff, xf(0, 0.24, 0)), 0, 0.5, 0.74),
  );
  const merlons = [part(rbox(1.0, 0.08, 1.0, 0.03), CASTLE_DARK, xf(0, 0.52, 0))];
  for (const mx of [-0.3, 0.3]) {
    for (const mz of [-0.3, 0.3]) merlons.push(part(rbox(0.3, 0.2, 0.3, 0.03), CASTLE, xf(mx, 0.66, mz)));
  }
  const borderTop = bag.add(shadeVertical(mergeParts(merlons), 0.48, 0.76, 0.8));

  // Inner wall: a little round tower under a pointed blue roof.
  const towerBody = bag.add(shadeVertical(part(cyl(0.36, 0.4, 0.72, 18), 0xffffff, xf(0, 0.36, 0)), 0, 0.72, 0.7));
  const towerTop = bag.add(
    mergeParts([
      part(cyl(0.43, 0.43, 0.1, 18), CASTLE_DARK, xf(0, 0.77, 0)),
      part(cyl(0, 0.47, 0.5, 18), ROOFS[0], xf(0, 1.07, 0)),
      part(rbox(0.1, 0.16, 0.04, 0.02), 0x3a3060, xf(0, 0.42, 0.37)),
    ]),
  );
  const towerGold = bag.add(
    mergeParts([
      brighten(part(ball(0.06, 10, 8), GOLD, xf(0, 1.34, 0)), 1.25),
      brighten(part(rbox(0.09, 0.13, 0.02, 0.02), 0xffd27a, xf(0, 0.43, 0.39)), 1.4),
    ]),
  );

  // Crate: a treasure chest with a rounded lid, its lock towards the camera.
  const chestBox = bag.add(shadeVertical(part(rbox(0.78, 0.42, 0.6, 0.04), 0xffffff, xf(0, 0.21, 0)), 0, 0.42, 0.75));
  const chestLid = bag.add(
    shadeVertical(part(cyl(0.3, 0.3, 0.8, 16), 0xffffff, xf(0, 0.42, 0, 0, 0, Math.PI / 2, 1, 1, 0.9)), 0.4, 0.7, 0.9),
  );
  const chestTrim = bag.add(
    mergeParts([
      part(cyl(0.315, 0.315, 0.09, 16), GOLD, xf(-0.26, 0.42, 0, 0, 0, Math.PI / 2, 1, 1, 0.9)),
      part(cyl(0.315, 0.315, 0.09, 16), GOLD, xf(0.26, 0.42, 0, 0, 0, Math.PI / 2, 1, 1, 0.9)),
      part(rbox(0.16, 0.18, 0.04, 0.02), GOLD, xf(0, 0.4, 0.31)),
      part(cyl(0.025, 0.025, 0.02, 8), 0x3a2410, xf(0, 0.38, 0.335, Math.PI / 2, 0, 0)),
    ]),
  );

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x6a8f74, bag) },
    borderWall: {
      layers: [
        { geometry: borderBlock, material: stoneMaterial },
        { geometry: borderTop, material: plain },
      ],
      height: 0.76,
      turn: true,
    },
    innerWall: {
      layers: [
        { geometry: towerBody, material: stoneMaterial },
        { geometry: towerTop, material: plain },
        { geometry: towerGold, material: glow },
      ],
      height: 1.4,
      turn: false,
    },
    crate: {
      layers: [
        { geometry: chestBox, material: chestMaterial },
        { geometry: chestLid, material: chestMaterial },
        { geometry: chestTrim, material: plain },
      ],
      height: 0.72,
      turn: false,
    },
    stageTop: bag.add(paintedMaterial(pathMap)),
    stageSide: bag.add(paintedMaterial(sideMap)),
    stageDepth: 1.2,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const d = new Dressing();
      const sideX = layout.halfX + 0.6;
      // Giant mushrooms along the side walkways, sparkles drifting above them.
      for (let z = -layout.halfZ + 1.4; z <= layout.halfZ - 0.8; z += 2.3) {
        for (const side of [-1, 1]) {
          mushroom(d, rng, side * sideX + rng.signed() * 0.1, z + rng.signed() * 0.2, 0.85 + rng.next() * 0.5);
        }
      }
      for (let i = 0; i < 14; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (sideX + rng.signed() * 0.4);
        const z = -layout.halfZ + rng.next() * layout.halfZ * 2;
        const y = 0.9 + rng.next() * 1.4;
        d.glowing.push(brighten(part(ball(0.03, 6, 4), SPARKLE, xf(x, y, z)), 1.8));
        d.halo(x, y, z, i % 3 === 0 ? 0xff9ad6 : SPARKLE, 0.55);
      }
      // Towers at the far corners and banners between them.
      const backZ = -(layout.halfZ + 0.62);
      tower(d, -layout.halfX - 0.1, backZ, 0.42, 1.5, ROOFS[1]);
      tower(d, layout.halfX + 0.1, backZ, 0.42, 1.5, ROOFS[0]);
      for (let x = -layout.halfX + 2.2; x <= layout.halfX - 2.2; x += 2.6) {
        const color = rng.pick(ROOFS);
        d.solid.push(part(cyl(0.025, 0.03, 1.5, 6), 0x7a5a40, xf(x, 0.75, backZ)));
        d.solid.push(part(rbox(0.36, 0.05, 0.05, 0.02), GOLD, xf(x, 1.42, backZ + 0.03)));
        d.solid.push(part(rbox(0.32, 0.6, 0.02, 0.008), color, xf(x, 1.1, backZ + 0.04)));
        d.solid.push(part(cyl(0, 0.16, 0.16, 3), color, xf(x, 0.74, backZ + 0.04, Math.PI, 0, 0, 1, 1, 0.12)));
        d.solid.push(part(ball(0.035, 6, 5), GOLD, xf(x, 1.5, backZ)));
      }
      // Glowing flowers along the front, low enough to stay under the playfield.
      const frontZ = layout.halfZ + 0.62;
      for (let x = -layout.halfX + 1; x <= layout.halfX - 1; x += 0.8) {
        const fx = x + rng.signed() * 0.15;
        const fz = frontZ + rng.signed() * 0.12;
        d.solid.push(part(ball(0.1, 7, 5), 0x6fc27e, xf(fx, 0.04, fz, 0, 0, 0, 1, 0.5, 1)));
        if (rng.next() < 0.55) {
          const color = rng.next() < 0.5 ? 0xff9ad6 : 0x9ad8ff;
          d.glowing.push(brighten(part(ball(0.045, 7, 5), color, xf(fx, 0.12, fz)), 1.5));
          d.halo(fx, 0.14, fz, color, 0.45);
        }
      }
      // Islands floating beside the stage.
      for (const side of [-1, 1]) {
        island(d, rng, side * (layout.outerX + 2.6), -0.6 + rng.next() * 0.8, -layout.halfZ * 0.4 + rng.signed(), 1.1);
        island(d, rng, side * (layout.outerX + 1.8), -1.6 + rng.next() * 0.6, layout.halfZ * 0.5 + rng.signed(), 0.7);
      }
      return d.build(roundBag, plain, glow, halo, 0.6);
    },
  };
}
