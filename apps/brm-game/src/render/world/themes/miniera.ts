/**
 * "Miniera" (world 6 of the adventure, the moles): the galleries of an old gold
 * mine, warm lantern light against the blue of the crystals. Trodden earth and sunk
 * stones underfoot, walls of hewn rock with a vein of gold in them, pillars of blue
 * rock with crystals on top, crates of gold ore; pit props, lanterns, crystals, barrels of
 * black powder, pickaxes and carts around the stage, and the caves going down to a
 * glowing lake far below.
 */
import type { Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import { hash2, TAU, type Rng } from '../../core/math';
import { ball, cyl, mergeParts, part, rbox, shadeVertical, torus, xf } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintCrateSide, paintMineFloor, paintRockFace } from '../painters';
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
  id: 'miniera',
  sky: {
    zenith: 0x0c0809,
    upper: 0x1c1214,
    horizon: 0x4a2c1c,
    glow: 0xff9a3c,
    haze: 0x5a4038,
    nadir: 0x1d1418,
    stars: 0,
  },
  light: {
    keyColor: 0xffd9a0,
    keyIntensity: 2.5,
    hemiSky: 0xffd8b0,
    hemiGround: 0x4a5a78,
    hemiIntensity: 1.35,
    rimColor: 0x58d8ea,
    rimIntensity: 0.85,
  },
  ground: 'cave',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.8, 0.79, 0.8],
  floorTurn: 'random',
  crateDebris: [0x9a6a3c, 0x6f4a28, 0x5a5260, 0xffc23a],
  festive: false,
  bulbs: [],
  pennants: [],
};

const ROCK = 0x5f6684;
const ROCK_DARK = 0x434964;
const ROCK_LIGHT = 0x8188a6;
const TIMBER = 0x9a6a3e;
const TIMBER_DARK = 0x5f3f26;
const IRON = 0x4f5663;
const IRON_LIGHT = 0x9aa2b0;
const GOLD = 0xffc23a;
const LAMP = 0xffb04a;
const POWDER_RED = 0xa8392b;
const CRYSTALS = [0x4fdcf0, 0x4fdcf0, 0xb77bff] as const;

type Matrix = ReturnType<typeof xf>;

/** A lantern hanging from (x, y, z): a cage of iron around a flame. */
function lantern(d: Dressing, x: number, y: number, z: number, strength = 1): void {
  d.solid.push(part(torus(0.045, 0.01, 5, 10), IRON, xf(x, y + 0.19, z)));
  d.solid.push(part(cyl(0.03, 0.09, 0.06, 8), IRON, xf(x, y + 0.13, z)));
  d.solid.push(part(cyl(0.085, 0.085, 0.03, 8), IRON, xf(x, y - 0.09, z)));
  d.glowing.push(brighten(part(cyl(0.062, 0.062, 0.18, 8), LAMP, xf(x, y + 0.01, z)), 1.6));
  d.halo(x, y, z, 0xff9a3a, 1.25 * strength);
}

/** Two props and a beam across, as wide as a gallery, a lantern hanging from it. */
function props(d: Dressing, x: number, z: number, turn: number, width: number, height: number): void {
  const at = (px: number, py: number, rz = 0): Matrix => xf(x, 0, z, 0, turn, 0).multiply(xf(px, py, 0, 0, 0, rz));
  for (const side of [-1, 1]) {
    d.solid.push(part(cyl(0.055, 0.065, height, 8), TIMBER, at((side * width) / 2, height / 2, side * 0.03)));
    d.solid.push(
      part(rbox(0.06, 0.3, 0.06, 0.012), TIMBER_DARK, at(side * (width / 2 - 0.1), height - 0.13, side * -0.8)),
    );
  }
  d.solid.push(part(rbox(width + 0.26, 0.11, 0.13, 0.02), TIMBER_DARK, at(0, height + 0.03, 0.012)));
  const hook = at(0, height - 0.26).elements;
  lantern(d, hook[12]!, hook[13]!, hook[14]!);
}

/** Crystals growing out of a stone, fanned out, lit from inside. */
function crystals(d: Dressing, rng: Rng, x: number, z: number, s: number, y = 0): void {
  const color = rng.pick(CRYSTALS);
  d.solid.push(part(ball(0.2 * s, 7, 5), ROCK_DARK, xf(x, y + 0.03 * s, z, 0.2, rng.next() * TAU, 0, 1.25, 0.6, 1)));
  const count = 5;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + rng.next() * 0.6;
    const lean = i === 0 ? 0 : 0.35 + rng.next() * 0.3;
    const h = (i === 0 ? 0.62 : 0.3 + rng.next() * 0.2) * s;
    const r = (i === 0 ? 0.085 : 0.055) * s;
    const m = xf(x, y + 0.05 * s, z, 0, a, 0).multiply(xf(0, 0, 0, lean, 0, 0));
    d.glowing.push(brighten(part(cyl(r, r * 0.8, h * 0.72, 6), color, m.clone().multiply(xf(0, h * 0.36, 0))), 0.72));
    d.glowing.push(brighten(part(cyl(0, r, h * 0.3, 6), color, m.clone().multiply(xf(0, h * 0.87, 0))), 1.15));
  }
  d.halo(x, y + 0.35 * s, z, color, 0.8 * s);
}

/** A barrel of black powder, a fuse out of its lid. */
function barrel(d: Dressing, x: number, z: number, s = 1): void {
  d.solid.push(part(cyl(0.13 * s, 0.13 * s, 0.36 * s, 12), POWDER_RED, xf(x, 0.18 * s, z)));
  for (const y of [0.07, 0.29]) {
    d.solid.push(part(torus(0.132 * s, 0.014 * s, 5, 14), IRON, xf(x, y * s, z, Math.PI / 2, 0, 0)));
  }
  d.solid.push(part(cyl(0.11 * s, 0.11 * s, 0.02 * s, 12), TIMBER, xf(x, 0.37 * s, z)));
  d.solid.push(part(torus(0.05 * s, 0.008 * s, 4, 8, Math.PI), 0xe8d3a6, xf(x, 0.38 * s, z)));
}

/** A pickaxe leaning on something at (x, z). */
function pickaxe(d: Dressing, x: number, z: number, turn: number): void {
  const m = xf(x, 0, z, 0, turn, 0).multiply(xf(0, 0, 0, 0, 0, 0.32));
  d.solid.push(part(cyl(0.018, 0.022, 0.62, 7), TIMBER, m.clone().multiply(xf(0, 0.31, 0))));
  d.solid.push(part(torus(0.2, 0.022, 6, 14, 1.7), IRON_LIGHT, m.clone().multiply(xf(0, 0.4, 0, 0, 0, 0.72))));
}

/** A mine cart full of ore on a stretch of rails. */
function cart(d: Dressing, x: number, y: number, z: number, s: number, turn: number): void {
  const at = (px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0): Matrix =>
    xf(x, y, z, 0, turn, 0, s, s, s).multiply(xf(px, py, pz, rx, ry, rz));
  d.solid.push(part(cyl(0.44, 0.32, 0.34, 4), TIMBER, at(0, 0.32, 0, 0, Math.PI / 4, 0)));
  d.solid.push(part(rbox(0.68, 0.05, 0.68, 0.015), IRON, at(0, 0.49, 0)));
  for (const side of [-1, 1]) {
    for (const pz of [-0.19, 0.19]) {
      d.solid.push(part(cyl(0.1, 0.1, 0.05, 12), IRON, at(side * 0.25, 0.13, pz, 0, 0, Math.PI / 2)));
    }
    d.solid.push(part(rbox(0.045, 0.04, 1.3, 0.008), IRON_LIGHT, at(side * 0.25, 0.02, 0)));
  }
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4;
    const r = 0.24 * Math.sqrt((i + 0.4) / 8);
    const color = i % 3 === 1 ? GOLD : i % 2 === 0 ? ROCK_LIGHT : ROCK_DARK;
    d.solid.push(
      part(
        ball((0.1 + 0.03 * hash2(i, 6)) * s, 6, 5),
        color,
        at(Math.cos(a) * r, 0.56 - r * 0.25, Math.sin(a) * r, i, i, 0),
      ),
    );
  }
}

/** A heap of rocks, with a glint of gold in it. */
function rocks(d: Dressing, rng: Rng, x: number, z: number, s: number, y = 0): void {
  const count = 5;
  for (let i = 0; i < count; i++) {
    const a = rng.next() * TAU;
    const r = (0.1 + rng.next() * 0.09) * s;
    const color = i === count - 1 && rng.next() < 0.5 ? GOLD : rng.pick([ROCK, ROCK_DARK, ROCK_LIGHT]);
    const far = 0.17 * s * (i === 0 ? 0 : 1);
    d.solid.push(
      part(
        ball(r, 6, 5),
        color,
        xf(x + Math.cos(a) * far, y + r * 0.55, z + Math.sin(a) * far, a, a * 2, 0, 1.15, 0.85, 1),
      ),
    );
  }
}

export function createMinieraKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(
      paintMineFloor(256, ['#b58d6a', '#ab8461', '#bf9773', '#a27c5b'], ['#bda48c', '#b0967e', '#c7af97'], '#ffe08a'),
      { anisotropy },
    ),
  );
  const rockMap = bag.add(
    paintingToTexture(
      paintRockFace(256, ['#5d6583', '#525a78', '#69718f', '#4a516d', '#5a6080'], '#23263a', '#f0ae34'),
      {
        anisotropy,
        repeat: true,
      },
    ),
  );
  const pillarMap = bag.add(
    paintingToTexture(paintRockFace(256, ['#666e92', '#5a6286', '#747ca0', '#505878'], '#23263a', null), {
      anisotropy,
      repeat: true,
    }),
  );
  const crateMap = bag.add(
    paintingToTexture(paintCrateSide(256, ['#e6ad62', '#d99f55', '#efb970'], '#a86c34', '#6b4322', 'none', '#ffd25a'), {
      anisotropy,
    }),
  );
  const plain = bag.add(paintedMaterial());
  const glow = glowMaterial(bag);
  const rockMaterial = bag.add(paintedMaterial(rockMap));
  const pillarMaterial = bag.add(paintedMaterial(pillarMap));
  const crateMaterial = bag.add(paintedMaterial(crateMap));
  const halo = haloTexture(bag);

  // Border: a block of hewn rock, boulders and a nugget or two on top.
  const wall = bag.add(shadeVertical(part(rbox(0.98, 0.62, 0.98, 0.07), 0xffffff, xf(0, 0.31, 0)), 0, 0.62, 0.6));
  const boulders = [
    part(ball(0.32, 7, 5), ROCK, xf(-0.2, 0.58, -0.18, 0.3, 0.4, 0, 1.15, 0.6, 1)),
    part(ball(0.28, 7, 5), ROCK_LIGHT, xf(0.23, 0.58, 0.12, 0.2, 1.4, 0, 1.1, 0.62, 1)),
    part(ball(0.24, 6, 5), ROCK_DARK, xf(-0.17, 0.58, 0.26, 0.5, 2.1, 0, 1.2, 0.6, 1)),
    part(ball(0.21, 6, 5), ROCK_DARK, xf(0.25, 0.58, -0.28, 0.1, 0.9, 0, 1.2, 0.65, 1)),
    part(ball(0.07, 6, 4), GOLD, xf(0.02, 0.73, 0.06, 0.5, 0.5, 0, 1.2, 0.8, 1)),
    part(ball(0.045, 5, 4), GOLD, xf(0.1, 0.71, -0.06, 0.5, 1.5, 0)),
  ];
  const wallTop = bag.add(shadeVertical(mergeParts(boulders), 0.5, 0.76, 0.72));

  // Inner wall: a pillar of rock left standing, crystals growing on its head.
  const pillar = bag.add(shadeVertical(part(rbox(0.8, 0.86, 0.8, 0.09), 0xffffff, xf(0, 0.43, 0)), 0, 0.86, 0.58));
  const head = [
    part(rbox(0.7, 0.14, 0.7, 0.06), ROCK_LIGHT, xf(0, 0.88, 0)),
    part(ball(0.2, 7, 5), ROCK, xf(-0.17, 0.93, 0.15, 0.3, 0.4, 0, 1.15, 0.6, 1)),
    part(ball(0.17, 7, 5), ROCK_LIGHT, xf(0.19, 0.93, -0.16, 0.2, 1.4, 0, 1.1, 0.7, 1)),
    part(ball(0.15, 6, 5), ROCK_DARK, xf(-0.18, 0.93, -0.18, 0.5, 2.1, 0, 1.2, 0.6, 1)),
  ];
  const pillarTop = bag.add(shadeVertical(mergeParts(head), 0.78, 1, 0.8));
  const gems = [];
  for (const [x, z, h, rx, rz] of [
    [0.02, 0.0, 0.42, 0, 0.05],
    [-0.12, 0.05, 0.3, 0.2, 0.5],
    [0.15, 0.06, 0.32, 0.25, -0.45],
    [0.03, 0.16, 0.25, 0.7, 0],
  ] as const) {
    const m = xf(x, 0.95, z, rx, 0, rz);
    gems.push(brighten(part(cyl(0.065, 0.055, h * 0.7, 6), 0x3fc8e0, m.clone().multiply(xf(0, h * 0.35, 0))), 0.62));
    gems.push(brighten(part(cyl(0, 0.065, h * 0.32, 6), 0x7ceefa, m.clone().multiply(xf(0, h * 0.86, 0))), 1));
  }
  const pillarGems = bag.add(mergeParts(gems));

  // Crate: a box bound with iron, open, heaped with ore and gold.
  const crateBox = bag.add(shadeVertical(part(rbox(0.8, 0.56, 0.8, 0.04), 0xffffff, xf(0, 0.28, 0)), 0, 0.56, 0.72));
  const load = [part(rbox(0.58, 0.05, 0.58, 0.015), 0x3a2a24, xf(0, 0.565, 0))];
  // The rim, planks of new wood around the ore.
  for (const side of [-1, 1]) {
    load.push(part(rbox(0.84, 0.08, 0.14, 0.018), 0xd99a50, xf(0, 0.57, side * 0.35)));
    load.push(part(rbox(0.14, 0.08, 0.84, 0.018), 0xe6aa60, xf(side * 0.35, 0.575, 0)));
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) load.push(part(rbox(0.09, 0.14, 0.09, 0.012), IRON, xf(sx * 0.375, 0.53, sz * 0.375)));
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.399;
    const d = 0.21 * Math.sqrt((i + 0.3) / 9);
    const color = i % 3 !== 2 ? GOLD : ROCK_LIGHT;
    const r = 0.075 + 0.035 * hash2(i, 12);
    load.push(
      part(ball(r, 6, 5), color, xf(Math.cos(a) * d, 0.68 - d * 0.3, Math.sin(a) * d, i, i * 2, 0, 1.1, 0.9, 1)),
    );
  }
  const crateTop = bag.add(shadeVertical(mergeParts(load), 0.5, 0.72, 0.78));

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x5a4238, bag) },
    borderWall: {
      layers: [
        { geometry: wall, material: rockMaterial },
        { geometry: wallTop, material: plain },
      ],
      height: 0.78,
      turn: true,
    },
    innerWall: {
      layers: [
        { geometry: pillar, material: pillarMaterial },
        { geometry: pillarTop, material: plain },
        { geometry: pillarGems, material: glow },
      ],
      height: 1.25,
      turn: false,
    },
    crate: {
      layers: [
        { geometry: crateBox, material: crateMaterial },
        { geometry: crateTop, material: plain },
      ],
      height: 0.78,
      turn: true,
    },
    stageTop: bag.add(
      paintedMaterial(
        bag.add(
          paintingToTexture(paintMineFloor(256, ['#7d5f4a', '#725541', '#886852'], ['#8a7566', '#7b685b'], '#e8b040'), {
            anisotropy,
            repeat: true,
          }),
        ),
      ),
    ),
    stageSide: rockMaterial,
    stageDepth: 1.4,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const d = new Dressing();
      const sideX = layout.halfX + 0.62;
      const backZ = -(layout.halfZ + 0.62);
      const frontZ = layout.halfZ + 0.62;
      // Along the sides: lanterns on their posts, crystals, barrels and tools.
      let k = 0;
      for (let z = -layout.halfZ + 0.9; z <= layout.halfZ - 0.5; z += 1.4, k++) {
        for (const side of [-1, 1]) {
          const x = side * sideX;
          const what = (k + (side > 0 ? 2 : 0)) % 4;
          if (what === 0) {
            d.solid.push(part(cyl(0.045, 0.055, 0.86, 8), TIMBER, xf(x + side * 0.08, 0.43, z)));
            d.solid.push(part(rbox(0.32, 0.055, 0.06, 0.012), TIMBER_DARK, xf(x - side * 0.02, 0.85, z)));
            lantern(d, x - side * 0.12, 0.6, z);
          } else if (what === 1) crystals(d, rng, x, z, 0.85 + rng.next() * 0.3);
          else if (what === 2) {
            barrel(d, x, z);
            barrel(d, x + side * 0.05, z + 0.3, 0.8);
            pickaxe(d, x - side * 0.02, z - 0.28, side > 0 ? Math.PI : 0);
          } else rocks(d, rng, x, z, 1.2);
        }
      }
      // Behind: pit props with their lanterns, crystals and rocks between them.
      const spans = Math.max(2, Math.round((layout.halfX * 2) / 4.2));
      for (let i = 0; i < spans; i++) {
        const x = -layout.halfX + ((i + 0.5) / spans) * layout.halfX * 2;
        props(d, x, backZ - 0.05, 0, 1.5, 1.15);
        for (const side of [-1, 1]) {
          const px = x + side * 1.25;
          if ((i + (side > 0 ? 1 : 0)) % 2 === 0) crystals(d, rng, px, backZ - 0.05, 1.15);
          else rocks(d, rng, px, backZ, 1.7);
        }
      }
      // In front, low enough to stay under the playfield: a track with its cart, and rocks.
      for (const side of [-1, 1]) {
        d.solid.push(part(rbox(layout.halfX * 2, 0.035, 0.035, 0.006), IRON_LIGHT, xf(0, 0.045, frontZ + side * 0.13)));
      }
      for (let x = -layout.halfX + 0.2; x <= layout.halfX - 0.2; x += 0.42) {
        d.solid.push(part(rbox(0.12, 0.03, 0.42, 0.008), TIMBER_DARK, xf(x, 0.015, frontZ, 0, rng.signed() * 0.08, 0)));
      }
      cart(d, -layout.halfX * 0.45, 0.03, frontZ, 0.52, Math.PI / 2);
      crystals(d, rng, layout.halfX * 0.62, frontZ + 0.08, 0.5);
      // Spurs of rock beside the stage, with props over a cart, or a forest of crystals.
      for (const side of [-1, 1]) {
        for (const [dx, y, z, s] of [
          [2.7, -1.2, -layout.halfZ * 0.35, 1.2],
          [2.1, -2.2, layout.halfZ * 0.55, 0.9],
        ] as const) {
          const x = side * (layout.outerX + dx);
          const pz = z + rng.signed() * 0.6;
          d.solid.push(
            part(cyl(1.0 * s, 0.4 * s, 3.2 * s, 7), ROCK_DARK, xf(x, y - 1.6 * s, pz, 0, rng.next() * TAU, 0)),
          );
          d.solid.push(part(cyl(0.96 * s, 1.0 * s, 0.14, 7), ROCK, xf(x, y + 0.02, pz, 0, rng.next() * TAU, 0)));
          if (s > 1) cart(d, x, y + 0.1, pz, 1, side * 0.6);
          else {
            crystals(d, rng, x, pz, 1.7, y + 0.08);
            rocks(d, rng, x - side * 0.5, pz + 0.3, 1.5, y + 0.08);
          }
        }
      }
      return d.build(roundBag, plain, glow, halo, 0.9);
    },
  };
}
