/** "Molo": a wooden pier over the evening sea, quay stones and bollards, barrels. */
import { Mesh, type Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import { ball, cyl, lathe, mergeParts, part, rbox, shadeVertical, torus, xf } from '../../core/model';
import { MOLO } from '../land/lands/molo';
import { paintBarrel, paintDeck, paintPlanks } from '../painters';
import {
  createTileGeometry,
  paintedMaterial,
  tileMaterials,
  type KitEnv,
  type StageLayout,
  type ThemeKit,
  type ThemeSpec,
} from '../themeKit';
import type { Rng } from '../../core/math';
import type { ResourceBag } from '../../core/resources';

const SPEC: ThemeSpec = {
  id: 'molo',
  sky: { zenith: 0x0f1746, upper: 0x26308a, horizon: 0xf2876a, glow: 0xffbe6a, haze: 0x2d3f8c, nadir: 0x0b1840 },
  light: {
    keyColor: 0xfff0e0,
    keyIntensity: 2.3,
    hemiSky: 0xb4c0ff,
    hemiGround: 0x7fb6d8,
    hemiIntensity: 1.6,
    rimColor: 0xffb09a,
    rimIntensity: 0.5,
  },
  ground: 'water',
  floorTintA: [1, 1, 1],
  floorTintB: [0.8, 0.78, 0.8],
  floorTurn: 'checker',
  crateDebris: [0xb8532a, 0x8f3d1c, 0xd9894a, 0xd39a2e],
  festive: true,
  bulbs: [0xffd27a, 0xff9a6a, 0xfff1c4, 0x8fdcff],
  pennants: [0xf0503c, 0xfff3dc, 0x3d8bff, 0xffc531, 0xfff3dc],
};

const GRANITE = 0x8f9bb0;
const GRANITE_LIGHT = 0xb9c4d6;
const GRANITE_DARK = 0x6c7890;
const IRON = 0x3a4256;
const ROPE = 0xe0c68a;

export function createMoloKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintPlanks(256, ['#d3c7b0', '#c8bba3', '#ddd2bd', '#cdc1a9'], '#7d6a55', '#6a5a50'), {
      anisotropy,
    }),
  );
  const barrelMap = bag.add(
    paintingToTexture(paintBarrel(256, ['#b8532a', '#aa4822', '#c55f33'], '#5f2710', '#d39a2e', '#f4d06c'), {
      anisotropy,
    }),
  );
  const deckMap = bag.add(
    paintingToTexture(paintDeck(256, ['#b98550', '#ad7945', '#c39058', '#b17d49'], '#5e3a1a'), {
      anisotropy,
      repeat: true,
    }),
  );
  const sideMap = bag.add(
    paintingToTexture(paintDeck(256, ['#7d5634', '#724c2c', '#87603c', '#77502f'], '#3c2412'), {
      anisotropy,
      repeat: true,
    }),
  );

  const plain = bag.add(paintedMaterial());
  const barrelMaterial = bag.add(paintedMaterial(barrelMap));

  // Border: two courses of quay stones.
  const borderWall = bag.add(
    shadeVertical(
      mergeParts([
        part(rbox(0.98, 0.36, 0.98, 0.07), GRANITE, xf(0, 0.18, 0)),
        part(rbox(0.9, 0.28, 0.9, 0.07), GRANITE_LIGHT, xf(0, 0.48, 0)),
      ]),
      0,
      0.5,
      0.7,
    ),
  );

  // Inner wall: a stone block carrying an iron mooring bollard with a coil of rope.
  const innerWall = bag.add(
    shadeVertical(
      mergeParts([
        part(rbox(0.94, 0.34, 0.94, 0.07), GRANITE_DARK, xf(0, 0.17, 0)),
        part(rbox(0.8, 0.12, 0.8, 0.05), GRANITE_LIGHT, xf(0, 0.39, 0)),
        part(
          lathe(
            [
              [0, 0.44],
              [0.25, 0.44],
              [0.25, 0.5],
              [0.16, 0.56],
              [0.15, 0.8],
              [0.26, 0.86],
              [0.27, 0.94],
              [0.2, 1.0],
              [0, 1.02],
            ],
            14,
          ),
          IRON,
        ),
        part(torus(0.19, 0.045, 6, 14), ROPE, xf(0, 0.6, 0, Math.PI / 2, 0, 0)),
        part(torus(0.19, 0.045, 6, 14), ROPE, xf(0, 0.68, 0, Math.PI / 2, 0, 0)),
      ]),
      0,
      0.6,
      0.72,
    ),
  );

  // Crate: a stout barrel. The texture wraps around the staves; the lid is plain.
  const staves: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    staves.push([0.27 + 0.075 * Math.sin(Math.PI * t), 0.02 + 0.75 * t]);
  }
  const barrelBody = bag.add(shadeVertical(part(lathe(staves, 18), 0xffffff), 0, 0.5, 0.78));
  const barrelLid = bag.add(
    mergeParts([
      part(cyl(0.3, 0.3, 0.03, 18), 0xd9894a, xf(0, 0.765, 0)),
      part(torus(0.305, 0.028, 5, 18), 0xd39a2e, xf(0, 0.775, 0, Math.PI / 2, 0, 0)),
      part(cyl(0.045, 0.045, 0.04, 8), 0x5f2710, xf(0.12, 0.79, 0.06)),
      part(cyl(0.32, 0.32, 0.02, 18), 0x6a4020, xf(0, 0.01, 0)),
    ]),
  );

  const stageTop = bag.add(paintedMaterial(deckMap));
  const stageSide = bag.add(paintedMaterial(sideMap));

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x7d6a55, bag) },
    borderWall: { layers: [{ geometry: borderWall, material: plain }], height: 0.62, turn: true },
    innerWall: { layers: [{ geometry: innerWall, material: plain }], height: 1.02, turn: true },
    crate: {
      layers: [
        { geometry: barrelBody, material: barrelMaterial },
        { geometry: barrelLid, material: plain },
      ],
      height: 0.8,
      turn: true,
    },
    stageTop,
    stageSide,
    stageDepth: 0.7,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const parts = [];
      const depth = MOLO.look.depth + 0.9;
      // Piles under the pier, down into the water.
      const pile = (x: number, z: number): void => {
        parts.push(part(cyl(0.2, 0.22, depth, 10), 0x5e3f24, xf(x, -depth / 2 - 0.1, z)));
        parts.push(part(torus(0.215, 0.04, 5, 10), 0x2c3140, xf(x, -0.9, z, Math.PI / 2, 0, 0)));
      };
      const px = layout.outerX - 0.45;
      const pz = layout.outerZ - 0.45;
      for (let x = -px; x <= px + 0.01; x += (2 * px) / 4) {
        pile(x, -pz);
        pile(x, pz);
      }
      for (let z = -pz + (2 * pz) / 3; z < pz - 0.01; z += (2 * pz) / 3) {
        pile(-px, z);
        pile(px, z);
      }
      // Mooring posts with rope caps along the side walkways.
      const post = (x: number, z: number): void => {
        parts.push(part(cyl(0.13, 0.15, 0.46, 10), 0x6a4526, xf(x, 0.23, z)));
        parts.push(part(ball(0.14, 10, 6), 0x8a5c34, xf(x, 0.46, z, 0, 0, 0, 1, 0.5, 1)));
        parts.push(part(torus(0.15, 0.035, 5, 12), ROPE, xf(x, 0.3, z, Math.PI / 2, 0, 0)));
      };
      const sideX = layout.halfX + 0.66;
      for (let z = -layout.halfZ + 1.5; z <= layout.halfZ - 1; z += 3) {
        post(-sideX, z + rng.signed() * 0.05);
        post(sideX, z + rng.signed() * 0.05);
      }
      // A lifebuoy lying on the front walkway and a coil of rope at the back.
      const frontZ = layout.halfZ + 0.62;
      parts.push(part(torus(0.24, 0.085, 8, 18), 0xfff3dc, xf(-layout.halfX + 2.2, 0.09, frontZ, Math.PI / 2, 0, 0)));
      for (let i = 0; i < 4; i++) {
        parts.push(
          part(
            torus(0.24, 0.088, 8, 5, Math.PI / 4),
            0xf0503c,
            xf(-layout.halfX + 2.2, 0.09, frontZ, Math.PI / 2, 0, (i * Math.PI) / 2),
          ),
        );
      }
      for (let i = 0; i < 3; i++) {
        parts.push(
          part(
            torus(0.2 - i * 0.03, 0.045, 6, 14),
            ROPE,
            xf(layout.halfX - 2, 0.05 + i * 0.07, -(layout.halfZ + 0.6), Math.PI / 2, 0, 0),
          ),
        );
      }
      const mesh = new Mesh(roundBag.add(mergeParts(parts)), plain);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return [mesh];
    },
  };
}
