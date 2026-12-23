/** Tetti al Tramonto: the old city seen from its highest terrace, roof after roof down to the lit streets. */
import { TAU } from '../../../core/math';
import { GLOW, PAT, pickTone, tone, type LandBuilder } from '../builder';
import { garland, sheet } from '../props';
import type { Land } from '../types';

const LAMP = 0xffb060;
const WALLS = [0xd99a80, 0xe0b48e, 0xc98a90, 0xb99ac0, 0xe6c8a4, 0xc4a0a0] as const;
const ROOFS = [0x9a5048, 0xa65c4a, 0x8a4652, 0x74485e, 0xb06a50] as const;
const TERRACE = [0xb09aa4, 0xa88c98, 0xc0a8a4] as const;
const CLOTH = [0xf2f0ff, 0xe8707a, 0x7aa8e0, 0xf0d080, 0x8ad0a8] as const;
const BLOCK_X = 14.5;
const BLOCK_Z = 13;
const STREET = 3.4;

/** A terrace: parapet, and whatever its owner put there. */
function terrace(b: LandBuilder, w: number, d: number, y: number, far: boolean): void {
  const { rng } = b;
  const color = pickTone(rng, TERRACE);
  const rim = tone(color, 1.16);
  b.box(0, y, 0, w, 0.06, d, color, { topPat: PAT.cobbles });
  for (const s of [-1, 1]) {
    b.box((s * w) / 2, y, 0, 0.18, 0.42, d + 0.18, rim);
    b.box(0, y, (s * d) / 2, w + 0.18, 0.42, 0.18, rim);
  }
  if (far) return;
  const top = y + 0.06;
  const kind = rng.next();
  // The stair head, with its door and lamp.
  const sx = -w * 0.28;
  const sz = -d * 0.26;
  b.box(sx, top, sz, 1.1, 1.05, 1, tone(color, 1.08));
  b.box(sx, top + 1.05, sz, 1.25, 0.09, 1.15, rim);
  b.box(sx, top, sz + 0.51, 0.42, 0.76, 0.05, 0x5a3a3a);
  b.box(sx + 0.36, top + 0.74, sz + 0.55, 0.1, 0.12, 0.08, LAMP, { glow: 1 });
  b.lamp(sx + 0.36, top + 0.8, sz + 0.7, LAMP, { size: 1.6, strength: 0.6, reach: 2.6 });
  if (kind < 0.3) {
    // Washing on the line.
    const n = 5;
    for (const z of [d * 0.08, d * 0.3]) {
      b.tube([-w * 0.38, top, z], [-w * 0.38, top + 0.95, z], 0.035, 0.035, 0x6a5058, { sides: 4 });
      b.tube([w * 0.38, top, z], [w * 0.38, top + 0.95, z], 0.035, 0.035, 0x6a5058, { sides: 4 });
      b.tube([-w * 0.38, top + 0.92, z], [w * 0.38, top + 0.92, z], 0.012, 0.012, 0xf0e8f0, { sides: 3 });
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1) - 0.5) * w * 0.62;
        const [cw, ch] = [rng.range(0.16, 0.3), rng.range(0.34, 0.6)];
        const lean = rng.signed() * 0.12;
        sheet(
          b,
          [x - cw, top + 0.92 - ch, z + lean],
          [x + cw, top + 0.92 - ch, z + lean],
          [x + cw, top + 0.92, z],
          [x - cw, top + 0.92, z],
          rng.pick(CLOTH),
        );
      }
    }
  } else if (kind < 0.56) {
    // A roof garden with a table under the lights.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      const [px, pz] = [Math.sin(a) * w * 0.4, Math.cos(a) * d * 0.4];
      b.box(px, top, pz, 0.42, 0.26, 0.3, 0xa85a40);
      b.ball(px, top + 0.36, pz, 0.26, 0.24, 0.24, rng.pick([0x5a8a4e, 0x6f9a50, 0xd06a8a]), {
        around: 6,
        stacks: 3,
        pat: PAT.leaves,
      });
    }
    b.cyl(w * 0.1, top, d * 0.12, 0.05, 0.05, 0.42, 0x5a4048, { sides: 4 });
    b.cyl(w * 0.1, top + 0.42, d * 0.12, 0.42, 0.42, 0.05, 0xf0e0d0, { sides: 10 });
    for (const [dx, dz] of [
      [0.6, 0],
      [-0.6, 0.1],
      [0, 0.6],
    ] as const)
      b.cyl(w * 0.1 + dx, top, d * 0.12 + dz, 0.16, 0.16, 0.28, 0x7a4a50, { sides: 6 });
    const p = [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ] as const;
    for (const [px, pz] of p) b.tube([px, top, pz], [px, top + 1.5, pz], 0.035, 0.035, 0x5a4048, { sides: 4 });
    garland(b, [p[0][0], top + 1.45, p[0][1]], [p[2][0], top + 1.45, p[2][1]], 0.4, [LAMP, 0xffd890], 0.7);
    garland(b, [p[1][0], top + 1.45, p[1][1]], [p[3][0], top + 1.45, p[3][1]], 0.4, [LAMP, 0xffd890], 0.7);
    b.lamp(0, top + 1, 0, LAMP, { size: 3, strength: 0.32, reach: 3.4 });
  } else if (kind < 0.8) {
    // A water tank on its legs.
    const [tx, tz] = [w * 0.18, d * 0.1];
    for (const [lx, lz] of [
      [-0.42, -0.42],
      [0.42, -0.42],
      [-0.42, 0.42],
      [0.42, 0.42],
    ] as const)
      b.tube([tx + lx * 1.15, top, tz + lz * 1.15], [tx + lx, top + 0.85, tz + lz], 0.05, 0.05, 0x5a4048, { sides: 4 });
    b.cyl(tx, top + 0.85, tz, 0.74, 0.7, 1.15, 0xa07058, { sides: 10, pat: PAT.planks });
    b.cyl(tx, top + 2, tz, 0.84, 0, 0.52, 0x6a4a58, { sides: 10 });
    b.box(-w * 0.1, top, d * 0.3, 0.7, 0.42, 0.5, 0xc4bcc8, { pat: PAT.panels });
  } else {
    // A skylight with the light on, aerials.
    b.box(w * 0.14, top, 0, 1.7, 0.24, 1.2, rim);
    b.gable(w * 0.14, top + 0.24, 0, 1.6, 1.1, 0.42, 0xffd08a, { over: 0, pat: PAT.panels, wall: 0xffd08a });
    b.lamp(w * 0.14, top + 0.7, 0, LAMP, { size: 3.2, strength: 0.5, reach: 2.8 });
    b.tube([-w * 0.1, top, d * 0.3], [-w * 0.1, top + 1.5, d * 0.3], 0.03, 0.02, 0x4a3a48, { sides: 3 });
    for (let i = 0; i < 4; i++)
      b.tube(
        [-w * 0.1 - 0.4 + i * 0.05, top + 1.45 - i * 0.2, d * 0.3],
        [-w * 0.1 + 0.4 - i * 0.05, top + 1.45 - i * 0.2, d * 0.3],
        0.018,
        0.018,
        0x4a3a48,
        { sides: 3 },
      );
  }
}

/** One house of a block: walls full of windows, then a roof of tiles, a mansard or a terrace. */
function building(b: LandBuilder, x: number, z: number, w: number, d: number, h: number, far: boolean): void {
  const { rng } = b;
  const wall = pickTone(rng, WALLS);
  b.inFrame(x, 0, z, 0, () => {
    b.box(0, 0, 0, w, h, d, wall, { pat: PAT.shutters, glow: rng.next(), ao: 0.5, cell: [0.72, 0.98] });
    b.box(0, h - 0.1, 0, w + 0.26, 0.2, d + 0.26, tone(wall, 1.12));
    b.box(0, 0, 0, w + 0.1, 0.9, d + 0.1, tone(wall, 0.6), { pat: PAT.bricks, ao: 0.6 });
    if (!far) {
      // Balconies and a shop with its light on the street.
      for (let i = 0; i < 3; i++) {
        const fx = (rng.int(3) - 1) * w * 0.28;
        const fy = h * rng.range(0.4, 0.85);
        b.box(fx, fy, d / 2 + 0.22, 1, 0.07, 0.46, tone(wall, 1.1));
        b.box(fx, fy + 0.07, d / 2 + 0.43, 1, 0.36, 0.04, 0x4a3a4a);
        if (rng.next() < 0.6)
          b.ball(fx, fy + 0.4, d / 2 + 0.34, 0.4, 0.16, 0.14, rng.pick([0xd05a70, 0x6a9a58, 0xe8a050]), {
            around: 6,
            stacks: 3,
            pat: PAT.leaves,
          });
      }
    }
    const kind = rng.next();
    const y = h + 0.1;
    if (kind < 0.42) {
      const along = w >= d;
      b.inFrame(0, y, 0, along ? 0 : Math.PI / 2, () => {
        const [rw, rd] = along ? [w, d] : [d, w];
        const rise = rd * rng.range(0.3, 0.42);
        const roof = pickTone(rng, ROOFS);
        b.gable(0, 0, 0, rw, rd, rise, roof, { wall: tone(wall, 0.95), over: 0.24 });
        b.box(0, rise - 0.05, 0, rw + 0.5, 0.12, 0.2, tone(roof, 1.2));
        if (far) return;
        for (let i = 0; i < 2; i++) {
          const cx = (i === 0 ? -1 : 1) * rw * rng.range(0.16, 0.36);
          const cz = (rng.next() < 0.5 ? -1 : 1) * rd * 0.2;
          b.box(cx, rise * 0.42, cz, 0.46, rise * 0.7 + 0.5, 0.4, 0x8a5450, { pat: PAT.bricks, ao: 0.9 });
          b.box(cx, rise * 1.12 + 0.5, cz, 0.6, 0.1, 0.52, 0xb0807a);
          for (const s of [-0.12, 0.12]) b.cyl(cx + s, rise * 1.12 + 0.6, cz, 0.08, 0.07, 0.22, 0x7a4038, { sides: 5 });
          if (rng.next() < 0.34) b.smoke(cx, rise * 1.12 + 0.9, cz, 0xb8a4c4, { size: 1.5, rise: 4, strength: 0.34 });
        }
        // Dormers and roof windows with the light on.
        for (let i = 0; i < 3; i++) {
          const dx = (i - 1) * rw * 0.28;
          if (rng.next() < 0.3) continue;
          b.inFrame(dx, rise * 0.22, rd * 0.27, Math.PI / 2, () => {
            b.box(0, 0, 0, rd * 0.3, 0.72, 0.8, wall, { pat: PAT.windows, glow: rng.next(), cell: [0.8, 0.72] });
            b.gable(0, 0.72, 0, rd * 0.3, 0.8, 0.36, roof, { over: 0.1, wall });
          });
        }
      });
    } else if (kind < 0.6) {
      // Mansard: a steep slate skirt with windows, a flat top.
      const slate = pickTone(rng, [0x5a4c74, 0x64527a, 0x4e4a70]);
      b.frustum(0, y, 0, w + 0.1, d + 0.1, w - 1.4, d - 1.4, 1.5, slate, {
        pat: PAT.tiles,
        top: tone(slate, 1.2),
        topPat: PAT.panels,
      });
      const n = Math.max(2, Math.round(w / 1.7));
      for (let i = 0; i < n; i++) {
        const dx = ((i + 0.5) / n - 0.5) * (w - 1.2);
        for (const s of [-1, 1]) {
          b.box(dx, y + 0.25, s * (d / 2 - 0.36), 0.6, 0.85, 0.5, wall, {
            pat: PAT.windows,
            glow: rng.next(),
            cell: [0.6, 0.85],
          });
          b.box(dx, y + 1.1, s * (d / 2 - 0.36), 0.74, 0.1, 0.62, tone(slate, 1.3));
        }
      }
      b.inFrame(0, 1.5 + y, 0, 0, () => b.box(w * 0.2, 0, 0, 0.5, 0.9, 0.4, 0x8a5450, { pat: PAT.bricks }));
    } else terrace(b, w, d, y, far);
  });
}

/** The clock tower over the roofs. */
function clockTower(b: LandBuilder, x: number, z: number): void {
  b.inFrame(x, 0, z, 0.06, () => {
    b.box(0, 0, 0, 3.4, 13.4, 3.4, 0xd8b090, { pat: PAT.bricks, ao: 0.5 });
    for (const y of [5, 9.4, 13.3]) b.box(0, y, 0, 3.8, 0.24, 3.8, 0xf0d8b8);
    for (let k = 0; k < 4; k++) {
      b.inFrame(0, 0, 0, (k * Math.PI) / 2, () => {
        b.inFrame(
          0,
          11.3,
          1.72,
          0,
          () => {
            b.cyl(0, 0, 0, 1.18, 1.18, 0.08, 0x5a3a48, { sides: 20 });
            b.cyl(0, 0.05, 0, 1.02, 1.02, 0.07, 0xfff0c4, { sides: 20, glow: 0.9 });
            for (let i = 0; i < 12; i++) {
              const a = (i / 12) * TAU;
              b.box(Math.sin(a) * 0.86, 0.12, Math.cos(a) * 0.86, 0.09, 0.02, 0.09, 0x4a2a38);
            }
            b.box(0.2, 0.13, -0.18, 0.09, 0.02, 0.62, 0x4a2a38);
            b.box(0.22, 0.14, 0.14, 0.62, 0.02, 0.08, 0x4a2a38);
          },
          1,
          Math.PI / 2,
        );
        b.box(0, 6.2, 1.72, 0.7, 1.7, 0.06, 0xffc26a, { glow: 0.8 });
      });
    }
    for (const [px, pz] of [
      [-1.4, -1.4],
      [1.4, -1.4],
      [-1.4, 1.4],
      [1.4, 1.4],
    ] as const)
      b.box(px, 13.5, pz, 0.5, 1.8, 0.5, 0xd8b090);
    b.cyl(0, 13.9, 0, 0.7, 0.4, 0.9, 0xc89048, { sides: 9, glow: 0.2 });
    b.box(0, 15.3, 0, 3.8, 0.24, 3.8, 0xf0d8b8);
    b.frustum(0, 15.5, 0, 3.6, 3.6, 0.5, 0.5, 2.6, 0x6a5088, { pat: PAT.tiles });
    b.frustum(0, 18.1, 0, 0.5, 0.5, 0, 0, 0.9, 0xffd890);
    b.lamp(0, 11.3, 2.2, 0xffe0a0, { size: 5, strength: 0.55, reach: 6 });
    b.lamp(0, 14.4, 0, LAMP, { size: 5, strength: 0.5, reach: 5 });
  });
}

/** A domed church among the houses. */
function domeChurch(b: LandBuilder, x: number, z: number): void {
  b.inFrame(x, 0, z, -0.05, () => {
    const wall = 0xe6cab0;
    b.box(0, 0, 0, 7.6, 7.4, 6.2, wall, { pat: PAT.windows, glow: 0.4, cell: [1.5, 2.3], ao: 0.5 });
    b.box(0, 7.3, 0, 8, 0.26, 6.6, tone(wall, 1.1));
    b.gable(0, 7.5, 0, 7.6, 6.2, 1.5, 0x9a5048, { wall, over: 0.2 });
    b.cyl(0, 7.6, 0, 2.5, 2.4, 2.4, wall, { sides: 16, pat: PAT.windows, glow: 0.7, cell: [0.98, 2.4] });
    b.cyl(0, 10, 0, 2.65, 2.65, 0.2, tone(wall, 1.12), { sides: 16 });
    b.ball(0, 10.15, 0, 2.5, 2.5, 2.5, 0x6fa39a, { half: true, around: 16, stacks: 6, pat: PAT.panels });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      let last: [number, number, number] = [Math.sin(a) * 2.54, 10.15, Math.cos(a) * 2.54];
      for (let k = 1; k <= 5; k++) {
        const t = (k / 5) * 1.42;
        const next: [number, number, number] = [
          Math.sin(a) * Math.cos(t) * 2.54,
          10.15 + Math.sin(t) * 2.54,
          Math.cos(a) * Math.cos(t) * 2.54,
        ];
        b.tube(last, next, 0.07, 0.07, 0xa8d0c4, { sides: 3 });
        last = next;
      }
    }
    b.cyl(0, 12.5, 0, 0.55, 0.5, 0.9, wall, { sides: 8 });
    b.cyl(0, 12.7, 0, 0.58, 0.55, 0.5, 0xffd08a, { sides: 8, glow: 0.9 });
    b.cyl(0, 13.4, 0, 0.66, 0, 0.7, 0x6fa39a, { sides: 8 });
    b.box(0, 14.1, 0, 0.06, 0.6, 0.06, 0xffe0a0);
    b.box(0, 14.4, 0, 0.3, 0.07, 0.06, 0xffe0a0);
    b.lamp(0, 12.9, 0, LAMP, { size: 4.6, strength: 0.6, reach: 4 });
  });
}

/** Cars that go up and down the streets, their lights on. */
function traffic(b: LandBuilder): void {
  const tints = [0xd85a5a, 0xf0d070, 0x6a9ad8, 0xe8e0f0, 0x8ac0a0, 0xc07ad0];
  const lanes: [boolean, number, number, number][] = [
    [true, -1.5, 1, 3.4],
    [true, 1.5, -1, 2.9],
    [false, -1.5, 1, 3.1],
    [false, 0.5, -1, 3.6],
    [true, -2.5, -1, 3.0],
    [false, -0.5, 1, 2.7],
    [true, 0.5, 1, 3.3],
    [false, 1.5, -1, 3.2],
    [true, 2.5, -1, 2.6],
    [false, -2.5, -1, 3.5],
  ];
  lanes.forEach(([alongZ, line, way, speed], i) => {
    const across = line * (alongZ ? BLOCK_X : BLOCK_Z) + way * 0.72 * (alongZ ? 1 : -1);
    const span = 116;
    const yaw = alongZ ? (way > 0 ? 0 : Math.PI) : way > 0 ? Math.PI / 2 : -Math.PI / 2;
    b.rig(
      (m, t) => {
        const s = way * ((((t * speed + i * 37.3) % span) + span) % span) - (way * span) / 2;
        m.makeRotationY(yaw).setPosition(alongZ ? across : s, 0, alongZ ? s : across);
      },
      () => {
        const tint = tints[i % tints.length];
        b.blot(0, 0, 0.7, 1.15, 0x05030c, 0.5, { core: 0.7, sides: 10 });
        b.box(0, 0.16, 0, 0.86, 0.36, 1.8, tint, { ao: 0.8 });
        b.frustum(0, 0.52, -0.08, 0.8, 1.06, 0.62, 0.72, 0.34, 0x2a2440, { top: tone(tint, 1.1) });
        for (const s of [-0.28, 0.28]) {
          b.box(s, 0.28, 0.9, 0.16, 0.12, 0.05, 0xfff2cc, { glow: 1 });
          b.box(s, 0.28, -0.91, 0.14, 0.1, 0.05, 0xff3a3a, { glow: 1 });
          b.lamp(s, 0.34, 1, 0xfff0c8, { size: 1.1, strength: 0.7 });
          b.lamp(s, 0.34, -1, 0xff4a3a, { size: 0.8, strength: 0.6 });
        }
        b.blot(0, 2.7, 0.9, 2, 0xffe2a8, 0.32, { add: true, sides: 12, lift: 0.06 });
      },
    );
  });
}

export const TETTI: Land = {
  look: {
    depth: 20.5,
    around: [15, 13],
    veil: 0.17,
    key: [0xffc8a0, 0.52],
    sky: [0x9684dc, 0.52],
    bounce: [0x8a4a60, 0.5],
    back: [0xff8a50, 0.55],
    haze: [30, 112],
    window: [0xffb458, 1.2],
    lit: 0.56,
    shutter: 0x5a6a88,
    lampGain: 1.8,
  },
  build(b) {
    const { rng } = b;
    const reach = 82;
    // Streets: a lighter pavement, the carriageway, lamps on both sides.
    for (let i = -6; i <= 5; i++) {
      const x = (i + 0.5) * BLOCK_X;
      const z = (i + 0.5) * BLOCK_Z;
      for (const [line, wide] of [
        [
          [
            [x, -reach],
            [x, reach],
          ],
          STREET,
        ],
        [
          [
            [-reach, z],
            [reach, z],
          ],
          STREET,
        ],
      ] as const) {
        const [[ax, az], [bx, bz]] = line as unknown as [[number, number], [number, number]];
        const n = 40;
        const points = Array.from(
          { length: n + 1 },
          (_, k) => [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n] as const,
        );
        b.road(points, wide - 0.4, 0x9a8494, { soft: 0.1, lift: 0.03, pat: PAT.cobbles });
        b.road(points, wide - 1.3, 0x54465e, { soft: 0.05, lift: 0.05, pat: PAT.cobbles });
      }
    }
    for (let j = -4; j <= 4; j++) {
      for (let i = -4; i <= 4; i++) {
        const cx = i * BLOCK_X;
        const cz = j * BLOCK_Z;
        const dist = Math.hypot(cx, cz);
        if ((i === 0 && j === 0) || dist > 66) continue;
        const far = dist > 38;
        // Lamps at the corners of the block.
        for (const [sx, sz] of [
          [1, 1],
          [-1, 1],
          [1, 0],
          [0, 1],
        ] as const) {
          const lx = cx + sx * (BLOCK_X / 2 - STREET / 2 + 0.3);
          const lz = cz + sz * (BLOCK_Z / 2 - STREET / 2 + 0.3);
          b.cyl(lx, 0, lz, 0.06, 0.05, 2.2, 0x3a3044, { sides: 4 });
          b.ball(lx, 2.3, lz, 0.2, 0.2, 0.2, LAMP, { around: 6, stacks: 4, glow: 1 });
          b.lamp(lx, 2.3, lz, LAMP, { size: 2.4, strength: 0.7, reach: 5, pool: 3.6 });
        }
        if (i === -1 && j === -1) {
          domeChurch(b, cx - 1.4, cz);
          continue;
        }
        if (i === 2 && j === -1) clockTower(b, cx - 3.4, cz + 1.6);
        // Two rows of houses, back to back round a courtyard or side by side.
        const [w, d] = [BLOCK_X - STREET, BLOCK_Z - STREET];
        const base = rng.range(8, 11);
        for (const row of [-1, 1]) {
          let x = -w / 2;
          while (x < w / 2 - 2) {
            const bw = Math.min(rng.range(3.2, 5.2), w / 2 - x);
            const wide = w / 2 - x - bw < 2.4 ? w / 2 - x : bw;
            const bd = d / 2 - rng.range(0, 0.5);
            const px = cx + x + wide / 2;
            const tower = i === 2 && j === -1 && Math.abs(px - (cx - 3.4)) < 2.6 && row > 0;
            if (!tower)
              building(
                b,
                px,
                cz + row * (d / 2 - bd / 2),
                wide - 0.06,
                bd,
                base + rng.range(-2, 2.6) - (Math.abs(i) < 2 && j > 0 ? 1 : 0),
                far,
              );
            x += wide;
          }
        }
      }
    }
    traffic(b);
    // Lines of bulbs across the streets on this side of the city.
    for (const [x, z] of [
      [-1.5 * BLOCK_X, -5],
      [1.5 * BLOCK_X, 3],
      [-1.5 * BLOCK_X, 9],
      [1.5 * BLOCK_X, -16],
    ] as const) {
      garland(b, [x - STREET / 2, 7, z], [x + STREET / 2, 7.3, z + 0.6], 0.5, [LAMP, 0xff8a6a, 0xffd890], 0.5);
    }
    // Aircraft warning lights on the tallest aerials.
    for (const [x, y, z] of [
      [25.6, 19.2, -11.4],
      [-15.9, 14.9, -13],
    ] as const)
      b.lamp(x, y, z, 0xff4a3a, { size: 1.2, strength: 0.8, kind: GLOW.blink });
  },
};
