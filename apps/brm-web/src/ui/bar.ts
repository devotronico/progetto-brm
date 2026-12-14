/**
 * The slim bar at the top of the window, with the call to action: it comes in once the
 * hero's own «Gioca nel browser» has scrolled out of sight above, and leaves when it is
 * back. While hidden it is `visibility: hidden`, so its links are out of the tab order.
 */
export function mountBar(bar: HTMLElement, anchor: HTMLElement): void {
  const observer = new IntersectionObserver(
    (entries) => {
      // Entries come oldest first: only the latest one tells where the anchor is now.
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const above = !entry.isIntersecting && entry.boundingClientRect.bottom <= 0;
      bar.classList.toggle('is-shown', above);
    },
    { threshold: 0 },
  );
  observer.observe(anchor);
}
