/**
 * The façade of lamps, drawn on a canvas: a frame of white wood (arches, rosettes, petals,
 * volutes) with a lamp every few centimetres, and the name of the page in lamps inside the
 * great arch. It is computed from the size of the window, once; then the lamps are painted
 * into three layers, one lamp in three each, so that the whole façade can shimmer by changing
 * three opacities instead of drawing thousands of lamps per frame.
 */
import { reducedMotion } from 'brm-web/src/ui/motion';
import { LETTERS, TRACKING, wordWidth } from './lettere';

export const LAMPS = {
  ambra: '#ffc93c',
  rosso: '#ff4b3a',
  verde: '#2fe07f',
  azzurro: '#4c9bff',
  bianco: '#fff2cf',
} as const;
type LampColor = keyof typeof LAMPS;

interface Lamp {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly color: LampColor;
  /** When it lights up, 0–1 of the whole lighting. */
  readonly at: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}
/** The opening of the great arch and the end of the name in it, in px from the top left of the canvas. */
export interface Opening {
  readonly nameBottom: number;
  readonly radius: number;
  readonly top: number;
}
type Curve = (t: number) => Point;

/** Seconds from the first lamp to the last. */
const LIGHTING = 2.6;
/** The name lights last: share of the lighting when it begins. */
const NAME_AT = 0.62;
/** After the lighting the lamps chase each other for a while, then stay on. */
const CHASE = 6;
const LAYERS = 3;

const arc =
  (cx: number, cy: number, r: number, from: number, to: number): Curve =>
  (t) => {
    const a = from + (to - from) * t;
    return { x: cx + Math.cos(a) * r, y: cy - Math.sin(a) * r };
  };
const line =
  (x0: number, y0: number, x1: number, y1: number): Curve =>
  (t) => ({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t });
/** A volute: a spiral that starts at (x, y) with radius r and closes on itself. */
const volute =
  (cx: number, cy: number, r: number, from: number, turns: number): Curve =>
  (t) => {
    const a = from + turns * Math.PI * 2 * t;
    const radius = r * (1 - t * 0.82);
    return { x: cx + Math.cos(a) * radius, y: cy - Math.sin(a) * radius };
  };
/** A petal standing on (x, y), pointing at `angle`. */
const petal =
  (x: number, y: number, height: number, width: number, angle: number): Curve =>
  (t) => {
    const s = t * 2 - 1;
    const along = Math.cos((s * Math.PI) / 2) ** 0.8 * height;
    const across = Math.sin(s * Math.PI) * width * 0.5 * (1 - 0.35 * (along / height));
    return {
      x: x + Math.cos(angle) * along - Math.sin(angle) * across,
      y: y - Math.sin(angle) * along - Math.cos(angle) * across,
    };
  };

export class Facade {
  private readonly context: CanvasRenderingContext2D;
  private wood = new Path2D();
  private lamps: Lamp[] = [];
  private base: HTMLCanvasElement | null = null;
  private layers: HTMLCanvasElement[] = [];
  private readonly sprites = new Map<string, HTMLCanvasElement>();
  private ratio = 1;
  private width = 0;
  private height = 0;
  private frame = 0;
  private began = 0;
  private drawn = 0;
  private on = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly words: readonly string[],
    /** Told where the opening of the great arch is, every time the façade is built. */
    private readonly placed: (opening: Opening) => void,
  ) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Facade: no 2D context');
    this.context = context;
    this.build();
    new ResizeObserver(() => {
      const box = canvas.getBoundingClientRect();
      if (Math.abs(canvas.clientWidth - this.width) < 1 && Math.abs(canvas.clientHeight - this.height) < 60) return;
      if (box.width === 0) return;
      this.build();
      if (this.on) this.finish();
      else this.paint([0, 0, 0]);
    }).observe(canvas);
  }

  get lit(): boolean {
    return this.on;
  }

  // ───────────── carpentry ─────────────

  /** One batten with its lamps: a curve sampled finely, a lamp every `gap` pixels. */
  private run(curve: Curve, gap: number, r: number, colors: readonly LampColor[], at?: (p: Point) => number): void {
    const samples = 160;
    const points: Point[] = [];
    const lengths = [0];
    for (let i = 0; i <= samples; i++) {
      const p = curve(i / samples);
      const before = points[i - 1];
      points.push(p);
      if (before) lengths.push(lengths[i - 1]! + Math.hypot(p.x - before.x, p.y - before.y));
      if (i === 0) this.wood.moveTo(p.x, p.y);
      else this.wood.lineTo(p.x, p.y);
    }
    const total = lengths[samples]!;
    const count = Math.max(2, Math.round(total / gap));
    let k = 0;
    for (let i = 0; i < count; i++) {
      const goal = (total * (i + 0.5)) / count;
      while (k < samples && lengths[k + 1]! < goal) k++;
      const a = points[k]!;
      const b = points[Math.min(samples, k + 1)]!;
      const span = lengths[Math.min(samples, k + 1)]! - lengths[k]! || 1;
      const mix = (goal - lengths[k]!) / span;
      const p = { x: a.x + (b.x - a.x) * mix, y: a.y + (b.y - a.y) * mix };
      // From the ground up, with a little disorder, as switches are thrown one by one.
      const height = 1 - p.y / this.height;
      const order = at ? at(p) : (height * 0.86 + (((i * 37) % 11) / 11) * 0.14) * NAME_AT * 0.96;
      this.lamps.push({ ...p, r, color: colors[i % colors.length]!, at: Math.min(1, Math.max(0, order)) });
    }
  }

  private rosette(x: number, y: number, r: number, gap: number, lamp: number, inner: LampColor): void {
    this.run(arc(x, y, r, 0, Math.PI * 2), gap, lamp, ['ambra', 'bianco']);
    if (r > gap * 1.1) this.run(arc(x, y, r * 0.42, 0, Math.PI * 2), gap * 0.9, lamp, [inner]);
  }

  /** An arch on two pillars, with rosettes between its two battens and petals along the top. */
  private arch(
    cx: number,
    ground: number,
    spring: number,
    r: number,
    depth: number,
    petals: number,
    crest: number,
    s: number,
    accent: LampColor,
  ): void {
    const gap = 13 * s;
    const lamp = 3 * s;
    const outer = r + depth;
    const foot = ground - spring;
    for (const [radius, colors] of [
      [r, ['ambra', 'ambra', 'bianco', 'ambra']],
      [outer, ['rosso', 'ambra', 'verde', 'ambra']],
    ] as const) {
      this.run(arc(cx, foot, radius, 0, Math.PI), gap, lamp, colors);
      for (const side of [-1, 1])
        this.run(line(cx + side * radius, foot, cx + side * radius, ground), gap, lamp, colors);
    }
    // Rosettes up the pillars and around the arch.
    const size = depth * 0.36;
    const step = depth * 0.98;
    const up = Math.max(1, Math.floor(spring / step));
    for (const side of [-1, 1]) {
      for (let i = 0; i < up; i++) {
        const y = ground - (spring * (i + 0.5)) / up;
        this.rosette(cx + side * (r + depth / 2), y, size, gap * 0.86, lamp * 0.92, i % 2 === 0 ? accent : 'rosso');
      }
    }
    const around = Math.max(5, Math.round((Math.PI * (r + depth / 2)) / step)) | 1;
    for (let i = 0; i < around; i++) {
      const a = (Math.PI * (i + 0.5)) / around;
      this.rosette(
        cx + Math.cos(a) * (r + depth / 2),
        foot - Math.sin(a) * (r + depth / 2),
        size,
        gap * 0.86,
        lamp * 0.92,
        i % 2 === 0 ? accent : 'rosso',
      );
    }
    // The crest: petals like a peacock's tail, the middle one tallest.
    for (let i = 0; i < petals; i++) {
      const a = Math.PI * (0.08 + (0.84 * (i + 0.5)) / petals);
      const lift = crest * (0.62 + 0.38 * Math.sin(a) ** 3);
      const x = cx + Math.cos(a) * (outer + 4 * s);
      const y = foot - Math.sin(a) * (outer + 4 * s);
      const width = ((Math.PI * 0.84 * outer) / petals) * 0.86;
      this.run(petal(x, y, lift, width, a), gap, lamp, i % 2 === 0 ? ['azzurro', 'bianco'] : ['verde', 'ambra']);
      this.run(petal(x, y, lift * 0.55, width * 0.46, a), gap * 0.9, lamp * 0.9, ['rosso']);
    }
  }

  private name(cx: number, top: number, room: number, limit: number): number {
    const widest = Math.max(...this.words.map(wordWidth));
    const scale = Math.min(room / widest, limit / (this.words.length * 100 + (this.words.length - 1) * 30));
    const gap = Math.max(5.2, 11.5 * scale);
    const r = gap * 0.36;
    const svg = 'http://www.w3.org/2000/svg';
    let total = 0;
    const count = this.words.reduce((sum, word) => sum + word.length, 0);
    this.words.forEach((word, row) => {
      let x = cx - (wordWidth(word) * scale) / 2;
      const y = top + row * 130 * scale;
      for (const mark of word) {
        const letter = LETTERS[mark];
        if (!letter) continue;
        const from = NAME_AT + ((1 - NAME_AT) * total) / count;
        const share = (1 - NAME_AT) / count;
        for (const stroke of letter.strokes) {
          const path = document.createElementNS(svg, 'path');
          path.setAttribute('d', stroke);
          const length = path.getTotalLength();
          this.run(
            (t) => {
              const p = path.getPointAtLength(length * t);
              return { x: x + p.x * scale, y: y + p.y * scale };
            },
            gap,
            r,
            row % 2 === 0 ? ['bianco'] : ['ambra'],
            (p) => from + share * Math.min(1, Math.max(0, (y + 100 * scale - p.y) / (100 * scale))),
          );
        }
        x += (letter.w + TRACKING) * scale;
        total++;
      }
    });
    return top + ((this.words.length - 1) * 130 + 100) * scale;
  }

  private build(): void {
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(this.width * this.ratio));
    this.canvas.height = Math.max(1, Math.round(this.height * this.ratio));
    this.wood = new Path2D();
    this.lamps = [];

    const { width: w, height: h } = this;
    const cx = w / 2;
    const ground = h + 2;
    const narrow = w < 760;
    // Everything hangs from the size of the great arch.
    const depth = narrow ? Math.min(34, w * 0.08) : Math.min(64, h * 0.075);
    const short = h < 660;
    const crest = narrow ? 46 : Math.min(104, h * (short ? 0.09 : 0.12));
    const r = narrow ? w / 2 - depth - 10 : Math.min(h * 0.435, w * 0.27);
    const s = narrow ? 0.74 : Math.min(1.06, Math.max(0.72, h / 820));
    const spring = Math.max(h * 0.2, h - r - depth - crest - 14);
    this.arch(cx, ground, spring, r, depth, narrow ? 9 : 13, crest, s, 'azzurro');

    if (!narrow) {
      // The two side arches, and beyond them the first pillars of the next ones.
      const small = Math.min(r * 0.42, (w / 2 - r - depth) * 0.36);
      const reach = r + depth + small + depth * 0.62 + 20 * s;
      if (small > 60) {
        for (const side of [-1, 1]) {
          const x = cx + side * reach;
          this.arch(x, ground, spring * 0.62, small, depth * 0.62, 7, crest * 0.66, s * 0.9, 'verde');
          const top = ground - spring * 0.62 - small - depth * 0.62;
          this.run(
            volute(x - side * small * 0.1, top - crest * 1.02, 34 * s, side > 0 ? Math.PI : 0, side > 0 ? -1.4 : 1.4),
            11 * s,
            2.7 * s,
            ['ambra', 'rosso'],
          );
          // A swag of lamps from the great arch out of the picture.
          const x0 = cx + side * (r + depth) * 0.86;
          const y0 = ground - spring - (r + depth) * 0.5;
          const far = side > 0 ? w + 20 : -20;
          for (const drop of [0, 44 * s]) {
            this.run(
              (t) => ({ x: x0 + (far - x0) * t, y: y0 - 90 * s * t + drop + Math.sin(t * Math.PI) * 74 * s }),
              19 * s,
              3.1 * s,
              drop === 0 ? ['rosso', 'ambra', 'verde', 'bianco', 'azzurro'] : ['bianco', 'ambra'],
            );
          }
        }
      }
    }

    // One word alone stands lower, where the arch is wide enough for it.
    const nameTop = ground - spring - r * (narrow ? 0.5 : this.words.length > 1 ? (short ? 0.7 : 0.63) : 0.42);
    const nameBottom = this.name(
      cx,
      nameTop,
      r * 2 * (narrow ? 0.8 : 0.77),
      h * (this.words.length > 1 ? (short ? 0.25 : 0.33) : 0.18),
    );
    this.placed({ nameBottom, radius: r, top: ground - spring - r });
    this.drawBase();
  }

  // ───────────── painting ─────────────

  private layer(): HTMLCanvasElement {
    const layer = document.createElement('canvas');
    layer.width = this.canvas.width;
    layer.height = this.canvas.height;
    return layer;
  }

  private drawBase(): void {
    const base = this.layer();
    const c = base.getContext('2d')!;
    c.scale(this.ratio, this.ratio);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(243, 236, 255, 0.34)';
    c.lineWidth = 2.2;
    c.stroke(this.wood);
    // The lamps before the lighting: dull glass.
    for (const lamp of this.lamps) {
      c.fillStyle = 'rgba(176, 160, 226, 0.85)';
      c.beginPath();
      c.arc(lamp.x, lamp.y, lamp.r * 0.8, 0, Math.PI * 2);
      c.fill();
    }
    this.base = base;
    this.layers = Array.from({ length: LAYERS }, () => this.layer());
    this.lamps.sort((a, b) => a.at - b.at);
    this.drawn = 0;
  }

  /** A lamp and its halo, drawn once per colour and size. */
  private sprite(color: LampColor, r: number): HTMLCanvasElement {
    const key = `${color}-${r.toFixed(1)}`;
    const ready = this.sprites.get(key);
    if (ready) return ready;
    const reach = r * 4.6;
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = Math.ceil(reach * 2 * this.ratio);
    const c = sprite.getContext('2d')!;
    c.scale(this.ratio, this.ratio);
    const halo = c.createRadialGradient(reach, reach, 0, reach, reach, reach);
    const hex = LAMPS[color];
    halo.addColorStop(0, `${hex}cc`);
    halo.addColorStop(0.24, `${hex}73`);
    halo.addColorStop(0.55, `${hex}1f`);
    halo.addColorStop(1, `${hex}00`);
    c.fillStyle = halo;
    c.fillRect(0, 0, reach * 2, reach * 2);
    c.fillStyle = hex;
    c.beginPath();
    c.arc(reach, reach, r, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255, 255, 255, 0.92)';
    c.beginPath();
    c.arc(reach, reach, r * 0.55, 0, Math.PI * 2);
    c.fill();
    this.sprites.set(key, sprite);
    return sprite;
  }

  private stamp(c: CanvasRenderingContext2D, lamp: Lamp, scale = 1): void {
    const sprite = this.sprite(lamp.color, lamp.r);
    const size = (sprite.width / this.ratio) * scale;
    c.drawImage(sprite, lamp.x - size / 2, lamp.y - size / 2, size, size);
  }

  /** Lights, once and for all, every lamp whose moment has come. */
  private lightUpTo(moment: number): void {
    while (this.drawn < this.lamps.length && this.lamps[this.drawn]!.at <= moment) {
      const lamp = this.lamps[this.drawn]!;
      const c = this.layers[this.drawn % LAYERS]!.getContext('2d')!;
      c.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      c.globalCompositeOperation = 'lighter';
      this.stamp(c, lamp);
      this.drawn++;
    }
  }

  private paint(alpha: readonly number[], fresh = 0): void {
    const c = this.context;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.base) c.drawImage(this.base, 0, 0);
    c.globalCompositeOperation = 'lighter';
    this.layers.forEach((layer, i) => {
      c.globalAlpha = alpha[i] ?? 1;
      if (c.globalAlpha > 0) c.drawImage(layer, 0, 0);
    });
    c.globalAlpha = 1;
    // The latest lamps to light flare up for an instant.
    if (fresh > 0) {
      c.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      for (let i = Math.max(0, this.drawn - fresh); i < this.drawn; i++) this.stamp(c, this.lamps[i]!, 2.1);
    }
  }

  private finish(): void {
    this.lightUpTo(2);
    this.on = true;
    this.paint([1, 1, 1]);
  }

  /** The lighting of the façade: every lamp in its turn, two winks, then a slow chase that settles. */
  light(): void {
    cancelAnimationFrame(this.frame);
    if (this.drawn > 0) this.drawBase();
    this.on = true;
    if (reducedMotion()) {
      this.finish();
      return;
    }
    this.began = 0;
    this.frame = requestAnimationFrame(this.step);
  }

  switchOff(): void {
    cancelAnimationFrame(this.frame);
    this.on = false;
    this.drawBase();
    this.paint([0, 0, 0]);
  }

  private readonly step = (now: number): void => {
    if (this.began === 0) this.began = now;
    const t = (now - this.began) / 1000;
    if (t < LIGHTING) {
      const before = this.drawn;
      this.lightUpTo(t / LIGHTING);
      this.paint([1, 1, 1], Math.max(24, (this.drawn - before) * 4));
    } else {
      this.lightUpTo(2);
      const after = t - LIGHTING;
      if (after < 0.5) {
        // Two winks of the whole façade.
        const wink = Math.floor(after / 0.125) % 2 === 0 ? 0.25 : 1;
        this.paint([wink, wink, wink]);
      } else if (after < CHASE) {
        const turn = Math.floor((after - 0.5) / 0.34);
        this.paint([0, 1, 2].map((i) => (i === turn % LAYERS ? 0.38 : 1)));
      } else {
        this.paint([1, 1, 1]);
        return;
      }
    }
    this.frame = requestAnimationFrame(this.step);
  };

  /** Without the lighting: the façade as it is before (dark) or after (all on). */
  show(lit: boolean): void {
    if (lit) this.finish();
    else this.paint([0, 0, 0]);
  }
}
