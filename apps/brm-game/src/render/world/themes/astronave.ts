/**
 * "Astronave" (world 8 of the adventure, the aliens): the deck of a spaceship
 * landed on an alien planet, under a violet sky with a ringed planet. Riveted
 * deck plates with light strips, hull bulkheads, energy pylons crowned with
 * crystals, cargo pods; glowing crystals, alien plants, a radar dish and a
 * flying saucer hovering beside the stage, craters far below.
 */
import { OctahedronGeometry, type BufferGeometry, type Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import type { Rng } from '../../core/math';
import { ball, cyl, dome, mergeParts, part, rbox, shadeVertical, torus, xf } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintDeckPlate, paintHullPanels } from '../painters';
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
  id: 'astronave',
  sky: {
    zenith: 0x0a0628,
    upper: 0x2c1260,
    horizon: 0x1f9a96,
    glow: 0x7affd8,
    haze: 0x3a2a7a,
    nadir: 0x1c0e3e,
    stars: 1.7,
    orb: { color: 0xff9ad8, size: 0.2, ring: true },
  },
  light: {
    keyColor: 0xece4ff,
    keyIntensity: 2.4,
    hemiSky: 0xa890ff,
    hemiGround: 0x40c0b0,
    hemiIntensity: 1.6,
    rimColor: 0x40ffe0,
    rimIntensity: 0.75,
  },
  ground: 'crater',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.88, 0.86, 0.96],
  floorTurn: 'checker',
  crateDebris: [0x9a6ae0, 0x6a4ab0, 0xc8cde0, 0x5ff0e0],
  festive: false,
  bulbs: [],
  pennants: [],
};

const HULL = 0x7a7f9c;
const HULL_DARK = 0x464a64;
const METAL = 0xb8bdd2;
const TEAL = 0x5ff0e0;
const MAGENTA = 0xe46cff;
const PLANT = 0x3fbf8a;

/** A crystal: a stretched octahedron, tipped by `tilt` towards `yaw`. */
function crystal(
  radius: number,
  height: number,
  color: number,
  x: number,
  y: number,
  z: number,
  tilt: number,
  yaw: number,
): BufferGeometry {
  const g = new OctahedronGeometry(radius, 0)
    .scale(1, height / radius / 2, 1)
    .rotateZ(tilt)
    .rotateY(yaw);
  return part(g, color, xf(x, y, z));
}

/** A cluster of glowing crystals on the walkway. */
function crystals(d: Dressing, rng: Rng, x: number, z: number): void {
  const color = rng.next() < 0.5 ? TEAL : MAGENTA;
  d.solid.push(part(ball(0.2, 8, 5), HULL_DARK, xf(x, 0, z, 0, 0, 0, 1, 0.4, 1)));
  for (let i = 0; i < 4; i++) {
    const h = 0.35 + rng.next() * 0.45;
    const a = (i / 4) * Math.PI * 2 + rng.next();
    d.glowing.push(
      brighten(
        crystal(
          0.08 + rng.next() * 0.04,
          h,
          color,
          x + Math.cos(a) * 0.1,
          h * 0.4,
          z + Math.sin(a) * 0.1,
          i === 0 ? 0 : 0.45,
          a,
        ),
        1.25,
      ),
    );
  }
  d.halo(x, 0.35, z, color, 0.8);
}

/** An alien plant: a curling stalk, two broad leaves and a glowing bulb. */
function plant(d: Dressing, rng: Rng, x: number, z: number, height: number): void {
  let px = x;
  let py = 0;
  const bend = rng.signed() * 0.25;
  for (let i = 0; i < 3; i++) {
    const len = height / 3;
    const tilt = bend * (i + 1);
    d.solid.push(
      part(cyl(0.025, 0.035, len, 6), PLANT, xf(px - Math.sin(tilt) * len * 0.5, py + len / 2, z, 0, 0, tilt)),
    );
    px -= Math.sin(tilt) * len;
    py += Math.cos(tilt) * len;
  }
  for (const side of [-1, 1]) {
    d.solid.push(part(ball(0.18, 8, 4), 0x2f9a70, xf(x + side * 0.14, 0.12, z, 0, 0, side * 0.5, 1, 0.12, 0.45)));
  }
  const color = rng.next() < 0.5 ? 0xffe066 : MAGENTA;
  d.glowing.push(brighten(part(ball(0.08, 10, 8), color, xf(px, py + 0.05, z)), 1.5));
  d.halo(px, py + 0.05, z, color, 0.6);
}

/** A flying saucer: a lens-shaped disc, a glass dome and a ring of lights underneath. */
function saucer(d: Dressing, x: number, y: number, z: number, r: number): void {
  d.solid.push(part(ball(r, 24, 10), METAL, xf(x, y, z, 0, 0, 0, 1, 0.18, 1)));
  d.solid.push(part(torus(r * 0.98, r * 0.04, 6, 32), HULL_DARK, xf(x, y, z, Math.PI / 2, 0, 0)));
  d.solid.push(part(dome(r * 0.42, 16, 6), 0x9adfff, xf(x, y + r * 0.1, z)));
  d.solid.push(part(cyl(r * 0.35, r * 0.25, r * 0.12, 16), HULL_DARK, xf(x, y - r * 0.18, z)));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const lx = x + Math.cos(a) * r * 0.78;
    const lz = z + Math.sin(a) * r * 0.78;
    const color = i % 2 === 0 ? TEAL : 0xffe066;
    d.glowing.push(brighten(part(ball(r * 0.05, 6, 5), color, xf(lx, y - r * 0.08, lz)), 1.6));
    d.halo(lx, y - r * 0.1, lz, color, 0.5);
  }
  d.glowing.push(brighten(part(cyl(r * 0.2, r * 0.2, 0.02, 16), TEAL, xf(x, y - r * 0.245, z)), 1.4));
  d.halo(x, y - r * 0.3, z, TEAL, 1);
}

export function createAstronaveKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintDeckPlate(256, '#a2a8c0', '#3e4358', '#dadeee', '#5ff0e0'), { anisotropy }),
  );
  const hullMap = bag.add(
    paintingToTexture(paintHullPanels(256, '#737a98', '#8289aa', '#2a2e42', '#5ff0e0'), { anisotropy, repeat: true }),
  );
  const podMap = bag.add(
    paintingToTexture(paintHullPanels(256, '#8a62d6', '#9a74e2', '#3a2a66', '#ffe066'), { anisotropy }),
  );
  const deckMap = bag.add(
    paintingToTexture(paintDeckPlate(256, '#6c7290', '#2c3044', '#b0b6cc', '#e46cff'), { anisotropy, repeat: true }),
  );

  const plain = bag.add(paintedMaterial());
  const glow = glowMaterial(bag);
  const hullMaterial = bag.add(paintedMaterial(hullMap));
  const podMaterial = bag.add(paintedMaterial(podMap));
  const halo = haloTexture(bag);

  // Border: a rounded hull bulkhead with a light panel set in its top.
  const bulkhead = bag.add(shadeVertical(part(rbox(0.96, 0.56, 0.96, 0.1, 2), 0xffffff, xf(0, 0.28, 0)), 0, 0.56, 0.7));
  const bulkheadLight = bag.add(part(rbox(0.26, 0.02, 0.26, 0.008), 0x46cfc4, xf(0, 0.565, 0)));

  // Inner wall: an energy pylon on a metal base, crowned with a glowing crystal.
  const pylonBase = bag.add(
    shadeVertical(part(rbox(0.84, 0.34, 0.84, 0.08, 2), 0xffffff, xf(0, 0.17, 0)), 0, 0.34, 0.7),
  );
  const pylon = bag.add(
    shadeVertical(
      mergeParts([
        part(cyl(0.3, 0.36, 0.08, 6), HULL_DARK, xf(0, 0.38, 0)),
        part(cyl(0.14, 0.2, 0.42, 6), METAL, xf(0, 0.63, 0)),
        part(torus(0.2, 0.035, 6, 16), HULL_DARK, xf(0, 0.84, 0, Math.PI / 2, 0, 0)),
        part(cyl(0.05, 0.05, 0.6, 6), HULL, xf(0.24, 0.62, 0.24)),
        part(cyl(0.05, 0.05, 0.6, 6), HULL, xf(-0.24, 0.62, -0.24)),
      ]),
      0.34,
      0.9,
      0.7,
    ),
  );
  const pylonCrystal = bag.add(
    mergeParts([
      brighten(crystal(0.17, 0.5, MAGENTA, 0, 1.08, 0, 0, Math.PI / 4), 1.3),
      brighten(part(ball(0.035, 6, 5), TEAL, xf(0.24, 0.94, 0.24)), 1.5),
      brighten(part(ball(0.035, 6, 5), TEAL, xf(-0.24, 0.94, -0.24)), 1.5),
    ]),
  );

  // Crate: a rounded cargo pod with a band of lights around it.
  const podBody = bag.add(
    shadeVertical(part(rbox(0.78, 0.58, 0.78, 0.18, 3), 0xffffff, xf(0, 0.29, 0)), 0, 0.58, 0.72),
  );
  const podTrim = bag.add(
    mergeParts([
      part(rbox(0.82, 0.08, 0.82, 0.04, 2), HULL_DARK, xf(0, 0.12, 0)),
      part(cyl(0.16, 0.16, 0.04, 12), HULL_DARK, xf(0, 0.585, 0)),
      part(cyl(0.05, 0.05, 0.05, 8), METAL, xf(0, 0.62, 0)),
    ]),
  );
  const podLights = bag.add(brighten(part(rbox(0.8, 0.035, 0.8, 0.015), 0xffe066, xf(0, 0.18, 0)), 1.3));

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x3a3f54, bag) },
    borderWall: {
      layers: [
        { geometry: bulkhead, material: hullMaterial },
        { geometry: bulkheadLight, material: glow },
      ],
      height: 0.57,
      turn: true,
    },
    innerWall: {
      layers: [
        { geometry: pylonBase, material: hullMaterial },
        { geometry: pylon, material: plain },
        { geometry: pylonCrystal, material: glow },
      ],
      height: 1.33,
      turn: false,
    },
    crate: {
      layers: [
        { geometry: podBody, material: podMaterial },
        { geometry: podTrim, material: plain },
        { geometry: podLights, material: glow },
      ],
      height: 0.65,
      turn: true,
    },
    stageTop: bag.add(paintedMaterial(deckMap)),
    stageSide: bag.add(paintedMaterial(hullMap)),
    stageDepth: 1.0,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const d = new Dressing();
      const sideX = layout.halfX + 0.6;
      // Crystals and alien plants along the side walkways.
      let k = 0;
      for (let z = -layout.halfZ + 1.2; z <= layout.halfZ - 0.8; z += 1.9, k++) {
        for (const side of [-1, 1]) {
          const x = side * sideX + rng.signed() * 0.1;
          if ((k + (side > 0 ? 1 : 0)) % 2 === 0) crystals(d, rng, x, z);
          else plant(d, rng, x, z, 0.8 + rng.next() * 0.6);
        }
      }
      // Behind the far wall: a radar dish, consoles and a flying saucer hovering beyond the stage.
      const backZ = -(layout.halfZ + 0.62);
      const dishX = layout.halfX - 1.6;
      d.solid.push(part(cyl(0.05, 0.07, 1.1, 8), METAL, xf(dishX, 0.55, backZ)));
      d.solid.push(part(dome(0.5, 16, 5), METAL, xf(dishX, 1.25, backZ + 0.1, -2.3, 0, 0, 1, 0.45, 1)));
      d.solid.push(part(cyl(0.015, 0.015, 0.4, 5), HULL_DARK, xf(dishX, 1.3, backZ + 0.25, -0.75, 0, 0)));
      d.glowing.push(brighten(part(ball(0.04, 6, 5), 0xff5a5a, xf(dishX, 1.45, backZ + 0.4)), 1.6));
      d.halo(dishX, 1.45, backZ + 0.4, 0xff5a5a, 0.6);
      for (let x = -layout.halfX + 1.6; x <= layout.halfX - 3.2; x += 2.4) {
        d.solid.push(part(rbox(0.7, 0.42, 0.36, 0.06), HULL_DARK, xf(x, 0.21, backZ)));
        d.glowing.push(brighten(part(rbox(0.56, 0.2, 0.02, 0.008), TEAL, xf(x, 0.3, backZ + 0.18, -0.3, 0, 0)), 1.2));
        d.halo(x, 0.32, backZ + 0.2, TEAL, 0.4);
      }
      saucer(d, rng.signed() * layout.halfX * 0.4, 2.5, -(layout.outerZ + 3), 1.5);
      // Floor lights along the front, low.
      const frontZ = layout.halfZ + 0.62;
      for (let x = -layout.halfX + 1; x <= layout.halfX - 1; x += 1.2) {
        d.glowing.push(brighten(part(cyl(0.06, 0.07, 0.04, 8), TEAL, xf(x, 0.02, frontZ)), 1.3));
        d.halo(x, 0.05, frontZ, TEAL, 0.35);
      }
      return d.build(roundBag, plain, glow, halo, 0.8);
    },
  };
}
