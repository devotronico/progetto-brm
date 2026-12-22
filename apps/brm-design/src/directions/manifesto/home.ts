import { mountArenas } from 'brm-web/src/arenas/tabs';
import { decoratePickups } from 'brm-web/src/ui/decorate';
import { mountPractice } from '../../shared/practice';
import { worldPicture } from '../../shared/screens';
import { onceInView } from '../../shared/view';
import { mountHero } from './apertura';
import { mountCommon } from './comune';
import './home.css';
import { register } from './registro';

/** Beside the programme, the picture of the world pointed at. */
function mountProgramme(): void {
  const section = document.getElementById('avventura');
  const text = section?.querySelector('.teaser__text');
  const route = section?.querySelector('.route');
  if (!text || !route) return;
  const photo = document.createElement('div');
  photo.className = 'programma__foto';
  photo.setAttribute('aria-hidden', 'true');
  const image = document.createElement('img');
  image.alt = '';
  image.width = 1600;
  image.height = 900;
  photo.append(image);
  text.append(photo);

  const stops = [...route.querySelectorAll<HTMLElement>('.route__stop')];
  let shown = -1;
  const show = (index: number): void => {
    if (index === shown || index < 0) return;
    const first = shown < 0;
    shown = index;
    stops.forEach((stop, i) => stop.classList.toggle('is-shown', i === index));
    image.src = worldPicture(index + 1);
    if (!first) register(photo);
  };
  const point = (event: Event): void => show(stops.indexOf((event.target as Element).closest('.route__stop')!));
  route.addEventListener('pointerover', point);
  route.addEventListener('focusin', point);
  show(2);
}

/** Every arena goes to print when its tab is chosen. */
function printArenas(root: HTMLElement): void {
  const watcher = new MutationObserver((changes) => {
    for (const { target } of changes) {
      const panel = target as HTMLElement;
      const shot = panel.querySelector<HTMLElement>('.arena__shot');
      if (!panel.hidden && shot) register(shot);
    }
  });
  root.querySelectorAll('[data-arena]').forEach((panel) => watcher.observe(panel, { attributeFilter: ['hidden'] }));
}

const hero = document.querySelector<HTMLElement>('[data-hero]');
if (hero) mountHero(hero);
mountPractice();
decoratePickups(document);
mountProgramme();
const arenas = document.querySelector<HTMLElement>('[data-arenas]');
if (arenas) {
  mountArenas(arenas);
  printArenas(arenas);
}
mountCommon();
onceInView(document.querySelectorAll('[data-registro], .programma__foto'), (photo) => register(photo as HTMLElement));
