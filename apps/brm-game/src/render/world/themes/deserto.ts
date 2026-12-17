/**
 * "Deserto" (world 3 of the adventure, the mummies): a temple court of ancient
 * Egypt at sunset, floating over the dunes. Sandstone slabs carved with
 * hieroglyphs, block walls under a painted cornice, obelisks, painted clay
 * jars; palms, braziers and obelisks on the walkways, pyramids on the sand below.
 */
import type { Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import type { Rng } from '../../core/math';
import { ball, cyl, lathe, mergeParts, part, rbox, shadeVertical, torus, xf } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintAshlar, paintGlyphSlab, paintJarWrap, paintSandRipples } from '../painters';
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
  id: 'deserto',
  sky: {
    zenith: 0x2a1e5c,
    upper: 0x8a3f6e,
    horizon: 0xff9a4a,
    glow: 0xffd070,
    haze: 0xd88a52,
    nadir: 0x7a3e26,
    stars: 0.6,
  },
  light: {
    keyColor: 0xffe4b8,
    keyIntensity: 2.5,
    hemiSky: 0xffcaa8,
    hemiGround: 0xe0a060,
    hemiIntensity: 1.45,
    rimColor: 0xff8a50,
    rimIntensity: 0.55,
  },
  ground: 'dunes',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.92, 0.86, 0.8],
  floorTurn: 'random',
  crateDebris: [0xc4643a, 0xa04e2a, 0xe0b070, 0x3a8a9a],
  festive: false,
  bulbs: [],
  pennants: [],
};

const SANDSTONE = 0xdcb37c;
const SANDSTONE_LIGHT = 0xecca96;
const SANDSTONE_DARK = 0xb08656;
const TURQUOISE = 0x2f9aa8;
const LAPIS = 0x2c3e8c;
const GOLD = 0xf2c14e;
const CLAY = 0xc0643a;
const PALM_TRUNK = 0x8a6440;
const FRONDS = [0x4f9a3e, 0x5aa846, 0x44883a] as const;
const FIRE = 0xffb040;

/** A date palm: a ringed, slightly bent trunk and drooping fronds. */
function palm(d: Dressing, rng: Rng, x: number, z: number, height: number): void {
  const lean = rng.signed() * 0.12;
  const segments = 5;
  for (let i = 0; i < segments; i++) {
    const t = (i + 0.5) / segments;
    const y = height * t;
    d.solid.push(part(cyl(0.06, 0.075, height / segments + 0.02, 7), PALM_TRUNK, xf(x + lean * y, y, z, 0, 0, -lean)));
    d.solid.push(
      part(torus(0.07, 0.015, 4, 8), 0x6e4e30, xf(x + lean * y, y - height / segments / 2, z, Math.PI / 2, 0, 0)),
    );
  }
  const topX = x + lean * height;
  const fronds = 7;
  for (let i = 0; i < fronds; i++) {
    const yaw = (i / fronds) * Math.PI * 2 + rng.next() * 0.4;
    const droop = 0.35 + rng.next() * 0.3;
    // A long flat leaf, its base at the crown, tipped down towards `yaw`.
    const leaf = ball(0.5, 8, 4).scale(0.22, 0.04, 1).translate(0, 0, 0.45).rotateX(droop);
    d.solid.push(part(leaf, rng.pick(FRONDS), xf(topX, height + 0.02, z, 0, yaw, 0)));
  }
  d.solid.push(part(ball(0.09, 8, 6), 0x7a4a20, xf(topX, height - 0.04, z)));
}

/** A bronze brazier on a stand, its fire in the glow parts. */
function brazier(d: Dressing, x: number, z: number): void {
  d.solid.push(part(cyl(0.03, 0.05, 0.5, 8), 0x6a4a2a, xf(x, 0.25, z)));
  d.solid.push(part(cyl(0.15, 0.08, 0.12, 12), 0xb07a3a, xf(x, 0.55, z)));
  d.glowing.push(brighten(part(ball(0.1, 10, 8), FIRE, xf(x, 0.66, z, 0, 0, 0, 1, 1.4, 1)), 1.7));
  d.glowing.push(brighten(part(ball(0.06, 8, 6), 0xffe28a, xf(x, 0.72, z, 0, 0, 0, 1, 1.5, 1)), 1.9));
  d.halo(x, 0.7, z, 0xff8a30, 0.9);
}

/** A slender obelisk with a golden tip. */
function obelisk(d: Dressing, x: number, z: number, height: number): void {
  d.solid.push(part(rbox(0.34, 0.12, 0.34, 0.02), SANDSTONE_DARK, xf(x, 0.06, z)));
  d.solid.push(
    shadeVertical(
      part(cyl(0.09, 0.14, height, 4), SANDSTONE_LIGHT, xf(x, 0.12 + height / 2, z, 0, Math.PI / 4, 0)),
      0,
      height,
      0.75,
    ),
  );
  d.glowing.push(brighten(part(cyl(0, 0.09, 0.14, 4), GOLD, xf(x, 0.12 + height + 0.07, z, 0, Math.PI / 4, 0)), 1.15));
}

/** A great pyramid standing on the dunes far below the stage. */
function pyramid(d: Dressing, x: number, y: number, z: number, base: number): void {
  const height = base * 0.64;
  d.solid.push(
    shadeVertical(
      part(cyl(0, base * 0.707, height, 4), SANDSTONE, xf(x, y + height / 2, z, 0, Math.PI / 4, 0)),
      y,
      y + height,
      0.7,
    ),
  );
  d.solid.push(
    part(cyl(0, base * 0.707 * 0.12, height * 0.12, 4), GOLD, xf(x, y + height * 0.94, z, 0, Math.PI / 4, 0)),
  );
}

export function createDesertoKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintGlyphSlab(256, ['#f2dcae', '#ead2a2', '#f8e4bc', '#eed8aa'], '#a07a4c', '#8a5a2c'), {
      anisotropy,
    }),
  );
  const wallMap = bag.add(
    paintingToTexture(
      paintAshlar(256, ['#c99a5e', '#bd8f54', '#d3a66a', '#b5874e'], '#7a5630', 3, 241, 'rgba(120,70,30,0.35)'),
      { anisotropy, repeat: true },
    ),
  );
  const jarMap = bag.add(paintingToTexture(paintJarWrap(256, '#c4683e', '#2a2a44', '#3aa6b4'), { anisotropy }));
  const sandMap = bag.add(
    paintingToTexture(paintSandRipples(256, '#e2b87a', '#c4955a', '#f4d29c'), { anisotropy, repeat: true }),
  );
  const sideMap = bag.add(
    paintingToTexture(paintAshlar(256, ['#c29464', '#b8895a', '#cca070'], '#7a5832', 2, 251, null), {
      anisotropy,
      repeat: true,
    }),
  );

  const plain = bag.add(paintedMaterial());
  const glow = glowMaterial(bag);
  const wallMaterial = bag.add(paintedMaterial(wallMap));
  const jarMaterial = bag.add(paintedMaterial(jarMap));
  const halo = haloTexture(bag);

  // Border: sandstone blocks under a cornice painted with a turquoise and a lapis band.
  const borderBlock = bag.add(
    shadeVertical(part(rbox(0.96, 0.46, 0.96, 0.03), 0xffffff, xf(0, 0.23, 0)), 0, 0.46, 0.74),
  );
  const cornice = bag.add(
    mergeParts([
      part(rbox(0.98, 0.07, 0.98, 0.02), TURQUOISE, xf(0, 0.495, 0)),
      part(rbox(0.98, 0.05, 0.98, 0.02), LAPIS, xf(0, 0.555, 0)),
      part(rbox(1.04, 0.1, 1.04, 0.03), 0xbf8c54, xf(0, 0.63, 0)),
    ]),
  );

  // Inner wall: an obelisk on a stepped pedestal.
  const pedestal = bag.add(shadeVertical(part(rbox(0.86, 0.36, 0.86, 0.03), 0xffffff, xf(0, 0.18, 0)), 0, 0.36, 0.72));
  const spire = bag.add(
    shadeVertical(
      mergeParts([
        part(rbox(0.64, 0.1, 0.64, 0.02), SANDSTONE_LIGHT, xf(0, 0.41, 0)),
        part(cyl(0.16, 0.26, 0.66, 4), SANDSTONE, xf(0, 0.79, 0, 0, Math.PI / 4, 0)),
        part(rbox(0.05, 0.4, 0.02, 0.008), SANDSTONE_DARK, xf(0, 0.8, 0.152, -0.12, 0, 0)),
      ]),
      0.36,
      1.12,
      0.75,
    ),
  );
  const tip = bag.add(brighten(part(cyl(0, 0.165, 0.18, 4), GOLD, xf(0, 1.21, 0, 0, Math.PI / 4, 0)), 1.15));

  // Crate: a big clay jar, painted, with two handles.
  const jarBody = bag.add(
    shadeVertical(
      part(
        lathe(
          [
            [0, 0],
            [0.13, 0],
            [0.22, 0.08],
            [0.31, 0.28],
            [0.32, 0.38],
            [0.28, 0.52],
            [0.17, 0.62],
            [0.12, 0.66],
          ],
          18,
        ),
        0xffffff,
      ),
      0,
      0.66,
      0.72,
    ),
  );
  const jarTop = bag.add(
    mergeParts([
      part(cyl(0.11, 0.12, 0.08, 14), CLAY, xf(0, 0.7, 0)),
      part(torus(0.12, 0.03, 6, 14), 0xa85430, xf(0, 0.74, 0, Math.PI / 2, 0, 0)),
      part(cyl(0.1, 0.1, 0.02, 14), 0x3a1e10, xf(0, 0.745, 0)),
      part(torus(0.08, 0.022, 5, 10, Math.PI), CLAY, xf(-0.25, 0.53, 0, 0, 0, Math.PI / 2 + 0.3)),
      part(torus(0.08, 0.022, 5, 10, Math.PI), CLAY, xf(0.25, 0.53, 0, 0, 0, -Math.PI / 2 - 0.3)),
    ]),
  );

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x9a7448, bag) },
    borderWall: {
      layers: [
        { geometry: borderBlock, material: wallMaterial },
        { geometry: cornice, material: plain },
      ],
      height: 0.68,
      turn: true,
    },
    innerWall: {
      layers: [
        { geometry: pedestal, material: wallMaterial },
        { geometry: spire, material: plain },
        { geometry: tip, material: glow },
      ],
      height: 1.3,
      turn: false,
    },
    crate: {
      layers: [
        { geometry: jarBody, material: jarMaterial },
        { geometry: jarTop, material: plain },
      ],
      height: 0.76,
      turn: true,
    },
    stageTop: bag.add(paintedMaterial(sandMap)),
    stageSide: bag.add(paintedMaterial(sideMap)),
    stageDepth: 1.2,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const d = new Dressing();
      const sideX = layout.halfX + 0.6;
      // Palms and braziers along the side walkways.
      let k = 0;
      for (let z = -layout.halfZ + 1.3; z <= layout.halfZ - 0.8; z += 2.1, k++) {
        for (const side of [-1, 1]) {
          const x = side * sideX + rng.signed() * 0.08;
          if (k % 2 === 0) palm(d, rng, x, z + rng.signed() * 0.2, 1.5 + rng.next() * 0.5);
          else brazier(d, x, z);
        }
      }
      // Obelisks and jars behind the far wall.
      const backZ = -(layout.halfZ + 0.62);
      for (const side of [-1, 1]) obelisk(d, side * (layout.halfX - 1.2), backZ, 1.6);
      for (let x = -layout.halfX + 2.8; x <= layout.halfX - 2.8; x += 2.4) {
        const s = 0.6 + rng.next() * 0.3;
        d.solid.push(
          part(
            cyl(0.16 * s, 0.12 * s, 0.4 * s, 10),
            CLAY,
            xf(x + rng.signed() * 0.3, 0.2 * s, backZ + rng.signed() * 0.1),
          ),
        );
      }
      // Low tufts of grass and stones along the front.
      const frontZ = layout.halfZ + 0.62;
      for (let x = -layout.halfX + 1; x <= layout.halfX - 1; x += 1.3) {
        d.solid.push(
          part(
            ball(0.09, 6, 4),
            SANDSTONE_DARK,
            xf(x + rng.signed() * 0.3, 0.03, frontZ + rng.signed() * 0.1, 0, rng.next(), 0, 1.4, 0.5, 1),
          ),
        );
      }
      // Pyramids on the dunes far below.
      const ground = -4.5;
      pyramid(d, -(layout.outerX + 7), ground, -(layout.outerZ + 5), 9);
      pyramid(d, layout.outerX + 9, ground, -(layout.outerZ + 9), 12);
      pyramid(d, layout.outerX + 3, ground, -(layout.outerZ + 14), 7);
      return d.build(roundBag, plain, glow, halo, 0.9);
    },
  };
}
