import type { Dir } from '../sim/types';

/** Where the movement controls of a device point; keyboards and pads both answer this. */
export interface DirectionSource {
  /** The most recently pressed direction that is still held, or null. */
  move(): Dir | null;
  /** The most recent held direction on the other axis than `move()`, or null. */
  alt(): Dir | null;
}

const sameAxis = (a: Dir, b: Dir): boolean => (a - b) % 2 === 0;

/**
 * The directional controls held on one device, in the order they went down.
 * `C` identifies a control (a key code, a d-pad direction…); several controls
 * may stand for the same direction.
 */
export class HeldDirections<C> implements DirectionSource {
  private readonly held: { readonly control: C; readonly dir: Dir }[] = [];

  get isEmpty(): boolean {
    return this.held.length === 0;
  }

  /** A control went down: it becomes the most recent one. */
  press(control: C, dir: Dir): void {
    this.release(control);
    this.held.push({ control, dir });
  }

  release(control: C): void {
    const at = this.held.findIndex((entry) => entry.control === control);
    if (at >= 0) this.held.splice(at, 1);
  }

  clear(): void {
    this.held.length = 0;
  }

  move(): Dir | null {
    return this.held.at(-1)?.dir ?? null;
  }

  alt(): Dir | null {
    const move = this.move();
    if (move === null) return null;
    for (let i = this.held.length - 2; i >= 0; i--) {
      const { dir } = this.held[i]!;
      if (!sameAxis(dir, move)) return dir;
    }
    return null;
  }
}
