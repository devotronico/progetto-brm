/**
 * The aliens and their portals: one alien puppet per living alien, animated from
 * the state (position, heading, aim, power) and from visual time (the waddle, the
 * warning beam while it aims, the flash of the shot, the warp when it teleports);
 * the portals, one InstancedMesh for the swirl and one for the rim, stay until a
 * blast breaks them or the round ends.
 */
import {
  AdditiveBlending,
  BoxGeometry,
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
import { ENEMY, TICK_RATE } from '../../config';
import { CELL, DIR_DX, DIR_DY, type Dir, type GameEvent, type GameState } from '../../sim/types';
import { createPainting, paintingToTexture, type Painting } from '../core/canvas';
import { angleDelta, clamp01, damp, easeOutBack, hash2, lerp, TAU, type Rng } from '../core/math';
import { torus } from '../core/model';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { ALIEN, buildAlien, disposeAlien, type AlienModel } from './alien';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
/** Steps per tile walked. */
const STRIDE_RATE = TAU / 0.5;
/** A touch taller than the automata: the head does it. */
const ALIEN_SCALE = 1.15;
/** Seconds the beam of a shot stays on screen. */
const SHOT_SECONDS = 0.24;
/** Seconds to warp in after a teleport. */
const WARP_SECONDS = 0.3;
const PORTAL_POP_SECONDS = 0.35;

const _matrix = new Matrix4();
const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _up = new Vector3(0, 1, 0);

/** How far a beam from (cx, cy) along `dir` goes, as the sim shoots it: cells covered, and whether a player stops it. */
function beamReach(state: GameState, cx: number, cy: number, dir: Dir): { length: number; hit: boolean } {
  let x = cx;
  let y = cy;
  for (let k = 1; k <= ENEMY.alien.sight; k++) {
    x += DIR_DX[dir]!;
    y += DIR_DY[dir]!;
    if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) return { length: k - 1, hit: false };
    if (state.grid[y * state.cols + x] !== CELL.Empty) return { length: k - 1, hit: false };
    if (state.bombs.some((b) => Math.round(b.x) === x && Math.round(b.y) === y)) return { length: k - 1, hit: false };
    if (state.enemies.some((e) => e.sheltered && e.x === x && e.y === y)) return { length: k - 1, hit: false };
    if (state.players.some((p) => p.alive && Math.round(p.x) === x && Math.round(p.y) === y)) {
      return { length: k, hit: true };
    }
  }
  return { length: ENEMY.alien.sight, hit: false };
}

class AlienPuppet {
  readonly root = new Group();
  readonly rig = new Group();
  readonly body: Mesh;
  readonly head: Mesh;
  readonly eyes: Mesh;
  readonly feet: [Mesh, Mesh];
  readonly arm: Mesh;
  readonly gunArm: Mesh;
  /** In world space, square with the grid: the thin warning beam and the beam of the shot. */
  readonly aimBeam: Mesh;
  readonly shotBeam: Mesh;
  readonly eyeMaterial = new MeshBasicMaterial({ color: new Color() });
  readonly aimMaterial = new MeshBasicMaterial({
    color: new Color(1.7, 0.22, 0.85),
    transparent: true,
    opacity: 0.8,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  readonly shotMaterial = new MeshBasicMaterial({
    color: new Color(3.2, 0.9, 2),
    transparent: true,
    opacity: 1,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  private readonly solid: Mesh[];

  constructor(model: AlienModel, skin: MeshPhongMaterial, beam: BoxGeometry) {
    this.body = new Mesh(model.body, skin);
    this.body.position.y = ALIEN.hipY;
    this.head = new Mesh(model.head, skin);
    this.head.position.y = ALIEN.neckY;
    this.eyes = new Mesh(model.eyes, this.eyeMaterial);
    const foot = (side: number): Mesh => {
      const mesh = new Mesh(model.foot, skin);
      mesh.position.x = side * ALIEN.footX;
      return mesh;
    };
    this.feet = [foot(-1), foot(1)];
    this.arm = new Mesh(model.arm, skin);
    this.arm.position.set(ALIEN.shoulderX, ALIEN.shoulderY, 0);
    this.gunArm = new Mesh(model.gunArm, skin);
    this.gunArm.position.set(-ALIEN.shoulderX, ALIEN.shoulderY, 0);
    this.head.add(this.eyes);
    this.body.add(this.head, this.arm, this.gunArm);
    this.rig.add(this.body, this.feet[0], this.feet[1]);
    this.root.add(this.rig);
    this.root.scale.setScalar(ALIEN_SCALE);
    this.aimBeam = new Mesh(beam, this.aimMaterial);
    this.shotBeam = new Mesh(beam, this.shotMaterial);
    this.aimBeam.renderOrder = 20;
    this.shotBeam.renderOrder = 21;
    this.aimBeam.visible = false;
    this.shotBeam.visible = false;
    this.solid = [this.body, this.head, this.feet[0], this.feet[1], this.arm, this.gunArm];
    for (const mesh of this.solid) mesh.receiveShadow = true;
  }

  setShadows(enabled: boolean): void {
    for (const mesh of this.solid) mesh.castShadow = enabled;
  }

  dispose(): void {
    this.eyeMaterial.dispose();
    this.aimMaterial.dispose();
    this.shotMaterial.dispose();
  }
}

interface AlienActor {
  id: number;
  puppet: AlienPuppet;
  riding: boolean;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  /** Can it teleport (eyes aglow)? */
  ready: boolean;
  /** 0..1: how bright its eyes are. */
  glow: number;
  /** Ticks left aiming (0 = not aiming), and where the warning beam goes. */
  aimTicks: number;
  aimLength: number;
  /** 0..1 follows the aim: the gun comes up. */
  raise: number;
  /** Seconds left of the beam of the latest shot; its cell, heading and reach. */
  shot: number;
  shotX: number;
  shotY: number;
  shotDir: Dir;
  shotLength: number;
  /** 0..1 after a teleport: it warps in. */
  warp: number;
  speed: number;
  yaw: number;
  walk: number;
  stride: number;
  seed: number;
  seen: number;
}

export class AliensView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly model = buildAlien();
  private readonly skin = new MeshPhongMaterial({ vertexColors: true, shininess: 40, specular: 0x5a6070 });
  private readonly beam = new BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
  private readonly live = new Map<number, AlienActor>();
  private readonly pool: AlienPuppet[] = [];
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

  /** Reconciles the puppets with the aliens of `state.enemies` by id; deaths, shots and jumps come from the events. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const e of state.enemies) {
      if (e.kind !== 'alien') continue;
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
      actor.ready = e.powerTicks === 0;
      actor.aimTicks = e.aimTicks;
      actor.aimLength = e.aimTicks > 0 ? beamReach(state, Math.round(e.x), Math.round(e.y), e.dir).length : 0;
      actor.speed = Math.min(6, Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) * TICK_RATE);
      actor.seen = stamp;
    }
    for (const event of events) {
      if (event.type === 'alienTeleported') {
        const actor = this.live.get(event.enemyId);
        if (actor) {
          // Gone from one place, there in the other: no frames in between.
          actor.prevX = actor.x;
          actor.prevY = actor.y;
          actor.speed = 0;
          actor.warp = 0;
        }
        if (arena) {
          this.effects.warp(arena.cellX(event.fromX), arena.cellZ(event.fromY), false);
          this.effects.warp(arena.cellX(event.cx), arena.cellZ(event.cy), true);
        }
        continue;
      }
      if (event.type === 'laserFired') {
        const actor = this.live.get(event.enemyId);
        const reach = event.length + (event.player === null ? 0.5 : 0);
        if (actor) {
          actor.shot = SHOT_SECONDS;
          actor.shotX = event.cx;
          actor.shotY = event.cy;
          actor.shotDir = event.dir;
          actor.shotLength = reach;
        }
        if (arena) {
          const ex = event.cx + DIR_DX[event.dir]! * reach;
          const ey = event.cy + DIR_DY[event.dir]! * reach;
          this.effects.laserHit(arena.cellX(ex), ALIEN.muzzleY * ALIEN_SCALE, arena.cellZ(ey), event.player !== null);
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
      if (arena) this.effects.alienBurst(arena.cellX(event.x), arena.cellZ(event.y));
      this.release(actor);
    }
    for (const actor of [...this.live.values()]) {
      if (actor.seen !== stamp && !actor.riding) this.release(actor);
    }
  }

  private spawn(id: number, x: number, y: number, dir: Dir): AlienActor {
    let puppet = this.pool.pop();
    if (!puppet) {
      puppet = new AlienPuppet(this.model, this.skin, this.beam);
      puppet.setShadows(this.shadows);
    }
    puppet.root.matrixAutoUpdate = true;
    puppet.root.visible = true;
    puppet.aimBeam.visible = false;
    puppet.shotBeam.visible = false;
    this.scene.add(puppet.root, puppet.aimBeam, puppet.shotBeam);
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
      aimTicks: 0,
      aimLength: 0,
      raise: 0,
      shot: 0,
      shotX: x,
      shotY: y,
      shotDir: dir,
      shotLength: 0,
      warp: 1,
      speed: 0,
      yaw: FACING_YAW[dir]!,
      walk: this.rng.next() * TAU,
      stride: 0,
      seed: this.rng.next() * 10,
      seen: 0,
    };
  }

  private release(actor: AlienActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.puppet.root, actor.puppet.aimBeam, actor.puppet.shotBeam);
    actor.puppet.root.matrixAutoUpdate = true;
    this.pool.push(actor.puppet);
  }

  /** The aliens on stage (for the sandbox checks): id, world position, eyes, aim, shot, riding. */
  probe(): { id: number; x: number; z: number; glow: number; aiming: boolean; shot: boolean; riding: boolean }[] {
    return [...this.live.values()].map(({ id, puppet, glow, riding }) => ({
      id,
      x: puppet.root.position.x,
      z: puppet.root.position.z,
      glow,
      aiming: puppet.aimBeam.visible,
      shot: puppet.shotBeam.visible,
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
      this.updateBeams(actor, ox, oz, dt, time);
    }
  }

  private updateAlive(actor: AlienActor, wx: number, wz: number, dt: number, time: number): void {
    const { puppet } = actor;
    const { rig, body, head, feet, arm, gunArm } = puppet;
    const aiming = actor.aimTicks > 0;
    const turn = angleDelta(actor.yaw, FACING_YAW[actor.dir]!);
    // Taking aim, it snaps round to face its target.
    actor.yaw += turn * (1 - Math.exp(-(aiming ? 22 : 9) * dt));
    actor.stride = damp(actor.stride, actor.moving ? 1 : 0, 10, dt);
    actor.raise = damp(actor.raise, aiming || actor.shot > 0 ? 1 : 0, 14, dt);
    actor.walk += actor.speed * dt * STRIDE_RATE;
    actor.warp = Math.min(1, actor.warp + dt / WARP_SECONDS);
    const stride = actor.stride;
    const step = Math.sin(actor.walk);
    const idle = Math.sin(time * 1.6 + actor.seed);

    puppet.root.position.set(wx, 0, wz);
    puppet.root.rotation.y = actor.yaw;
    // Warping in: stretched thin and tall, then settling.
    const w = easeOutBack(actor.warp);
    puppet.root.scale.set(ALIEN_SCALE * w, ALIEN_SCALE * (2 - w), ALIEN_SCALE * w);
    // A quick waddle, rocking side to side; a gentle bob at rest.
    rig.position.y = Math.abs(step) * 0.035 * stride + idle * 0.01 * (1 - stride);
    rig.rotation.set(0.04 * stride, 0, step * 0.12 * stride);
    body.rotation.set(0, step * 0.12 * stride, 0);
    head.rotation.set(
      -0.06 + idle * 0.04,
      Math.sin(time * 0.9 + actor.seed * 3) * 0.25 * (1 - actor.raise),
      step * -0.08 * stride,
    );
    feet[0].position.z = step * 0.09 * stride;
    feet[0].position.y = Math.max(0, Math.cos(actor.walk)) * 0.035 * stride;
    feet[1].position.z = -step * 0.09 * stride;
    feet[1].position.y = Math.max(0, -Math.cos(actor.walk)) * 0.035 * stride;
    arm.rotation.set(-step * 0.5 * stride, 0, 0.15);
    // The gun hangs down while it walks, comes up level to aim, kicks on the shot.
    const kick = actor.shot > 0 ? (actor.shot / SHOT_SECONDS) * 0.35 : 0;
    gunArm.rotation.set(lerp(0.95 + step * 0.2 * stride, 0, actor.raise) - kick, 0, 0);

    // The eyes glow cyan while it can teleport, with a pulse; dark glass otherwise.
    actor.glow = damp(actor.glow, actor.ready ? 1 : 0, 6, dt);
    const pulse = 1 + Math.sin(time * 4 + actor.seed) * 0.15 * actor.glow;
    puppet.eyeMaterial.color.setRGB(
      0.03 + 0.5 * actor.glow * pulse,
      0.04 + 2.1 * actor.glow * pulse,
      0.07 + 2.3 * actor.glow * pulse,
    );
    this.effects.blobs.add(wx, wz, 0.6);
  }

  private updateBeams(actor: AlienActor, ox: number, oz: number, dt: number, time: number): void {
    const { aimBeam, shotBeam, aimMaterial, shotMaterial } = actor.puppet;
    const y = ALIEN.muzzleY * ALIEN_SCALE;
    const muzzle = ALIEN.muzzleZ * ALIEN_SCALE;
    // The gun is in its right hand, off the middle line: sideways in the world, whichever way it faces.
    const side = -ALIEN.shoulderX * ALIEN_SCALE;
    const sideX = (dir: Dir): number => side * Math.cos(FACING_YAW[dir]!);
    const sideZ = (dir: Dir): number => -side * Math.sin(FACING_YAW[dir]!);
    // The warning beam: thin, flickering, brighter as the shot draws near.
    aimBeam.visible = actor.aimTicks > 0 && actor.raise > 0.6;
    if (aimBeam.visible) {
      const progress = 1 - actor.aimTicks / ENEMY.alien.aimTicks;
      const dx = DIR_DX[actor.dir]!;
      const dz = DIR_DY[actor.dir]!;
      const length = Math.max(0.05, actor.aimLength + 0.5 - muzzle);
      aimBeam.position.set(
        actor.x - ox + dx * muzzle + sideX(actor.dir),
        y,
        actor.y - oz + dz * muzzle + sideZ(actor.dir),
      );
      aimBeam.rotation.set(0, FACING_YAW[actor.dir]!, 0);
      const width = 0.02 + 0.025 * progress;
      aimBeam.scale.set(width, width, length);
      aimMaterial.opacity = 0.45 + 0.35 * progress + Math.sin(time * 60) * 0.15;
    }
    // The shot: a fat bright beam that thins out and fades.
    actor.shot = Math.max(0, actor.shot - dt);
    shotBeam.visible = actor.shot > 0;
    if (shotBeam.visible) {
      const left = actor.shot / SHOT_SECONDS;
      const dx = DIR_DX[actor.shotDir]!;
      const dz = DIR_DY[actor.shotDir]!;
      shotBeam.position.set(
        actor.shotX - ox + dx * muzzle + sideX(actor.shotDir),
        y,
        actor.shotY - oz + dz * muzzle + sideZ(actor.shotDir),
      );
      shotBeam.rotation.set(0, FACING_YAW[actor.shotDir]!, 0);
      const width = 0.04 + 0.12 * left;
      shotBeam.scale.set(width, width, Math.max(0.05, actor.shotLength - muzzle));
      shotMaterial.opacity = left;
    }
  }

  private updateRiding(actor: AlienActor, ox: number, oz: number, arena: ArenaView): void {
    const cx = Math.round(actor.x);
    const cy = Math.round(actor.y);
    actor.puppet.aimBeam.visible = false;
    actor.puppet.shotBeam.visible = false;
    if (!arena.fallTransform(cx, cy, _fall)) {
      this.release(actor);
      return;
    }
    const { root } = actor.puppet;
    root.matrixAutoUpdate = false;
    _quat.setFromAxisAngle(_up, actor.yaw);
    root.matrix
      .compose(_pos.set(actor.x - ox, 0, actor.y - oz), _quat, _scale.setScalar(ALIEN_SCALE))
      .premultiply(_fall);
    root.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    for (const puppet of this.pool) puppet.dispose();
    this.pool.length = 0;
    disposeAlien(this.model);
    this.skin.dispose();
    this.beam.dispose();
  }
}

/** A portal seen from above: a violet well with cyan and pink arms swirling into it. */
function paintPortal(size: number): Painting {
  const p = createPainting(size);
  const { ctx } = p;
  const c = size / 2;
  const well = ctx.createRadialGradient(c, c, 0, c, c, size * 0.48);
  well.addColorStop(0, '#0b0620');
  well.addColorStop(0.55, '#3b1a7a');
  well.addColorStop(0.85, '#2fb8d8');
  well.addColorStop(1, 'rgba(47, 184, 216, 0)');
  ctx.fillStyle = well;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.48, 0, TAU);
  ctx.fill();
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 3; arm++) {
    ctx.strokeStyle = arm === 1 ? 'rgba(255, 110, 190, 0.85)' : 'rgba(120, 240, 255, 0.85)';
    ctx.lineWidth = size * 0.035;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const a = (arm / 3) * TAU + t * TAU * 0.9;
      const r = size * (0.42 - 0.36 * t);
      const x = c + Math.cos(a) * r;
      const y = c + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return p;
}

/** The portals of the state, one instance each: a swirl on the floor and a glowing rim. */
export class PortalFloors {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly texture: CanvasTexture;
  private readonly swirlMaterial: MeshBasicMaterial;
  private readonly rimMaterial = new MeshBasicMaterial({ color: new Color(0.6, 2.2, 2.6) });
  private readonly swirlGeometry = new PlaneGeometry(0.92, 0.92).rotateX(-Math.PI / 2);
  private readonly rimGeometry = torus(0.42, 0.035, 8, 32).rotateX(Math.PI / 2);
  private swirl: InstancedMesh | null = null;
  private rim: InstancedMesh | null = null;
  private capacity = 0;
  /** Portals shown, with the visual time each appeared at. */
  private cells: { cx: number; cy: number; born: number }[] = [];
  private time = 0;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects) {
    this.scene = scene;
    this.effects = effects;
    this.texture = paintingToTexture(paintPortal(128));
    this.swirlMaterial = new MeshBasicMaterial({
      map: this.texture,
      color: new Color(1.2, 1.2, 1.2),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  }

  setShadows(_enabled: boolean): void {
    // Light, not matter: portals cast no shadow.
  }

  /** New round: room for an arena of `cols` x `rows`. */
  reset(cols: number, rows: number): void {
    this.cols = cols;
    this.rows = rows;
    this.cells = [];
    const size = cols * rows;
    if (size > this.capacity) {
      this.disposeMeshes();
      this.capacity = size;
      this.swirl = new InstancedMesh(this.swirlGeometry, this.swirlMaterial, size);
      this.rim = new InstancedMesh(this.rimGeometry, this.rimMaterial, size);
      for (const mesh of [this.swirl, this.rim]) {
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        this.scene.add(mesh);
      }
      this.swirl.renderOrder = 2;
    }
    for (const mesh of [this.swirl, this.rim]) {
      if (!mesh) continue;
      mesh.count = 0;
      mesh.visible = false;
    }
  }

  /** `settled`: portals already there when the round (re)starts appear without popping. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null, settled = false): void {
    const kept: typeof this.cells = [];
    for (const { cx, cy } of state.portals) {
      const old = this.cells.find((c) => c.cx === cx && c.cy === cy);
      kept.push(old ?? { cx, cy, born: settled ? -Infinity : this.time });
    }
    this.cells = kept;
    if (!arena) return;
    for (const event of events) {
      if (event.type !== 'puddleCleared' || event.kind !== 'portal') continue;
      this.effects.portalCollapse(arena.cellX(event.cx), arena.cellZ(event.cy));
    }
  }

  prepare(): () => void {
    const meshes = [this.swirl, this.rim].filter((m): m is InstancedMesh => m !== null && !m.visible);
    for (const mesh of meshes) mesh.visible = true;
    return () => {
      for (const mesh of meshes) mesh.visible = false;
    };
  }

  probe(): { cx: number; cy: number }[] {
    return this.cells.map(({ cx, cy }) => ({ cx, cy }));
  }

  update(dt: number, time: number): void {
    this.time += dt;
    const { swirl, rim } = this;
    if (!swirl || !rim) return;
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    let count = 0;
    for (const { cx, cy, born } of this.cells) {
      const seed = hash2(cx, cy);
      const pop = easeOutBack(clamp01((this.time - born) / PORTAL_POP_SECONDS));
      if (pop <= 0.001) continue;
      // The swirl turns; the rim breathes.
      _quat.setFromAxisAngle(_up, -time * 2.2 + seed * TAU);
      _matrix.compose(_pos.set(cx - ox, 0.014, cy - oz), _quat, _scale.set(pop, 1, pop));
      swirl.setMatrixAt(count, _matrix);
      const breath = pop * (1 + Math.sin(time * 3 + seed * 9) * 0.04);
      _quat.identity();
      _matrix.compose(_pos.set(cx - ox, 0.03, cy - oz), _quat, _scale.set(breath, 1, breath));
      rim.setMatrixAt(count, _matrix);
      count += 1;
    }
    for (const mesh of [swirl, rim]) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private disposeMeshes(): void {
    for (const mesh of [this.swirl, this.rim]) {
      if (!mesh) continue;
      this.scene.remove(mesh);
      mesh.dispose();
    }
    this.swirl = null;
    this.rim = null;
  }

  dispose(): void {
    this.disposeMeshes();
    this.swirlGeometry.dispose();
    this.rimGeometry.dispose();
    this.swirlMaterial.dispose();
    this.rimMaterial.dispose();
    this.texture.dispose();
  }
}
