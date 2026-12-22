/**
 * Titles that fill the measure, as the compositors of wood type did: each line takes the
 * whole width of its poster. Long titles are set narrow, short ones wide, and the size
 * follows, so that all of them stay of a height the page can carry.
 */

/** The width axis of Archivo. */
const NARROW = 62;
const WIDE = 125;
/** Size at which a line is measured, in px. */
const PROBE = 100;

/** Tallest a title may be, in px: a share of the window, within reason. */
const tallest = (): number => Math.min(window.innerWidth * 0.17, window.innerHeight * 0.3, 260);

/** Width of the text at PROBE px and the given width of the type. */
function measure(line: HTMLElement, stretch: number): number {
  const range = document.createRange();
  range.selectNodeContents(line);
  line.style.fontSize = `${PROBE}px`;
  line.style.fontStretch = `${stretch}%`;
  return range.getBoundingClientRect().width;
}

function fit(line: HTMLElement): void {
  const style = window.getComputedStyle(line);
  const room = line.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  if (room <= 0) return;
  const limit = tallest();
  const sizeAt = (stretch: number): number => (PROBE * room) / measure(line, stretch);
  let stretch = NARROW;
  if (sizeAt(NARROW) > limit) {
    // Too tall when narrow: widen the letters until the line fits at the allowed size.
    let low = NARROW;
    let high = WIDE;
    for (let i = 0; i < 7; i++) {
      stretch = (low + high) / 2;
      if (sizeAt(stretch) > limit) low = stretch;
      else high = stretch;
    }
    stretch = high;
  }
  const size = Math.min(sizeAt(stretch), limit * 1.25);
  line.style.fontStretch = `${stretch.toFixed(1)}%`;
  // A hair less than the measure: rounding must not push the last letter out.
  line.style.fontSize = `${(size * 0.992).toFixed(2)}px`;
}

export function fitTitles(lines: Iterable<HTMLElement>): void {
  const all = [...lines];
  let width = 0;
  const again = (): void => {
    if (width === window.innerWidth) return;
    width = window.innerWidth;
    all.forEach(fit);
  };
  again();
  window.addEventListener('resize', again);
}
