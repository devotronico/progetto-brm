/**
 * The slimes and their goo: one jelly puppet per living slime, hopping and
 * wobbling from the state (position, heading, split) and from visual time; the
 * halves of a split slime pop out smaller, and a slime rising out of its puddle
 * grows out of it. The goo puddles, one InstancedMesh for all of them, swell and
 * bubble before a slime rises out of them.
 */
import {
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhongMaterial,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type CanvasTexture,
  type Scene,
} from 'three';
import { TICK_RATE } from '../../config';
import type { Dir, GameEvent, GameState } from '../../sim/types';
import { paintingToTexture } from '../core/canvas';
import { angleDelta, clamp01, damp, easeOutBack, hash2, TAU, lerp, type Rng } from '../core/math';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { paintGooPuddle } from '../world/painters';
import { buildSlime, disposeSlime } from './slime';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
/** Hops per tile walked. */
const HOP_RATE = TAU / 0.5;
const WHOLE_SCALE = 1.05;
const HALF_SCALE = 0.74;
/** Size a slime rising out of its puddle starts from, before it grows whole. */
const RISE_SCALE = 0.2;
const PUDDLE_SIZE = 1.1;
const PUDDLE_POP_SECONDS = 0.3;
/** A puddle about to give its slime back swells over its last ticks (2 s) … */
const RISE_WARN_TICKS = 120;
/** … by this much at most, wobbling faster and bubbling. */
const RISE_SWELL = 0.2;
const RISE_BUBBLE_RATE = 9;

const _matrix = new Matrix4();
const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _up = new Vector3(0, 1, 0);

class SlimePuppet {
  readonly root = new Group();
  /** Squashes and stretches; the face rides on it. */
  readonly jelly = new Group();
  private readonly body: Mesh;

  constructor(
    body: Mesh['geometry'],
    face: Mesh['geometry'],
    jelly: MeshPhongMaterial,
    faceMaterial: MeshPhongMaterial,
  ) {
    this.body = new Mesh(body, jelly);
    this.body.renderOrder = 1;
    const faceMesh = new Mesh(face, faceMaterial);
    this.jelly.add(this.body, faceMesh);
    this.root.add(this.jelly);
    this.body.receiveShadow = true;
  }

  setShadows(enabled: boolean): void {
    this.body.castShadow = enabled;
  }
}

interface SlimeActor {
  id: number;
  puppet: SlimePuppet;
  riding: boolean;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  split: boolean;
  /** Size now, easing towards the size of a whole slime or of a half. */
  size: number;
  /** 0..1, a jolt that fades: the wobble of a split. */
  jolt: number;
  speed: number;
  yaw: number;
  hop: number;
  stride: number;
  seed: number;
  seen: number;
}

export class SlimesView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly model = buildSlime();
  /** Glossy, a little see-through: jelly. */
  private readonly jelly = new MeshPhongMaterial({
    vertexColors: true,
    shininess: 90,
    specular: 0xffd6f4,
    emissive: new Color(0.16, 0.02, 0.13),
    transparent: true,
    opacity: 0.86,
  });
  private readonly face = new MeshPhongMaterial({ vertexColors: true, shininess: 40, specular: 0x404040 });
  private readonly live = new Map<number, SlimeActor>();
  private readonly pool: SlimePuppet[] = [];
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
    for (const actor of this.live.values()) actor.size = actor.split ? HALF_SCALE : WHOLE_SCALE;
  }

  /** Reconciles the puppets with the slimes of `state.enemies` by id; splits and deaths come from the events. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const e of state.enemies) {
      if (e.kind !== 'slime') continue;
      let actor = this.live.get(e.id);
      if (!actor) {
        actor = this.spawn(e.id, e.x, e.y, e.dir, e.split);
        this.live.set(e.id, actor);
      }
      actor.prevX = actor.x;
      actor.prevY = actor.y;
      actor.x = e.x;
      actor.y = e.y;
      actor.dir = e.dir;
      actor.moving = e.moving;
      actor.split = e.split;
      actor.speed = Math.min(6, Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) * TICK_RATE);
      actor.seen = stamp;
    }
    for (const event of events) {
      if (event.type === 'enemySplit') {
        // Both halves start at the size of the whole and shrink, with a jolt.
        for (const id of [event.enemyId, event.newId]) {
          const half = this.live.get(id);
          if (!half) continue;
          half.size = WHOLE_SCALE;
          half.jolt = 1;
          half.yaw = FACING_YAW[half.dir]!;
        }
        if (arena) this.effects.slimeBurst(arena.cellX(event.x), arena.cellZ(event.y), true);
        continue;
      }
      if (event.type === 'slimeRisen') {
        // It grows out of its puddle, with a wobble.
        const risen = this.live.get(event.enemyId);
        if (risen) {
          risen.size = RISE_SCALE;
          risen.jolt = 1;
        }
        if (arena) this.effects.slimeRise(arena.cellX(event.cx), arena.cellZ(event.cy));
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
      if (arena) this.effects.slimeBurst(arena.cellX(event.x), arena.cellZ(event.y), false);
      this.release(actor);
    }
    for (const actor of [...this.live.values()]) {
      if (actor.seen !== stamp && !actor.riding) this.release(actor);
    }
  }

  private spawn(id: number, x: number, y: number, dir: Dir, split: boolean): SlimeActor {
    let puppet = this.pool.pop();
    if (!puppet) {
      puppet = new SlimePuppet(this.model.body, this.model.face, this.jelly, this.face);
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
      split,
      size: split ? HALF_SCALE : WHOLE_SCALE,
      jolt: 0,
      speed: 0,
      yaw: FACING_YAW[dir]!,
      hop: this.rng.next() * TAU,
      stride: 0,
      seed: this.rng.next() * 10,
      seen: 0,
    };
  }

  private release(actor: SlimeActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.puppet.root);
    actor.puppet.root.matrixAutoUpdate = true;
    this.pool.push(actor.puppet);
  }

  /** The slimes on stage (for the sandbox checks): id, world position, size, riding. */
  probe(): { id: number; x: number; z: number; split: boolean; size: number; riding: boolean }[] {
    return [...this.live.values()].map(({ id, puppet, split, size, riding }) => ({
      id,
      x: puppet.root.position.x,
      z: puppet.root.position.z,
      split,
      size,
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

  private updateAlive(actor: SlimeActor, wx: number, wz: number, dt: number, time: number): void {
    const { puppet } = actor;
    const turn = angleDelta(actor.yaw, FACING_YAW[actor.dir]!);
    actor.yaw += turn * (1 - Math.exp(-8 * dt));
    actor.stride = damp(actor.stride, actor.moving ? 1 : 0, 8, dt);
    actor.size = damp(actor.size, actor.split ? HALF_SCALE : WHOLE_SCALE, 7, dt);
    actor.jolt = Math.max(0, actor.jolt - dt * 1.6);
    actor.hop += actor.speed * dt * HOP_RATE;
    const hop = Math.sin(actor.hop);
    // Squash on landing, stretch on the way up; a slow breathing wobble when it rests.
    const breathe = Math.sin(time * 2.4 + actor.seed) * 0.04;
    const wobble = Math.sin(time * 22 + actor.seed) * 0.18 * actor.jolt * actor.jolt;
    const squash = 1 + hop * 0.13 * actor.stride + breathe * (1 - actor.stride) + wobble;
    const widen = 1 / Math.sqrt(Math.max(0.5, squash));
    puppet.root.position.set(wx, Math.max(0, hop) * 0.06 * actor.stride * actor.size, wz);
    puppet.root.rotation.y = actor.yaw;
    puppet.root.scale.setScalar(actor.size);
    puppet.jelly.scale.set(widen, squash, widen);
    // It leans into the way it goes.
    puppet.jelly.rotation.x = Math.cos(actor.hop) * 0.08 * actor.stride;
    this.effects.blobs.add(wx, wz, 0.75 * actor.size);
  }

  private updateRiding(actor: SlimeActor, ox: number, oz: number, arena: ArenaView): void {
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
      .compose(_pos.set(actor.x - ox, 0, actor.y - oz), _quat, _scale.setScalar(actor.size))
      .premultiply(_fall);
    root.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    this.pool.length = 0;
    disposeSlime(this.model);
    this.jelly.dispose();
    this.face.dispose();
  }
}

/** The slime puddles of the state, one instance each; they swell and bubble before their slime rises. */
export class GooPuddles {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly texture: CanvasTexture;
  private readonly material: MeshBasicMaterial;
  private readonly geometry = new PlaneGeometry(PUDDLE_SIZE, PUDDLE_SIZE).rotateX(-Math.PI / 2);
  private mesh: InstancedMesh | null = null;
  private capacity = 0;
  /** Puddles shown, with the ticks left before their slime and the visual time each appeared at. */
  private cells: { cx: number; cy: number; timer: number; born: number }[] = [];
  private time = 0;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
    this.texture = paintingToTexture(paintGooPuddle(128));
    this.material = new MeshBasicMaterial({
      map: this.texture,
      color: new Color(1.05, 1.05, 1.05),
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

  /** `settled`: puddles already on the floor when the round (re)starts appear without popping. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null, settled = false): void {
    const kept: typeof this.cells = [];
    for (const { cx, cy, timer } of state.goo) {
      const old = this.cells.find((c) => c.cx === cx && c.cy === cy);
      // New on the floor, or spilled afresh (its wait went back up: another slime burst on it): it pops up.
      const born = old && timer <= old.timer ? old.born : settled ? -Infinity : this.time;
      kept.push({ cx, cy, timer, born });
    }
    this.cells = kept;
    if (!arena) return;
    for (const event of events) {
      if (event.type !== 'playerSlowed') continue;
      this.effects.gooSquelch(arena.cellX(event.cx), arena.cellZ(event.cy));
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

  /** The puddles on the floor (for the sandbox checks), with the ticks left before their slime. */
  probe(): { cx: number; cy: number; timer: number }[] {
    return this.cells.map(({ cx, cy, timer }) => ({ cx, cy, timer }));
  }

  update(alpha: number, dt: number, time: number): void {
    this.time += dt;
    const mesh = this.mesh;
    if (!mesh) return;
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    let count = 0;
    for (const { cx, cy, timer, born } of this.cells) {
      const seed = hash2(cx, cy);
      const pop = easeOutBack(clamp01((this.time - born) / PUDDLE_POP_SECONDS));
      // About to give its slime back (or waiting for its cell to be free): it swells, wobbles faster and bubbles.
      const swell = clamp01(1 - (timer - alpha) / RISE_WARN_TICKS);
      const wobble = 1 + Math.sin(time * (1.7 + 11 * swell) + seed * 20) * (0.02 + 0.04 * swell);
      const s = pop * wobble * (1 + RISE_SWELL * swell);
      if (s <= 0.001) continue;
      _quat.setFromAxisAngle(_up, seed * TAU);
      _matrix.compose(_pos.set(cx - ox, 0.012, cy - oz), _quat, _scale.set(s, 1, s));
      mesh.setMatrixAt(count++, _matrix);
      if (swell > 0 && pop > 0.5 && this.rng.next() < dt * RISE_BUBBLE_RATE * swell) {
        this.effects.gooBubble(cx - ox, cy - oz);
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
