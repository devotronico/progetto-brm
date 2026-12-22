/** The nine worlds as a board game: a winding path of tiles, with Rosso as the pawn. */
import { reducedMotion } from 'brm-web/src/ui/motion';
import { worldPicture } from '../../shared/screens';

const STEP = 170;

export function mountPath(): void {
  const route = document.querySelector<HTMLElement>('.route');
  if (!route) return;
  const stops = [...route.querySelectorAll<HTMLElement>('.route__stop')];
  stops.forEach((stop, i) => {
    const image = document.createElement('img');
    image.className = 'route__foto';
    image.alt = '';
    image.loading = 'lazy';
    image.src = worldPicture(i + 1);
    stop.querySelector('a')?.prepend(image);
  });

  const pawn = document.createElement('li');
  pawn.className = 'pedina';
  pawn.setAttribute('role', 'presentation');
  pawn.setAttribute('aria-hidden', 'true');
  route.append(pawn);
  let at = 0;
  let goal = 0;
  let timer = 0;
  const stand = (): void => {
    const stop = stops[at];
    if (!stop) return;
    pawn.style.transform = `translate(${stop.offsetLeft + stop.offsetWidth - pawn.offsetWidth * 0.86}px, ${stop.offsetTop + stop.offsetHeight - pawn.offsetHeight * 1.02}px)`;
  };
  // One tile at a time along the path, never straight to the goal.
  const walk = (): void => {
    if (at === goal) {
      timer = 0;
      pawn.classList.remove('is-walking');
      return;
    }
    pawn.classList.add('is-walking');
    at += Math.sign(goal - at);
    stand();
    timer = window.setTimeout(walk, STEP);
  };
  const send = (event: Event): void => {
    const stop = (event.target as Element).closest<HTMLElement>('.route__stop');
    if (!stop) return;
    goal = stops.indexOf(stop);
    if (reducedMotion()) {
      at = goal;
      stand();
    } else if (timer === 0) walk();
  };
  route.addEventListener('pointerover', send);
  route.addEventListener('focusin', send);
  new ResizeObserver(stand).observe(route);
}
