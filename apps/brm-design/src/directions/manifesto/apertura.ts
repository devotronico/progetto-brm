/**
 * The name of the game acted out by the type itself. The poster opens with CORTA as long as
 * MICCIA; the spark at its end burns back towards the word and the letters give way, from the
 * widest cut of the typeface to the narrowest, until CORTA is short. In the room it leaves,
 * the burst goes off and the four automata are slapped on the paper.
 */
import { Particles } from 'brm-web/src/fx/particles';
import { reducedMotion } from 'brm-web/src/ui/motion';
import { between, fontsReady, pick } from '../../shared/view';

/** As in home.css: the fuse needs the rest of the line. */
const LONG = 113;
const SHORT = 62;
const BURN = 1500;
const DELAY = 500;
const INKS = ['#1a1580', '#d4002a', '#d4002a', '#fffef8'];

export function mountHero(hero: HTMLElement): void {
  const word = hero.querySelector<HTMLElement>('[data-corta]');
  const spark = hero.querySelector<SVGGElement>('[data-spark]');
  const canvas = hero.querySelector<HTMLCanvasElement>('[data-hero-fx]');
  const cast = hero.querySelector<HTMLElement>('[data-cast]');
  const settle = (): void => {
    hero.classList.add('is-burnt');
    cast?.classList.add('is-in');
  };
  if (!word || !spark || !canvas || reducedMotion() || window.scrollY > window.innerHeight * 0.5) {
    settle();
    return;
  }

  void fontsReady(['900 1em "Archivo Variable"']).then(() => {
    const particles = new Particles(canvas, 1.5);
    const tip = (): { x: number; y: number } => {
      const box = canvas.getBoundingClientRect();
      const at = spark.getBoundingClientRect();
      return { x: at.left + at.width / 2 - box.left, y: at.top + at.height / 2 - box.top };
    };
    const scraps = (count: number, speed: number, life: number, size: number): void => {
      const { x, y } = tip();
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const push = between(0.3, 1) * speed;
        particles.add({
          x,
          y,
          vx: Math.cos(angle) * push,
          vy: Math.sin(angle) * push - speed * 0.3,
          life: between(0.5, 1) * life,
          size: between(0.6, 1.2) * size,
          color: pick(INKS),
          gravity: 520,
          drag: 1.1,
          shape: 'chip',
          spin: between(-9, 9),
        });
      }
    };

    let began = 0;
    const burn = (now: number): void => {
      if (began === 0) began = now;
      const t = Math.min(1, (now - began) / BURN);
      // The fuse burns evenly, with a last hurry.
      const eased = t < 0.7 ? t * 0.86 : 0.602 + (1 - (1 - (t - 0.7) / 0.3) ** 2) * 0.398;
      word.style.fontStretch = `${(LONG + (SHORT - LONG) * eased).toFixed(2)}%`;
      scraps(2, 190, 0.6, 7);
      if (t < 1) {
        requestAnimationFrame(burn);
        return;
      }
      word.style.fontStretch = '';
      scraps(70, 640, 1.3, 13);
      settle();
    };
    window.setTimeout(() => requestAnimationFrame(burn), DELAY);
  });
}
