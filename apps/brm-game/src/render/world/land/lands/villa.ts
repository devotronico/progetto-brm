/** Villa Stregata: the moonlit hedge maze behind the haunted house, with a courtyard lost in it here and there. */
import { TAU } from '../../../core/math';
import { PAT, blend, noise2, tone, type LandBuilder, type Point3 } from '../builder';
import { cypress, deadTree, fence, flock, lampPost, scatter, statue, tree } from '../props';
import type { Land } from '../types';

const HEDGE = 0x35604f;
const HEDGE_TOP = 0x558068;
const MARBLE = 0xcfc8dc;
const IRON = 0x2e2a44;
const COLD = 0xa8b4ff;
const WARM = 0xffb870;
const CELL = 2.5;
const SIZE = 38;
const HALF = (SIZE * CELL) / 2;

/** Rooms cut out of the maze: centre and half sizes. */
const ROOMS = [
  { x: -22.5, z: -7.5, w: 5.2, d: 5.2 },
  { x: 22.5, z: -9.5, w: 5.2, d: 5.2 },
  { x: 22.5, z: 5.5, w: 4.2, d: 3.2 },
  { x: -22.5, z: 6.5, w: 4, d: 3 },
  { x: -4, z: -27, w: 6, d: 3 },
] as const;

const inRoom = (x: number, z: number, margin = 0): boolean =>
  ROOMS.some((r) => Math.abs(x - r.x) < r.w + margin && Math.abs(z - r.z) < r.d + margin);

/** A maze with a single way between any two cells, dug at random; walls are merged into long hedges. */
function maze(b: LandBuilder): void {
  const { rng } = b;
  const n = SIZE;
  const right = new Uint8Array(n * n).fill(1);
  const down = new Uint8Array(n * n).fill(1);
  const seen = new Uint8Array(n * n);
  const stack = [0];
  seen[0] = 1;
  while (stack.length > 0) {
    const c = stack[stack.length - 1];
    const [i, j] = [c % n, Math.floor(c / n)];
    const open = (
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const
    ).filter(([di, dj]) => i + di >= 0 && j + dj >= 0 && i + di < n && j + dj < n && !seen[(j + dj) * n + i + di]);
    if (open.length === 0) {
      stack.pop();
      continue;
    }
    const [di, dj] = rng.pick(open);
    const next = (j + dj) * n + i + di;
    if (di !== 0) right[Math.min(c, next)] = 0;
    else down[Math.min(c, next)] = 0;
    seen[next] = 1;
    stack.push(next);
  }
  const wall = (x: number, z: number, w: number, d: number): void => {
    const h = 1.12 + noise2(x * 0.4, z * 0.4) * 0.12;
    const k = 0.92 + noise2(x * 0.2 + 5, z * 0.2) * 0.2;
    if (Math.hypot(x, z) < 36) b.shadow(x, z, w / 2, d / 2, h, 0, 0.5);
    b.box(x, 0, z, w, h, d, tone(HEDGE, k), { top: tone(HEDGE_TOP, k), pat: PAT.leaves, ao: 0.42 });
  };
  const runs = (along: boolean): void => {
    for (let a = 0; a < n - 1; a++) {
      let from = -1;
      for (let c = 0; c <= n; c++) {
        const [x, z] = along
          ? [(c + 0.5) * CELL - HALF, (a + 1) * CELL - HALF]
          : [(a + 1) * CELL - HALF, (c + 0.5) * CELL - HALF];
        const solid =
          c < n && (along ? down[a * n + c] : right[c * n + a]) === 1 && !inRoom(x, z, 0.3) && Math.hypot(x, z) < HALF;
        if (solid && from < 0) from = c;
        if ((!solid || c - from >= 4) && from >= 0) {
          const length = (c - from) * CELL;
          const mid = ((from + c) / 2) * CELL - HALF;
          if (along) wall(mid, z, length + 0.6, 0.6);
          else wall(x, mid, 0.6, length + 0.6);
          from = solid ? c : -1;
        }
      }
    }
  };
  runs(true);
  runs(false);
}

/** A low clipped border around a room, with gaps in the middle of its sides. */
function border(b: LandBuilder, x: number, z: number, w: number, d: number): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [lx, lz] = [w - 1, d - 1];
      b.shadow(x + sx * (1 + lx / 2), z + sz * d, lx / 2, 0.3, 1.1, 0, 0.5);
      b.box(x + sx * (1 + lx / 2), 0, z + sz * d, lx + 0.3, 1.1, 0.6, HEDGE, {
        top: HEDGE_TOP,
        pat: PAT.leaves,
        ao: 0.42,
      });
      b.shadow(x + sx * w, z + sz * (1 + lz / 2), 0.3, lz / 2, 1.1, 0, 0.5);
      b.box(x + sx * w, 0, z + sz * (1 + lz / 2), 0.6, 1.1, lz + 0.3, HEDGE, {
        top: HEDGE_TOP,
        pat: PAT.leaves,
        ao: 0.42,
      });
      // Balls of box on the corners.
      b.ball(x + sx * w, 1.35, z + sz * d, 0.46, 0.46, 0.46, HEDGE_TOP, { around: 8, stacks: 6, pat: PAT.leaves });
    }
  }
}

function fountainCourt(b: LandBuilder, x: number, z: number): void {
  b.plot(x, z, 9.6, 9.6, 0, 0x8f88a4, { soft: 0.1, pat: PAT.cobbles, lift: 0.04 });
  b.shadow(x, z, 2, 2, 0.6);
  b.cyl(x, 0, z, 2.5, 2.5, 0.14, tone(MARBLE, 0.8), { sides: 8 });
  b.cyl(x, 0.12, z, 2.1, 2.05, 0.5, MARBLE, { sides: 8, flat: true, cap: false });
  b.disc(x, 0.5, z, 1.92, 1.92, 0x4a6ac0, { sides: 8, pat: PAT.water });
  b.cyl(x, 0.3, z, 0.34, 0.24, 1, MARBLE, { sides: 8 });
  b.cyl(x, 1.25, z, 0.22, 0.95, 0.26, tone(MARBLE, 1.06), { sides: 12, cap: false });
  b.disc(x, 1.5, z, 0.88, 0.88, 0x6a8ae0, { sides: 12, pat: PAT.water });
  b.inFrame(x, 0.68, z, 0.3, () => {
    b.cyl(0, 0.8, 0, 0.2, 0.1, 0.8, MARBLE, { sides: 8 });
    b.ball(0, 1.75, 0, 0.16, 0.18, 0.16, MARBLE, { around: 7, stacks: 5 });
    for (const s of [-1, 1]) b.tube([s * 0.1, 1.55, 0], [s * 0.42, 1.95, 0.05], 0.05, 0.04, MARBLE, { sides: 5 });
  });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const [sx, cz] = [Math.sin(a), Math.cos(a)];
    b.tube([x + sx * 0.86, 1.5, z + cz * 0.86], [x + sx * 1.2, 1.1, z + cz * 1.2], 0.03, 0.04, 0xc8d8ff, {
      sides: 3,
      glow: 0.4,
    });
    b.tube([x + sx * 1.2, 1.1, z + cz * 1.2], [x + sx * 1.36, 0.5, z + cz * 1.36], 0.04, 0.06, 0xc8d8ff, {
      sides: 3,
      glow: 0.4,
    });
  }
  b.lamp(x, 1.2, z, 0x9ab0ff, { size: 6, strength: 0.5, reach: 6, pool: 4.4 });
  for (const [dx, dz, yaw] of [
    [-3.7, -3.7, 0.8],
    [3.7, -3.7, -0.8],
    [-3.7, 3.7, 2.3],
    [3.7, 3.7, -2.3],
  ] as const)
    statue(b, x + dx, z + dz, yaw, MARBLE, { size: 1.15, winged: dx < 0 });
  for (const [dx, dz] of [
    [-3.9, 0.9],
    [3.9, -0.9],
    [0.9, 3.9],
    [-0.9, -3.9],
  ] as const)
    lampPost(b, x + dx, z + dz, 1.9, IRON, COLD, { pool: 2.6, reach: 4 });
  border(b, x, z, 5.1, 5.1);
}

/** A garden chessboard with a game left half way. */
function chessGarden(b: LandBuilder, x: number, z: number): void {
  const { rng } = b;
  const s = 1.06;
  b.plot(x, z, 9.6, 9.6, 0, 0x7f7894, { soft: 0.1, lift: 0.04, pat: PAT.cobbles });
  b.box(x, 0, z, s * 8 + 0.5, 0.1, s * 8 + 0.5, 0x5a5478);
  const at = (i: number, j: number): [number, number] => [x + (i - 3.5) * s, z + (j - 3.5) * s];
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const [px, pz] = at(i, j);
      b.box(px, 0.1, pz, s, 0.04, s, (i + j) % 2 === 0 ? 0xe8e2f2 : 0x4a4468);
    }
  }
  const piece = (kind: string, i: number, j: number, color: number): void => {
    const [px, pz] = at(i, j);
    b.blot(px + 0.2, pz - 0.24, 0.5, 0.5, 0x05030c, 0.5, { core: 0.3, sides: 9, lift: 0.17 });
    b.inFrame(px, 0.14, pz, color > 0x808080 ? 0 : Math.PI, () => {
      const body = (r: number, h: number): void => {
        b.cyl(0, 0, 0, r, r * 0.92, 0.13, color, { sides: 10 });
        b.cyl(0, 0.13, 0, r * 0.74, r * 0.4, h, color, { sides: 10, ao: 0.66 });
        b.cyl(0, 0.13 + h, 0, r * 0.62, r * 0.62, 0.07, color, { sides: 10 });
      };
      if (kind === 'p') {
        body(0.3, 0.42);
        b.ball(0, 0.78, 0, 0.19, 0.19, 0.19, color, { around: 8, stacks: 5 });
      } else if (kind === 'r') {
        body(0.36, 0.6);
        b.cyl(0, 0.8, 0, 0.27, 0.3, 0.24, color, { sides: 10, top: tone(color, 0.5) });
        for (let k = 0; k < 5; k++)
          b.box(Math.sin((k / 5) * TAU) * 0.24, 1.04, Math.cos((k / 5) * TAU) * 0.24, 0.12, 0.13, 0.12, color);
      } else if (kind === 'n') {
        body(0.36, 0.36);
        b.inFrame(0, 0.5, 0, 0, () => {
          b.frustum(0, 0, 0, 0.26, 0.42, 0.2, 0.26, 0.5, color);
          b.box(0, 0.42, 0.12, 0.2, 0.24, 0.5, color);
          for (const e of [-0.07, 0.07]) b.frustum(e, 0.66, -0.06, 0.08, 0.08, 0, 0, 0.16, color);
        });
      } else {
        body(0.38, kind === 'k' ? 0.92 : 0.8);
        b.cyl(0, 1, 0, 0.16, 0.27, 0.26, color, { sides: 10 });
        if (kind === 'k') {
          b.box(0, 1.24, 0, 0.08, 0.34, 0.08, color);
          b.box(0, 1.38, 0, 0.26, 0.08, 0.08, color);
        } else b.ball(0, 1.32, 0, 0.12, 0.12, 0.12, color, { around: 7, stacks: 4 });
      }
    });
  };
  const [white, black] = [0xe8e0f0, 0x453a66];
  for (const [kind, i, j] of [
    ['r', 0, 0],
    ['n', 2, 2],
    ['q', 3, 0],
    ['k', 4, 0],
    ['r', 7, 0],
    ['p', 0, 1],
    ['p', 1, 1],
    ['p', 4, 3],
    ['p', 5, 2],
    ['p', 6, 1],
    ['p', 7, 1],
  ] as const)
    piece(kind, i, j, black);
  for (const [kind, i, j] of [
    ['r', 0, 7],
    ['q', 6, 4],
    ['k', 4, 7],
    ['n', 3, 4],
    ['r', 5, 7],
    ['p', 0, 6],
    ['p', 2, 5],
    ['p', 4, 4],
    ['p', 5, 6],
    ['p', 7, 5],
  ] as const)
    piece(kind, i, j, white);
  // One of the taken pieces has rolled away.
  b.inFrame(
    x + 4.6,
    0.3,
    z + 3.2,
    0.7,
    () => {
      b.cyl(0, 0, 0, 0.34, 0.14, 0.8, white, { sides: 9 });
      b.ball(0, 0.92, 0, 0.2, 0.2, 0.2, white, { around: 7, stacks: 5 });
    },
    1,
    1.45,
  );
  for (const [dx, dz] of [
    [-4.5, -4.5],
    [4.5, -4.5],
    [-4.5, 4.5],
    [4.5, 4.5],
  ] as const)
    lampPost(b, x + dx, z + dz, 2, IRON, rng.next() < 0.5 ? WARM : COLD, { pool: 2.8, reach: 4.6 });
  border(b, x, z, 5.1, 5.1);
}

/** A wrought-iron pavilion with a cold light inside. */
function pavilion(b: LandBuilder, x: number, z: number): void {
  b.plot(x, z, 7.6, 5.6, 0, 0x8f88a4, { soft: 0.1, pat: PAT.cobbles, lift: 0.04 });
  b.shadow(x, z, 1.7, 1.7, 1.6);
  b.cyl(x, 0, z, 1.9, 1.85, 0.2, MARBLE, { sides: 10 });
  const spoke = (i: number, r: number, y: number): Point3 => [
    x + Math.sin((i / 10) * TAU) * r,
    y,
    z + Math.cos((i / 10) * TAU) * r,
  ];
  for (let i = 0; i < 10; i++) {
    b.tube(spoke(i, 1.6, 0.2), spoke(i, 1.6, 2), 0.05, 0.045, IRON, { sides: 4 });
    b.tube(spoke(i, 1.6, 2), spoke(i + 1, 1.6, 2), 0.05, 0.05, IRON, { sides: 4 });
    let last = spoke(i, 1.6, 2);
    for (let k = 1; k <= 4; k++) {
      const t = (k / 4) * (Math.PI / 2);
      const next = spoke(i, Math.cos(t) * 1.6, 2 + Math.sin(t) * 1.15);
      b.tube(last, next, 0.045, 0.045, tone(IRON, 1.5), { sides: 3 });
      last = next;
    }
  }
  b.ball(x, 3.3, z, 0.14, 0.2, 0.14, 0xd8c890, { around: 6, stacks: 4 });
  b.cyl(x, 0.2, z, 0.5, 0.42, 0.56, MARBLE, { sides: 9 });
  b.ball(x, 1.12, z, 0.34, 0.34, 0.34, 0xc0b8ff, { around: 10, stacks: 8, glow: 0.9 });
  b.lamp(x, 1.12, z, 0xb0a4ff, { size: 4.6, strength: 0.75, reach: 5.6, pool: 4 });
  border(b, x, z, 4.1, 3.1);
}

/** A corner for the family: a stone table, chairs pulled out as if someone had just left. */
function supper(b: LandBuilder, x: number, z: number): void {
  b.plot(x, z, 7.4, 5.4, 0, 0x8f88a4, { soft: 0.1, pat: PAT.cobbles, lift: 0.04 });
  b.shadow(x, z, 1.8, 0.7, 0.6);
  b.box(x, 0, z, 0.5, 0.62, 0.7, tone(MARBLE, 0.8));
  b.box(x, 0.62, z, 3.6, 0.1, 1.3, 0xe8e2f0);
  b.box(x, 0.4, z, 3.62, 0.24, 1.32, 0xd8d0e4);
  for (let i = 0; i < 5; i++) {
    const px = x - 1.3 + i * 0.65;
    b.cyl(px, 0.72, z, 0.045, 0.04, 0.26, 0xf4ecd8, { sides: 5 });
    b.ball(px, 1.02, z, 0.05, 0.08, 0.05, 0xffd070, { around: 4, stacks: 3, glow: 1 });
    b.lamp(px, 1.04, z, WARM, { size: 1.1, strength: 0.6, reach: 1.8 });
    for (const s of [-1, 1]) {
      b.cyl(px, 0.72, z + s * 0.4, 0.17, 0.17, 0.02, 0xffffff, { sides: 8 });
      if (i % 2 === 0) {
        b.box(px, 0, z + s * 1.05, 0.44, 0.4, 0.42, 0x6a4a60);
        b.box(px, 0.4, z + s * 1.24, 0.44, 0.62, 0.08, 0x6a4a60);
      }
    }
  }
  b.blot(x, z, 2.8, 1.9, WARM, 0.3, { add: true, lift: 0.07 });
  border(b, x, z, 3.9, 2.9);
}

/** The haunted house itself, at the far end of the garden. */
function mansion(b: LandBuilder, x: number, z: number): void {
  const wall = 0x7a6c94;
  const slate = 0x3e3a62;
  const wing = (w: number, d: number, h: number, seed: number): void => {
    b.box(0, 0, 0, w, h, d, wall, { pat: PAT.windows, glow: seed, cell: [1.35, 1.9], ao: 0.5 });
    b.box(0, h - 0.06, 0, w + 0.4, 0.26, d + 0.4, tone(wall, 1.2));
    b.frustum(0, h + 0.2, 0, w + 0.2, d + 0.2, w * 0.7, d * 0.35, 3, slate, { pat: PAT.tiles, top: tone(slate, 1.3) });
    b.box(w * 0.3, h + 1.6, 0, 0.7, 2.6, 0.7, 0x6a5468, { pat: PAT.bricks });
  };
  const tower = (px: number, pz: number, h: number): void => {
    b.cyl(px, 0, pz, 1.9, 1.8, h, tone(wall, 0.96), {
      sides: 9,
      pat: PAT.windows,
      glow: 0.3,
      cell: [1.3, 1.9],
      ao: 0.5,
    });
    b.cyl(px, h, pz, 2.1, 2.1, 0.3, tone(wall, 1.2), { sides: 9 });
    b.cyl(px, h + 0.3, pz, 2.3, 0, 4.6, slate, { sides: 9, pat: PAT.tiles });
  };
  b.shadow(x, z, 12, 4.5, 6, 0, 0.5);
  b.inFrame(x, 0, z, 0, () => {
    wing(17, 7, 8, 0.2);
    b.inFrame(-9, 0, 1.6, 0, () => wing(6, 9, 6.6, 0.5));
    b.inFrame(9, 0, 1.6, 0, () => wing(6, 9, 6.6, 0.8));
    tower(-5.4, 3.6, 11.4);
    tower(5.4, 3.6, 12.8);
    b.box(0, 0, 4.4, 5, 0.6, 3, MARBLE);
    for (const px of [-2, -0.7, 0.7, 2]) b.cyl(px, 0.6, 5.4, 0.24, 0.2, 3.4, MARBLE, { sides: 8 });
    b.box(0, 4, 4.6, 5, 0.4, 2.6, MARBLE);
    b.box(0, 0.6, 3.6, 1.4, 2.6, 0.1, 0xffb060, { glow: 0.9 });
    b.lamp(0, 2, 6, WARM, { size: 9, strength: 0.5, reach: 9, pool: 7 });
  });
}

export const VILLA: Land = {
  look: {
    depth: 9,
    around: [21, 17],
    scale: 0.88,
    veil: 0.12,
    key: [0xc4c4ff, 0.56],
    sky: [0x8c86dc, 0.52],
    bounce: [0x4a3a66, 0.5],
    back: [0xb7a0ff, 0.2],
    haze: [28, 98],
    window: [0xffb464, 1.2],
    lit: 0.34,
    lampGain: 2,
    fog: { color: 0x8a80b0, amount: 0.5, top: 1.2 },
  },
  build(b) {
    const { rng } = b;
    maze(b);
    fountainCourt(b, -22.5, -7.5);
    chessGarden(b, 22.5, -9.5);
    pavilion(b, 22.5, 5.5);
    supper(b, -22.5, 6.5);
    b.plot(-4, -27, 11.6, 5.6, 0, 0x8f88a4, { soft: 0.1, pat: PAT.cobbles, lift: 0.04 });
    for (const dx of [-3.6, 0, 3.6]) statue(b, -4 + dx, -27.4, 0, MARBLE, { size: 1.3, winged: dx === 0 });
    border(b, -4, -27, 5.9, 2.9);
    mansion(b, 0, -58);
    // Lanterns, topiary and forgotten things at the crossings.
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++) {
        const [x, z] = [(i + 0.5) * CELL - HALF, (j + 0.5) * CELL - HALF];
        const d = Math.hypot(x, z);
        if (d < 12 || d > 42 || inRoom(x, z, 1.2)) continue;
        const pick = rng.next();
        if (pick < 0.085)
          lampPost(b, x + 0.6, z - 0.6, 1.7, IRON, rng.next() < 0.6 ? COLD : WARM, { pool: 2.2, reach: 3.6 });
        else if (pick < 0.12) {
          b.shadow(x, z, 0.4, 0.4, 1.3);
          b.box(x, 0, z, 0.7, 0.4, 0.7, tone(MARBLE, 0.8));
          b.cyl(x, 0.4, z, 0.5, 0, 1.6, HEDGE_TOP, { sides: 8, pat: PAT.leaves });
        } else if (pick < 0.14) statue(b, x, z, rng.next() * TAU, tone(MARBLE, 0.9));
        else if (pick < 0.165) deadTree(b, x, z, 1.6, 0x5a4c6a);
      }
    }
    // Lights that wander through the maze on their own.
    for (let i = 0; i < 5; i++) {
      const [cx, cz] = [
        [-19, 1],
        [19, -2.5],
        [-27, -15],
        [25, 11],
        [4, -22],
      ][i];
      b.rig(
        (m, t) => {
          const s = t * 0.16 + i * 1.7;
          m.makeTranslation(cx! + Math.sin(s * 1.3) * 3.2, 1.5 + Math.sin(s * 5) * 0.16, cz! + Math.cos(s) * 3.6);
        },
        () => {
          b.ball(0, 0, 0, 0.15, 0.19, 0.15, blend(COLD, 0xffffff, 0.4), { around: 7, stacks: 5, glow: 1 });
          b.lamp(0, 0, 0, COLD, { size: 3.6, strength: 0.8 });
          b.blot(0, 0, 1.6, 1.6, COLD, 0.2, { add: true, lift: -1.42 });
        },
      );
    }
    // Railings and gate at the end of the garden, the woods of the estate all around.
    for (const s of [-1, 1]) {
      const points = Array.from({ length: 22 }, (_, i) => [s * (4 + i * 2), -50.5] as const);
      fence(b, points, 1.8, IRON);
    }
    scatter(b, { from: 49, to: 99, step: 4.4 }, (x, z) => {
      if (Math.abs(x) < 17 && z < -44 && z > -68) return;
      if (rng.next() < 0.16) deadTree(b, x, z, rng.range(3, 4.4), 0x5a4c6a);
      else if (rng.next() < 0.3) cypress(b, x, z, rng.range(2.2, 3.4), [0x2e5248, 0x34504e]);
      else tree(b, x, z, rng.range(2.4, 3.8), [0x345a50, 0x3c5a58, 0x46604e], true);
    });
    flock(b, 20, 8, -18, 3.4, { count: 7, color: 0x2c2440, way: -1, speed: 0.55 });
    flock(b, -21, 7, 0, 3, { count: 5, color: 0x2c2440, speed: 0.6 });
  },
};
