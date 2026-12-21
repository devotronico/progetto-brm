import { Color } from 'three';
import { SLOT_LOOKS, type SlotLook } from '../../contracts';

/** The colours of a lobby seat as linear three.js colours (shared, never mutate). */
export interface SeatColors {
  look: SlotLook;
  color: Color;
  dark: Color;
  light: Color;
}

const SEATS: readonly SeatColors[] = SLOT_LOOKS.map((look) => ({
  look,
  color: new Color(look.color),
  dark: new Color(look.dark),
  light: new Color(look.light),
}));

/**
 * Colours of what belongs to no seat: the robots' missiles and the mines they
 * leave (owner NO_OWNER), and their flames. Hot machine orange; slot -1 keys a
 * charge drum, should a charge of nobody's ever be drawn as one.
 */
export const MACHINE_SEAT: SeatColors = {
  look: { slot: -1, name: 'Robot', color: '#ff8a2a', dark: '#5a3a1c', light: '#ffd0a0' },
  color: new Color('#ff8a2a'),
  dark: new Color('#5a3a1c'),
  light: new Color('#ffd0a0'),
};

/** Colours of a seat; out-of-range seats wrap around so that a bad index can never crash a round. */
export function seatColors(slot: number): SeatColors {
  const n = SEATS.length;
  return SEATS[((Math.trunc(slot) % n) + n) % n]!;
}
