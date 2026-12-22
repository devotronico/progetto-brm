/** Calls `run` once, the first time each element comes into view. `margin` as in rootMargin. */
export function onceInView(
  elements: Iterable<Element>,
  run: (element: Element) => void,
  margin = '0px 0px -18% 0px',
): void {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        run(entry.target);
      }
    },
    { rootMargin: margin },
  );
  for (const element of elements) observer.observe(element);
}

/** Resolves when the page's fonts are in, or after `timeout` ms: nothing waits for them forever. */
export function fontsReady(fonts: readonly string[], timeout = 1200): Promise<void> {
  const loaded = Promise.all(fonts.map((font) => document.fonts.load(font))).then(
    () => undefined,
    () => undefined,
  );
  return Promise.race([loaded, new Promise<void>((resolve) => window.setTimeout(resolve, timeout))]);
}

export const between = (min: number, max: number): number => min + Math.random() * (max - min);
export const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;
