/**
 * The one orchestrated moment of the page. When the page opens, the fuse of the logo is
 * long: it runs off over the sky of the hero, and a spark burns along it towards the
 * word CORTA, shedding sparks, until only the logo's own short stub is left (the game's
 * name, «short fuse», acted out). Then the festival's fireworks go off over the stage.
 *
 * With reduced motion, or when the logo is not on screen at load, the logo simply shows
 * its short fuse, as in the game.
 */
import { SEATS } from 'brm-web/src/content/game';
import { Particles } from 'brm-web/src/fx/particles';
import { reducedMotion } from 'brm-web/src/ui/motion';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The rope of the game's logo (apps/brm-game/src/app/ui/widgets.ts), in the 120 × 80 box of the fuse. */
const STUB = 'M6 66C30 72 40 34 60 40s24 18 44-12';
/** Where the game puts the spark, at the free end of STUB. */
const STUB_SPARK = 'translate(104 27)';
/** The same rope before it has burnt: past the stub it loops once and wanders off up to the right. */
const LONG_ROPE = `${STUB}C124-2 150-34 196-34S262 8 300-12S338-92 296-102S246-58 274-36S360-30 420-78S520-170 620-150S760-70 880-118S1040-210 1210-170S1420-110 1640-190`;

/** Burning speed, in CSS pixels per second, and the bounds of the whole burn. */
const BURN_SPEED = 560;
const BURN_MIN = 1.1;
const BURN_MAX = 2.1;
/** Pause between the rope appearing and the spark setting off, in ms. */
const BURN_DELAY = 450;
/** Seconds a rocket takes to climb; launched this early, it bursts as the spark arrives. */
const ROCKET_CLIMB = 0.62;

const between = (min: number, max: number): number => min + Math.random() * (max - min);
const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

interface Parts {
  readonly hero: HTMLElement;
  readonly logo: HTMLElement;
  readonly fuse: SVGSVGElement;
  readonly rope: SVGGElement;
  readonly spark: SVGGElement;
  readonly canvas: HTMLCanvasElement;
  readonly flash: HTMLElement | null;
}

function findParts(hero: HTMLElement): Parts | null {
  const logo = hero.querySelector<HTMLElement>('[data-logo]');
  const fuse = hero.querySelector<SVGSVGElement>('[data-fuse]');
  const rope = fuse?.querySelector<SVGGElement>('[data-rope]');
  const spark = fuse?.querySelector<SVGGElement>('[data-spark]');
  const canvas = hero.querySelector<HTMLCanvasElement>('[data-hero-fx]');
  if (!logo || !fuse || !rope || !spark || !canvas) return null;
  return { hero, logo, fuse, rope, spark, canvas, flash: hero.querySelector<HTMLElement>('[data-hero-flash]') };
}

function onScreen(element: Element): boolean {
  const box = element.getBoundingClientRect();
  return box.bottom > 0 && box.top < window.innerHeight;
}

interface Mapping {
  /** A point of the fuse's user space on the hero's canvas, in CSS pixels. */
  readonly at: (x: number, y: number) => DOMPoint;
  /** CSS pixels per unit of the fuse's user space. */
  readonly scale: number;
}

/**
 * How the fuse's user space lands on the canvas, the logo's CSS rotation included. It is
 * measured with an invisible probe and getBoundingClientRect, which every engine computes
 * through CSS transforms; getScreenCTM leaves them out in some Safari and older Firefox
 * versions. The burn lasts two seconds at most and the logo does not move meanwhile.
 */
function measure(fuse: SVGSVGElement, canvas: HTMLCanvasElement): Mapping {
  const probe = document.createElementNS(SVG_NS, 'circle');
  probe.setAttribute('r', '10');
  probe.setAttribute('fill', 'none');
  fuse.append(probe);
  const box = canvas.getBoundingClientRect();
  const centre = (x: number, y: number): DOMPoint => {
    probe.setAttribute('cx', String(x));
    probe.setAttribute('cy', String(y));
    const rect = probe.getBoundingClientRect();
    return new DOMPoint(rect.left + rect.width / 2 - box.left, rect.top + rect.height / 2 - box.top);
  };
  const origin = centre(0, 0);
  const alongX = centre(100, 0);
  const alongY = centre(0, 100);
  probe.remove();
  const a = (alongX.x - origin.x) / 100;
  const b = (alongX.y - origin.y) / 100;
  const c = (alongY.x - origin.x) / 100;
  const d = (alongY.y - origin.y) / 100;
  return {
    at: (x, y) => new DOMPoint(origin.x + a * x + c * y, origin.y + b * x + d * y),
    scale: Math.hypot(a, b),
  };
}

/** Waits for the display font (the logo's size depends on it), but not forever. */
function fontsReady(timeout: number): Promise<void> {
  const ready = document.fonts.load('1em "Titan One"').then(
    () => undefined,
    () => undefined,
  );
  return Promise.race([ready, new Promise<void>((resolve) => window.setTimeout(resolve, timeout))]);
}

export function mountHero(hero: HTMLElement): void {
  const parts = findParts(hero);
  if (!parts || reducedMotion() || !onScreen(parts.logo)) return;
  void fontsReady(900).then(() => {
    // The page may have moved meanwhile (restored scroll, a link to a section).
    if (!reducedMotion() && onScreen(parts.logo)) light(parts);
  });
}

function light(parts: Parts): void {
  const { hero, fuse, rope, spark } = parts;
  const paths = [...rope.querySelectorAll('path')];
  const guide = paths[0];
  if (!guide) return;

  // Measure the stub, then swap the rope for the long one.
  const stubLength = guide.getTotalLength();
  for (const path of paths) path.setAttribute('d', LONG_ROPE);
  const total = guide.getTotalLength();

  // The rope shows from its start to the spark: a mask with one dash that shortens.
  const mask = document.createElementNS(SVG_NS, 'mask');
  mask.id = 'fuse-burn';
  mask.setAttribute('maskUnits', 'userSpaceOnUse');
  mask.setAttribute('x', '-100');
  mask.setAttribute('y', '-400');
  mask.setAttribute('width', '2000');
  mask.setAttribute('height', '600');
  const reveal = document.createElementNS(SVG_NS, 'path');
  reveal.setAttribute('d', LONG_ROPE);
  reveal.setAttribute('fill', 'none');
  reveal.setAttribute('stroke', '#fff');
  reveal.setAttribute('stroke-width', '16');
  mask.append(reveal);
  fuse.prepend(mask);
  rope.setAttribute('mask', 'url(#fuse-burn)');

  // Light the rope where it enters the visible part of the hero, so the whole burn is on screen.
  const map = measure(fuse, parts.canvas);
  const onCanvas = (length: number): DOMPoint => {
    const point = guide.getPointAtLength(length);
    return map.at(point.x, point.y);
  };
  const box = parts.canvas.getBoundingClientRect();
  const margin = 18;
  const left = Math.max(0, -box.left) + margin;
  const right = Math.min(box.width, window.innerWidth - box.left) - margin;
  const top = Math.max(0, -box.top) + margin;
  let start = stubLength;
  for (let length = total; length > stubLength; length -= 6) {
    const p = onCanvas(length);
    if (p.x > left && p.x < right && p.y > top) {
      start = length;
      break;
    }
  }
  const seconds = Math.min(BURN_MAX, Math.max(BURN_MIN, ((start - stubLength) * map.scale) / BURN_SPEED));

  const placeSpark = (length: number): void => {
    const point = guide.getPointAtLength(length);
    spark.setAttribute('transform', `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)})`);
    reveal.setAttribute('stroke-dasharray', `${length.toFixed(2)} ${total.toFixed(2)}`);
  };
  placeSpark(start);
  hero.classList.add('is-lighting');

  const particles = new Particles(parts.canvas, 1.5);

  const shed = (length: number): void => {
    const p = onCanvas(length);
    for (let i = 0; i < 3; i++) {
      particles.add({
        x: p.x,
        y: p.y,
        vx: between(-70, 70),
        vy: between(-90, 20),
        life: between(0.3, 0.65),
        size: between(0.9, 1.8),
        color: pick(['#ffd23f', '#ff7a2f', '#fff4dc']),
        gravity: 260,
        drag: 1.4,
        twinkle: true,
      });
    }
  };

  let launched = false;
  let began = 0;
  const burn = (now: number): void => {
    if (began === 0) began = now;
    const t = Math.min(1, (now - began) / 1000 / seconds);
    const length = start - (start - stubLength) * t;
    placeSpark(length);
    shed(length);
    if (!launched && (1 - t) * seconds <= ROCKET_CLIMB) {
      launched = true;
      fireworks(parts, particles);
    }
    if (t < 1) {
      requestAnimationFrame(burn);
      return;
    }
    // Back to the game's own logo, exactly.
    rope.removeAttribute('mask');
    mask.remove();
    for (const path of paths) path.setAttribute('d', STUB);
    spark.setAttribute('transform', STUB_SPARK);
    hero.classList.remove('is-lighting');
    if (!launched) fireworks(parts, particles);
  };
  window.setTimeout(() => requestAnimationFrame(burn), BURN_DELAY);
}

/** A salvo over the stage: rockets climb from below and burst in the colours of the four seats. */
function fireworks(parts: Parts, particles: Particles): void {
  const box = parts.canvas.getBoundingClientRect();
  const width = box.width;
  const height = box.height;
  const narrow = width < 640;
  const scale = Math.min(1.25, Math.max(0.62, width / 1280));
  const shots: readonly (readonly [number, number])[] = narrow
    ? [
        [0.24, 0.3],
        [0.76, 0.24],
        [0.5, 0.14],
      ]
    : [
        [0.15, 0.3],
        [0.84, 0.24],
        [0.32, 0.13],
        [0.66, 0.12],
        [0.92, 0.46],
      ];
  shots.forEach(([fx, fy], index) => {
    const look = SEATS[index % SEATS.length]!;
    const palette = [look.color, look.light, '#fff4dc', look.color];
    window.setTimeout(() => rocket(fx * width, fy * height, palette, index === 0), index * 240);
  });

  function rocket(x: number, y: number, palette: readonly string[], first: boolean): void {
    const fromX = x + between(-0.04, 0.04) * width;
    const fromY = height + 8;
    particles.add({
      x: fromX,
      y: fromY,
      vx: (x - fromX) / ROCKET_CLIMB,
      vy: (y - fromY) / ROCKET_CLIMB,
      life: ROCKET_CLIMB,
      size: 2.2,
      color: '#ffe9b0',
      shape: 'streak',
      trail: {
        every: 0.018,
        make: (p) => ({
          x: p.x,
          y: p.y,
          vx: between(-18, 18),
          vy: between(10, 50),
          life: between(0.25, 0.5),
          size: between(0.8, 1.5),
          color: pick(['#ffd23f', '#ff7a2f']),
          gravity: 140,
          drag: 1.5,
          twinkle: true,
        }),
      },
      onEnd: (p) => burst(p.x, p.y, palette, first),
    });
  }

  function burst(x: number, y: number, palette: readonly string[], first: boolean): void {
    glow(x / width);
    if (first) jolt(parts.logo);
    const count = narrow ? 56 : 78;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + between(-0.05, 0.05);
      const speed = between(150, 330) * scale;
      particles.add({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: between(1.05, 1.75),
        size: between(1.3, 2.3) * Math.max(0.8, scale),
        color: pick(palette),
        gravity: 95,
        drag: 1.25,
        twinkle: i % 3 === 0,
      });
    }
    for (let i = 0; i < 18; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = between(30, 110) * scale;
      particles.add({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: between(0.5, 0.9),
        size: between(0.9, 1.4),
        color: '#ffffff',
        gravity: 40,
        drag: 1.8,
        twinkle: true,
      });
    }
  }

  function glow(at: number): void {
    const flash = parts.flash;
    if (!flash) return;
    flash.style.setProperty('--at', `${(at * 100).toFixed(1)}%`);
    flash.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.12 }, { opacity: 0 }], {
      duration: 900,
      easing: 'ease-out',
    });
  }
}

/** The logo jumps when the first rocket bursts. */
function jolt(logo: HTMLElement): void {
  logo.animate(
    [
      { transform: 'rotate(-4deg) scale(1)' },
      { transform: 'rotate(-3deg) scale(1.045)', offset: 0.35 },
      { transform: 'rotate(-4deg) scale(1)' },
    ],
    { duration: 420, easing: 'cubic-bezier(0.2, 1.5, 0.4, 1)' },
  );
}
