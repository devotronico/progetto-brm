/**
 * The players: one tin automaton per participant, animated from the state
 * (position, facing, shield, invulnerability, zombie spell, the ice a snowball shuts it in,
 * the slide on a slab of ice, death, the return to life of the adventure) and from visual time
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
  type BufferGeometry,
  type Scene,
} from 'three';
import { TICK_RATE } from '../../config';
import { DIR_DX, DIR_DY, type DeathCause, type Dir, type GameEvent, type GameState } from '../../sim/types';
import { angleDelta, clamp, damp, easeOutBack, lerp, smoothstep, TAU, type Rng } from '../core/math';
import type { SeatColors } from '../core/seats';
import type { Effects } from '../fx/effects';
import { DOOMED_SINK, fallDepth, type ArenaView } from '../world/arena';
import { AUTOMATON, buildAutomaton, disposeAutomaton, type AutomatonModel } from './automaton';
import { buildIceBlock } from './snowman';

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
/** An automaton shut in ice: its paint through the blue of the block, its lamps low. */
const FROZEN_SKIN = new Color(0.62, 0.86, 1.1);
const FROZEN_GLOW = new Color(0.02, 0.1, 0.17);
const FROZEN_EYES = new Color(0.35, 0.8, 1.1);
/** Seconds the block of ice takes to close, and the last ticks before it breaks, in which it shakes. */
const FREEZE_SECONDS = 0.22;
const THAW_WARNING_TICKS = 32;
/** Seconds between two sprays of ice from under the feet of an automaton that slides. */
const SPRAY_SECONDS = 0.035;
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
  /** The block of ice around it while it is frozen. */
  readonly ice: Mesh;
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
    iceGeometry: BufferGeometry,
    iceMaterial: MeshPhongMaterial,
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
    this.ice = new Mesh(iceGeometry, iceMaterial);
    this.ice.renderOrder = 23;
    this.ice.visible = false;
    this.root.add(this.rig, this.bubble, this.ice);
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

/** Seconds the hole of a mole takes to swallow an automaton. */
const SWALLOW_SECONDS = 0.6;
/** Seconds an automaton back to life takes to spring up, its key whirring. */
const RISE_SECONDS = 0.55;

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
  /** Ticks left in the ice (state), seconds since it closed, and the visual time everything in it stopped at. */
  frozen: number;
  frostAge: number;
  frostTime: number;
  /** Is it sliding on ice (state), and how much it looks like it right now (0..1). */
  sliding: boolean;
  slide: number;
  sprayIn: number;
  seed: number;
  dancing: boolean;
  danceTime: number;
  sparkIn: number;
  fallTime: number;
  fallAxisX: number;
  fallAxisZ: number;
  fallSpin: number;
  splashed: boolean;
  /** Falling into the hole of a mole, not with the floor. */
  inHole: boolean;
  /** Seconds since it came back to life; RISE_SECONDS or more when it stands as usual. */
  rise: number;
}

export class PlayersView {
  /** Reduced motion: the ice does not shake before it breaks. */
  calm = false;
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
  private readonly iceGeometry = buildIceBlock();
  private readonly iceMaterial = new MeshPhongMaterial({
    vertexColors: true,
    color: 0x8fd8ff,
    emissive: new Color(0.02, 0.1, 0.17),
    specular: 0xffffff,
    shininess: 130,
    transparent: true,
    opacity: 0.46,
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
        puppet = new Puppet(
          seat.look.slot,
          seat,
          this.bubbleGeometry,
          this.bubbleMaterial,
          this.iceGeometry,
          this.iceMaterial,
        );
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
      puppet.ice.visible = false;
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
        frozen: p.frozenTicks,
        frostAge: FREEZE_SECONDS,
        frostTime: 0,
        sliding: p.slideDir !== null,
        slide: 0,
        sprayIn: 0,
        seed: this.rng.next() * 10,
        dancing: false,
        danceTime: 0,
        sparkIn: 0,
        fallTime: 0,
        fallAxisX: 1,
        fallAxisZ: 0,
        fallSpin: 0,
        splashed: false,
        inHole: false,
        rise: RISE_SECONDS,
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
      if (actor.frozen === 0 && p.frozenTicks > 0) actor.frostAge = 0;
      actor.frozen = p.frozenTicks;
      actor.sliding = p.slideDir !== null;
      if (p.alive && actor.phase !== 'alive') this.revive(actor, arena);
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
      } else if (event.type === 'playerFrozen') {
        this.effects.freeze(arena.cellX(event.x), arena.cellZ(event.y));
      } else if (event.type === 'playerThawed') {
        this.effects.iceShatter(arena.cellX(event.x), arena.cellZ(event.y));
      } else if (event.type === 'playerSlipped') {
        this.effects.snowPuff(arena.cellX(event.cx), arena.cellZ(event.cy), 4);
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

  /** Wound up again by its key: it springs up where the key was, whatever took it and however far its fall had got. */
  private revive(actor: Actor, arena: ArenaView): void {
    const { puppet } = actor;
    actor.phase = 'alive';
    actor.prevX = actor.x;
    actor.prevY = actor.y;
    actor.speed = 0;
    actor.yaw = FACING_YAW[actor.facing]!;
    actor.squash = SQUASH_SECONDS;
    actor.ghoul = 0;
    actor.slide = 0;
    actor.stride = 0;
    actor.bubble = 0;
    actor.inHole = false;
    actor.rise = 0;
    // A fall tints it and leaves its rig turned over.
    puppet.skin.color.copy(_white);
    puppet.rig.position.set(0, 0, 0);
    puppet.rig.quaternion.identity();
    puppet.root.visible = true;
    const wx = arena.cellX(actor.x);
    const wz = arena.cellZ(actor.y);
    this.effects.landPuff(wx, wz);
    this.effects.celebrationBurst(wx, AUTOMATON.centerY, wz, actor.seat.color, actor.seat.light);
  }

  private die(actor: Actor, cause: DeathCause | null, arena: ArenaView): void {
    actor.dancing = false;
    actor.puppet.skin.emissive.setRGB(0, 0, 0);
    actor.shield = false;
    actor.puppet.bubble.visible = false;
    const wx = arena.cellX(actor.x);
    const wz = arena.cellZ(actor.y);
    // Whatever takes a frozen automaton takes the ice to pieces too.
    if (actor.puppet.ice.visible) this.effects.iceShatter(wx, wz);
    actor.puppet.ice.visible = false;
    if (cause === 'hole') {
      actor.phase = 'falling';
      actor.inHole = true;
      actor.fallTime = 0;
      actor.fallSpin = 9 * (this.rng.next() < 0.5 ? -1 : 1);
      this.effects.dirtPuff(arena.cellX(Math.round(actor.x)), arena.cellZ(Math.round(actor.y)), 7);
      return;
    }
    if (cause !== 'fall') {
      actor.phase = 'gone';
      actor.puppet.root.visible = false;
      this.effects.playerBurst(wx, wz, actor.seat.color, actor.seat.dark, actor.seat.light);
      // Finished off by the acid: the green of its spell spatters around.
      if (cause === 'acid') this.effects.puddleBurst(wx, wz, false);
      return;
    }
    actor.phase = 'falling';
    actor.inHole = false;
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

  /** How every automaton is drawn right now (for the sandbox checks): world position, visibility, shield, ice, slide. */
  probe(): {
    phase: string;
    shown: boolean;
    x: number;
    y: number;
    z: number;
    shield: boolean;
    zombie: number;
    ice: boolean;
    slide: number;
  }[] {
    return this.actors.map(({ phase, puppet, ghoul, slide }) => ({
      phase,
      shown: puppet.root.visible && puppet.rig.visible,
      x: puppet.root.position.x,
      y: puppet.rig.position.y,
      z: puppet.root.position.z,
      shield: puppet.bubble.visible,
      zombie: ghoul,
      ice: puppet.ice.visible,
      slide,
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

  private updateAlive(actor: Actor, wx: number, wz: number, dt: number, clock: number): void {
    const { puppet } = actor;
    // Shut in ice it stops as it was, down to its clockwork.
    const iced = actor.frozen > 0;
    if (!iced) actor.frostTime = clock;
    const time = iced ? actor.frostTime : clock;
    const { rig, head, eyes, feet, arms, key, spinner, bubble } = puppet;
    const dancing = actor.dancing;

    actor.slide = damp(actor.slide, actor.sliding ? 1 : 0, 16, dt);
    const slide = actor.slide;
    const targetYaw = dancing ? Math.sin(actor.danceTime * 2.6) * 0.55 : FACING_YAW[actor.facing]!;
    const turn = angleDelta(actor.yaw, targetYaw);
    actor.yaw += turn * (1 - Math.exp(-18 * dt));
    actor.stride = damp(actor.stride, actor.moving && !dancing && !actor.sliding ? 1 : 0, 14, dt);
    if (!actor.sliding) actor.walk += actor.speed * dt * STRIDE_RATE;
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

    if (iced) {
      puppet.skin.color.multiply(FROZEN_SKIN);
      puppet.skin.emissive.add(FROZEN_GLOW);
      puppet.glow.color.copy(FROZEN_EYES);
    }
    this.updateIce(actor, dt, clock);

    // Sliding on ice: feet together, leaning back, arms flung out for balance.
    lean -= 0.3 * slide;
    const wobble = Math.sin(time * 19 + actor.seed) * slide;
    if (actor.sliding) {
      actor.sprayIn -= dt;
      if (actor.sprayIn <= 0) {
        actor.sprayIn = SPRAY_SECONDS;
        this.effects.iceSpray(wx, wz, DIR_DX[actor.facing]!, DIR_DY[actor.facing]!);
      }
    }

    puppet.root.position.set(wx, 0, wz);
    puppet.root.rotation.y = actor.yaw;
    rig.position.y = hop;
    rig.rotation.set(lean, 0, step * 0.055 * stride + Math.sin(time * 2.1 + actor.seed) * 0.09 * ghoul + wobble * 0.07);
    actor.rise = Math.min(RISE_SECONDS, actor.rise + dt);
    const risen = actor.rise / RISE_SECONDS;
    const grown = risen < 1 ? Math.max(0.05, easeOutBack(risen)) : 1;
    rig.scale.set(grown * (1 + 0.2 * q), grown * (1 - 0.3 * q), grown * (1 + 0.2 * q));

    feet[0].position.z = step * 0.1 * stride;
    feet[0].position.y = Math.max(0, lift) * 0.055 * stride;
    feet[1].position.z = -step * 0.1 * stride;
    feet[1].position.y = Math.max(0, -lift) * 0.055 * stride;
    const wave = dancing ? Math.sin(actor.danceTime * 10.8) * 0.35 : 0;
    const reach = -1.45 * ghoul;
    const swing = 0.75 * stride * (1 - 0.8 * ghoul);
    const balance = 1.75 * slide;
    arms[0].rotation.set(reach - step * swing, 0, -raise * (2.5 + wave) - balance - wobble * 0.4);
    arms[1].rotation.set(reach + step * swing, 0, raise * (2.5 - wave) + balance - wobble * 0.4);

    // The head is tipped back a little so that the face shows from the high camera.
    head.rotation.set(
      -0.2 + Math.sin(time * 1.7 + actor.seed) * 0.025 - 0.12 * raise,
      clamp(turn * 0.35, -0.5, 0.5),
      Math.sin(time * 1.3 + actor.seed * 3) * 0.035 * (1 - stride) + step * 0.045 * stride,
    );
    if (!iced) {
      key.rotation.z += dt * (1.1 + 13 * stride + (dancing ? 16 : 0) + 30 * (1 - risen));
      if (spinner) spinner.rotation.y += dt * (5 + 24 * stride + (dancing ? 26 : 0));
      actor.blinkIn -= dt;
    }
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
    // In full view while it springs up: the blinking comes after.
    rig.visible = actor.invuln === 0 || risen < 1 || ((actor.invuln >> 2) & 1) === 0;
    this.effects.blobs.add(wx, wz, 0.74 - hop * 0.8);
  }

  /** The block of ice: it snaps shut, and shakes as it is about to break. */
  private updateIce(actor: Actor, dt: number, time: number): void {
    const { ice } = actor.puppet;
    actor.frostAge += dt;
    ice.visible = actor.frozen > 0;
    if (!ice.visible) return;
    const late = actor.frozen < THAW_WARNING_TICKS ? 1 - actor.frozen / THAW_WARNING_TICKS : 0;
    const close = easeOutBack(Math.min(1, actor.frostAge / FREEZE_SECONDS));
    const s = 0.6 + 0.4 * close;
    ice.scale.set(s, s * (1 + 0.02 * late), s);
    const shake = this.calm ? 0 : late * 0.022;
    ice.position.set(Math.sin(time * 61 + actor.seed) * shake, 0, Math.cos(time * 53 + actor.seed) * shake);
    ice.rotation.z = Math.sin(time * 47 + actor.seed) * shake * 0.8;
  }

  private updateFalling(actor: Actor, wx: number, wz: number, dt: number, time: number, arena: ArenaView): void {
    const { puppet } = actor;
    const { rig, arms, eyes } = puppet;
    actor.fallTime += dt;
    const t = actor.fallTime;
    if (actor.inHole) {
      this.updateSwallowed(actor, wx, wz, t, time, arena);
      return;
    }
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

  /** Into the hole of a mole: it slips to the middle, turns on itself with its arms up and is gone down the pit. */
  private updateSwallowed(actor: Actor, wx: number, wz: number, t: number, time: number, arena: ArenaView): void {
    const { root, rig, arms, eyes } = actor.puppet;
    if (t >= SWALLOW_SECONDS) {
      actor.phase = 'gone';
      root.visible = false;
      return;
    }
    const k = t / SWALLOW_SECONDS;
    const slip = clamp(t / 0.12, 0, 1);
    root.position.set(
      lerp(wx, arena.cellX(Math.round(actor.x)), slip),
      0,
      lerp(wz, arena.cellZ(Math.round(actor.y)), slip),
    );
    root.rotation.y = actor.yaw + actor.fallSpin * k * k;
    rig.visible = true;
    eyes.scale.y = 1.25;
    const flail = Math.sin(time * 30 + actor.seed) * 0.35;
    arms[0].rotation.set(0, 0, -2.7 - flail);
    arms[1].rotation.set(0, 0, 2.7 - flail);
    // The floor and the dark of the pit hide whatever is below them.
    const s = 1 - 0.42 * slip;
    rig.position.set(0, -1.15 * k * k, 0);
    rig.rotation.set(0, 0, Math.sin(time * 24 + actor.seed) * 0.12);
    rig.scale.setScalar(s);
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
    this.iceGeometry.dispose();
    this.iceMaterial.dispose();
  }
}
