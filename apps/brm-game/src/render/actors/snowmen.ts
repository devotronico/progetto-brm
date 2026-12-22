/**
 * The snowmen, their snowballs and the ice they leave. One puppet per living
 * snowman, moved from the state (position, heading, aim) and from visual time: it
 * hops along, squashing as it lands; its eyes of ice are lit for as long as it can
 * throw; seeing somebody it stops, packs a snowball and draws its arm back over its
 * head, and the throw swings it down. The snowballs roll through the air shedding
 * powder; the slabs of ice are one InstancedMesh, glinting now and then.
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
  type CanvasTexture,
  type Scene,
} from 'three';
import { ENEMY } from '../../config';
import { DIR_DX, DIR_DY, type Dir, type GameEvent, type GameState } from '../../sim/types';
import { paintingToTexture } from '../core/canvas';
import { angleDelta, clamp01, damp, easeOutBack, easeOutCubic, hash2, lerp, TAU, type Rng } from '../core/math';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { paintIce } from '../world/painters';
import { buildIceSlab, buildSnowball, buildSnowman, disposeSnowmanModel, SNOWMAN, type SnowmanModel } from './snowman';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
const SNOWMAN_SCALE = 1.04;
/** Tiles covered by a hop, and how high it goes. */
const HOP_TILES = 0.5;
const HOP_HEIGHT = 0.15;
/** Seconds it takes to swell up when it comes out of the igloo. */
const POP_SECONDS = 0.4;
/** Seconds of the swing of a throw, and of the arm coming back. */
const THROW_SECONDS = 0.13;
const RECOVER_SECONDS = 0.4;
/** The throwing arm: at rest, drawn back over the head, at the end of the swing (radians, 0 hangs down). */
const ARM_REST = -0.15;
const ARM_BACK = -3.75;
const ARM_THROWN = -0.75;
/** How far the arms stick out at rest. */
const ARM_SPREAD = 1.05;
/** The same for the throwing arm drawn back: enough for the snowball to clear the head. */
const ARM_BACK_SPREAD = 0.62;

const EYES_LIT = new Color(0.45, 1.5, 2.6);
const EYES_DARK = new Color(0.1, 0.13, 0.2);

const _matrix = new Matrix4();
const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _up = new Vector3(0, 1, 0);

class SnowmanPuppet {
  readonly root = new Group();
  /** Everything that hops, leans and squashes. */
  readonly rig = new Group();
  readonly torso = new Group();
  readonly head = new Group();
  readonly arms: [Mesh, Mesh];
  /** The snowball it is packing, in its right hand. */
  readonly ball: Mesh;
  readonly eyes = new MeshBasicMaterial({ color: EYES_DARK.clone() });
  private readonly solid: Mesh[];

  constructor(model: SnowmanModel, snow: MeshPhongMaterial) {
    const base = new Mesh(model.base, snow);
    const middle = new Mesh(model.torso, snow);
    const skull = new Mesh(model.head, snow);
    this.torso.position.y = SNOWMAN.torsoY;
    this.head.position.y = SNOWMAN.neckY;
    this.head.add(skull, new Mesh(model.eyes, this.eyes));
    const arm = (side: number): Mesh => {
      const mesh = new Mesh(model.arm, snow);
      mesh.position.set(side * SNOWMAN.shoulderX, SNOWMAN.shoulderY, 0);
      return mesh;
    };
    this.arms = [arm(-1), arm(1)];
    this.ball = new Mesh(model.snowball, snow);
    this.ball.position.y = SNOWMAN.handY;
    this.ball.visible = false;
    this.arms[1].add(this.ball);
    this.torso.add(middle, this.head, ...this.arms);
    this.rig.add(base, this.torso);
    this.root.add(this.rig);
    this.solid = [base, middle, skull, ...this.arms, this.ball];
    base.receiveShadow = true;
    middle.receiveShadow = true;
  }

  setShadows(enabled: boolean): void {
    for (const mesh of this.solid) mesh.castShadow = enabled;
  }

  dispose(): void {
    this.eyes.dispose();
  }
}

interface SnowmanActor {
  id: number;
  puppet: SnowmanPuppet;
  /** Alive on the floor, or riding a collapsing slab down. */
  riding: boolean;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  aimTicks: number;
  /** Can it throw? Its eyes say so. */
  ready: boolean;
  /** 0..1, follow the state: how lit its eyes are, how fast it goes, how far its arm is drawn back. */
  glow: number;
  stride: number;
  wind: number;
  /** Seconds since its last throw. */
  thrown: number;
  /** Phase of its hops, from the way it has gone: a hop every PI. */
  hops: number;
  lastX: number;
  lastZ: number;
  /** Seconds since it appeared. */
  age: number;
  yaw: number;
  seed: number;
  seen: number;
}

export class SnowmenView {
  /** Reduced motion: lower hops, no trembling. */
  calm = false;
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly model = buildSnowman();
  private readonly snow = new MeshPhongMaterial({
    vertexColors: true,
    shininess: 22,
    specular: 0x46586e,
    emissive: new Color(0.015, 0.025, 0.05),
  });
  private readonly live = new Map<number, SnowmanActor>();
  private readonly pool: SnowmanPuppet[] = [];
  private shadows = false;
  private stamp = 0;
  private cols = 1;
  private rows = 1;
  /** False while the round is being set up: the snowmen already there do not swell up. */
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
    for (const actor of this.live.values()) actor.glow = actor.ready ? 1 : 0;
    this.started = true;
  }

  /** Reconciles the puppets with the snowmen of `state.enemies` by id; what happens to them comes from the events. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const e of state.enemies) {
      if (e.kind !== 'snowman') continue;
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
      actor.ready = e.aimTicks > 0 || e.reloadTicks === 0;
      actor.seen = stamp;
    }
    for (const event of events) {
      if (event.type === 'enemyDied') this.onDeath(event, stamp, arena);
      else if (event.type === 'snowballThrown') {
        const actor = this.live.get(event.enemyId);
        if (actor) actor.thrown = 0;
      }
    }
    for (const actor of [...this.live.values()]) {
      if (actor.seen !== stamp && !actor.riding) this.release(actor);
    }
  }

  private onDeath(event: Extract<GameEvent, { type: 'enemyDied' }>, stamp: number, arena: ArenaView | null): void {
    const actor = this.live.get(event.enemyId);
    if (!actor || actor.riding) return;
    if (event.cause === 'fall' && arena && arena.collapseDelay(Math.round(event.x), Math.round(event.y)) >= 0) {
      actor.riding = true;
      actor.x = event.x;
      actor.y = event.y;
      actor.seen = stamp;
      return;
    }
    if (arena) this.effects.snowmanBurst(arena.cellX(event.x), arena.cellZ(event.y));
    this.release(actor);
  }

  private spawn(id: number, x: number, y: number, dir: Dir): SnowmanActor {
    const puppet = this.pool.pop() ?? new SnowmanPuppet(this.model, this.snow);
    puppet.setShadows(this.shadows);
    puppet.root.matrixAutoUpdate = true;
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
      aimTicks: 0,
      ready: false,
      glow: 0,
      stride: 0,
      wind: 0,
      thrown: THROW_SECONDS + RECOVER_SECONDS,
      hops: this.rng.next() * TAU,
      lastX: x - (this.cols - 1) / 2,
      lastZ: y - (this.rows - 1) / 2,
      age: this.started ? 0 : POP_SECONDS,
      yaw: FACING_YAW[dir]!,
      seed: this.rng.next() * 10,
      seen: 0,
    };
  }

  private release(actor: SnowmanActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.puppet.root);
    actor.puppet.root.matrixAutoUpdate = true;
    this.pool.push(actor.puppet);
  }

  /** The snowmen on stage (for the sandbox checks): id, world position, eyes lit (0..1), arm drawn back (0..1), riding. */
  probe(): { id: number; x: number; z: number; eyes: number; wind: number; armed: boolean; riding: boolean }[] {
    return [...this.live.values()].map(({ id, puppet, glow, wind, riding }) => ({
      id,
      x: puppet.root.position.x,
      z: puppet.root.position.z,
      eyes: glow,
      wind,
      armed: puppet.ball.visible,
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
      }
    }
  }

  private updateAlive(actor: SnowmanActor, wx: number, wz: number, dt: number, time: number): void {
    const { root, rig, torso, head, arms, ball, eyes } = actor.puppet;
    const { seed } = actor;
    const aiming = actor.aimTicks > 0;
    actor.age += dt;
    actor.thrown += dt;
    const turn = angleDelta(actor.yaw, FACING_YAW[actor.dir]!);
    actor.yaw += turn * (1 - Math.exp(-(aiming ? 20 : 9) * dt));
    actor.stride = damp(actor.stride, actor.moving ? 1 : 0, aiming ? 16 : 9, dt);
    actor.glow = damp(actor.glow, actor.ready ? 1 : 0, 6, dt);
    const { stride } = actor;

    // It hops: up and forward, squashed for a moment where it lands, with a puff of snow.
    const before = Math.floor(actor.hops / Math.PI);
    actor.hops += (Math.hypot(wx - actor.lastX, wz - actor.lastZ) * Math.PI) / HOP_TILES;
    actor.lastX = wx;
    actor.lastZ = wz;
    const air = Math.abs(Math.sin(actor.hops));
    const low = (1 - air) * (1 - air);
    if (Math.floor(actor.hops / Math.PI) !== before && stride > 0.4) this.effects.snowPuff(wx, wz, 2);
    const hop = air * HOP_HEIGHT * stride * (this.calm ? 0.5 : 1);

    // The throw: the arm drawn back as the snowball grows in its hand, swung down, brought back to its side.
    const wind = aiming ? easeOutCubic(clamp01(1 - actor.aimTicks / ENEMY.snowman.aimTicks + 0.08)) : 0;
    actor.wind = aiming ? wind : damp(actor.wind, 0, 14, dt);
    const swing = clamp01(actor.thrown / THROW_SECONDS);
    const recover = easeOutCubic(clamp01((actor.thrown - THROW_SECONDS) / RECOVER_SECONDS));
    const throwing = !aiming && actor.thrown < THROW_SECONDS + RECOVER_SECONDS;
    const reach = aiming
      ? lerp(ARM_REST, ARM_BACK, wind)
      : throwing
        ? lerp(lerp(ARM_BACK, ARM_THROWN, swing), ARM_REST, recover)
        : ARM_REST;
    const lunge = throwing ? swing * (1 - recover) : 0;
    const tremble = aiming && !this.calm ? Math.sin(time * 55 + seed) * 0.025 * wind : 0;
    const flap = air * stride * 0.45;

    root.position.set(wx, 0, wz);
    root.rotation.y = actor.yaw;
    root.scale.setScalar(actor.age < POP_SECONDS ? Math.max(0.001, easeOutBack(actor.age / POP_SECONDS)) : 1);
    const squash = 0.13 * low * stride + 0.05 * wind * (aiming ? 1 : 0) - 0.05 * air * stride;
    rig.scale.set(SNOWMAN_SCALE * (1 + squash * 0.7), SNOWMAN_SCALE * (1 - squash), SNOWMAN_SCALE * (1 + squash * 0.7));
    rig.position.y = hop;
    rig.rotation.set(
      0.1 * stride * air - 0.2 * (aiming ? wind : 0) + 0.3 * lunge,
      0,
      Math.sin(actor.hops * 0.5) * 0.05 * stride,
    );
    // The upper balls lag behind the hop, and sway at rest.
    const sway = Math.sin(time * 1.7 + seed) * 0.03 * (1 - stride);
    torso.position.y = SNOWMAN.torsoY + 0.02 * air * stride;
    torso.rotation.set(0.08 * lunge, 0.35 * lunge - 0.45 * (aiming ? wind : 0), sway);
    head.position.y = SNOWMAN.neckY + 0.03 * air * stride;
    // The head is tipped back a little so that the scowl shows from the high camera; it keeps looking at its prey.
    head.rotation.set(
      -0.24 - 0.1 * lunge,
      0.45 * (aiming ? wind : 0) - 0.35 * lunge + Math.sin(time * 0.8 + seed) * 0.25 * (aiming ? 0 : 1),
      -sway * 1.6,
    );
    arms[0].rotation.set(-0.15 - 0.7 * wind * (aiming ? 1 : 0), 0, -(ARM_SPREAD + flap));
    arms[1].rotation.set(
      reach + tremble,
      0,
      aiming ? lerp(ARM_SPREAD + flap, ARM_BACK_SPREAD, wind) : lerp(ARM_SPREAD + flap, 0.3, lunge),
    );
    ball.visible = aiming && actor.wind > 0.05;
    if (ball.visible) ball.scale.setScalar(Math.max(0.05, Math.min(1, actor.wind * 1.4)));

    const beat = this.calm ? 1 : 0.88 + 0.12 * Math.sin(time * 4 + seed);
    eyes.color.lerpColors(EYES_DARK, EYES_LIT, actor.glow * beat * (aiming ? 1.25 : 0.8));
    this.effects.blobs.add(wx, wz, 0.86 - hop);
  }

  private updateRiding(actor: SnowmanActor, ox: number, oz: number, arena: ArenaView): void {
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
    disposeSnowmanModel(this.model);
    this.snow.dispose();
  }
}

// ───────────────────────────── snowballs ─────────────────────────────

/** Seconds between two flakes of the trail. */
const TRAIL_SECONDS = 0.03;

interface SnowballActor {
  id: number;
  mesh: Mesh;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  trailIn: number;
  seen: number;
}

/** The snowballs in flight. */
export class SnowballsView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly geometry = buildSnowball();
  private readonly material = new MeshPhongMaterial({
    vertexColors: true,
    shininess: 22,
    specular: 0x46586e,
    emissive: new Color(0.03, 0.05, 0.09),
  });
  private readonly live = new Map<number, SnowballActor>();
  private readonly pool: Mesh[] = [];
  private shadows = false;
  private stamp = 0;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects) {
    this.scene = scene;
    this.effects = effects;
  }

  setShadows(enabled: boolean): void {
    this.shadows = enabled;
    for (const actor of this.live.values()) actor.mesh.castShadow = enabled;
    for (const mesh of this.pool) mesh.castShadow = enabled;
  }

  startRound(state: GameState): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    this.cols = state.cols;
    this.rows = state.rows;
    this.stamp = 0;
    this.sync(state, [], null);
  }

  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const s of state.snowballs) {
      let actor = this.live.get(s.id);
      if (!actor) {
        const mesh = this.pool.pop() ?? new Mesh(this.geometry, this.material);
        mesh.castShadow = this.shadows;
        this.scene.add(mesh);
        actor = { id: s.id, mesh, prevX: s.x, prevY: s.y, x: s.x, y: s.y, dir: s.dir, trailIn: 0, seen: 0 };
        this.live.set(s.id, actor);
      }
      actor.prevX = actor.x;
      actor.prevY = actor.y;
      actor.x = s.x;
      actor.y = s.y;
      actor.dir = s.dir;
      actor.seen = stamp;
    }
    for (const actor of [...this.live.values()]) {
      if (actor.seen !== stamp) this.release(actor);
    }
    if (!arena) return;
    for (const event of events) {
      if (event.type !== 'snowballBurst') continue;
      const dx = DIR_DX[event.dir]!;
      const dz = DIR_DY[event.dir]!;
      // On a wall it bursts on the wall's face, not in the middle of the cell before it.
      const ahead = event.player === null && !event.melted ? 0.4 : 0.1;
      const x = arena.cellX(event.x) + dx * ahead;
      const z = arena.cellZ(event.y) + dz * ahead;
      this.effects.snowballBurst(x, SNOWMAN.throwY, z, dx, dz, event.melted);
    }
  }

  private release(actor: SnowballActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.mesh);
    this.pool.push(actor.mesh);
  }

  /** The snowballs on stage (for the sandbox checks): id and world position. */
  probe(): { id: number; x: number; z: number }[] {
    return [...this.live.values()].map(({ id, mesh }) => ({ id, x: mesh.position.x, z: mesh.position.z }));
  }

  update(alpha: number, dt: number, time: number): void {
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    for (const actor of this.live.values()) {
      const dx = DIR_DX[actor.dir]!;
      const dz = DIR_DY[actor.dir]!;
      const wx = lerp(actor.prevX, actor.x, alpha) - ox;
      const wz = lerp(actor.prevY, actor.y, alpha) - oz;
      const y = SNOWMAN.throwY + Math.sin(time * 9 + actor.id) * 0.02;
      actor.mesh.position.set(wx, y, wz);
      // It rolls forward through the air.
      actor.mesh.rotation.set(dz * time * 11, 0, -dx * time * 11);
      actor.trailIn -= dt;
      if (actor.trailIn <= 0) {
        actor.trailIn = TRAIL_SECONDS;
        this.effects.snowTrail(wx - dx * 0.12, y, wz - dz * 0.12, dx, dz);
      }
      this.effects.blobs.add(wx, wz, 0.34);
    }
  }

  dispose(): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    this.pool.length = 0;
    this.geometry.dispose();
    this.material.dispose();
  }
}

// ───────────────────────────── ice ─────────────────────────────

/** Seconds a slab of ice takes to spread. */
const ICE_POP_SECONDS = 0.4;
/** Glints per second on each slab. */
const GLINT_RATE = 0.9;

/** The slabs of ice left by the snowmen: one InstancedMesh for all of them. */
export class IceFloors {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly geometry = buildIceSlab();
  private readonly texture: CanvasTexture = paintingToTexture(paintIce(256), { anisotropy: 4 });
  private readonly material = new MeshPhongMaterial({
    map: this.texture,
    shininess: 150,
    specular: 0xffffff,
    emissive: new Color(0.02, 0.09, 0.14),
    transparent: true,
    opacity: 0.94,
  });
  private mesh: InstancedMesh | null = null;
  private capacity = 0;
  /** Slabs shown, with the visual time each appeared at. */
  private cells: { cx: number; cy: number; born: number }[] = [];
  private time = 0;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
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
      this.mesh.renderOrder = 1;
      this.scene.add(this.mesh);
    }
    if (this.mesh) {
      this.mesh.count = 0;
      this.mesh.visible = false;
    }
  }

  /** `settled`: slabs already there when the round (re)starts appear without spreading. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null, settled = false): void {
    const kept: typeof this.cells = [];
    for (const { cx, cy } of state.ice) {
      const old = this.cells.find((c) => c.cx === cx && c.cy === cy);
      kept.push(old ?? { cx, cy, born: settled ? -Infinity : this.time });
    }
    this.cells = kept;
    if (!arena) return;
    for (const event of events) {
      if (event.type !== 'puddleCleared' || event.kind !== 'ice') continue;
      this.effects.iceBreak(arena.cellX(event.cx), arena.cellZ(event.cy));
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
      // Frost spreads over the floor from the middle.
      const pop = Math.max(0.05, easeOutCubic(clamp01((this.time - born) / ICE_POP_SECONDS)));
      _quat.setFromAxisAngle(_up, Math.floor(hash2(cx, cy) * 4) * (Math.PI / 2));
      _matrix.compose(_pos.set(cx - ox, 0.004, cy - oz), _quat, _scale.set(pop, 1, pop));
      mesh.setMatrixAt(count++, _matrix);
      if (this.rng.next() < dt * GLINT_RATE) this.effects.iceGlint(cx - ox, cy - oz);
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
