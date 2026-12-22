/**
 * The ghosts and their souls. One sheet puppet per living ghost, drifting along
 * from the state (position, heading, chase, ticks left see-through) and from
 * visual time: it turns to a cold, see-through glow when it fades, flickers
 * when its time is nearly up and wails in the chase. A ghost taken out by a
 * blast leaves its soul, a ball of light asleep over the floor; a ghost that is
 * brought back grows out of it.
 */
import {
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
  type CanvasTexture,
  type Scene,
} from 'three';
import type { Dir, GameEvent, GameState } from '../../sim/types';
import { paintingToTexture } from '../core/canvas';
import { angleDelta, clamp01, damp, easeOutBack, hash2, lerp, TAU, type Rng } from '../core/math';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { paintSoftDot } from '../world/painters';
import { buildGhost, buildSoul, disposeModel, GHOST, type GhostModel } from './ghost';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
const GHOST_SCALE = 1.06;
/** Seconds it takes to swell up when it comes out of the mirror, or out of its soul. */
const POP_SECONDS = 0.45;
/** How solid the sheet looks, whole and see-through; the see-through one hovers higher, over the crates it crosses. */
const SOLID_OPACITY = 0.97;
const FADED_OPACITY = 0.42;
const FADED_LIFT = 0.17;
/** The last ticks see-through, in which the sheet flickers back (1.2 s). */
const FLICKER_TICKS = 72;
/** Wisps of cold light it leaves behind while see-through, per second. */
const WISP_RATE = 9;

const SOLID_GLOW = new Color(0.07, 0.08, 0.15);
const FADED_GLOW = new Color(0.3, 0.48, 1);
const CALM_EYES = new Color(0.75, 0.9, 1.5);
const CHASE_EYES = new Color(2.6, 0.55, 1.1);

const SOUL_POP_SECONDS = 0.5;
const SOUL_LIGHT = new Color(0.98, 1.1, 1.5);
/** Halo and pool are laid over what is behind instead of added to it: on a sunny floor added light only turns white. */
const SOUL_HALO = new Color(0.34, 0.5, 1.5);
const SOUL_POOL = new Color(0.1, 0.17, 0.85);
/** Side of the pool of light under a soul, and of the halo around it. */
const SOUL_POOL_SIZE = 1.25;
const SOUL_HALO_SIZE = 0.95;
/** Motes of light rising from a soul, per second. */
const SOUL_MOTE_RATE = 3.5;

const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _up = new Vector3(0, 1, 0);

class GhostPuppet {
  readonly root = new Group();
  /** Everything that floats, leans and sways. */
  readonly rig = new Group();
  readonly mouth: Mesh;
  readonly arms: [Mesh, Mesh];
  readonly chain: Mesh;
  /** Its own materials: every ghost fades on its own. */
  readonly cloth = new MeshPhongMaterial({
    vertexColors: true,
    shininess: 12,
    specular: 0x2c3050,
    emissive: SOLID_GLOW.clone(),
    transparent: true,
    opacity: SOLID_OPACITY,
  });
  readonly dark = new MeshBasicMaterial({ vertexColors: true, transparent: true });
  readonly light = new MeshBasicMaterial({ color: CALM_EYES.clone() });
  private readonly solid: Mesh[];

  readonly iron = new MeshPhongMaterial({
    vertexColors: true,
    shininess: 60,
    specular: 0x666a80,
    transparent: true,
  });

  constructor(model: GhostModel) {
    const sheet = new Mesh(model.sheet, this.cloth);
    const face = new Mesh(model.face, this.dark);
    const eyes = new Mesh(model.eyes, this.light);
    this.mouth = new Mesh(model.mouth, this.dark);
    this.mouth.position.set(0, GHOST.mouthY, GHOST.mouthZ);
    const arm = (side: number): Mesh => {
      const mesh = new Mesh(model.arm, this.cloth);
      mesh.position.set(side * GHOST.shoulderX, GHOST.shoulderY, 0.02);
      return mesh;
    };
    this.arms = [arm(-1), arm(1)];
    this.chain = new Mesh(model.chain, this.iron);
    this.chain.position.y = GHOST.wristY;
    this.arms[1].add(this.chain);
    // Drawn after the sheet it lies on, whatever the depth sort makes of the two.
    sheet.renderOrder = 1;
    for (const mesh of this.arms) mesh.renderOrder = 1;
    face.renderOrder = 2;
    this.mouth.renderOrder = 2;
    this.rig.add(sheet, face, eyes, this.mouth, this.arms[0], this.arms[1]);
    this.root.add(this.rig);
    this.solid = [sheet, ...this.arms, this.chain];
    sheet.receiveShadow = true;
  }

  /** A see-through sheet casts no shadow. */
  setShadows(enabled: boolean): void {
    for (const mesh of this.solid) mesh.castShadow = enabled;
  }

  dispose(): void {
    this.cloth.dispose();
    this.dark.dispose();
    this.iron.dispose();
    this.light.dispose();
  }
}

interface GhostActor {
  id: number;
  puppet: GhostPuppet;
  /** Alive on the floor, or riding a collapsing slab down. */
  riding: boolean;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  chasing: boolean;
  fadeTicks: number;
  fades: number;
  /** 0..1, follow the state: how see-through it is, how hard it chases, how fast it drifts. */
  veil: number;
  fury: number;
  stride: number;
  /** Seconds since it appeared (it swells up when sent out mid-round, or brought back). */
  age: number;
  yaw: number;
  /** How far the turns make it lean, eased. */
  bank: number;
  shadow: boolean;
  seed: number;
  seen: number;
}

export class GhostsView {
  /** Reduced motion: no flicker, a gentler sway. */
  calm = false;
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly model = buildGhost();
  private readonly live = new Map<number, GhostActor>();
  private readonly pool: GhostPuppet[] = [];
  private shadows = false;
  private stamp = 0;
  private cols = 1;
  private rows = 1;
  /** False while the round is being set up: the ghosts already there do not swell up. */
  private started = false;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
  }

  setShadows(enabled: boolean): void {
    this.shadows = enabled;
    for (const actor of this.live.values()) this.castShadow(actor, enabled && actor.fadeTicks === 0);
  }

  private castShadow(actor: GhostActor, cast: boolean): void {
    if (actor.shadow === cast) return;
    actor.shadow = cast;
    actor.puppet.setShadows(cast);
  }

  startRound(state: GameState): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    this.cols = state.cols;
    this.rows = state.rows;
    this.stamp = 0;
    this.started = false;
    this.sync(state, [], null);
    for (const actor of this.live.values()) {
      actor.veil = actor.fadeTicks > 0 ? 1 : 0;
      actor.fury = actor.chasing ? 1 : 0;
    }
    this.started = true;
  }

  /** Reconciles the puppets with the ghosts of `state.enemies` by id; fades, deaths and returns come from the events. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const e of state.enemies) {
      if (e.kind !== 'ghost') continue;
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
      actor.fadeTicks = e.fadeTicks;
      actor.fades = e.fades;
      actor.seen = stamp;
      this.castShadow(actor, this.shadows && e.fadeTicks === 0);
    }
    for (const event of events) {
      if (event.type === 'ghostFaded' && arena) {
        this.effects.ghostFade(arena.cellX(event.x), arena.cellZ(event.y), true);
      } else if (event.type === 'ghostSolid' && arena) {
        this.effects.ghostFade(arena.cellX(event.x), arena.cellZ(event.y), false);
      } else if (event.type === 'ghostRevived' && arena) {
        this.effects.ghostRise(arena.cellX(event.cx), arena.cellZ(event.cy));
      } else if (event.type === 'enemyDied') {
        this.onDeath(event, stamp, arena);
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
    if (arena) this.effects.ghostBurst(arena.cellX(event.x), arena.cellZ(event.y));
    this.release(actor);
  }

  private spawn(id: number, x: number, y: number, dir: Dir): GhostActor {
    const puppet = this.pool.pop() ?? new GhostPuppet(this.model);
    puppet.setShadows(false);
    puppet.root.matrixAutoUpdate = true;
    puppet.root.scale.setScalar(GHOST_SCALE);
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
      fadeTicks: 0,
      fades: 0,
      veil: 0,
      fury: 0,
      stride: 0,
      age: this.started ? 0 : POP_SECONDS,
      yaw: FACING_YAW[dir]!,
      bank: 0,
      shadow: false,
      seed: this.rng.next() * 10,
      seen: 0,
    };
  }

  private release(actor: GhostActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.puppet.root);
    actor.puppet.root.matrixAutoUpdate = true;
    this.pool.push(actor.puppet);
  }

  /** The ghosts on stage (for the sandbox checks): id, world position, chase, how see-through, fades left, riding. */
  probe(): {
    id: number;
    x: number;
    z: number;
    chasing: boolean;
    faded: boolean;
    opacity: number;
    fades: number;
    riding: boolean;
  }[] {
    return [...this.live.values()].map(({ id, puppet, chasing, fadeTicks, fades, riding }) => ({
      id,
      x: puppet.root.position.x,
      z: puppet.root.position.z,
      chasing,
      faded: fadeTicks > 0,
      opacity: puppet.cloth.opacity,
      fades,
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

  private updateAlive(actor: GhostActor, wx: number, wz: number, dt: number, time: number): void {
    const { puppet } = actor;
    const { root, rig, mouth, arms, chain, cloth, dark, iron, light } = puppet;
    actor.age += dt;
    const turn = angleDelta(actor.yaw, FACING_YAW[actor.dir]!);
    actor.yaw += turn * (1 - Math.exp(-7 * dt));
    actor.bank = damp(actor.bank, Math.max(-1, Math.min(1, turn)), 6, dt);
    actor.stride = damp(actor.stride, actor.moving ? 1 : 0, 6, dt);
    actor.fury = damp(actor.fury, actor.chasing ? 1 : 0, 6, dt);
    actor.veil = damp(actor.veil, actor.fadeTicks > 0 ? 1 : 0, 9, dt);
    const { stride, fury, seed } = actor;
    const sway = this.calm ? 0.4 : 1;

    // Its time is nearly up: the cloth comes back in flickers, faster and faster (steadily with reduced motion).
    let veil = actor.veil;
    if (actor.fadeTicks > 0 && actor.fadeTicks < FLICKER_TICKS) {
      const late = 1 - actor.fadeTicks / FLICKER_TICKS;
      veil *= this.calm ? 1 - 0.5 * late : 1 - 0.75 * late * (0.5 + 0.5 * Math.sin(time * (14 + 22 * late)));
    }
    const shimmer = 1 + 0.12 * Math.sin(time * 3.1 + seed) * veil;
    cloth.opacity = lerp(SOLID_OPACITY, FADED_OPACITY * shimmer, veil);
    cloth.emissive.lerpColors(SOLID_GLOW, FADED_GLOW, veil);
    dark.opacity = lerp(1, 0.62, veil);
    iron.opacity = lerp(1, 0.3, veil);
    light.color.lerpColors(CALM_EYES, CHASE_EYES, fury).multiplyScalar(1 + 0.5 * veil);

    const pop = actor.age < POP_SECONDS ? Math.max(0.001, easeOutBack(actor.age / POP_SECONDS)) : 1;
    root.position.set(wx, 0, wz);
    root.rotation.y = actor.yaw;
    root.scale.setScalar(GHOST_SCALE * pop);

    // It drifts: a slow bob, a lean into the way it goes, the skirt trailing behind.
    const bob = Math.sin(time * 2.1 + seed) * 0.035 * sway;
    rig.position.y = 0.075 + bob + FADED_LIFT * veil;
    rig.rotation.set(
      0.05 + (0.1 + 0.24 * fury) * stride + Math.sin(time * 1.7 + seed) * 0.03 * sway,
      Math.sin(time * 1.3 + seed) * 0.12 * sway * (1 - fury),
      -actor.bank * 0.22 + Math.sin(time * 2.6 + seed * 2) * 0.05 * sway,
    );
    const breathe = Math.sin(time * 3.3 + seed) * 0.022;
    rig.scale.set(1 - breathe, 1 + breathe + 0.05 * fury, 1 - breathe + 0.08 * fury * stride);

    // A sigh at rest, a wail in the chase.
    const wail = 1 + fury * (0.75 + 0.2 * Math.sin(time * 9 + seed));
    mouth.scale.set(1 + 0.15 * fury, wail + 0.1 * Math.sin(time * 1.9 + seed), 1);
    mouth.position.y = GHOST.mouthY - 0.03 * fury;

    // Sleeves adrift at its sides, stretched out at its prey in the chase.
    const reach = lerp(-0.35, -1.75, fury);
    const wave = Math.sin(time * (2.4 + 4 * fury) + seed) * (0.16 + 0.1 * fury) * sway;
    arms[0].rotation.set(reach + wave, 0, -lerp(0.62, 0.16, fury));
    arms[1].rotation.set(reach - wave, 0, lerp(0.62, 0.16, fury));
    // The chain always hangs straight down.
    chain.rotation.x = -arms[1].rotation.x + Math.sin(time * 4.7 + seed) * 0.2 * sway;

    if (veil > 0.5 && this.rng.next() < dt * WISP_RATE) this.effects.ghostWisp(wx, GHOST.centerY + FADED_LIFT, wz);
    this.effects.blobs.add(wx, wz, 0.72 * (1 - 0.55 * veil));
  }

  private updateRiding(actor: GhostActor, ox: number, oz: number, arena: ArenaView): void {
    if (!arena.fallTransform(Math.round(actor.x), Math.round(actor.y), _fall)) {
      this.release(actor);
      return;
    }
    const { root } = actor.puppet;
    root.matrixAutoUpdate = false;
    _quat.setFromAxisAngle(_up, actor.yaw);
    root.matrix
      .compose(_pos.set(actor.x - ox, 0, actor.y - oz), _quat, _scale.setScalar(GHOST_SCALE))
      .premultiply(_fall);
    root.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    for (const actor of [...this.live.values()]) this.release(actor);
    for (const puppet of this.pool) puppet.dispose();
    this.pool.length = 0;
    disposeModel(this.model);
  }
}

/** A soul on stage: the ball of light with its sleeping face, the halo around it, its light on the floor. */
interface SoulActor {
  id: number;
  cx: number;
  cy: number;
  root: Group;
  float: Group;
  halo: Sprite;
  pool: Mesh;
  born: number;
  seen: number;
}

/** The souls of the state: they float over their cell, breathing, until a ghost or a blast comes. */
export class SoulsView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly model = buildSoul();
  private readonly texture: CanvasTexture = paintingToTexture(paintSoftDot(64, 0.4));
  private readonly ballMaterial = new MeshBasicMaterial({ color: SOUL_LIGHT.clone() });
  private readonly faceMaterial = new MeshBasicMaterial({ vertexColors: true });
  private readonly haloMaterial = new SpriteMaterial({
    map: this.texture,
    color: SOUL_HALO.clone(),
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  private readonly poolMaterial = new MeshBasicMaterial({
    map: this.texture,
    color: SOUL_POOL.clone(),
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly poolGeometry = new PlaneGeometry(SOUL_POOL_SIZE, SOUL_POOL_SIZE).rotateX(-Math.PI / 2);
  private readonly live = new Map<number, SoulActor>();
  private readonly spare: SoulActor[] = [];
  private stamp = 0;
  private time = 0;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
  }

  startRound(state: GameState): void {
    for (const soul of [...this.live.values()]) this.release(soul);
    this.cols = state.cols;
    this.rows = state.rows;
    this.stamp = 0;
    this.sync(state, [], null);
    // Souls already there when the round (re)starts do not pop up.
    for (const soul of this.live.values()) soul.born = -Infinity;
  }

  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const { id, cx, cy } of state.souls) {
      let soul = this.live.get(id);
      if (!soul) {
        soul = this.spawn(id, cx, cy);
        this.live.set(id, soul);
      }
      soul.seen = stamp;
    }
    for (const soul of [...this.live.values()]) if (soul.seen !== stamp) this.release(soul);
    if (!arena) return;
    for (const event of events) {
      if (event.type !== 'puddleCleared' || event.kind !== 'soul') continue;
      this.effects.soulBurst(arena.cellX(event.cx), GHOST.soulY, arena.cellZ(event.cy));
    }
  }

  private build(): SoulActor {
    const root = new Group();
    const float = new Group();
    const face = new Mesh(this.model.face, this.faceMaterial);
    const halo = new Sprite(this.haloMaterial);
    halo.renderOrder = 7;
    float.add(new Mesh(this.model.ball, this.ballMaterial), face, halo);
    const pool = new Mesh(this.poolGeometry, this.poolMaterial);
    pool.position.y = 0.014;
    pool.renderOrder = 2;
    root.add(float, pool);
    return { id: 0, cx: 0, cy: 0, root, float, halo, pool, born: 0, seen: 0 };
  }

  private spawn(id: number, cx: number, cy: number): SoulActor {
    const soul = this.spare.pop() ?? this.build();
    Object.assign(soul, { id, cx, cy, born: this.time });
    soul.root.position.set(cx - (this.cols - 1) / 2, 0, cy - (this.rows - 1) / 2);
    this.scene.add(soul.root);
    return soul;
  }

  private release(soul: SoulActor): void {
    this.live.delete(soul.id);
    this.scene.remove(soul.root);
    this.spare.push(soul);
  }

  /** Puts a spare soul on stage for a moment, so that its shaders get compiled; returns the undo. */
  prepare(): () => void {
    const soul = this.spare.pop() ?? this.build();
    this.scene.add(soul.root);
    return () => {
      this.scene.remove(soul.root);
      this.spare.push(soul);
    };
  }

  /** The souls on stage (for the sandbox checks). */
  probe(): { id: number; cx: number; cy: number }[] {
    return [...this.live.values()].map(({ id, cx, cy }) => ({ id, cx, cy }));
  }

  update(dt: number, time: number): void {
    this.time += dt;
    for (const soul of this.live.values()) {
      const seed = hash2(soul.cx, soul.cy) * TAU + soul.id;
      const pop = Math.max(0.001, easeOutBack(clamp01((this.time - soul.born) / SOUL_POP_SECONDS)));
      const breath = Math.sin(time * 2.2 + seed);
      soul.float.position.y = GHOST.soulY * lerp(0.6, 1, Math.min(1, pop)) + breath * 0.04;
      soul.float.scale.setScalar(pop * (1 + 0.05 * Math.sin(time * 4.4 + seed)));
      // The sleeping face looks towards the camera, nodding.
      soul.float.rotation.set(-0.45, Math.sin(time * 0.8 + seed) * 0.3, Math.sin(time * 1.1 + seed) * 0.12);
      soul.halo.scale.setScalar(SOUL_HALO_SIZE * (1 + 0.1 * breath));
      soul.pool.scale.setScalar(pop * (1 - 0.08 * breath));
      if (this.rng.next() < dt * SOUL_MOTE_RATE) {
        this.effects.ghostWisp(soul.root.position.x, GHOST.soulY - 0.1, soul.root.position.z);
      }
    }
  }

  dispose(): void {
    for (const soul of [...this.live.values()]) this.release(soul);
    this.spare.length = 0;
    disposeModel(this.model);
    this.poolGeometry.dispose();
    for (const material of [this.ballMaterial, this.faceMaterial, this.haloMaterial, this.poolMaterial]) {
      material.dispose();
    }
    this.texture.dispose();
  }
}
