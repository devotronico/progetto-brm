/**
 * The playfield: stage frame, floor slabs, walls and crates, all instanced.
 * It also owns everything that happens to the grid itself: crates catching
 * fire, the sudden-death warning and the rings dropping into the void.
 */
import {
  BufferAttribute,
  Color,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Path,
  Quaternion,
  Shape,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { SIM, TICK_RATE } from '../../config';
import { CELL, type GameState } from '../../sim/types';
import { clamp01, hash2, lerp, smoothstep, TAU, type Rng } from '../core/math';
import type { ResourceBag } from '../core/resources';
import type { Effects } from '../fx/effects';
import { LandView } from './land/land';
import { TILE_THICKNESS, type CellModel, type StageLayout, type ThemeKit } from './themeKit';

const APRON = 1.15;
/** Acceleration of everything that drops off the stage. */
export const FALL_GRAVITY = 17;
/** Speed at which a slab lets go: the drop shows from its very first frames. */
const FALL_SPEED = 1.8;
/**
 * Time the collapse wave takes to run around a ring. Kept short: a collapsed
 * cell is a pit for the simulation from the first tick, so it must never pass
 * for floor (it already looks sunk and dark while it waits for the wave).
 */
const WAVE_SECONDS = 0.24;
/** How far a collapsed slab has sunk, and how far it has darkened, while it waits for the wave. */
export const DOOMED_SINK = 0.07;
const DOOMED_SHADE = 0.6;
/** Blink rate of a warned ring at the start and at its fastest (never above 3 Hz). */
const WARN_MIN_HZ = 1.5;
const WARN_MAX_HZ = 3;
/** Fraction of the warning after which the ring stops blinking and glows steadily. */
const WARN_STEADY_FROM = 0.8;
/** Depth at which falling pieces have faded out of sight. */
const FALL_END = -15;
/** Height at which a flame sits on a burning crate. */
const CRATE_FLAME_LIFT = 0.5;
/** A crate raised during the round: seconds it takes to come up out of the floor, then to settle with a squash. */
const RISE_SECONDS = 0.26;
const SETTLE_SECONDS = 0.42;

const PROP_NONE = 0;
const PROP_BORDER = 1;
const PROP_INNER = 2;
const PROP_CRATE = 3;

const ZERO_MATRIX = new Matrix4().makeScale(0, 0, 0);
const WARN_HOT = new Color(2.7, 0.42, 0.08);
const CHARRED = new Color(0.14, 0.09, 0.08);
const EMBER_GLOW = new Color(1.5, 0.36, 0.05);

const _matrix = new Matrix4();
const _fall = new Matrix4();
const _quat = new Quaternion();
const _axis = new Vector3();
const _pos = new Vector3();
const _scale = new Vector3();
const _color = new Color();
const _white = new Color(1, 1, 1);
const _lift = new Matrix4().makeTranslation(0, TILE_THICKNESS / 2, 0);

/** Depth below the stage, without the first sink, of something that let go `t` seconds ago. */
export function fallDepth(t: number): number {
  return t * (FALL_SPEED + 0.5 * FALL_GRAVITY * t);
}

/** A group of InstancedMeshes (the layers of one model) that share their instance transforms. */
class InstancedSet {
  readonly meshes: InstancedMesh[] = [];
  /** Instances drawn: the first `count` slots (out of `capacity`). */
  count: number;
  readonly capacity: number;
  private matrixDirty = false;
  private colorDirty = false;

  constructor(
    layers: readonly { geometry: BufferGeometry; material: Material | Material[] }[],
    count: number,
    castShadow: boolean,
    capacity = count,
  ) {
    this.count = count;
    this.capacity = Math.max(count, capacity);
    for (const layer of layers) {
      const mesh = new InstancedMesh(layer.geometry, layer.material, Math.max(1, this.capacity));
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.frustumCulled = false;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.setColorAt(0, _white);
      mesh.instanceColor!.setUsage(DynamicDrawUsage);
      this.meshes.push(mesh);
    }
  }

  /** Draws one more slot (up to the capacity); returns its index, or -1 when there is no room. */
  grow(): number {
    if (this.count >= this.capacity) return -1;
    const index = this.count++;
    for (const mesh of this.meshes) {
      mesh.count = this.count;
      mesh.visible = true;
    }
    return index;
  }

  setMatrix(index: number, matrix: Matrix4): void {
    for (const mesh of this.meshes) mesh.setMatrixAt(index, matrix);
    this.matrixDirty = true;
  }

  setColor(index: number, color: Color): void {
    for (const mesh of this.meshes) mesh.setColorAt(index, color);
    this.colorDirty = true;
  }

  commit(): void {
    if (this.matrixDirty) {
      for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
      this.matrixDirty = false;
    }
    if (this.colorDirty) {
      for (const mesh of this.meshes) mesh.instanceColor!.needsUpdate = true;
      this.colorDirty = false;
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.dispose();
  }
}

function roundedRect(path: Path, halfX: number, halfZ: number, radius: number): void {
  path.moveTo(-halfX + radius, -halfZ);
  path.lineTo(halfX - radius, -halfZ);
  path.quadraticCurveTo(halfX, -halfZ, halfX, -halfZ + radius);
  path.lineTo(halfX, halfZ - radius);
  path.quadraticCurveTo(halfX, halfZ, halfX - radius, halfZ);
  path.lineTo(-halfX + radius, halfZ);
  path.quadraticCurveTo(-halfX, halfZ, -halfX, halfZ - radius);
  path.lineTo(-halfX, -halfZ + radius);
  path.quadraticCurveTo(-halfX, -halfZ, -halfX + radius, -halfZ);
}

/**
 * A rounded slab with a rectangular hole, top face at `top`. Group 0 is the top
 * and bottom, group 1 the sides. UVs are in world units; vertex colours darken
 * towards the bottom.
 */
function buildRing(
  outerX: number,
  outerZ: number,
  holeX: number,
  holeZ: number,
  top: number,
  depth: number,
  shade: number,
): BufferGeometry {
  const bevel = 0.07;
  const shape = new Shape();
  roundedRect(shape, outerX - bevel, outerZ - bevel, 0.5);
  const hole = new Path();
  hole.moveTo(-holeX - bevel, -holeZ - bevel);
  hole.lineTo(holeX + bevel, -holeZ - bevel);
  hole.lineTo(holeX + bevel, holeZ + bevel);
  hole.lineTo(-holeX - bevel, holeZ + bevel);
  hole.closePath();
  shape.holes.push(hole);
  const geometry = new ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  // Shape XY becomes world XZ and the extrusion runs downwards from `top`.
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, top - bevel, 0);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const f = lerp(shade, 1, smoothstep(top - depth, top - 0.05, position.getY(i)));
    colors[i * 3] = f;
    colors[i * 3 + 1] = f;
    colors[i * 3 + 2] = f;
    uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

export class ArenaView {
  readonly group = new Group();
  readonly layout: StageLayout;
  readonly cols: number;
  readonly rows: number;
  /** Height of the tallest thing standing on the floor (for the camera fit). */
  readonly propHeight: number;
  /** Height of the sea under the stage, or -Infinity where there is none. */
  readonly waterLevel: number;
  /** Depth at which something that fell off the stage is out of sight. */
  readonly fallEnd: number;

  private readonly kit: ThemeKit;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly bag: ResourceBag;
  private readonly debrisPalette: Color[];
  private readonly hazeColor: Color;

  private readonly grid: Uint8Array;
  private readonly tiles: InstancedSet;
  private readonly sets: InstancedSet[];
  private readonly propSets: (InstancedSet | null)[];
  private readonly tileOf: Int16Array;
  private readonly tileLocal: (Matrix4 | null)[];
  private readonly tileTint: Float32Array;
  private readonly propKind: Uint8Array;
  private readonly propOf: Int16Array;
  private readonly propLocal: (Matrix4 | null)[];
  private readonly propTint: Float32Array;
  /** Ticks left for the crate burning on each cell (0 = not burning). */
  private readonly burnTicks: Float32Array;
  private readonly burnAge: Float32Array;
  private readonly burning: number[] = [];
  /** Slots of the crate set left by crates that are gone, for the crates raised during the round. */
  private readonly freeCrates: number[] = [];
  /** Per cell: seconds since a crate raised during the round started coming up (NaN when none is). */
  private readonly riseAge: Float32Array;
  private readonly rising: number[] = [];
  /**
   * Per cell: seconds since its slab let go, negative while it waits for the
   * collapse wave, NaN when the cell is not collapsing (or is long gone).
   */
  private readonly fallTime: Float32Array;
  /** Per cell: tumble axis (x, z), spin, drift (x, z) and whether it already hit the water. */
  private readonly fallData: Float32Array;
  private readonly falling: number[] = [];
  private warnRing = -1;
  private warnTicks = 0;
  private warnHeat = 0;
  private readonly warnCells: number[] = [];
  /** Reduced motion: the warned ring heats up without blinking and barely trembles. */
  calm = false;

  constructor(kit: ThemeKit, state: GameState, effects: Effects, rng: Rng, bag: ResourceBag) {
    this.kit = kit;
    this.effects = effects;
    this.rng = rng;
    this.bag = bag;
    const { cols, rows } = state;
    this.cols = cols;
    this.rows = rows;
    this.layout = {
      cols,
      rows,
      halfX: cols / 2,
      halfZ: rows / 2,
      apron: APRON,
      outerX: cols / 2 + APRON,
      outerZ: rows / 2 + APRON,
    };
    this.propHeight = Math.max(kit.borderWall.height, kit.innerWall.height, kit.crate.height);
    this.waterLevel = kit.spec.ground === 'water' ? -LandView.depthOf(kit.spec, this.layout) : Number.NEGATIVE_INFINITY;
    this.fallEnd = Math.max(FALL_END, this.waterLevel - 1.2);
    this.debrisPalette = kit.spec.crateDebris.map((hex) => new Color(hex));
    this.hazeColor = new Color(kit.spec.sky.nadir);

    const cells = cols * rows;
    this.grid = new Uint8Array(cells);
    this.tileOf = new Int16Array(cells).fill(-1);
    this.tileLocal = new Array<Matrix4 | null>(cells).fill(null);
    this.tileTint = new Float32Array(cells * 3);
    this.propKind = new Uint8Array(cells);
    this.propOf = new Int16Array(cells).fill(-1);
    this.propLocal = new Array<Matrix4 | null>(cells).fill(null);
    this.propTint = new Float32Array(cells).fill(1);
    this.burnTicks = new Float32Array(cells);
    this.burnAge = new Float32Array(cells);
    this.riseAge = new Float32Array(cells).fill(Number.NaN);
    this.fallTime = new Float32Array(cells).fill(Number.NaN);
    this.fallData = new Float32Array(cells * 6);

    let tileCount = 0;
    const counts = [0, 0, 0, 0];
    // Every floor cell may get a crate during the round (Pulcinella raises them): room for one on each.
    let crateRoom = 0;
    // The enemy generator of the adventure stands on a cell that is Wall in the grid: its own view draws it.
    const generator = state.adventure?.generator;
    const generatorCell = generator && generator.hp > 0 ? generator.cy * cols + generator.cx : -1;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const i = cy * cols + cx;
        const cell = state.grid[i]!;
        this.grid[i] = cell;
        const border = cx === 0 || cy === 0 || cx === cols - 1 || cy === rows - 1;
        if (!border) this.tileOf[i] = tileCount++;
        const kind =
          i === generatorCell
            ? PROP_NONE
            : cell === CELL.Wall
              ? border
                ? PROP_BORDER
                : PROP_INNER
              : cell === CELL.Crate
                ? PROP_CRATE
                : PROP_NONE;
        this.propKind[i] = kind;
        if (kind !== PROP_NONE) this.propOf[i] = counts[kind]!++;
        if (!border && i !== generatorCell && (cell === CELL.Empty || cell === CELL.Crate)) crateRoom += 1;
      }
    }

    this.tiles = new InstancedSet([{ geometry: kit.tile.geometry, material: kit.tile.materials }], tileCount, false);
    const border = new InstancedSet(kit.borderWall.layers, counts[PROP_BORDER]!, true);
    const inner = new InstancedSet(kit.innerWall.layers, counts[PROP_INNER]!, true);
    const crates = new InstancedSet(kit.crate.layers, counts[PROP_CRATE]!, true, crateRoom);
    this.sets = [this.tiles, border, inner, crates];
    this.propSets = [null, border, inner, crates];
    for (const set of this.sets) {
      for (const mesh of set.meshes) this.group.add(mesh);
    }

    const models: (CellModel | null)[] = [null, kit.borderWall, kit.innerWall, kit.crate];
    const spec = kit.spec;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const i = cy * cols + cx;
        const x = this.cellX(cx);
        const z = this.cellZ(cy);
        const tile = this.tileOf[i]!;
        if (tile >= 0) {
          const odd = (cx + cy) % 2 === 1;
          const turns = spec.floorTurn === 'checker' ? (odd ? 1 : 0) : Math.floor(hash2(cx, cy) * 4);
          const local = new Matrix4().makeRotationY((turns * Math.PI) / 2);
          this.tileLocal[i] = local;
          const tint = odd ? spec.floorTintB : spec.floorTintA;
          const vary = 0.97 + hash2(cx + 31, cy + 17) * 0.06;
          this.tileTint[i * 3] = tint[0] * vary;
          this.tileTint[i * 3 + 1] = tint[1] * vary;
          this.tileTint[i * 3 + 2] = tint[2] * vary;
          if (this.grid[i] === CELL.Pit) {
            this.tiles.setMatrix(tile, ZERO_MATRIX);
          } else {
            this.tiles.setMatrix(tile, _matrix.copy(local).setPosition(x, 0, z));
          }
          this.tiles.setColor(
            tile,
            _color.setRGB(this.tileTint[i * 3]!, this.tileTint[i * 3 + 1]!, this.tileTint[i * 3 + 2]!),
          );
        }
        const kind = this.propKind[i]!;
        if (kind !== PROP_NONE) {
          const model = models[kind]!;
          const turns = model.turn ? Math.floor(hash2(cx + 7, cy + 3) * 4) : 0;
          const local = new Matrix4().makeRotationY((turns * Math.PI) / 2);
          this.propLocal[i] = local;
          this.propTint[i] = 0.93 + hash2(cx + 5, cy + 11) * 0.12;
          const set = this.propSets[kind]!;
          set.setMatrix(this.propOf[i]!, _matrix.copy(local).setPosition(x, 0, z));
          set.setColor(this.propOf[i]!, _color.setScalar(this.propTint[i]!));
        }
      }
    }

    this.buildStage();
    this.readBurning(state, true);
    this.readWarning(state);
    this.commit();
  }

  cellX(cx: number): number {
    return cx - (this.cols - 1) / 2;
  }

  cellZ(cy: number): number {
    return cy - (this.rows - 1) / 2;
  }

  /** Is there solid floor (a slab that is not dropping, or the stage frame) under this world position? */
  hasFloorAt(x: number, z: number): boolean {
    const cx = Math.round(x + (this.cols - 1) / 2);
    const cy = Math.round(z + (this.rows - 1) / 2);
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) {
      return Math.abs(x) < this.layout.outerX && Math.abs(z) < this.layout.outerZ;
    }
    const i = cy * this.cols + cx;
    const t = this.fallTime[i]!;
    // A slab that waits for the collapse wave is still there to bounce on.
    return Number.isNaN(t) ? this.grid[i] !== CELL.Pit : t < 0;
  }

  /**
   * Seconds before the floor of a cell lets go, for things that must fall with
   * it. 0 when it is already dropping or gone, -1 when the cell is not collapsing.
   */
  collapseDelay(cx: number, cy: number): number {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return -1;
    const i = cy * this.cols + cx;
    const t = this.fallTime[i]!;
    if (!Number.isNaN(t)) return Math.max(0, -t);
    return this.grid[i] === CELL.Pit ? 0 : -1;
  }

  /**
   * Rigid motion of the slab of a cell that is collapsing, for whatever rides on
   * it: maps the resting pose to the current one. Returns false when the cell is
   * not collapsing or its slab is already out of sight.
   */
  fallTransform(cx: number, cy: number, out: Matrix4): boolean {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return false;
    const i = cy * this.cols + cx;
    const t = this.fallTime[i]!;
    if (Number.isNaN(t)) return false;
    if (t <= 0) {
      out.makeTranslation(0, -DOOMED_SINK, 0);
    } else {
      this.composeFall(i, t, out);
      out.multiply(_matrix.makeTranslation(-this.cellX(cx), 0, -this.cellZ(cy)));
    }
    return true;
  }

  /**
   * What the grid shows right now, as grid indices (for the sandbox checks):
   * crates standing, crates on fire, crates still coming up out of the floor,
   * cells of the ring that is flashing its warning, collapsed slabs still
   * waiting for the wave and slabs dropping; and the crate slots drawn out of
   * those there is room for.
   */
  probe(): {
    crates: number[];
    burning: number[];
    rising: number[];
    warned: number[];
    warnHeat: number;
    doomed: number[];
    dropping: number[];
    crateSlots: { drawn: number; capacity: number };
  } {
    const crates: number[] = [];
    const doomed: number[] = [];
    const dropping: number[] = [];
    for (let i = 0; i < this.grid.length; i++) {
      const t = this.fallTime[i]!;
      if (!Number.isNaN(t)) (t <= 0 ? doomed : dropping).push(i);
      else if (this.propKind[i] === PROP_CRATE) crates.push(i);
    }
    const warned = this.warnRing < 0 ? [] : this.warnCells.filter((i) => Number.isNaN(this.fallTime[i]!));
    const set = this.propSets[PROP_CRATE]!;
    return {
      crates,
      burning: [...this.burning],
      rising: [...this.rising],
      warned,
      warnHeat: this.warnHeat,
      doomed,
      dropping,
      crateSlots: { drawn: set.count, capacity: set.capacity },
    };
  }

  /** How high a flame on this cell sits above the floor (on top of a burning crate). */
  flameLift(cell: number): number {
    return this.propKind[cell] === PROP_CRATE ? CRATE_FLAME_LIFT : 0;
  }

  /** Reconciles the grid with the state (cells may have changed by more than one tick). */
  sync(state: GameState): void {
    const { cols } = this;
    for (let i = 0; i < this.grid.length; i++) {
      const cell = state.grid[i]!;
      const before = this.grid[i]!;
      if (cell === before) continue;
      this.grid[i] = cell;
      const cx = i % cols;
      const cy = (i - cx) / cols;
      if (cell === CELL.Pit) {
        this.startFall(cx, cy);
      } else if (before === CELL.Crate) {
        this.removeCrate(i);
      } else if (cell === CELL.Crate && before === CELL.Empty) {
        this.raiseCrate(i);
      }
    }
    this.readBurning(state, false);
    this.readWarning(state);
  }

  private readBurning(state: GameState, quiet: boolean): void {
    const { burnTicks, burning } = this;
    for (const i of burning) burnTicks[i] = -Math.abs(burnTicks[i]!);
    for (const b of state.burning) {
      const i = b.cy * this.cols + b.cx;
      if (this.propKind[i] !== PROP_CRATE) continue;
      if (burnTicks[i] === 0) {
        burning.push(i);
        this.burnAge[i] = (SIM.flameTicks - b.timer) / TICK_RATE;
        if (!quiet && b.timer >= SIM.flameTicks - 2) {
          this.effects.crateBurst(this.cellX(b.cx), this.cellZ(b.cy), this.debrisPalette);
        }
      }
      burnTicks[i] = b.timer;
    }
    // Entries left negative are no longer in the state: the fire is out.
    for (let k = burning.length - 1; k >= 0; k--) {
      const i = burning[k]!;
      if (burnTicks[i]! < 0) {
        burnTicks[i] = 0;
        burning.splice(k, 1);
      }
    }
  }

  private readWarning(state: GameState): void {
    const ring = state.collapse.warningRing;
    this.warnTicks = state.collapse.warningTicks;
    if (ring === this.warnRing) return;
    this.restoreWarned();
    this.warnRing = ring;
    this.warnCells.length = 0;
    if (ring < 0) return;
    const { cols, rows } = this;
    for (let cy = 1; cy < rows - 1; cy++) {
      for (let cx = 1; cx < cols - 1; cx++) {
        if (Math.min(cx - 1, cy - 1, cols - 2 - cx, rows - 2 - cy) !== ring) continue;
        const i = cy * cols + cx;
        if (this.grid[i] !== CELL.Pit) this.warnCells.push(i);
      }
    }
  }

  /** Puts warned cells that are still standing back to their resting look. */
  private restoreWarned(): void {
    for (const i of this.warnCells) {
      if (this.grid[i] === CELL.Pit || !Number.isNaN(this.fallTime[i]!)) continue;
      this.placeCell(i, 0, 0, 0, 0);
    }
  }

  /** Writes the transform and tint of a standing cell: `heat` 0..1 blends towards the warning colour. */
  private placeCell(i: number, dx: number, dy: number, dz: number, heat: number): void {
    const cx = i % this.cols;
    const cy = (i - cx) / this.cols;
    const x = this.cellX(cx) + dx;
    const z = this.cellZ(cy) + dz;
    const tile = this.tileOf[i]!;
    if (tile >= 0) {
      this.tiles.setMatrix(tile, _matrix.copy(this.tileLocal[i]!).setPosition(x, dy, z));
      _color.setRGB(this.tileTint[i * 3]!, this.tileTint[i * 3 + 1]!, this.tileTint[i * 3 + 2]!).lerp(WARN_HOT, heat);
      this.tiles.setColor(tile, _color);
    }
    const kind = this.propKind[i]!;
    if (kind !== PROP_NONE && this.burnTicks[i] === 0) {
      const set = this.propSets[kind]!;
      set.setMatrix(this.propOf[i]!, _matrix.copy(this.propLocal[i]!).setPosition(x, dy, z));
      set.setColor(this.propOf[i]!, _color.setScalar(this.propTint[i]!).lerp(WARN_HOT, heat * 0.7));
    }
  }

  /** A crate that is gone from the state while its cell still stands: it has burnt down. */
  private removeCrate(i: number): void {
    if (this.propKind[i] !== PROP_CRATE) return;
    this.propSets[PROP_CRATE]!.setMatrix(this.propOf[i]!, ZERO_MATRIX);
    this.freeCrate(i);
    const cx = i % this.cols;
    this.effects.crateAsh(this.cellX(cx), this.cellZ((i - cx) / this.cols));
  }

  /** The crate of a cell is gone for good: its slot goes back for the next crate raised. */
  private freeCrate(i: number): void {
    this.propKind[i] = PROP_NONE;
    this.freeCrates.push(this.propOf[i]!);
    this.propOf[i] = -1;
    if (!Number.isNaN(this.riseAge[i]!)) {
      this.riseAge[i] = Number.NaN;
      this.rising.splice(this.rising.indexOf(i), 1);
    }
  }

  /**
   * A floor cell that became a crate during the round (Pulcinella's trick): it
   * takes a free slot of the crate set and comes up out of the floor with a puff.
   */
  private raiseCrate(i: number): void {
    if (this.propKind[i] !== PROP_NONE || this.tileOf[i]! < 0 || !Number.isNaN(this.fallTime[i]!)) return;
    const set = this.propSets[PROP_CRATE]!;
    const slot = this.freeCrates.pop() ?? set.grow();
    if (slot < 0) return;
    const cx = i % this.cols;
    const cy = (i - cx) / this.cols;
    this.propKind[i] = PROP_CRATE;
    this.propOf[i] = slot;
    const turns = this.kit.crate.turn ? Math.floor(hash2(cx + 7, cy + 3) * 4) : 0;
    this.propLocal[i] ??= new Matrix4();
    this.propLocal[i]!.makeRotationY((turns * Math.PI) / 2);
    this.propTint[i] = 0.93 + hash2(cx + 5, cy + 11) * 0.12;
    this.burnTicks[i] = 0;
    this.riseAge[i] = 0;
    this.rising.push(i);
    this.placeRising(i, 0);
    this.effects.crateRise(this.cellX(cx), this.cellZ(cy), this.debrisPalette);
  }

  /** Pose of a crate coming up: out of the floor, stretched, then a squash and a wobble as it settles. */
  private placeRising(i: number, t: number): void {
    const cx = i % this.cols;
    const cy = (i - cx) / this.cols;
    const height = this.kit.crate.height;
    let y = 0;
    let sy: number;
    if (t < RISE_SECONDS) {
      const e = 1 - (1 - t / RISE_SECONDS) ** 3;
      y = -(1 - e) * height * 0.92;
      sy = 0.7 + 0.45 * e;
    } else {
      const k = (t - RISE_SECONDS) / SETTLE_SECONDS;
      sy = 1 + 0.15 * Math.exp(-4 * k) * Math.cos(k * Math.PI * 3);
    }
    const sxz = 1 - 0.55 * (sy - 1);
    _matrix.compose(_pos.set(this.cellX(cx), y, this.cellZ(cy)), _quat.identity(), _scale.set(sxz, sy, sxz));
    const set = this.propSets[PROP_CRATE]!;
    set.setMatrix(this.propOf[i]!, _matrix.multiply(this.propLocal[i]!));
    set.setColor(this.propOf[i]!, _color.setScalar(this.propTint[i]!));
  }

  private startFall(cx: number, cy: number): void {
    const { cols, rows } = this;
    const i = cy * cols + cx;
    if (this.tileOf[i]! < 0 || !Number.isNaN(this.fallTime[i]!)) return;
    // The wave starts at the far-left corner of the ring and runs around it both ways.
    const ring = Math.min(cx - 1, cy - 1, cols - 2 - cx, rows - 2 - cy);
    const x0 = 1 + ring;
    const y0 = 1 + ring;
    const w = cols - 3 - 2 * ring;
    const h = rows - 3 - 2 * ring;
    let s: number;
    if (cy === y0) s = cx - x0;
    else if (cx === x0 + w) s = w + (cy - y0);
    else if (cy === y0 + h) s = w + h + (x0 + w - cx);
    else s = 2 * w + h + (y0 + h - cy);
    const half = Math.max(1, w + h);
    this.fallTime[i] = -(Math.min(s, 2 * half - s) / half) * WAVE_SECONDS;
    const rng = this.rng;
    const angle = rng.next() * TAU;
    const o = i * 6;
    this.fallData[o] = Math.cos(angle);
    this.fallData[o + 1] = Math.sin(angle);
    this.fallData[o + 2] = 1.4 + rng.next() * 2.6;
    this.fallData[o + 3] = rng.signed() * 0.35;
    this.fallData[o + 4] = rng.signed() * 0.35;
    this.fallData[o + 5] = 0;
    this.falling.push(i);
    this.placeDoomed(i);
  }

  /** A collapsed slab that waits for the wave: already sunk a little and dark, never mistaken for floor. */
  private placeDoomed(i: number): void {
    const cx = i % this.cols;
    const x = this.cellX(cx);
    const z = this.cellZ((i - cx) / this.cols);
    const tile = this.tileOf[i]!;
    this.tiles.setMatrix(tile, _matrix.copy(this.tileLocal[i]!).setPosition(x, -DOOMED_SINK, z));
    _color
      .setRGB(this.tileTint[i * 3]!, this.tileTint[i * 3 + 1]!, this.tileTint[i * 3 + 2]!)
      .lerp(this.hazeColor, DOOMED_SHADE);
    this.tiles.setColor(tile, _color);
    const kind = this.propKind[i]!;
    if (kind !== PROP_NONE) {
      const set = this.propSets[kind]!;
      set.setMatrix(this.propOf[i]!, _matrix.copy(this.propLocal[i]!).setPosition(x, -DOOMED_SINK, z));
      set.setColor(this.propOf[i]!, _color.setScalar(this.propTint[i]!).lerp(this.hazeColor, DOOMED_SHADE));
    }
  }

  /** Pose of a dropping slab `t` seconds after it let go, as the matrix of its cell-local space. */
  private composeFall(i: number, t: number, out: Matrix4): Matrix4 {
    const o = i * 6;
    const y = -DOOMED_SINK - fallDepth(t);
    const cx = i % this.cols;
    const x = this.cellX(cx);
    const z = this.cellZ((i - cx) / this.cols);
    const s =
      y < this.waterLevel ? clamp01(1 - (this.waterLevel - y) / 1.2) : 1 - 0.5 * smoothstep(-2, this.fallEnd, y);
    // The slab tumbles around its own middle while it drifts away from its place.
    _quat.setFromAxisAngle(_axis.set(this.fallData[o]!, 0, this.fallData[o + 1]!), this.fallData[o + 2]! * t);
    out.compose(
      _pos.set(x + this.fallData[o + 3]! * t, y - TILE_THICKNESS / 2, z + this.fallData[o + 4]! * t),
      _quat,
      _scale.set(s, s, s),
    );
    return out.multiply(_lift);
  }

  /** Advances every animation of the grid. `alpha` is the interpolation factor between sim ticks. */
  update(dt: number, alpha: number, time: number): void {
    this.updateWarning(alpha, time);
    this.updateRising(dt);
    this.updateBurning(dt, alpha, time);
    this.updateFalls(dt);
    this.commit();
  }

  /** Crates raised during the round coming up out of the floor; a blast or a collapse cuts the show short. */
  private updateRising(dt: number): void {
    const { rising, riseAge } = this;
    for (let k = rising.length - 1; k >= 0; k--) {
      const i = rising[k]!;
      const t = riseAge[i]! + dt;
      const done = t >= RISE_SECONDS + SETTLE_SECONDS;
      if (done || this.burnTicks[i] !== 0 || !Number.isNaN(this.fallTime[i]!)) {
        riseAge[i] = Number.NaN;
        rising.splice(k, 1);
        if (done && this.burnTicks[i] === 0 && Number.isNaN(this.fallTime[i]!)) this.placeCell(i, 0, 0, 0, 0);
        continue;
      }
      riseAge[i] = t;
      this.placeRising(i, t);
    }
  }

  private updateWarning(alpha: number, time: number): void {
    if (this.warnRing < 0 || this.warnCells.length === 0) {
      this.warnHeat = 0;
      return;
    }
    const total = SIM.ringWarningTicks;
    const u = clamp01(1 - (this.warnTicks - alpha) / total);
    let heat: number;
    let amp: number;
    if (this.calm) {
      // Reduced motion: no blinking, the ring simply heats up, with a faint tremble.
      heat = lerp(0.3, 0.95, smoothstep(0, 1, u));
      amp = lerp(0.002, 0.01, u * u);
    } else {
      // The blink quickens from 1.5 to 3 Hz - a ring is a large area, and large areas must not
      // flash more often than three times a second - (the phase is the integral of the rate, so
      // it never skips); for the last moments the ring glows steadily and trembles hard: it is going.
      const seconds = total / TICK_RATE;
      const v = Math.min(u, WARN_STEADY_FROM);
      const phase = seconds * (WARN_MIN_HZ * v + ((WARN_MAX_HZ - WARN_MIN_HZ) / (2 * WARN_STEADY_FROM)) * v * v);
      const blink = smoothstep(0.15, 0.85, 0.5 - 0.5 * Math.cos(phase * TAU));
      heat = lerp(blink * lerp(0.6, 0.9, u), 0.95, smoothstep(WARN_STEADY_FROM, WARN_STEADY_FROM + 0.06, u));
      amp = lerp(0.006, 0.042, u * u * u);
    }
    this.warnHeat = heat;
    for (const i of this.warnCells) {
      if (!Number.isNaN(this.fallTime[i]!)) continue;
      const seed = i * 1.37;
      this.placeCell(
        i,
        Math.sin(time * 51 + seed) * amp,
        Math.abs(Math.sin(time * 37 + seed * 2.1)) * amp * 0.8 - amp * 0.4,
        Math.cos(time * 43 + seed * 1.7) * amp,
        heat,
      );
    }
  }

  private updateBurning(dt: number, alpha: number, time: number): void {
    const crates = this.propSets[PROP_CRATE]!;
    for (const i of this.burning) {
      if (this.propKind[i] !== PROP_CRATE || !Number.isNaN(this.fallTime[i]!)) continue;
      this.burnAge[i] = this.burnAge[i]! + dt;
      const progress = clamp01(1 - (this.burnTicks[i]! - alpha) / SIM.flameTicks);
      const cx = i % this.cols;
      const cy = (i - cx) / this.cols;
      const seed = i * 2.3;
      const s = 1 - 0.3 * progress;
      _quat.setFromAxisAngle(_axis.set(0, 0, 1), Math.sin(time * 41 + seed) * 0.05);
      _matrix.compose(_pos.set(this.cellX(cx), 0, this.cellZ(cy)), _quat, _scale.set(s, s * (1 - 0.15 * progress), s));
      crates.setMatrix(this.propOf[i]!, _matrix.multiply(this.propLocal[i]!));
      const glow = 0.5 + 0.5 * Math.sin(time * 23 + seed);
      _color.setScalar(this.propTint[i]!).lerp(CHARRED, clamp01(this.burnAge[i]! * 7));
      _color.lerp(EMBER_GLOW, glow * 0.45);
      crates.setColor(this.propOf[i]!, _color);
    }
  }

  private updateFalls(dt: number): void {
    const { falling, fallTime, fallData } = this;
    for (let k = falling.length - 1; k >= 0; k--) {
      const i = falling[k]!;
      const before = fallTime[i]!;
      const t = before + dt;
      fallTime[i] = t;
      if (t <= 0) continue;
      const cx = i % this.cols;
      const x = this.cellX(cx);
      const z = this.cellZ((i - cx) / this.cols);
      const y = -DOOMED_SINK - fallDepth(t);
      const tile = this.tileOf[i]!;
      const kind = this.propKind[i]!;
      const o = i * 6;
      if (fallData[o + 5] === 0 && y < this.waterLevel) {
        fallData[o + 5] = 1;
        this.effects.splash(x + fallData[o + 3]! * t, this.waterLevel, z + fallData[o + 4]! * t);
      }
      if (y < this.fallEnd) {
        this.tiles.setMatrix(tile, ZERO_MATRIX);
        if (kind !== PROP_NONE) {
          this.propSets[kind]!.setMatrix(this.propOf[i]!, ZERO_MATRIX);
          if (kind === PROP_CRATE) this.freeCrate(i);
          else this.propKind[i] = PROP_NONE;
        }
        fallTime[i] = Number.NaN;
        falling.splice(k, 1);
        continue;
      }
      // Pieces sink into the evening haze as they drop (they started dark already).
      const fade = Math.max(DOOMED_SHADE, (y < this.waterLevel ? 1 : smoothstep(-2, this.fallEnd, y)) * 0.85);
      this.composeFall(i, t, _fall);
      this.tiles.setMatrix(tile, _matrix.multiplyMatrices(_fall, this.tileLocal[i]!));
      _color
        .setRGB(this.tileTint[i * 3]!, this.tileTint[i * 3 + 1]!, this.tileTint[i * 3 + 2]!)
        .lerp(this.hazeColor, fade);
      this.tiles.setColor(tile, _color);
      if (kind !== PROP_NONE) {
        const set = this.propSets[kind]!;
        set.setMatrix(this.propOf[i]!, _matrix.multiplyMatrices(_fall, this.propLocal[i]!));
        set.setColor(this.propOf[i]!, _color.setScalar(this.propTint[i]!).lerp(this.hazeColor, fade));
      }
    }
  }

  private commit(): void {
    for (const set of this.sets) set.commit();
  }

  private buildStage(): void {
    const { kit, layout, bag } = this;
    const holeX = layout.halfX - 1;
    const holeZ = layout.halfZ - 1;
    const frame = new Mesh(bag.add(buildRing(layout.outerX, layout.outerZ, holeX, holeZ, 0, kit.stageDepth, 0.62)), [
      kit.stageTop,
      kit.stageSide,
    ]);
    frame.receiveShadow = true;
    frame.castShadow = true;
    const footing = new Mesh(
      bag.add(
        buildRing(
          layout.outerX - 0.32,
          layout.outerZ - 0.32,
          holeX + 0.3,
          holeZ + 0.3,
          -kit.stageDepth + 0.02,
          0.6,
          0.55,
        ),
      ),
      [kit.stageSide, kit.stageSide],
    );
    this.group.add(frame, footing);
  }

  dispose(): void {
    for (const set of this.sets) set.dispose();
  }
}
