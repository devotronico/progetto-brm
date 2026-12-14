/**
 * The seat glyphs: one plain shape per lobby seat (triangle, square, circle,
 * cross), drawn next to the colour wherever a seat must be recognised, so that
 * the four automata can be told apart without relying on colour.
 */
import { TAU } from './math';

/** Outline of the glyph of `slot`, centred on (cx, cy), fitting a circle of radius `r`. */
export function seatGlyphPath(slot: number, cx: number, cy: number, r: number): Path2D {
  const path = new Path2D();
  switch (((Math.trunc(slot) % 4) + 4) % 4) {
    case 0: {
      // Triangle pointing up, nudged down so that it sits in the middle of the circle.
      for (let k = 0; k < 3; k++) {
        const a = -Math.PI / 2 + (k * TAU) / 3;
        const x = cx + Math.cos(a) * r;
        const y = cy + r * 0.12 + Math.sin(a) * r;
        if (k === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      }
      path.closePath();
      break;
    }
    case 1: {
      const h = r * 0.78;
      path.roundRect(cx - h, cy - h, 2 * h, 2 * h, r * 0.12);
      break;
    }
    case 2:
      path.arc(cx, cy, r * 0.86, 0, TAU);
      break;
    default: {
      const w = r * 0.34;
      const l = r * 0.95;
      const points: readonly (readonly [number, number])[] = [
        [w, -l],
        [w, -w],
        [l, -w],
        [l, w],
        [w, w],
        [w, l],
        [-w, l],
        [-w, w],
        [-l, w],
        [-l, -w],
        [-w, -w],
        [-w, -l],
      ];
      points.forEach(([x, y], k) => (k === 0 ? path.moveTo(cx + x, cy + y) : path.lineTo(cx + x, cy + y)));
      path.closePath();
      break;
    }
  }
  return path;
}

/** Paints the glyph filled with the seat colour, with a dark rim that keeps it readable on any background. */
export function paintSeatGlyph(
  ctx: CanvasRenderingContext2D,
  slot: number,
  color: string,
  cx: number,
  cy: number,
  r: number,
): void {
  const path = seatGlyphPath(slot, cx, cy, r);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, r * 0.36);
  ctx.strokeStyle = 'rgba(24, 19, 48, 0.92)';
  ctx.stroke(path);
  ctx.fillStyle = color;
  ctx.fill(path);
  ctx.lineWidth = Math.max(1, r * 0.1);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.stroke(path);
  ctx.restore();
}
