/** The automata of the example lobby and room, drawn as in the design before the redesign. */
import { SEATS } from 'brm-web/src/content/game';
import { portrait } from 'brm-web/src/ui/art';

export function decorateSeats(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('.seat[data-seat]').forEach((seat) => {
    const look = SEATS[Number(seat.dataset.seat)];
    if (!look) return;
    seat.style.setProperty('--seat', look.color);
    seat.style.setProperty('--seat-dark', look.dark);
    seat.style.setProperty('--seat-light', look.light);
    const holder = seat.querySelector<HTMLElement>('[data-portrait]');
    if (holder) {
      holder.setAttribute('aria-hidden', 'true');
      holder.innerHTML = portrait(look, holder.dataset.portrait === 'cpu' ? 'cpu' : 'human');
    }
  });
}
