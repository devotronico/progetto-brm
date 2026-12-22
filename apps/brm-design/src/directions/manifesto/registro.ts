/**
 * Four-colour printing, badly in register and then well: a picture first shows as its cyan,
 * magenta and yellow plates, each a little off, and the plates slide home. Real separations:
 * `lighten` with the ink's colour keeps one channel of the picture, `multiply` puts the three
 * back together into the original.
 */
import { reducedMotion } from 'brm-web/src/ui/motion';

const PLATES = [
  { ink: '#0ff', x: -26, y: 8 },
  { ink: '#f0f', x: 22, y: -12 },
  { ink: '#ff0', x: 6, y: 20 },
];
const DURATION = 900;

export function register(holder: HTMLElement): void {
  const image = holder.querySelector('img');
  if (!image || reducedMotion()) return;
  const run = (): void => {
    holder.classList.add('registro');
    holder.querySelectorAll('.registro__lastra').forEach((old) => old.remove());
    image.style.visibility = 'hidden';
    const source = `url("${image.currentSrc}")`;
    const moves = PLATES.map(({ ink, x, y }, i) => {
      const plate = document.createElement('span');
      plate.className = 'registro__lastra';
      plate.setAttribute('aria-hidden', 'true');
      plate.style.backgroundImage = source;
      plate.style.backgroundColor = ink;
      holder.append(plate);
      const away = `translate(${x}px, ${y}px)`;
      const move = plate.animate(
        [
          { opacity: 0, transform: away },
          { opacity: 1, transform: away, offset: 0.12 + i * 0.14 },
          { opacity: 1, transform: away, offset: 0.55 },
          { opacity: 1, transform: 'none' },
        ],
        { duration: DURATION, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'both' },
      );
      return move.finished.then(() => plate);
    });
    void Promise.allSettled(moves).then((done) => {
      image.style.visibility = '';
      for (const plate of done) if (plate.status === 'fulfilled') plate.value.remove();
    });
  };
  if (image.complete && image.naturalWidth > 0) run();
  else {
    image.loading = 'eager';
    image.addEventListener('load', run, { once: true });
  }
}
