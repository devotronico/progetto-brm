/**
 * The façade at the head of each page: its lighting when the page opens, the switch that turns
 * every lamp of the page off and on, and, on the home page, the walk under the great arch: as
 * the page scrolls the façade comes closer until its opening is as large as the window, and
 * the piazza behind it fills the view.
 */
import { reducedMotion } from 'brm-web/src/ui/motion';
import { Facade, type Opening } from './facciata';

/** How much larger the façade is when the visitor is under the arch. */
const CLOSER = 2.1;
const clamp = (value: number): number => Math.min(1, Math.max(0, value));

function mountSwitch(facade: Facade): void {
  const button = document.querySelector<HTMLButtonElement>('[data-interruttore]');
  if (!button) return;
  const root = document.documentElement;
  const label = (): void => {
    button.textContent = facade.lit ? 'Spegni le luci' : 'Accendi le luci';
    root.classList.toggle('is-dark', !facade.lit);
  };
  button.addEventListener('click', () => {
    if (facade.lit) facade.switchOff();
    else facade.light();
    label();
  });
  button.hidden = false;
  label();
}

function mountWalk(hero: HTMLElement, canvas: HTMLElement, room: HTMLElement, opening: () => Opening | null): void {
  const scene = hero.querySelector<HTMLElement>('[data-scena]');
  const stage = hero.querySelector<HTMLElement>('[data-stage]');
  if (!scene || !stage) return;
  let asked = false;
  const place = (): void => {
    asked = false;
    const run = hero.offsetHeight - scene.offsetHeight;
    const gate = opening();
    if (run < 40 || !gate) {
      canvas.style.transform = canvas.style.opacity = room.style.opacity = '';
      stage.style.clipPath = stage.style.opacity = '';
      return;
    }
    const p = clamp((window.scrollY - hero.offsetTop) / run);
    const width = scene.clientWidth;
    const height = scene.clientHeight;
    const scale = 1 + CLOSER * p * p + 0.35 * p;
    const originY = height * 0.86;
    canvas.style.transformOrigin = `50% ${originY}px`;
    canvas.style.transform = `scale(${scale.toFixed(4)})`;
    canvas.style.opacity = (1 - clamp((p - 0.82) / 0.18)).toFixed(3);
    room.style.opacity = (1 - clamp(p / 0.26)).toFixed(3);
    room.style.pointerEvents = p > 0.2 ? 'none' : '';
    // The piazza is seen only through the opening, which grows with the façade.
    const radius = gate.radius * scale;
    const top = originY - (originY - gate.top) * scale;
    const side = width / 2 - radius;
    stage.style.opacity = clamp((p - 0.1) / 0.3).toFixed(3);
    stage.style.clipPath = `inset(${top.toFixed(1)}px ${side.toFixed(1)}px 0 round ${radius.toFixed(1)}px ${radius.toFixed(1)}px 0 0)`;
  };
  const ask = (): void => {
    if (asked) return;
    asked = true;
    requestAnimationFrame(place);
  };
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask);
  // Whoever comes back to the words with the keyboard finds them in view.
  room.addEventListener('focusin', () => {
    if (Number(room.style.opacity || 1) < 1) window.scrollTo({ top: 0 });
  });
  place();
}

export function mountScene(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-facciata]');
  const room = document.querySelector<HTMLElement>('[data-vano]');
  if (!canvas || !room) return;
  let gate: Opening | null = null;
  const facade = new Facade(canvas, (canvas.dataset['facciata'] ?? '').split(' '), (opening) => {
    gate = opening;
    room.style.setProperty('--nome-fine', `${Math.round(opening.nameBottom)}px`);
    room.style.setProperty('--vano', `${Math.round(opening.radius * 2)}px`);
  });
  if (window.scrollY > window.innerHeight * 0.5) facade.show(true);
  else {
    facade.show(false);
    window.setTimeout(() => facade.light(), reducedMotion() ? 0 : 350);
  }
  // The switch reads the state the opening leaves.
  window.setTimeout(() => mountSwitch(facade), 400);
  const hero = document.querySelector<HTMLElement>('[data-hero]');
  if (hero && !reducedMotion()) mountWalk(hero, canvas, room, () => gate);
}
