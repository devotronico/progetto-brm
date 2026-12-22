/** The burst behind the automata, drawn once: a jagged star with a halftone edge. */
import { onceInView } from '../../shared/view';

function star(points: number, outer: number, inner: number, wobble: number): string {
  const steps: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const angle = (i / (points * 2)) * Math.PI * 2;
    // Uneven on purpose, always the same way.
    const radius = (i % 2 === 0 ? outer : inner) + Math.sin(i * 2.7) * wobble;
    steps.push(`${(Math.cos(angle) * radius).toFixed(1)} ${(Math.sin(angle) * radius).toFixed(1)}`);
  }
  return `M${steps.join('L')}Z`;
}

function halftone(): string {
  const step = 4.4;
  let dots = '';
  for (let y = -100; y <= 100; y += step) {
    for (let x = -100; x <= 100; x += step) {
      const odd = Math.round((y + 100) / step) % 2 === 1;
      const cx = odd ? x + step / 2 : x;
      const distance = Math.hypot(cx, y);
      if (distance < 26 || distance > 66) continue;
      const r = ((distance - 26) / 40) * 2.1;
      dots += `<circle cx="${cx.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}"/>`;
    }
  }
  return dots;
}

export function drawBurst(holder: Element): void {
  holder.innerHTML = `<path class="botto__fuori" d="${star(18, 96, 70, 5)}"/>
    <path class="botto__dentro" d="${star(18, 78, 56, 4)}"/>
    <clipPath id="botto-dentro"><path d="${star(18, 78, 56, 4)}"/></clipPath>
    <g class="botto__punti" clip-path="url(#botto-dentro)">${halftone()}</g>`;
}

export function mountCast(): void {
  document.querySelectorAll('[data-botto]').forEach(drawBurst);
  onceInView(document.querySelectorAll('.page-head [data-cast]'), (cast) => cast.classList.add('is-in'), '0px');
}
