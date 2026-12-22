/**
 * The moles and the holes they leave. One puppet per living mole, moved from the
 * state (position, heading, digging, mound) and from visual time: it waddles about,
 * the lamp on its helmet lit for as long as it can dig; it digs itself in throwing
 * earth behind it, and is gone; under the ground nothing shows it, until a mound
 * rises and trembles where it is about to come out, its light leaking through the
 * cracks, and it bursts out of it. The holes are one InstancedMesh; they shrink
 * away as they close.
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
  type Scene,
} from 'three';
import { ENEMY } from '../../config';
import type { Dir, GameEvent, GameState } from '../../sim/types';
import { angleDelta, clamp01, damp, easeOutBack, easeOutCubic, hash2, lerp, TAU, type Rng } from '../core/math';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { buildHole, buildMole, disposeMoleModel, MOLE, type MoleModel } from './mole';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
const MOLE_SCALE = 1.02;
/** Tiles covered by a pair of steps. */
const STRIDE_TILES = 0.62;
/** Seconds it takes to swell up when it comes out of the generator. */
const POP_SECONDS = 0.4;
/** Seconds it takes to jump out of its mound, and to be gone once it has dug itself in. */
const OUT_SECONDS = 0.32;
const IN_SECONDS = 0.18;
/** How far down it is, all of it hidden by the floor; and how deep in its hole by the end of the digging. */
const DEEP = 1.25;
const DUG = 0.5;
/** How big the heap of earth gets while it digs itself in, next to the mound it comes out of. */
const SPOIL = 0.72;

const LAMP_LIT = new Color(2.6, 1.95, 0.8);
const LAMP_DARK = new Color(0.2, 0.17, 0.14);

const _matrix = new Matrix4();
const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _up = new Vector3(0, 1, 0);

class MolePuppet {
  readonly root = new Group();
  readonly rig = new Group();
  readonly head = new Group();
  readonly arms: [Mesh, Mesh];
  readonly lamp = new MeshBasicMaterial({ color: LAMP_DARK.clone() });
  /** The heap of earth: it stays where it is while the mole goes away under the ground. */
  readonly mound = new Group();
  readonly light = new MeshBasicMaterial({ color: LAMP_DARK.clone() });
  readonly cracks: Mesh;
  private readonly solid: Mesh[];

  constructor(model: MoleModel, fur: MeshPhongMaterial) {
    const body = new Mesh(model.body, fur);
    const skull = new Mesh(model.head, fur);
    this.head.position.y = MOLE.neckY;
    this.head.add(skull, new Mesh(model.lamp, this.lamp));
    const arm = (side: number): Mesh => {
      const mesh = new Mesh(model.arm, fur);
      mesh.position.set(side * MOLE.shoulderX, MOLE.shoulderY, 0.05);
      return mesh;
    };
    this.arms = [arm(-1), arm(1)];
    this.rig.add(body, this.head, ...this.arms);
    this.rig.scale.setScalar(MOLE_SCALE);
    this.root.add(this.rig);
    const earth = new Mesh(model.mound, fur);
    this.cracks = new Mesh(model.cracks, this.light);
    this.mound.add(earth, this.cracks);
    this.mound.visible = false;
    this.solid = [body, skull, ...this.arms, earth];
    body.receiveShadow = true;
    earth.receiveShadow = true;
  }

  setShadows(enabled: boolean): void {
    for (const mesh of this.solid) mesh.castShadow = enabled;
  }

  dispose(): void {
    this.lamp.dispose();
    this.light.dispose();
  }
}

interface MoleActor {
  id: number;
  puppet: MolePuppet;
  /** Alive on the floor, or riding a collapsing slab down. */
  riding: boolean;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  aimTicks: number;
  under: boolean;
  moundTicks: number;
  /** Can it dig? Its lamp says so. */
  ready: boolean;
  /** 0..1, follow the state: how lit its lamp is, how fast it goes. */
  glow: number;
  stride: number;
  /** How far down it is, and how deep it was when it dived or came out. */
  depth: number;
  /** Seconds since it dived or came out. */
  since: number;
  /** The heap of earth: where, how big, how big it is to be. */
  moundX: number;
  moundZ: number;
  moundSize: number;
  steps: number;
  lastX: number;
  lastZ: number;
  age: number;
  yaw: number;
  emitIn: number;
  seed: number;
  seen: number;
}

export class MolesView {
  /** Reduced motion: no trembling. */
  calm = false;
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly model = buildMole();
  private readonly fur = new MeshPhongMaterial({ vertexColors: true, shininess: 14, specular: 0x2c2420 });
  private readonly live = new Map<number, MoleActor>();
  private readonly pool: MolePuppet[] = [];
  private shadows = false;
  private stamp = 0;
  private cols = 1;
  private rows = 1;
  /** False while the round is being set up: the moles already there do not swell up. */
  private started = false;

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
    this.started = false;
    this.sync(state, [], null);
    for (const actor of this.live.values()) {
      actor.glow = actor.ready ? 1 : 0;
      if (actor.under) actor.depth = DEEP;
      if (actor.moundTicks > 0) actor.moundSize = 1;
    }
    this.started = true;
  }

  /** Reconciles the puppets with the moles of `state.enemies` by id; what happens to them comes from the events. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const e of state.enemies) {
      if (e.kind !== 'mole') continue;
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
      actor.aimTicks = e.aimTicks;
      actor.moundTicks = e.moundTicks;
      actor.ready = e.aimTicks > 0 || e.powerTicks === 0;
      // It stands still while it digs and under its mound: the heap is right there.
      if (e.aimTicks > 0 || e.moundTicks > 0) this.placeMound(actor);
      const under = e.underTicks > 0;
      if (under !== actor.under) {
        actor.under = under;
        actor.since = 0;
      }
      actor.seen = stamp;
    }
    for (const event of events) {
      if (event.type === 'enemyDied') this.onDeath(event, stamp, arena);
      else if (event.type === 'moleDigging' || event.type === 'moleMound') {
        const actor = this.live.get(event.enemyId);
        if (actor) actor.moundSize = 0;
      } else if (event.type === 'moleSurfaced' && arena) {
        this.effects.moleErupt(arena.cellX(event.cx), arena.cellZ(event.cy));
      }
    }
    for (const actor of [...this.live.values()]) {
      if (actor.seen !== stamp && !actor.riding) this.release(actor);
    }
  }

  private placeMound(actor: MoleActor): void {
    actor.moundX = actor.x - (this.cols - 1) / 2;
    actor.moundZ = actor.y - (this.rows - 1) / 2;
  }

  private onDeath(event: Extract<GameEvent, { type: 'enemyDied' }>, stamp: number, arena: ArenaView | null): void {
    const actor = this.live.get(event.enemyId);
    if (!actor || actor.riding) return;
    if (event.cause === 'fall') {
      // Under the ground there is nothing to see of its fall.
      if (!actor.under && arena && arena.collapseDelay(Math.round(event.x), Math.round(event.y)) >= 0) {
        actor.riding = true;
        actor.x = event.x;
        actor.y = event.y;
        actor.seen = stamp;
        actor.puppet.mound.visible = false;
        return;
      }
    } else if (arena) this.effects.moleBurst(arena.cellX(event.x), arena.cellZ(event.y));
    this.release(actor);
  }

  private spawn(id: number, x: number, y: number, dir: Dir): MoleActor {
    const puppet = this.pool.pop() ?? new MolePuppet(this.model, this.fur);
    puppet.setShadows(this.shadows);
    puppet.root.matrixAutoUpdate = true;
    puppet.root.visible = true;
    puppet.mound.visible = false;
    this.scene.add(puppet.root, puppet.mound);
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
      aimTicks: 0,
      under: false,
      moundTicks: 0,
      ready: false,
      glow: 0,
      stride: 0,
      depth: 0,
      since: OUT_SECONDS,
      moundX: 0,
      moundZ: 0,
      moundSize: 0,
      steps: this.rng.next() * TAU,
      lastX: x - (this.cols - 1) / 2,
      lastZ: y - (this.rows - 1) / 2,
      age: this.started ? 0 : POP_SECONDS,
      yaw: FACING_YAW[dir]!,
      emitIn: 0,
      seed: this.rng.next() * 10,
      seen: 0,
    };
  }

  private release(actor: MoleActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.puppet.root, actor.puppet.mound);
    actor.puppet.root.matrixAutoUpdate = true;
    this.pool.push(actor.puppet);
  }

  /** The moles on stage (for the sandbox checks): id, world position, lamp lit (0..1), in sight, size of the mound, riding. */
  probe(): { id: number; x: number; z: number; lamp: number; shown: boolean; mound: number; riding: boolean }[] {
    return [...this.live.values()].map(({ id, puppet, glow, moundSize, riding }) => ({
      id,
      x: puppet.root.position.x,
      z: puppet.root.position.z,
      lamp: glow,
      shown: puppet.root.visible,
      mound: puppet.mound.visible ? moundSize : 0,
      riding,
    }));
  }

  update(alpha: number, dt: number, time: number, arena: ArenaView): void {
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    for (const actor of [...this.live.values()]) {
      if (actor.riding) this.updateRiding(actor, ox, oz, arena);
      else {
        const wx = lerp(actor.prevX, actor.x, alpha) - ox;
        const wz = lerp(actor.prevY, actor.y, alpha) - oz;
        this.updateAlive(actor, wx, wz, dt, time);
        this.updateMound(actor, dt, time);
      }
    }
  }

  private updateAlive(actor: MoleActor, wx: number, wz: number, dt: number, time: number): void {
    const { root, rig, head, arms, lamp } = actor.puppet;
    const { seed } = actor;
    const digging = actor.aimTicks > 0;
    actor.age += dt;
    actor.since += dt;
    const turn = angleDelta(actor.yaw, FACING_YAW[actor.dir]!);
    actor.yaw += turn * (1 - Math.exp(-9 * dt));
    actor.stride = damp(actor.stride, actor.moving && !actor.under ? 1 : 0, 9, dt);
    actor.glow = damp(actor.glow, actor.ready ? 1 : 0, 6, dt);
    const { stride } = actor;
    actor.steps += (Math.hypot(wx - actor.lastX, wz - actor.lastZ) * TAU) / STRIDE_TILES;
    actor.lastX = wx;
    actor.lastZ = wz;

    // How deep: a little more at every stroke while it digs, then gone; out again in one leap.
    const dug = digging ? clamp01(1 - actor.aimTicks / ENEMY.mole.digTicks) : 0;
    const out = clamp01(actor.since / OUT_SECONDS);
    if (actor.under) actor.depth = damp(actor.depth, DEEP + 0.1, 3 / IN_SECONDS, dt);
    else if (digging) actor.depth = DUG * dug * dug;
    else actor.depth = out < 1 ? DEEP * (1 - easeOutBack(out)) : damp(actor.depth, 0, 14, dt);
    root.visible = actor.depth < DEEP * 0.95;
    if (!root.visible) return;

    const leap = actor.under || digging ? 0 : 1 - out;
    const swing = Math.sin(actor.steps) * stride;
    const stroke = time * 24 + seed;
    root.position.set(wx, -actor.depth, wz);
    root.rotation.y = actor.yaw;
    root.scale.setScalar(actor.age < POP_SECONDS ? Math.max(0.001, easeOutBack(actor.age / POP_SECONDS)) : 1);
    const breath = Math.sin(time * 2.2 + seed) * 0.012 * (1 - stride);
    rig.scale.set(MOLE_SCALE * (1 - breath), MOLE_SCALE * (1 + breath * 1.5), MOLE_SCALE * (1 - breath));
    rig.position.y = Math.abs(Math.sin(actor.steps)) * 0.035 * stride;
    // It waddles, rolling from foot to foot; it bends over to dig, and shakes with every stroke.
    rig.rotation.set(
      0.06 * stride + (digging ? 0.5 * easeOutCubic(clamp01(dug * 4)) : 0) - 0.2 * leap,
      0,
      swing * 0.13 + (digging && !this.calm ? Math.sin(stroke) * 0.07 : 0),
    );
    // Blind: it holds its nose up and sniffs from side to side.
    const sniff = digging ? 0 : 1 - leap;
    head.rotation.set(
      -0.26 - 0.05 * Math.sin(time * 11 + seed) * sniff + (digging ? 0.2 : 0),
      Math.sin(time * 1.4 + seed) * 0.42 * sniff,
      -swing * 0.09,
    );
    if (digging) {
      arms[0].rotation.set(-1.25 + Math.sin(stroke) * 0.95, 0, -0.28);
      arms[1].rotation.set(-1.25 - Math.sin(stroke) * 0.95, 0, 0.28);
      actor.emitIn -= dt;
      if (actor.emitIn <= 0) {
        actor.emitIn = 0.055;
        this.effects.dirtSpray(wx, wz, -Math.sin(actor.yaw), -Math.cos(actor.yaw));
      }
    } else {
      // Hands held out before it, feeling the way; both up as it leaps out.
      const raised = -2.5 * leap;
      arms[0].rotation.set(-0.62 - swing * 0.4 + raised, 0, -0.42);
      arms[1].rotation.set(-0.62 + swing * 0.4 + raised, 0, 0.42);
    }
    const beat = this.calm ? 1 : 0.9 + 0.1 * Math.sin(time * 5 + seed);
    lamp.color.lerpColors(LAMP_DARK, LAMP_LIT, actor.glow * beat);
    if (actor.depth < 0.4) this.effects.blobs.add(wx, wz, 0.82 * (1 - actor.depth));
  }

  private updateMound(actor: MoleActor, dt: number, time: number): void {
    const { mound, light, cracks } = actor.puppet;
    const warning = actor.moundTicks > 0;
    const near = warning ? clamp01(1 - actor.moundTicks / ENEMY.mole.moundTicks) : 0;
    const target = warning ? 0.8 + 0.28 * near : actor.aimTicks > 0 ? SPOIL : 0;
    actor.moundSize = damp(actor.moundSize, target, warning ? 11 : target > 0 ? 6 : 5, dt);
    mound.visible = actor.moundSize > 0.03;
    if (!mound.visible) return;
    // It trembles harder and harder, and swells with every knock from below.
    const shiver = warning && !this.calm ? 0.012 + 0.03 * near : 0;
    const knock = warning ? Math.max(0, Math.sin(time * (14 + 16 * near) + actor.seed)) * (0.06 + 0.12 * near) : 0;
    mound.position.set(
      actor.moundX + Math.sin(time * 61 + actor.seed) * shiver,
      0,
      actor.moundZ + Math.cos(time * 53 + actor.seed) * shiver,
    );
    const s = actor.moundSize;
    mound.scale.set(s, s * (1 + knock), s);
    cracks.visible = warning;
    light.color.copy(LAMP_LIT).multiplyScalar(0.3 + 1.1 * near + knock * 2);
    if (!warning) return;
    actor.emitIn -= dt;
    if (actor.emitIn > 0) return;
    actor.emitIn = 0.13 - 0.08 * near;
    this.effects.dirtCrumbs(actor.moundX, actor.moundZ);
  }

  private updateRiding(actor: MoleActor, ox: number, oz: number, arena: ArenaView): void {
    if (!arena.fallTransform(Math.round(actor.x), Math.round(actor.y), _fall)) {
      this.release(actor);
      return;
    }
    const { root } = actor.puppet;
    root.matrixAutoUpdate = false;
    _quat.setFromAxisAngle(_up, actor.yaw);
    root.matrix.compose(_pos.set(actor.x - ox, 0, actor.y - oz), _quat, _scale.setScalar(1)).premultiply(_fall);
    root.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    for (const puppet of this.pool) puppet.dispose();
    this.pool.length = 0;
    disposeMoleModel(this.model);
    this.fur.dispose();
  }
}

// ───────────────────────────── holes ─────────────────────────────

/** Seconds a hole takes to open. */
const HOLE_POP_SECONDS = 0.3;
/** The last ticks of a hole, in which it closes up. */
const HOLE_CLOSE_TICKS = 45;

/** The holes left by the moles: one InstancedMesh for all of them. */
export class HoleFloors {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly geometry = buildHole();
  private readonly material = new MeshPhongMaterial({ vertexColors: true, shininess: 4, specular: 0x100c0a });
  private mesh: InstancedMesh | null = null;
  private capacity = 0;
  /** Holes shown, with the visual time each opened at and the ticks it has left. */
  private cells: { cx: number; cy: number; born: number; timer: number }[] = [];
  private time = 0;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects) {
    this.scene = scene;
    this.effects = effects;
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

  /** `settled`: holes already there when the round (re)starts are open at once. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null, settled = false): void {
    this.cells = state.holes.map(({ cx, cy, timer }) => {
      const old = this.cells.find((c) => c.cx === cx && c.cy === cy);
      return { cx, cy, timer, born: old ? old.born : settled ? -Infinity : this.time };
    });
    if (!arena) return;
    for (const event of events) {
      if (event.type === 'holeClosed') this.effects.holeFill(arena.cellX(event.cx), arena.cellZ(event.cy), false);
      else if (event.type === 'puddleCleared' && event.kind === 'hole') {
        this.effects.holeFill(arena.cellX(event.cx), arena.cellZ(event.cy), true);
      }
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
    for (const { cx, cy, born, timer } of this.cells) {
      const open = easeOutCubic(clamp01((this.time - born) / HOLE_POP_SECONDS));
      // It never looks shut while it can still swallow somebody.
      const closing = 0.45 + 0.55 * clamp01(timer / HOLE_CLOSE_TICKS);
      const size = Math.max(0.05, open * closing);
      _quat.setFromAxisAngle(_up, (hash2(cx, cy) - 0.5) * 0.5);
      _matrix.compose(_pos.set(cx - ox, 0.002, cy - oz), _quat, _scale.set(size, 1, size));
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
