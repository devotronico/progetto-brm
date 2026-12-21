/**
 * The robots, their missiles and their mines: one robot puppet per living robot,
 * animated from the state (position, heading, reload) and from visual time (the
 * stomp, the recoil of a shot, the swing of a kick); one small missile mesh per
 * missile in flight, with its exhaust, until it goes off (its blast is the
 * renderer's explosion); one mine per robot's mine on the field, with the circle
 * that sets it off glowing on the floor around it.
 */
import {
  CircleGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
  type BufferGeometry,
  type Object3D,
  type Scene,
} from 'three';
import { ENEMY, TICK_RATE } from '../../config';
import { DIR_DX, DIR_DY, type Dir, type GameEvent, type GameState } from '../../sim/types';
import { angleDelta, clamp01, damp, easeOutBack, easeOutCubic, lerp, TAU, type Rng } from '../core/math';
import { ball, cyl, drumProfile, lathe, mergeParts, part, rbox, shadeVertical, xf } from '../core/model';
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

/** Seconds a mine takes to pop up out of the wreck; its circle spreads a little slower. */
const MINE_POP_SECONDS = 0.45;
const MINE_SPREAD_SECONDS = 0.8;
/** Seconds between two waves running out to the edge of its circle, at rest. */
const MINE_WAVE_SECONDS = 1.4;
/** How far outside its circle an automaton starts to make a mine nervous, in tiles. */
const MINE_ALERT_TILES = 1.5;
/** Height of the circle above the floor, under every actor. */
const MINE_FLOOR_Y = 0.014;
const MINE_STEEL = 0x9aa4b0;
const MINE_STEEL_DARK = 0x4b525c;
const MINE_PAINT = 0xff9a3c;
const MINE_BOLT = 0xffd23c;
/** The lamp on its cap, lit and dark; the circle, at rest and on edge (above 1: it glows). */
const LAMP_ON = new Color(2.6, 0.3, 0.08);
const LAMP_OFF = new Color(0.35, 0.06, 0.03);
const RIM_CALM = new Color(1.6, 0.42, 0.08);
const RIM_ALERT = new Color(2.6, 0.16, 0.05);
const FILL = new Color(1, 0.3, 0.08);
/** Dashes of the rim of its circle, and the share of each arc they cover. */
const RIM_DASHES = 14;
const RIM_DASH_SHARE = 0.62;
const RIM_WIDTH = 0.12;

/**
 * What is left of a robot: a squat steel disc with the orange band of its paint,
 * a ring of bolts, a raised orange cap with a steel pressure button and the bolt
 * of its antenna sticking up. The lamp sits on the button (its own mesh).
 */
function buildMine(): BufferGeometry {
  const parts = [
    part(lathe(drumProfile(0.32, 0.09, 0.03), 22), MINE_STEEL_DARK),
    part(cyl(0.326, 0.326, 0.04, 22, true), MINE_PAINT, xf(0, 0.045, 0)),
    part(cyl(0.21, 0.255, 0.05, 22), MINE_PAINT, xf(0, 0.112, 0)),
    part(cyl(0.08, 0.095, 0.045, 14), MINE_STEEL, xf(0, 0.155, 0)),
    part(cyl(0.008, 0.012, 0.14, 6), MINE_STEEL_DARK, xf(0.15, 0.19, 0.07, 0.2, 0, -0.25)),
    part(ball(0.024, 8, 6), MINE_BOLT, xf(0.168, 0.26, 0.084)),
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.4;
    parts.push(part(ball(0.021, 6, 4), MINE_STEEL, xf(Math.cos(a) * 0.285, 0.092, Math.sin(a) * 0.285)));
  }
  return shadeVertical(mergeParts(parts), 0, 0.2, 0.7);
}

/** The rim of a mine's circle: a ring of dashes lying flat, its outer edge on the radius. */
function buildRim(): BufferGeometry {
  const radius = ENEMY.robot.mineRadius;
  const arc = TAU / RIM_DASHES;
  const dashes: BufferGeometry[] = [];
  for (let i = 0; i < RIM_DASHES; i++) {
    dashes.push(
      new RingGeometry(radius - RIM_WIDTH, radius, 6, 1, i * arc, arc * RIM_DASH_SHARE).rotateX(-Math.PI / 2),
    );
  }
  return mergeParts(dashes);
}

class MineView {
  readonly root = new Group();
  readonly body: Mesh;
  readonly lamp: Mesh;
  readonly fill: Mesh;
  readonly rim: Mesh;
  readonly wave: Mesh;
  readonly lampMaterial = new MeshBasicMaterial({ color: new Color() });
  readonly fillMaterial: MeshBasicMaterial;
  readonly rimMaterial: MeshBasicMaterial;
  readonly waveMaterial: MeshBasicMaterial;
  id = -1;
  cx = 0;
  cy = 0;
  /** Seconds since it appeared. */
  age = 0;
  /** 0..1: how close the nearest automaton that would set it off is to its circle. */
  near = 0;
  alert = 0;
  /** Phases of the lamp's blink and of the waves (in turns), and a seed to keep mines out of step. */
  blink = 0;
  pulse = 0;
  /** Turn of the dashes of the rim (radians). */
  spin = 0;
  seed = 0;
  riding = false;
  seen = 0;

  constructor(
    body: BufferGeometry,
    lamp: BufferGeometry,
    fill: BufferGeometry,
    rim: BufferGeometry,
    wave: BufferGeometry,
    skin: MeshPhongMaterial,
  ) {
    const floor = (): MeshBasicMaterial =>
      new MeshBasicMaterial({
        color: new Color(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    this.fillMaterial = floor();
    this.rimMaterial = floor();
    this.waveMaterial = floor();
    this.body = new Mesh(body, skin);
    this.body.receiveShadow = true;
    this.lamp = new Mesh(lamp, this.lampMaterial);
    this.lamp.position.y = 0.185;
    this.body.add(this.lamp);
    this.fill = new Mesh(fill, this.fillMaterial);
    this.rim = new Mesh(rim, this.rimMaterial);
    this.wave = new Mesh(wave, this.waveMaterial);
    this.fill.position.y = MINE_FLOOR_Y;
    this.wave.position.y = MINE_FLOOR_Y + 0.002;
    this.rim.position.y = MINE_FLOOR_Y + 0.004;
    for (const mesh of [this.fill, this.rim, this.wave]) mesh.renderOrder = 2;
    this.fillMaterial.color.copy(FILL);
    this.root.add(this.fill, this.wave, this.rim, this.body);
  }

  dispose(): void {
    this.lampMaterial.dispose();
    this.fillMaterial.dispose();
    this.rimMaterial.dispose();
    this.waveMaterial.dispose();
  }
}

/**
 * The robots' mines, by id: a mine where a robot fell, and around it the circle
 * that sets it off (ENEMY.robot.mineRadius): a faint disc with a glowing rim and
 * waves running out to it. The nearer an automaton that would set it off comes,
 * the faster the lamp blinks and the waves run, the hotter the rim. A mine that
 * goes off simply leaves (its blast is the renderer's explosion); one whose floor
 * collapses rides the slab down without its circle.
 */
export class MinesView {
  /** Reduced motion: no waves, a slow steady blink. */
  calm = false;
  private readonly scene: Scene;
  private readonly rng: Rng;
  private readonly effects: Effects;
  private readonly body = buildMine();
  private readonly lamp = ball(0.048, 10, 8);
  private readonly fill = new CircleGeometry(ENEMY.robot.mineRadius, 48).rotateX(-Math.PI / 2);
  private readonly rim = buildRim();
  private readonly wave = new RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2);
  private readonly skin = new MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x8a929e });
  private readonly live = new Map<number, MineView>();
  private readonly riders: MineView[] = [];
  private readonly pool: MineView[] = [];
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
    for (const view of this.live.values()) view.body.castShadow = enabled;
    for (const view of this.riders) view.body.castShadow = enabled;
    for (const view of this.pool) view.body.castShadow = enabled;
  }

  startRound(state: GameState): void {
    for (const view of [...this.live.values()]) this.release(view);
    for (const view of this.riders) this.release(view);
    this.live.clear();
    this.riders.length = 0;
    this.cols = state.cols;
    this.rows = state.rows;
    this.stamp = 0;
    this.sync(state, null);
    // Mines already there when the round (re)starts do not pop up.
    for (const view of this.live.values()) view.age = MINE_SPREAD_SECONDS;
  }

  /** Builds a pooled mine ahead, and returns it so that its shaders can be compiled before the first robot falls. */
  prepare(): Object3D {
    if (this.pool.length === 0) this.pool.push(this.create());
    const spare = this.pool[this.pool.length - 1]!;
    spare.root.matrixAutoUpdate = true;
    spare.root.position.set(0, 0, 0);
    return spare.root;
  }

  /** Reconciles the mines with the mines among `state.bombs` by id. */
  sync(state: GameState, arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    const radius = ENEMY.robot.mineRadius;
    for (const bomb of state.bombs) {
      if (!bomb.mine) continue;
      let view = this.live.get(bomb.id);
      if (!view) {
        view = this.pool.pop() ?? this.create();
        view.body.castShadow = this.shadows;
        view.id = bomb.id;
        view.age = 0;
        view.alert = 0;
        view.seed = this.rng.next();
        view.blink = view.seed;
        view.pulse = view.seed;
        view.riding = false;
        view.root.matrixAutoUpdate = true;
        view.root.rotation.y = view.seed * TAU;
        for (const mesh of [view.fill, view.rim, view.wave]) mesh.visible = true;
        this.live.set(bomb.id, view);
        this.scene.add(view.root);
      }
      view.cx = bomb.x;
      view.cy = bomb.y;
      // The nearest automaton that would set it off, measured from the edge of the circle.
      let gap = Infinity;
      for (const p of state.players) {
        if (!p.alive || bomb.passThrough.includes(p.index)) continue;
        gap = Math.min(gap, Math.hypot(p.x - bomb.x, p.y - bomb.y) - radius);
      }
      view.near = clamp01(1 - gap / MINE_ALERT_TILES);
      view.seen = stamp;
    }
    for (const view of [...this.live.values()]) {
      if (view.seen === stamp) continue;
      this.live.delete(view.id);
      if (arena && arena.collapseDelay(view.cx, view.cy) >= 0) {
        // Its floor gave way: down it goes with the slab, without its circle.
        view.riding = true;
        for (const mesh of [view.fill, view.rim, view.wave]) mesh.visible = false;
        this.riders.push(view);
      } else {
        this.release(view);
      }
    }
  }

  private create(): MineView {
    return new MineView(this.body, this.lamp, this.fill, this.rim, this.wave, this.skin);
  }

  private release(view: MineView): void {
    this.scene.remove(view.root);
    view.root.matrixAutoUpdate = true;
    this.pool.push(view);
  }

  /** The mines on stage (for the sandbox checks): id, world position, radius of the circle drawn, alert, riding. */
  probe(): { id: number; x: number; z: number; radius: number; alert: number; riding: boolean }[] {
    return [...this.live.values(), ...this.riders].map((view) => ({
      id: view.id,
      x: view.root.position.x,
      z: view.root.position.z,
      radius: view.rim.visible ? ENEMY.robot.mineRadius * view.rim.scale.x : 0,
      alert: view.alert,
      riding: view.riding,
    }));
  }

  update(dt: number, time: number, arena: ArenaView): void {
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    for (const view of this.live.values()) {
      const wx = view.cx - ox;
      const wz = view.cy - oz;
      view.age += dt;
      view.root.position.set(wx, 0, wz);
      const pop = easeOutBack(clamp01(view.age / MINE_POP_SECONDS));
      view.body.scale.setScalar(Math.max(0.001, pop));
      const spread = easeOutCubic(clamp01(view.age / MINE_SPREAD_SECONDS));
      for (const mesh of [view.fill, view.rim]) mesh.scale.set(Math.max(0.001, spread), 1, Math.max(0.001, spread));
      view.alert = damp(view.alert, view.near, 6, dt);
      const alert = view.alert;

      // The lamp: a slow blink at rest, a frantic one with an automaton at the edge.
      view.blink += dt * (this.calm ? 0.6 : 1.2 + 5.3 * alert);
      const lit = this.calm ? 0.5 + 0.5 * Math.sin(view.blink * TAU) : Math.sin(view.blink * TAU) > 0.1 ? 1 : 0;
      view.lampMaterial.color.copy(LAMP_OFF).lerp(LAMP_ON, lit);

      const breath = 0.5 + 0.5 * Math.sin(time * 3 + view.seed * 9);
      view.fillMaterial.opacity = (0.22 + 0.05 * breath + 0.15 * alert) * spread;
      view.rimMaterial.color.copy(RIM_CALM).lerp(RIM_ALERT, alert);
      view.rimMaterial.opacity = (0.8 + 0.2 * alert) * spread;
      // The dashes of the rim turn slowly, quicker on edge.
      if (!this.calm) view.spin += dt * (0.35 + 1.4 * alert);
      view.rim.rotation.y = view.spin;

      // Waves run out from the mine to the edge of its circle, faster when somebody comes near.
      view.pulse += (dt / MINE_WAVE_SECONDS) * (1 + 2 * alert);
      const phase = view.pulse - Math.floor(view.pulse);
      const reach = lerp(0.3, ENEMY.robot.mineRadius, easeOutCubic(phase)) * spread;
      view.wave.visible = !this.calm;
      view.wave.scale.set(Math.max(0.001, reach), 1, Math.max(0.001, reach));
      view.waveMaterial.color.copy(view.rimMaterial.color);
      view.waveMaterial.opacity = 0.7 * (1 - phase) ** 1.5 * spread;
      this.effects.blobs.add(wx, wz, 0.62);
    }

    // Mines that lost their floor ride the slab down, then go back to the pool.
    for (let k = this.riders.length - 1; k >= 0; k--) {
      const view = this.riders[k]!;
      if (!arena.fallTransform(view.cx, view.cy, _fall)) {
        this.riders.splice(k, 1);
        this.release(view);
        continue;
      }
      view.lampMaterial.color.copy(LAMP_OFF);
      view.root.matrixAutoUpdate = false;
      _quat.setFromAxisAngle(_up, view.seed * TAU);
      view.root.matrix.compose(_pos.set(view.cx - ox, 0, view.cy - oz), _quat, _scale.setScalar(1)).premultiply(_fall);
      view.root.matrixWorldNeedsUpdate = true;
    }
  }

  dispose(): void {
    for (const view of [...this.live.values()]) this.release(view);
    for (const view of this.riders) this.release(view);
    this.live.clear();
    this.riders.length = 0;
    for (const view of this.pool) view.dispose();
    this.pool.length = 0;
    this.body.dispose();
    this.lamp.dispose();
    this.fill.dispose();
    this.rim.dispose();
    this.wave.dispose();
    this.skin.dispose();
  }
}
