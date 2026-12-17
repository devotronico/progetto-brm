/** "Giardino": mown lawn, clipped hedges, stone planters with topiary, flower boxes. */
import { Mesh, type Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import { ball, cyl, lathe, mergeParts, part, rbox, shadeVertical, xf } from '../../core/model';
import { paintCrateSide, paintLawn, paintLeaves, paintSlabs } from '../painters';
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
  id: 'giardino',
  sky: { zenith: 0x10143f, upper: 0x2b2a7c, horizon: 0xf07f6e, glow: 0xffc070, haze: 0x3a2f7c, nadir: 0x0f0e30 },
  light: {
    keyColor: 0xfff2dc,
    keyIntensity: 2.3,
    hemiSky: 0xbdb4ff,
    hemiGround: 0xc8e08a,
    hemiIntensity: 1.6,
    rimColor: 0xffa8c8,
    rimIntensity: 0.5,
  },
  ground: 'village',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.8, 0.88, 0.8],
  floorTurn: 'random',
  crateDebris: [0xf4ead6, 0xd9cdb4, 0x8a5a34, 0x6fb04a, 0xff6f91],
  festive: true,
  bulbs: [0xffd27a, 0xffa3c4, 0xfff1c4, 0xa5f0b0],
  pennants: [0xff6f91, 0xffc531, 0x7fd6ff, 0xfff3dc, 0x9be26a],
};

const STONE = 0xcfc4b4;
const STONE_LIGHT = 0xe9e0d2;
const STONE_DARK = 0xa99c8b;
const SOIL = 0x5b3a26;
const PETALS = [0xff6f91, 0xffd23f, 0xffffff, 0xff9248, 0xc58bff];

export function createGiardinoKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintLawn(256, '#86c45a', ['#9ad56a', '#74b24c', '#a6dd78', '#6aa845']), { anisotropy }),
  );
  const leafMap = bag.add(
    paintingToTexture(paintLeaves(256, '#2f7a3c', ['#3d944a', '#2a6e36', '#4aa556', '#357f40']), { anisotropy }),
  );
  const boxMap = bag.add(
    paintingToTexture(paintCrateSide(256, ['#f6eedd', '#ece2cc', '#fbf5e8'], '#d8c9ab', '#9a8462', 'none', '#ffffff'), {
      anisotropy,
    }),
  );
  const slabMap = bag.add(
    paintingToTexture(paintSlabs(256, ['#d9cfbf', '#cfc4b2', '#e2d9ca'], '#9c8f7c'), { anisotropy, repeat: true }),
  );
  const sideMap = bag.add(
    paintingToTexture(paintSlabs(256, ['#a8947c', '#9c8870', '#b29f88'], '#6e5c48'), { anisotropy, repeat: true }),
  );

  const plain = bag.add(paintedMaterial());
  const leafMaterial = bag.add(paintedMaterial(leafMap));
  const boxMaterial = bag.add(paintedMaterial(boxMap));

  // Border: a clipped hedge on a low stone kerb.
  const hedge = bag.add(shadeVertical(part(rbox(0.96, 0.6, 0.96, 0.14, 2), 0xffffff, xf(0, 0.4, 0)), 0.1, 0.7, 0.62));
  const kerb = bag.add(part(rbox(1.0, 0.14, 1.0, 0.04), STONE_DARK, xf(0, 0.07, 0)));

  // Inner wall: a square stone planter holding a topiary ball.
  const planter = bag.add(
    shadeVertical(
      mergeParts([
        part(rbox(0.9, 0.36, 0.9, 0.06), STONE, xf(0, 0.18, 0)),
        part(rbox(0.98, 0.1, 0.98, 0.04), STONE_LIGHT, xf(0, 0.4, 0)),
        part(cyl(0.34, 0.34, 0.04, 14), SOIL, xf(0, 0.45, 0)),
        part(cyl(0.05, 0.06, 0.2, 8), 0x6b4a2e, xf(0, 0.54, 0)),
      ]),
      0,
      0.45,
      0.72,
    ),
  );
  const topiary = bag.add(shadeVertical(part(ball(0.34, 16, 12), 0xffffff, xf(0, 0.84, 0)), 0.5, 1.18, 0.66));

  // Crate: a whitewashed flower box brimming with blooms.
  const flowerBox = bag.add(shadeVertical(part(rbox(0.8, 0.5, 0.8, 0.05), 0xffffff, xf(0, 0.25, 0)), 0, 0.4, 0.8));
  const blooms = [part(rbox(0.68, 0.06, 0.68, 0.02), SOIL, xf(0, 0.5, 0))];
  const spots: readonly (readonly [number, number, number])[] = [
    [-0.2, -0.2, 0],
    [0.2, -0.18, 1],
    [0, 0.02, 2],
    [-0.21, 0.2, 3],
    [0.2, 0.21, 4],
    [0.02, -0.26, 2],
    [-0.02, 0.26, 0],
  ];
  for (const [x, z, k] of spots) {
    const h = 0.62 + ((k * 37) % 10) * 0.012;
    blooms.push(part(cyl(0.018, 0.018, h - 0.5, 5), 0x4f9c45, xf(x, (h + 0.5) / 2, z)));
    blooms.push(part(ball(0.1, 9, 7), PETALS[k]!, xf(x, h + 0.04, z, 0, 0, 0, 1, 0.75, 1)));
    blooms.push(part(ball(0.04, 6, 5), 0xffe27a, xf(x, h + 0.1, z)));
  }
  blooms.push(part(ball(0.12, 8, 6), 0x4f9c45, xf(0.24, 0.56, 0.0, 0, 0, 0, 1, 0.6, 1)));
  blooms.push(part(ball(0.12, 8, 6), 0x5aaa4e, xf(-0.26, 0.56, 0.02, 0, 0, 0, 1, 0.6, 1)));
  const bloomTop = bag.add(mergeParts(blooms));

  const stageTop = bag.add(paintedMaterial(slabMap));
  const stageSide = bag.add(paintedMaterial(sideMap));

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x6a4a30, bag) },
    borderWall: {
      layers: [
        { geometry: hedge, material: leafMaterial },
        { geometry: kerb, material: plain },
      ],
      height: 0.7,
      turn: true,
    },
    innerWall: {
      layers: [
        { geometry: planter, material: plain },
        { geometry: topiary, material: leafMaterial },
      ],
      height: 1.18,
      turn: true,
    },
    crate: {
      layers: [
        { geometry: flowerBox, material: boxMaterial },
        { geometry: bloomTop, material: plain },
      ],
      height: 0.82,
      turn: true,
    },
    stageTop,
    stageSide,
    stageDepth: 1.1,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const parts = [];
      // Terracotta urns with round shrubs along the side walkways.
      const urn = (x: number, z: number, s: number): void => {
        parts.push(
          part(
            lathe(
              [
                [0, 0],
                [0.16, 0],
                [0.2, 0.06],
                [0.24, 0.26],
                [0.2, 0.36],
                [0.23, 0.4],
                [0, 0.4],
              ],
              12,
            ),
            0xc8703f,
            xf(x, 0, z, 0, 0, 0, s),
          ),
        );
        parts.push(part(ball(0.24, 10, 8), 0x3d944a, xf(x, 0.56 * s, z, 0, 0, 0, s)));
      };
      const sideX = layout.halfX + 0.62;
      for (let z = -layout.halfZ + 1.5; z <= layout.halfZ - 1; z += 3) {
        urn(-sideX, z + rng.signed() * 0.06, 0.9 + rng.next() * 0.15);
        urn(sideX, z + rng.signed() * 0.06, 0.9 + rng.next() * 0.15);
      }
      // A low flower border in front: it stays below the kerb line of the walkway.
      const frontZ = layout.halfZ + 0.66;
      for (let x = -layout.halfX + 1; x <= layout.halfX - 1; x += 0.5) {
        const k = Math.floor(rng.next() * PETALS.length);
        parts.push(
          part(
            ball(0.11, 7, 5),
            0x4f9c45,
            xf(x + rng.signed() * 0.05, 0.05, frontZ + rng.signed() * 0.08, 0, 0, 0, 1, 0.6, 1),
          ),
        );
        parts.push(part(ball(0.06, 6, 5), PETALS[k]!, xf(x + rng.signed() * 0.08, 0.14, frontZ + rng.signed() * 0.1)));
      }
      // A stone bench behind the far hedge.
      const benchZ = -(layout.halfZ + 0.62);
      parts.push(part(rbox(1.6, 0.1, 0.42, 0.03), STONE_LIGHT, xf(0, 0.36, benchZ)));
      parts.push(part(rbox(0.16, 0.34, 0.36, 0.03), STONE, xf(-0.6, 0.17, benchZ)));
      parts.push(part(rbox(0.16, 0.34, 0.36, 0.03), STONE, xf(0.6, 0.17, benchZ)));
      const mesh = new Mesh(roundBag.add(mergeParts(parts)), plain);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return [mesh];
    },
  };
}
