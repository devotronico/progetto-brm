/**
 * The robots and their missiles: one robot puppet per living robot, animated
 * from the state (position, heading, reload) and from visual time (the stomp,
 * the recoil of a shot, the swing of a kick); one small missile mesh per missile
 * in flight, with its exhaust, until it goes off (its blast is the renderer's
 * explosion).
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
  type BufferGeometry,
  type Scene,
} from 'three';
import { TICK_RATE } from '../../config';
import { DIR_DX, DIR_DY, type Dir, type GameEvent, type GameState } from '../../sim/types';
import { angleDelta, damp, lerp, TAU, type Rng } from '../core/math';
import { cyl, mergeParts, part, rbox, xf } from '../core/model';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { buildRobot, disposeRobot, ROBOT, type RobotModel } from './robot';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
/** Steps per tile walked. */
const STRIDE_RATE = TAU / 0.45;
const ROBOT_SCALE = 1.35;
const MISSILE_SCALE = 1.6;
/** Seconds the recoil of a shot and the swing of a kick last. */
const RECOIL_SECONDS = 0.35;
const KICK_SECONDS = 0.4;
/** Seconds between two puffs of a missile's exhaust. */
const PUFF_SECONDS = 0.05;

const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _up = new Vector3(0, 1, 0);

class RobotPuppet {
  readonly root = new Group();
  readonly rig = new Group();
  readonly body: Mesh;
  readonly head: Mesh;
  readonly eye: Mesh;
  readonly legs: [Mesh, Mesh];
  readonly arms: [Mesh, Mesh];
  readonly eyeMaterial = new MeshBasicMaterial({ color: new Color() });
  private readonly solid: Mesh[];

  constructor(model: RobotModel, skin: MeshPhongMaterial) {
    this.body = new Mesh(model.body, skin);
    this.body.position.y = ROBOT.hipY;
    this.head = new Mesh(model.head, skin);
    this.head.position.y = ROBOT.neckY;
    this.eye = new Mesh(model.eye, this.eyeMaterial);
    const leg = (side: number): Mesh => {
      const mesh = new Mesh(model.leg, skin);
      mesh.position.set(side * ROBOT.legX, ROBOT.hipY, 0);
      return mesh;
    };
    this.legs = [leg(-1), leg(1)];
    const arm = (side: number): Mesh => {
      const mesh = new Mesh(model.arm, skin);
      mesh.position.set(side * ROBOT.shoulderX, ROBOT.shoulderY, 0);
      return mesh;
    };
    this.arms = [arm(-1), arm(1)];
    this.head.add(this.eye);
    this.body.add(this.head, this.arms[0], this.arms[1]);
    this.rig.add(this.body, this.legs[0], this.legs[1]);
    this.root.add(this.rig);
    this.root.scale.setScalar(ROBOT_SCALE);
    this.solid = [this.body, this.head, this.legs[0], this.legs[1], this.arms[0], this.arms[1]];
    for (const mesh of this.solid) mesh.receiveShadow = true;
  }

  setShadows(enabled: boolean): void {
    for (const mesh of this.solid) mesh.castShadow = enabled;
  }

  dispose(): void {
    this.eyeMaterial.dispose();
  }
}

interface RobotActor {
  id: number;
  puppet: RobotPuppet;
  riding: boolean;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  /** Loaded (eye aglow)? */
  ready: boolean;
  /** 0..1: how bright its eye is. */
  glow: number;
  /** Seconds left of the recoil of the latest shot. */
  recoil: number;
  /** Seconds left of the swing of the latest kick, and which way it kicked. */
  kick: number;
  kickDir: Dir;
  speed: number;
  yaw: number;
  walk: number;
  stride: number;
  seed: number;
  seen: number;
}

export class RobotsView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly model = buildRobot();
  private readonly skin = new MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x8a929e });
  private readonly live = new Map<number, RobotActor>();
  private readonly pool: RobotPuppet[] = [];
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
    for (const actor of this.live.values()) actor.glow = actor.ready ? 1 : 0;
  }

  /** Reconciles the puppets with the robots of `state.enemies` by id; deaths, shots and kicks come from the events. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const e of state.enemies) {
      if (e.kind !== 'robot') continue;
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
      actor.ready = e.reloadTicks === 0;
      actor.speed = Math.min(6, Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) * TICK_RATE);
      actor.seen = stamp;
    }
    for (const event of events) {
      if (event.type === 'missileFired') {
        const actor = this.live.get(event.enemyId);
        if (actor) actor.recoil = RECOIL_SECONDS;
        if (arena) {
          const dx = DIR_DX[event.dir]!;
          const dz = DIR_DY[event.dir]!;
          this.effects.missileLaunch(
            arena.cellX(event.cx) + dx * 0.25,
            ROBOT.launchY * ROBOT_SCALE,
            arena.cellZ(event.cy) + dz * 0.25,
            dx,
            dz,
          );
        }
        continue;
      }
      if (event.type === 'robotKicked') {
        const actor = this.live.get(event.enemyId);
        if (actor) {
          actor.kick = KICK_SECONDS;
          actor.kickDir = event.dir;
        }
        if (arena) {
          this.effects.robotKick(
            arena.cellX(event.cx) - DIR_DX[event.dir]! * 0.4,
            arena.cellZ(event.cy) - DIR_DY[event.dir]! * 0.4,
          );
        }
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
      if (arena) this.effects.robotBurst(arena.cellX(event.x), arena.cellZ(event.y));
      this.release(actor);
    }
    for (const actor of [...this.live.values()]) {
      if (actor.seen !== stamp && !actor.riding) this.release(actor);
    }
  }

  private spawn(id: number, x: number, y: number, dir: Dir): RobotActor {
    let puppet = this.pool.pop();
    if (!puppet) {
      puppet = new RobotPuppet(this.model, this.skin);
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
      ready: true,
      glow: 1,
      recoil: 0,
      kick: 0,
      kickDir: dir,
      speed: 0,
      yaw: FACING_YAW[dir]!,
      walk: this.rng.next() * TAU,
      stride: 0,
      seed: this.rng.next() * 10,
      seen: 0,
    };
  }

  private release(actor: RobotActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.puppet.root);
    actor.puppet.root.matrixAutoUpdate = true;
    this.pool.push(actor.puppet);
  }

  /** The robots on stage (for the sandbox checks): id, world position, eye, kick, riding. */
  probe(): { id: number; x: number; z: number; glow: number; kicking: boolean; riding: boolean }[] {
    return [...this.live.values()].map(({ id, puppet, glow, kick, riding }) => ({
      id,
      x: puppet.root.position.x,
      z: puppet.root.position.z,
      glow,
      kicking: kick > 0,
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

  private updateAlive(actor: RobotActor, wx: number, wz: number, dt: number, time: number): void {
    const { puppet } = actor;
    const { rig, body, head, legs, arms } = puppet;
    actor.recoil = Math.max(0, actor.recoil - dt);
    actor.kick = Math.max(0, actor.kick - dt);
    // Kicking, it faces the charge; otherwise the way it goes.
    const facing = actor.kick > 0 ? actor.kickDir : actor.dir;
    const turn = angleDelta(actor.yaw, FACING_YAW[facing]!);
    actor.yaw += turn * (1 - Math.exp(-(actor.kick > 0 ? 30 : 10) * dt));
    actor.stride = damp(actor.stride, actor.moving ? 1 : 0, 10, dt);
    actor.walk += actor.speed * dt * STRIDE_RATE;
    const stride = actor.stride;
    const step = Math.sin(actor.walk);
    const idle = Math.sin(time * 2.4 + actor.seed);

    puppet.root.position.set(wx, 0, wz);
    puppet.root.rotation.y = actor.yaw;
    // A heavy stomp: the whole rig dips on every footfall, a faint hum at rest.
    rig.position.y = (1 - Math.abs(Math.cos(actor.walk))) * 0.03 * stride + idle * 0.004 * (1 - stride);
    // The shot throws it back a little.
    const recoil = actor.recoil > 0 ? Math.sin((1 - actor.recoil / RECOIL_SECONDS) * Math.PI) : 0;
    rig.rotation.set(-0.18 * recoil, 0, step * 0.05 * stride);
    body.rotation.set(0, step * 0.06 * stride, 0);
    head.rotation.set(0, Math.sin(time * 0.7 + actor.seed * 3) * 0.3 * (1 - stride), 0);
    // Stiff legs swinging; the right one swings up hard for a kick.
    const swing = actor.kick > 0 ? Math.sin((1 - actor.kick / KICK_SECONDS) * Math.PI) : 0;
    legs[0].rotation.set(step * 0.45 * stride, 0, 0);
    legs[1].rotation.set(-step * 0.45 * stride * (1 - swing) - 1.1 * swing, 0, 0);
    arms[0].rotation.set(-step * 0.35 * stride + 0.5 * swing, 0, -0.12);
    arms[1].rotation.set(step * 0.35 * stride - 0.4 * swing, 0, 0.12);

    // The eye glows red while it is loaded, dim while it reloads; it blinks on a shot.
    actor.glow = damp(actor.glow, actor.ready ? 1 : 0.15, 5, dt);
    const flicker = 1 + Math.sin(time * 9 + actor.seed) * 0.08 + recoil * 0.8;
    puppet.eyeMaterial.color.setRGB(0.15 + 2.4 * actor.glow * flicker, 0.05 + 0.25 * actor.glow, 0.04);
    this.effects.blobs.add(wx, wz, 0.62);
  }

  private updateRiding(actor: RobotActor, ox: number, oz: number, arena: ArenaView): void {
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
      .compose(_pos.set(actor.x - ox, 0, actor.y - oz), _quat, _scale.setScalar(ROBOT_SCALE))
      .premultiply(_fall);
    root.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    for (const puppet of this.pool) puppet.dispose();
    this.pool.length = 0;
    disposeRobot(this.model);
    this.skin.dispose();
  }
}

/** A stubby missile along +Z: orange body, steel nose, four fins, the nozzle at the back. */
function buildMissile(): BufferGeometry {
  return mergeParts([
    part(cyl(0.045, 0.045, 0.26, 10), 0xff9a3c, xf(0, 0, 0, Math.PI / 2, 0, 0)),
    part(cyl(0, 0.045, 0.1, 10), 0xd8dde4, xf(0, 0, 0.18, Math.PI / 2, 0, 0)),
    part(cyl(0.035, 0.05, 0.05, 10), 0x4b525c, xf(0, 0, -0.15, Math.PI / 2, 0, 0)),
    part(rbox(0.16, 0.012, 0.07, 0.004), 0x4b525c, xf(0, 0, -0.1)),
    part(rbox(0.012, 0.16, 0.07, 0.004), 0x4b525c, xf(0, 0, -0.1)),
  ]);
}

interface MissileActor {
  id: number;
  mesh: Mesh;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  puff: number;
  seen: number;
}

/** The missiles in flight, by id: drawn where the state has them, between two ticks. */
export class MissilesView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly geometry = buildMissile();
  private readonly material = new MeshPhongMaterial({ vertexColors: true, shininess: 60 });
  private readonly live = new Map<number, MissileActor>();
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
    this.sync(state);
  }

  sync(state: GameState): void {
    const stamp = ++this.stamp;
    for (const m of state.missiles) {
      let actor = this.live.get(m.id);
      if (!actor) {
        const mesh = this.pool.pop() ?? new Mesh(this.geometry, this.material);
        mesh.scale.setScalar(MISSILE_SCALE);
        mesh.castShadow = this.shadows;
        this.scene.add(mesh);
        actor = { id: m.id, mesh, prevX: m.x, prevY: m.y, x: m.x, y: m.y, dir: m.dir, puff: 0, seen: 0 };
        this.live.set(m.id, actor);
      }
      actor.prevX = actor.x;
      actor.prevY = actor.y;
      actor.x = m.x;
      actor.y = m.y;
      actor.dir = m.dir;
      actor.seen = stamp;
    }
    for (const actor of [...this.live.values()]) {
      if (actor.seen !== stamp) this.release(actor);
    }
  }

  private release(actor: MissileActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.mesh);
    this.pool.push(actor.mesh);
  }

  /** The missiles on stage (for the sandbox checks): id and world position. */
  probe(): { id: number; x: number; z: number }[] {
    return [...this.live.values()].map(({ id, mesh }) => ({ id, x: mesh.position.x, z: mesh.position.z }));
  }

  update(alpha: number, dt: number, time: number): void {
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    const y = ROBOT.launchY * ROBOT_SCALE;
    for (const actor of this.live.values()) {
      const dx = DIR_DX[actor.dir]!;
      const dz = DIR_DY[actor.dir]!;
      const wx = lerp(actor.prevX, actor.x, alpha) - ox;
      const wz = lerp(actor.prevY, actor.y, alpha) - oz;
      // It wobbles a little and spins along its way.
      const wobble = Math.sin(time * 30 + actor.id) * 0.015;
      actor.mesh.position.set(wx, y + wobble, wz);
      actor.mesh.rotation.set(0, FACING_YAW[actor.dir]!, 0);
      actor.mesh.rotateZ(time * 12);
      actor.puff -= dt;
      const puff = actor.puff <= 0;
      if (puff) actor.puff = PUFF_SECONDS;
      this.effects.missileTrail(wx - dx * 0.2 * MISSILE_SCALE, y, wz - dz * 0.2 * MISSILE_SCALE, dx, dz, puff);
    }
  }

  dispose(): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    this.pool.length = 0;
    this.geometry.dispose();
    this.material.dispose();
  }
}
