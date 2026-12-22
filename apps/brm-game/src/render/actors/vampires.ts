/**
 * The vampires. One puppet per living vampire, moved from the state (position,
 * heading, chase, mist, bat) and from visual time: it glides with its arms at
 * its sides and its cape behind, spreads both when it chases, and its eyes glow
 * like embers for as long as it can turn into mist. As mist it is a bank of fog that
 * swirls over the floor with the count barely showing through; the fog thins in
 * flickers when its time is nearly up. The first blast makes it a bat, which
 * flaps over the floor until it finds a player or another blast.
 */
import {
  AdditiveBlending,
  Color,
  DoubleSide,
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
import { angleDelta, damp, easeOutBack, lerp, TAU, type Rng } from '../core/math';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';
import { paintFogPuff, paintSoftDot } from '../world/painters';
import { BAT, buildVampire, disposeVampireModel, VAMPIRE, type VampireModel } from './vampire';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
const VAMPIRE_SCALE = 1.08;
const BAT_SCALE = 1.3;
/** Height of the bat's body over the floor. */
const BAT_FLIGHT = 0.62;
/** Seconds it takes to swell up when it comes out of the coffin, and when it changes shape. */
const POP_SECONDS = 0.4;
/** How much of the count shows through the fog. */
const MIST_OPACITY = 0.36;
/** The last ticks of the mist, in which the body flickers back (1.2 s). */
const FLICKER_TICKS = 72;
/** Radians of a step per tile walked. */
const STEP_RATE = 7.5;

const EYES_LIT = new Color(2.3, 0.42, 0.1);
const EYES_DARK = new Color(0.16, 0.05, 0.08);
const EYES_BAT = new Color(1.7, 1.15, 0.3);
const HALO = new Color(1, 0.1, 0.12);
const FOG = new Color(0.6, 0.55, 0.78);
const FOG_CORE = new Color(0.62, 0.2, 0.34);
const FOG_FLOOR = new Color(0.62, 0.54, 0.82);

/** The puffs of the fog: how far from the middle, how high, how wide, how fast they go round. */
const PUFFS: readonly { r: number; y: number; size: number; speed: number; core: boolean }[] = [
  { r: 0.3, y: 0.24, size: 0.92, speed: 1.5, core: false },
  { r: 0.32, y: 0.36, size: 0.88, speed: 1.15, core: false },
  { r: 0.24, y: 0.58, size: 0.84, speed: -1.3, core: false },
  { r: 0.2, y: 0.8, size: 0.74, speed: 1.7, core: false },
  { r: 0.12, y: 1.02, size: 0.6, speed: -1.9, core: false },
  { r: 0.1, y: 0.5, size: 0.95, speed: 0.9, core: true },
];

const _fall = new Matrix4();
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();
const _up = new Vector3(0, 1, 0);

/** What every puppet shares: the models and the textures of the fog. */
interface VampireKit {
  readonly model: VampireModel;
  readonly fog: CanvasTexture;
  readonly dot: CanvasTexture;
  readonly floor: PlaneGeometry;
  /** Fur and wings: wing skin has two sides. */
  readonly fur: MeshPhongMaterial;
  readonly batEyes: MeshBasicMaterial;
}

class VampirePuppet {
  readonly root = new Group();
  /** The count: everything that leans and glides. */
  readonly count = new Group();
  readonly head = new Group();
  readonly cape: Mesh;
  readonly legs: [Mesh, Mesh];
  readonly arms: [Mesh, Mesh];
  readonly halo: Sprite;
  /** The bat, and its wings: hinged at the body, and again in the middle. */
  readonly bat = new Group();
  readonly wings: [Group, Group];
  readonly tips: [Mesh, Mesh];
  /** The fog. */
  readonly mist = new Group();
  readonly puffs: Sprite[];
  readonly floor: Mesh;
  /** Its own materials: every vampire fades, and lights its eyes, on its own. */
  readonly cloth = new MeshPhongMaterial({
    vertexColors: true,
    shininess: 34,
    specular: 0x4a4058,
    emissive: new Color(0.035, 0.018, 0.045),
    transparent: true,
  });
  readonly eyes = new MeshBasicMaterial({ color: EYES_DARK.clone(), transparent: true });
  readonly haloMaterial: SpriteMaterial;
  readonly fogMaterial: SpriteMaterial;
  readonly coreMaterial: SpriteMaterial;
  readonly floorMaterial: MeshBasicMaterial;
  private readonly solid: Mesh[];

  constructor(kit: VampireKit) {
    const { model } = kit;
    const body = new Mesh(model.body, this.cloth);
    this.cape = new Mesh(model.cape, this.cloth);
    this.cape.position.y = VAMPIRE.capeY;
    const skull = new Mesh(model.head, this.cloth);
    const eyes = new Mesh(model.eyes, this.eyes);
    eyes.renderOrder = 1;
    this.haloMaterial = new SpriteMaterial({
      map: kit.dot,
      color: new Color(0, 0, 0),
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.halo = new Sprite(this.haloMaterial);
    this.halo.scale.set(0.5, 0.3, 1);
    this.halo.position.set(0, VAMPIRE.eyeY - VAMPIRE.neckY, VAMPIRE.eyeZ + 0.06);
    this.halo.renderOrder = 6;
    this.head.position.y = VAMPIRE.neckY;
    this.head.add(skull, eyes, this.halo);
    const limb = (geometry: Mesh['geometry'], x: number, y: number): Mesh => {
      const mesh = new Mesh(geometry, this.cloth);
      mesh.position.set(x, y, 0);
      return mesh;
    };
    this.legs = [limb(model.leg, -VAMPIRE.hipX, VAMPIRE.hipY), limb(model.leg, VAMPIRE.hipX, VAMPIRE.hipY)];
    this.arms = [
      limb(model.arm, -VAMPIRE.shoulderX, VAMPIRE.shoulderY),
      limb(model.arm, VAMPIRE.shoulderX, VAMPIRE.shoulderY),
    ];
    this.count.add(body, this.cape, this.head, ...this.legs, ...this.arms);

    const fur = new Mesh(model.bat, kit.fur);
    const batEyes = new Mesh(model.batEyes, kit.batEyes);
    const wing = (side: number): [Group, Mesh, Mesh] => {
      const hinge = new Group();
      hinge.position.set(side * BAT.wingX, BAT.wingY, 0);
      // The left wing is the right one in a mirror.
      const mirror = new Group();
      mirror.scale.x = side;
      const root = new Mesh(model.wingRoot, kit.fur);
      const tip = new Mesh(model.wingTip, kit.fur);
      tip.position.x = BAT.foldX;
      mirror.add(root, tip);
      hinge.add(mirror);
      return [hinge, root, tip];
    };
    const [left, leftRoot, leftTip] = wing(-1);
    const [right, rightRoot, rightTip] = wing(1);
    this.wings = [left, right];
    this.tips = [leftTip, rightTip];
    this.bat.add(fur, batEyes, left, right);
    this.bat.visible = false;

    const puffMaterial = (color: Color): SpriteMaterial =>
      new SpriteMaterial({ map: kit.fog, color: color.clone(), transparent: true, opacity: 0, depthWrite: false });
    this.fogMaterial = puffMaterial(FOG);
    this.coreMaterial = puffMaterial(FOG_CORE);
    this.puffs = PUFFS.map(({ core }) => {
      const sprite = new Sprite(core ? this.coreMaterial : this.fogMaterial);
      sprite.renderOrder = core ? 3 : 4;
      this.mist.add(sprite);
      return sprite;
    });
    this.floorMaterial = new MeshBasicMaterial({
      map: kit.fog,
      color: FOG_FLOOR.clone(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.floor = new Mesh(kit.floor, this.floorMaterial);
    this.floor.position.y = 0.03;
    this.floor.renderOrder = 2;
    this.mist.add(this.floor);
    this.mist.visible = false;

    this.root.add(this.count, this.bat, this.mist);
    this.solid = [body, this.cape, skull, ...this.legs, ...this.arms, fur, leftRoot, rightRoot, leftTip, rightTip];
    body.receiveShadow = true;
    this.cape.receiveShadow = true;
  }

  /** Fog casts no shadow. */
  setShadows(enabled: boolean): void {
    for (const mesh of this.solid) mesh.castShadow = enabled;
  }

  dispose(): void {
    for (const material of [
      this.cloth,
      this.eyes,
      this.haloMaterial,
      this.fogMaterial,
      this.coreMaterial,
      this.floorMaterial,
    ]) {
      material.dispose();
    }
  }
}

interface VampireActor {
  id: number;
  puppet: VampirePuppet;
  /** Alive on the floor, or riding a collapsing slab down. */
  riding: boolean;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  chasing: boolean;
  mistTicks: number;
  bat: boolean;
  /** Can it turn into mist? Its eyes say so. */
  ready: boolean;
  /** 0..1, follow the state: how much mist it is, how lit its eyes are, how hard it chases, how fast it goes. */
  veil: number;
  glow: number;
  fury: number;
  stride: number;
  /** Phase of its steps, from the way it has walked. */
  steps: number;
  lastX: number;
  lastZ: number;
  /** Seconds since it appeared or changed shape. */
  age: number;
  yaw: number;
  /** How far the turns make it lean, eased. */
  bank: number;
  shadow: boolean;
  seed: number;
  seen: number;
}

export class VampiresView {
  /** Reduced motion: no flicker, gentler wings. */
  calm = false;
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly kit: VampireKit = {
    model: buildVampire(),
    fog: paintingToTexture(paintFogPuff(128)),
    dot: paintingToTexture(paintSoftDot(64, 0.4)),
    floor: new PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2),
    fur: new MeshPhongMaterial({
      vertexColors: true,
      shininess: 14,
      specular: 0x3a2a40,
      emissive: new Color(0.06, 0.02, 0.05),
      side: DoubleSide,
    }),
    batEyes: new MeshBasicMaterial({ color: EYES_BAT.clone() }),
  };
  private readonly live = new Map<number, VampireActor>();
  private readonly pool: VampirePuppet[] = [];
  private shadows = false;
  private stamp = 0;
  private cols = 1;
  private rows = 1;
  /** False while the round is being set up: the vampires already there do not swell up. */
  private started = false;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
  }

  setShadows(enabled: boolean): void {
    this.shadows = enabled;
    for (const actor of this.live.values()) this.castShadow(actor, enabled && actor.mistTicks === 0);
  }

  private castShadow(actor: VampireActor, cast: boolean): void {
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
      actor.veil = actor.mistTicks > 0 ? 1 : 0;
      actor.glow = actor.ready ? 1 : 0;
      actor.fury = actor.chasing ? 1 : 0;
      actor.age = POP_SECONDS;
    }
    this.started = true;
  }

  /** Reconciles the puppets with the vampires of `state.enemies` by id; what happens to them comes from the events. */
  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView | null): void {
    const stamp = ++this.stamp;
    for (const e of state.enemies) {
      if (e.kind !== 'vampire') continue;
      let actor = this.live.get(e.id);
      if (!actor) {
        actor = this.spawn(e.id, e.x, e.y, e.dir);
        actor.bat = e.bat;
        this.live.set(e.id, actor);
      }
      actor.prevX = actor.x;
      actor.prevY = actor.y;
      actor.x = e.x;
      actor.y = e.y;
      actor.dir = e.dir;
      actor.moving = e.moving;
      actor.chasing = e.chasing;
      actor.mistTicks = e.mistTicks;
      if (actor.bat !== e.bat) {
        actor.bat = e.bat;
        actor.age = 0;
      }
      actor.ready = !e.bat && e.powerTicks === 0;
      actor.seen = stamp;
      this.castShadow(actor, this.shadows && e.mistTicks === 0);
    }
    for (const event of events) {
      if (event.type === 'enemyDied') {
        this.onDeath(event, stamp, arena);
        continue;
      }
      if (!arena) continue;
      switch (event.type) {
        case 'vampireMisted':
          this.effects.vampireMist(arena.cellX(event.x), arena.cellZ(event.y), true);
          break;
        case 'vampireReformed':
          this.effects.vampireMist(arena.cellX(event.x), arena.cellZ(event.y), false);
          break;
        case 'batRisen':
          this.effects.batRise(arena.cellX(event.x), arena.cellZ(event.y));
          break;
        case 'playerDrained': {
          const player = state.players[event.player];
          const x = arena.cellX(event.x);
          const z = arena.cellZ(event.y);
          this.effects.drain(player ? arena.cellX(player.x) : x, player ? arena.cellZ(player.y) : z, x, z);
          break;
        }
        default:
          break;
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
    if (arena) this.effects.vampireBurst(arena.cellX(event.x), arena.cellZ(event.y), actor.bat);
    this.release(actor);
  }

  private spawn(id: number, x: number, y: number, dir: Dir): VampireActor {
    const puppet = this.pool.pop() ?? new VampirePuppet(this.kit);
    puppet.setShadows(false);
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
      chasing: false,
      mistTicks: 0,
      bat: false,
      ready: false,
      veil: 0,
      glow: 0,
      fury: 0,
      stride: 0,
      steps: this.rng.next() * TAU,
      lastX: x - (this.cols - 1) / 2,
      lastZ: y - (this.rows - 1) / 2,
      age: this.started ? 0 : POP_SECONDS,
      yaw: FACING_YAW[dir]!,
      bank: 0,
      shadow: false,
      seed: this.rng.next() * 10,
      seen: 0,
    };
  }

  private release(actor: VampireActor): void {
    this.live.delete(actor.id);
    this.scene.remove(actor.puppet.root);
    actor.puppet.root.matrixAutoUpdate = true;
    this.pool.push(actor.puppet);
  }

  /** Shows the bat and the fog of the vampires on stage for a moment, so that their shaders get compiled; returns the undo. */
  prepare(): () => void {
    const hidden: Group[] = [];
    for (const { puppet } of this.live.values()) {
      for (const group of [puppet.bat, puppet.mist]) if (!group.visible) hidden.push(group);
    }
    for (const group of hidden) group.visible = true;
    return () => {
      for (const group of hidden) group.visible = false;
    };
  }

  /** The vampires on stage (for the sandbox checks): id, world position, chase, eyes lit (0..1), mist, bat, riding. */
  probe(): {
    id: number;
    x: number;
    z: number;
    chasing: boolean;
    eyes: number;
    mist: boolean;
    opacity: number;
    bat: boolean;
    riding: boolean;
  }[] {
    return [...this.live.values()].map(({ id, puppet, chasing, glow, bat, riding }) => ({
      id,
      x: puppet.root.position.x,
      z: puppet.root.position.z,
      chasing,
      eyes: glow,
      mist: puppet.mist.visible,
      opacity: puppet.cloth.opacity,
      bat,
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
      const { root, count, bat } = actor.puppet;
      actor.age += dt;
      const turn = angleDelta(actor.yaw, FACING_YAW[actor.dir]!);
      actor.yaw += turn * (1 - Math.exp(-(actor.bat ? 8 : 10) * dt));
      actor.bank = damp(actor.bank, Math.max(-1, Math.min(1, turn)), 6, dt);
      actor.stride = damp(actor.stride, actor.moving ? 1 : 0, 8, dt);
      actor.fury = damp(actor.fury, actor.chasing ? 1 : 0, 6, dt);
      actor.veil = damp(actor.veil, actor.mistTicks > 0 ? 1 : 0, 8, dt);
      actor.glow = damp(actor.glow, actor.ready ? 1 : 0, 6, dt);
      actor.steps += Math.hypot(wx - actor.lastX, wz - actor.lastZ) * STEP_RATE;
      actor.lastX = wx;
      actor.lastZ = wz;
      root.position.set(wx, 0, wz);
      root.rotation.y = actor.yaw;
      const pop = actor.age < POP_SECONDS ? Math.max(0.001, easeOutBack(actor.age / POP_SECONDS)) : 1;
      root.scale.setScalar(pop);
      count.visible = !actor.bat;
      bat.visible = actor.bat;
      if (actor.bat) this.updateBat(actor, wx, wz, time);
      else this.updateCount(actor, wx, wz, dt, time);
    }
  }

  private updateCount(actor: VampireActor, wx: number, wz: number, dt: number, time: number): void {
    const { count, head, cape, legs, arms, halo, cloth, eyes, haloMaterial } = actor.puppet;
    const { stride, fury, seed } = actor;
    const sway = this.calm ? 0.4 : 1;

    // The mist is nearly over: the body comes back in flickers, faster and faster (steadily with reduced motion).
    let veil = actor.veil;
    if (actor.mistTicks > 0 && actor.mistTicks < FLICKER_TICKS) {
      const late = 1 - actor.mistTicks / FLICKER_TICKS;
      veil *= this.calm ? 1 - 0.5 * late : 1 - 0.75 * late * (0.5 + 0.5 * Math.sin(time * (14 + 22 * late)));
    }
    cloth.opacity = lerp(1, MIST_OPACITY, veil);
    // The fog shows through the body as well as around it.
    cloth.depthWrite = veil < 0.5;
    this.updateMist(actor, veil, wx, wz, dt, time);

    // A glide more than a walk: short steps under the cape, the head up, a lean in the chase.
    const swing = Math.sin(actor.steps) * stride * (1 - 0.6 * veil);
    count.scale.setScalar(VAMPIRE_SCALE);
    count.position.y = Math.abs(Math.cos(actor.steps)) * 0.022 * stride + veil * 0.12;
    count.rotation.set(
      (0.05 + 0.16 * fury) * stride,
      0,
      -actor.bank * 0.12 + swing * 0.03 + Math.sin(time * 1.6 + seed) * 0.012 * sway,
    );
    legs[0].rotation.x = swing * 0.55;
    legs[1].rotation.x = -swing * 0.55;
    head.rotation.set(
      -0.24 - 0.08 * fury * stride + Math.sin(time * 1.9 + seed) * 0.02,
      Math.sin(time * 0.9 + seed) * 0.28 * (1 - fury) * sway,
      Math.sin(time * 1.3 + seed * 2) * 0.03,
    );

    // Arms folded in the cape at rest, thrown up with the claws out in the chase.
    const reach = lerp(-0.22, -2.05, fury);
    const claw = Math.sin(time * 7 + seed) * 0.12 * fury * sway;
    arms[0].rotation.set(reach + swing * 0.18 * (1 - fury) + claw, 0, -lerp(0.2, 0.5, fury));
    arms[1].rotation.set(reach - swing * 0.18 * (1 - fury) - claw, 0, lerp(0.2, 0.5, fury));

    // The cape: it breathes at rest, trails behind and opens as it runs.
    const flutter = Math.sin(time * (3 + 6 * fury) + seed) * (0.03 + 0.05 * fury) * sway;
    cape.rotation.x = 0.03 + (0.1 + 0.26 * fury) * stride + flutter;
    cape.rotation.z = actor.bank * 0.14 + Math.sin(actor.steps * 0.5) * 0.04 * stride;
    cape.scale.set(1 + 0.2 * fury + 0.03 * Math.sin(time * 2.2 + seed), 1, 1 + 0.1 * fury * stride);

    // The eyes: lit for as long as it can turn into mist.
    const beat = this.calm ? 1 : 0.88 + 0.12 * Math.sin(time * 5 + seed);
    const glow = actor.glow * beat;
    eyes.color.lerpColors(EYES_DARK, EYES_LIT, glow);
    eyes.opacity = lerp(1, 0.8, veil);
    halo.visible = glow > 0.02;
    haloMaterial.color.copy(HALO).multiplyScalar(0.32 * glow);

    this.effects.blobs.add(wx, wz, 0.78 * (1 - 0.6 * veil));
  }

  /** The bank of fog: puffs going round at their own pace, and a pool of it on the floor. */
  private updateMist(actor: VampireActor, veil: number, wx: number, wz: number, dt: number, time: number): void {
    const { mist, puffs, floor, fogMaterial, coreMaterial, floorMaterial } = actor.puppet;
    mist.visible = veil > 0.02;
    if (!mist.visible) return;
    const speed = this.calm ? 0.5 : 1;
    // The fog keeps turning whatever way the count faces.
    mist.rotation.y = -actor.yaw;
    puffs.forEach((puff, i) => {
      const { r, y, size, speed: turn } = PUFFS[i]!;
      const a = actor.seed + i * 1.9 + time * turn * speed;
      const spread = 1.25 - 0.25 * veil;
      puff.position.set(
        Math.cos(a) * r * spread,
        y + Math.sin(time * 1.7 * speed + i * 2.1) * 0.05,
        Math.sin(a) * r * spread,
      );
      const s = size * (0.75 + 0.25 * veil + 0.09 * Math.sin(time * 2.3 * speed + i * 1.3));
      puff.scale.set(s, s, 1);
    });
    fogMaterial.rotation = time * 0.45 * speed + actor.seed;
    coreMaterial.rotation = -time * 0.6 * speed;
    fogMaterial.opacity = 0.72 * veil;
    coreMaterial.opacity = 0.8 * veil;
    floor.rotation.y = time * 0.7 * speed;
    floorMaterial.opacity = veil;
    // Shreds of it are left behind.
    if (veil > 0.5 && this.rng.next() < dt * (this.calm ? 4 : 9)) this.effects.mistWisp(wx, wz);
  }

  private updateBat(actor: VampireActor, wx: number, wz: number, time: number): void {
    const { bat, wings, tips, mist } = actor.puppet;
    mist.visible = false;
    const { stride, fury, seed } = actor;
    const calm = this.calm ? 0.55 : 1;
    // A quick beat, quicker in the chase; the body rises as the wings come down.
    const beat = time * (this.calm ? 9 : 15 + 6 * fury) + seed;
    const flap = Math.sin(beat);
    const lag = Math.sin(beat - 0.9);
    wings[0].rotation.z = -(0.15 + 0.75 * calm * flap);
    wings[1].rotation.z = 0.15 + 0.75 * calm * flap;
    // Both tips live in a mirrored frame: they fold by the same angle.
    for (const tip of tips) tip.rotation.z = 0.1 + 0.6 * calm * lag;
    const drift = Math.sin(time * 2.7 + seed);
    bat.scale.setScalar(BAT_SCALE);
    bat.position.set(
      Math.sin(time * 3.4 + seed) * 0.05 * calm,
      BAT_FLIGHT + drift * 0.05 * calm - flap * 0.035 * calm,
      0,
    );
    bat.rotation.set(
      0.12 + 0.2 * stride + 0.12 * fury,
      0,
      -actor.bank * 0.5 + Math.cos(time * 3.4 + seed) * 0.1 * calm,
    );
    this.effects.blobs.add(wx, wz, 0.5);
  }

  private updateRiding(actor: VampireActor, ox: number, oz: number, arena: ArenaView): void {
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
    disposeVampireModel(this.kit.model);
    this.kit.fog.dispose();
    this.kit.dot.dispose();
    this.kit.floor.dispose();
    this.kit.fur.dispose();
    this.kit.batEyes.dispose();
  }
}
