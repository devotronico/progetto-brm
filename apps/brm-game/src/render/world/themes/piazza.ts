/** "Piazza": warm cobblestones, slate balustrades and pillars, wooden firework crates. */
import { Mesh, type Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import { ball, cyl, mergeParts, part, rbox, shadeVertical, xf } from '../../core/model';
import { paintCobbles, paintCrateSide, paintSlabs } from '../painters';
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
  id: 'piazza',
  sky: { zenith: 0x15113f, upper: 0x34217a, horizon: 0xe4687a, glow: 0xffb45e, haze: 0x3f2a78, nadir: 0x110d30 },
  light: {
    keyColor: 0xffe9c8,
    keyIntensity: 2.5,
    hemiSky: 0xd4ccff,
    hemiGround: 0xffa070,
    hemiIntensity: 1.5,
    rimColor: 0xff9fc4,
    rimIntensity: 0.55,
  },
  ground: 'village',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.84, 0.8, 0.82],
  floorTurn: 'random',
  crateDebris: [0xd9924a, 0xb87434, 0x8a5526, 0xe8b06a],
  festive: true,
  bulbs: [0xffd27a, 0xff8a5c, 0xfff1c4, 0x7fd6ff],
  pennants: [0xf0503c, 0xffc531, 0x3d8bff, 0x3ecf7a, 0xfff3dc],
};

const STONE = 0x6f7396;
const STONE_LIGHT = 0x999dc0;
const STONE_DARK = 0x505377;

export function createPiazzaKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintCobbles(256, ['#f6dcae', '#efd09c', '#fae6c2', '#e9c58d'], '#ad8355'), { anisotropy }),
  );
  const crateMap = bag.add(
    paintingToTexture(paintCrateSide(256, ['#e0a058', '#d6934b', '#e6ab66'], '#a9662b', '#6e3f17', 'star', '#e8483a'), {
      anisotropy,
    }),
  );
  const slabMap = bag.add(
    paintingToTexture(paintSlabs(256, ['#7a6da3', '#72659b', '#8377ac'], '#4c4077'), { anisotropy, repeat: true }),
  );
  const sideMap = bag.add(
    paintingToTexture(paintSlabs(256, ['#6a5d96', '#62558d', '#73669f'], '#40356a'), { anisotropy, repeat: true }),
  );

  const plain = bag.add(paintedMaterial());
  const crateMaterial = bag.add(paintedMaterial(crateMap));

  const borderWall = bag.add(
    shadeVertical(
      mergeParts([
        part(rbox(0.98, 0.5, 0.98, 0.07), STONE, xf(0, 0.25, 0)),
        part(rbox(1.0, 0.15, 1.0, 0.05), STONE_LIGHT, xf(0, 0.555, 0)),
      ]),
      0,
      0.5,
      0.72,
    ),
  );
  const innerWall = bag.add(
    shadeVertical(
      mergeParts([
        part(rbox(0.96, 0.17, 0.96, 0.05), STONE_DARK, xf(0, 0.085, 0)),
        part(rbox(0.8, 0.38, 0.8, 0.08), STONE, xf(0, 0.35, 0)),
        part(rbox(0.92, 0.13, 0.92, 0.05), STONE_LIGHT, xf(0, 0.585, 0)),
        part(ball(0.19, 14, 10), 0xcdd0ea, xf(0, 0.79, 0)),
      ]),
      0,
      0.6,
      0.7,
    ),
  );

  const crateBox = bag.add(shadeVertical(part(rbox(0.8, 0.68, 0.8, 0.05), 0xffffff, xf(0, 0.34, 0)), 0, 0.5, 0.78));
  const rocket = (x: number, z: number, tilt: number, tip: number) => [
    part(cyl(0.045, 0.045, 0.2, 8), 0xf3e9d2, xf(x, 0.74, z, tilt, 0, tilt * 0.6)),
    part(cyl(0.0, 0.07, 0.13, 8), tip, xf(x + tilt * 0.06, 0.9, z + tilt * 0.1, tilt, 0, tilt * 0.6)),
  ];
  const crateTop = bag.add(
    mergeParts([
      ...rocket(-0.17, -0.12, 0.18, 0xe8483a),
      ...rocket(0.14, 0.1, -0.2, 0x3d8bff),
      ...rocket(0.08, -0.2, 0.1, 0xffc531),
    ]),
  );

  const stageTop = bag.add(paintedMaterial(slabMap));
  const stageSide = bag.add(paintedMaterial(sideMap));

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x9c7a52, bag) },
    borderWall: { layers: [{ geometry: borderWall, material: plain }], height: 0.63, turn: true },
    innerWall: { layers: [{ geometry: innerWall, material: plain }], height: 0.98, turn: true },
    crate: {
      layers: [
        { geometry: crateBox, material: crateMaterial },
        { geometry: crateTop, material: plain },
      ],
      height: 0.96,
      turn: true,
    },
    stageTop,
    stageSide,
    stageDepth: 1.1,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const parts = [];
      // Mortar racks loaded for the grand finale, behind the far corners.
      for (const side of [-1, 1]) {
        const x = side * (layout.halfX - 1.6);
        const z = -(layout.halfZ + 0.6);
        parts.push(part(rbox(1.5, 0.16, 0.62, 0.04), 0x9a6230, xf(x, 0.08, z)));
        for (let i = 0; i < 4; i++) {
          const tilt = (i - 1.5) * 0.1 * side;
          parts.push(
            part(
              cyl(0.11, 0.12, 0.6, 10),
              [0xe8483a, 0x3d8bff, 0xffc531, 0x3ecf7a][i]!,
              xf(x + (i - 1.5) * 0.34, 0.44, z, -0.12, 0, tilt),
            ),
          );
          parts.push(part(cyl(0.125, 0.125, 0.07, 10), 0xfff3dc, xf(x + (i - 1.5) * 0.34, 0.5, z, -0.12, 0, tilt)));
        }
      }
      // Stone bollards along the walkway.
      const bollard = (x: number, z: number): void => {
        parts.push(part(cyl(0.16, 0.2, 0.34, 10), STONE, xf(x, 0.17, z)));
        parts.push(part(ball(0.17, 10, 8), STONE_LIGHT, xf(x, 0.38, z)));
      };
      const sideX = layout.halfX + 0.62;
      for (let z = -layout.halfZ + 1.5; z <= layout.halfZ - 1; z += 3) {
        bollard(-sideX, z + rng.signed() * 0.05);
        bollard(sideX, z + rng.signed() * 0.05);
      }
      // Low flower bowls in front: they never rise above the walkway kerb line.
      for (const side of [-1, 1]) {
        const x = side * (layout.halfX - 2.2);
        const z = layout.halfZ + 0.62;
        parts.push(part(cyl(0.3, 0.2, 0.2, 12), STONE_LIGHT, xf(x, 0.1, z)));
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          parts.push(
            part(
              ball(0.09, 8, 6),
              i % 2 === 0 ? 0xff5a6e : 0xffd23f,
              xf(x + Math.cos(a) * 0.16, 0.24, z + Math.sin(a) * 0.16),
            ),
          );
        }
        parts.push(part(ball(0.12, 8, 6), 0x4fae52, xf(x, 0.25, z)));
      }
      const geometry = roundBag.add(mergeParts(parts));
      const mesh = new Mesh(geometry, plain);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return [mesh];
    },
  };
}
