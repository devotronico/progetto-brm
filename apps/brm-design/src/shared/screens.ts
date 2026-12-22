/** Addresses of the game's screenshots, which stay in brm-web. */
const files = import.meta.glob<string>('../../../brm-web/src/assets/screens/world-*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** The picture of a world of the adventure, 1–9. */
export function worldPicture(world: number): string {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/world-${world}.webp`));
  if (!found) throw new Error(`no picture of world ${world}`);
  return found[1];
}
