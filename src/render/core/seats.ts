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

/** Colours of a seat; out-of-range seats wrap around so that a bad index can never crash a round. */
export function seatColors(slot: number): SeatColors {
  const n = SEATS.length;
  return SEATS[((Math.trunc(slot) % n) + n) % n]!;
}
