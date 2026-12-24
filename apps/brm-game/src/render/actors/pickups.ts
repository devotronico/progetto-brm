/**
 * Pickups: chunky toy blocks, one colour and one big icon per kind, floating and
 * turning slowly above a glowing ring. The key of a dead automaton (adventure) is a
 * larger block in the colour of its seat, over a wider ring that beats, with the
 * glyph of the seat above it (tags.ts). One InstancedMesh per face of the atlas plus
 * one for all the rings.
 */
import {
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type CanvasTexture,
  type Scene,
} from 'three';
import { PICKUP_KINDS, TICK_RATE, type FloorPickupKind } from '../../config';
import type { GameEvent, GameState } from '../../sim/types';
import { paintingToTexture } from '../core/canvas';
import { clamp01, easeOutBack, type Rng } from '../core/math';
import { rbox, remapUv } from '../core/model';
import type { SeatColors } from '../core/seats';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { PICKUP_ATLAS, PICKUP_FACE_COLORS, paintGlowRing, paintPickupAtlas, pickupFace } from '../world/painters';

const BLOCK_SIZE = 0.46;
const FLOAT_HEIGHT = 0.48;
const POP_SECONDS = 0.42;
/** The key of a dead automaton: how much larger its block is, how high it floats, how much wider its ring gets as it beats. */
const KEY_SCALE = 1.28;
const KEY_HEIGHT = 0.56;
const KEY_BEAT = 0.22;
/** Height of the top of a key above the floor: the glyph of its seat goes there. */
const KEY_TOP = 0.98;

interface PickupView {
  id: number;
  /** Its face in the atlas: one mesh each. */
  face: number;
  /** The dead player whose key it is; null for any other pickup. */
  owner: number | null;
  cx: number;
  cy: number;
  spawnTick: number;
  seed: number;
  seen: number;
}

const _matrix = new Matrix4();
const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _up = new Vector3(0, 1, 0);
const _color = new Color();

export class PickupsView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly atlas: CanvasTexture;
  private readonly ringMap: CanvasTexture;
  private readonly blockMaterial: MeshLambertMaterial;
  private readonly ringMaterial: MeshBasicMaterial;
  private readonly blockGeometries: BufferGeometry[] = [];
  private readonly ringGeometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly faceColors: Color[] = [];
  private blocks: InstancedMesh[] = [];
  private rings: InstancedMesh | null = null;
  private capacity = 0;
  private shadows = false;

  private readonly live = new Map<number, PickupView>();
  private readonly riders: PickupView[] = [];
  private readonly pool: PickupView[] = [];
  private readonly counts: number[] = PICKUP_FACE_COLORS.map(() => 0);
  private stamp = 0;
  private tick = 0;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects, rng: Rng, anisotropy: number) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
    this.atlas = paintingToTexture(paintPickupAtlas(192), { anisotropy });
    this.ringMap = paintingToTexture(paintGlowRing(128));
    // A touch of self-illumination keeps the icons readable in the shade of a wall.
    this.blockMaterial = new MeshLambertMaterial({
      map: this.atlas,
      emissive: 0xffffff,
      emissiveMap: this.atlas,
      emissiveIntensity: 0.3,
    });
    this.ringMaterial = new MeshBasicMaterial({ map: this.ringMap, transparent: true, depthWrite: false });
    PICKUP_FACE_COLORS.forEach((color, index) => {
      const u = index % PICKUP_ATLAS.columns;
      const v = PICKUP_ATLAS.rows - 1 - Math.floor(index / PICKUP_ATLAS.columns);
      const geometry = rbox(BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE, 0.075, 2);
      remapUv(
        geometry,
        u / PICKUP_ATLAS.columns,
        v / PICKUP_ATLAS.rows,
        (u + 1) / PICKUP_ATLAS.columns,
        (v + 1) / PICKUP_ATLAS.rows,
      );
      this.blockGeometries.push(geometry);
      this.faceColors.push(new Color(color));
    });
  }

  setShadows(enabled: boolean): void {
    this.shadows = enabled;
    for (const mesh of this.blocks) mesh.castShadow = enabled;
  }

  /** New round: forget every pickup and make room for an arena of `cols` x `rows`. */
  reset(cols: number, rows: number): void {
    this.cols = cols;
    this.rows = rows;
    for (const view of this.live.values()) this.pool.push(view);
    for (const view of this.riders) this.pool.push(view);
    this.live.clear();
    this.riders.length = 0;
    this.stamp = 0;
    const cells = cols * rows;
    if (cells > this.capacity) {
      this.disposeMeshes();
      this.capacity = cells;
      this.blocks = this.blockGeometries.map((geometry) => {
        const mesh = new InstancedMesh(geometry, this.blockMaterial, cells);
        mesh.castShadow = this.shadows;
        return mesh;
      });
      this.rings = new InstancedMesh(this.ringGeometry, this.ringMaterial, cells);
      this.rings.setColorAt(0, _color.setRGB(1, 1, 1));
      this.rings.instanceColor!.setUsage(DynamicDrawUsage);
      this.rings.renderOrder = 3;
      for (const mesh of [...this.blocks, this.rings]) {
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        this.scene.add(mesh);
      }
    }
    for (const mesh of this.blocks) {
      mesh.count = 0;
      mesh.visible = false;
    }
    if (this.rings) {
      this.rings.count = 0;
      this.rings.visible = false;
    }
  }

  /**
   * Reconciles the pickups with `state.pickups` by id; the collect and fizzle
   * effects come from the events. A pickup whose floor collapsed rides it down.
   */
  sync(state: GameState, events: readonly GameEvent[], seats: readonly SeatColors[], arena: ArenaView): void {
    const stamp = ++this.stamp;
    this.tick = state.tick;
    for (const pickup of state.pickups) {
      let view = this.live.get(pickup.id);
      if (!view) {
        view = this.pool.pop() ?? { id: 0, face: 0, owner: null, cx: 0, cy: 0, spawnTick: 0, seed: 0, seen: 0 };
        view.id = pickup.id;
        view.seed = this.rng.next();
        this.live.set(pickup.id, view);
      }
      view.owner = pickup.kind === 'revive' ? pickup.player : null;
      view.face = this.faceOf(pickup.kind, view.owner, seats);
      view.cx = pickup.cx;
      view.cy = pickup.cy;
      view.spawnTick = pickup.spawnTick;
      view.seen = stamp;
    }
    for (const event of events) {
      if (event.type === 'pickupCollected') {
        const seat = seats[event.player];
        if (seat)
          this.effects.pickupCollect(
            arena.cellX(event.cx),
            FLOAT_HEIGHT,
            arena.cellZ(event.cy),
            seat.color,
            seat.light,
          );
      } else if (event.type === 'pickupDestroyed') {
        // One revealed and destroyed on the same tick was never on stage.
        const face = this.live.get(event.pickupId)?.face ?? this.faceOf(event.kind, null, seats);
        this.effects.pickupFizzle(arena.cellX(event.cx), FLOAT_HEIGHT, arena.cellZ(event.cy), this.faceColors[face]!);
      }
    }
    for (const view of this.live.values()) {
      if (view.seen === stamp) continue;
      this.live.delete(view.id);
      if (arena.collapseDelay(view.cx, view.cy) >= 0) this.riders.push(view);
      else this.pool.push(view);
    }
  }

  private faceOf(kind: FloorPickupKind, owner: number | null, seats: readonly SeatColors[]): number {
    return pickupFace(kind, owner === null ? 0 : seats[owner]?.look.slot);
  }

  /** World position of the top of the key of this dead player, for the glyph of its seat. False when there is none. */
  keyOf(player: number, out: Vector3): boolean {
    for (const view of this.live.values()) {
      if (view.owner !== player) continue;
      out.set(view.cx - (this.cols - 1) / 2, KEY_TOP, view.cy - (this.rows - 1) / 2);
      return true;
    }
    return false;
  }

  /** The pickups on the floor (for the sandbox checks); `owner` is the dead player whose key it is. */
  probe(): { id: number; kind: FloorPickupKind; owner: number | null; cx: number; cy: number }[] {
    return [...this.live.values()].map(({ id, face, owner, cx, cy }) => ({
      id,
      kind: owner === null ? PICKUP_KINDS[face]! : 'revive',
      owner,
      cx,
      cy,
    }));
  }

  update(alpha: number, time: number, arena: ArenaView): void {
    const rings = this.rings;
    if (!rings) return;
    const { counts, blocks } = this;
    counts.fill(0);
    let ringCount = 0;
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;

    for (const view of this.live.values()) {
      const x = view.cx - ox;
      const z = view.cy - oz;
      const age = (this.tick - view.spawnTick - 1 + alpha) / TICK_RATE;
      const pop = easeOutBack(clamp01(age / POP_SECONDS));
      const phase = time * 2.3 + view.seed * 20;
      const key = view.owner !== null;
      const scale = pop * (1 + Math.sin(phase * 2) * 0.02) * (key ? KEY_SCALE : 1);
      _quat.setFromAxisAngle(_up, time * 1.05 + view.seed * 6.28);
      _matrix.compose(
        _pos.set(x, (key ? KEY_HEIGHT : FLOAT_HEIGHT) + Math.sin(phase) * 0.055 + (1 - pop) * 0.2, z),
        _quat,
        _scale.setScalar(scale),
      );
      blocks[view.face]!.setMatrixAt(counts[view.face]!++, _matrix);

      const pulse = 0.9 + 0.1 * Math.sin(phase * 1.3) + (key ? KEY_BEAT * (0.5 + 0.5 * Math.sin(time * 4.6)) : 0);
      _quat.setFromAxisAngle(_up, -time * 0.7 + view.seed * 3);
      _matrix.compose(_pos.set(x, 0.02, z), _quat, _scale.set(0.98 * pop * pulse, 1, 0.98 * pop * pulse));
      rings.setMatrixAt(ringCount, _matrix);
      rings.setColorAt(ringCount, _color.copy(this.faceColors[view.face]!).multiplyScalar(1.25 + 0.25 * pulse));
      ringCount++;
      this.effects.blobs.add(x, z, 0.5);
    }

    // Pickups that lost their floor ride the slab down.
    for (let k = this.riders.length - 1; k >= 0; k--) {
      const view = this.riders[k]!;
      if (!arena.fallTransform(view.cx, view.cy, _fall)) {
        this.riders.splice(k, 1);
        this.pool.push(view);
        continue;
      }
      _quat.setFromAxisAngle(_up, view.seed * 6.28);
      _matrix.compose(_pos.set(view.cx - ox, FLOAT_HEIGHT, view.cy - oz), _quat, _scale.setScalar(1));
      blocks[view.face]!.setMatrixAt(counts[view.face]!++, _matrix.premultiply(_fall));
    }

    for (let face = 0; face < blocks.length; face++) {
      const mesh = blocks[face]!;
      mesh.count = counts[face]!;
      mesh.visible = mesh.count > 0;
      if (mesh.count > 0) mesh.instanceMatrix.needsUpdate = true;
    }
    rings.count = ringCount;
    rings.visible = ringCount > 0;
    if (ringCount > 0) {
      rings.instanceMatrix.needsUpdate = true;
      rings.instanceColor!.needsUpdate = true;
    }
  }

  private disposeMeshes(): void {
    for (const mesh of this.blocks) {
      this.scene.remove(mesh);
      mesh.dispose();
    }
    this.blocks = [];
    if (this.rings) {
      this.scene.remove(this.rings);
      this.rings.dispose();
      this.rings = null;
    }
  }

  dispose(): void {
    this.disposeMeshes();
    for (const geometry of this.blockGeometries) geometry.dispose();
    this.ringGeometry.dispose();
    this.blockMaterial.dispose();
    this.ringMaterial.dispose();
    this.atlas.dispose();
    this.ringMap.dispose();
  }
}
