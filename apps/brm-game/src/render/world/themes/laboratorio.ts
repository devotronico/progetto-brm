/**
 * "Laboratorio" (world 10 of the adventure, the robots): the cold neon floor of a
 * robot factory run by an AI, floating over a giant circuit board. Steel
 * gratings, walls with hazard-striped copings, server racks with status lights,
 * steel crates with a hazard band; pipes, robot arms, screens, cable reels and
 * warning beacons around the stage.
 */
import type { Object3D } from 'three';
import { paintingToTexture } from '../../core/canvas';
import type { Rng } from '../../core/math';
import { ball, cyl, mergeParts, part, rbox, shadeVertical, torus, xf } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintGrating, paintHazardCrate, paintHazardStripes, paintHullPanels, paintServerRack } from '../painters';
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
  id: 'laboratorio',
  sky: {
    zenith: 0x050a18,
    upper: 0x0f2244,
    horizon: 0x1e6aa0,
    glow: 0x4fd8ff,
    haze: 0x1a2e52,
    nadir: 0x08121e,
    stars: 0.5,
  },
  light: {
    keyColor: 0xeef6ff,
    keyIntensity: 2.5,
    hemiSky: 0xa4c8ff,
    hemiGround: 0x5a6a80,
    hemiIntensity: 1.55,
    rimColor: 0xff4fd8,
    rimIntensity: 0.6,
  },
  ground: 'circuit',
  waterLevel: 0,
  floorTintA: [1, 1, 1],
  floorTintB: [0.88, 0.92, 0.97],
  floorTurn: 'random',
  crateDebris: [0xffc531, 0x2a2a2a, 0x9aa4b6, 0x6c7688],
  festive: false,
  bulbs: [],
  pennants: [],
};

const STEEL = 0x8a94a6;
const STEEL_DARK = 0x3c4352;
const CYAN = 0x4fd8ff;
const ROBOT = 0xff8a2a;
const AMBER = 0xffb020;
const PIPES = [0x4f8a9a, 0xd0703a, 0x9aa4b6] as const;

/** An industrial robot arm: a turret, two segments, a gripper. */
function robotArm(d: Dressing, rng: Rng, x: number, z: number, facing: number): void {
  const yaw = facing + rng.signed() * 0.6;
  const reach = (len: number, pitch: number): [number, number] => [Math.cos(pitch) * len, Math.sin(pitch) * len];
  d.solid.push(part(cyl(0.2, 0.24, 0.12, 14), STEEL_DARK, xf(x, 0.06, z)));
  d.solid.push(part(cyl(0.13, 0.16, 0.2, 12), ROBOT, xf(x, 0.22, z)));
  // First segment going up and out, then a second one coming down.
  const p1 = 0.9 + rng.next() * 0.3;
  const [h1, v1] = reach(0.8, p1);
  const jx = x + Math.cos(yaw) * h1;
  const jz = z + Math.sin(yaw) * h1;
  const jy = 0.3 + v1;
  const seg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number): void => {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    const horizontal = Math.hypot(bx - ax, bz - az);
    const tilt = Math.atan2(horizontal, by - ay);
    const dir = Math.atan2(bz - az, bx - ax);
    d.solid.push(
      part(rbox(r * 2, len, r * 2, r * 0.6), ROBOT, xf((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 0, -dir, -tilt)),
    );
  };
  seg(x, 0.3, z, jx, jy, jz, 0.08);
  d.solid.push(part(ball(0.1, 10, 8), STEEL_DARK, xf(jx, jy, jz)));
  const [h2, v2] = reach(0.65, -0.5 - rng.next() * 0.4);
  const ex = jx + Math.cos(yaw) * h2;
  const ez = jz + Math.sin(yaw) * h2;
  const ey = jy + v2;
  seg(jx, jy, jz, ex, ey, ez, 0.065);
  d.solid.push(part(cyl(0.06, 0.06, 0.08, 10), STEEL_DARK, xf(ex, ey - 0.04, ez)));
  for (const side of [-1, 1]) {
    d.solid.push(
      part(
        rbox(0.025, 0.12, 0.05, 0.01),
        STEEL,
        xf(ex + Math.sin(yaw) * side * 0.05, ey - 0.12, ez - Math.cos(yaw) * side * 0.05),
      ),
    );
  }
  d.glowing.push(brighten(part(ball(0.03, 6, 5), CYAN, xf(x, 0.34, z + 0.01)), 1.6));
}

/** A monitor on a stand, its screen in the glow parts. */
function monitor(d: Dressing, x: number, z: number, color: number): void {
  d.solid.push(part(cyl(0.025, 0.04, 0.6, 6), STEEL_DARK, xf(x, 0.3, z)));
  d.solid.push(part(rbox(0.62, 0.4, 0.06, 0.02), STEEL_DARK, xf(x, 0.78, z)));
  d.glowing.push(brighten(part(rbox(0.54, 0.32, 0.01, 0.004), color, xf(x, 0.78, z + 0.032)), 1.1));
  // Lines of "text" on the screen.
  for (let i = 0; i < 3; i++) {
    d.glowing.push(
      part(rbox(0.3 - i * 0.06, 0.025, 0.01, 0.004), 0xe8fbff, xf(x - 0.08 + i * 0.03, 0.86 - i * 0.07, z + 0.04)),
    );
  }
  d.halo(x, 0.78, z + 0.1, color, 0.6);
}

/** A warning beacon on a short post. */
function beacon(d: Dressing, x: number, z: number): void {
  d.solid.push(part(cyl(0.04, 0.05, 0.36, 8), STEEL_DARK, xf(x, 0.18, z)));
  d.glowing.push(brighten(part(cyl(0.08, 0.08, 0.12, 12), AMBER, xf(x, 0.42, z)), 1.5));
  d.solid.push(part(cyl(0.09, 0.09, 0.03, 12), STEEL_DARK, xf(x, 0.495, z)));
  d.halo(x, 0.44, z, AMBER, 0.9);
}

export function createLaboratorioKit(env: KitEnv): ThemeKit {
  const { bag, anisotropy } = env;
  const floorMap = bag.add(paintingToTexture(paintGrating(256, '#a6b0c2', '#323946', '#7e889a'), { anisotropy }));
  const wallMap = bag.add(
    paintingToTexture(paintHullPanels(256, '#5c6578', '#687286', '#262b36', '#4fd8ff'), { anisotropy, repeat: true }),
  );
  const hazardMap = bag.add(
    paintingToTexture(paintHazardStripes(256, '#ffc531', '#25262c'), { anisotropy, repeat: true }),
  );
  const rackMap = bag.add(
    paintingToTexture(paintServerRack(256, '#2a303c', '#3a4252', ['#4fd8ff', '#5aff8a', '#ff5a7a', '#ffc531']), {
      anisotropy,
    }),
  );
  const crateMap = bag.add(
    paintingToTexture(paintHazardCrate(256, '#b2bccc', '#6e7888', '#ffc531', '#2a2a30'), { anisotropy }),
  );
  const walkMap = bag.add(
    paintingToTexture(paintGrating(256, '#7e889a', '#262c36', '#646e80'), { anisotropy, repeat: true }),
  );

  const plain = bag.add(paintedMaterial());
  const glow = glowMaterial(bag);
  const wallMaterial = bag.add(paintedMaterial(wallMap));
  const hazardMaterial = bag.add(paintedMaterial(hazardMap));
  const rackMaterial = bag.add(paintedMaterial(rackMap));
  const crateMaterial = bag.add(paintedMaterial(crateMap));
  const halo = haloTexture(bag);

  // Border: a steel wall girt with a band of warning stripes, under a coping with a status lamp.
  const borderBlock = bag.add(shadeVertical(part(rbox(0.94, 0.5, 0.94, 0.04), 0xffffff, xf(0, 0.25, 0)), 0, 0.5, 0.7));
  const hazardBand = bag.add(part(rbox(1.0, 0.16, 1.0, 0.01), 0xffffff, xf(0, 0.36, 0)));
  const coping = bag.add(
    mergeParts([
      part(rbox(1.0, 0.08, 1.0, 0.03), 0x7a849a, xf(0, 0.54, 0)),
      part(rbox(0.3, 0.02, 0.3, 0.008), 0x323946, xf(0, 0.585, 0)),
    ]),
  );
  const copingLamp = bag.add(brighten(part(rbox(0.18, 0.02, 0.18, 0.008), CYAN, xf(0, 0.595, 0)), 1.3));

  // Inner wall: a server rack under a vented cap, a column of lights on its front.
  const rack = bag.add(shadeVertical(part(rbox(0.82, 0.92, 0.74, 0.03), 0xffffff, xf(0, 0.46, 0)), 0, 0.92, 0.75));
  const rackCap = bag.add(
    mergeParts([
      part(rbox(0.86, 0.08, 0.78, 0.02), STEEL_DARK, xf(0, 0.96, 0)),
      part(cyl(0.12, 0.12, 0.04, 14), 0x1c2028, xf(0.18, 1.01, 0)),
      part(torus(0.12, 0.015, 4, 14), STEEL, xf(0.18, 1.03, 0, Math.PI / 2, 0, 0)),
      part(rbox(0.2, 0.04, 0.3, 0.01), 0x1c2028, xf(-0.22, 1.01, 0)),
    ]),
  );
  const rackLights = bag.add(
    mergeParts([
      brighten(part(rbox(0.04, 0.7, 0.02, 0.01), CYAN, xf(0.33, 0.48, 0.375)), 1.3),
      brighten(part(rbox(0.04, 0.7, 0.02, 0.01), CYAN, xf(-0.33, 0.48, 0.375)), 1.3),
    ]),
  );

  // Crate: a steel crate with a hazard band.
  const crateBox = bag.add(shadeVertical(part(rbox(0.8, 0.66, 0.8, 0.04), 0xffffff, xf(0, 0.33, 0)), 0, 0.66, 0.75));
  const crateTop = bag.add(
    mergeParts([
      part(rbox(0.6, 0.03, 0.6, 0.01), 0x5c6576, xf(0, 0.675, 0)),
      part(rbox(0.2, 0.03, 0.06, 0.01), STEEL_DARK, xf(0, 0.7, 0)),
    ]),
  );

  return {
    spec: SPEC,
    tile: { geometry: bag.add(createTileGeometry()), materials: tileMaterials(floorMap, 0x262c38, bag) },
    borderWall: {
      layers: [
        { geometry: borderBlock, material: wallMaterial },
        { geometry: hazardBand, material: hazardMaterial },
        { geometry: coping, material: plain },
        { geometry: copingLamp, material: glow },
      ],
      height: 0.6,
      turn: true,
    },
    innerWall: {
      layers: [
        { geometry: rack, material: rackMaterial },
        { geometry: rackCap, material: plain },
        { geometry: rackLights, material: glow },
      ],
      height: 1.05,
      turn: false,
    },
    crate: {
      layers: [
        { geometry: crateBox, material: crateMaterial },
        { geometry: crateTop, material: plain },
      ],
      height: 0.72,
      turn: true,
    },
    stageTop: bag.add(paintedMaterial(walkMap)),
    stageSide: bag.add(paintedMaterial(hazardMap)),
    stageDepth: 0.9,
    buildSurroundings(layout: StageLayout, rng: Rng, roundBag: ResourceBag): Object3D[] {
      const d = new Dressing();
      const sideX = layout.halfX + 0.6;
      // Pipes along the outer edge of the side walkways, with flanges.
      for (const side of [-1, 1]) {
        const x = side * (layout.outerX - 0.14);
        const length = layout.outerZ * 2 - 0.3;
        PIPES.forEach((color, i) => {
          const y = 0.1 + i * 0.13;
          const px = x - side * i * 0.02;
          d.solid.push(part(cyl(0.05, 0.05, length, 10), color, xf(px, y, 0, Math.PI / 2, 0, 0)));
          for (let z = -layout.outerZ + 1; z <= layout.outerZ - 1; z += 2.2) {
            d.solid.push(part(cyl(0.07, 0.07, 0.05, 10), STEEL_DARK, xf(px, y, z + i * 0.3, Math.PI / 2, 0, 0)));
          }
        });
      }
      // Robot arms and cable reels on the side walkways.
      let k = 0;
      for (let z = -layout.halfZ + 1.4; z <= layout.halfZ - 0.8; z += 2.4, k++) {
        for (const side of [-1, 1]) {
          const x = side * (sideX - 0.06);
          if ((k + (side > 0 ? 1 : 0)) % 2 === 0) robotArm(d, rng, x, z, side > 0 ? Math.PI : 0);
          else {
            d.solid.push(part(cyl(0.22, 0.22, 0.04, 14), STEEL_DARK, xf(x, 0.2, z - 0.11, Math.PI / 2, 0, 0)));
            d.solid.push(part(cyl(0.22, 0.22, 0.04, 14), STEEL_DARK, xf(x, 0.2, z + 0.11, Math.PI / 2, 0, 0)));
            d.solid.push(part(cyl(0.17, 0.17, 0.2, 14), 0x2a2a30, xf(x, 0.2, z, Math.PI / 2, 0, 0)));
            beacon(d, x + side * 0.1, z + 0.5);
          }
        }
      }
      // Screens and server racks behind the far wall.
      const backZ = -(layout.halfZ + 0.62);
      for (let x = -layout.halfX + 1.4; x <= layout.halfX - 1.4; x += 2.3) {
        if (k++ % 2 === 0) monitor(d, x + rng.signed() * 0.2, backZ, rng.next() < 0.7 ? CYAN : 0xff4fd8);
        else {
          d.solid.push(shadeVertical(part(rbox(0.6, 1.1, 0.5, 0.03), 0x2a303c, xf(x, 0.55, backZ)), 0, 1.1, 0.7));
          for (let i = 0; i < 5; i++) {
            const color = rng.next() < 0.6 ? 0x5aff8a : CYAN;
            d.glowing.push(
              brighten(part(rbox(0.4, 0.03, 0.01, 0.004), color, xf(x, 0.25 + i * 0.18, backZ + 0.255)), 1.2),
            );
          }
          d.halo(x, 0.6, backZ + 0.3, CYAN, 0.4);
        }
      }
      for (const side of [-1, 1]) beacon(d, side * (layout.halfX + 0.55), backZ);
      // A cable channel with blinking studs along the front, low.
      const frontZ = layout.halfZ + 0.62;
      d.solid.push(part(rbox(layout.halfX * 2 - 1, 0.06, 0.16, 0.02), STEEL_DARK, xf(0, 0.03, frontZ)));
      for (let x = -layout.halfX + 1; x <= layout.halfX - 1; x += 1.1) {
        d.glowing.push(brighten(part(rbox(0.1, 0.02, 0.06, 0.008), CYAN, xf(x, 0.07, frontZ)), 1.3));
      }
      return d.build(roundBag, plain, glow, halo, 0.8);
    },
  };
}
