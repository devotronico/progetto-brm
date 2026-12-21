/**
 * The zombies of the custom maps and what they leave behind (the slimes are in
 * slimes.ts): one zombie puppet per living zombie, animated from the state (position, heading, chasing) and
 * from visual time (the shuffle, the lolling head), and the acid puddles, one
 * InstancedMesh for all of them, that bubble, and swell and boil before they spread.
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
  PlaneGeometry,
  Quaternion,
  Vector3,
  type CanvasTexture,
  type Scene,
} from 'three';
import { TICK_RATE } from '../../config';
import type { Dir, GameEvent, GameState } from '../../sim/types';
import { paintingToTexture } from '../core/canvas';
import { angleDelta, clamp01, damp, easeOutBack, hash2, lerp, TAU, type Rng } from '../core/math';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { paintAcidPuddle } from '../world/painters';
import { buildZombie, disposeZombie, ZOMBIE, type ZombieModel } from './zombie';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
/** Shuffle cycles per tile walked. */
const STRIDE_RATE = TAU / 0.7;
const PUDDLE_SIZE = 1.06;
/** The zombies stand a little taller than the automata: they must read at a glance. */
const ZOMBIE_SCALE = 1.18;
const PUDDLE_POP_SECONDS = 0.35;
/** Bubbles per second on each puddle. */
const BUBBLE_RATE = 2.2;
/** A puddle about to spread swells over its last ticks before it does (1.5 s) … */
const SPREAD_WARN_TICKS = 90;
/** … by this share at most, wobbling faster and bubbling up to this many times as much. */
const SPREAD_SWELL = 0.16;
const SPREAD_BUBBLES = 5;

const _matrix = new Matrix4();
const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _up = new Vector3(0, 1, 0);

class ZombiePuppet {
  readonly root = new Group();
  readonly rig = new Group();
  readonly body: Mesh;
  readonly head: Mesh;
  readonly eyes: Mesh;
  readonly feet: [Mesh, Mesh];
  readonly arms: [Mesh, Mesh];
  private readonly solid: Mesh[];

  constructor(model: ZombieModel, skin: MeshPhongMaterial, calmEyes: MeshBasicMaterial) {
    this.body = new Mesh(model.body, skin);
    this.body.position.y = ZOMBIE.hipY;
    this.head = new Mesh(model.head, skin);
    this.head.position.y = ZOMBIE.neckY;
    this.eyes = new Mesh(model.eyes, calmEyes);
    const foot = (side: number): Mesh => {
      const mesh = new Mesh(model.foot, skin);
      mesh.position.x = side * ZOMBIE.footX;
      return mesh;
    };
    const arm = (side: number): Mesh => {
      const mesh = new Mesh(model.arm, skin);
      mesh.position.set(side * ZOMBIE.shoulderX, ZOMBIE.shoulderY, 0);
      return mesh;
    };
    this.feet = [foot(-1), foot(1)];
    this.arms = [arm(-1), arm(1)];
    this.head.add(this.eyes);
    this.body.add(this.head, this.arms[0], this.arms[1]);
    this.rig.add(this.body, this.feet[0], this.feet[1]);
    this.root.add(this.rig);
    this.root.scale.setScalar(ZOMBIE_SCALE);
    this.solid = [this.body, this.head, this.feet[0], this.feet[1], this.arms[0], this.arms[1]];
    for (const mesh of this.solid) mesh.receiveShadow = true;
  }

  setShadows(enabled: boolean): void {
    for (const mesh of this.solid) mesh.castShadow = enabled;
  }
}

interface ZombieActor {
  id: number;
  puppet: ZombiePuppet;
  /** Alive on the floor, or riding a collapsing slab down. */
  riding: boolean;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  chasing: boolean;
  /** 0..1, follows `chasing`: hunches it forward and lights its eyes up. */
  fury: number;
  speed: number;
  yaw: number;
  walk: number;
  stride: number;
  seed: number;
  seen: number;
}

export class EnemiesView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly model = buildZombie();
  private readonly skin = new MeshPhongMaterial({ vertexColors: true, shininess: 18, specular: 0x30303a });
  /** Eyes are brighter than white so that they bloom: pale while it wanders, red while it chases. */
  private readonly calmEyes = new MeshBasicMaterial({ color: new Color(1, 0.96, 0.7).multiplyScalar(1.4) });
  private readonly angryEyes = new MeshBasicMaterial({ color: new Color(1, 0.25, 0.12).multiplyScalar(2.2) });
  private readonly live = new Map<number, ZombieActor>();
  private readonly pool: ZombiePuppet[] = [];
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

  /** New round: the zombies of the state, standing where it puts them. */
  startRound(state: GameState): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    this.cols = state.cols;
    this.rows = state.rows;
    this.stamp = 0;
    this.sync(state, [], null);
  }

  /** Reconciles the puppets with the zombies of `state.enemies` by id; deaths come from the events. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const e of state.enemies) {
      if (e.kind !== 'zombie') continue;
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
      actor.speed = Math.min(6, Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) * TICK_RATE);
      actor.seen = stamp;
    }
    for (const event of events) {
      if (event.type !== 'enemyDied') continue;
      const actor = this.live.get(event.enemyId);
      if (!actor || actor.riding) continue;
      if (event.cause === 'fall' && arena && arena.collapseDelay(Math.round(event.x), Math.round(event.y)) >= 0) {
        // It rides its slab down, like the pickups.
        actor.riding = true;
        actor.x = event.x;
        actor.y = event.y;
        actor.seen = stamp;
        continue;
      }
      if (arena) this.effects.zombieBurst(arena.cellX(event.x), arena.cellZ(event.y));
      this.release(actor);
    }
    for (const actor of [...this.live.values()]) {
      if (actor.seen !== stamp && !actor.riding) this.release(actor);
    }
  }

  private spawn(id: number, x: number, y: number, dir: Dir): ZombieActor {
    let puppet = this.pool.pop();
    if (!puppet) {
      puppet = new ZombiePuppet(this.model, this.skin, this.calmEyes);
      puppet.setShadows(this.shadows);
    }
    puppet.root.matrixAutoUpdate = true;
    puppet.root.visible = true;
    this.scene.add(puppet.root);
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
      fury: 0,
      speed: 0,
      yaw: FACING_YAW[dir]!,
      walk: this.rng.next() * TAU,
      stride: 0,
      seed: this.rng.next() * 10,
      seen: 0,
    };
  }

  private release(actor: ZombieActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.puppet.root);
    actor.puppet.root.matrixAutoUpdate = true;
    this.pool.push(actor.puppet);
  }

  /** The zombies on stage (for the sandbox checks): id, world position, chasing. */
  probe(): { id: number; x: number; z: number; chasing: boolean; riding: boolean }[] {
    return [...this.live.values()].map(({ id, puppet, chasing, riding }) => ({
      id,
      x: puppet.root.position.x,
      z: puppet.root.position.z,
      chasing,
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

  private updateAlive(actor: ZombieActor, wx: number, wz: number, dt: number, time: number): void {
    const { puppet } = actor;
    const { rig, body, head, eyes, feet, arms } = puppet;
    const turn = angleDelta(actor.yaw, FACING_YAW[actor.dir]!);
    actor.yaw += turn * (1 - Math.exp(-9 * dt));
    actor.stride = damp(actor.stride, actor.moving ? 1 : 0, 10, dt);
    actor.fury = damp(actor.fury, actor.chasing ? 1 : 0, 8, dt);
    actor.walk += actor.speed * dt * STRIDE_RATE;
    const stride = actor.stride;
    const fury = actor.fury;
    const step = Math.sin(actor.walk);
    const lift = Math.cos(actor.walk);
    const idle = Math.sin(time * 1.4 + actor.seed);

    puppet.root.position.set(wx, 0, wz);
    puppet.root.rotation.y = actor.yaw;
    // A lurching shuffle: it rolls from one foot to the other.
    rig.position.y = Math.abs(step) * 0.035 * stride + idle * 0.01 * (1 - stride);
    rig.rotation.set(0, 0, step * 0.13 * stride + idle * 0.04);
    body.rotation.set(0.1 + 0.16 * fury + Math.abs(step) * 0.04 * stride, 0, 0);
    head.rotation.set(
      -0.3 - 0.12 * fury + Math.sin(time * 2.1 + actor.seed) * 0.07,
      Math.sin(time * 0.8 + actor.seed * 2) * 0.25 * (1 - fury),
      0.22 + Math.sin(time * 0.7 + actor.seed) * 0.12,
    );
    eyes.material = fury > 0.5 ? this.angryEyes : this.calmEyes;
    eyes.scale.setScalar(1 + fury * 0.15 + (fury > 0.5 ? Math.sin(time * 14) * 0.06 : 0));
    // Arms out in front, swaying out of step; raised higher in the chase.
    const reach = -0.15 - 0.35 * fury;
    arms[0].rotation.set(reach + step * 0.18 * stride + Math.sin(time * 1.9 + actor.seed) * 0.05, 0, 0.08);
    arms[1].rotation.set(reach - step * 0.18 * stride + Math.sin(time * 1.7 + actor.seed) * 0.05, 0, -0.08);
    // The feet drag rather than lift.
    feet[0].position.z = step * 0.09 * stride;
    feet[0].position.y = Math.max(0, lift) * 0.025 * stride;
    feet[1].position.z = -step * 0.09 * stride;
    feet[1].position.y = Math.max(0, -lift) * 0.025 * stride;
    this.effects.blobs.add(wx, wz, 0.7);
  }

  private updateRiding(actor: ZombieActor, ox: number, oz: number, arena: ArenaView): void {
    const cx = Math.round(actor.x);
    const cy = Math.round(actor.y);
    if (!arena.fallTransform(cx, cy, _fall)) {
      this.release(actor);
      return;
    }
    const { root } = actor.puppet;
    root.matrixAutoUpdate = false;
    _quat.setFromAxisAngle(_up, actor.yaw);
    root.matrix
      .compose(_pos.set(actor.x - ox, 0, actor.y - oz), _quat, _scale.setScalar(ZOMBIE_SCALE))
      .premultiply(_fall);
    root.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    this.pool.length = 0;
    disposeZombie(this.model);
    this.skin.dispose();
    this.calmEyes.dispose();
    this.angryEyes.dispose();
  }
}

/** An acid puddle as drawn: its countdown to the spread, and the visual time it appeared at. */
interface AcidCell {
  cx: number;
  cy: number;
  timer: number;
  born: number;
}

/** The acid puddles of the state, one instance each. */
export class AcidPuddles {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly texture: CanvasTexture;
  private readonly material: MeshBasicMaterial;
  private readonly geometry = new PlaneGeometry(PUDDLE_SIZE, PUDDLE_SIZE).rotateX(-Math.PI / 2);
  private mesh: InstancedMesh | null = null;
  private capacity = 0;
  private cells: AcidCell[] = [];
  /** The puddles of the latest sync by cell index (and the spare map for the next one). */
  private byCell = new Map<number, AcidCell>();
  private spare = new Map<number, AcidCell>();
  /** Visual time of the latest frame. */
  private clock = 0;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
    this.texture = paintingToTexture(paintAcidPuddle(128));
    // A little brighter than the floor light, so that the acid glows in the shade too.
    this.material = new MeshBasicMaterial({
      map: this.texture,
      color: new Color(1.15, 1.15, 1.15),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  }

  /** New round: room for an arena of `cols` x `rows`. */
  reset(cols: number, rows: number): void {
    this.cols = cols;
    this.rows = rows;
    this.cells = [];
    this.byCell.clear();
    const size = cols * rows;
    if (size > this.capacity) {
      this.disposeMesh();
      this.capacity = size;
      this.mesh = new InstancedMesh(this.geometry, this.material, size);
      this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 2;
      this.scene.add(this.mesh);
    }
    if (this.mesh) {
      this.mesh.count = 0;
      this.mesh.visible = false;
    }
  }

  sync(state: GameState): void {
    const next = this.spare;
    next.clear();
    this.cells = state.acid.map(({ cx, cy, timer }) => {
      const cell = cy * this.cols + cx;
      const before = this.byCell.get(cell);
      // New on the floor, or spilled afresh (its countdown went back up: another zombie burst on it): it pops up.
      const born = before && timer <= before.timer ? before.born : this.clock;
      const entry = { cx, cy, timer, born };
      next.set(cell, entry);
      return entry;
    });
    this.spare = this.byCell;
    this.byCell = next;
  }

  /** Shows the mesh for a moment, so that its shader is compiled with the rest of the round; returns the undo. */
  prepare(): () => void {
    const mesh = this.mesh;
    if (!mesh || mesh.visible) return () => undefined;
    mesh.visible = true;
    return () => {
      mesh.visible = false;
    };
  }

  /** The puddles on the floor (for the sandbox checks). */
  probe(): { cx: number; cy: number }[] {
    return this.cells.map(({ cx, cy }) => ({ cx, cy }));
  }

  update(alpha: number, dt: number, time: number): void {
    this.clock = time;
    const mesh = this.mesh;
    if (!mesh) return;
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    let count = 0;
    for (const { cx, cy, timer, born } of this.cells) {
      const seed = hash2(cx, cy);
      const pop = easeOutBack(clamp01((time - born) / PUDDLE_POP_SECONDS));
      // About to spread: it swells, wobbles faster and boils.
      const swell = timer > 0 ? clamp01(1 - (timer - alpha) / SPREAD_WARN_TICKS) : 0;
      const wobble = 1 + Math.sin(time * (2.6 + 10 * swell) + seed * 20) * (0.025 + 0.035 * swell);
      const s = pop * wobble * (1 + SPREAD_SWELL * swell);
      if (s <= 0.001) continue;
      _quat.setFromAxisAngle(_up, seed * TAU);
      _matrix.compose(_pos.set(cx - ox, 0.015, cy - oz), _quat, _scale.set(s, 1, s));
      mesh.setMatrixAt(count++, _matrix);
      if (pop > 0.5 && this.rng.next() < dt * BUBBLE_RATE * (1 + SPREAD_BUBBLES * swell)) {
        this.effects.acidBubble(cx - ox, cy - oz);
      }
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
    this.texture.dispose();
  }
}
