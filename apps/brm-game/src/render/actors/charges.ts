/**
 * The charges ("mortaretti"): a short fat paper drum in the owner's colour with
 * a cream band and a curly fuse. It pulses faster and faster, flashes white when
 * it is about to go, leans and spins while it slides after a kick, and wears a
 * ring of steel spikes when it pierces crates. Pulcinella's firecracker is a
 * tall red paper cylinder with gold bands and a long green fuse that burns down
 * as its time runs out, fizzing gold; it goes off with a crown of stars and
 * confetti on top of its blast. A robot's mine is no drum: it is drawn with the
 * robots (robots.ts).
 */
import {
  Color,
  Curve,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Object3D,
  type Scene,
} from 'three';
import { SIM, TICK_RATE } from '../../config';
import { DIR_DX, DIR_DY, type GameEvent, type GameState } from '../../sim/types';
import { clamp01, damp, lerp, TAU, type Rng } from '../core/math';
import { cyl, drumProfile, lathe, mergeParts, part, rbox, torus, xf } from '../core/model';
import { MACHINE_SEAT, type SeatColors } from '../core/seats';
import type { Effects } from '../fx/effects';
import type { ArenaView } from '../world/arena';

const DRUM_RADIUS = 0.27;
const DRUM_HEIGHT = 0.36;
const FUSE_HEIGHT = 0.23;
const FUSE_REACH = 0.07;
const CREAM = 0xfff3dc;
const STEEL = 0xc5cfdf;
const STEEL_DARK = 0x7e889c;
const FUSE = 0x4a3a34;
/** The charge blinks white during its last ticks. */
const FLASH_TICKS = 42;
const POP_SECONDS = 0.22;
const BOUNCE_SECONDS = 0.35;

/** Pulcinella's firecracker: a tall paper cylinder, its long fuse in segments that burn away from the tip. */
const FIRECRACKER_RADIUS = 0.2;
const FIRECRACKER_HEIGHT = 0.5;
const FIRECRACKER_RED = 0xd8262c;
const FIRECRACKER_GOLD = 0xf2c14e;
const FIRECRACKER_FUSE = 0x4f6a34;
const FUSE_SEGMENTS = 24;
const FUSE_RADIAL = 6;
/** Share of the fuse that has burnt away when the firecracker goes off. */
const FUSE_BURN = 0.88;
/** Sparks per second from a firecracker's fuse, at first and at the end, and one in so many is a wisp of smoke. */
const FIZZ_RATE = 34;
const FIZZ_RATE_END = 70;
const FIZZ_SMOKE_EVERY = 9;

/** A pig-tail: the fuse leaves the middle of the lid and winds upwards. */
class FuseCurve extends Curve<Vector3> {
  constructor() {
    super();
  }

  override getPoint(t: number, target = new Vector3()): Vector3 {
    const angle = t * TAU * 1.25;
    const radius = FUSE_REACH * Math.min(1, t * 2.5);
    return target.set(
      Math.sin(angle) * radius,
      DRUM_HEIGHT + FUSE_HEIGHT * t,
      (1 - Math.cos(angle)) * radius * 0.5 + radius * 0.5 * t,
    );
  }
}

const FUSE_TIP = new FuseCurve().getPoint(1);

/** The firecracker's fuse: out of the middle of its cap, up in a lazy S and leaning out over the front. */
class LongFuseCurve extends Curve<Vector3> {
  constructor() {
    super();
  }

  override getPoint(t: number, target = new Vector3()): Vector3 {
    return target.set(
      Math.sin(t * Math.PI * 1.4) * 0.07,
      FIRECRACKER_HEIGHT + 0.05 + 0.34 * t - 0.06 * t * t,
      0.16 * t ** 1.6,
    );
  }
}

const LONG_FUSE = new LongFuseCurve();

function buildDrum(seat: SeatColors): BufferGeometry {
  const dark = new Color(seat.look.dark);
  return mergeParts([
    part(lathe(drumProfile(DRUM_RADIUS, DRUM_HEIGHT, 0.07, 0.012), 20), seat.look.color),
    part(cyl(DRUM_RADIUS + 0.012, DRUM_RADIUS + 0.012, 0.11, 20, true), CREAM, xf(0, DRUM_HEIGHT / 2, 0)),
    part(torus(DRUM_RADIUS - 0.035, 0.03, 6, 20), dark, xf(0, DRUM_HEIGHT - 0.03, 0, Math.PI / 2, 0, 0)),
    part(torus(DRUM_RADIUS - 0.035, 0.03, 6, 20), dark, xf(0, 0.03, 0, Math.PI / 2, 0, 0)),
    part(cyl(0.055, 0.07, 0.035, 10), CREAM, xf(0, DRUM_HEIGHT + 0.012, 0)),
    part(new TubeGeometry(new FuseCurve(), 18, 0.02, 6, false), FUSE),
  ]);
}

/**
 * Pulcinella's firecracker without its fuse: red paper with gold bands top and
 * bottom, a cream label with a gold star around the middle, a crimped gold cap.
 */
function buildFirecracker(): BufferGeometry {
  const r = FIRECRACKER_RADIUS;
  const h = FIRECRACKER_HEIGHT;
  const parts = [
    part(lathe(drumProfile(r, h, 0.035, 0.008), 20), FIRECRACKER_RED),
    part(cyl(r + 0.012, r + 0.012, 0.05, 20, true), FIRECRACKER_GOLD, xf(0, 0.065, 0)),
    part(cyl(r + 0.012, r + 0.012, 0.05, 20, true), FIRECRACKER_GOLD, xf(0, h - 0.065, 0)),
    part(cyl(r + 0.01, r + 0.01, 0.12, 20, true), CREAM, xf(0, h / 2, 0)),
    part(cyl(r + 0.014, r + 0.014, 0.014, 20, true), FIRECRACKER_GOLD, xf(0, h / 2 + 0.06, 0)),
    part(cyl(r + 0.014, r + 0.014, 0.014, 20, true), FIRECRACKER_GOLD, xf(0, h / 2 - 0.06, 0)),
    part(cyl(0.07, r - 0.01, 0.06, 20), FIRECRACKER_GOLD, xf(0, h + 0.02, 0)),
    part(cyl(0.03, 0.04, 0.035, 10), 0x3a2a24, xf(0, h + 0.06, 0)),
  ];
  // A gold star on the label, front and back (it turns as it slides), and a bow of gold cord.
  for (const side of [1, -1]) {
    parts.push(part(cyl(0.05, 0.05, 0.012, 5), FIRECRACKER_GOLD, xf(0, h / 2, side * (r + 0.014), Math.PI / 2, 0, 0)));
  }
  parts.push(part(rbox(0.06, 0.03, 0.03, 0.01), FIRECRACKER_GOLD, xf(r - 0.02, h - 0.065, 0.1, 0, 0.5, 0.4)));
  return mergeParts(parts);
}

/** The firecracker's fuse, segment after segment from the cap to the tip (each pooled firecracker burns its own copy). */
function buildLongFuse(): BufferGeometry {
  return part(new TubeGeometry(LONG_FUSE, FUSE_SEGMENTS, 0.017, FUSE_RADIAL, false), FIRECRACKER_FUSE);
}

/** Ring of spikes and a steel hoop: the mark of a charge that pierces crates. */
function buildSpikes(): BufferGeometry {
  const parts = [
    part(cyl(DRUM_RADIUS + 0.03, DRUM_RADIUS + 0.03, 0.075, 20, true), STEEL_DARK, xf(0, DRUM_HEIGHT / 2, 0)),
  ];
  const count = 8;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    const r = DRUM_RADIUS + 0.1;
    parts.push(
      part(cyl(0, 0.055, 0.17, 6), STEEL, xf(Math.cos(a) * r, DRUM_HEIGHT / 2, Math.sin(a) * r, 0, -a, -Math.PI / 2)),
    );
  }
  return mergeParts(parts);
}

class ChargeView {
  readonly root = new Group();
  readonly tilt = new Group();
  readonly drum: Mesh<BufferGeometry, MeshPhongMaterial>;
  readonly spikes: Mesh;
  readonly ember: Mesh;
  /** The fuse of a firecracker (its own geometry, burnt down with the draw range); null until it is one. */
  fuseMesh: Mesh<BufferGeometry, MeshPhongMaterial> | null = null;
  /** Pulcinella's firecracker rather than a seat's charge? */
  firecracker = false;
  /** Where the fuse burns, in the space of `tilt`. */
  readonly tip = new Vector3().copy(FUSE_TIP);
  /** Share of the fuse still there (firecracker). */
  fuseLeft = 1;
  fizz = 0;
  readonly material = new MeshPhongMaterial({
    vertexColors: true,
    shininess: 26,
    specular: 0x2e2e38,
    emissive: 0xffffff,
    emissiveIntensity: 0,
  });
  id = -1;
  owner = 0;
  prevX = 0;
  prevY = 0;
  x = 0;
  y = 0;
  sliding = false;
  dirX = 0;
  dirZ = 0;
  timer = 0;
  fuse = 1;
  /** Seconds since the charge appeared. */
  age = 0;
  /** Seconds since it last came to rest after a slide. */
  rest = BOUNCE_SECONDS;
  lean = 0;
  spin = 0;
  sparkDebt = 0;
  seen = 0;
  /** Cell the charge stood on when it left the state (for riding a collapsing slab). */
  cx = 0;
  cy = 0;

  constructor(drum: BufferGeometry, spikes: BufferGeometry, ember: SphereGeometry, emberMaterial: MeshBasicMaterial) {
    this.drum = new Mesh(drum, this.material);
    this.spikes = new Mesh(spikes, this.material);
    this.ember = new Mesh(ember, emberMaterial);
    this.ember.position.copy(this.tip);
    this.drum.receiveShadow = true;
    this.tilt.add(this.drum, this.spikes, this.ember);
    this.root.add(this.tilt);
  }
}

const _tip = new Vector3();
const _fall = new Matrix4();
const _rest = new Matrix4();

export class ChargesView {
  private readonly scene: Scene;
  private readonly effects: Effects;
  private readonly rng: Rng;
  private readonly drums = new Map<number, BufferGeometry>();
  private readonly spikes = buildSpikes();
  private readonly firecrackerBody = buildFirecracker();
  private readonly longFuse = buildLongFuse();
  private readonly emberGeometry = new SphereGeometry(0.045, 8, 6);
  private readonly emberMaterial = new MeshBasicMaterial({ color: new Color(2.6, 1.9, 0.7) });
  private readonly live = new Map<number, ChargeView>();
  private readonly riders: ChargeView[] = [];
  private readonly pool: ChargeView[] = [];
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
    for (const view of this.live.values()) this.applyShadows(view);
    for (const view of this.riders) this.applyShadows(view);
    for (const view of this.pool) this.applyShadows(view);
  }

  private applyShadows(view: ChargeView): void {
    view.drum.castShadow = this.shadows;
    view.spikes.castShadow = this.shadows;
    if (view.fuseMesh) view.fuseMesh.castShadow = this.shadows;
  }

  /**
   * Builds ahead what the first charges of a round need (the drum of every seat
   * in play and one pooled charge), and returns that pooled charge so that its
   * shaders can be compiled before the first one is laid.
   */
  prepare(seats: readonly SeatColors[]): Object3D | null {
    const first = seats[0];
    if (!first) return null;
    for (const seat of seats) this.drumOf(seat);
    if (this.pool.length === 0) {
      const view = new ChargeView(this.drumOf(first), this.spikes, this.emberGeometry, this.emberMaterial);
      this.applyShadows(view);
      this.pool.push(view);
    }
    return this.pool[this.pool.length - 1]!.root;
  }

  /** New round: every charge goes back to the pool. */
  reset(cols: number, rows: number): void {
    this.cols = cols;
    this.rows = rows;
    for (const view of this.live.values()) this.release(view);
    for (const view of this.riders) this.release(view);
    this.live.clear();
    this.riders.length = 0;
  }

  private release(view: ChargeView): void {
    this.scene.remove(view.root);
    view.root.matrixAutoUpdate = true;
    this.pool.push(view);
  }

  private drumOf(seat: SeatColors): BufferGeometry {
    let drum = this.drums.get(seat.look.slot);
    if (!drum) {
      drum = buildDrum(seat);
      this.drums.set(seat.look.slot, drum);
    }
    return drum;
  }

  private acquire(seat: SeatColors): ChargeView {
    const drum = this.drumOf(seat);
    const view = this.pool.pop() ?? new ChargeView(drum, this.spikes, this.emberGeometry, this.emberMaterial);
    view.drum.geometry = drum;
    view.firecracker = false;
    if (view.fuseMesh) view.fuseMesh.visible = false;
    view.tip.copy(FUSE_TIP);
    view.ember.position.copy(view.tip);
    this.applyShadows(view);
    return view;
  }

  /** A pooled charge dressed as Pulcinella's firecracker, its fuse whole. */
  private acquireFirecracker(): ChargeView {
    const view =
      this.pool.pop() ?? new ChargeView(this.firecrackerBody, this.spikes, this.emberGeometry, this.emberMaterial);
    view.drum.geometry = this.firecrackerBody;
    view.firecracker = true;
    if (!view.fuseMesh) {
      view.fuseMesh = new Mesh(this.longFuse.clone(), view.material);
      view.fuseMesh.receiveShadow = true;
      view.tilt.add(view.fuseMesh);
    }
    view.fuseMesh.visible = true;
    view.fuseLeft = 1;
    view.fizz = 0;
    this.burnFuse(view, 1);
    this.applyShadows(view);
    return view;
  }

  /** Shows the first `left` share of a firecracker's fuse and puts its ember where it burns. */
  private burnFuse(view: ChargeView, left: number): void {
    const fuse = view.fuseMesh;
    if (!fuse) return;
    view.fuseLeft = left;
    const segments = Math.max(1, Math.ceil(left * FUSE_SEGMENTS));
    fuse.geometry.setDrawRange(0, segments * FUSE_RADIAL * 6);
    LONG_FUSE.getPoint(left, view.tip);
    view.ember.position.copy(view.tip);
  }

  /**
   * Reconciles the charges with `state.bombs` by id. A charge that left the
   * state because its floor collapsed rides the slab down; any other is simply
   * gone (its blast, if there was one, is drawn from the explosion event).
   */
  sync(state: GameState, events: readonly GameEvent[], seats: readonly SeatColors[], arena: ArenaView): void {
    const stamp = ++this.stamp;
    for (const bomb of state.bombs) {
      if (bomb.mine) continue;
      let view = this.live.get(bomb.id);
      if (!view) {
        view = bomb.firecracker ? this.acquireFirecracker() : this.acquire(seats[bomb.owner] ?? MACHINE_SEAT);
        view.id = bomb.id;
        view.prevX = bomb.x;
        view.prevY = bomb.y;
        view.x = bomb.x;
        view.y = bomb.y;
        // A charge that is already old when first seen (mid-round start) does not pop in.
        view.age = state.tick - bomb.placedTick > 2 ? POP_SECONDS : 0;
        view.rest = BOUNCE_SECONDS;
        view.lean = 0;
        view.spin = this.rng.next() * TAU;
        view.sparkDebt = 0;
        view.sliding = false;
        this.live.set(bomb.id, view);
        this.scene.add(view.root);
      }
      view.prevX = view.x;
      view.prevY = view.y;
      view.x = bomb.x;
      view.y = bomb.y;
      view.owner = bomb.owner;
      view.timer = bomb.timer;
      view.fuse = Math.max(1, bomb.fuseTicks);
      view.spikes.visible = bomb.pierce;
      if (bomb.slideDir !== null) {
        view.sliding = true;
        view.dirX = DIR_DX[bomb.slideDir]!;
        view.dirZ = DIR_DY[bomb.slideDir]!;
      } else {
        view.sliding = false;
      }
      view.seen = stamp;
    }
    for (const view of this.live.values()) {
      if (view.seen === stamp) continue;
      this.live.delete(view.id);
      view.cx = Math.round(view.x);
      view.cy = Math.round(view.y);
      if (arena.collapseDelay(view.cx, view.cy) >= 0) {
        view.prevX = view.x;
        view.prevY = view.y;
        this.riders.push(view);
      } else {
        if (view.firecracker) {
          // Pulcinella's last joke: stars and confetti on top of the blast.
          for (const event of events) {
            if (event.type === 'explosion' && event.bombId === view.id) {
              this.effects.firecrackerBang(arena.cellX(event.cx), arena.cellZ(event.cy));
            }
          }
        }
        this.release(view);
      }
    }
    for (const event of events) {
      if (event.type !== 'bombStopped') continue;
      const view = this.live.get(event.bombId);
      if (!view) continue;
      view.rest = 0;
      this.effects.landPuff(arena.cellX(event.cx), arena.cellZ(event.cy));
    }
  }

  /** How every live charge is drawn right now (for the sandbox checks). */
  probe(): {
    id: number;
    x: number;
    z: number;
    pierce: boolean;
    flash: number;
    height: number;
    firecracker: boolean;
    fuse: number;
  }[] {
    return [...this.live.values()].map((view) => ({
      id: view.id,
      x: view.root.position.x,
      z: view.root.position.z,
      pierce: view.spikes.visible,
      flash: view.material.emissiveIntensity,
      height: view.tilt.scale.y,
      firecracker: view.firecracker,
      fuse: view.firecracker ? view.fuseLeft : 1,
    }));
  }

  update(alpha: number, dt: number, time: number, arena: ArenaView): void {
    const ox = (this.cols - 1) / 2;
    const oz = (this.rows - 1) / 2;
    for (const view of this.live.values()) {
      const wx = lerp(view.prevX, view.x, alpha) - ox;
      const wz = lerp(view.prevY, view.y, alpha) - oz;
      view.age += dt;
      view.rest += dt;
      view.root.position.set(wx, 0, wz);

      // Ticks left, as shown on screen (the frame lies between the previous and the latest tick).
      const left = view.timer + (1 - alpha);
      const u = clamp01(1 - left / view.fuse);
      const seconds = view.fuse / TICK_RATE;
      // The pulse quickens from 1.7 to 7.5 beats per second; the phase is the integral of the rate.
      const phase = seconds * (1.7 * u + (5.8 / 3) * u * u * u);
      const beat = Math.sin(phase * TAU);
      const depth = 0.05 + 0.06 * u;
      const pop = view.age < POP_SECONDS ? 1 - (1 - view.age / POP_SECONDS) ** 2 * 0.45 : 1;
      const bounce = view.rest < BOUNCE_SECONDS ? Math.exp(-view.rest * 12) * Math.cos(view.rest * 24) * 0.22 : 0;
      const swell = left < SIM.chainTicks + 3 ? 1 + 0.16 * (1 - left / (SIM.chainTicks + 3)) : 1;
      const sy = (1 + beat * depth - bounce) * pop * swell;
      const sxz = (1 - beat * depth * 0.55 + bounce * 0.6) * pop * swell;
      view.tilt.scale.set(sxz, sy, sxz);

      let flash = 0;
      if (left < SIM.chainTicks + 3) flash = 1;
      else if (left < FLASH_TICKS) flash = Math.sin(phase * TAU * 2) > 0 ? 0.8 : 0;
      view.material.emissiveIntensity = flash;

      // A kicked charge leans into its run and spins like a skidding drum.
      view.lean = damp(view.lean, view.sliding ? 1 : 0, view.sliding ? 22 : 12, dt);
      if (view.sliding) view.spin += dt * 9;
      const lean = view.lean * 0.36;
      view.tilt.rotation.set(view.dirZ * lean, 0, -view.dirX * lean);
      view.drum.rotation.y = view.spin;
      view.spikes.rotation.y = view.spin;

      const flicker = 0.75 + 0.35 * Math.sin(time * 37 + view.spin * 5) + 0.2 * Math.sin(time * 61 + view.id);
      // The firecracker's fuse burns down towards the cap as its time runs out.
      if (view.firecracker) this.burnFuse(view, 1 - FUSE_BURN * u);
      view.ember.scale.setScalar(flicker * (1 + flash * 0.5) * (view.firecracker ? 1.25 : 1));

      // Sparks from the tip of the fuse (its world position is one frame old, which never shows).
      view.sparkDebt += dt * (view.firecracker ? lerp(FIZZ_RATE, FIZZ_RATE_END, u) : 16 + 26 * u);
      if (view.sparkDebt >= 1) {
        _tip.copy(view.tip).applyMatrix4(view.tilt.matrixWorld);
        while (view.sparkDebt >= 1) {
          view.sparkDebt -= 1;
          if (view.firecracker) {
            view.fizz = (view.fizz + 1) % FIZZ_SMOKE_EVERY;
            this.effects.firecrackerFizz(_tip.x, _tip.y, _tip.z, view.fizz === 0);
          } else {
            this.effects.fuseSpark(_tip.x, _tip.y, _tip.z);
          }
        }
      }
      this.effects.blobs.add(wx, wz, view.firecracker ? 0.62 : 0.7);
    }

    // Charges that lost their floor ride the slab down, then go back to the pool.
    for (let k = this.riders.length - 1; k >= 0; k--) {
      const view = this.riders[k]!;
      if (!arena.fallTransform(view.cx, view.cy, _fall)) {
        this.riders.splice(k, 1);
        this.release(view);
        continue;
      }
      view.material.emissiveIntensity = 0;
      view.ember.scale.setScalar(0.6);
      view.root.matrixAutoUpdate = false;
      view.root.matrix.multiplyMatrices(_fall, _rest.makeTranslation(view.x - ox, 0, view.y - oz));
      view.root.matrixWorldNeedsUpdate = true;
    }
  }

  dispose(): void {
    this.reset(this.cols, this.rows);
    for (const view of this.pool) {
      view.material.dispose();
      view.fuseMesh?.geometry.dispose();
    }
    this.pool.length = 0;
    for (const drum of this.drums.values()) drum.dispose();
    this.drums.clear();
    this.spikes.dispose();
    this.firecrackerBody.dispose();
    this.longFuse.dispose();
    this.emberGeometry.dispose();
    this.emberMaterial.dispose();
  }
}
