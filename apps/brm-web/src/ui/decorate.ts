/**
 * Pictures that only repeat what the text already says: the pickup tokens of the legend and
 * the icons beside a few words. They are added by script and hidden from assistive tech.
 */
import { PICKUP_KINDS, type PickupKind } from '../content/game';
import { micIcon, onlineIcon, pickupToken } from './art';

const isPickup = (value: string | undefined): value is PickupKind => PICKUP_KINDS.some((kind) => kind === value);

/** The icons a `data-icon` holder can ask for. */
const ICONS: Readonly<Record<string, () => string>> = {
  online: onlineIcon,
  mic: micIcon,
};

export function decoratePickups(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[data-pickup]').forEach((item) => {
    const kind = item.dataset.pickup;
    if (!isPickup(kind)) return;
    const icon = document.createElement('span');
    icon.className = 'pickup__icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = pickupToken(kind);
    item.prepend(icon);
  });
}

/** Fills every `data-icon` holder with its icon ("online": the players "In rete", the invitation link; "mic": the voices). */
export function decorateIcons(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[data-icon]').forEach((holder) => {
    const draw = ICONS[holder.dataset.icon ?? ''];
    if (!draw) return;
    holder.setAttribute('aria-hidden', 'true');
    holder.innerHTML = draw();
  });
}
