/** "Tetti": terracotta roof tiles, brick parapets and chimneys, crates of roof-top junk. */
import { Mesh, type Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import { ball, cyl, mergeParts, part, rbox, shadeVertical, torus, xf } from '../../core/model';
import { paintBricks, paintCrateSide, paintPlaster, paintScales, paintSlabs } from '../painters';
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
  id: 'tetti',
  sky: { zenith: 0x17103c, upper: 0x3a1f72, horizon: 0xee6c72, glow: 0xffac5a, haze: 0x47286f, nadir: 0x140c2c },
  light: {
    keyColor: 0xffeedd,
    keyIntensity: 2.3,
    hemiSky: 0xc0b0ff,
    hemiGround: 0xffa37a,
    hemiIntensity: 1.6,
    rimColor: 0xff9ac0,
    rimIntensity: 0.55,
  },
  ground: 'village',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.8, 0.8, 0.86],
  floorTurn: 'random',
  crateDebris: [0x7f9fb8, 0x64839c, 0x9ab6cc, 0x8a5a34, 0xc8703f],
  festive: true,
  bulbs: [0xffd27a, 0xff8a5c, 0xfff1c4, 0xc9a0ff],
  pennants: [0xfff3dc, 0x7fd6ff, 0xffc531, 0xff6f91, 0x9be26a],
};

const CAP = 0xe6dccb;
const CAP_DARK = 0xbcae98;
const CLAY = 0xc8703f;
const CLAY_DARK = 0x8f4a28;
const SOOT = 0x2a2230;

export function createTettiKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintScales(256, ['#d98a5e', '#cf7f54', '#e19468', '#d38458'], '#8a4a30'), { anisotropy }),
  );
  const brickMap = bag.add(
    paintingToTexture(paintBricks(256, ['#b5654a', '#a85a41', '#c07054', '#9f5540'], '#e3d2bd'), { anisotropy }),
  );
  const crateMap = bag.add(
    paintingToTexture(paintCrateSide(256, ['#88a9c2', '#7c9db6', '#93b3cb'], '#5f7f98', '#3c566c', 'none', '#ffffff'), {
      anisotropy,
    }),
  );
  const corniceMap = bag.add(
    paintingToTexture(paintSlabs(256, ['#e4d8c4', '#dacdb7', '#ebe1cf'], '#a3937b'), { anisotropy, repeat: true }),
  );
  const plasterMap = bag.add(
    paintingToTexture(paintPlaster(256, '#e2a55c', ['#d99a50', '#eab26a', '#cf8f48']), { anisotropy, repeat: true }),
  );

  const plain = bag.add(paintedMaterial());
  const brickMaterial = bag.add(paintedMaterial(brickMap));
  const crateMaterial = bag.add(paintedMaterial(crateMap));

  // Border: a brick parapet under a pale coping.
  const parapet = bag.add(shadeVertical(part(rbox(0.96, 0.5, 0.96, 0.04), 0xffffff, xf(0, 0.25, 0)), 0, 0.5, 0.74));
  const coping = bag.add(part(rbox(1.0, 0.13, 1.0, 0.045), CAP, xf(0, 0.56, 0)));

  // Inner wall: a chimney stack with two clay pots.
  const stack = bag.add(shadeVertical(part(rbox(0.8, 0.74, 0.8, 0.04), 0xffffff, xf(0, 0.37, 0)), 0, 0.7, 0.7));
  const pot = (x: number, z: number, h: number) => [
    part(cyl(0.12, 0.15, h, 10), CLAY, xf(x, 0.86 + h / 2, z)),
    part(torus(0.125, 0.03, 5, 10), CLAY_DARK, xf(x, 0.86 + h, z, Math.PI / 2, 0, 0)),
    part(cyl(0.1, 0.1, 0.02, 10), SOOT, xf(x, 0.86 + h + 0.005, z)),
  ];
  const stackTop = bag.add(
    mergeParts([
      part(rbox(0.92, 0.12, 0.92, 0.04), CAP, xf(0, 0.8, 0)),
      part(rbox(0.74, 0.05, 0.74, 0.02), CAP_DARK, xf(0, 0.875, 0)),
      ...pot(-0.17, -0.12, 0.26),
      ...pot(0.17, 0.12, 0.2),
    ]),
  );

  // Crate: a blue painted box of things nobody carried back downstairs.
  const crateBox = bag.add(shadeVertical(part(rbox(0.8, 0.6, 0.8, 0.05), 0xffffff, xf(0, 0.3, 0)), 0, 0.5, 0.78));
  const junk = bag.add(
    mergeParts([
      // a flower pot with a stubborn little plant
      part(cyl(0.13, 0.09, 0.18, 10), CLAY, xf(-0.18, 0.69, -0.16)),
      part(ball(0.12, 8, 6), 0x5aaa4e, xf(-0.18, 0.84, -0.16, 0, 0, 0, 1, 0.8, 1)),
      // a rolled-up rug
      part(cyl(0.085, 0.085, 0.62, 10), 0xd64f6a, xf(0.06, 0.685, 0.2, 0, 0.25, Math.PI / 2)),
      part(cyl(0.088, 0.088, 0.07, 10), 0xfff3dc, xf(-0.1, 0.685, 0.24, 0, 0.25, Math.PI / 2)),
      part(cyl(0.088, 0.088, 0.07, 10), 0xfff3dc, xf(0.22, 0.685, 0.16, 0, 0.25, Math.PI / 2)),
      // an old aerial
      part(cyl(0.016, 0.016, 0.5, 5), 0xb8c0cc, xf(0.22, 0.85, -0.18, 0, 0, -0.12)),
      part(cyl(0.012, 0.012, 0.34, 5), 0xb8c0cc, xf(0.25, 1.04, -0.18, 0, 0, Math.PI / 2 - 0.12)),
      part(cyl(0.012, 0.012, 0.22, 5), 0xb8c0cc, xf(0.24, 0.94, -0.18, 0, 0, Math.PI / 2 - 0.12)),
    ]),
  );

  const stageTop = bag.add(paintedMaterial(corniceMap));
  const stageSide = bag.add(paintedMaterial(plasterMap));

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x8a4a30, bag) },
    borderWall: {
      layers: [
        { geometry: parapet, material: brickMaterial },
        { geometry: coping, material: plain },
      ],
      height: 0.63,
      turn: true,
    },
    innerWall: {
      layers: [
        { geometry: stack, material: brickMaterial },
        { geometry: stackTop, material: plain },
      ],
      height: 1.14,
      turn: true,
    },
    crate: {
      layers: [
        { geometry: crateBox, material: crateMaterial },
        { geometry: junk, material: plain },
      ],
      height: 1.0,
      turn: true,
    },
    stageTop,
    stageSide,
    stageDepth: 1.5,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const parts = [];
      // Dormer-style skylights along the side walkways.
      const skylight = (x: number, z: number, turn: number): void => {
        parts.push(part(rbox(0.5, 0.26, 0.6, 0.04), 0xe2a55c, xf(x, 0.13, z, 0, turn, 0)));
        parts.push(part(rbox(0.56, 0.06, 0.66, 0.02), CLAY_DARK, xf(x, 0.29, z, 0, turn, 0)));
      };
      const sideX = layout.halfX + 0.62;
      for (let z = -layout.halfZ + 2; z <= layout.halfZ - 1.5; z += 3.5) {
        skylight(-sideX, z + rng.signed() * 0.1, 0);
        skylight(sideX, z + rng.signed() * 0.1, 0);
      }
      // A water tank and an aerial mast behind the far parapet.
      const backZ = -(layout.halfZ + 0.6);
      parts.push(part(cyl(0.3, 0.3, 0.5, 14), 0x8fa3b8, xf(layout.halfX - 2, 0.37, backZ)));
      parts.push(part(ball(0.3, 14, 6), 0xa9bccf, xf(layout.halfX - 2, 0.62, backZ, 0, 0, 0, 1, 0.3, 1)));
      for (const lx of [-0.2, 0.2]) {
        parts.push(part(cyl(0.03, 0.03, 0.14, 6), SOOT, xf(layout.halfX - 2 + lx, 0.07, backZ)));
      }
      // Flower pots in front: low enough to stay under the kerb line.
      const frontZ = layout.halfZ + 0.62;
      for (const side of [-1, 1]) {
        const x = side * (layout.halfX - 2.4);
        parts.push(part(cyl(0.16, 0.11, 0.18, 10), CLAY, xf(x, 0.09, frontZ)));
        parts.push(part(ball(0.14, 8, 6), 0x5aaa4e, xf(x, 0.24, frontZ, 0, 0, 0, 1, 0.7, 1)));
        parts.push(part(ball(0.05, 6, 5), 0xff6f91, xf(x + 0.06, 0.32, frontZ + 0.03)));
        parts.push(part(ball(0.05, 6, 5), 0xffd23f, xf(x - 0.06, 0.31, frontZ - 0.02)));
      }
      const mesh = new Mesh(roundBag.add(mergeParts(parts)), plain);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return [mesh];
    },
  };
}
