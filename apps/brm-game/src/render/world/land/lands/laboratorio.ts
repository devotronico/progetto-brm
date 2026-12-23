/** Laboratorio: the stage hangs over a giant circuit board, a city of chips with its fans, its lights and the robots that look after it. */
import { TAU } from '../../../core/math';
import { GLOW, pickTone, tone, type LandBuilder, type Point2, type Point3 } from '../builder';
import { Plots, curve, ride, scatter } from '../props';
import type { Land } from '../types';

const PLASTIC = 0x2c3444;
const PLASTIC_LIGHT = 0x46506a;
const SILVER = 0xc4ccda;
const STEEL = 0x8c96ac;
const GOLD = 0xe8b04a;
const COPPER = 0xd0743a;
const CYAN = 0x4fd8ff;
const PINK = 0xff4fd8;
const GREEN = 0x5aff8a;
const AMBER = 0xffb020;
const RED = 0xff4a4a;
const INK = 0xdce8f0;
const LEDS = [CYAN, GREEN, AMBER, PINK, RED] as const;

/** A chip lying on the board, with its pins on two sides or on four. */
function chip(
  b: LandBuilder,
  x: number,
  z: number,
  yaw: number,
  w: number,
  d: number,
  o: { four?: boolean; h?: number; led?: number } = {},
): void {
  const h = o.h ?? 0.42;
  b.shadow(x, z, w * 0.56, d * 0.56, h * 1.2, yaw, 0.5);
  b.at(x, z, yaw, () => {
    b.box(0, 0.12, 0, w, h, d, PLASTIC, { ao: 0.7 });
    b.box(0, 0.12 + h, 0, w * 0.92, 0.02, d * 0.9, PLASTIC_LIGHT);
    const pins = (length: number, side: number, along: (t: number, out: number) => Point2): void => {
      const n = Math.max(2, Math.round(length / 0.34));
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) / n - 0.5) * length * 0.94;
        const [ax, az] = along(t, side);
        const [bx, bz] = along(t, side + Math.sign(side) * 0.2);
        const [cx, cz] = along(t, side + Math.sign(side) * 0.34);
        b.tube([ax, 0.3, az], [bx, 0.28, bz], 0.055, 0.055, SILVER, { sides: 4 });
        b.tube([bx, 0.28, bz], [cx, 0.03, cz], 0.055, 0.05, SILVER, { sides: 4 });
      }
    };
    for (const s of [-1, 1]) {
      pins(w, (s * d) / 2, (t, out) => [t, out]);
      if (o.four) pins(d, (s * w) / 2, (t, out) => [out, t]);
    }
    // The notch, a line of print, a light.
    b.cyl(-w * 0.38, 0.14 + h, o.four ? -d * 0.34 : 0, 0.1, 0.1, 0.012, 0x1a202c, { sides: 9 });
    for (let i = 0; i < 3; i++)
      b.box(-w * 0.04, 0.14 + h, (i - 1) * d * 0.16, w * (0.5 - i * 0.1), 0.012, d * 0.05, 0x9aa8bc);
    if (o.led !== undefined) {
      b.box(w * 0.36, 0.14 + h, d * 0.3, 0.12, 0.05, 0.12, o.led, { glow: 1 });
      b.lamp(w * 0.36, 0.3 + h, d * 0.3, o.led, { size: 0.9, strength: 0.7, kind: GLOW.blink });
    }
  });
}

/** An electrolytic capacitor: a sleeve with its stripe and a scored silver top. */
function capacitor(b: LandBuilder, x: number, z: number, r: number, h: number, color: number): void {
  b.shadow(x, z, r, r, h, 0, 0.46);
  b.at(x, z, b.rng.next() * TAU, () => {
    b.cyl(0, 0, 0, r * 1.12, r * 1.12, 0.1, 0x20242e, { sides: 14 });
    b.cyl(0, 0.1, 0, r, r, h, color, { sides: 14, cap: false, ao: 0.6 });
    b.box(0, 0.16, r * 0.93, r * 0.62, h * 0.86, r * 0.16, INK);
    b.cyl(0, 0.1 + h, 0, r, r * 0.86, 0.07, SILVER, { sides: 14 });
    for (const yaw of [0, Math.PI / 2])
      b.inFrame(0, 0.17 + h, 0, yaw, () => b.box(0, 0, 0, r * 1.3, 0.012, r * 0.1, 0x6a7488));
  });
}

/** A resistor on its two wires, its value in coloured rings. */
function resistor(b: LandBuilder, x: number, z: number, yaw: number, size: number): void {
  b.shadow(x, z, size * 0.7, size * 0.24, 0.4, yaw, 0.42);
  b.at(x, z, yaw, () => {
    const y = size * 0.36;
    for (const s of [-1, 1]) {
      b.tube([s * size * 0.6, y, 0], [s * size, y, 0], 0.045, 0.045, SILVER, { sides: 4 });
      b.tube([s * size, y, 0], [s * size * 1.06, 0, 0], 0.045, 0.045, SILVER, { sides: 4 });
      b.ball(s * size * 0.48, y, 0, size * 0.2, size * 0.24, size * 0.24, 0xe0c090, { around: 9, stacks: 6 });
    }
    b.tube([-size * 0.5, y, 0], [size * 0.5, y, 0], size * 0.19, size * 0.19, 0xe0c090, { sides: 10 });
    for (let i = 0; i < 4; i++) {
      const rx = (i - 1.5) * size * 0.22;
      b.tube(
        [rx - size * 0.05, y, 0],
        [rx + size * 0.05, y, 0],
        size * 0.205,
        size * 0.205,
        b.rng.pick([0xc83a3a, 0x3a5ac8, 0xe08030, 0x3a9a5a, 0x7a4a2a, 0x8a4ac8, GOLD]),
        { sides: 10 },
      );
    }
  });
}

/** Copper wire wound on a ring. */
function coil(b: LandBuilder, x: number, z: number, r: number): void {
  b.shadow(x, z, r * 1.2, r * 1.2, r * 0.6, 0, 0.42);
  b.at(x, z, 0, () => {
    const n = 26;
    const y = r * 0.34;
    for (let i = 0; i < n; i++) {
      const at = (k: number): Point3 => [Math.sin((k / n) * TAU) * r, y, Math.cos((k / n) * TAU) * r];
      b.tube(at(i), at(i + 1), r * 0.26, r * 0.26, 0x3a6a4a, { sides: 7 });
      b.tube(at(i + 0.2), at(i + 0.72), r * 0.34, r * 0.34, tone(COPPER, i % 2 ? 1.12 : 0.92), { sides: 8 });
    }
    b.cyl(0, 0, 0, r * 0.5, r * 0.46, 0.14, PLASTIC, { sides: 12 });
  });
}

function led(b: LandBuilder, x: number, z: number, color: number, size: number, kind: number = GLOW.blink): void {
  b.blot(x + 0.1, z - 0.1, size * 0.9, size * 0.9, 0x02060c, 0.5, { core: 0.4, sides: 8 });
  b.at(x, z, 0, () => {
    b.cyl(0, 0.02, 0, size * 0.62, size * 0.62, size * 0.24, tone(color, 0.5), { sides: 10 });
    b.ball(0, size * 0.24, 0, size * 0.5, size * 0.9, size * 0.5, color, {
      half: true,
      around: 10,
      stacks: 5,
      glow: 0.8,
    });
    b.lamp(0, size * 0.8, 0, color, { size: size * 4.4, strength: 0.6, reach: size * 6, pool: size * 3.4, kind });
  });
}

/** Fins of metal that carry the heat away. */
function heatSink(b: LandBuilder, x: number, z: number, yaw: number, w: number, d: number, h: number): void {
  b.shadow(x, z, w * 0.54, d * 0.54, h, yaw, 0.5);
  b.at(x, z, yaw, () => {
    b.box(0, 0.05, 0, w, h * 0.3, d, STEEL, { ao: 0.6 });
    const n = Math.round(w / 0.26);
    for (let i = 0; i < n; i++)
      b.box(((i + 0.5) / n - 0.5) * w, h * 0.3, 0, 0.12, h * 0.75, d, tone(STEEL, 1.1), { ao: 0.5 });
  });
}

/** The processor: a gilded frame on its socket, a core of light with the bomb of the house on it. */
function processor(b: LandBuilder, x: number, z: number, yaw: number, size: number): void {
  b.plot(x, z, size * 1.5, size * 1.5, yaw, 0x0c2a3a, { alpha: 0.9, soft: 0.08 });
  b.shadow(x, z, size * 0.56, size * 0.56, 0.9, yaw, 0.5);
  b.at(x, z, yaw, () => {
    b.box(0, 0.04, 0, size, 0.3, size, 0x20303c, { ao: 0.7 });
    const n = Math.round(size / 0.3);
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n - 0.5) * size * 0.94;
      for (const s of [-1, 1]) {
        b.box(t, 0.34, s * size * 0.45, 0.14, 0.03, size * 0.07, GOLD);
        b.box(s * size * 0.45, 0.34, t, size * 0.07, 0.03, 0.14, GOLD);
        b.box(t, 0.06, s * size * 0.55, 0.12, 0.03, size * 0.08, GOLD);
        b.box(s * size * 0.55, 0.06, t, size * 0.08, 0.03, 0.12, GOLD);
      }
    }
    b.frustum(0, 0.34, 0, size * 0.72, size * 0.72, size * 0.66, size * 0.66, 0.3, STEEL, {
      ao: 0.7,
      top: tone(STEEL, 1.16),
    });
    b.box(0, 0.64, 0, size * 0.54, 0.03, size * 0.54, 0x101c2a);
    // A round bomb, its fuse and the spark.
    const y = 0.68;
    b.disc(-size * 0.03, y, size * 0.05, size * 0.155, size * 0.155, CYAN, { sides: 22, glow: 0.95 });
    b.disc(-size * 0.075, y + 0.015, size * 0.005, size * 0.04, size * 0.03, 0xe8fbff, { sides: 10, glow: 1 });
    b.inFrame(size * 0.085, y, -size * 0.07, -0.7, () =>
      b.box(0, 0, 0, size * 0.09, 0.02, size * 0.06, CYAN, { glow: 0.95 }),
    );
    b.tube([size * 0.1, y, -size * 0.085], [size * 0.14, y, -size * 0.15], 0.045, 0.045, CYAN, {
      sides: 4,
      glow: 0.95,
    });
    b.tube([size * 0.14, y, -size * 0.15], [size * 0.19, y, -size * 0.16], 0.045, 0.045, CYAN, {
      sides: 4,
      glow: 0.95,
    });
    b.ball(size * 0.2, y, -size * 0.165, 0.12, 0.08, 0.12, AMBER, { around: 7, stacks: 4, glow: 1 });
    b.lamp(size * 0.2, y + 0.1, -size * 0.165, AMBER, { size: 1.7, strength: 0.9, kind: GLOW.blink });
    b.lamp(0, 1.1, 0, CYAN, { size: size * 0.9, strength: 0.34, reach: size, pool: size * 0.9 });
    for (const [cx, cz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      b.cyl(cx * size * 0.43, 0.34, cz * size * 0.43, 0.13, 0.13, 0.08, SILVER, { sides: 6 });
  });
}

/** A fan in its square frame, always spinning, with a ring of light under the blades. */
function fan(b: LandBuilder, x: number, z: number, size: number, light: number, speed: number): void {
  const r = size * 0.44;
  heatSink(b, x, z, 0, size, size, 0.8);
  const y = b.ground(x, z) + 0.85;
  b.at(x, z, 0, () => {
    for (const s of [-1, 1]) {
      b.box(s * size * 0.48, 0.85, 0, size * 0.06, 0.5, size, PLASTIC);
      b.box(0, 0.85, s * size * 0.48, size, 0.5, size * 0.06, PLASTIC);
    }
    for (const [cx, cz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      b.box(cx * size * 0.41, 0.85, cz * size * 0.41, size * 0.12, 0.5, size * 0.12, PLASTIC);
      b.cyl(cx * size * 0.42, 1.35, cz * size * 0.42, 0.09, 0.09, 0.04, SILVER, { sides: 6 });
    }
    const n = 22;
    for (let i = 0; i < n; i++)
      b.tube(
        [Math.sin((i / n) * TAU) * r, 1.32, Math.cos((i / n) * TAU) * r],
        [Math.sin(((i + 1) / n) * TAU) * r, 1.32, Math.cos(((i + 1) / n) * TAU) * r],
        0.055,
        0.055,
        light,
        { sides: 4, glow: 1 },
      );
    b.lamp(0, 1.2, 0, light, { size: size * 1.5, strength: 0.34, reach: size, pool: size * 0.9 });
  });
  b.rig(
    (m, t) => void m.makeRotationY(-t * speed).setPosition(x, y, z),
    () => {
      for (let i = 0; i < 7; i++) {
        b.inFrame(0, 0, 0, (i / 7) * TAU, () => {
          b.quad(
            [-0.16, 0.12, 0.16],
            [0.18, 0.3, r * 0.94],
            [-r * 0.36, 0.1, r * 0.88],
            [-0.2, 0.2, 0.1],
            PLASTIC_LIGHT,
          );
          b.quad(
            [0.18, 0.3, r * 0.94],
            [-0.16, 0.12, 0.16],
            [-0.2, 0.2, 0.1],
            [-r * 0.36, 0.1, r * 0.88],
            PLASTIC_LIGHT,
          );
        });
      }
      b.cyl(0, 0.05, 0, r * 0.3, r * 0.27, 0.36, 0x3a4458, { sides: 14 });
      b.cyl(0, 0.41, 0, r * 0.16, r * 0.16, 0.015, light, { sides: 3, glow: 0.9 });
    },
  );
}

const SEGMENTS: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
};

/** The display of a timer, digits of light in a dark case. */
function display(b: LandBuilder, x: number, z: number, yaw: number, text: string, color: number): void {
  const w = text.length * 0.98 + 0.5;
  b.shadow(x, z, w * 0.52, 1.1, 0.8, yaw, 0.5);
  b.at(x, z, yaw, () => {
    b.box(0, 0, 0, w, 0.7, 2.1, PLASTIC, { ao: 0.6 });
    b.box(0, 0.7, 0, w - 0.22, 0.03, 1.86, 0x0a0e16);
    let at = -w / 2 + 0.74;
    for (const c of text) {
      if (c === ':') {
        for (const s of [-1, 1]) b.box(at - 0.22, 0.74, s * 0.3, 0.17, 0.03, 0.17, color, { glow: 1 });
        at += 0.54;
        continue;
      }
      const bars: Record<string, readonly [number, number, number, number]> = {
        a: [0, -0.68, 0.46, 0.15],
        b: [0.3, -0.34, 0.15, 0.5],
        c: [0.3, 0.34, 0.15, 0.5],
        d: [0, 0.68, 0.46, 0.15],
        e: [-0.3, 0.34, 0.15, 0.5],
        f: [-0.3, -0.34, 0.15, 0.5],
        g: [0, 0, 0.46, 0.15],
      };
      for (const [key, [sx, sz, sw, sd]] of Object.entries(bars)) {
        const on = SEGMENTS[c].includes(key);
        b.box(at + sx, 0.74, sz, sw, 0.03, sd, on ? color : 0x1c2430, { glow: on ? 1 : 0 });
      }
      at += 1.02;
    }
    b.lamp(0, 1.2, 0, color, { size: w * 1.2, strength: 0.32, reach: w * 0.8, pool: w * 0.7 });
  });
}

/** Banks of memory, standing in their slots. */
function memory(b: LandBuilder, x: number, z: number, yaw: number, count: number): void {
  b.at(x, z, yaw, () => {
    for (let i = 0; i < count; i++) {
      const dx = (i - (count - 1) / 2) * 0.86;
      b.blot(dx + 0.36, 0, 0.5, 2.6, 0x02060c, 0.5, { core: 0.5, sides: 14 });
      b.box(dx, 0, 0, 0.36, 0.34, 5, 0x1c2230);
      for (const s of [-1, 1]) b.box(dx, 0, s * 2.56, 0.42, 0.62, 0.24, INK);
      b.box(dx, 0.3, 0, 0.12, 1.2, 4.7, [0x1f6a5a, 0x24507a][i % 2]);
      b.box(dx, 1.5, 0, 0.16, 0.09, 4.7, [CYAN, PINK, GREEN, AMBER][i % 4], { glow: 0.9 });
      for (let k = 0; k < 6; k++)
        for (const s of [-1, 1]) b.box(dx + s * 0.1, 0.56, -1.95 + k * 0.78, 0.1, 0.66, 0.56, 0x141a26);
      b.lamp(dx, 1.7, 0, [CYAN, PINK, GREEN, AMBER][i % 4], { size: 2.6, strength: 0.3, reach: 2.4 });
    }
  });
}

/** A flat cable of many colours, arching from its connector into the distance. */
function ribbon(b: LandBuilder, points: readonly Point3[], width: number, lanes: readonly number[]): void {
  const half = width / 2;
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1], points[i]];
    const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
    const [nx, nz] = [-(q[2] - p[2]) / l, (q[0] - p[0]) / l];
    lanes.forEach((color, k) => {
      const [s, t] = [-half + (k / lanes.length) * width, -half + ((k + 1) / lanes.length) * width];
      const at = (c: Point3, o: number): Point3 => [c[0] + nx * o, c[1], c[2] + nz * o];
      b.quad(at(p, s), at(p, t), at(q, t), at(q, s), color);
      b.quad(at(p, t), at(p, s), at(q, s), at(q, t), tone(color, 0.6));
    });
    if (i % 2) b.shadow(p[0], p[2], half * 1.1, half * 0.9, p[1], 0, 0.3);
  }
  const [x, , z] = points[0];
  const [dx, dz] = [points[1][0] - x, points[1][2] - z];
  b.at(x, z, Math.atan2(dx, dz), () => {
    b.box(0, 0, 0, width * 1.16, 0.6, 0.7, 0x1c2230);
    b.box(0, 0.6, 0, width * 1.04, 0.12, 0.5, INK);
  });
}

/** Somebody left the soldering iron on: the tip glows in a drop of tin, smoke curls up. */
function solderingIron(b: LandBuilder, tip: Point2, yaw: number): void {
  const [x, z] = tip;
  b.blot(x, z, 1.7, 1.5, AMBER, 0.5, { add: true, sides: 16, lift: 0.06 });
  b.at(x, z, yaw, () => {
    b.ball(0, 0, 0, 0.5, 0.26, 0.46, SILVER, { half: true, around: 12, stacks: 4, glow: 0.2 });
    // Along +z and up: the tip, the sleeve, the collar, the grip, the cable.
    const at = (t: number): Point3 => [0, 0.24 + t * 0.3, t];
    b.blot(0.7, 3.6, 0.7, 3.8, 0x02060c, 0.36, { core: 0.3, sides: 14 });
    b.tube(at(0), at(0.7), 0.05, 0.17, 0xff7a2a, { sides: 8, glow: 0.9 });
    b.tube(at(0.7), at(1.5), 0.17, 0.2, 0xd07a4a, { sides: 10, glow: 0.3 });
    b.tube(at(1.5), at(3.6), 0.24, 0.26, SILVER, { sides: 12 });
    b.tube(at(3.5), at(3.8), 0.5, 0.52, 0x2a303c, { sides: 14 });
    b.tube(at(3.8), at(7), 0.4, 0.5, 0xf08a2a, { sides: 12 });
    for (let i = 0; i < 5; i++) b.tube(at(4.2 + i * 0.5), at(4.4 + i * 0.5), 0.47, 0.48, 0x2a303c, { sides: 12 });
    b.tube(at(7), at(7.8), 0.42, 0.16, 0x2a303c, { sides: 12 });
    b.tube(at(7.8), [0.8, 0.6, 11], 0.12, 0.12, 0x2a303c, { sides: 6 });
    b.tube([0.8, 0.6, 11], [3, 0.14, 15], 0.12, 0.12, 0x2a303c, { sides: 6 });
    b.lamp(0, 0.4, 0.2, 0xff9a40, { size: 2.6, strength: 0.8, reach: 3.4 });
    b.smoke(0, 0.4, 0, 0xa8b8cc, { size: 1.1, rise: 3.4, puffs: 7, strength: 0.44 });
  });
}

/** A small robot on wheels with one eye, busy with its rounds. */
function robot(b: LandBuilder, color: number): void {
  b.blot(0, 0, 0.62, 0.5, 0x02060c, 0.5, { core: 0.4, sides: 10 });
  for (const s of [-1, 1]) {
    b.box(0, 0, s * 0.32, 0.82, 0.26, 0.16, 0x20242e);
    for (const x of [-0.28, 0, 0.28]) b.box(x, 0.06, s * 0.41, 0.14, 0.14, 0.02, STEEL);
  }
  b.box(0, 0.2, 0, 0.66, 0.3, 0.5, color);
  b.box(-0.18, 0.5, 0, 0.16, 0.12, 0.3, PLASTIC);
  b.tube([0.1, 0.5, 0], [0.12, 0.66, 0], 0.05, 0.05, STEEL, { sides: 5 });
  b.box(0.14, 0.64, 0, 0.34, 0.24, 0.42, color);
  b.box(0.32, 0.69, 0, 0.03, 0.14, 0.3, CYAN, { glow: 1 });
  b.tube([0.06, 0.88, 0], [0.06, 1.06, 0], 0.015, 0.015, STEEL, { sides: 3 });
  b.lamp(0.06, 1.1, 0, RED, { size: 0.7, strength: 0.9, kind: GLOW.blink });
  b.lamp(0.42, 0.7, 0, CYAN, { size: 1.1, strength: 0.6 });
  b.glass([0.36, 0.6, 0.1], [0.36, 0.6, -0.1], [2.4, 0.06, -0.7], [2.4, 0.06, 0.7], CYAN, [0.26, 0.26, 0, 0]);
}

/** A drone with four rotors. */
function drone(b: LandBuilder, light: number): void {
  b.box(0, -0.08, 0, 0.5, 0.18, 0.36, PLASTIC_LIGHT);
  b.ball(0.2, -0.06, 0, 0.1, 0.1, 0.1, light, { around: 7, stacks: 5, glow: 1 });
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    b.tube([sx * 0.16, 0, sz * 0.12], [sx * 0.46, 0.06, sz * 0.4], 0.035, 0.03, STEEL, { sides: 4 });
    b.disc(sx * 0.46, 0.1, sz * 0.4, 0.27, 0.27, 0xb8d8e8, { sides: 14, glow: 0.24 });
    b.lamp(sx * 0.46, 0.05, sz * 0.4, sx > 0 ? GREEN : RED, { size: 0.6, strength: 0.8 });
  }
  const n = 10;
  const at = (i: number, r: number, y: number): Point3 => [Math.sin((i / n) * TAU) * r, y, Math.cos((i / n) * TAU) * r];
  for (let i = 0; i < n; i++)
    b.glass(at(i, 0.9, -2.6), at(i + 1, 0.9, -2.6), at(i + 1, 0.1, -0.1), at(i, 0.1, -0.1), light, [0, 0, 0.24, 0.24]);
}

/** Tracks as laid on a board: straight runs joined by turns of 45 degrees. */
function track(points: readonly Point2[]): Point2[] {
  const out: Point2[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = out[out.length - 1];
    const [bx, bz] = points[i];
    const [dx, dz] = [bx - ax, bz - az];
    const run = Math.min(Math.abs(dx), Math.abs(dz));
    // First the longer way straight, then the rest on the slant.
    if (run > 0.01 && Math.abs(Math.abs(dx) - Math.abs(dz)) > 0.01) {
      if (Math.abs(dx) > Math.abs(dz)) out.push([bx - Math.sign(dx) * run, az]);
      else out.push([ax, bz - Math.sign(dz) * run]);
    }
    out.push([bx, bz]);
  }
  return out;
}

const BUSES: readonly (readonly Point2[])[] = [
  [
    [-19, -8],
    [-23, -14],
    [-30, -16],
    [-44, -28],
    [-70, -28],
  ],
  [
    [-19, -5],
    [-17, 0],
    [-18, 6],
    [-24, 12],
    [-24, 30],
    [-34, 44],
  ],
  [
    [-16.6, -9],
    [-10, -17],
    [4, -17],
    [12, -21],
    [21, -17],
  ],
  [
    [20, -13],
    [27, -11],
    [40, -20],
    [64, -20],
  ],
  [
    [19.4, -7],
    [17, -1],
    [17, 8],
    [22, 14],
    [22, 34],
    [36, 52],
  ],
  [
    [-16, 9],
    [-6, 17],
    [8, 17],
    [17, 11],
  ],
];

export const LABORATORIO: Land = {
  look: {
    depth: 9,
    around: [21, 17],
    veil: 0.08,
    key: [0xe4eeff, 0.5],
    sky: [0x7aa4e8, 0.5],
    bounce: [0x1c6a78, 0.42],
    back: [0xff5ad8, 0.24],
    haze: [34, 104],
    window: [0x7ae8ff, 1.1],
    lit: 0.6,
    lampGain: 1.8,
  },
  build(b) {
    const { rng } = b;
    const taken = new Plots();
    const keep = (x: number, z: number, r: number): void => {
      for (let a = 0; a < TAU; a += 0.6)
        for (const k of [0, 0.5, 1]) taken.add(x + Math.sin(a) * r * k, z + Math.cos(a) * r * k, 0.5);
    };

    // The great buses, with a pulse running along each.
    BUSES.forEach((bus, i) => {
      const line = track(bus);
      const color = i % 2 ? PINK : CYAN;
      for (const o of [-0.42, 0, 0.42]) {
        const side = line.map(([x, z]): Point2 => [x + o, z + o * 0.6]);
        b.road(side, 0.2, 0x2c8a96, { soft: 0.03, lift: 0.03 });
        if (o === 0) b.road(side, 0.1, color, { soft: 0.16, add: true, alpha: 0.5, lift: 0.05 });
      }
      for (const [x, z] of [line[0], line[line.length - 1]]) {
        b.blot(x, z, 0.4, 0.4, GOLD, 1, { core: 0.9, sides: 16, lift: 0.05 });
        b.blot(x, z, 0.17, 0.17, 0x04080c, 1, { core: 0.86, sides: 12, lift: 0.07 });
      }
      for (const start of [0, 0.5]) {
        ride(b, line, { speed: 6.5, start: start + i * 0.13 }, () => {
          b.ball(0, 0.12, 0, 0.34, 0.09, 0.13, 0xffffff, { around: 7, stacks: 4, glow: 1 });
          b.lamp(0, 0.16, 0, color, { size: 2, strength: 0.95 });
          b.blot(-0.7, 0, 1.5, 0.3, color, 0.7, { add: true, sides: 12, lift: 0.08 });
        });
      }
    });

    // Left: the processor with its fan, the timer, coils and capacitors.
    processor(b, -20.2, -7.4, 0, 5.4);
    keep(-20.2, -7.4, 4.2);
    fan(b, -24.6, -14, 4.2, PINK, 5);
    keep(-24.6, -14, 3);
    chip(b, -18.2, -13.6, 0, 3.4, 2, { led: GREEN });
    keep(-18.2, -13.6, 2);
    display(b, -18.1, -1.2, 0.05, '02:07', RED);
    keep(-18.1, -1.2, 2.8);
    coil(b, -17.2, 6.4, 1);
    keep(-17.2, 6.4, 1.4);
    for (const [x, z, r, h, c] of [
      [-20.6, 2.2, 0.62, 1.5, 0x2a4a9a],
      [-19, 2.6, 0.5, 1.2, 0x2a4a9a],
      [-17.4, 2.3, 0.5, 1.2, 0x7a3a8a],
      [-20.2, 4, 0.46, 1, 0x2a8a8a],
      [-18.7, 4.3, 0.42, 0.9, 0x2a8a8a],
    ] as const) {
      capacitor(b, x, z, r, h, c);
      keep(x, z, r + 0.2);
    }
    LEDS.forEach((color, i) => {
      led(b, -19.8 + i * 0.86, 8.7, color, 0.32);
      keep(-19.8 + i * 0.86, 8.7, 0.5);
    });
    for (const [x, z, yaw] of [
      [-16.9, -4.2, 1.57],
      [-16.4, -6.4, 1.57],
      [-22.6, 0.8, 0.5],
    ] as const) {
      resistor(b, x, z, yaw, 0.9);
      keep(x, z, 1);
    }

    // Right: the memory, the second chip, the iron at work, more lights.
    memory(b, 22.4, -13.6, 0.1, 4);
    keep(22.4, -13.6, 3.6);
    chip(b, 19.4, -7.6, 0, 3, 3, { four: true, h: 0.5, led: AMBER });
    keep(19.4, -7.6, 2.5);
    fan(b, 23.8, -6.2, 3.4, CYAN, -6);
    keep(23.8, -6.2, 2.4);
    solderingIron(b, [17.6, 0.6], 1.78);
    for (let t = 0; t < 14; t += 0.8) keep(17.6 + t, 0.6 - t * 0.2, 0.9);
    heatSink(b, 18.8, 4.6, 0, 2.6, 1.7, 0.9);
    keep(18.8, 4.6, 1.7);
    for (const [x, z, r, h, c] of [
      [17, 7, 0.52, 1.2, 0x2a4a9a],
      [18.4, 7.2, 0.52, 1.2, 0x2a4a9a],
      [19.8, 7, 0.44, 1, 0x7a3a8a],
    ] as const) {
      capacitor(b, x, z, r, h, c);
      keep(x, z, r + 0.2);
    }
    LEDS.forEach((color, i) => {
      led(b, 17 + i * 0.86, -3.6, color, 0.3);
      keep(17 + i * 0.86, -3.6, 0.5);
    });
    for (const [x, z, yaw] of [
      [17, -11, 0],
      [17.2, -12.2, 0],
      [21.4, 2.6, -0.4],
    ] as const) {
      resistor(b, x, z, yaw, 0.9);
      keep(x, z, 1);
    }

    // Cables that leave for other boards.
    const arch = (points: readonly Point2[], top: number): Point3[] => {
      const way = curve(points, 1.1);
      return way.map(([x, z], i): Point3 => [x, 0.5 + top * Math.sin((i / (way.length - 1)) * Math.PI) ** 0.7, z]);
    };
    const RAINBOW = [0xc84a4a, 0xe08a3a, 0xe0c83a, 0x4ab86a, 0x3a8ad0, 0x7a5ac8, 0xa8b0bc, 0x3a4252] as const;
    ribbon(
      b,
      arch(
        [
          [-26, 3],
          [-34, 2],
          [-46, -6],
          [-70, -4],
          [-100, -12],
        ],
        3,
      ),
      2.4,
      RAINBOW,
    );
    ribbon(
      b,
      arch(
        [
          [14, -26],
          [18, -36],
          [14, -52],
          [22, -76],
          [20, -100],
        ],
        3.6,
      ),
      2.6,
      RAINBOW,
    );
    ribbon(
      b,
      arch(
        [
          [-9, 24],
          [-12, 36],
          [-6, 54],
          [-14, 80],
          [-10, 102],
        ],
        3.4,
      ),
      2.6,
      [0x3a4252, 0x4a546a, 0x3a4252, 0x4a546a, 0xc84a4a],
    );
    keep(-30, 2.4, 5);

    // Robots on their rounds, drones overhead.
    const round = curve(
      [
        [-16.6, -16],
        [-22, -17.6],
        [-28.6, -10],
        [-26, -2],
        [-21.8, 6],
        [-16, 11],
        [-15.4, 4],
        [-15.2, -8],
      ],
      0.8,
      true,
    );
    ride(b, round, { speed: 1, start: 0.1 }, () => robot(b, 0xff8a2a));
    ride(b, round, { speed: 1, start: 0.6 }, () => robot(b, INK));
    const patrol = curve(
      [
        [16, -15],
        [15.6, -4],
        [15.4, 6],
        [16.6, 12],
        [23, 10],
        [27, 2],
        [28, -9],
        [24, -19],
      ],
      0.8,
      true,
    );
    ride(b, patrol, { speed: 1.1, start: 0.3 }, () => robot(b, 0xffc531));
    for (const [i, [cx, cz, rx, rz]] of (
      [
        [-19.5, -3, 3, 8],
        [20, -2, 2.6, 8],
      ] as const
    ).entries()) {
      b.rig(
        (m, t) => {
          const s = t * 0.3 + i * 2.4;
          m.makeRotationY(s + Math.PI / 2).setPosition(
            cx + Math.sin(s) * rx,
            4.4 + Math.sin(t * 1.3 + i) * 0.2,
            cz + Math.cos(s) * rz,
          );
        },
        () => drone(b, i ? PINK : CYAN),
      );
    }

    // The rest of the board, out to the haze.
    scatter(b, { from: 13, to: 52, step: 2.9 }, (x, z) => {
      const turn = rng.next() < 0.5 ? 0 : Math.PI / 2;
      const pick = rng.next();
      if (pick < 0.2) {
        const [w, d] = [rng.range(1.6, 3.2), rng.range(1.1, 1.8)];
        if (taken.claim(x, z, w * 0.62))
          chip(b, x, z, turn, w, d, { four: pick < 0.05, led: rng.next() < 0.5 ? rng.pick(LEDS) : undefined });
      } else if (pick < 0.4) {
        const r = rng.range(0.3, 0.6);
        if (taken.claim(x, z, r + 0.3))
          capacitor(b, x, z, r, r * rng.range(1.8, 2.6), pickTone(rng, [0x2a4a9a, 0x7a3a8a, 0x2a8a8a, 0x3a4252]));
      } else if (pick < 0.6) {
        if (taken.claim(x, z, 1)) resistor(b, x, z, turn, rng.range(0.6, 0.9));
      } else if (pick < 0.72) {
        if (taken.claim(x, z, 0.5))
          led(b, x, z, rng.pick(LEDS), rng.range(0.24, 0.36), rng.next() < 0.5 ? GLOW.blink : GLOW.halo);
      } else if (pick < 0.77) {
        if (taken.claim(x, z, 1.4)) coil(b, x, z, rng.range(0.7, 1));
      } else if (pick < 0.83) {
        if (taken.claim(x, z, 1.7)) heatSink(b, x, z, turn, 2.4, 1.8, 0.8);
      }
    });
    scatter(b, { from: 52, to: 96, step: 7.5 }, (x, z) => {
      const pick = rng.next();
      if (pick < 0.5)
        chip(b, x, z, pick < 0.25 ? 0 : Math.PI / 2, rng.range(3, 5.6), rng.range(2.2, 3.6), {
          h: 0.9,
          led: rng.pick(LEDS),
        });
      else if (pick < 0.75)
        capacitor(b, x, z, rng.range(0.9, 1.5), rng.range(2, 3.6), rng.pick([0x2a4a9a, 0x7a3a8a, 0x2a8a8a]));
      else led(b, x, z, rng.pick(LEDS), 0.7);
    });
  },
};
