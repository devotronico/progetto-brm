/**
 * The lands around the stage (src/render/world/land/): their geometry only, without
 * WebGL. Whatever a land contains, and however big the map is, it must neither reach into
 * the stage nor stand between the game camera and the field; and it is the same every time.
 */
import { Matrix4, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/render/core/math';
import { LandBuilder, MAX_RIGS } from '../../src/render/world/land/builder';
import { LandView } from '../../src/render/world/land/land';
import { LANDS } from '../../src/render/world/land/lands';
import type { StageLayout, ThemeSpec } from '../../src/render/world/themeKit';
import { MAP_LIMITS } from '../../src/sim/customMaps';
import { THEME_IDS, type ThemeId } from '../../src/sim/types';

const { minCols, maxCols, minRows, maxRows } = MAP_LIMITS;
const SIZES = [
  [15, 13],
  [minCols, minRows],
  [maxCols, minRows],
  [minCols, maxRows],
  [maxCols, maxRows],
] as const;

/** Walkway around the outer walls, as in arena.ts. */
const APRON = 1.15;

/** Nothing under the stage comes closer to its floor than this: the plinth of a stage is at most 1.7 deep. */
const CLEARANCE = 1.8;

/** Seconds at which the moving parts are looked at. */
const MOMENTS = [0, 1.7, 5, 11, 23, 41];

function stageOf(cols: number, rows: number): StageLayout {
  const [halfX, halfZ] = [cols / 2, rows / 2];
  return { cols, rows, halfX, halfZ, apron: APRON, outerX: halfX + APRON, outerZ: halfZ + APRON };
}

function build(id: ThemeId, stage: StageLayout) {
  const builder = new LandBuilder(new Rng(20));
  LANDS[id].build(builder, stage);
  const { solid, decal, glow } = builder.build();
  const parts = [solid, decal, glow].filter((part): part is BufferGeometry => part !== null);
  return { parts, rigs: builder.rigs };
}

/** Calls `visit` with every vertex of the land, in its own units, wherever its moving parts take it. */
function visitLand({ parts, rigs }: ReturnType<typeof build>, visit: (vertex: Vector3) => void): void {
  const moments = MOMENTS.map((time) =>
    rigs.map((motion) => {
      const matrix = new Matrix4();
      motion(matrix, time);
      return matrix;
    }),
  );
  const vertex = new Vector3();
  for (const part of parts) {
    const position = part.getAttribute('position');
    const points = part.getAttribute('aRig');
    const shapes = part.getAttribute('aLamp');
    for (let i = 0; i < position.count; i++) {
      const rig = points ? points.getX(i) : Math.round(shapes.getW(i) * 255);
      if (rig === 0) visit(vertex.fromBufferAttribute(position, i));
      else
        for (const matrices of moments) visit(vertex.fromBufferAttribute(position, i).applyMatrix4(matrices[rig - 1]));
    }
  }
}

describe.each(THEME_IDS)('the land of %s', (id) => {
  const { look, fitted } = LANDS[id];

  it('stays clear of the stage and of the view of the field, on maps of any size', () => {
    const still = fitted ? null : build(id, stageOf(15, 13));
    for (const [cols, rows] of SIZES) {
      const stage = stageOf(cols, rows);
      const depth = LandView.depthOf({ id } as ThemeSpec, stage);
      const scale = (look.scale ?? 1) * (depth / look.depth);
      let broken = 0;
      let inside = 0;
      let inFront = 0;
      visitLand(still ?? build(id, stage), (vertex) => {
        const x = Math.abs(vertex.x * scale);
        const y = vertex.y * scale - depth;
        const z = vertex.z * scale;
        if (!Number.isFinite(x + y + z)) broken++;
        if (x >= stage.outerX) return;
        if (Math.abs(z) < stage.outerZ && y > -CLEARANCE) inside++;
        // The camera looks down at 60 degrees from the near side: what is higher than the floor hides what is behind it.
        if (z >= stage.outerZ && y > 0 && z - y / Math.tan(Math.PI / 3) < stage.outerZ) inFront++;
      });
      expect({ cols, rows, broken, inside, inFront }).toEqual({ cols, rows, broken: 0, inside: 0, inFront: 0 });
    }
  });

  it('has no more moving parts than the shaders have room for, and is the same every time', () => {
    const [first, second] = [build(id, stageOf(15, 13)), build(id, stageOf(15, 13))];
    // Slot 0 is the still land.
    expect(first.rigs.length).toBeLessThan(MAX_RIGS);
    expect(first.parts.length).toBe(second.parts.length);
    first.parts.forEach((part, i) => {
      const [a, b] = [part, second.parts[i]].map((g) => new Uint8Array(g.getAttribute('position').array.buffer));
      expect(Buffer.compare(a, b)).toBe(0);
    });
  });
});
