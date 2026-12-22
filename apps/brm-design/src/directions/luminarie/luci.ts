/**
 * Lamps around things: a batten that follows the edge of an element, with lamps in four
 * colours. The lamps are dashes of no length with round caps, so a frame of any size is a
 * handful of paths; pointing at it makes them run by moving the dashes one lamp at a time.
 */
import { onceInView } from '../../shared/view';
import { LAMPS } from './facciata';

export type Shape = 'rect' | 'arch' | 'portal' | 'ring' | 'pill';

function outline(width: number, height: number, shape: Shape): string {
  if (shape === 'rect') return `M0 ${height}V0H${width}V${height}Z`;
  if (shape === 'ring') {
    const r = Math.min(width, height) / 2;
    return `M${width / 2} ${height / 2 - r}a${r} ${r} 0 1 1 -0.01 0Z`;
  }
  if (shape === 'pill') {
    const r = height / 2;
    return `M${r} 0H${width - r}A${r} ${r} 0 0 1 ${width - r} ${height}H${r}A${r} ${r} 0 0 1 ${r} 0Z`;
  }
  // As the corners cut by the styles: a round arch, or a flat one.
  const rise = shape === 'portal' ? Math.min(width / 2, height * 0.6) : height * 0.34;
  return `M0 ${height}V${rise}A${width / 2} ${rise} 0 0 1 ${width} ${rise}V${height}Z`;
}

interface FrameOptions {
  readonly colors?: readonly string[];
  /** Distance between two lamps, in px. */
  readonly gap?: number;
  /** What the lamps go around, when it is not the host itself. */
  readonly around?: HTMLElement;
}

const PALETTE = [LAMPS.ambra, LAMPS.rosso, LAMPS.bianco, LAMPS.verde];

export function lampFrame(host: HTMLElement, shape: Shape, options: FrameOptions = {}): SVGSVGElement {
  const { colors = PALETTE, gap: spacing = 21, around = host } = options;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', spacing < 18 ? 'luci luci--fini' : 'luci');
  svg.setAttribute('aria-hidden', 'true');
  const draw = (): void => {
    const width = around.offsetWidth;
    const height = around.offsetHeight;
    if (width === 0 || height === 0) return;
    const d = outline(width, height, shape);
    const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    probe.setAttribute('d', d);
    const total = probe.getTotalLength();
    const lamps = Math.max(1, Math.round(total / spacing / colors.length)) * colors.length;
    const gap = total / lamps;
    const turn = gap * colors.length;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.style.setProperty('--giro', `${turn.toFixed(3)}px`);
    svg.style.setProperty('--passi', String(colors.length));
    const strand = (name: string, color: string, i: number): string =>
      `<path class="${name}" d="${d}" stroke="${color}" stroke-dasharray="0 ${turn.toFixed(3)}" style="--da:${(-gap * i).toFixed(3)}px"/>`;
    svg.innerHTML = `<path class="luci__legno" d="${d}"/>
      <path class="luci__vetro" d="${d}" stroke-dasharray="0 ${gap.toFixed(3)}"/>
      <g class="luci__accese">
        <g class="luci__aloni">${colors.map((color, i) => strand('luci__alone', color, i)).join('')}</g>
        ${colors.map((color, i) => strand('luci__lampada', color, i)).join('')}
        <path class="luci__filo" d="${d}" stroke-dasharray="0 ${gap.toFixed(3)}"/>
      </g>`;
  };
  host.append(svg);
  new ResizeObserver(draw).observe(around);
  return svg;
}

const petal = (angle: number, inner: number, outer: number, width: number): string => {
  const at = (r: number, a: number): string => `${(Math.cos(a) * r).toFixed(1)} ${(-Math.sin(a) * r).toFixed(1)}`;
  return `M${at(inner, angle)}C${at(inner + 10, angle + width)} ${at(outer - 6, angle + width)} ${at(outer, angle)}C${at(outer - 6, angle - width)} ${at(inner + 10, angle - width)} ${at(inner, angle)}`;
};

/** The crest over a section's title: a fan of petals and two swags, a façade in small. */
export function crest(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'luci cimasa');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '-230 -78 460 84');
  const strands: [d: string, color: string][] = [
    ['M-30 0A30 30 0 0 1 30 0', LAMPS.ambra],
    ['M-15 0A15 15 0 0 1 15 0', LAMPS.rosso],
  ];
  for (let i = 0; i < 7; i++) {
    const angle = (Math.PI * (i + 0.5)) / 7;
    strands.push([petal(angle, 37, 72, 0.17), i % 2 === 0 ? LAMPS.verde : LAMPS.bianco]);
  }
  for (const side of [-1, 1]) {
    strands.push([
      `M${side * 36} 0C${side * 80} 0 ${side * 90} -30 ${side * 122} -30C${side * 146} -30 ${side * 148} -4 ${side * 128} -6C${side * 116} -8 ${side * 120} -22 ${side * 130} -18`,
      LAMPS.ambra,
    ]);
    strands.push([`M${side * 74} 0C${side * 130} 6 ${side * 176} -2 ${side * 226} -14`, LAMPS.azzurro]);
  }
  svg.innerHTML = `${strands.map(([d]) => `<path class="luci__legno" d="${d}"/><path class="luci__vetro" d="${d}" stroke-dasharray="0 8.6"/>`).join('')}
    <g class="luci__accese">
      <g class="luci__aloni">${strands.map(([d, color]) => `<path class="luci__alone" d="${d}" stroke="${color}" stroke-dasharray="0 8.6"/>`).join('')}</g>
      ${strands.map(([d, color]) => `<path class="luci__lampada" d="${d}" stroke="${color}" stroke-dasharray="0 8.6"/>`).join('')}
    </g>`;
  return svg;
}

/** Every string of lamps lights the first time it comes into view. */
export function lightWhenSeen(root: ParentNode = document): void {
  onceInView(root.querySelectorAll('.luci'), (luci) => luci.classList.add('is-on'), '0px 0px -14% 0px');
}
