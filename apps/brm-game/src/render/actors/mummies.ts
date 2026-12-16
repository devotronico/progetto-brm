/**
 * The mummies and their spikes: one mummy puppet per living mummy, animated
 * from the state (position, heading, chase, pyramid, power) and from visual time
 * (the stiff march, the pyramid rising out of the floor and sinking back); the
 * floors of spikes, one InstancedMesh for all of them, stay until a blast breaks
 * them or the round ends.
 */
import {
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import { TICK_RATE } from '../../config';
import type { Dir, GameEvent, GameState } from '../../sim/types';
import { angleDelta, clamp01, damp, easeOutBack, hash2, lerp, TAU, type Rng } from '../core/math';
import { cyl, mergeParts, part, rbox, shadeVertical, xf } from '../core/model';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { buildMummy, disposeMummy, MUMMY, type MummyModel } from './mummy';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
/** March cycles per tile walked. */
const STRIDE_RATE = TAU / 0.66;
/** As tall as the zombies, so they read at a glance. */
const MUMMY_SCALE = 1.16;
/** Seconds for the pyramid to rise out of the floor, and to sink back. */
const RISE_SECONDS = 0.18;
const SINK_SECONDS = 0.35;
const SPIKES_POP_SECONDS = 0.22;

const _matrix = new Matrix4();
const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _up = new Vector3(0, 1, 0);

class MummyPuppet {
  readonly root = new Group();
  readonly rig = new Group();
  readonly body: Mesh;
  readonly head: Mesh;
  readonly eyes: Mesh;
  readonly feet: [Mesh, Mesh];
  readonly arms: [Mesh, Mesh];
  /** Not under the root: it stays square with the grid whichever way the mummy faces. */
  readonly pyramid: Mesh;
  private readonly solid: Mesh[];

  constructor(model: MummyModel, skin: MeshPhongMaterial, stone: MeshPhongMaterial, eyes: MeshBasicMaterial) {
    this.body = new Mesh(model.body, skin);
    this.body.position.y = MUMMY.hipY;
    this.head = new Mesh(model.head, skin);
    this.head.position.y = MUMMY.neckY;
    this.eyes = new Mesh(model.eyes, eyes);
    const foot = (side: number): Mesh => {
      const mesh = new Mesh(model.foot, skin);
      mesh.position.x = side * MUMMY.footX;
      return mesh;
    };
    const arm = (side: number): Mesh => {
      const mesh = new Mesh(model.arm, skin);
      mesh.position.set(side * MUMMY.shoulderX, MUMMY.shoulderY, 0);
      return mesh;
    };
    this.feet = [foot(-1), foot(1)];
    this.arms = [arm(-1), arm(1)];
    this.head.add(this.eyes);
    this.body.add(this.head, this.arms[0], this.arms[1]);
    this.rig.add(this.body, this.feet[0], this.feet[1]);
    this.root.add(this.rig);
    this.root.scale.setScalar(MUMMY_SCALE);
    this.pyramid = new Mesh(model.pyramid, stone);
    this.pyramid.visible = false;
    this.solid = [this.body, this.head, this.feet[0], this.feet[1], this.arms[0], this.arms[1], this.pyramid];
    for (const mesh of this.solid) mesh.receiveShadow = true;
  }

  setShadows(enabled: boolean): void {
    for (const mesh of this.solid) mesh.castShadow = enabled;
  }
}

interface MummyActor {
  id: number;
  puppet: MummyPuppet;
  riding: boolean;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  chasing: boolean;
  sheltered: boolean;
  /** Is its pyramid ready (eyes aglow)? */
  ready: boolean;
  /** 0..1, follows `chasing`: it leans into the march. */
  fury: number;
  /** 0..1: how far the pyramid is out of the floor. */
  cover: number;
  /** 0..1: how bright its eyes are. */
  glow: number;
  speed: number;
  yaw: number;
  walk: number;
  stride: number;
  seed: number;
  seen: number;
}

export class MummiesView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly model = buildMummy();
  private readonly skin = new MeshPhongMaterial({ vertexColors: true, shininess: 10, specular: 0x2a2a30 });
  private readonly stone = new MeshPhongMaterial({ vertexColors: true, shininess: 24, specular: 0x4a3a20 });
  /** Each mummy has its own eye material: the glow fades in and out with its power. */
  private readonly eyeMaterials = new Map<MummyPuppet, MeshBasicMaterial>();
  private readonly live = new Map<number, MummyActor>();
  private readonly pool: MummyPuppet[] = [];
  private shadows = false;
  private stamp = 0;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
  }

  setShadows(enabled: boolean): void {
    this.shadows = enabled;
    for (const actor of this.live.values()) actor.puppet.setShadows(enabled);
    for (const puppet of this.pool) puppet.setShadows(enabled);
  }

  startRound(state: GameState): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    this.cols = state.cols;
    this.rows = state.rows;
    this.stamp = 0;
    this.sync(state, [], null);
    for (const actor of this.live.values()) {
      actor.cover = actor.sheltered ? 1 : 0;
      actor.glow = actor.ready ? 1 : 0;
    }
  }

  /** Reconciles the puppets with the mummies of `state.enemies` by id; deaths come from the events. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const e of state.enemies) {
      if (e.kind !== 'mummy') continue;
      let actor = this.live.get(e.id);
      if (!actor) {
        actor = this.spawn(e.id, e.x, e.y, e.dir);
        this.live.set(e.id, actor);
      }
      actor.prevX = actor.x;
      actor.prevY = actor.y;
      actor.x = e.x;
      actor.y = e.y;
      actor.dir = e.dir;
      actor.moving = e.moving;
      actor.chasing = e.chasing;
      actor.sheltered = e.sheltered;
      actor.ready = e.powerTicks === 0;
      actor.speed = Math.min(6, Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) * TICK_RATE);
      actor.seen = stamp;
    }
    for (const event of events) {
      if (event.type === 'mummySheltered' || event.type === 'mummyUncovered') {
        const actor = this.live.get(event.enemyId);
        // Snapping to the centre of its cell is not a step: no in-between frames.
        if (actor && event.type === 'mummySheltered') {
          actor.prevX = actor.x;
          actor.prevY = actor.y;
        }
        if (arena) this.effects.sandPuff(arena.cellX(event.cx), arena.cellZ(event.cy), event.type === 'mummySheltered');
        continue;
      }
      if (event.type !== 'enemyDied') continue;
      const actor = this.live.get(event.enemyId);
      if (!actor || actor.riding) continue;
      if (event.cause === 'fall' && arena && arena.collapseDelay(Math.round(event.x), Math.round(event.y)) >= 0) {
        actor.riding = true;
        actor.x = event.x;
        actor.y = event.y;
        actor.seen = stamp;
        continue;
      }
      if (arena) this.effects.mummyBurst(arena.cellX(event.x), arena.cellZ(event.y));
      this.release(actor);
    }
    for (const actor of [...this.live.values()]) {
      if (actor.seen !== stamp && !actor.riding) this.release(actor);
    }
  }

  private spawn(id: number, x: number, y: number, dir: Dir): MummyActor {
    let puppet = this.pool.pop();
    if (!puppet) {
      const eyes = new MeshBasicMaterial({ color: new Color() });
      puppet = new MummyPuppet(this.model, this.skin, this.stone, eyes);
      this.eyeMaterials.set(puppet, eyes);
      puppet.setShadows(this.shadows);
    }
    puppet.root.matrixAutoUpdate = true;
    puppet.root.visible = true;
    puppet.rig.visible = true;
    puppet.pyramid.matrixAutoUpdate = true;
    puppet.pyramid.visible = false;
    this.scene.add(puppet.root, puppet.pyramid);
    return {
      id,
      puppet,
      riding: false,
      prevX: x,
      prevY: y,
      x,
      y,
      dir,
      moving: false,
      chasing: false,
      sheltered: false,
      ready: true,
      fury: 0,
      cover: 0,
      glow: 1,
      speed: 0,
      yaw: FACING_YAW[dir]!,
      walk: this.rng.next() * TAU,
      stride: 0,
      seed: this.rng.next() * 10,
      seen: 0,
    };
  }

  private release(actor: MummyActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.puppet.root, actor.puppet.pyramid);
    actor.puppet.root.matrixAutoUpdate = true;
    this.pool.push(actor.puppet);
  }

  /** The mummies on stage (for the sandbox checks): id, world position, pyramid, eyes, riding. */
  probe(): { id: number; x: number; z: number; cover: number; glow: number; riding: boolean }[] {
    return [...this.live.values()].map(({ id, puppet, cover, glow, riding }) => ({
      id,
      x: puppet.root.position.x,
      z: puppet.root.position.z,
      cover,
      glow,
      riding,
    }));
  }

  update(alpha: number, dt: number, time: number, arena: ArenaView): void {
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    for (const actor of [...this.live.values()]) {
      if (actor.riding) {
        this.updateRiding(actor, ox, oz, arena);
        continue;
      }
      const wx = lerp(actor.prevX, actor.x, alpha) - ox;
      const wz = lerp(actor.prevY, actor.y, alpha) - oz;
      this.updateAlive(actor, wx, wz, dt, time);
    }
  }

  private updateAlive(actor: MummyActor, wx: number, wz: number, dt: number, time: number): void {
    const { puppet } = actor;
    const { rig, body, head, eyes, feet, arms, pyramid } = puppet;
    const turn = angleDelta(actor.yaw, FACING_YAW[actor.dir]!);
    actor.yaw += turn * (1 - Math.exp(-8 * dt));
    actor.stride = damp(actor.stride, actor.moving ? 1 : 0, 10, dt);
    actor.fury = damp(actor.fury, actor.chasing ? 1 : 0, 8, dt);
    actor.walk += actor.speed * dt * STRIDE_RATE;
    const stride = actor.stride;
    const fury = actor.fury;
    const step = Math.sin(actor.walk);
    const lift = Math.cos(actor.walk);
    const idle = Math.sin(time * 1.1 + actor.seed);

    puppet.root.position.set(wx, 0, wz);
    puppet.root.rotation.y = actor.yaw;
    // A stiff march: the whole body tips from one leg to the other, the knees never bend.
    rig.position.y = Math.abs(step) * 0.03 * stride + idle * 0.008 * (1 - stride);
    rig.rotation.set(0.05 + 0.1 * fury, 0, step * 0.09 * stride + idle * 0.02);
    body.rotation.set(0.04 + 0.08 * fury, 0, 0);
    head.rotation.set(-0.22 - 0.08 * fury, Math.sin(time * 0.6 + actor.seed * 2) * 0.2 * (1 - fury), idle * 0.05);
    // Arms straight out in front, a little higher in the chase.
    const reach = -0.05 - 0.2 * fury;
    arms[0].rotation.set(reach + step * 0.06 * stride, 0, 0.05);
    arms[1].rotation.set(reach - step * 0.06 * stride, 0, -0.05);
    feet[0].position.z = step * 0.11 * stride;
    feet[0].position.y = Math.max(0, lift) * 0.04 * stride;
    feet[1].position.z = -step * 0.11 * stride;
    feet[1].position.y = Math.max(0, -lift) * 0.04 * stride;

    // The eyes glow while the pyramid is ready, with a slow pulse; dull embers otherwise.
    actor.glow = damp(actor.glow, actor.ready ? 1 : 0, 6, dt);
    const material = this.eyeMaterials.get(puppet);
    if (material) {
      const pulse = 1 + Math.sin(time * 3 + actor.seed) * 0.12 * actor.glow;
      material.color.setRGB(
        0.22 + 2.1 * actor.glow * pulse,
        0.12 + 1.45 * actor.glow * pulse,
        0.06 + 0.25 * actor.glow,
      );
    }
    eyes.scale.setScalar(0.85 + 0.2 * actor.glow);

    // The pyramid rises fast and sinks slowly.
    const target = actor.sheltered ? 1 : 0;
    actor.cover =
      target > actor.cover
        ? Math.min(1, actor.cover + dt / RISE_SECONDS)
        : Math.max(0, actor.cover - dt / SINK_SECONDS);
    pyramid.visible = actor.cover > 0.001;
    if (pyramid.visible) {
      const s = actor.sheltered ? easeOutBack(actor.cover) : actor.cover;
      pyramid.position.set(wx, 0, wz);
      pyramid.scale.set(0.92 + 0.08 * s, Math.max(0.001, s), 0.92 + 0.08 * s);
    }
    // Under a pyramid all the way up, the figure is hidden; its shadow too.
    puppet.rig.visible = actor.cover < 0.95;
    if (puppet.rig.visible) this.effects.blobs.add(wx, wz, 0.7);
    else this.effects.blobs.add(wx, wz, 1);
  }

  private updateRiding(actor: MummyActor, ox: number, oz: number, arena: ArenaView): void {
    const cx = Math.round(actor.x);
    const cy = Math.round(actor.y);
    if (!arena.fallTransform(cx, cy, _fall)) {
      this.release(actor);
      return;
    }
    const { root, pyramid } = actor.puppet;
    root.matrixAutoUpdate = false;
    _quat.setFromAxisAngle(_up, actor.yaw);
    root.matrix
      .compose(_pos.set(actor.x - ox, 0, actor.y - oz), _quat, _scale.setScalar(MUMMY_SCALE))
      .premultiply(_fall);
    root.matrixWorldNeedsUpdate = true;
    if (pyramid.visible) {
      pyramid.matrixAutoUpdate = false;
      pyramid.matrix
        .compose(_pos.set(actor.x - ox, 0, actor.y - oz), _quat.identity(), _scale.set(1, actor.cover, 1))
        .premultiply(_fall);
      pyramid.matrixWorldNeedsUpdate = true;
    }
  }

  dispose(): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    for (const puppet of this.pool) puppet.pyramid.matrixAutoUpdate = true;
    this.pool.length = 0;
    for (const material of this.eyeMaterials.values()) material.dispose();
    this.eyeMaterials.clear();
    disposeMummy(this.model);
    this.skin.dispose();
    this.stone.dispose();
  }
}

/** One floor of spikes: a steel plate studded with blades, in the space of a cell. */
function buildSpikes(): BufferGeometry {
  const parts = [part(rbox(0.84, 0.05, 0.84, 0.02), 0x5b5f73, xf(0, 0.025, 0))];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const x = (i - 1) * 0.26 + (j % 2 === 0 ? 0 : 0.04);
      const z = (j - 1) * 0.26;
      const tall = 0.26 + ((i * 7 + j * 3) % 3) * 0.04;
      parts.push(part(cyl(0.004, 0.06, tall, 6), 0xd9dde8, xf(x, 0.05 + tall / 2, z)));
    }
  }
  return shadeVertical(mergeParts(parts), 0, 0.4, 0.55);
}

/** The floors of spikes of the state, one instance each. */
export class SpikeFloors {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly geometry = buildSpikes();
  private readonly material = new MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0xb0b6c8 });
  private mesh: InstancedMesh | null = null;
  private capacity = 0;
  /** Floors shown, with the visual time each appeared at. */
  private cells: { cx: number; cy: number; born: number }[] = [];
  private time = 0;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects) {
    this.scene = scene;
    this.effects = effects;
  }

  setShadows(enabled: boolean): void {
    if (this.mesh) this.mesh.castShadow = enabled;
  }

  /** New round: room for an arena of `cols` x `rows`. */
  reset(cols: number, rows: number): void {
    this.cols = cols;
    this.rows = rows;
    this.cells = [];
    const size = cols * rows;
    if (size > this.capacity) {
      this.disposeMesh();
      this.capacity = size;
      this.mesh = new InstancedMesh(this.geometry, this.material, size);
      this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.mesh.receiveShadow = true;
      this.scene.add(this.mesh);
    }
    if (this.mesh) {
      this.mesh.count = 0;
      this.mesh.visible = false;
    }
  }

  /** `settled`: floors already there when the round (re)starts appear without popping. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null, settled = false): void {
    const kept: typeof this.cells = [];
    for (const { cx, cy } of state.spikes) {
      const old = this.cells.find((c) => c.cx === cx && c.cy === cy);
      kept.push(old ?? { cx, cy, born: settled ? -Infinity : this.time });
    }
    this.cells = kept;
    if (!arena) return;
    for (const event of events) {
      if (event.type !== 'puddleCleared' || event.kind !== 'spikes') continue;
      this.effects.spikesBreak(arena.cellX(event.cx), arena.cellZ(event.cy));
    }
  }

  prepare(): () => void {
    const mesh = this.mesh;
    if (!mesh || mesh.visible) return () => undefined;
    mesh.visible = true;
    return () => {
      mesh.visible = false;
    };
  }

  probe(): { cx: number; cy: number }[] {
    return this.cells.map(({ cx, cy }) => ({ cx, cy }));
  }

  update(dt: number): void {
    this.time += dt;
    const mesh = this.mesh;
    if (!mesh) return;
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    let count = 0;
    for (const { cx, cy, born } of this.cells) {
      // The blades spring up out of the plate.
      const pop = easeOutBack(clamp01((this.time - born) / SPIKES_POP_SECONDS));
      _quat.setFromAxisAngle(_up, Math.floor(hash2(cx, cy) * 4) * (Math.PI / 2));
      _matrix.compose(_pos.set(cx - ox, 0.005, cy - oz), _quat, _scale.set(1, Math.max(0.05, pop), 1));
      mesh.setMatrixAt(count++, _matrix);
    }
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) mesh.instanceMatrix.needsUpdate = true;
  }

  private disposeMesh(): void {
    if (!this.mesh) return;
    this.scene.remove(this.mesh);
    this.mesh.dispose();
    this.mesh = null;
  }

  dispose(): void {
    this.disposeMesh();
    this.geometry.dispose();
    this.material.dispose();
  }
}
