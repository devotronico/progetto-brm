/**
 * The posters go up on the wall: the first time one comes into view it unrolls downwards
 * from its top edge, the roll of paper running ahead of it.
 */
import { reducedMotion } from 'brm-web/src/ui/motion';
import { onceInView } from '../../shared/view';

const SPEED = 1700;

function paste(poster: HTMLElement): void {
  poster.classList.remove('is-waiting');
  if (reducedMotion()) return;
  const height = poster.offsetHeight;
  // Only what the window can show: the rest of a long poster is already there.
  const run = Math.min(height, window.innerHeight * 1.15);
  const duration = Math.max(450, (run / SPEED) * 1000);
  const easing = 'cubic-bezier(0.35, 0, 0.35, 1)';
  const cut = (left: number): string => `inset(-1rem -2rem ${left}px -2rem)`;
  const open = poster.animate([{ clipPath: cut(height - 24) }, { clipPath: cut(Math.max(-30, height - run)) }], {
    duration,
    easing,
  });
  const roll = document.createElement('div');
  roll.className = 'rullo';
  roll.setAttribute('aria-hidden', 'true');
  poster.append(roll);
  roll.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${run - 24}px)` }], {
    duration,
    easing,
    fill: 'both',
  });
  roll.style.top = '0';
  void open.finished.finally(() => roll.remove());
}

export function pastePosters(posters: Iterable<HTMLElement>): void {
  if (reducedMotion()) return;
  const waiting = [...posters].filter((poster) => poster.getBoundingClientRect().top > window.innerHeight * 0.75);
  for (const poster of waiting) poster.classList.add('is-waiting');
  onceInView(waiting, (poster) => paste(poster as HTMLElement), '0px 0px -12% 0px');
}
