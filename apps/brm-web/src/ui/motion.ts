const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

/** True when the visitor asked the system for less motion; read it at the moment of use, it can change. */
export function reducedMotion(): boolean {
  return reduce.matches;
}
