/** The nine worlds as a board game: a winding path of tiles, with Rosso as the pawn. */
import { reducedMotion } from '../ui/motion';

/** From one tile to the next, in ms: as the transition of .pawn (src/styles/route.css). */
const STEP = 170;

export function mountPath(): void {
  const route = document.querySelector<HTMLElement>('.route');
  if (!route) return;
  const stops = [...route.querySelectorAll<HTMLElement>('.route__stop')];

  const pawn = document.createElement('li');
  pawn.className = 'pawn';
  pawn.setAttribute('role', 'presentation');
  pawn.setAttribute('aria-hidden', 'true');
  route.append(pawn);
  let at = 0;
  let goal = 0;
  let timer = 0;
  const stand = (): void => {
    const stop = stops[at];
    if (!stop) return;
    // On the right of the picture, off the name of the world.
    const shot = stop.querySelector<HTMLElement>('.route__shot')?.offsetHeight ?? stop.offsetHeight;
    const x = stop.offsetLeft + stop.offsetWidth - pawn.offsetWidth * 0.9;
    const y = stop.offsetTop + shot - pawn.offsetHeight * 0.92;
    pawn.style.transform = `translate(${x}px, ${y}px)`;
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
