/**
 * The Pulcinellas of the custom maps and of Napoli: one puppet per living
 * Pulcinella, animated from the state (position, heading, chasing) and from
 * visual time: a bouncy marionette walk, knees up and sleeves flapping, that
 * turns into a headlong run with the arms in the air when it chases somebody;
 * a magician's flourish, arms swept up towards the cell, when it raises a crate
 * (event crateRaised); the hat flopping behind every hop. Killed by a blast it
 * bursts into scraps of cloth and confetti and its hat flies off (the
 * firecracker it leaves is drawn with the charges, charges.ts).
 */
import {
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import { TICK_RATE } from '../../config';
import type { Dir, GameEvent, GameState } from '../../sim/types';
import { angleDelta, clamp01, damp, easeOutBack, lerp, smoothstep, TAU, type Rng } from '../core/math';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { buildPulcinella, disposePulcinella, PULCINELLA, type PulcinellaModel } from './pulcinella';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
/** Walk cycles (two hops) per tile walked. */
const STRIDE_RATE = TAU / 0.62;
const PULCINELLA_SCALE = 1.12;
/** Seconds of the flourish that raises a crate. */
const GESTURE_SECONDS = 0.62;
/** Seconds a Pulcinella sent out mid-round takes to pop up to its size. */
const POP_SECONDS = 0.3;
/** A flying hat: seconds in the air and on the floor, gravity, how hard it bounces. */
const HAT_SECONDS = 1.7;
const HAT_GRAVITY = 11;
const HAT_BOUNCE = 0.35;
const HAT_CAPACITY = 6;

const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _axis = new Vector3();
const _up = new Vector3(0, 1, 0);

class PulcinellaPuppet {
  readonly root = new Group();
  readonly rig = new Group();
  readonly body: Mesh;
  readonly head: Mesh;
  readonly eyes: Mesh;
  readonly hat: Mesh;
  readonly legs: [Mesh, Mesh];
  readonly arms: [Mesh, Mesh];
  private readonly solid: Mesh[];

  constructor(model: PulcinellaModel, skin: MeshPhongMaterial, calmEyes: MeshBasicMaterial) {
    this.body = new Mesh(model.body, skin);
    this.body.position.y = PULCINELLA.hipY;
    this.head = new Mesh(model.head, skin);
    this.head.position.y = PULCINELLA.neckY;
    this.eyes = new Mesh(model.eyes, calmEyes);
    this.hat = new Mesh(model.hat, skin);
    this.hat.position.set(0, PULCINELLA.hatY, PULCINELLA.hatZ);
    const leg = (side: number): Mesh => {
      const mesh = new Mesh(model.leg, skin);
      mesh.position.set(side * PULCINELLA.legX, PULCINELLA.hipY, 0);
      return mesh;
    };
    const arm = (side: number): Mesh => {
      const mesh = new Mesh(side < 0 ? model.arm : model.hornArm, skin);
      mesh.position.set(side * PULCINELLA.shoulderX, PULCINELLA.shoulderY, 0);
      return mesh;
    };
    this.legs = [leg(-1), leg(1)];
    this.arms = [arm(-1), arm(1)];
    this.head.add(this.eyes, this.hat);
    this.body.add(this.head, this.arms[0], this.arms[1]);
    this.rig.add(this.body, this.legs[0], this.legs[1]);
    this.root.add(this.rig);
    this.root.scale.setScalar(PULCINELLA_SCALE);
    this.solid = [this.body, this.head, this.hat, this.legs[0], this.legs[1], this.arms[0], this.arms[1]];
    for (const mesh of this.solid) mesh.receiveShadow = true;
  }

  setShadows(enabled: boolean): void {
    for (const mesh of this.solid) mesh.castShadow = enabled;
  }
}

interface PulcinellaActor {
  id: number;
  puppet: PulcinellaPuppet;
  /** Alive on the floor, or riding a collapsing slab down. */
  riding: boolean;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  chasing: boolean;
  /** Crates it may still raise (for the sandbox checks). */
  crates: number;
  /** 0..1, follows `chasing`: leans it into the run, arms up, and heats its eyes. */
  fury: number;
  /** Seconds left of the flourish of a crate, and the way to the crate. */
  gesture: number;
  gestureYaw: number;
  /** Seconds since it appeared (it pops up when sent out mid-round). */
  age: number;
  speed: number;
  yaw: number;
  walk: number;
  stride: number;
  seed: number;
  seen: number;
}

/** A hat knocked off by a blast: it flies, tumbles, bounces and shrinks away. */
interface FlyingHat {
  mesh: Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ax: number;
  az: number;
  spin: number;
  turn: number;
  age: number;
  live: boolean;
}

export class PulcinellasView {
  /** Reduced motion: smaller hops and a gentler flourish. */
  calm = false;
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly model = buildPulcinella();
  private readonly skin = new MeshPhongMaterial({ vertexColors: true, shininess: 22, specular: 0x34323c });
  /** Eyes brighter than white so that they bloom in the holes of the mask: warm while it ambles, red in the chase. */
  private readonly calmEyes = new MeshBasicMaterial({ color: new Color(1, 0.9, 0.68).multiplyScalar(1.2) });
  private readonly angryEyes = new MeshBasicMaterial({ color: new Color(1, 0.3, 0.16).multiplyScalar(2.3) });
  private readonly live = new Map<number, PulcinellaActor>();
  private readonly pool: PulcinellaPuppet[] = [];
  private readonly hats: FlyingHat[] = [];
  private shadows = false;
  private stamp = 0;
  private cols = 1;
  private rows = 1;
  /** False while the round is being set up: the Pulcinellas already there do not pop up. */
  private started = false;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
    for (let i = 0; i < HAT_CAPACITY; i++) {
      const mesh = new Mesh(this.model.hat, this.skin);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.hats.push({
        mesh,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        ax: 1,
        az: 0,
        spin: 0,
        turn: 0,
        age: 0,
        live: false,
      });
    }
  }

  setShadows(enabled: boolean): void {
    this.shadows = enabled;
    for (const actor of this.live.values()) actor.puppet.setShadows(enabled);
    for (const puppet of this.pool) puppet.setShadows(enabled);
    for (const hat of this.hats) hat.mesh.castShadow = enabled;
  }

  /** New round: the Pulcinellas of the state, standing where it puts them. */
  startRound(state: GameState): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    for (const hat of this.hats) this.dropHat(hat);
    this.cols = state.cols;
    this.rows = state.rows;
    this.stamp = 0;
    this.started = false;
    this.sync(state, [], null);
    this.started = true;
  }

  /** Reconciles the puppets with the Pulcinellas of `state.enemies` by id; crates and deaths come from the events. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const e of state.enemies) {
      if (e.kind !== 'pulcinella') continue;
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
      actor.crates = e.crates;
      actor.speed = Math.min(6, Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) * TICK_RATE);
      actor.seen = stamp;
    }
    for (const event of events) {
      if (event.type === 'crateRaised') {
        const actor = this.live.get(event.enemyId);
        if (!actor) continue;
        actor.gesture = GESTURE_SECONDS;
        actor.gestureYaw = Math.atan2(event.cx - Math.round(actor.x), event.cy - Math.round(actor.y));
        continue;
      }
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
      if (arena) {
        const x = arena.cellX(event.x);
        const z = arena.cellZ(event.y);
        this.effects.pulcinellaBurst(x, z);
        this.launchHat(actor, x, z);
      }
      this.release(actor);
    }
    for (const actor of [...this.live.values()]) {
      if (actor.seen !== stamp && !actor.riding) this.release(actor);
    }
  }

  private spawn(id: number, x: number, y: number, dir: Dir): PulcinellaActor {
    let puppet = this.pool.pop();
    if (!puppet) {
      puppet = new PulcinellaPuppet(this.model, this.skin, this.calmEyes);
      puppet.setShadows(this.shadows);
    }
    puppet.root.matrixAutoUpdate = true;
    puppet.root.visible = true;
    puppet.root.scale.setScalar(PULCINELLA_SCALE);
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
      crates: 0,
      fury: 0,
      gesture: 0,
      gestureYaw: FACING_YAW[dir]!,
      age: this.started ? 0 : POP_SECONDS,
      speed: 0,
      yaw: FACING_YAW[dir]!,
      walk: this.rng.next() * TAU,
      stride: 0,
      seed: this.rng.next() * 10,
      seen: 0,
    };
  }

  private release(actor: PulcinellaActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.puppet.root);
    actor.puppet.root.matrixAutoUpdate = true;
    this.pool.push(actor.puppet);
  }

  /** Knocks its hat off: up and away from the blast, tumbling. */
  private launchHat(actor: PulcinellaActor, x: number, z: number): void {
    const hat = this.hats.find((h) => !h.live) ?? this.hats[0]!;
    const r = this.rng;
    const a = r.next() * TAU;
    const out = 0.8 + r.next() * 1.2;
    hat.x = x;
    hat.y = (PULCINELLA.hipY + PULCINELLA.neckY + PULCINELLA.hatY) * PULCINELLA_SCALE;
    hat.z = z;
    hat.vx = Math.cos(a) * out;
    hat.vy = 4.6 + r.next() * 1.4;
    hat.vz = Math.sin(a) * out;
    hat.ax = -Math.sin(a);
    hat.az = Math.cos(a);
    hat.spin = (this.calm ? 3 : 7) + r.next() * 4;
    hat.turn = actor.yaw;
    hat.age = 0;
    if (!hat.live) this.scene.add(hat.mesh);
    hat.live = true;
  }

  private dropHat(hat: FlyingHat): void {
    if (hat.live) this.scene.remove(hat.mesh);
    hat.live = false;
  }

  /** The Pulcinellas on stage (for the sandbox checks): id, world position, chase, crates left, flourish, riding. */
  probe(): {
    id: number;
    x: number;
    z: number;
    chasing: boolean;
    crates: number;
    gesturing: boolean;
    riding: boolean;
  }[] {
    return [...this.live.values()].map(({ id, puppet, chasing, crates, gesture, riding }) => ({
      id,
      x: puppet.root.position.x,
      z: puppet.root.position.z,
      chasing,
      crates,
      gesturing: gesture > 0,
      riding,
    }));
  }

  /** Hats in the air or on the floor (for the sandbox checks). */
  flyingHats(): number {
    let n = 0;
    for (const hat of this.hats) if (hat.live) n += 1;
    return n;
  }

  update(alpha: number, dt: number, time: number, arena: ArenaView): void {
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    for (const actor of this.live.values()) {
      if (actor.riding) {
        this.updateRiding(actor, ox, oz, arena);
        continue;
      }
      const wx = lerp(actor.prevX, actor.x, alpha) - ox;
      const wz = lerp(actor.prevY, actor.y, alpha) - oz;
      this.updateAlive(actor, wx, wz, dt, time);
    }
    this.updateHats(dt);
  }

  private updateAlive(actor: PulcinellaActor, wx: number, wz: number, dt: number, time: number): void {
    const { puppet } = actor;
    const { rig, body, head, eyes, hat, legs, arms } = puppet;
    actor.gesture = Math.max(0, actor.gesture - dt);
    actor.age += dt;
    // During the flourish it faces the crate it conjures up; otherwise the way it goes.
    const flourish = actor.gesture > 0;
    const turn = angleDelta(actor.yaw, flourish ? actor.gestureYaw : FACING_YAW[actor.dir]!);
    actor.yaw += turn * (1 - Math.exp(-(flourish ? 24 : 11) * dt));
    actor.stride = damp(actor.stride, actor.moving ? 1 : 0, 10, dt);
    actor.fury = damp(actor.fury, actor.chasing ? 1 : 0, 7, dt);
    actor.walk += actor.speed * dt * STRIDE_RATE;
    const stride = actor.stride;
    const fury = actor.fury;
    const hop = this.calm ? 0.5 : 1;
    const s = Math.sin(actor.walk);
    const c = Math.cos(actor.walk);
    const idle = Math.sin(time * 3.1 + actor.seed);
    const idleSlow = Math.sin(time * 1.3 + actor.seed * 2);

    // The flourish: a crouch, then both arms swept up and a little hop ("ecco!"), then back.
    const g = flourish ? 1 - actor.gesture / GESTURE_SECONDS : 1;
    const crouch = flourish ? Math.sin(Math.PI * clamp01(g / 0.3)) * (g < 0.3 ? 1 : 0) : 0;
    const up = flourish ? smoothstep(0.18, 0.42, g) * (1 - smoothstep(0.68, 1, g)) : 0;

    const pop = actor.age < POP_SECONDS ? Math.max(0.001, easeOutBack(actor.age / POP_SECONDS)) : 1;
    puppet.root.position.set(wx, 0, wz);
    puppet.root.rotation.y = actor.yaw;
    puppet.root.scale.setScalar(PULCINELLA_SCALE * pop);

    // A marionette's walk: a hop on every step, swaying from side to side; a little jig at rest.
    const bounce = Math.abs(s) * (0.06 + 0.05 * fury) * stride * hop;
    const jig = Math.abs(idle) * 0.018 * (1 - stride) * hop;
    rig.position.y = bounce + jig + up * 0.07 * hop - crouch * 0.045;
    rig.rotation.set(0, 0, s * 0.11 * stride * hop + idleSlow * 0.04 * (1 - stride));
    body.rotation.set(0.06 + 0.3 * fury * stride - 0.16 * up + 0.12 * crouch, s * 0.12 * stride, 0);
    head.rotation.set(
      -0.12 +
        Math.cos(actor.walk * 2) * 0.07 * stride -
        0.1 * fury -
        0.2 * up +
        Math.sin(time * 2.3 + actor.seed) * 0.04,
      Math.sin(time * 0.9 + actor.seed * 3) * 0.35 * (1 - stride) * (1 - up),
      -Math.sin(actor.walk - 0.7) * 0.14 * stride + idleSlow * 0.1 * (1 - stride),
    );
    // The hat flops behind the head, a beat late.
    hat.rotation.set(
      -0.1 - 0.2 * fury * stride - Math.abs(Math.sin(actor.walk - 1.1)) * 0.16 * stride * hop + 0.25 * up,
      0,
      -Math.sin(actor.walk - 1.3) * 0.2 * stride * hop + Math.sin(time * 1.7 + actor.seed) * 0.06,
    );
    eyes.material = fury > 0.5 ? this.angryEyes : this.calmEyes;
    eyes.scale.setScalar(1 + fury * 0.18 + 0.2 * up);

    // Knees up, one leg after the other; tucked under in the crouch.
    const kneeA = Math.max(0, s);
    const kneeB = Math.max(0, -s);
    const reach = 0.75 + 0.35 * fury;
    legs[0].rotation.set((-kneeA * reach + kneeB * 0.3) * stride - 0.3 * crouch, 0, 0);
    legs[1].rotation.set((-kneeB * reach + kneeA * 0.3) * stride - 0.3 * crouch, 0, 0);
    legs[0].position.y = PULCINELLA.hipY + kneeA * 0.03 * stride;
    legs[1].position.y = PULCINELLA.hipY + kneeB * 0.03 * stride;

    // Sleeves flapping against the stride; flung up in the chase and in the flourish.
    const raise = Math.max(fury * stride, up);
    const flap = s * 0.75 * stride * (1 - up);
    const wave = Math.sin(time * 13 + actor.seed) * 0.25 * fury * stride;
    const lift = lerp(0, -2.35, raise);
    const spread = 0.22 + 0.16 * Math.abs(c) * stride + 0.45 * up + 0.1 * fury;
    arms[0].rotation.set(lift + flap + wave + idle * 0.08 * (1 - stride) + 0.4 * crouch, 0, -spread);
    arms[1].rotation.set(lift - flap - wave - idle * 0.08 * (1 - stride) + 0.4 * crouch, 0, spread);
    this.effects.blobs.add(wx, wz, 0.72);
  }

  private updateRiding(actor: PulcinellaActor, ox: number, oz: number, arena: ArenaView): void {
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
      .compose(_pos.set(actor.x - ox, 0, actor.y - oz), _quat, _scale.setScalar(PULCINELLA_SCALE))
      .premultiply(_fall);
    root.matrixWorldNeedsUpdate = true;
  }

  private updateHats(dt: number): void {
    const floor = this.effects.debris.hasFloorAt;
    for (const hat of this.hats) {
      if (!hat.live) continue;
      hat.age += dt;
      if (hat.age >= HAT_SECONDS || hat.y < -12) {
        this.dropHat(hat);
        continue;
      }
      hat.vy -= HAT_GRAVITY * dt;
      hat.x += hat.vx * dt;
      hat.y += hat.vy * dt;
      hat.z += hat.vz * dt;
      if (hat.y < 0.02 && hat.vy < 0 && hat.y > -0.3 && floor(hat.x, hat.z)) {
        // It lands on its side and skids; every bounce takes most of its spin away.
        hat.y = 0.02;
        hat.vy = -hat.vy * HAT_BOUNCE;
        if (hat.vy < 0.6) hat.vy = 0;
        hat.vx *= 0.5;
        hat.vz *= 0.5;
        hat.spin *= 0.4;
      }
      hat.turn += hat.spin * dt;
      const t = hat.age / HAT_SECONDS;
      const shrink = t > 0.75 ? Math.max(0.001, (1 - t) / 0.25) : 1;
      _quat.setFromAxisAngle(_axis.set(hat.ax, 0, hat.az), hat.turn);
      hat.mesh.matrix.compose(_pos.set(hat.x, hat.y, hat.z), _quat, _scale.setScalar(PULCINELLA_SCALE * shrink));
      hat.mesh.matrixWorldNeedsUpdate = true;
      this.effects.blobs.add(hat.x, hat.z, 0.4 * shrink);
    }
  }

  dispose(): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    for (const hat of this.hats) this.dropHat(hat);
    this.pool.length = 0;
    disposePulcinella(this.model);
    this.skin.dispose();
    this.calmEyes.dispose();
    this.angryEyes.dispose();
  }
}
