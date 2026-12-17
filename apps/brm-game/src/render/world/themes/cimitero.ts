/**
 * "Cimitero" (world 1 of the adventure, the zombies): a moonlit graveyard in the
 * fog. Cracked flagstones, tombstones with candles, coffins dug out of their
 * graves, a crypt wall with iron spikes; dead trees, crooked fences, a
 * mausoleum and will-o'-wisps around the stage.
 */
import { ExtrudeGeometry, Shape, type Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import type { Rng } from '../../core/math';
import { ball, cyl, mergeParts, part, rbox, shadeVertical, xf } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintAshlar, paintDeck, paintFlagstones, paintGravel } from '../painters';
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
  id: 'cimitero',
  sky: {
    zenith: 0x060a1a,
    upper: 0x13203d,
    horizon: 0x355466,
    glow: 0x9fd8c8,
    haze: 0x2b3d4c,
    nadir: 0x0a1118,
    stars: 1.2,
    orb: { color: 0xe6efff, size: 0.12, ring: false },
  },
  light: {
    keyColor: 0xcad8ff,
    keyIntensity: 2.4,
    hemiSky: 0x8a9fe0,
    hemiGround: 0x46604c,
    hemiIntensity: 1.65,
    rimColor: 0x7dffc0,
    rimIntensity: 0.75,
  },
  ground: 'mist',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.86, 0.88, 0.9],
  floorTurn: 'random',
  crateDebris: [0x5a4030, 0x3e2c22, 0x7a5a40, 0xd8d0b8],
  festive: false,
  bulbs: [],
  pennants: [],
};

const STONE = 0x8a91a4;
const STONE_LIGHT = 0xa7aec0;
const STONE_DARK = 0x555b6d;
const SOIL = 0x3a2c2a;
const IRON = 0x23222b;
const BARK = 0x2e2833;
const WAX = 0xe9e2cc;
const FLAME = 0xffc35c;
const WISP = 0x8affd0;
const BONE = 0xd8d0b8;

/** A candle standing at (x, y, z), its flame in the glow parts. */
function candle(dressing: Dressing, x: number, y: number, z: number, h: number): void {
  dressing.solid.push(part(cyl(0.035, 0.04, h, 8), WAX, xf(x, y + h / 2, z)));
  dressing.glowing.push(brighten(part(ball(0.035, 8, 6), FLAME, xf(x, y + h + 0.04, z, 0, 0, 0, 1, 1.7, 1)), 1.7));
  dressing.halo(x, y + h + 0.05, z, 0xff9a40, 0.55);
}

/** A bare, crooked tree: a trunk and a few forked branches. */
function deadTree(dressing: Dressing, rng: Rng, x: number, z: number, height: number): void {
  dressing.solid.push(
    part(cyl(0.05, 0.11, height, 7), BARK, xf(x, height / 2, z, rng.signed() * 0.08, 0, rng.signed() * 0.08)),
  );
  const forks = 4;
  for (let i = 0; i < forks; i++) {
    const y = height * (0.45 + (i / forks) * 0.5);
    const yaw = (i / forks) * Math.PI * 2 + rng.next();
    const tilt = 0.75 + rng.next() * 0.45;
    const len = height * (0.35 - i * 0.04);
    const dx = Math.cos(yaw) * Math.sin(tilt) * len * 0.5;
    const dz = Math.sin(yaw) * Math.sin(tilt) * len * 0.5;
    const dy = Math.cos(tilt) * len * 0.5;
    // A cylinder along Y, tipped over by `tilt` towards `yaw`.
    dressing.solid.push(part(cyl(0.015, 0.035, len, 5), BARK, xf(x + dx, y + dy, z + dz, 0, -yaw, -tilt)));
    // A twig off the end of the branch.
    const tx = x + dx * 2;
    const tz = z + dz * 2;
    const ty = y + dy * 2;
    dressing.solid.push(
      part(cyl(0.008, 0.016, len * 0.45, 4), BARK, xf(tx, ty + len * 0.15, tz, 0, -yaw + 0.9, -tilt * 0.4)),
    );
  }
}

/** A small grave marker on the walkway: a rounded stone or a cross, facing the stage. */
function marker(dressing: Dressing, x: number, z: number, cross: boolean, yaw: number): void {
  if (cross) {
    dressing.solid.push(part(rbox(0.07, 0.42, 0.06, 0.015), STONE, xf(x, 0.21, z, 0, yaw, 0)));
    dressing.solid.push(part(rbox(0.26, 0.07, 0.06, 0.015), STONE, xf(x, 0.31, z, 0, yaw, 0)));
  } else {
    dressing.solid.push(part(rbox(0.26, 0.26, 0.08, 0.02), STONE, xf(x, 0.13, z, 0, yaw, 0)));
    dressing.solid.push(part(cyl(0.13, 0.13, 0.08, 10), STONE, xf(x, 0.26, z, Math.PI / 2, yaw, 0)));
  }
  dressing.solid.push(part(rbox(0.3, 0.05, 0.42, 0.02), SOIL, xf(x, 0.02, z, 0, yaw, 0)));
}

/** The outline of a coffin seen from above, head towards -Z. */
function coffinShape(scale: number): Shape {
  const s = new Shape();
  const pts: readonly [number, number][] = [
    [-0.2, -0.42],
    [0.2, -0.42],
    [0.3, -0.16],
    [0.22, 0.42],
    [-0.22, 0.42],
    [-0.3, -0.16],
  ];
  pts.forEach(([x, z], i) => (i === 0 ? s.moveTo(x * scale, z * scale) : s.lineTo(x * scale, z * scale)));
  s.closePath();
  return s;
}

/** A slab of coffin: the outline extruded upwards from y to y + height. */
function coffinSlab(scale: number, y: number, height: number, bevel: number): ExtrudeGeometry {
  const geometry = new ExtrudeGeometry(coffinShape(scale), {
    depth: height - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
  // The shape lies in XY with depth along +Z: stand it up so that depth is height.
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, y + height - bevel, 0);
  return geometry;
}

export function createCimiteroKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintFlagstones(256, ['#8a847c', '#7e7972', '#948e85', '#77726c'], '#2a2226', '#557a48'), {
      anisotropy,
    }),
  );
  const wallMap = bag.add(
    paintingToTexture(
      paintAshlar(256, ['#6a7184', '#606779', '#757c8f', '#5a6072'], '#262630', 3, 227, 'rgba(60,110,70,0.55)'),
      { anisotropy, repeat: true },
    ),
  );
  const woodMap = bag.add(
    paintingToTexture(paintDeck(256, ['#5b4030', '#523828', '#644636', '#4d3526'], '#22140c'), {
      anisotropy,
      repeat: true,
    }),
  );
  const gravelMap = bag.add(
    paintingToTexture(paintGravel(256, '#383843', ['#4c4c58', '#55586a', '#2e2e38', '#60606c']), {
      anisotropy,
      repeat: true,
    }),
  );
  const sideMap = bag.add(
    paintingToTexture(paintAshlar(256, ['#474c5c', '#40455a', '#4e5466'], '#1c1c24', 2, 229, 'rgba(40,70,50,0.5)'), {
      anisotropy,
      repeat: true,
    }),
  );

  const plain = bag.add(paintedMaterial());
  const glow = glowMaterial(bag);
  const wallMaterial = bag.add(paintedMaterial(wallMap));
  const woodMaterial = bag.add(paintedMaterial(woodMap));
  const halo = haloTexture(bag);

  // Border: a crypt wall of rough blocks under a dark coping, an iron spike on top.
  const borderBlock = bag.add(shadeVertical(part(rbox(0.96, 0.5, 0.96, 0.04), 0xffffff, xf(0, 0.25, 0)), 0, 0.5, 0.7));
  const borderTop = bag.add(
    mergeParts([
      part(rbox(1.0, 0.1, 1.0, 0.035), STONE_DARK, xf(0, 0.55, 0)),
      part(cyl(0.035, 0.035, 0.22, 6), IRON, xf(0, 0.71, 0)),
      part(cyl(0, 0.06, 0.1, 4), IRON, xf(0, 0.86, 0)),
    ]),
  );

  // Inner wall: a tombstone with an engraved cross on a stone plinth, a candle at its foot.
  const plinth = bag.add(shadeVertical(part(rbox(0.86, 0.32, 0.86, 0.04), 0xffffff, xf(0, 0.16, 0)), 0, 0.32, 0.72));
  const stone = bag.add(
    shadeVertical(
      mergeParts([
        part(rbox(0.62, 0.48, 0.2, 0.03), STONE, xf(0, 0.56, -0.08)),
        part(cyl(0.31, 0.31, 0.2, 18), STONE, xf(0, 0.8, -0.08, Math.PI / 2, 0, 0)),
        part(rbox(0.7, 0.06, 0.3, 0.02), STONE_LIGHT, xf(0, 0.34, -0.08)),
        part(rbox(0.07, 0.34, 0.02, 0.01), STONE_DARK, xf(0, 0.72, 0.025)),
        part(rbox(0.22, 0.06, 0.02, 0.01), STONE_DARK, xf(0, 0.8, 0.025)),
        part(cyl(0.035, 0.04, 0.12, 8), WAX, xf(0.27, 0.38, 0.22)),
        part(cyl(0.03, 0.035, 0.08, 8), WAX, xf(0.18, 0.36, 0.28)),
      ]),
      0.3,
      1.1,
      0.7,
    ),
  );
  const flames = bag.add(
    mergeParts([
      brighten(part(ball(0.035, 8, 6), FLAME, xf(0.27, 0.48, 0.22, 0, 0, 0, 1, 1.7, 1)), 1.8),
      brighten(part(ball(0.03, 8, 6), FLAME, xf(0.18, 0.43, 0.28, 0, 0, 0, 1, 1.7, 1)), 1.8),
    ]),
  );

  // Crate: a coffin dug out of its grave, lying on the mound of earth.
  const mound = bag.add(
    shadeVertical(
      mergeParts([
        part(rbox(0.86, 0.2, 0.9, 0.08, 2), SOIL, xf(0, 0.1, 0)),
        part(ball(0.12, 8, 6), 0x4a3834, xf(-0.3, 0.17, 0.3, 0, 0, 0, 1, 0.6, 1)),
        part(ball(0.1, 8, 6), 0x4a3834, xf(0.32, 0.17, -0.28, 0, 0, 0, 1, 0.6, 1)),
      ]),
      0,
      0.25,
      0.7,
    ),
  );
  const coffin = bag.add(shadeVertical(part(coffinSlab(1, 0.2, 0.3, 0.02), 0xffffff), 0.2, 0.5, 0.7));
  const lid = bag.add(
    mergeParts([
      part(coffinSlab(1.05, 0.5, 0.07, 0.02), 0x7a5a42),
      part(rbox(0.06, 0.025, 0.34, 0.01), BONE, xf(0, 0.585, -0.06)),
      part(rbox(0.24, 0.025, 0.06, 0.01), BONE, xf(0, 0.585, -0.13)),
    ]),
  );

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x2c2530, bag) },
    borderWall: {
      layers: [
        { geometry: borderBlock, material: wallMaterial },
        { geometry: borderTop, material: plain },
      ],
      height: 0.91,
      turn: true,
    },
    innerWall: {
      layers: [
        { geometry: plinth, material: wallMaterial },
        { geometry: stone, material: plain },
        { geometry: flames, material: glow },
      ],
      height: 1.11,
      turn: false,
    },
    crate: {
      layers: [
        { geometry: mound, material: plain },
        { geometry: coffin, material: woodMaterial },
        { geometry: lid, material: plain },
      ],
      height: 0.6,
      // Every coffin lies the same way, its head towards the far side: turned, the cross read as an arrow.
      turn: false,
    },
    stageTop: bag.add(paintedMaterial(gravelMap)),
    stageSide: bag.add(paintedMaterial(sideMap)),
    stageDepth: 1.3,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const d = new Dressing();
      const sideX = layout.halfX + 0.6;
      const fenceX = layout.outerX - 0.1;
      // Graves, candles and dead trees along the side walkways.
      let k = 0;
      for (let z = -layout.halfZ + 1.2; z <= layout.halfZ - 0.8; z += 1.6, k++) {
        for (const side of [-1, 1]) {
          const x = side * sideX + rng.signed() * 0.08;
          if (k % 4 === 1) deadTree(d, rng, side * (sideX + 0.1), z, 1.6 + rng.next() * 0.5);
          else marker(d, x, z, (k + (side > 0 ? 1 : 0)) % 3 === 0, -side * Math.PI * 0.5 + rng.signed() * 0.2);
          if (k % 3 === 2) candle(d, x + side * 0.05, 0, z + 0.32, 0.1 + rng.next() * 0.06);
        }
      }
      // A crooked iron fence along the outer edge of the side walkways.
      for (const side of [-1, 1]) {
        const length = layout.outerZ * 2 - 0.4;
        for (const y of [0.18, 0.46]) {
          d.solid.push(part(rbox(0.04, 0.035, length, 0.01), IRON, xf(side * fenceX, y, 0)));
        }
        for (let z = -layout.outerZ + 0.3; z <= layout.outerZ - 0.3; z += 0.26) {
          const lean = rng.signed() * 0.07;
          d.solid.push(part(cyl(0.016, 0.016, 0.56, 4), IRON, xf(side * fenceX, 0.28, z, lean, 0, 0)));
          d.solid.push(part(cyl(0, 0.04, 0.09, 4), IRON, xf(side * fenceX, 0.6, z + lean * 0.3, lean, 0, 0)));
        }
      }
      // A mausoleum behind the far wall, between two dead trees.
      const backZ = -(layout.halfZ + 0.62);
      const mx = rng.signed() * 1.5;
      d.solid.push(shadeVertical(part(rbox(2.2, 0.9, 0.9, 0.04), STONE, xf(mx, 0.45, backZ)), 0, 0.9, 0.6));
      d.solid.push(part(rbox(2.4, 0.1, 1.0, 0.03), STONE_LIGHT, xf(mx, 0.95, backZ)));
      for (const side of [-1, 1]) {
        d.solid.push(
          part(rbox(1.36, 0.08, 1.08, 0.03), STONE_DARK, xf(mx + side * 0.6, 1.18, backZ, 0, 0, -side * 0.36)),
        );
      }
      d.solid.push(part(rbox(0.56, 0.66, 0.05, 0.02), 0x14161e, xf(mx, 0.33, backZ + 0.45)));
      for (const cx of [-0.85, -0.5, 0.5, 0.85]) {
        d.solid.push(part(cyl(0.07, 0.08, 0.82, 10), STONE_LIGHT, xf(mx + cx, 0.45, backZ + 0.47)));
      }
      for (const cx of [-0.36, 0.36]) {
        d.glowing.push(brighten(part(ball(0.06, 8, 6), WISP, xf(mx + cx, 0.78, backZ + 0.5)), 1.6));
        d.halo(mx + cx, 0.78, backZ + 0.52, WISP, 0.8);
      }
      for (const tx of [-layout.halfX + 1.4, layout.halfX - 1.4]) deadTree(d, rng, tx, backZ, 1.9 + rng.next() * 0.4);
      for (let x = -layout.halfX + 2.6; x <= layout.halfX - 2.6; x += 2.2) {
        if (Math.abs(x - mx) < 1.5) continue;
        marker(d, x + rng.signed() * 0.2, backZ + rng.signed() * 0.1, rng.next() < 0.4, rng.signed() * 0.15);
        if (rng.next() < 0.5) candle(d, x + 0.25, 0, backZ + 0.25, 0.12);
      }
      // A row of candles along the front: low, so that they never hide the playfield.
      const frontZ = layout.halfZ + 0.6;
      for (let x = -layout.halfX + 1.5; x <= layout.halfX - 1.5; x += 3.1) {
        candle(d, x + rng.signed() * 0.2, 0, frontZ + rng.signed() * 0.1, 0.08 + rng.next() * 0.08);
      }
      // Will-o'-wisps floating over the side walkways.
      for (let i = 0; i < 6; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (sideX + rng.signed() * 0.3);
        const z = -layout.halfZ + rng.next() * layout.halfZ * 2;
        const y = 1.1 + rng.next() * 0.9;
        d.glowing.push(brighten(part(ball(0.05, 8, 6), WISP, xf(x, y, z)), 1.7));
        d.halo(x, y, z, WISP, 1);
      }
      return d.build(roundBag, plain, glow, halo, 0.9);
    },
  };
}
