/**
 * The shoreline of the bay of Naples, written once for the model of the city and
 * once for the shader of the sea: positive inland, negative in the water, about
 * one per unit of distance. The bay opens towards the near side.
 */
export function coast(x: number, z: number): number {
  const open = z - 4;
  return (
    Math.hypot((x - 10) * 0.9, z - 14) -
    27 -
    0.7 * (open + Math.sqrt(open * open + 16)) +
    0.9 * Math.sin(x * 0.21 + 1) +
    0.7 * Math.sin(z * 0.24 + 2)
  );
}

export const COAST_GLSL = /* glsl */ `
float coastAt(vec2 p) {
  float open = p.y - 4.0;
  return length((p - vec2(10.0, 14.0)) * vec2(0.9, 1.0)) - 27.0 - 0.7 * (open + sqrt(open * open + 16.0))
    + 0.9 * sin(p.x * 0.21 + 1.0) + 0.7 * sin(p.y * 0.24 + 2.0);
}
`;
