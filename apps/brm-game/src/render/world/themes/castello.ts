/**
 * "Castello" (world 9 of the adventure, the vampires): the ward of a castle in
 * the Carpathians under a blood-red moon. Grey flagstones carved with a gothic
 * rose, battlements for border walls, little chapels with stained-glass lancets
 * for pillars, mahogany coffins for crates; around it the wall of the keep with
 * its great rose window, towers with pointed roofs, crimson banners with a bat,
 * gargoyles with burning eyes, braziers and roses; far below, fir forests in
 * the fog and a river that shines red.
 */
import {
  ExtrudeGeometry,
  Shape,
  ShapeGeometry,
  Vector2,
  type BufferGeometry,
  type Matrix4,
  type Object3D,
} from 'three';
import { paintingToTexture } from '../../core/canvas';
import { TAU, type Rng } from '../../core/math';
import { ball, cyl, dome, lathe, mergeParts, part, rbox, shadeVertical, torus, xf } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintAshlar, paintBasoli, paintGothicTile } from '../painters';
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
  id: 'castello',
  sky: {
    zenith: 0x12050f,
    upper: 0x330d22,
    horizon: 0x842438,
    glow: 0xff6a4c,
    haze: 0x4a1a30,
    nadir: 0x140710,
    stars: 0.7,
    orb: { color: 0xff5140, size: 0.21, ring: false },
  },
  light: {
    keyColor: 0xffece2,
    keyIntensity: 2.5,
    hemiSky: 0xaeb0cc,
    hemiGround: 0x64343a,
    hemiIntensity: 1.85,
    rimColor: 0xff3c4c,
    rimIntensity: 1.25,
  },
  ground: 'forest',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.8, 0.66, 0.67],
  floorTurn: 'checker',
  crateDebris: [0x743a34, 0x4a2422, 0x96543f, 0xe0ac48],
  festive: false,
  bulbs: [],
  pennants: [],
};

const STONE = 0x6a6974;
const STONE_LIGHT = 0x908f9a;
const STONE_DARK = 0x413f4b;
const IRON = 0x2a2532;
const MAHOGANY = 0x743a34;
const MAHOGANY_LIGHT = 0x8e4c40;
const MAHOGANY_DARK = 0x4a2422;
const GOLD = 0xe6b04a;
const GOLD_DARK = 0x9a6c2c;
const CRIMSON = 0xb81c38;
const CRIMSON_DARK = 0x6e1028;
const SATIN = 0xd8304c;
const SLATE = 0x47526a;
const SLATE_LIGHT = 0x5e6c88;
/** The pointed roofs of the towers are of glazed red tiles. */
const TILES = 0x8a2438;
const WAX = 0xf2e6d6;
const BONE = 0xe8dccb;
const FLAME = 0xffa94a;
const EMBER = 0xff5a28;
const GAZE = 0xff2438;
const ROSE = 0xd81f3a;
const LEAF = 0x2c4a34;
/** Stained glass: ruby, amber, sapphire. */
const RUBY = 0xff2c48;
const AMBER = 0xffb43c;
const SAPPHIRE = 0x5a6cff;

type Points = readonly (readonly [number, number])[];

const shapeOf = (points: Points): Shape => new Shape(points.map(([x, y]) => new Vector2(x, y)));

/** A pointed arch standing on y = 0, `w` wide, straight up to `spring` and `h` tall. */
function lancetShape(w: number, h: number, spring: number): Shape {
  const s = new Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, spring);
  s.quadraticCurveTo(w / 2, spring + (h - spring) * 0.62, 0, h);
  s.quadraticCurveTo(-w / 2, spring + (h - spring) * 0.62, -w / 2, spring);
  s.closePath();
  return s;
}

/** The outline of a bat with its wings spread, two units wide, centred on the origin. */
const BAT_OUTLINE: Points = [
  [0, 0.2],
  [0.09, 0.42],
  [0.14, 0.2],
  [0.3, 0.26],
  [0.55, 0.5],
  [1, 0.42],
  [0.86, 0.12],
  [0.8, -0.12],
  [0.6, -0.02],
  [0.46, -0.24],
  [0.27, -0.1],
  [0.12, -0.3],
  [0, -0.48],
];

function batShape(size: number): Shape {
  const right = BAT_OUTLINE.map(([x, y]) => [(x * size) / 2, (y * size) / 2] as const);
  const left = BAT_OUTLINE.slice(1, -1)
    .map(([x, y]) => [(-x * size) / 2, (y * size) / 2] as const)
    .reverse();
  return shapeOf([...right, ...left]);
}

/** The outline of a coffin seen from above, its head towards +Y, centred on the origin. */
function coffinShape(w: number, l: number): Shape {
  return shapeOf([
    [-w * 0.3, l / 2],
    [-w / 2, l * 0.2],
    [-w * 0.32, -l / 2],
    [w * 0.32, -l / 2],
    [w / 2, l * 0.2],
    [w * 0.3, l / 2],
  ]);
}

/** A slab with that outline lying on the floor: `y0` is its underside, the head points away from the camera (-Z). */
function slab(shape: Shape, thickness: number, y0: number, color: number): BufferGeometry {
  return part(
    new ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false }).rotateX(-Math.PI / 2),
    color,
    xf(0, y0, 0),
  );
}

function flame(d: Dressing, x: number, y: number, z: number, size = 0.036, halo = 0.6): void {
  d.glowing.push(brighten(part(ball(size, 8, 6), FLAME, xf(x, y, z, 0, 0, 0, 1, 1.8, 1)), 1.75));
  d.halo(x, y, z, 0xff8a34, halo);
}

/** A stained-glass window in the shape of a lancet, facing +Z: panes of three colours between bars of lead. */
function lancet(d: Dressing, x: number, y: number, z: number, w: number, h: number, warm: boolean): void {
  const spring = h * 0.6;
  d.solid.push(
    part(new ShapeGeometry(lancetShape(w + 0.12, h + 0.1, spring + 0.02), 8), STONE_LIGHT, xf(x, y - 0.04, z)),
  );
  const pane = warm ? RUBY : SAPPHIRE;
  d.glowing.push(
    brighten(part(new ShapeGeometry(lancetShape(w, h, spring), 8), pane, xf(x, y, z + 0.012)), warm ? 0.72 : 0.62),
  );
  // Diamonds of the other two colours down the middle, a round light at the top.
  const others = warm ? [AMBER, SAPPHIRE] : [AMBER, RUBY];
  const rows = Math.max(2, Math.round(spring / (w * 0.75)));
  for (let i = 0; i < rows; i++) {
    const s = w * 0.34;
    d.glowing.push(
      brighten(
        part(
          rbox(s, s, 0.004, 0.001),
          others[i % 2]!,
          xf(x, y + (spring * (i + 0.5)) / rows, z + 0.016, 0, 0, Math.PI / 4),
        ),
        0.85,
      ),
    );
  }
  d.glowing.push(
    brighten(
      part(cyl(w * 0.16, w * 0.16, 0.004, 12), AMBER, xf(x, y + spring + (h - spring) * 0.36, z + 0.016, Math.PI / 2)),
      0.95,
    ),
  );
  for (let i = 1; i < rows; i++)
    d.solid.push(part(rbox(w, 0.014, 0.01, 0.003), IRON, xf(x, y + (spring * i) / rows, z + 0.02)));
  for (const bx of [-w * 0.3, w * 0.3])
    d.solid.push(part(rbox(0.012, spring, 0.01, 0.003), IRON, xf(x + bx, y + spring / 2, z + 0.02)));
  d.halo(x, y + spring * 0.7, z + 0.2, warm ? RUBY : SAPPHIRE, 0.65);
}

/** The great rose window of the keep: petals of coloured glass around an amber heart, in a tracery of stone. */
function roseWindow(d: Dressing, x: number, y: number, z: number, r: number): void {
  d.solid.push(part(cyl(r + 0.1, r + 0.1, 0.06, 36), STONE_DARK, xf(x, y, z, Math.PI / 2, 0, 0)));
  d.solid.push(part(torus(r + 0.045, 0.045, 8, 40), STONE_LIGHT, xf(x, y, z + 0.035)));
  d.glowing.push(brighten(part(cyl(r, r, 0.01, 36), 0x7c1030, xf(x, y, z + 0.035, Math.PI / 2, 0, 0)), 0.8));
  const petals = 12;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * TAU;
    const color = i % 3 === 0 ? AMBER : i % 3 === 1 ? RUBY : SAPPHIRE;
    d.glowing.push(
      brighten(
        part(
          ball(r * 0.17, 10, 6),
          color,
          xf(x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72, z + 0.043, 0, 0, a, 1.35, 0.95, 0.04),
        ),
        1.05,
      ),
    );
    const b = a + Math.PI / petals;
    d.glowing.push(
      brighten(
        part(
          ball(r * 0.075, 8, 6),
          i % 2 === 0 ? RUBY : AMBER,
          xf(x + Math.cos(b) * r * 0.42, y + Math.sin(b) * r * 0.42, z + 0.043, 0, 0, 0, 1, 1, 0.05),
        ),
        1.1,
      ),
    );
    d.solid.push(
      part(
        rbox(r * 0.66, 0.018, 0.02, 0.005),
        STONE_LIGHT,
        xf(x + Math.cos(b) * r * 0.65, y + Math.sin(b) * r * 0.65, z + 0.05, 0, 0, b),
      ),
    );
  }
  d.solid.push(part(torus(r * 0.52, 0.014, 6, 30), STONE_LIGHT, xf(x, y, z + 0.048)));
  d.solid.push(part(torus(r * 0.27, 0.018, 6, 24), STONE_LIGHT, xf(x, y, z + 0.05)));
  d.glowing.push(
    brighten(part(cyl(r * 0.25, r * 0.25, 0.01, 20), AMBER, xf(x, y, z + 0.045, Math.PI / 2, 0, 0)), 1.15),
  );
  d.solid.push(part(new ShapeGeometry(batShape(r * 0.42)), IRON, xf(x, y, z + 0.056)));
  d.halo(x, y, z + 0.3, RUBY, 1.4);
  d.halo(x, y, z + 0.32, AMBER, 0.7);
}

/** A crimson banner with a gold border and a black bat, hanging from a rod, facing +Z. */
function banner(d: Dressing, x: number, y: number, z: number, w: number, h: number): void {
  const cloth = (grow: number): Shape =>
    shapeOf([
      [-w / 2 - grow, 0],
      [-w / 2 - grow, -h + h * 0.16 - grow],
      [0, -h - grow * 1.4],
      [w / 2 + grow, -h + h * 0.16 - grow],
      [w / 2 + grow, 0],
    ]);
  d.solid.push(part(cyl(0.018, 0.018, w + 0.18, 7), IRON, xf(x, y + 0.012, z + 0.02, 0, 0, Math.PI / 2)));
  for (const side of [-1, 1])
    d.solid.push(part(ball(0.03, 8, 6), GOLD, xf(x + side * (w / 2 + 0.09), y + 0.012, z + 0.02)));
  d.solid.push(part(new ShapeGeometry(cloth(0.022)), GOLD, xf(x, y, z + 0.02)));
  d.solid.push(shadeVertical(part(new ShapeGeometry(cloth(0)), CRIMSON, xf(x, y, z + 0.026)), y - h, y, 0.7));
  d.solid.push(part(new ShapeGeometry(batShape(w * 0.86)), 0x1c0e1a, xf(x, y - h * 0.42, z + 0.032)));
}

/** A round tower with battlements and a pointed roof, two windows lit. */
function tower(d: Dressing, x: number, z: number, height: number): void {
  const r = 0.44;
  d.solid.push(shadeVertical(part(cyl(r, r * 1.08, height, 18), STONE, xf(x, height / 2, z)), 0, height, 0.6));
  d.solid.push(part(cyl(r * 1.2, r * 1.02, 0.14, 18), STONE_DARK, xf(x, height + 0.05, z)));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    d.solid.push(
      part(
        rbox(0.15, 0.15, 0.09, 0.02),
        STONE_LIGHT,
        xf(x + Math.cos(a) * r * 1.1, height + 0.18, z + Math.sin(a) * r * 1.1, 0, Math.PI / 2 - a, 0),
      ),
    );
  }
  d.solid.push(part(cyl(0, r * 1.02, 0.86, 14), TILES, xf(x, height + 0.55, z)));
  d.solid.push(part(cyl(0.012, 0.012, 0.22, 5), GOLD, xf(x, height + 1.06, z)));
  d.solid.push(part(new ShapeGeometry(batShape(0.26)), GOLD, xf(x, height + 1.12, z + 0.01)));
  // Rings of darker stone, and the windows.
  for (const y of [0.32, height * 0.62])
    d.solid.push(part(torus(r * 1.04, 0.026, 6, 22), STONE_DARK, xf(x, y, z, Math.PI / 2, 0, 0)));
  for (const [a, y] of [
    [Math.PI / 2 - 0.45 * Math.sign(x), height * 0.8],
    [Math.PI / 2 + 0.2 * Math.sign(x), height * 0.4],
  ] as const) {
    const wx = x + Math.cos(a) * (r + 0.012);
    const wz = z + Math.sin(a) * (r + 0.012);
    d.glowing.push(
      brighten(
        part(new ShapeGeometry(lancetShape(0.13, 0.27, 0.16), 6), AMBER, xf(wx, y - 0.13, wz, 0, Math.PI / 2 - a, 0)),
        1.2,
      ),
    );
    d.halo(wx, y, wz + 0.05, 0xff9a40, 0.5);
  }
}

/** A gargoyle crouching on a plinth, wings half open, facing +Z turned by `yaw`; its eyes burn. */
function gargoyle(d: Dressing, x: number, z: number, yaw: number): void {
  const m = xf(x, 0, z, 0, yaw, 0);
  const solid: BufferGeometry[] = [
    part(rbox(0.46, 0.34, 0.46, 0.03), STONE_DARK, xf(0, 0.17, 0)),
    part(rbox(0.52, 0.06, 0.52, 0.02), STONE, xf(0, 0.36, 0)),
    part(ball(0.17, 12, 9), STONE_LIGHT, xf(0, 0.56, -0.03, 0.3, 0, 0, 0.9, 1.15, 0.95)),
    part(ball(0.115, 12, 9), STONE_LIGHT, xf(0, 0.77, 0.09)),
    part(rbox(0.12, 0.07, 0.1, 0.025), STONE, xf(0, 0.735, 0.19)),
  ];
  for (const side of [-1, 1]) {
    solid.push(part(cyl(0, 0.032, 0.17, 6), STONE_DARK, xf(side * 0.075, 0.9, 0.05, -0.35, 0, side * -0.35)));
    solid.push(part(cyl(0.05, 0.036, 0.26, 7), STONE_LIGHT, xf(side * 0.11, 0.5, 0.12, 0.12, 0, side * 0.1)));
    solid.push(part(ball(0.075, 9, 7), STONE_LIGHT, xf(side * 0.15, 0.45, -0.02, 0, 0, 0, 0.8, 1, 1.3)));
    solid.push(part(rbox(0.09, 0.05, 0.12, 0.015), STONE, xf(side * 0.11, 0.405, 0.17)));
    // A wing: a fan of three ribs with stone skin between them.
    solid.push(
      part(
        new ExtrudeGeometry(
          shapeOf([
            [0, 0],
            [side * 0.12, 0.4],
            [side * 0.34, 0.46],
            [side * 0.3, 0.2],
            [side * 0.2, 0.12],
            [side * 0.17, -0.02],
          ]),
          { depth: 0.025, bevelEnabled: false },
        ),
        STONE,
        xf(side * 0.06, 0.55, -0.14, -0.2, side * -0.35, 0),
      ),
    );
  }
  const lit = [-0.042, 0.042].map((ex) => brighten(part(ball(0.021, 7, 5), GAZE, xf(ex, 0.795, 0.187)), 2.2));
  for (const g of solid) d.solid.push(g.applyMatrix4(m));
  for (const g of lit) d.glowing.push(g.applyMatrix4(m));
  d.halo(x + Math.sin(yaw) * 0.22, 0.8, z + Math.cos(yaw) * 0.22, GAZE, 0.42);
}

/** An iron brazier on three legs, full of embers. */
function brazier(d: Dressing, x: number, z: number, height = 0.62): void {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    d.solid.push(
      part(
        cyl(0.016, 0.02, height, 6),
        IRON,
        xf(x + Math.cos(a) * 0.12, height / 2, z + Math.sin(a) * 0.12, Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16),
      ),
    );
  }
  d.solid.push(
    part(
      lathe(
        [
          [0, 0],
          [0.12, 0.02],
          [0.2, 0.12],
          [0.215, 0.15],
          [0.18, 0.15],
          [0, 0.1],
        ],
        14,
      ),
      IRON,
      xf(x, height - 0.04, z),
    ),
  );
  d.solid.push(part(torus(0.207, 0.014, 5, 20), GOLD_DARK, xf(x, height + 0.1, z, Math.PI / 2, 0, 0)));
  d.glowing.push(brighten(part(ball(0.16, 12, 6), EMBER, xf(x, height + 0.07, z, 0, 0, 0, 1, 0.35, 1)), 1.3));
  for (const [dx, dz, size] of [
    [0, 0, 0.075],
    [0.08, 0.03, 0.05],
    [-0.07, 0.05, 0.055],
    [0.01, -0.08, 0.05],
  ] as const) {
    d.glowing.push(
      brighten(part(ball(size, 8, 6), FLAME, xf(x + dx, height + 0.13 + size, z + dz, 0, 0, 0, 0.85, 1.8, 0.85)), 1.6),
    );
  }
  d.halo(x, height + 0.24, z, 0xff7a30, 1.25);
}

/** An open coffin standing on its foot, lined in red satin; something in there is awake. */
function openCoffin(d: Dressing, x: number, z: number, yaw: number, awake: boolean): void {
  const m = xf(x, 0, z, 0, yaw, 0);
  const upright = (w: number, l: number, depth: number, color: number, at: Matrix4): BufferGeometry =>
    part(new ExtrudeGeometry(coffinShape(w, l), { depth, bevelEnabled: false }), color, at);
  const solid = [
    upright(0.5, 0.98, 0.16, MAHOGANY, xf(0, 0.5, -0.12, -0.1, 0, 0)),
    upright(0.53, 1.01, 0.02, GOLD_DARK, xf(0, 0.5, 0.035, -0.1, 0, 0)),
    upright(0.42, 0.88, 0.012, CRIMSON_DARK, xf(0, 0.5, 0.05, -0.1, 0, 0)),
    // The lid beside it, on the floor.
    upright(0.46, 0.94, 0.05, MAHOGANY_LIGHT, xf(0.3, 0.46, -0.02, -0.2, 0.5, -0.16)),
  ];
  for (const [ry, count] of [
    [0.72, 2],
    [0.58, 3],
    [0.44, 2],
    [0.3, 2],
  ] as const) {
    for (let i = 0; i < count; i++) {
      solid.push(
        part(
          ball(0.066, 8, 6),
          SATIN,
          xf((i - (count - 1) / 2) * 0.12, ry, 0.066 - (ry - 0.5) * 0.1, 0, 0, 0, 1, 1.05, 0.3),
        ),
      );
    }
  }
  for (const g of solid) d.solid.push(g.applyMatrix4(m));
  if (!awake) return;
  for (const ex of [-0.05, 0.05]) {
    d.glowing.push(brighten(part(ball(0.022, 7, 5), GAZE, xf(ex, 0.74, 0.085)), 2.2).applyMatrix4(m));
  }
  d.halo(x + Math.sin(yaw) * 0.14, 0.74, z + Math.cos(yaw) * 0.14, GAZE, 0.4);
}

/** A low bush of red roses. */
function roses(d: Dressing, rng: Rng, x: number, z: number, size: number): void {
  for (let i = 0; i < 4; i++) {
    const a = rng.next() * TAU;
    d.solid.push(
      part(
        ball(size * (0.5 + rng.next() * 0.2), 8, 6),
        LEAF,
        xf(x + Math.cos(a) * size * 0.6, size * 0.3, z + Math.sin(a) * size * 0.3, 0, 0, 0, 1, 0.7, 1),
      ),
    );
  }
  for (let i = 0; i < 6; i++) {
    const a = rng.next() * TAU;
    const r = size * (0.3 + rng.next() * 0.75);
    const at = xf(x + Math.cos(a) * r, size * (0.55 + rng.next() * 0.25), z + Math.sin(a) * r * 0.55);
    d.solid.push(part(ball(size * 0.19, 8, 6), ROSE, at));
    d.solid.push(
      part(
        torus(size * 0.1, size * 0.045, 5, 9),
        CRIMSON_DARK,
        at.clone().multiply(xf(0, size * 0.13, 0, Math.PI / 2)),
      ),
    );
  }
}

export function createCastelloKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(
    paintingToTexture(paintGothicTile(256, '#b6b4bf', '#67656f', '#e4e2ea', '#a02a3e'), { anisotropy }),
  );
  const wallMap = bag.add(
    paintingToTexture(paintAshlar(256, ['#7c7b88', '#6d6c79', '#888794'], '#2a2832', 3, 631, 'rgba(70,22,34,0.35)'), {
      anisotropy,
    }),
  );
  const wardMap = bag.add(
    paintingToTexture(paintBasoli(256, ['#5b5a66', '#51505c', '#666572'], '#24222c', 3), { anisotropy, repeat: true }),
  );
  const sideMap = bag.add(
    paintingToTexture(paintAshlar(256, ['#4b4a56', '#42414c', '#565561'], '#1a1820', 3, 641, 'rgba(66,16,28,0.45)'), {
      anisotropy,
      repeat: true,
    }),
  );

  const plain = bag.add(paintedMaterial());
  const glow = glowMaterial(bag);
  const wallMaterial = bag.add(paintedMaterial(wallMap));
  const halo = haloTexture(bag);

  // Border: a length of battlements, four merlons to a cell so that the crenels run both ways, under caps of paler stone.
  const parapet = bag.add(shadeVertical(part(rbox(0.98, 0.52, 0.98, 0.03), 0xffffff, xf(0, 0.26, 0)), 0, 0.52, 0.66));
  const merlon = bag.add(
    mergeParts([
      part(rbox(1.0, 0.06, 1.0, 0.02), STONE_DARK, xf(0, 0.53, 0)),
      ...[-0.25, 0.25].flatMap((mx) =>
        [-0.25, 0.25].flatMap((mz) => [
          part(rbox(0.33, 0.2, 0.33, 0.02), STONE, xf(mx, 0.64, mz)),
          part(rbox(0.38, 0.05, 0.38, 0.015), STONE_LIGHT, xf(mx, 0.755, mz)),
        ]),
      ),
    ]),
  );

  // Inner wall: a little chapel of stone, a lancet of stained glass on each side, a steep roof with a gold finial.
  const chapel = bag.add(shadeVertical(part(rbox(0.86, 0.86, 0.86, 0.03), 0xffffff, xf(0, 0.43, 0)), 0, 0.86, 0.62));
  const roofParts: BufferGeometry[] = [
    part(rbox(0.96, 0.09, 0.96, 0.025), STONE_DARK, xf(0, 0.045, 0)),
    part(rbox(0.96, 0.07, 0.96, 0.025), STONE_LIGHT, xf(0, 0.875, 0)),
    // A roof of slate in two pitches: a wide skirt, then the spire.
    part(cyl(0.36, 0.63, 0.17, 4), SLATE, xf(0, 0.985, 0, 0, Math.PI / 4, 0)),
    part(cyl(0.4, 0.42, 0.035, 4), STONE_LIGHT, xf(0, 1.08, 0, 0, Math.PI / 4, 0)),
    part(cyl(0, 0.37, 0.36, 4), SLATE_LIGHT, xf(0, 1.26, 0, 0, Math.PI / 4, 0)),
    part(ball(0.042, 8, 6), GOLD, xf(0, 1.44, 0)),
    part(cyl(0, 0.02, 0.12, 6), GOLD, xf(0, 1.51, 0)),
  ];
  const glassParts: BufferGeometry[] = [];
  for (let side = 0; side < 4; side++) {
    const turn = xf(0, 0, 0, 0, (side * Math.PI) / 2, 0);
    // Pinnacles on the corners.
    roofParts.push(
      part(cyl(0, 0.07, 0.2, 4), STONE_LIGHT, turn.clone().multiply(xf(0.4, 1.0, 0.4, 0, Math.PI / 4, 0))),
    );
    roofParts.push(
      part(new ShapeGeometry(lancetShape(0.42, 0.7, 0.42), 8), STONE_LIGHT, turn.clone().multiply(xf(0, 0.12, 0.433))),
    );
    const warm = side % 2 === 0;
    glassParts.push(
      brighten(
        part(
          new ShapeGeometry(lancetShape(0.31, 0.58, 0.35), 8),
          warm ? RUBY : SAPPHIRE,
          turn.clone().multiply(xf(0, 0.17, 0.437)),
        ),
        warm ? 0.62 : 0.55,
      ),
    );
    for (const [gy, color] of [
      [0.27, AMBER],
      [0.43, warm ? SAPPHIRE : RUBY],
    ] as const) {
      glassParts.push(
        brighten(
          part(rbox(0.115, 0.115, 0.004, 0.001), color, turn.clone().multiply(xf(0, gy, 0.441, 0, 0, Math.PI / 4))),
          0.8,
        ),
      );
    }
    glassParts.push(
      brighten(
        part(cyl(0.05, 0.05, 0.004, 12), AMBER, turn.clone().multiply(xf(0, 0.6, 0.441, Math.PI / 2, 0, 0))),
        0.95,
      ),
    );
    for (const bx of [-0.09, 0.09]) {
      roofParts.push(part(rbox(0.014, 0.38, 0.008, 0.002), IRON, turn.clone().multiply(xf(bx, 0.37, 0.442))));
    }
    roofParts.push(part(rbox(0.31, 0.014, 0.008, 0.002), IRON, turn.clone().multiply(xf(0, 0.35, 0.443))));
  }
  const roof = bag.add(mergeParts(roofParts));
  const glass = bag.add(mergeParts(glassParts));

  // Crate: a coffin of mahogany on two trestles, its lid in two steps, a gold cross and gold handles.
  const coffinParts: BufferGeometry[] = [
    part(rbox(0.66, 0.08, 0.1, 0.02), MAHOGANY_DARK, xf(0, 0.04, -0.26)),
    part(rbox(0.6, 0.08, 0.1, 0.02), MAHOGANY_DARK, xf(0, 0.04, 0.28)),
    slab(coffinShape(0.8, 0.92), 0.36, 0.07, MAHOGANY),
    slab(coffinShape(0.88, 0.98), 0.05, 0.42, GOLD_DARK),
    slab(coffinShape(0.86, 0.96), 0.07, 0.46, MAHOGANY_LIGHT),
    slab(coffinShape(0.66, 0.78), 0.05, 0.53, MAHOGANY),
    part(rbox(0.07, 0.03, 0.56, 0.01), GOLD, xf(0, 0.592, 0.02)),
    part(rbox(0.3, 0.03, 0.07, 0.01), GOLD, xf(0, 0.592, -0.12)),
  ];
  for (const side of [-1, 1]) {
    for (const hz of [-0.05, 0.24]) {
      coffinParts.push(
        part(
          torus(0.05, 0.013, 5, 12),
          GOLD,
          xf(side * (hz < 0 ? 0.385 : 0.32), 0.27, hz, 0, Math.PI / 2 - side * 0.16, 0),
        ),
      );
    }
  }
  const coffin = bag.add(shadeVertical(mergeParts(coffinParts), 0, 0.5, 0.6));

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x4a4853, bag) },
    borderWall: {
      layers: [
        { geometry: parapet, material: wallMaterial },
        { geometry: merlon, material: plain },
      ],
      height: 0.79,
      turn: false,
    },
    innerWall: {
      layers: [
        { geometry: chapel, material: wallMaterial },
        { geometry: roof, material: plain },
        { geometry: glass, material: glow },
      ],
      height: 1.5,
      turn: false,
    },
    crate: {
      layers: [{ geometry: coffin, material: plain }],
      height: 0.61,
      turn: true,
    },
    stageTop: bag.add(paintedMaterial(wardMap)),
    stageSide: bag.add(paintedMaterial(sideMap)),
    stageDepth: 1.7,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const d = new Dressing();
      const sideX = layout.halfX + 0.66;
      // The two sides of the ward: gargoyles, braziers and open coffins, one after the other.
      for (const side of [-1, 1]) {
        let k = side > 0 ? 1 : 0;
        for (let z = -layout.halfZ + 1.35; z <= layout.halfZ - 0.8; z += 1.8, k++) {
          const yaw = (-side * Math.PI) / 2;
          if (k % 3 === 0) gargoyle(d, side * (sideX + 0.04), z, yaw);
          else if (k % 3 === 1) brazier(d, side * sideX, z, 0.56 + rng.next() * 0.1);
          else openCoffin(d, side * (sideX + 0.12), z, yaw + rng.signed() * 0.15, rng.next() < 0.6);
        }
      }
      // The wall of the keep behind, a gable in the middle for the rose window, a tower at each end.
      const backZ = -(layout.halfZ + 0.8);
      const wide = layout.halfX * 2 - 0.1;
      const panels = Math.max(7, Math.round(wide / 0.8) | 1);
      const panelW = wide / panels;
      const front = backZ + 0.09;
      for (let i = 0; i < panels; i++) {
        const px = -wide / 2 + panelW * (i + 0.5);
        const gable = Math.max(0, 1 - Math.abs(px) / 1.25);
        const h = 1.42 + 0.72 * gable;
        const tone = i % 2 === 0 ? STONE : 0x645c78;
        d.solid.push(shadeVertical(part(rbox(panelW + 0.01, h, 0.16, 0.012), tone, xf(px, h / 2, backZ)), 0, h, 0.6));
        d.solid.push(part(rbox(panelW + 0.012, 0.2, 0.22, 0.015), STONE_DARK, xf(px, 0.1, backZ)));
        d.solid.push(part(rbox(panelW + 0.02, 0.06, 0.24, 0.015), STONE_LIGHT, xf(px, h + 0.01, backZ)));
        if (gable === 0) {
          d.solid.push(part(rbox(panelW * 0.52, 0.17, 0.18, 0.02), STONE, xf(px, h + 0.11, backZ)));
          d.solid.push(part(rbox(panelW * 0.58, 0.035, 0.22, 0.01), STONE_LIGHT, xf(px, h + 0.2, backZ)));
        }
      }
      roseWindow(d, 0, 1.36, front, 0.52);
      // Under the rose window, the door of the crypt between two torches.
      d.solid.push(part(new ShapeGeometry(lancetShape(0.62, 0.74, 0.4), 8), STONE_LIGHT, xf(0, 0, front + 0.012)));
      d.solid.push(part(new ShapeGeometry(lancetShape(0.5, 0.66, 0.36), 8), MAHOGANY_DARK, xf(0, 0, front + 0.02)));
      for (const bx of [-0.12, 0.12]) d.solid.push(part(torus(0.034, 0.009, 5, 12), GOLD, xf(bx, 0.3, front + 0.032)));
      d.solid.push(part(rbox(0.012, 0.62, 0.01, 0.003), IRON, xf(0, 0.31, front + 0.026)));
      let slot = 0;
      for (let x = 1.15; x <= layout.halfX - 0.75; x += 0.98, slot++) {
        for (const side of [-1, 1]) {
          if (slot % 3 === 0) banner(d, side * x, 1.3, front, 0.5, 0.92);
          else lancet(d, side * x, 0.38, front, 0.4, 0.88, (slot + (side > 0 ? 1 : 0)) % 2 === 0);
        }
      }
      for (const side of [-1, 1]) {
        tower(d, side * (layout.halfX + 0.42), backZ + 0.02, 1.62);
        d.solid.push(part(cyl(0.022, 0.03, 0.2, 6), IRON, xf(side * 0.5, 0.62, front + 0.09, 0.5, 0, 0)));
        flame(d, side * 0.5, 0.78, front + 0.14, 0.05, 0.9);
      }
      // Low along the front, so that nothing hides the playfield: roses, candles, a skull.
      const frontZ = layout.halfZ + 0.6;
      let n = 0;
      for (let x = -layout.halfX + 0.9; x <= layout.halfX - 0.9; x += 1.55, n++) {
        const cx = x + rng.signed() * 0.18;
        if (n % 2 === 0) roses(d, rng, cx, frontZ, 0.17 + rng.next() * 0.04);
        else {
          for (const [dx, h] of [
            [-0.08, 0.1],
            [0.02, 0.16],
            [0.1, 0.07],
          ] as const) {
            d.solid.push(part(cyl(0.032, 0.037, h, 8), WAX, xf(cx + dx, h / 2, frontZ + dx * 0.4)));
            flame(d, cx + dx, h + 0.045, frontZ + dx * 0.4, 0.023, dx === 0.02 ? 0.6 : 0.3);
          }
        }
      }
      const sx = -layout.halfX + 1.7;
      d.solid.push(part(dome(0.09, 12, 6), BONE, xf(sx, 0.07, frontZ + 0.04)));
      d.solid.push(part(rbox(0.11, 0.07, 0.1, 0.025), BONE, xf(sx, 0.045, frontZ + 0.07)));
      for (const ex of [-0.032, 0.032])
        d.solid.push(part(ball(0.021, 6, 5), 0x140a12, xf(sx + ex, 0.09, frontZ + 0.118)));
      return d.build(roundBag, plain, glow, halo, 0.95);
    },
  };
}
