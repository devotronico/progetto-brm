/**
 * The head of the page is the board of the game, by day and from above. The name is written
 * with crates, five cells high; Rosso puts a charge between them and gets out of the way, the
 * blast runs along row and column and the crates it hits come back a moment later. After that
 * the board is the visitor's: a press on a cell puts a charge there, and whoever is in the way
 * runs for shelter by the shortest path.
 */
import { reducedMotion } from 'brm-web/src/ui/motion';
import { DEPTH, drawFlame, drawPiece, drawShadow, loadPieces, PIECE, Splinters } from './pezzi';

/** The letters of the pages' names, one character per crate. */
const LETTERS: Readonly<Record<string, readonly string[]>> = {
  A: ['####', '#..#', '####', '#..#', '#..#'],
  C: ['####', '#...', '#...', '#...', '####'],
  E: ['###', '#..', '##.', '#..', '###'],
  G: ['####', '#...', '#.##', '#..#', '####'],
  I: ['#', '#', '#', '#', '#'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  O: ['####', '#..#', '#..#', '#..#', '####'],
  R: ['####', '#..#', '###.', '#..#', '#..#'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#..#', '#..#', '#..#', '#..#', '####'],
  V: ['#...#', '#...#', '#...#', '.#.#.', '..#..'],
};
const HIGH = 5;
/** Rows left free over the name. */
const ABOVE = 1;

const FUSE = 1.35;
const RANGE = 3;
const FLAME = 0.5;
/** Seconds before a crate blown up drops back into its place. */
const BACK = 1.7;
const DROP = 0.42;
const PACE = 0.13;

interface Cell {
  readonly col: number;
  readonly row: number;
}
interface Crate extends Cell {
  /** When it lands on the board; before `from` it is not there. */
  from: number;
  gone: boolean;
}
interface Charge extends Cell {
  readonly slot: number;
  at: number;
}
interface Flame extends Cell {
  readonly from: number;
}
interface Automaton {
  readonly slot: number;
  readonly home: Cell;
  col: number;
  row: number;
  path: Cell[];
  step: number;
  facing: 'down' | 'right' | 'up' | 'left';
  /** Knocked out since, or null. */
  out: number | null;
}

const key = (col: number, row: number): string => `${col},${row}`;
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** How many columns a word takes. */
export const measure = (word: string): number =>
  [...word].reduce((sum, mark) => sum + (LETTERS[mark]?.[0]?.length ?? 0) + 1, -1);

export class Board {
  private readonly context: CanvasRenderingContext2D;
  private pieces: HTMLImageElement | null = null;
  private tile = 48;
  private depth = 48 * DEPTH;
  private cols = 0;
  private rows = 0;
  private crates = new Map<string, Crate>();
  private pillars = new Set<string>();
  private covered = new Set<string>();
  private automata: Automaton[] = [];
  private charges: Charge[] = [];
  private flames: Flame[] = [];
  private readonly splinters = new Splinters();
  private floor: HTMLCanvasElement | null = null;
  private clock = 0;
  private last = 0;
  private frame = 0;
  private width = 0;
  private readonly still = reducedMotion();

  constructor(
    private readonly head: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly slab: HTMLElement,
    private readonly wide: readonly string[],
    private readonly narrow: readonly string[],
  ) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Board: no 2D context');
    this.context = context;
    this.lay(false);
    new ResizeObserver(() => {
      if (Math.abs(head.clientWidth - this.width) > 1) this.lay(false);
    }).observe(head);
    if (!this.still) {
      canvas.addEventListener('pointerdown', (event) => {
        const box = canvas.getBoundingClientRect();
        this.place(
          Math.floor((event.clientX - box.left) / this.tile),
          Math.floor((event.clientY - box.top) / this.depth),
          0,
        );
      });
    }
  }

  async open(): Promise<void> {
    this.pieces = await loadPieces();
    this.lay(!this.still && window.scrollY < window.innerHeight * 0.4);
    if (!this.still && window.scrollY < window.innerHeight * 0.4) window.setTimeout(() => this.firstCharge(), 1500);
  }

  // ───────────── the board ─────────────

  private lay(falling: boolean): void {
    this.width = this.head.clientWidth;
    const words = this.width < 760 ? this.narrow : this.wide;
    const longest = Math.max(...words.map(measure));
    const lines = words.length * (HIGH + 1);
    // As large as the window allows, with room under the name for the slab.
    const byHeight = (window.innerHeight - 370) / ((ABOVE + lines + 1) * DEPTH);
    this.tile = Math.max(12, Math.min(this.width / (longest + 2.4), this.width < 760 ? 40 : Math.max(26, byHeight)));
    this.cols = Math.ceil(this.width / this.tile);
    this.tile = this.width / this.cols;
    this.depth = this.tile * DEPTH;
    this.head.style.setProperty('--casella', `${this.tile.toFixed(2)}px`);
    this.head.style.setProperty('--sotto-nome', `${((ABOVE + lines) * this.depth).toFixed(1)}px`);

    const height = this.head.clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.rows = Math.ceil(height / this.depth);

    this.crates.clear();
    this.pillars.clear();
    this.covered.clear();
    this.charges = [];
    this.flames = [];
    const start = Math.max(
      1,
      this.width < 760 ? Math.floor((this.cols - longest) / 2) : Math.round((this.width * 0.045) / this.tile),
    );
    let letter = 0;
    words.forEach((word, line) => {
      let col = start;
      for (const mark of word) {
        const rows = LETTERS[mark];
        if (!rows) continue;
        rows.forEach((marks, r) => {
          [...marks].forEach((dot, k) => {
            if (dot !== '#') return;
            const row = ABOVE + line * (HIGH + 1) + r;
            const from = falling ? this.clock + 0.05 + letter * 0.075 + (HIGH - r) * 0.035 : -9;
            this.crates.set(key(col + k, row), { col: col + k, row, from, gone: false });
          });
        });
        col += rows[0]!.length + 1;
        letter++;
      }
    });

    const slab = this.slab.getBoundingClientRect();
    const box = this.head.getBoundingClientRect();
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const x = (col + 0.5) * this.tile;
        const y = (row + 0.5) * this.depth;
        const inside =
          x > slab.left - box.left - this.tile * 0.4 &&
          x < slab.right - box.left + this.tile * 0.4 &&
          y > slab.top - box.top - this.depth * 0.4 &&
          y < slab.bottom - box.top + this.depth * 0.4;
        if (inside) this.covered.add(key(col, row));
        // Pillars every other cell, as in the arenas, beside the slab: the rest is open ground.
        const free = this.width < 760 ? y > slab.bottom - box.top : row > ABOVE + lines;
        if (!inside && free && col % 2 === (start + longest) % 2 && row % 2 === 0 && row > 0 && row < this.rows - 1) {
          this.pillars.add(key(col, row));
        }
      }
    }
    this.seat(start, longest, lines);
    this.drawFloor(ratio);
    if (this.pieces) this.wake();
  }

  /** The automata wait in the free part of the board; Rosso between the two lines of the name. */
  private seat(start: number, longest: number, lines: number): void {
    const between = ABOVE + (lines > HIGH + 1 ? HIGH : lines - 1);
    // To the right of the name when there is room, otherwise on the line under it.
    const right = start + longest + 1;
    const open = this.cols - right >= 3;
    const middle = Math.min(this.cols - 2, right + Math.floor((this.cols - right) / 2));
    const under = ABOVE + lines - 1;
    const homes: Cell[] = [
      { col: Math.max(0, start - 1), row: between },
      open ? { col: right + 1, row: ABOVE + 1 } : { col: Math.floor(this.cols * 0.55), row: under },
      open
        ? { col: Math.min(this.cols - 2, middle + 1), row: ABOVE + Math.floor(lines / 2) }
        : { col: Math.floor(this.cols * 0.72), row: under },
      open ? { col: right + 1, row: under - 1 } : { col: Math.floor(this.cols * 0.89), row: under },
    ];
    this.automata = homes.flatMap((home, slot) =>
      this.free(home.col, home.row)
        ? [{ slot, home, ...home, path: [], step: 0, facing: 'down' as const, out: null }]
        : [],
    );
  }

  private free(col: number, row: number): boolean {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return false;
    const id = key(col, row);
    const crate = this.crates.get(id);
    if ((crate && !crate.gone) || this.pillars.has(id) || this.covered.has(id)) return false;
    return !this.charges.some((charge) => charge.col === col && charge.row === row);
  }

  // ───────────── the game ─────────────

  /** The cells a charge reaches: along row and column, up to the first obstacle. */
  private reach({ col, row }: Cell): { cells: Cell[]; hit: Crate[] } {
    const cells: Cell[] = [{ col, row }];
    const hit: Crate[] = [];
    for (const [dx, dy] of SIDES) {
      for (let i = 1; i <= RANGE; i++) {
        const next = { col: col + dx * i, row: row + dy * i };
        const id = key(next.col, next.row);
        if (next.col < 0 || next.row < 0 || next.col >= this.cols || next.row >= this.rows) break;
        if (this.pillars.has(id) || this.covered.has(id)) break;
        cells.push(next);
        const crate = this.crates.get(id);
        if (crate && !crate.gone) {
          hit.push(crate);
          break;
        }
      }
    }
    return { cells, hit };
  }

  /** The shortest way from a cell to the first one that satisfies `there`. */
  private way(from: Cell, there: (cell: Cell) => boolean): Cell[] | null {
    const seen = new Map<string, Cell | null>([[key(from.col, from.row), null]]);
    const queue: Cell[] = [from];
    for (let cell = queue.shift(); cell; cell = queue.shift()) {
      if (there(cell)) {
        const path: Cell[] = [];
        for (let c: Cell | null | undefined = cell; c && c !== from; c = seen.get(key(c.col, c.row))) path.unshift(c);
        return path;
      }
      for (const [dx, dy] of SIDES) {
        const next = { col: cell.col + dx, row: cell.row + dy };
        const id = key(next.col, next.row);
        if (seen.has(id) || !this.free(next.col, next.row)) continue;
        seen.set(id, cell);
        queue.push(next);
      }
    }
    return null;
  }

  private place(col: number, row: number, slot: number): void {
    if (!this.pieces || !this.free(col, row) || this.charges.length > 5) return;
    this.charges.push({ col, row, slot, at: this.clock + FUSE });
    const danger = new Set(this.charges.flatMap((c) => this.reach(c).cells.map((cell) => key(cell.col, cell.row))));
    for (const one of this.automata) {
      if (one.out !== null) continue;
      const here = { col: Math.round(one.col), row: Math.round(one.row) };
      if (!danger.has(key(here.col, here.row)) && one.path.length === 0) continue;
      const path = this.way(here, (cell) => !danger.has(key(cell.col, cell.row)));
      if (path) one.path = path;
    }
    this.wake();
  }

  /** Rosso walks in, leaves a charge under the name and finds shelter. */
  private firstCharge(): void {
    const rosso = this.automata[0];
    if (!rosso) return;
    const goal = Math.min(this.cols - 2, rosso.home.col + Math.max(5, Math.round(this.cols * 0.3)));
    const path = this.way(rosso.home, (cell) => cell.col >= goal && cell.row === rosso.home.row);
    if (!path) return;
    rosso.path = path;
    this.wake();
    window.setTimeout(
      () => this.place(Math.round(rosso.col), Math.round(rosso.row), 0),
      path.length * PACE * 1000 + 120,
    );
  }

  private explode(charge: Charge): void {
    const { cells, hit } = this.reach(charge);
    for (const cell of cells) {
      const far = Math.abs(cell.col - charge.col) + Math.abs(cell.row - charge.row);
      this.flames.push({ ...cell, from: this.clock + far * 0.035 });
      // One charge sets off the next.
      for (const other of this.charges) {
        if (other !== charge && other.col === cell.col && other.row === cell.row)
          other.at = Math.min(other.at, this.clock + 0.1);
      }
      for (const one of this.automata) {
        if (one.out === null && Math.round(one.col) === cell.col && Math.round(one.row) === cell.row)
          one.out = this.clock;
      }
    }
    for (const crate of hit) {
      crate.gone = true;
      crate.from = this.clock + BACK + Math.random() * 0.35;
      this.splinters.burst((crate.col + 0.5) * this.tile, (crate.row + 0.5) * this.depth, this.tile);
    }
  }

  private advance(dt: number): boolean {
    this.clock += dt;
    let busy = false;
    for (const charge of [...this.charges]) {
      busy = true;
      if (charge.at > this.clock) continue;
      this.charges.splice(this.charges.indexOf(charge), 1);
      this.explode(charge);
    }
    this.flames = this.flames.filter((flame) => this.clock - flame.from < FLAME);
    for (const crate of this.crates.values()) {
      if (crate.gone && this.clock >= crate.from) {
        const taken =
          this.charges.some((c) => c.col === crate.col && c.row === crate.row) ||
          this.automata.some((one) => Math.round(one.col) === crate.col && Math.round(one.row) === crate.row);
        if (taken) crate.from = this.clock + 0.5;
        else crate.gone = false;
      }
      if (crate.gone || this.clock < crate.from + DROP) busy = true;
    }
    for (const one of this.automata) {
      if (one.out !== null) {
        busy = true;
        if (this.clock - one.out > 2) Object.assign(one, { out: null, col: one.home.col, row: one.home.row, path: [] });
        continue;
      }
      const next = one.path[0];
      if (!next) continue;
      busy = true;
      const dx = next.col - one.col;
      const dy = next.row - one.row;
      const left = Math.abs(dx) + Math.abs(dy);
      one.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      one.step += dt;
      const move = dt / PACE;
      if (left <= move) {
        one.col = next.col;
        one.row = next.row;
        one.path.shift();
        if (one.path.length === 0) one.facing = 'down';
      } else {
        one.col += (dx / left) * move;
        one.row += (dy / left) * move;
      }
    }
    return busy || this.flames.length > 0 || this.splinters.flying;
  }

  // ───────────── painting ─────────────

  private drawFloor(ratio: number): void {
    const floor = document.createElement('canvas');
    floor.width = this.canvas.width;
    floor.height = this.canvas.height;
    const c = floor.getContext('2d')!;
    c.scale(ratio, ratio);
    const tones = ['#cfc6ee', '#c6bce9', '#d6cef2'];
    c.fillStyle = '#b9aee0';
    c.fillRect(0, 0, this.width, floor.height);
    const gap = Math.max(0.6, this.tile * 0.022);
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        c.fillStyle = tones[(col * 7 + row * 13 + ((col * row) % 5)) % 3]!;
        c.beginPath();
        c.roundRect(
          col * this.tile + gap,
          row * this.depth + gap,
          this.tile - 2 * gap,
          this.depth - 2 * gap,
          this.tile * 0.07,
        );
        c.fill();
      }
    }
    this.floor = floor;
  }

  private paint(dt: number): void {
    const { context: c, pieces, tile, depth } = this;
    if (!pieces) return;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (this.floor) c.drawImage(this.floor, 0, 0);
    c.restore();
    const at = (cell: Cell): [number, number] => [(cell.col + 0.5) * tile, (cell.row + 0.5) * depth];

    const byRow = new Map<number, (() => void)[]>();
    const add = (row: number, draw: () => void): void => {
      const list = byRow.get(Math.round(row * 100)) ?? [];
      list.push(draw);
      byRow.set(Math.round(row * 100), list);
    };
    for (const crate of this.crates.values()) {
      if (crate.gone || this.clock < crate.from) continue;
      const t = Math.min(1, (this.clock - crate.from) / DROP);
      // Falls, bounces once, stays.
      const lift = t < 0.55 ? (1 - (t / 0.55) ** 2) * 3.2 : Math.sin(((t - 0.55) / 0.45) * Math.PI) * 0.16;
      const [x, y] = at(crate);
      drawShadow(c, x, y, tile, false);
      add(crate.row, () =>
        drawPiece(c, pieces, PIECE.crate, x, y, tile, { lift, scale: 1.13, alpha: Math.min(1, t * 5) }),
      );
    }
    for (const id of this.pillars) {
      const [col = 0, row = 0] = id.split(',').map(Number);
      const [x, y] = at({ col, row });
      add(row, () => drawPiece(c, pieces, PIECE.pillar, x, y, tile));
    }
    for (const charge of this.charges) {
      const [x, y] = at(charge);
      drawShadow(c, x, y, tile, true);
      const left = Math.max(0, charge.at - this.clock);
      const throb = 1 + Math.sin((FUSE - left) * (left < 0.5 ? 34 : 15)) * 0.07;
      add(charge.row, () => {
        drawPiece(c, pieces, PIECE.drum + charge.slot, x, y, tile, { scale: throb * 1.15 });
        const spark = tile * (0.12 + Math.random() * 0.1);
        c.fillStyle = Math.random() > 0.5 ? '#fff' : '#ffd23f';
        c.beginPath();
        c.arc(x + tile * 0.02, y - tile * 0.36, spark, 0, Math.PI * 2);
        c.fill();
      });
    }
    for (const one of this.automata) {
      const [x, y] = at(one);
      const out = one.out === null ? 0 : this.clock - one.out;
      if (out > 0.9) continue;
      if (out === 0) drawShadow(c, x, y, tile, true);
      const facing = one.facing === 'down' ? 0 : one.facing === 'up' ? 2 : 1;
      const hop = one.path.length > 0 ? Math.abs(Math.sin((one.step / PACE) * Math.PI)) * 0.12 : 0;
      add(one.row + 0.01, () =>
        drawPiece(c, pieces, PIECE.automaton + one.slot * 3 + facing, x, y, tile, {
          mirrored: one.facing === 'left',
          scale: 1.22,
          lift: hop + out * 3.4 - out * out * 2,
          turn: out * 9,
          alpha: 1 - Math.max(0, out - 0.5) / 0.4,
        }),
      );
    }
    [...byRow.keys()].sort((a, b) => a - b).forEach((row) => byRow.get(row)!.forEach((draw) => draw()));
    for (const flame of this.flames) {
      const t = (this.clock - flame.from) / FLAME;
      if (t >= 0) drawFlame(c, ...at(flame), tile, t);
    }
    this.splinters.draw(c, dt, tile);
  }

  /** Draws until nothing moves any more. */
  private wake(): void {
    if (this.frame !== 0) return;
    this.last = 0;
    const tick = (now: number): void => {
      const dt = this.last === 0 ? 0 : Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      const busy = this.advance(dt);
      this.paint(dt);
      this.frame = busy || dt === 0 ? requestAnimationFrame(tick) : 0;
    };
    this.frame = requestAnimationFrame(tick);
  }
}
