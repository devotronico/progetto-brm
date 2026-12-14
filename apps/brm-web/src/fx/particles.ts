/**
 * A tiny particle system on a 2D canvas, for the fireworks of the hero and the sparks and
 * splinters of the practice field. Coordinates are CSS pixels of the canvas. The animation
 * loop runs only while there are particles, and stops by itself when the last one fades.
 */

export type ParticleShape = 'glow' | 'streak' | 'chip';

export interface ParticleInit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds. */
  life: number;
  /** Radius of a glow, width of a streak, side of a chip; CSS pixels. */
  size: number;
  color: string;
  /** Pixels per second squared, downwards. */
  gravity?: number;
  /** Share of the speed lost per second (0 = none). */
  drag?: number;
  shape?: ParticleShape;
  /** Radians per second, for chips. */
  spin?: number;
  /** Flickers while it fades, like glitter. */
  twinkle?: boolean;
  /** Called once when the particle dies (a rocket bursting, for instance). */
  onEnd?: (particle: Particle) => void;
  /** Leaves a particle behind every `every` seconds. */
  trail?: { readonly every: number; readonly make: (particle: Particle) => ParticleInit };
}

export interface Particle extends Required<Omit<ParticleInit, 'onEnd' | 'trail'>> {
  readonly span: number;
  angle: number;
  untilTrail: number;
  readonly onEnd: ParticleInit['onEnd'];
  readonly trail: ParticleInit['trail'];
}

/** Longest step the simulation takes, so a slow frame does not throw particles across the screen. */
const MAX_STEP = 1 / 30;

export class Particles {
  private readonly context: CanvasRenderingContext2D;
  private items: Particle[] = [];
  private frameId = 0;
  private last = 0;
  private width = 0;
  private height = 0;
  private ratio = 1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly maxRatio = 2,
  ) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Particles: no 2D context');
    this.context = context;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.watchRatio();
  }

  /** A move to a screen with another pixel ratio changes no CSS size, so it is watched apart. */
  private watchRatio(): void {
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    query.addEventListener(
      'change',
      () => {
        this.resize();
        this.watchRatio();
      },
      { once: true },
    );
  }

  get count(): number {
    return this.items.length;
  }

  add(init: ParticleInit): void {
    this.items.push({
      gravity: 0,
      drag: 0,
      shape: 'glow',
      spin: 0,
      twinkle: false,
      ...init,
      span: init.life,
      angle: Math.random() * Math.PI * 2,
      untilTrail: init.trail?.every ?? 0,
      onEnd: init.onEnd,
      trail: init.trail,
    });
    if (this.frameId === 0) {
      this.last = performance.now();
      this.frameId = requestAnimationFrame(this.frame);
    }
  }

  clear(): void {
    this.items = [];
    this.context.clearRect(0, 0, this.width, this.height);
  }

  private resize(): void {
    const box = this.canvas.getBoundingClientRect();
    this.ratio = Math.min(this.maxRatio, window.devicePixelRatio || 1);
    this.width = box.width;
    this.height = box.height;
    this.canvas.width = Math.max(1, Math.round(box.width * this.ratio));
    this.canvas.height = Math.max(1, Math.round(box.height * this.ratio));
    this.context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
  }

  private readonly frame = (now: number): void => {
    const step = Math.min(MAX_STEP, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.update(step);
    this.draw();
    this.frameId = this.items.length > 0 ? requestAnimationFrame(this.frame) : 0;
  };

  private update(step: number): void {
    const born: ParticleInit[] = [];
    const ended: Particle[] = [];
    for (const p of this.items) {
      p.life -= step;
      const keep = Math.max(0, 1 - p.drag * step);
      p.vx *= keep;
      p.vy = p.vy * keep + p.gravity * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.angle += p.spin * step;
      if (p.trail && p.life > 0) {
        p.untilTrail -= step;
        if (p.untilTrail <= 0) {
          p.untilTrail += p.trail.every;
          born.push(p.trail.make(p));
        }
      }
      if (p.life <= 0) ended.push(p);
    }
    if (ended.length > 0) this.items = this.items.filter((p) => p.life > 0);
    for (const p of ended) p.onEnd?.(p);
    for (const init of born) this.add(init);
  }

  private draw(): void {
    const c = this.context;
    c.clearRect(0, 0, this.width, this.height);

    // Splinters first, as solid bits; then the light, added on top.
    c.globalCompositeOperation = 'source-over';
    for (const p of this.items) {
      if (p.shape !== 'chip') continue;
      c.globalAlpha = Math.min(1, (p.life / p.span) * 3);
      c.fillStyle = p.color;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.angle);
      c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      c.restore();
    }

    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    for (const p of this.items) {
      if (p.shape === 'chip') continue;
      let alpha = Math.min(1, (p.life / p.span) * 1.6);
      if (p.twinkle) alpha *= 0.35 + Math.random() * 0.65;
      c.globalAlpha = alpha;
      if (p.shape === 'streak') {
        c.strokeStyle = p.color;
        c.lineWidth = p.size;
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
        c.stroke();
      } else {
        c.fillStyle = p.color;
        c.globalAlpha = alpha * 0.22;
        c.beginPath();
        c.arc(p.x, p.y, p.size * 2.6, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = alpha;
        c.beginPath();
        c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }
}
