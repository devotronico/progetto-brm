/**
 * The players: one tin automaton per participant, animated from the state
 * (position, facing, shield, invulnerability, zombie spell, death) and from visual time
 * (walk cycle, idle bob, blinking, squash, tumbling, the victory dance).
 */
import {
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Scene,
} from 'three';
import { TICK_RATE } from '../../config';
import type { DeathCause, Dir, GameEvent, GameState } from '../../sim/types';
import { angleDelta, clamp, damp, easeOutBack, lerp, smoothstep, TAU, type Rng } from '../core/math';
import type { SeatColors } from '../core/seats';
import type { Effects } from '../fx/effects';
import { DOOMED_SINK, fallDepth, type ArenaView } from '../world/arena';
import { AUTOMATON, buildAutomaton, disposeAutomaton, type AutomatonModel } from './automaton';

/** Heading of each sim direction (Up, Right, Down, Left): the model faces +Z at rest. */
const FACING_YAW: readonly number[] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
/** Walk cycles per tile walked. */
const STRIDE_RATE = TAU / 0.62;
const SQUASH_SECONDS = 0.45;
const BUBBLE_RADIUS = 0.6;

const BUBBLE_VERTEX = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
varying float vHeight;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  vHeight = position.y;
  gl_Position = projectionMatrix * mv;
}
`;

const BUBBLE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
varying vec3 vNormal;
varying vec3 vView;
varying float vHeight;
void main() {
  float facing = max(dot(normalize(vNormal), normalize(vView)), 0.0);
  float rim = pow(1.0 - facing, 2.4);
  float band = 0.5 + 0.5 * sin(vHeight * 16.0 - uTime * 3.2);
  float glint = smoothstep(0.92, 0.99, dot(normalize(vNormal), normalize(vec3(-0.45, 0.75, 0.5))));
  float alpha = 0.13 + rim * 0.72 + band * 0.05 + glint * 0.6;
  vec3 col = mix(uColor, vec3(1.0), rim * 0.45 + glint) * 1.25;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const _white = new Color(1, 1, 1);
/** A zombie automaton: sickly green tin and red lamps for eyes. */
const ZOMBIE_SKIN = new Color(0.5, 0.95, 0.38);
const ZOMBIE_GLOW = new Color(0.16, 0.36, 0.04);
const _black = new Color(0, 0, 0);
const ZOMBIE_EYES = new Color(2.2, 0.25, 0.15);
/** Ticks before the acid finishes a zombie automaton off from which it flickers back to itself, faster over the last second. */
const DOOM_WARNING_TICKS = 180;
const _axis = new Vector3();
const _quat = new Quaternion();

class Puppet {
  readonly root = new Group();
  readonly rig = new Group();
  readonly body: Mesh;
  readonly head: Mesh;
  readonly eyes: Mesh;
  readonly feet: [Mesh, Mesh];
  readonly arms: [Mesh, Mesh];
  readonly key: Mesh;
  readonly spinner: Mesh | null;
  readonly bubble: Mesh;
  readonly skin = new MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x4a4a5c });
  readonly glow: MeshBasicMaterial;
  /** The colour of the eye lamps when the automaton is itself. */
  readonly glowColor: Color;
  private readonly model: AutomatonModel;
  private readonly solid: Mesh[];

  constructor(
    readonly slot: number,
    seat: SeatColors,
    bubbleGeometry: SphereGeometry,
    bubbleMaterial: ShaderMaterial,
  ) {
    const model = buildAutomaton(seat.look);
    this.model = model;
    // Eyes are brighter than white so that they bloom and read as little lamps.
    this.glowColor = new Color(seat.look.light).lerp(_white, 0.55).multiplyScalar(1.7);
    this.glow = new MeshBasicMaterial({ color: this.glowColor.clone() });

    this.body = new Mesh(model.body, this.skin);
    this.body.position.y = AUTOMATON.hipY;
    this.head = new Mesh(model.head, this.skin);
    this.head.position.y = AUTOMATON.neckY;
    this.eyes = new Mesh(model.eyes, this.glow);
    this.eyes.position.set(0, AUTOMATON.eyesY, AUTOMATON.eyesZ);
    this.key = new Mesh(model.key, this.skin);
    this.key.position.set(0, AUTOMATON.keyY, AUTOMATON.keyZ);
    const foot = (side: number): Mesh => {
      const mesh = new Mesh(model.foot, this.skin);
      mesh.position.x = side * AUTOMATON.footX;
      return mesh;
    };
    const arm = (side: number): Mesh => {
      const mesh = new Mesh(model.arm, this.skin);
      mesh.position.set(side * AUTOMATON.shoulderX, AUTOMATON.shoulderY, 0);
      return mesh;
    };
    this.feet = [foot(-1), foot(1)];
    this.arms = [arm(-1), arm(1)];
    this.spinner = model.spinner ? new Mesh(model.spinner, this.skin) : null;
    if (this.spinner) {
      this.spinner.position.y = AUTOMATON.spinnerY;
      this.head.add(this.spinner);
    }
    this.head.add(this.eyes);
    this.body.add(this.head, this.key, this.arms[0], this.arms[1]);
    this.rig.add(this.body, this.feet[0], this.feet[1]);

    this.bubble = new Mesh(bubbleGeometry, bubbleMaterial);
    this.bubble.position.y = AUTOMATON.centerY;
    this.bubble.renderOrder = 24;
    this.bubble.visible = false;
    this.root.add(this.rig, this.bubble);
    this.root.visible = false;

    this.solid = [this.body, this.head, this.key, this.feet[0], this.feet[1], this.arms[0], this.arms[1]];
    if (this.spinner) this.solid.push(this.spinner);
    for (const mesh of this.solid) mesh.receiveShadow = true;
  }

  setShadows(enabled: boolean): void {
    for (const mesh of this.solid) mesh.castShadow = enabled;
  }

  dispose(): void {
    disposeAutomaton(this.model);
    this.skin.dispose();
    this.glow.dispose();
  }
}

type Phase = 'alive' | 'falling' | 'gone';

interface Actor {
  puppet: Puppet;
  seat: SeatColors;
  phase: Phase;
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  facing: Dir;
  moving: boolean;
  /** Tiles per second during the latest tick. */
  speed: number;
  yaw: number;
  walk: number;
  stride: number;
  /** Seconds since the last charge was laid. */
  squash: number;
  blinkIn: number;
  blink: number;
  shield: boolean;
  bubble: number;
  invuln: number;
  /** Ticks left as a zombie (state), and how much of one it looks right now (0..1). */
  zombie: number;
  ghoul: number;
  dripIn: number;
  seed: number;
  dancing: boolean;
  danceTime: number;
  sparkIn: number;
  fallTime: number;
  fallAxisX: number;
  fallAxisZ: number;
  fallSpin: number;
  splashed: boolean;
}

export class PlayersView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly puppets: (Puppet | undefined)[] = [];
  private readonly actors: Actor[] = [];
  private readonly bubbleGeometry = new SphereGeometry(BUBBLE_RADIUS, 24, 16);
  private readonly bubbleMaterial = new ShaderMaterial({
    vertexShader: BUBBLE_VERTEX,
    fragmentShader: BUBBLE_FRAGMENT,
    uniforms: { uTime: { value: 0 }, uColor: { value: new Color(0x8fe9ff) } },
    transparent: true,
    depthWrite: false,
  });
  private readonly haze = new Color();
  private shadows = false;
  private cols = 1;
  private rows = 1;

  constructor(scene: Scene, effects: Effects, rng: Rng) {
    this.scene = scene;
    this.effects = effects;
    this.rng = rng;
  }

  setShadows(enabled: boolean): void {
    this.shadows = enabled;
    for (const puppet of this.puppets) puppet?.setShadows(enabled);
  }

  /** Builds the cast of a round; any state works, players that are already dead simply do not appear. */
  startRound(state: GameState, seats: readonly SeatColors[], haze: Color): void {
    this.cols = state.cols;
    this.rows = state.rows;
    this.haze.copy(haze);
    this.actors.length = 0;
    for (const puppet of this.puppets) {
      if (puppet) puppet.root.visible = false;
    }
    for (const p of state.players) {
      const seat = seats[p.index]!;
      let puppet = this.puppets[p.index];
      if (!puppet || puppet.slot !== seat.look.slot) {
        if (puppet) {
          this.scene.remove(puppet.root);
          puppet.dispose();
        }
        puppet = new Puppet(seat.look.slot, seat, this.bubbleGeometry, this.bubbleMaterial);
        puppet.setShadows(this.shadows);
        this.puppets[p.index] = puppet;
        this.scene.add(puppet.root);
      }
      puppet.skin.color.copy(_white);
      puppet.glow.color.copy(puppet.glowColor);
      puppet.skin.emissive.setRGB(0, 0, 0);
      puppet.rig.position.set(0, 0, 0);
      puppet.rig.quaternion.identity();
      puppet.rig.scale.setScalar(1);
      puppet.root.visible = p.alive;
      puppet.bubble.visible = false;
      this.actors.push({
        puppet,
        seat,
        phase: p.alive ? 'alive' : 'gone',
        prevX: p.x,
        prevY: p.y,
        x: p.x,
        y: p.y,
        facing: p.facing,
        moving: false,
        speed: 0,
        yaw: FACING_YAW[p.facing]!,
        walk: this.rng.next() * TAU,
        stride: 0,
        squash: SQUASH_SECONDS,
        blinkIn: 0.6 + this.rng.next() * 2.5,
        blink: 0,
        shield: p.shield,
        bubble: p.shield ? 1 : 0,
        invuln: p.invulnTicks,
        zombie: p.zombieTicks,
        ghoul: p.zombieTicks > 0 ? 1 : 0,
        dripIn: 0,
        seed: this.rng.next() * 10,
        dancing: false,
        danceTime: 0,
        sparkIn: 0,
        fallTime: 0,
        fallAxisX: 1,
        fallAxisZ: 0,
        fallSpin: 0,
        splashed: false,
      });
    }
  }

  sync(state: GameState, events: readonly GameEvent[], arena: ArenaView): void {
    for (const p of state.players) {
      const actor = this.actors[p.index];
      if (!actor) continue;
      actor.prevX = actor.x;
      actor.prevY = actor.y;
      actor.x = p.x;
      actor.y = p.y;
      actor.facing = p.facing;
      actor.moving = p.moving;
      actor.speed = Math.min(7, Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) * TICK_RATE);
      actor.invuln = p.invulnTicks;
      actor.zombie = p.zombieTicks;
      if (actor.phase === 'alive') {
        if (actor.shield && !p.shield && p.alive) {
          actor.bubble = 0;
          this.effects.shieldPop(arena.cellX(p.x), AUTOMATON.centerY, arena.cellZ(p.y), actor.seat.light);
        }
        actor.shield = p.shield;
        if (!p.alive) this.die(actor, p.deathCause, arena);
      }
    }
    for (const event of events) {
      if (event.type === 'bombPlaced') {
        const actor = this.actors[event.owner];
        if (actor) actor.squash = 0;
      } else if (event.type === 'playerZombified') {
        this.effects.puddleBurst(arena.cellX(event.cx), arena.cellZ(event.cy), false);
      } else if (event.type === 'playerTeleported') {
        const actor = this.actors[event.player];
        if (actor) {
          // Out of the portal, onto its landing cell: no frames in between.
          actor.prevX = actor.x;
          actor.prevY = actor.y;
          actor.speed = 0;
        }
        this.effects.warp(arena.cellX(event.fromX), arena.cellZ(event.fromY), false);
        this.effects.warp(arena.cellX(event.cx), arena.cellZ(event.cy), true);
      } else if (event.type === 'playerCured') {
        const actor = this.actors[event.player];
        if (actor && actor.phase === 'alive') {
          this.effects.shieldPop(arena.cellX(actor.x), AUTOMATON.centerY, arena.cellZ(actor.y), actor.seat.light);
        }
      }
    }
  }

  private die(actor: Actor, cause: DeathCause | null, arena: ArenaView): void {
    actor.dancing = false;
    actor.puppet.skin.emissive.setRGB(0, 0, 0);
    actor.shield = false;
    actor.puppet.bubble.visible = false;
    const wx = arena.cellX(actor.x);
    const wz = arena.cellZ(actor.y);
    if (cause !== 'fall') {
      actor.phase = 'gone';
      actor.puppet.root.visible = false;
      this.effects.playerBurst(wx, wz, actor.seat.color, actor.seat.dark, actor.seat.light);
      // Finished off by the acid: the green of its spell spatters around.
      if (cause === 'acid') this.effects.puddleBurst(wx, wz, false);
      return;
    }
    actor.phase = 'falling';
    actor.prevX = actor.x;
    actor.prevY = actor.y;
    // The automaton keeps its footing until the wave of the collapse reaches its slab.
    actor.fallTime = -Math.max(0, arena.collapseDelay(Math.round(actor.x), Math.round(actor.y)));
    const angle = this.rng.next() * TAU;
    actor.fallAxisX = Math.cos(angle);
    actor.fallAxisZ = Math.sin(angle);
    actor.fallSpin = (2.2 + this.rng.next() * 2.4) * (this.rng.next() < 0.5 ? -1 : 1);
    actor.splashed = false;
  }

  /** Starts the victory dance of a player; returns false when that player cannot dance (dead or unknown). */
  celebrate(winner: number): boolean {
    const actor = this.actors[winner];
    if (!actor || actor.phase !== 'alive') return false;
    actor.dancing = true;
    actor.danceTime = 0;
    actor.sparkIn = 0.25;
    return true;
  }

  /** World position of a player (interpolated), for the camera and the name tags. False when it is not on stage. */
  positionOf(index: number, alpha: number, out: Vector3): boolean {
    const actor = this.actors[index];
    if (!actor || actor.phase !== 'alive') return false;
    out.set(
      lerp(actor.prevX, actor.x, alpha) - (this.cols - 1) / 2,
      actor.puppet.rig.position.y,
      lerp(actor.prevY, actor.y, alpha) - (this.rows - 1) / 2,
    );
    return true;
  }

  /** How every automaton is drawn right now (for the sandbox checks): world position, visibility, shield. */
  probe(): { phase: string; shown: boolean; x: number; y: number; z: number; shield: boolean; zombie: number }[] {
    return this.actors.map(({ phase, puppet, ghoul }) => ({
      phase,
      shown: puppet.root.visible && puppet.rig.visible,
      x: puppet.root.position.x,
      y: puppet.rig.position.y,
      z: puppet.root.position.z,
      shield: puppet.bubble.visible,
      zombie: ghoul,
    }));
  }

  update(alpha: number, dt: number, time: number, arena: ArenaView): void {
    this.bubbleMaterial.uniforms.uTime!.value = time;
    for (const actor of this.actors) {
      if (actor.phase === 'gone') continue;
      const wx = lerp(actor.prevX, actor.x, alpha) - (this.cols - 1) / 2;
      const wz = lerp(actor.prevY, actor.y, alpha) - (this.rows - 1) / 2;
      if (actor.phase === 'falling') this.updateFalling(actor, wx, wz, dt, time, arena);
      else this.updateAlive(actor, wx, wz, dt, time);
    }
  }

  private updateAlive(actor: Actor, wx: number, wz: number, dt: number, time: number): void {
    const { puppet } = actor;
    const { rig, head, eyes, feet, arms, key, spinner, bubble } = puppet;
    const dancing = actor.dancing;

    const targetYaw = dancing ? Math.sin(actor.danceTime * 2.6) * 0.55 : FACING_YAW[actor.facing]!;
    const turn = angleDelta(actor.yaw, targetYaw);
    actor.yaw += turn * (1 - Math.exp(-18 * dt));
    actor.stride = damp(actor.stride, actor.moving && !dancing ? 1 : 0, 14, dt);
    actor.walk += actor.speed * dt * STRIDE_RATE;
    actor.squash += dt;
    const stride = actor.stride;
    const step = Math.sin(actor.walk);
    const lift = Math.cos(actor.walk);

    // Laying a charge: a quick squash that springs back.
    const q = actor.squash < SQUASH_SECONDS ? Math.exp(-actor.squash * 9) * Math.cos(actor.squash * 21) : 0;
    let hop = Math.abs(step) * 0.03 * stride + Math.sin(time * 2.3 + actor.seed) * 0.012 * (1 - stride);
    let lean = 0.15 * stride;
    let raise = 0;
    if (dancing) {
      actor.danceTime += dt;
      const beat = actor.danceTime * 5.4;
      hop = Math.abs(Math.sin(beat)) * 0.24;
      lean = -0.08;
      raise = smoothstep(0, 0.35, actor.danceTime);
      actor.sparkIn -= dt;
      if (actor.sparkIn <= 0) {
        actor.sparkIn = 0.42 + this.rng.next() * 0.3;
        this.effects.celebrationBurst(wx, AUTOMATON.headTop + 0.2, wz, actor.seat.color, actor.seat.light);
      }
    }

    // Turned zombie by acid: green tin, red eyes, arms held out; it flickers as the acid is about to finish it off.
    const beat = actor.zombie < TICK_RATE ? 2 : 3;
    const spell =
      actor.zombie === 0 ? 0 : actor.zombie < DOOM_WARNING_TICKS && ((actor.zombie >> beat) & 1) === 1 ? 0.3 : 1;
    actor.ghoul = damp(actor.ghoul, spell, 10, dt);
    const ghoul = actor.ghoul;
    puppet.skin.color.copy(_white).lerp(ZOMBIE_SKIN, ghoul);
    puppet.skin.emissive.copy(_black).lerp(ZOMBIE_GLOW, ghoul);
    puppet.glow.color.copy(puppet.glowColor).lerp(ZOMBIE_EYES, ghoul);
    lean += 0.18 * ghoul;
    if (ghoul > 0.5) {
      actor.dripIn -= dt;
      if (actor.dripIn <= 0) {
        actor.dripIn = 0.25 + this.rng.next() * 0.35;
        this.effects.acidBubble(wx, wz);
      }
    }

    puppet.root.position.set(wx, 0, wz);
    puppet.root.rotation.y = actor.yaw;
    rig.position.y = hop;
    rig.rotation.set(lean, 0, step * 0.055 * stride + Math.sin(time * 2.1 + actor.seed) * 0.09 * ghoul);
    rig.scale.set(1 + 0.2 * q, 1 - 0.3 * q, 1 + 0.2 * q);

    feet[0].position.z = step * 0.1 * stride;
    feet[0].position.y = Math.max(0, lift) * 0.055 * stride;
    feet[1].position.z = -step * 0.1 * stride;
    feet[1].position.y = Math.max(0, -lift) * 0.055 * stride;
    const wave = dancing ? Math.sin(actor.danceTime * 10.8) * 0.35 : 0;
    const reach = -1.45 * ghoul;
    const swing = 0.75 * stride * (1 - 0.8 * ghoul);
    arms[0].rotation.set(reach - step * swing, 0, -raise * (2.5 + wave));
    arms[1].rotation.set(reach + step * swing, 0, raise * (2.5 - wave));

    // The head is tipped back a little so that the face shows from the high camera.
    head.rotation.set(
      -0.2 + Math.sin(time * 1.7 + actor.seed) * 0.025 - 0.12 * raise,
      clamp(turn * 0.35, -0.5, 0.5),
      Math.sin(time * 1.3 + actor.seed * 3) * 0.035 * (1 - stride) + step * 0.045 * stride,
    );
    key.rotation.z += dt * (1.1 + 13 * stride + (dancing ? 16 : 0));
    if (spinner) spinner.rotation.y += dt * (5 + 24 * stride + (dancing ? 26 : 0));

    actor.blinkIn -= dt;
    if (actor.blinkIn <= 0) {
      actor.blinkIn = 1.6 + this.rng.next() * 3.2;
      actor.blink = 0.13;
    }
    actor.blink = Math.max(0, actor.blink - dt);
    eyes.scale.y = dancing ? 0.55 : actor.blink > 0 ? 0.12 : 1;
    eyes.position.x = clamp(turn * 0.06, -0.035, 0.035);

    actor.bubble = damp(actor.bubble, actor.shield ? 1 : 0, 9, dt);
    bubble.visible = actor.shield && actor.bubble > 0.02;
    if (bubble.visible) {
      const s = easeOutBack(Math.min(1, actor.bubble * 1.02)) * (1 + Math.sin(time * 3.1 + actor.seed) * 0.025);
      bubble.scale.setScalar(s);
    }

    // Invulnerability after a broken shield: the automaton flickers.
    rig.visible = actor.invuln === 0 || ((actor.invuln >> 2) & 1) === 0;
    this.effects.blobs.add(wx, wz, 0.74 - hop * 0.8);
  }

  private updateFalling(actor: Actor, wx: number, wz: number, dt: number, time: number, arena: ArenaView): void {
    const { puppet } = actor;
    const { rig, arms, eyes } = puppet;
    actor.fallTime += dt;
    const t = actor.fallTime;
    puppet.root.position.set(wx, 0, wz);
    puppet.root.rotation.y = actor.yaw;
    rig.visible = true;
    eyes.scale.y = 1.25;
    // Arms up: it has noticed.
    const flail = Math.sin(time * 26 + actor.seed) * 0.4;
    arms[0].rotation.set(0, 0, -2.6 - flail);
    arms[1].rotation.set(0, 0, 2.6 - flail);
    if (t <= 0) {
      // On its sinking slab, waiting for the wave of the collapse.
      rig.position.set(Math.sin(time * 47 + actor.seed) * 0.02, -DOOMED_SINK, 0);
      rig.rotation.set(0, 0, Math.sin(time * 31 + actor.seed) * 0.08);
      this.effects.blobs.add(wx, wz, 0.74);
      return;
    }
    const y = -DOOMED_SINK - fallDepth(t);
    if (!actor.splashed && y < arena.waterLevel) {
      actor.splashed = true;
      this.effects.splash(wx, arena.waterLevel, wz);
    }
    if (y < arena.fallEnd) {
      actor.phase = 'gone';
      puppet.root.visible = false;
      return;
    }
    const fade = y < arena.waterLevel ? 1 : smoothstep(-2, arena.fallEnd, y);
    const s = y < arena.waterLevel ? clamp(1 - (arena.waterLevel - y) / 1.2, 0, 1) : 1 - 0.5 * fade;
    // Tumble around the middle of the body.
    _quat.setFromAxisAngle(_axis.set(actor.fallAxisX, 0, actor.fallAxisZ), actor.fallSpin * t);
    rig.quaternion.copy(_quat);
    _axis.set(0, AUTOMATON.centerY, 0).applyQuaternion(_quat);
    rig.position.set(-_axis.x * s, y + AUTOMATON.centerY - _axis.y * s, -_axis.z * s);
    rig.scale.setScalar(s);
    puppet.skin.color.copy(_white).lerp(this.haze, fade * 0.85);
  }

  dispose(): void {
    for (const puppet of this.puppets) {
      if (!puppet) continue;
      this.scene.remove(puppet.root);
      puppet.dispose();
    }
    this.puppets.length = 0;
    this.actors.length = 0;
    this.bubbleGeometry.dispose();
    this.bubbleMaterial.dispose();
  }
}
