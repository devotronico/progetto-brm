/**
 * "Montagna" (world 5 of the adventure, the snowmen): a village high in the Alps at
 * the blue hour, the last light still pink on the snow. Blue-grey slabs with snow
 * trodden into the joints, walls of dark rock and little log cabins under thick
 * snow, stacked firewood; snowy firs, pairs of skis, a sledge, lanterns, a signpost,
 * a snowed-in valley far below, and snow falling over everything.
 */
import type { Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import { TAU, type Rng } from '../../core/math';
import { ball, cyl, dome, mergeParts, part, rbox, shadeVertical, torus, xf } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintAshlar, paintCrateSide, paintLogs, paintSnowyStones } from '../painters';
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
  id: 'montagna',
  sky: {
    zenith: 0x14305e,
    upper: 0x3a6fb4,
    horizon: 0xffc3a0,
    glow: 0xffa06a,
    haze: 0xa6c4e8,
    nadir: 0x5478ac,
    stars: 0.9,
    orb: { color: 0xfdf6e4, size: 0.1, ring: false },
  },
  light: {
    keyColor: 0xfff0dc,
    keyIntensity: 2.3,
    hemiSky: 0xc2dcff,
    hemiGround: 0x8fa6c8,
    hemiIntensity: 1.65,
    rimColor: 0xff9e78,
    rimIntensity: 0.7,
  },
  ground: 'snow',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.86, 0.89, 0.95],
  floorTurn: 'random',
  crateDebris: [0x9a6236, 0x7a4a28, 0xc4935c, 0xf1f7ff],
  festive: false,
  bulbs: [],
  pennants: [],
};

const SNOW = 0xf2f7ff;
const SNOW_SHADE = 0xd3e2f5;
const ROCK = 0x5d6880;
const WOOD = 0x8f5c36;
const WOOD_DARK = 0x5e3a22;
const LOG_END = 0xd9a869;
const LAMP = 0xffb347;
const FIR = 0x1f5a4a;
const FIR_DARK = 0x174638;
const SKIS = [0xe0413f, 0x2f7fd6, 0xf2b33a, 0x35a36b] as const;

/** A fir loaded with snow: tiers of branches, each with its white mantle a little smaller and higher. */
function fir(d: Dressing, rng: Rng, x: number, z: number, s: number, y = 0): void {
  const turn = rng.next() * TAU;
  d.solid.push(part(cyl(0.05 * s, 0.07 * s, 0.3 * s, 7), WOOD_DARK, xf(x, y + 0.15 * s, z)));
  const tiers = [
    [0.44, 0.5, 0.42],
    [0.35, 0.46, 0.72],
    [0.25, 0.42, 1.0],
  ] as const;
  tiers.forEach(([r, h, at], i) => {
    d.solid.push(part(cyl(0, r * s, h * s, 9), i % 2 === 0 ? FIR_DARK : FIR, xf(x, y + at * s, z, 0, turn + i, 0)));
    d.solid.push(
      part(
        cyl(0, r * 0.8 * s, h * 0.72 * s, 9),
        i === 0 ? SNOW_SHADE : SNOW,
        xf(x, y + (at + 0.075) * s, z, 0, turn + i, 0),
      ),
    );
  });
}

/** A lantern on a wooden post, a cap of snow on it. */
function lantern(d: Dressing, x: number, z: number, height: number): void {
  d.solid.push(part(cyl(0.035, 0.045, height, 7), WOOD_DARK, xf(x, height / 2, z)));
  d.solid.push(part(rbox(0.2, 0.03, 0.2, 0.01), WOOD_DARK, xf(x, height, z)));
  d.solid.push(part(cyl(0.03, 0.15, 0.1, 4), WOOD_DARK, xf(x, height + 0.26, z, 0, Math.PI / 4, 0)));
  d.solid.push(part(dome(0.13, 10, 4), SNOW, xf(x, height + 0.27, z, 0, 0, 0, 1, 0.65, 1)));
  d.glowing.push(brighten(part(rbox(0.12, 0.18, 0.12, 0.02), LAMP, xf(x, height + 0.11, z)), 1.5));
  d.halo(x, height + 0.12, z, 0xffa040, 1.1);
}

/** A pair of skis and their poles stuck in the snow. */
function skis(d: Dressing, rng: Rng, x: number, z: number): void {
  const color = rng.pick(SKIS);
  const turn = rng.signed() * 0.4;
  for (const side of [-1, 1]) {
    const m = xf(x + side * 0.06, 0, z, -0.08, turn, side * 0.07);
    d.solid.push(part(rbox(0.07, 1.05, 0.02, 0.008), color, m.clone().multiply(xf(0, 0.52, 0))));
    d.solid.push(part(rbox(0.066, 0.12, 0.018, 0.008), color, m.clone().multiply(xf(0, 1.08, 0.025, 0.45, 0, 0))));
    d.solid.push(part(rbox(0.08, 0.09, 0.04, 0.01), 0x2a2f3c, m.clone().multiply(xf(0, 0.5, 0.02))));
    const pole = xf(x + side * 0.2, 0, z + 0.04, 0.05, turn, side * -0.1);
    d.solid.push(part(cyl(0.011, 0.009, 0.8, 5), 0xc9d2de, pole.clone().multiply(xf(0, 0.4, 0))));
    d.solid.push(part(torus(0.04, 0.007, 4, 9), 0x2a2f3c, pole.clone().multiply(xf(0, 0.1, 0, Math.PI / 2, 0, 0))));
    d.solid.push(part(cyl(0.017, 0.017, 0.1, 6), 0x2a2f3c, pole.clone().multiply(xf(0, 0.8, 0))));
  }
  d.solid.push(part(ball(0.2, 9, 6), SNOW, xf(x, 0, z, 0, 0, 0, 1.4, 0.4, 0.9)));
}

/** A log cabin of the village, its windows lit, smoke-black chimney in the snow of the roof. */
function cabin(d: Dressing, x: number, y: number, z: number, s: number, turn: number): void {
  const at = (px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0): ReturnType<typeof xf> =>
    xf(x, y, z, 0, turn, 0, s, s, s).multiply(xf(px, py, pz, rx, ry, rz));
  d.solid.push(part(rbox(1.3, 0.62, 1.0, 0.03), WOOD, at(0, 0.31, 0)));
  for (let i = 0; i < 4; i++) {
    d.solid.push(
      part(cyl(0.075, 0.075, 1.42, 7), i % 2 === 0 ? WOOD : WOOD_DARK, at(0, 0.08 + i * 0.15, 0.5, 0, 0, Math.PI / 2)),
    );
  }
  // The gable, two pitches of roof and their snow.
  d.solid.push(part(cyl(0, 0.72, 0.5, 4), WOOD_DARK, at(0, 0.86, 0, 0, Math.PI / 4, 0)));
  for (const side of [-1, 1]) {
    d.solid.push(part(rbox(1.6, 0.06, 0.86, 0.02), WOOD_DARK, at(0, 0.84, side * 0.33, side * 0.72, 0, 0)));
    d.solid.push(part(rbox(1.62, 0.13, 0.84, 0.055), SNOW, at(0, 0.93, side * 0.33, side * 0.72, 0, 0)));
  }
  d.solid.push(part(cyl(0.085, 0.085, 1.6, 8), SNOW, at(0, 1.19, 0, 0, 0, Math.PI / 2)));
  d.solid.push(part(rbox(0.18, 0.5, 0.18, 0.02), ROCK, at(0.42, 1.2, -0.16)));
  d.solid.push(part(rbox(0.24, 0.08, 0.24, 0.03), SNOW, at(0.42, 1.47, -0.16)));
  for (const wx of [-0.36, 0.36]) {
    d.glowing.push(brighten(part(rbox(0.2, 0.2, 0.02, 0.01), LAMP, at(wx, 0.36, 0.59)), 1.35));
  }
  d.solid.push(part(rbox(0.22, 0.4, 0.03, 0.01), WOOD_DARK, at(0, 0.22, 0.585)));
  const glow = at(0, 0.36, 0.75).elements;
  d.halo(glow[12]!, glow[13]!, glow[14]!, 0xffa040, 1.2);
}

/** The sledge left on the walkway: two runners curling up in front, slats, a coil of rope. */
function sledge(d: Dressing, x: number, z: number, turn: number): void {
  const at = (px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0): ReturnType<typeof xf> =>
    xf(x, 0, z, 0, turn, 0).multiply(xf(px, py, pz, rx, ry, rz));
  for (const side of [-1, 1]) {
    d.solid.push(part(rbox(0.035, 0.035, 0.74, 0.012), 0xc23434, at(side * 0.15, 0.03, 0)));
    d.solid.push(
      part(torus(0.09, 0.018, 5, 9, Math.PI), 0xc23434, at(side * 0.15, 0.12, 0.37, 0, Math.PI / 2, -Math.PI / 2)),
    );
    for (const pz of [-0.24, 0.22])
      d.solid.push(part(rbox(0.03, 0.13, 0.03, 0.008), WOOD_DARK, at(side * 0.15, 0.1, pz)));
  }
  for (let i = 0; i < 3; i++)
    d.solid.push(part(rbox(0.095, 0.025, 0.72, 0.008), LOG_END, at(-0.115 + i * 0.115, 0.18, 0)));
  d.solid.push(part(torus(0.07, 0.017, 5, 12), 0xe8d3a6, at(0.02, 0.21, -0.1, Math.PI / 2, 0, 0)));
}

export function createMontagnaKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(
      paintSnowyStones(256, ['#8d9cb4', '#8393ad', '#97a5bb', '#7b8ba6'], '#dce8f6', 'rgba(60, 82, 120, 0.4)'),
      { anisotropy },
    ),
  );
  const rockMap = bag.add(
    paintingToTexture(paintAshlar(256, ['#6b7891', '#5f6c86', '#76839b', '#566279'], '#39435a', 3, 251, null), {
      anisotropy,
      repeat: true,
    }),
  );
  const logMap = bag.add(
    paintingToTexture(paintLogs(256, ['#a06a40', '#935f38', '#ab7449', '#885531'], '#3c2415', '#eef5ff'), {
      anisotropy,
      repeat: true,
    }),
  );
  const crateMap = bag.add(
    paintingToTexture(paintCrateSide(256, ['#b98450', '#ac7845', '#c48f5a'], '#7d4f2b', '#5a3820', 'none', '#f1f7ff'), {
      anisotropy,
    }),
  );
  const pathMap = bag.add(
    paintingToTexture(paintSnowyStones(256, ['#aebdd2', '#b8c6da', '#a4b4cb'], '#e6eff9', 'rgba(80, 104, 146, 0.35)'), {
      anisotropy,
      repeat: true,
    }),
  );

  const plain = bag.add(paintedMaterial());
  const glow = glowMaterial(bag);
  const rockMaterial = bag.add(paintedMaterial(rockMap));
  const logMaterial = bag.add(paintedMaterial(logMap));
  const crateMaterial = bag.add(paintedMaterial(crateMap));
  const halo = haloTexture(bag);

  // Border: a block of dark rock under a thick, uneven mantle of snow, icicles along its foot.
  const rock = bag.add(shadeVertical(part(rbox(0.97, 0.6, 0.97, 0.05), 0xffffff, xf(0, 0.3, 0)), 0, 0.6, 0.66));
  const mantle = [part(rbox(1.0, 0.16, 1.0, 0.07, 2), SNOW, xf(0, 0.63, 0))];
  for (const [x, z, r] of [
    [-0.2, -0.16, 0.3],
    [0.22, 0.1, 0.27],
    [-0.12, 0.24, 0.2],
  ] as const) {
    mantle.push(part(ball(r, 12, 8), SNOW, xf(x, 0.68, z, 0, 0, 0, 1, 0.38, 1)));
  }
  for (let k = 0; k < 4; k++) {
    const side = xf(0, 0, 0, 0, (k * Math.PI) / 2, 0);
    for (const [x, h] of [
      [-0.3, 0.14],
      [-0.06, 0.09],
      [0.24, 0.17],
    ] as const) {
      mantle.push(part(cyl(0.03, 0, h, 5), 0xbfe4fa, side.clone().multiply(xf(x, 0.56 - h / 2, 0.485))));
    }
  }
  const rockTop = bag.add(shadeVertical(mergeParts(mantle), 0.45, 0.72, 0.84));

  // Inner wall: a little log cabin, the snow thick on its roof, a lit window towards the camera.
  const cabinBody = bag.add(shadeVertical(part(rbox(0.82, 0.52, 0.78, 0.03), 0xffffff, xf(0, 0.26, 0)), 0, 0.52, 0.7));
  const cabinParts = [
    part(rbox(0.8, 0.22, 0.5, 0.02), WOOD_DARK, xf(0, 0.6, 0)),
    part(rbox(0.8, 0.14, 0.24, 0.02), WOOD_DARK, xf(0, 0.74, 0)),
  ];
  for (const side of [-1, 1]) {
    cabinParts.push(part(rbox(0.98, 0.045, 0.62, 0.015), WOOD_DARK, xf(0, 0.68, side * 0.24, side * 0.66, 0, 0)));
    // Two pitches of snow, the far one in the shade, short of the eaves so that the planks show.
    cabinParts.push(
      part(rbox(0.9, 0.11, 0.53, 0.045), side < 0 ? SNOW_SHADE : SNOW, xf(0, 0.765, side * 0.22, side * 0.66, 0, 0)),
    );
    // The ends of the logs crossing at the corners.
    for (const x of [-0.36, 0.36]) {
      for (let i = 0; i < 4; i++) {
        cabinParts.push(part(cyl(0.05, 0.05, 0.86, 8), LOG_END, xf(x, 0.075 + i * 0.128, 0, Math.PI / 2, 0, 0)));
      }
    }
  }
  cabinParts.push(
    part(cyl(0.06, 0.06, 0.9, 8), SNOW, xf(0, 0.945, 0, 0, 0, Math.PI / 2)),
    part(rbox(0.14, 0.34, 0.14, 0.015), ROCK, xf(0.24, 0.95, -0.16)),
    part(rbox(0.19, 0.07, 0.19, 0.03), SNOW, xf(0.24, 1.14, -0.16)),
    part(rbox(0.29, 0.29, 0.03, 0.01), WOOD_DARK, xf(0, 0.27, 0.4)),
    part(rbox(0.34, 0.045, 0.07, 0.015), SNOW, xf(0, 0.115, 0.42)),
  );
  const cabinTop = bag.add(mergeParts(cabinParts));
  const cabinLight = bag.add(
    mergeParts(
      [-1, 1].flatMap((sx) =>
        [-1, 1].map((sy) =>
          brighten(part(rbox(0.105, 0.105, 0.02, 0.008), LAMP, xf(sx * 0.062, 0.27 + sy * 0.062, 0.415)), 1.4),
        ),
      ),
    ),
  );

  // Crate: a wooden box dusted with snow, a couple of logs strapped on top.
  const crateBox = bag.add(shadeVertical(part(rbox(0.78, 0.56, 0.78, 0.04), 0xffffff, xf(0, 0.28, 0)), 0, 0.56, 0.74));
  const crateLoad = [part(rbox(0.8, 0.05, 0.8, 0.02), WOOD_DARK, xf(0, 0.565, 0))];
  for (const [x, y] of [
    [-0.2, 0.67],
    [0.02, 0.67],
    [0.24, 0.67],
  ] as const) {
    crateLoad.push(part(cyl(0.098, 0.098, 0.7, 10), WOOD, xf(x, y, 0, Math.PI / 2, 0, 0)));
    for (const z of [-0.352, 0.352]) {
      crateLoad.push(part(cyl(0.076, 0.076, 0.012, 10), LOG_END, xf(x, y, z, Math.PI / 2, 0, 0)));
    }
  }
  crateLoad.push(
    part(rbox(0.56, 0.08, 0.5, 0.035), SNOW, xf(-0.03, 0.765, -0.03, 0, 0.12, 0)),
    part(ball(0.15, 10, 7), SNOW, xf(0.13, 0.765, 0.08, 0, 0, 0, 1.2, 0.5, 1)),
  );
  const crateTop = bag.add(shadeVertical(mergeParts(crateLoad), 0.54, 0.8, 0.82));

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x5b6a84, bag) },
    borderWall: {
      layers: [
        { geometry: rock, material: rockMaterial },
        { geometry: rockTop, material: plain },
      ],
      height: 0.78,
      turn: true,
    },
    innerWall: {
      layers: [
        { geometry: cabinBody, material: logMaterial },
        { geometry: cabinTop, material: plain },
        { geometry: cabinLight, material: glow },
      ],
      height: 1.15,
      turn: false,
    },
    crate: {
      layers: [
        { geometry: crateBox, material: crateMaterial },
        { geometry: crateTop, material: plain },
      ],
      height: 0.8,
      turn: true,
    },
    stageTop: bag.add(paintedMaterial(pathMap)),
    stageSide: rockMaterial,
    stageDepth: 1.3,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const d = new Dressing();
      const sideX = layout.halfX + 0.62;
      const backZ = -(layout.halfZ + 0.62);
      const frontZ = layout.halfZ + 0.62;
      // Along the sides: firs, skis stuck in the snow, a lantern every so often.
      let k = 0;
      for (let z = -layout.halfZ + 0.9; z <= layout.halfZ - 0.5; z += 1.45, k++) {
        for (const side of [-1, 1]) {
          const x = side * sideX + rng.signed() * 0.06;
          const what = (k + (side > 0 ? 1 : 0)) % 3;
          if (what === 0) lantern(d, x, z, 0.72);
          else if (what === 1) fir(d, rng, x, z, 0.72 + rng.next() * 0.22);
          else skis(d, rng, x, z);
        }
      }
      // Behind: a row of firs of all sizes, cabins at the corners.
      for (let x = -layout.halfX + 1.5; x <= layout.halfX - 1.5; x += 0.92) {
        fir(d, rng, x + rng.signed() * 0.12, backZ - 0.05 + rng.signed() * 0.1, 0.75 + rng.next() * 0.5);
      }
      for (const side of [-1, 1]) {
        cabin(d, side * (layout.halfX - 0.05), 0, backZ - 0.12, 0.78, side * -0.35);
      }
      // In front, low enough to stay under the playfield: heaps of snow and the sledge.
      for (let x = -layout.halfX; x <= layout.halfX; x += 0.85) {
        const r = 0.17 + rng.next() * 0.13;
        d.solid.push(
          part(ball(r, 9, 6), SNOW, xf(x + rng.signed() * 0.2, 0, frontZ + rng.signed() * 0.12, 0, 0, 0, 1.5, 0.5, 1)),
        );
      }
      sledge(d, -layout.halfX * 0.45, frontZ + 0.02, 1.35);
      // A rim of snow hanging over the edge of the whole stage.
      const rim = (x: number, z: number, w: number, depth: number): void => {
        d.solid.push(part(rbox(w, 0.15, depth, 0.06), SNOW, xf(x, 0.005, z)));
      };
      rim(0, -layout.outerZ + 0.06, layout.outerX * 2 + 0.1, 0.2);
      rim(0, layout.outerZ - 0.06, layout.outerX * 2 + 0.1, 0.2);
      rim(-layout.outerX + 0.06, 0, 0.2, layout.outerZ * 2 + 0.1);
      rim(layout.outerX - 0.06, 0, 0.2, layout.outerZ * 2 + 0.1);
      // Spurs of rock beside the stage, with a cabin or a fir on their snow.
      for (const side of [-1, 1]) {
        for (const [dx, y, z, s] of [
          [2.7, -1.1, -layout.halfZ * 0.35, 1.15],
          [2.1, -2.1, layout.halfZ * 0.55, 0.85],
        ] as const) {
          const x = side * (layout.outerX + dx);
          const pz = z + rng.signed() * 0.6;
          d.solid.push(part(cyl(0.95 * s, 0.35 * s, 3.2 * s, 8), ROCK, xf(x, y - 1.6 * s, pz, 0, rng.next() * TAU, 0)));
          d.solid.push(part(ball(1.0 * s, 14, 7), SNOW, xf(x, y, pz, 0, 0, 0, 1.02, 0.22, 1.02)));
          if (s > 1) cabin(d, x - side * 0.1, y + 0.12, pz, 0.7, side * -0.5);
          else {
            fir(d, rng, x - 0.3, pz, 0.95, y + 0.1);
            fir(d, rng, x + 0.28, pz + 0.2, 0.7, y + 0.1);
          }
        }
      }
      return d.build(roundBag, plain, glow, halo, 0.9);
    },
  };
}
