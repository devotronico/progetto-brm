/**
 * Every title waits under a pile of crates: when the visitor gets there, a charge at the left
 * end goes off and the blast runs along the row. Once per title.
 */
import { reducedMotion } from '../ui/motion';
import { onceInView } from '../ui/view';
import { DEPTH, drawFlame, drawPiece, loadPieces, PIECE, Splinters } from './pieces';

const FUSE = 0.45;
const RUN = 0.05;
const FLAME = 0.42;

interface Pile {
  /** Sets off the charge; the crates clear away by themselves. */
  light(): void;
  remove(): void;
}

function pile(title: HTMLElement, pieces: HTMLImageElement): Pile | null {
  const range = document.createRange();
  range.selectNodeContents(title);
  const text = range.getBoundingClientRect();
  const box = title.getBoundingClientRect();
  if (text.width === 0) return null;
  const rows = Math.max(2, Math.round(text.height / 62));
  const depth = (text.height * 1.02) / rows;
  const tile = depth / DEPTH;
  const cols = Math.ceil(text.width / tile + 0.3);
  const pad = Math.round(tile * 3);

  const canvas = document.createElement('canvas');
  canvas.className = 'crates';
  canvas.setAttribute('aria-hidden', 'true');
  const width = cols * tile + pad * 2;
  const height = rows * depth + pad * 2;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.style.left = `${text.left - box.left - pad - tile * 0.15}px`;
  canvas.style.top = `${text.top - box.top - pad}px`;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.scale(ratio, ratio);
  title.append(canvas);

  const splinters = new Splinters();
  const gone = new Set<number>();
  const x = (col: number): number => pad + (col + 0.5) * tile;
  const y = (row: number): number => pad + (row + 0.5) * depth;
  const paint = (time: number, dt: number): boolean => {
    c.clearRect(0, 0, width, height);
    const reached = (col: number): number => time - FUSE - col * RUN;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const since = reached(col);
        if (since < 0) {
          // The nearest crates tremble while the fuse burns.
          const shake = time > 0 && col < 2 ? Math.sin(time * 90 + row) * 0.02 : 0;
          drawPiece(c, pieces, PIECE.crate, x(col), y(row), tile, { scale: 1.2, turn: shake });
        } else {
          if (!gone.has(row * cols + col)) {
            gone.add(row * cols + col);
            splinters.burst(x(col), y(row), tile, 5);
          }
          if (since < FLAME) drawFlame(c, x(col), y(row), tile * 0.9, since / FLAME);
        }
      }
    }
    splinters.draw(c, dt, tile);
    return reached(cols - 1) < FLAME || splinters.flying;
  };
  paint(0, 0);
  const light = (): void => {
    let start = 0;
    let last = 0;
    const tick = (now: number): void => {
      if (start === 0) start = last = now;
      const going = paint((now - start) / 1000, Math.min(0.05, (now - last) / 1000));
      last = now;
      if (going) requestAnimationFrame(tick);
      else canvas.remove();
    };
    requestAnimationFrame(tick);
  };
  return { light, remove: () => canvas.remove() };
}

export async function coverTitles(titles: Iterable<HTMLElement>): Promise<void> {
  if (reducedMotion()) return;
  const covered = [...titles].filter((title) => title.getBoundingClientRect().top > window.innerHeight * 0.7);
  const pieces = await loadPieces();
  const piles = new Map<Element, Pile>();
  for (const title of covered) {
    // Whoever has scrolled past in the meantime reads the title as it is.
    if (title.getBoundingClientRect().top < window.innerHeight * 0.6) continue;
    const crates = pile(title, pieces);
    if (crates) piles.set(title, crates);
  }
  onceInView(
    piles.keys(),
    (title) => {
      piles.get(title)?.light();
      piles.delete(title);
    },
    '0px 0px -22% 0px',
  );
  // The piles are as large as the titles were: in a window of another width they are gone.
  const width = window.innerWidth;
  const clear = (): void => {
    if (window.innerWidth === width) return;
    window.removeEventListener('resize', clear);
    piles.forEach((crates) => crates.remove());
    piles.clear();
  };
  window.addEventListener('resize', clear);
}
