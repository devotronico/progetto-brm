/**
 * The effects hub: owns the particle, debris, light and blob-shadow pools and
 * knows the recipe of every one-shot effect of the game, so that their look can
 * be tuned in one place.
 */
import { Color, type Scene, type Texture } from 'three';
import type { QualityProfile } from '../core/quality';
import { TAU, clamp, lerp, type Rng } from '../core/math';
import { BlobShadows } from './blobs';
import { DebrisPool } from './debris';
import { FlashLights } from './lights';
import { SpritePool, type SpriteStyle } from './sprites';

const SPARK_CAPACITY = 3600;
const SMOKE_CAPACITY = 680;
/** Brightness left to the big flashes when the player prefers reduced motion. */
const CALM_FLASH = 0.5;

const STAR: SpriteStyle = {
  shape: 1,
  life: [0.45, 0.95],
  size: [0.36, 0.1],
  gravity: 5.5,
  drag: 1.5,
  stretch: 0,
  spin: 5,
  intensity: 2.3,
  alpha: 1,
  fadeIn: 0,
  twinkle: 0.5,
  bounce: false,
};
const STREAK: SpriteStyle = {
  shape: 0,
  life: [0.25, 0.6],
  size: [0.1, 0.03],
  gravity: 10,
  drag: 2,
  stretch: 0.05,
  spin: 0,
  intensity: 2.8,
  alpha: 1,
  fadeIn: 0,
  twinkle: 0.2,
  bounce: true,
};
const EMBER: SpriteStyle = {
  shape: 0,
  life: [0.6, 1.3],
  size: [0.11, 0.02],
  gravity: -1.3,
  drag: 1.2,
  stretch: 0,
  spin: 0,
  intensity: 2,
  alpha: 0.95,
  fadeIn: 0.1,
  twinkle: 0.6,
  bounce: false,
};
const FLASH: SpriteStyle = {
  shape: 0,
  life: [0.13, 0.17],
  size: [2.2, 3.4],
  gravity: 0,
  drag: 0,
  stretch: 0,
  spin: 0,
  intensity: 1.5,
  alpha: 0.8,
  fadeIn: 0,
  twinkle: 0,
  bounce: false,
};
const GLINT: SpriteStyle = {
  shape: 1,
  life: [0.16, 0.3],
  size: [0.2, 0.04],
  gravity: 1.5,
  drag: 2,
  stretch: 0,
  spin: 8,
  intensity: 2.6,
  alpha: 1,
  fadeIn: 0,
  twinkle: 0.3,
  bounce: false,
};
const SMOKE: SpriteStyle = {
  shape: 2,
  life: [0.7, 1.25],
  size: [0.42, 1.0],
  gravity: -0.9,
  drag: 1.6,
  stretch: 0,
  spin: 0.8,
  intensity: 1,
  alpha: 0.32,
  fadeIn: 0.15,
  twinkle: 0,
  bounce: false,
};
const DUST: SpriteStyle = { ...SMOKE, life: [0.35, 0.7], size: [0.25, 0.7], gravity: -0.3, alpha: 0.4 };
/** Paper confetti (normal blending): small bits that flutter down, flickering as they turn. */
const CONFETTI: SpriteStyle = {
  shape: 0,
  life: [1, 1.8],
  size: [0.1, 0.08],
  gravity: 2.4,
  drag: 2.6,
  stretch: 0.025,
  spin: 0,
  intensity: 1.15,
  alpha: 1,
  fadeIn: 0,
  twinkle: 0.55,
  bounce: true,
};
const DROPLET: SpriteStyle = {
  shape: 0,
  life: [0.45, 0.8],
  size: [0.14, 0.05],
  gravity: 11,
  drag: 0.6,
  stretch: 0.03,
  spin: 0,
  intensity: 1,
  alpha: 0.85,
  fadeIn: 0,
  twinkle: 0,
  bounce: false,
};

const HOT = new Color(1, 0.9, 0.62);
const ORANGE = new Color(1, 0.5, 0.14);
const SMOKE_GREY = new Color(0.36, 0.33, 0.44);
const ASH = new Color(0.16, 0.14, 0.18);
const DUST_TAN = new Color(0.72, 0.64, 0.56);
const PUFF_WHITE = new Color(0.82, 0.8, 0.9);
const WATER = new Color(0.72, 0.86, 1);
const STEEL = new Color(0.62, 0.66, 0.74);
const BRASS = new Color(0.9, 0.62, 0.16);
const GOO = new Color(0.5, 0.78, 0.3);
const GOO_DARK = new Color(0.27, 0.42, 0.2);
const GOO_SMOKE = new Color(0.55, 0.68, 0.42);
const ACID = new Color(0.55, 1, 0.25);
const SAND = new Color(0.88, 0.72, 0.45);
const LINEN = new Color(0.91, 0.86, 0.72);
const LINEN_DARK = new Color(0.72, 0.66, 0.52);
const BLADE = new Color(0.82, 0.85, 0.92);
const MUMMY_GLOW = new Color(1, 0.75, 0.3);
const WARP = new Color(0.37, 0.9, 1);
const WARP_PINK = new Color(1, 0.36, 0.7);
const ALIEN_SKIN = new Color(0.5, 0.88, 0.84);
const SUIT = new Color(0.72, 0.76, 0.84);
const LASER = new Color(1, 0.3, 0.64);
const ROBOT_STEEL = new Color(0.6, 0.64, 0.7);
const ROBOT_PAINT = new Color(1, 0.6, 0.24);
const ROBOT_DARK = new Color(0.29, 0.32, 0.36);
const THRUST = new Color(1, 0.62, 0.2);
const SLIME = new Color(0.95, 0.37, 0.82);
const SLIME_DARK = new Color(0.62, 0.17, 0.55);
const SLIME_GLOW = new Color(1, 0.55, 0.9);
const COSTUME = new Color(0.95, 0.93, 0.88);
const COSTUME_SHADE = new Color(0.74, 0.7, 0.62);
const MASK_BLACK = new Color(0.07, 0.065, 0.08);
const GOLD = new Color(1, 0.76, 0.28);
const SHEET = new Color(0.9, 0.93, 1);
const SHEET_FOLD = new Color(0.66, 0.71, 0.9);
const GHOST_MIST = new Color(0.62, 0.7, 0.98);
const GHOST_LIGHT = new Color(0.5, 0.68, 1);
const FESTIVE_RED = new Color(1, 0.18, 0.16);
const SNOW = new Color(0.93, 0.97, 1);
const SNOW_SHADE = new Color(0.68, 0.8, 0.95);
const ICE = new Color(0.55, 0.86, 1);
const ICE_LIGHT = new Color(0.6, 0.9, 1);
const CARROT = new Color(1, 0.5, 0.12);
const WOOL_RED = new Color(0.86, 0.16, 0.18);
const COAL = new Color(0.08, 0.075, 0.1);
const TWIG = new Color(0.4, 0.25, 0.14);
const DIRT = new Color(0.46, 0.3, 0.2);
const DIRT_LIGHT = new Color(0.62, 0.44, 0.31);
const MOLE_FUR = new Color(0.4, 0.24, 0.16);
const MOLE_PINK = new Color(0.95, 0.5, 0.58);
const HELMET = new Color(0.97, 0.68, 0.14);
const LAMP_LIGHT = new Color(1, 0.78, 0.36);
const VAMPIRE_CLOAK = new Color(0.15, 0.11, 0.2);
const VAMPIRE_LINING = new Color(0.85, 0.12, 0.25);
const VAMPIRE_ASH = new Color(0.34, 0.29, 0.38);
const BLOOD_LIGHT = new Color(1, 0.13, 0.17);
const FOG = new Color(0.72, 0.64, 0.82);
/** The powers a bat takes away: one colour per pickup, more or less. */
const POWER_COLORS: readonly Color[] = [
  new Color(1, 0.72, 0.24),
  new Color(1, 0.36, 0.26),
  new Color(0.4, 0.82, 1),
  new Color(0.5, 1, 0.5),
  new Color(1, 0.5, 0.85),
];
/** The colours of New Year's confetti. */
const CONFETTI_COLORS: readonly Color[] = [
  new Color(1, 0.2, 0.22),
  new Color(1, 0.78, 0.2),
  new Color(0.25, 0.8, 0.4),
  new Color(0.3, 0.55, 1),
  new Color(1, 0.4, 0.8),
  new Color(1, 1, 1),
];

const _mixed = new Color();

export class Effects {
  readonly sparks: SpritePool;
  readonly smoke: SpritePool;
  readonly debris: DebrisPool;
  readonly lights: FlashLights;
  readonly blobs: BlobShadows;
  private readonly scene: Scene;
  private readonly rng: Rng;
  private density = 1;
  private pendingShake = 0;
  /** Brightness of the big flashes (blast flash sprite and flash lights): lower with reduced motion. */
  private flashScale = 1;

  constructor(scene: Scene, rng: Rng, softDot: Texture) {
    this.scene = scene;
    this.rng = rng;
    this.sparks = new SpritePool(SPARK_CAPACITY, 'additive', rng);
    this.smoke = new SpritePool(SMOKE_CAPACITY, 'normal', rng);
    this.debris = new DebrisPool(scene, rng);
    this.lights = new FlashLights(scene);
    this.blobs = new BlobShadows(scene, softDot);
    scene.add(this.smoke.mesh, this.sparks.mesh);
  }

  setQuality(profile: QualityProfile): void {
    this.density = profile.particleScale;
    this.sparks.limit = Math.min(SPARK_CAPACITY, profile.maxSparks);
    this.smoke.limit = Math.min(SMOKE_CAPACITY, profile.maxSmoke);
    this.blobs.enabled = !profile.shadows;
    this.debris.setShadows(profile.shadows);
  }

  /** Reduced motion: the flashes of blasts, deaths and celebrations are toned down. */
  setCalm(calm: boolean): void {
    this.flashScale = calm ? CALM_FLASH : 1;
  }

  update(dt: number, time: number): void {
    this.sparks.update(dt, time);
    this.smoke.update(dt, time);
    this.debris.update(dt);
    this.lights.update(dt);
  }

  /** Drops every running effect (new round). */
  clear(): void {
    this.sparks.clear();
    this.smoke.clear();
    this.debris.clear();
    this.lights.clear();
    this.pendingShake = 0;
  }

  /** Camera shake requested since the last call (0..1 "trauma" units). */
  consumeShake(): number {
    const s = this.pendingShake;
    this.pendingShake = 0;
    return s;
  }

  shake(amount: number): void {
    this.pendingShake += amount;
  }

  dispose(): void {
    this.scene.remove(this.sparks.mesh, this.smoke.mesh);
    this.sparks.dispose();
    this.smoke.dispose();
    this.debris.dispose();
    this.lights.dispose();
    this.blobs.dispose();
  }

  /** Scales a particle count by the quality level, rounding stochastically so small counts survive. */
  private n(count: number): number {
    const scaled = count * this.density;
    const whole = Math.floor(scaled);
    return whole + (this.rng.next() < scaled - whole ? 1 : 0);
  }

  // ───────────────────────────── charges and blasts ─────────────────────────────

  fuseSpark(x: number, y: number, z: number): void {
    const r = this.rng;
    this.sparks.emit(GLINT, x, y, z, r.signed() * 0.9, 0.6 + r.next() * 1.2, r.signed() * 0.9, HOT, 0.55);
  }

  /** The fizz of a firecracker's fuse: a spray of gold and white glints, now and then a wisp of smoke. */
  firecrackerFizz(x: number, y: number, z: number, smoke: boolean): void {
    const r = this.rng;
    this.sparks.emit(
      GLINT,
      x,
      y,
      z,
      r.signed() * 1.6,
      0.8 + r.next() * 1.8,
      r.signed() * 1.6,
      r.next() < 0.45 ? GOLD : HOT,
      0.5 + r.next() * 0.35,
    );
    if (smoke) this.smoke.emit(SMOKE, x, y + 0.05, z, r.signed() * 0.15, 0.5, r.signed() * 0.15, PUFF_WHITE, 0.45);
  }

  /** Pulcinella's firecracker going off: on top of the blast, a crown of red and gold stars and a shower of confetti. */
  firecrackerBang(x: number, z: number): void {
    const r = this.rng;
    for (let i = this.n(22); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1.5 + r.next() * 3;
      this.sparks.emit(
        STAR,
        x,
        0.7,
        z,
        Math.cos(a) * speed,
        5 + r.next() * 4,
        Math.sin(a) * speed,
        r.next() < 0.5 ? GOLD : FESTIVE_RED,
        1.1,
      );
    }
    for (let i = this.n(26); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.8 + r.next() * 2.6;
      this.smoke.emit(
        CONFETTI,
        x + Math.cos(a) * 0.2,
        0.8 + r.next() * 0.6,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * speed,
        3 + r.next() * 3,
        Math.sin(a) * speed,
        r.pick(CONFETTI_COLORS),
      );
    }
  }

  /** The instant of a detonation: flash, light, a crown of streaks and the camera kick. */
  blastCenter(x: number, z: number, color: Color, cells: number): void {
    const r = this.rng;
    const size = clamp(cells / 9, 0.6, 2.4);
    _mixed.copy(color).lerp(HOT, 0.55);
    this.lights.flash(x, 1.5, z, _mixed, 22 * Math.sqrt(size) * this.flashScale, 0.34);
    this.sparks.emit(FLASH, x, 0.55, z, 0, 0, 0, _mixed.multiplyScalar(this.flashScale), 0.8 + size * 0.35);
    for (let i = this.n(12 * size); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 3.5 + r.next() * 5.5;
      this.sparks.emit(
        STREAK,
        x,
        0.5,
        z,
        Math.cos(a) * speed,
        2.5 + r.next() * 5,
        Math.sin(a) * speed,
        r.next() < 0.5 ? HOT : color,
      );
    }
    this.shake(0.2 + 0.11 * size);
  }

  /** Stars and embers thrown up by one flame cell when the blast reaches it. */
  blastCell(x: number, z: number, color: Color): void {
    const r = this.rng;
    for (let i = this.n(2.6); i > 0; i--) {
      this.sparks.emit(
        STAR,
        x + r.signed() * 0.3,
        0.45,
        z + r.signed() * 0.3,
        r.signed() * 1.7,
        2.4 + r.next() * 2.8,
        r.signed() * 1.7,
        r.next() < 0.3 ? HOT : color,
      );
    }
    for (let i = this.n(2.2); i > 0; i--) {
      this.sparks.emit(
        EMBER,
        x + r.signed() * 0.4,
        0.3 + r.next() * 0.4,
        z + r.signed() * 0.4,
        r.signed() * 0.6,
        0.8 + r.next() * 1.4,
        r.signed() * 0.6,
        color,
      );
    }
  }

  /** A stray ember from a cell that is still burning; `lift` is the height of what burns there. */
  flameEmber(x: number, z: number, lift: number, color: Color): void {
    const r = this.rng;
    this.sparks.emit(
      EMBER,
      x + r.signed() * 0.42,
      lift + 0.25 + r.next() * 0.45,
      z + r.signed() * 0.42,
      r.signed() * 0.5,
      0.9 + r.next() * 1.2,
      r.signed() * 0.5,
      r.next() < 0.25 ? HOT : color,
      0.8,
    );
  }

  /** Grey puffs left behind when a flame goes out: clearly smoke, never fire. */
  afterSmoke(x: number, z: number, lift: number): void {
    const r = this.rng;
    for (let i = this.n(1.3); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.25,
        lift + 0.3 + r.next() * 0.25,
        z + r.signed() * 0.25,
        r.signed() * 0.3,
        0.5 + r.next() * 0.5,
        r.signed() * 0.3,
        SMOKE_GREY,
      );
    }
  }

  landPuff(x: number, z: number): void {
    const r = this.rng;
    for (let i = this.n(3); i > 0; i--) {
      const a = r.next() * TAU;
      this.smoke.emit(
        DUST,
        x + Math.cos(a) * 0.25,
        0.08,
        z + Math.sin(a) * 0.25,
        Math.cos(a) * 0.9,
        0.25,
        Math.sin(a) * 0.9,
        DUST_TAN,
        0.7,
      );
    }
  }

  // ───────────────────────────── crates ─────────────────────────────

  /** A crate hit by a blast: planks and splinters fly, sparks crackle. */
  crateBurst(x: number, z: number, palette: readonly Color[]): void {
    const r = this.rng;
    for (let i = 0; i < 6; i++) {
      const a = r.next() * TAU;
      const speed = 1.8 + r.next() * 2.6;
      this.debris.spawn(
        'plank',
        x + Math.cos(a) * 0.2,
        0.35 + r.next() * 0.3,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * speed,
        3.2 + r.next() * 3.2,
        Math.sin(a) * speed,
        r.pick(palette),
        0.85 + r.next() * 0.3,
        1.3 + r.next() * 0.6,
      );
    }
    for (let i = this.n(7); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 2.2 + r.next() * 3.4;
      this.debris.spawn(
        'splinter',
        x,
        0.4 + r.next() * 0.3,
        z,
        Math.cos(a) * speed,
        2.6 + r.next() * 4,
        Math.sin(a) * speed,
        r.pick(palette),
        0.8 + r.next() * 0.5,
        0.9 + r.next() * 0.6,
      );
    }
    for (let i = this.n(5); i > 0; i--) {
      this.smoke.emit(
        DUST,
        x + r.signed() * 0.3,
        0.3 + r.next() * 0.4,
        z + r.signed() * 0.3,
        r.signed() * 1.2,
        0.6 + r.next(),
        r.signed() * 1.2,
        DUST_TAN,
      );
    }
    for (let i = this.n(6); i > 0; i--) {
      const a = r.next() * TAU;
      this.sparks.emit(
        STREAK,
        x,
        0.5,
        z,
        Math.cos(a) * (2 + r.next() * 3),
        2 + r.next() * 3,
        Math.sin(a) * (2 + r.next() * 3),
        ORANGE,
        0.8,
      );
    }
  }

  /**
   * A crate popping up out of the floor (Pulcinella's trick): a ring of dust
   * thrown out along the floor, a few chips of the theme's crate and a twinkle
   * of white and gold stars.
   */
  crateRise(x: number, z: number, palette: readonly Color[]): void {
    const r = this.rng;
    for (let i = this.n(10); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1 + r.next() * 1.4;
      this.smoke.emit(
        DUST,
        x + Math.cos(a) * 0.42,
        0.06,
        z + Math.sin(a) * 0.42,
        Math.cos(a) * speed,
        0.25 + r.next() * 0.4,
        Math.sin(a) * speed,
        DUST_TAN,
        1.1,
      );
    }
    for (let i = 0; i < 4; i++) {
      const a = r.next() * TAU;
      const speed = 1 + r.next() * 1.6;
      this.debris.spawn(
        'splinter',
        x + Math.cos(a) * 0.4,
        0.08,
        z + Math.sin(a) * 0.4,
        Math.cos(a) * speed,
        1.8 + r.next() * 1.6,
        Math.sin(a) * speed,
        r.pick(palette),
        0.7 + r.next() * 0.3,
        0.8 + r.next() * 0.4,
      );
    }
    for (let i = this.n(8); i > 0; i--) {
      const a = r.next() * TAU;
      this.sparks.emit(
        STAR,
        x + Math.cos(a) * 0.45,
        0.2 + r.next() * 0.6,
        z + Math.sin(a) * 0.45,
        Math.cos(a) * 0.6,
        0.8 + r.next() * 1.2,
        Math.sin(a) * 0.6,
        r.next() < 0.5 ? GOLD : PUFF_WHITE,
        0.6,
      );
    }
    this.shake(0.06);
  }

  /** What is left when a crate has burnt down. */
  crateAsh(x: number, z: number): void {
    const r = this.rng;
    for (let i = this.n(4); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.25,
        0.2 + r.next() * 0.3,
        z + r.signed() * 0.25,
        r.signed() * 0.5,
        0.6 + r.next() * 0.6,
        r.signed() * 0.5,
        i % 2 === 0 ? ASH : SMOKE_GREY,
        0.9,
      );
    }
  }

  // ───────────────────────────── pickups ─────────────────────────────

  /** A ring of sparkles in the collector's colour. */
  pickupCollect(x: number, y: number, z: number, color: Color, light: Color): void {
    const count = Math.max(8, this.n(16));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU;
      this.sparks.emit(
        STAR,
        x + Math.cos(a) * 0.15,
        y,
        z + Math.sin(a) * 0.15,
        Math.cos(a) * 2.7,
        1.5 + this.rng.next() * 1.2,
        Math.sin(a) * 2.7,
        i % 2 === 0 ? color : light,
        0.9,
      );
    }
    this.sparks.emit(FLASH, x, y, z, 0, 0, 0, color, 0.42);
  }

  /** A pickup caught by a blast: it fizzles out in a dull puff. */
  pickupFizzle(x: number, y: number, z: number, color: Color): void {
    const r = this.rng;
    for (let i = this.n(4); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.15,
        y + r.signed() * 0.1,
        z + r.signed() * 0.15,
        r.signed() * 0.5,
        0.7 + r.next() * 0.5,
        r.signed() * 0.5,
        SMOKE_GREY,
        0.7,
      );
    }
    _mixed.copy(color).multiplyScalar(0.45);
    for (let i = this.n(6); i > 0; i--) {
      const a = r.next() * TAU;
      this.sparks.emit(STREAK, x, y, z, Math.cos(a) * 1.6, 1 + r.next() * 1.5, Math.sin(a) * 1.6, _mixed, 0.7);
    }
  }

  // ───────────────────────────── characters ─────────────────────────────

  /** A tin automaton bursting apart: springs, plates and nuts, with a puff. */
  playerBurst(x: number, z: number, color: Color, dark: Color, light: Color): void {
    const r = this.rng;
    const fling = (shape: 'spring' | 'shard' | 'nut', count: number, tint: () => Color, scale: number): void => {
      for (let i = 0; i < count; i++) {
        const a = r.next() * TAU;
        const speed = 1.6 + r.next() * 3.4;
        this.debris.spawn(
          shape,
          x + Math.cos(a) * 0.15,
          0.35 + r.next() * 0.45,
          z + Math.sin(a) * 0.15,
          Math.cos(a) * speed,
          3.6 + r.next() * 4.2,
          Math.sin(a) * speed,
          tint(),
          scale * (0.85 + r.next() * 0.4),
          1.7 + r.next() * 0.9,
        );
      }
    };
    fling('spring', 4, () => STEEL, 1.15);
    fling('shard', 9, () => (r.next() < 0.7 ? color : dark), 1.2);
    fling('nut', 5, () => BRASS, 1.2);
    for (let i = this.n(9); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.3,
        0.3 + r.next() * 0.5,
        z + r.signed() * 0.3,
        r.signed() * 1.1,
        0.5 + r.next() * 0.9,
        r.signed() * 1.1,
        PUFF_WHITE,
        1.05,
      );
    }
    for (let i = this.n(12); i > 0; i--) {
      const a = r.next() * TAU;
      this.sparks.emit(
        STAR,
        x,
        0.55,
        z,
        Math.cos(a) * (1.5 + r.next() * 2.5),
        2.2 + r.next() * 3,
        Math.sin(a) * (1.5 + r.next() * 2.5),
        r.next() < 0.5 ? color : light,
      );
    }
    this.lights.flash(x, 1.2, z, light, 12 * this.flashScale, 0.3);
    this.shake(0.3);
  }

  /** A zombie bursting: green goo flung about, a sickly puff and a green flash. */
  zombieBurst(x: number, z: number): void {
    const r = this.rng;
    for (let i = 0; i < 10; i++) {
      const a = r.next() * TAU;
      const speed = 1.2 + r.next() * 3;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.12,
        0.3 + r.next() * 0.4,
        z + Math.sin(a) * 0.12,
        Math.cos(a) * speed,
        3 + r.next() * 3.6,
        Math.sin(a) * speed,
        r.next() < 0.6 ? GOO : GOO_DARK,
        1 + r.next() * 0.4,
        1.3 + r.next() * 0.8,
      );
    }
    for (let i = this.n(12); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1 + r.next() * 2.4;
      this.smoke.emit(DROPLET, x, 0.45, z, Math.cos(a) * speed, 2.5 + r.next() * 3, Math.sin(a) * speed, ACID, 1.3);
    }
    for (let i = this.n(7); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.25,
        0.25 + r.next() * 0.4,
        z + r.signed() * 0.25,
        r.signed() * 0.9,
        0.4 + r.next() * 0.7,
        r.signed() * 0.9,
        GOO_SMOKE,
        1,
      );
    }
    this.lights.flash(x, 1, z, ACID, 8 * this.flashScale, 0.3);
    this.shake(0.18);
  }

  /**
   * Blobs of jelly flung out: a slime splitting in two (`whole` false) or
   * bursting for good, which flings more and lower, onto its puddle.
   */
  slimeBurst(x: number, z: number, whole: boolean): void {
    const r = this.rng;
    for (let i = whole ? 6 : 10; i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1 + r.next() * (whole ? 2 : 3);
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.1,
        0.25 + r.next() * 0.3,
        z + Math.sin(a) * 0.1,
        Math.cos(a) * speed,
        2.5 + r.next() * 3,
        Math.sin(a) * speed,
        r.next() < 0.6 ? SLIME : SLIME_DARK,
        1 + r.next() * 0.5,
        1.1 + r.next() * 0.7,
      );
    }
    for (let i = this.n(whole ? 8 : 12); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.8 + r.next() * 2.2;
      this.smoke.emit(DROPLET, x, 0.35, z, Math.cos(a) * speed, 2 + r.next() * 3, Math.sin(a) * speed, SLIME_GLOW, 1.2);
    }
    this.lights.flash(x, 1, z, SLIME_GLOW, (whole ? 5 : 7) * this.flashScale, 0.25);
    this.shake(whole ? 0.1 : 0.16);
  }

  /** A puddle wiped by a blast: acid boils off in a green puff, goo spatters pink. */
  puddleBurst(x: number, z: number, goo: boolean): void {
    const r = this.rng;
    for (let i = this.n(goo ? 8 : 5); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.8 + r.next() * 1.8;
      this.smoke.emit(
        DROPLET,
        x + Math.cos(a) * 0.2,
        0.1,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * speed,
        1.8 + r.next() * 2.2,
        Math.sin(a) * speed,
        goo ? SLIME : ACID,
        1,
      );
    }
    if (goo) return;
    for (let i = this.n(4); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.3,
        0.15,
        z + r.signed() * 0.3,
        r.signed() * 0.5,
        0.8 + r.next() * 0.8,
        r.signed() * 0.5,
        GOO_SMOKE,
        0.9,
      );
    }
  }

  /** Acid spilling over from the puddle at (x, z) onto the cell at (tx, tz): a low splash thrown that way. */
  acidSpill(x: number, z: number, tx: number, tz: number): void {
    const r = this.rng;
    const dx = tx - x;
    const dz = tz - z;
    for (let i = this.n(6); i > 0; i--) {
      const push = 1.4 + r.next() * 1.6;
      this.smoke.emit(
        DROPLET,
        x + dx * 0.4 + r.signed() * 0.15,
        0.08,
        z + dz * 0.4 + r.signed() * 0.15,
        dx * push + r.signed() * 0.4,
        1 + r.next() * 1.4,
        dz * push + r.signed() * 0.4,
        ACID,
        0.9,
      );
    }
  }

  /** Sand kicked up by a pyramid rising out of the floor (`rising`) or sinking back into it. */
  sandPuff(x: number, z: number, rising: boolean): void {
    const r = this.rng;
    for (let i = this.n(rising ? 10 : 6); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.6 + r.next() * (rising ? 1.6 : 0.9);
      this.smoke.emit(
        SMOKE,
        x + Math.cos(a) * 0.48,
        0.08,
        z + Math.sin(a) * 0.48,
        Math.cos(a) * speed,
        0.3 + r.next() * 0.5,
        Math.sin(a) * speed,
        SAND,
        rising ? 1.1 : 0.8,
      );
    }
    if (rising) this.shake(0.08);
  }

  /** A mummy taken out by a blast: strips of linen flung about, dust and a last amber flash. */
  mummyBurst(x: number, z: number): void {
    const r = this.rng;
    for (let i = 0; i < 12; i++) {
      const a = r.next() * TAU;
      const speed = 1.2 + r.next() * 3;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.12,
        0.3 + r.next() * 0.5,
        z + Math.sin(a) * 0.12,
        Math.cos(a) * speed,
        3 + r.next() * 3.4,
        Math.sin(a) * speed,
        r.next() < 0.6 ? LINEN : LINEN_DARK,
        1 + r.next() * 0.6,
        1.3 + r.next() * 0.8,
      );
    }
    for (let i = this.n(8); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.25,
        0.3 + r.next() * 0.4,
        z + r.signed() * 0.25,
        r.signed() * 1,
        0.5 + r.next() * 0.8,
        r.signed() * 1,
        SAND,
        1.1,
      );
    }
    this.lights.flash(x, 1, z, MUMMY_GLOW, 7 * this.flashScale, 0.3);
    this.shake(0.18);
  }

  /** A floor of spikes broken by a blast: steel splinters. */
  spikesBreak(x: number, z: number): void {
    const r = this.rng;
    for (let i = 0; i < 7; i++) {
      const a = r.next() * TAU;
      const speed = 1 + r.next() * 2.4;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.2,
        0.15,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * speed,
        2.4 + r.next() * 2.6,
        Math.sin(a) * speed,
        BLADE,
        0.7 + r.next() * 0.4,
        1 + r.next() * 0.6,
      );
    }
    for (let i = this.n(6); i > 0; i--) {
      this.sparks.emit(
        EMBER,
        x + r.signed() * 0.3,
        0.15,
        z + r.signed() * 0.3,
        r.signed() * 2,
        1 + r.next() * 2,
        r.signed() * 2,
        BLADE,
        0.7,
      );
    }
  }

  /**
   * Something blinking out of one place or into another (an alien teleporting, a
   * player through a portal): a column of cyan and pink stars and a flash.
   */
  warp(x: number, z: number, arriving: boolean): void {
    const r = this.rng;
    for (let i = this.n(arriving ? 16 : 12); i > 0; i--) {
      const a = r.next() * TAU;
      const radius = 0.15 + r.next() * 0.3;
      this.sparks.emit(
        STAR,
        x + Math.cos(a) * radius,
        0.1 + r.next() * 0.9,
        z + Math.sin(a) * radius,
        -Math.sin(a) * 1.6,
        arriving ? -0.6 - r.next() : 1.6 + r.next() * 2.4,
        Math.cos(a) * 1.6,
        r.next() < 0.6 ? WARP : WARP_PINK,
        0.7 + r.next() * 0.4,
      );
    }
    this.lights.flash(x, 0.8, z, WARP, 5 * this.flashScale, 0.25);
  }

  /** An alien taken out by a blast: bits of its silver suit, a puff of cyan and a pink flash. */
  alienBurst(x: number, z: number): void {
    const r = this.rng;
    for (let i = 0; i < 12; i++) {
      const a = r.next() * TAU;
      const speed = 1.4 + r.next() * 3;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.12,
        0.35 + r.next() * 0.5,
        z + Math.sin(a) * 0.12,
        Math.cos(a) * speed,
        3.2 + r.next() * 3.4,
        Math.sin(a) * speed,
        r.next() < 0.5 ? SUIT : ALIEN_SKIN,
        0.9 + r.next() * 0.6,
        1.2 + r.next() * 0.8,
      );
    }
    for (let i = this.n(14); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1 + r.next() * 2.4;
      this.sparks.emit(
        STAR,
        x,
        0.5,
        z,
        Math.cos(a) * speed,
        1 + r.next() * 3,
        Math.sin(a) * speed,
        r.next() < 0.5 ? WARP : WARP_PINK,
        0.8,
      );
    }
    this.lights.flash(x, 1, z, WARP_PINK, 8 * this.flashScale, 0.3);
    this.shake(0.18);
  }

  /** The end of a laser shot, where the beam struck: hot pink sparks and a flash. */
  laserHit(x: number, y: number, z: number, hit: boolean): void {
    const r = this.rng;
    for (let i = this.n(hit ? 12 : 6); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1.2 + r.next() * 2.6;
      this.sparks.emit(GLINT, x, y, z, Math.cos(a) * speed, 0.6 + r.next() * 2.4, Math.sin(a) * speed, LASER, 0.9);
    }
    this.lights.flash(x, y + 0.3, z, LASER, (hit ? 6 : 3) * this.flashScale, 0.18);
  }

  /** A portal broken by a blast: the swirl collapses inwards in a burst of stars. */
  portalCollapse(x: number, z: number): void {
    const r = this.rng;
    for (let i = this.n(14); i > 0; i--) {
      const a = r.next() * TAU;
      const radius = 0.45;
      this.sparks.emit(
        STAR,
        x + Math.cos(a) * radius,
        0.1,
        z + Math.sin(a) * radius,
        -Math.cos(a) * 2.2,
        1.5 + r.next() * 2,
        -Math.sin(a) * 2.2,
        r.next() < 0.5 ? WARP : WARP_PINK,
        0.7,
      );
    }
    this.lights.flash(x, 0.5, z, WARP, 4 * this.flashScale, 0.2);
  }

  /** A robot firing: a puff of smoke and a burst of sparks from the launcher. */
  missileLaunch(x: number, y: number, z: number, dx: number, dz: number): void {
    const r = this.rng;
    for (let i = this.n(5); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x - dx * 0.1 + r.signed() * 0.1,
        y + r.signed() * 0.08,
        z - dz * 0.1 + r.signed() * 0.1,
        -dx * (0.6 + r.next()) + r.signed() * 0.4,
        0.3 + r.next() * 0.5,
        -dz * (0.6 + r.next()) + r.signed() * 0.4,
        PUFF_WHITE,
      );
    }
    for (let i = this.n(8); i > 0; i--) {
      this.sparks.emit(
        GLINT,
        x,
        y,
        z,
        dx * (1 + r.next() * 2.5) + r.signed() * 0.9,
        0.3 + r.next() * 1.4,
        dz * (1 + r.next() * 2.5) + r.signed() * 0.9,
        THRUST,
        0.7,
      );
    }
    this.lights.flash(x, y + 0.2, z, THRUST, 4 * this.flashScale, 0.16);
  }

  /** The exhaust of a missile in flight, at its tail: a spark of thrust and now and then a puff of smoke. */
  missileTrail(x: number, y: number, z: number, dx: number, dz: number, puff: boolean): void {
    const r = this.rng;
    this.sparks.emit(
      EMBER,
      x,
      y,
      z,
      -dx * 1.4 + r.signed() * 0.3,
      r.signed() * 0.3,
      -dz * 1.4 + r.signed() * 0.3,
      THRUST,
      0.8,
    );
    if (puff) {
      this.smoke.emit(SMOKE, x, y, z, r.signed() * 0.2, 0.2 + r.next() * 0.3, r.signed() * 0.2, SMOKE_GREY);
    }
  }

  /** A robot's boot meeting a charge: a clank of sparks at the foot. */
  robotKick(x: number, z: number): void {
    const r = this.rng;
    for (let i = this.n(7); i > 0; i--) {
      const a = r.next() * TAU;
      this.sparks.emit(GLINT, x, 0.2, z, Math.cos(a) * 1.8, 0.8 + r.next() * 1.6, Math.sin(a) * 1.8, HOT, 0.6);
    }
  }

  /** A robot taken out by a blast: bolts and plates of steel and orange paint, sparks and black smoke. */
  robotBurst(x: number, z: number): void {
    const r = this.rng;
    for (let i = 0; i < 14; i++) {
      const a = r.next() * TAU;
      const speed = 1.4 + r.next() * 3.2;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.12,
        0.3 + r.next() * 0.5,
        z + Math.sin(a) * 0.12,
        Math.cos(a) * speed,
        3 + r.next() * 3.6,
        Math.sin(a) * speed,
        i % 3 === 0 ? ROBOT_PAINT : i % 3 === 1 ? ROBOT_STEEL : ROBOT_DARK,
        0.9 + r.next() * 0.7,
        1.2 + r.next() * 0.8,
      );
    }
    for (let i = this.n(16); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1.2 + r.next() * 3;
      this.sparks.emit(STREAK, x, 0.45, z, Math.cos(a) * speed, 1.5 + r.next() * 3, Math.sin(a) * speed, HOT, 0.9);
    }
    for (let i = this.n(6); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.2,
        0.4 + r.next() * 0.3,
        z + r.signed() * 0.2,
        r.signed() * 0.4,
        0.6 + r.next() * 0.6,
        r.signed() * 0.4,
        ASH,
      );
    }
    this.lights.flash(x, 1, z, ORANGE, 8 * this.flashScale, 0.3);
    this.shake(0.18);
  }

  /**
   * Pulcinella taken out by a blast: scraps of its white smock and of the black
   * mask flung about, a puff of white and a shower of New Year's confetti (its
   * hat flying off is drawn with the Pulcinellas).
   */
  pulcinellaBurst(x: number, z: number): void {
    const r = this.rng;
    for (let i = 0; i < 13; i++) {
      const a = r.next() * TAU;
      const speed = 1.3 + r.next() * 3;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.12,
        0.3 + r.next() * 0.55,
        z + Math.sin(a) * 0.12,
        Math.cos(a) * speed,
        3.2 + r.next() * 3.4,
        Math.sin(a) * speed,
        i % 5 === 0 ? MASK_BLACK : i % 2 === 0 ? COSTUME : COSTUME_SHADE,
        1 + r.next() * 0.6,
        1.3 + r.next() * 0.8,
      );
    }
    for (let i = this.n(8); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.25,
        0.3 + r.next() * 0.5,
        z + r.signed() * 0.25,
        r.signed() * 1,
        0.5 + r.next() * 0.8,
        r.signed() * 1,
        PUFF_WHITE,
        1.1,
      );
    }
    for (let i = this.n(30); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.8 + r.next() * 2.4;
      this.smoke.emit(
        CONFETTI,
        x + Math.cos(a) * 0.15,
        0.6 + r.next() * 0.5,
        z + Math.sin(a) * 0.15,
        Math.cos(a) * speed,
        2.8 + r.next() * 3,
        Math.sin(a) * speed,
        r.pick(CONFETTI_COLORS),
      );
    }
    this.lights.flash(x, 1, z, GOLD, 7 * this.flashScale, 0.3);
    this.shake(0.18);
  }

  /** A player squelching into a slime puddle. */
  gooSquelch(x: number, z: number): void {
    const r = this.rng;
    for (let i = this.n(6); i > 0; i--) {
      const a = r.next() * TAU;
      this.smoke.emit(DROPLET, x, 0.08, z, Math.cos(a) * 0.9, 1.2 + r.next() * 1.2, Math.sin(a) * 0.9, SLIME, 0.9);
    }
  }

  /** A bubble of goo popping on a slime puddle that is about to give a slime back. */
  gooBubble(x: number, z: number): void {
    const r = this.rng;
    this.smoke.emit(DROPLET, x + r.signed() * 0.3, 0.05, z + r.signed() * 0.3, 0, 0.8 + r.next() * 0.8, 0, SLIME, 0.7);
  }

  /** A whole slime rising out of its puddle: the goo drawn up from the rim in a spurt, and a pink glow. */
  slimeRise(x: number, z: number): void {
    const r = this.rng;
    for (let i = this.n(10); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.5 + r.next() * 0.7;
      this.smoke.emit(
        DROPLET,
        x + Math.cos(a) * 0.4,
        0.06,
        z + Math.sin(a) * 0.4,
        -Math.cos(a) * speed,
        2 + r.next() * 2.2,
        -Math.sin(a) * speed,
        r.next() < 0.6 ? SLIME : SLIME_GLOW,
        1,
      );
    }
    this.lights.flash(x, 0.8, z, SLIME_GLOW, 4 * this.flashScale, 0.3);
  }

  /** A ghost taken out by a blast: its sheet torn to rags, cold mist, stars drawn up into the light of its soul. */
  ghostBurst(x: number, z: number): void {
    const r = this.rng;
    for (let i = 0; i < 11; i++) {
      const a = r.next() * TAU;
      const speed = 1 + r.next() * 2.6;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.14,
        0.3 + r.next() * 0.6,
        z + Math.sin(a) * 0.14,
        Math.cos(a) * speed,
        2.8 + r.next() * 3,
        Math.sin(a) * speed,
        i % 3 === 0 ? SHEET_FOLD : SHEET,
        1.1 + r.next() * 0.7,
        1.3 + r.next() * 0.8,
      );
    }
    for (let i = this.n(9); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.25,
        0.3 + r.next() * 0.5,
        z + r.signed() * 0.25,
        r.signed() * 1.1,
        0.5 + r.next() * 0.9,
        r.signed() * 1.1,
        GHOST_MIST,
        1.1,
      );
    }
    for (let i = this.n(14); i > 0; i--) {
      const a = r.next() * TAU;
      this.sparks.emit(
        STAR,
        x + Math.cos(a) * 0.55,
        0.2 + r.next() * 0.5,
        z + Math.sin(a) * 0.55,
        -Math.cos(a) * 1.4,
        1.6 + r.next() * 1.6,
        -Math.sin(a) * 1.4,
        GHOST_LIGHT,
        0.8,
      );
    }
    this.lights.flash(x, 0.8, z, GHOST_LIGHT, 7 * this.flashScale, 0.45);
  }

  /** A ghost turning see-through (`fading`), its outline blown away in mist and glints, or solid again. */
  ghostFade(x: number, z: number, fading: boolean): void {
    const r = this.rng;
    for (let i = this.n(fading ? 7 : 4); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = fading ? 0.5 + r.next() * 0.9 : -0.3;
      this.smoke.emit(
        SMOKE,
        x + Math.cos(a) * 0.3,
        0.2 + r.next() * 0.7,
        z + Math.sin(a) * 0.3,
        Math.cos(a) * speed,
        0.2 + r.next() * 0.5,
        Math.sin(a) * speed,
        GHOST_MIST,
        0.75,
      );
    }
    const count = this.n(fading ? 14 : 7);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU;
      this.sparks.emit(
        GLINT,
        x + Math.cos(a) * 0.32,
        0.15 + r.next() * 0.9,
        z + Math.sin(a) * 0.32,
        Math.cos(a) * 1.1,
        0.8 + r.next() * 1.4,
        Math.sin(a) * 1.1,
        i % 3 === 0 ? SHEET : GHOST_LIGHT,
        1,
      );
    }
    this.lights.flash(x, 0.7, z, GHOST_LIGHT, (fading ? 4 : 2.5) * this.flashScale, 0.3);
  }

  /** A wisp of cold light trailing from a see-through ghost, or rising from a soul. */
  ghostWisp(x: number, y: number, z: number): void {
    const r = this.rng;
    this.sparks.emit(
      EMBER,
      x + r.signed() * 0.24,
      y + r.signed() * 0.3,
      z + r.signed() * 0.24,
      r.signed() * 0.15,
      0.2 + r.next() * 0.4,
      r.signed() * 0.15,
      GHOST_LIGHT,
      0.7,
    );
  }

  /** A soul destroyed by a blast: the ball of light shatters into splinters of glass that rain down. */
  soulBurst(x: number, y: number, z: number): void {
    const r = this.rng;
    for (let i = this.n(18); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1.2 + r.next() * 2.6;
      this.sparks.emit(
        i % 3 === 0 ? STAR : GLINT,
        x,
        y,
        z,
        Math.cos(a) * speed,
        1 + r.next() * 3,
        Math.sin(a) * speed,
        r.next() < 0.4 ? SHEET : GHOST_LIGHT,
        1,
      );
    }
    for (let i = this.n(4); i > 0; i--) {
      this.smoke.emit(SMOKE, x, y, z, r.signed() * 0.4, 0.9 + r.next() * 0.6, r.signed() * 0.4, GHOST_MIST, 0.8);
    }
    this.sparks.emit(FLASH, x, y, z, 0, 0, 0, GHOST_LIGHT, 0.4 * this.flashScale);
    this.lights.flash(x, 0.8, z, GHOST_LIGHT, 6 * this.flashScale, 0.3);
  }

  /** A ghost brought back to life: a spiral of light climbs around the sheet as it swells out of its soul. */
  ghostRise(x: number, z: number): void {
    const r = this.rng;
    const count = Math.max(10, this.n(26));
    for (let i = 0; i < count; i++) {
      const u = i / count;
      const a = u * TAU * 2.5;
      const radius = 0.5 - 0.25 * u;
      this.sparks.emit(
        i % 4 === 0 ? STAR : EMBER,
        x + Math.cos(a) * radius,
        0.05 + u * 0.9,
        z + Math.sin(a) * radius,
        -Math.sin(a) * 1.3,
        1 + r.next() * 1.2,
        Math.cos(a) * 1.3,
        i % 4 === 0 ? SHEET : GHOST_LIGHT,
        0.9,
      );
    }
    this.lights.flash(x, 0.9, z, GHOST_LIGHT, 8 * this.flashScale, 0.5);
  }

  /** A vampire turning into mist (`rising`), its cloak blown out in rings of fog, or drawn back together. */
  vampireMist(x: number, z: number, rising: boolean): void {
    const r = this.rng;
    const puffs = this.n(rising ? 12 : 7);
    for (let i = 0; i < puffs; i++) {
      const a = (i / puffs) * TAU + r.next() * 0.4;
      const from = rising ? 0.12 : 0.62;
      const speed = rising ? 1.1 + r.next() * 0.9 : -1.1;
      this.smoke.emit(
        SMOKE,
        x + Math.cos(a) * from,
        0.12 + r.next() * 0.75,
        z + Math.sin(a) * from,
        Math.cos(a) * speed - Math.sin(a) * 0.9,
        rising ? 0.15 + r.next() * 0.3 : 0.3,
        Math.sin(a) * speed + Math.cos(a) * 0.9,
        i % 4 === 0 ? VAMPIRE_LINING : FOG,
        0.95,
      );
    }
    for (let i = this.n(rising ? 9 : 12); i > 0; i--) {
      const a = r.next() * TAU;
      this.sparks.emit(
        rising ? EMBER : GLINT,
        x + Math.cos(a) * 0.35,
        0.2 + r.next() * 0.8,
        z + Math.sin(a) * 0.35,
        Math.cos(a) * (rising ? 0.8 : -0.9),
        0.4 + r.next() * 0.8,
        Math.sin(a) * (rising ? 0.8 : -0.9),
        BLOOD_LIGHT,
        0.9,
      );
    }
    this.lights.flash(x, 0.8, z, rising ? FOG : BLOOD_LIGHT, 3.5 * this.flashScale, 0.3);
  }

  /** A shred of fog left behind by a vampire's mist, low on the floor. */
  mistWisp(x: number, z: number): void {
    const r = this.rng;
    this.smoke.emit(
      DUST,
      x + r.signed() * 0.32,
      0.1 + r.next() * 0.35,
      z + r.signed() * 0.32,
      r.signed() * 0.25,
      0.1 + r.next() * 0.2,
      r.signed() * 0.25,
      FOG,
      1,
    );
  }

  /** A vampire hit for the first time: the cloak falls apart in rags and black smoke, and a bat flies out of it. */
  batRise(x: number, z: number): void {
    const r = this.rng;
    for (let i = 0; i < 9; i++) {
      const a = r.next() * TAU;
      const speed = 1 + r.next() * 2;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.14,
        0.3 + r.next() * 0.5,
        z + Math.sin(a) * 0.14,
        Math.cos(a) * speed,
        2.4 + r.next() * 2.6,
        Math.sin(a) * speed,
        i % 3 === 0 ? VAMPIRE_LINING : VAMPIRE_CLOAK,
        1 + r.next() * 0.6,
        1.1 + r.next() * 0.7,
      );
    }
    for (let i = this.n(11); i > 0; i--) {
      const a = r.next() * TAU;
      this.smoke.emit(
        SMOKE,
        x + Math.cos(a) * 0.2,
        0.15 + r.next() * 0.6,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * 1.2,
        0.9 + r.next() * 1.1,
        Math.sin(a) * 1.2,
        i % 3 === 0 ? VAMPIRE_ASH : VAMPIRE_CLOAK,
        1.1,
      );
    }
    for (let i = this.n(12); i > 0; i--) {
      const a = r.next() * TAU;
      this.sparks.emit(EMBER, x, 0.5, z, Math.cos(a) * 1.8, 0.8 + r.next() * 1.8, Math.sin(a) * 1.8, BLOOD_LIGHT, 1.1);
    }
    this.lights.flash(x, 0.8, z, BLOOD_LIGHT, 6 * this.flashScale, 0.35);
  }

  /**
   * A bat drinks the powers of an automaton: they spill out of it in stars of
   * all their colours, and a red stream runs from it to the bat at (bx, bz).
   */
  drain(x: number, z: number, bx: number, bz: number): void {
    const r = this.rng;
    for (let i = this.n(20); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1.3 + r.next() * 1.8;
      this.sparks.emit(
        STAR,
        x,
        0.55 + r.next() * 0.3,
        z,
        Math.cos(a) * speed,
        2 + r.next() * 2.4,
        Math.sin(a) * speed,
        POWER_COLORS[i % POWER_COLORS.length]!,
        1,
      );
    }
    for (let i = this.n(14); i > 0; i--) {
      const u = r.next();
      this.sparks.emit(
        EMBER,
        lerp(x, bx, u) + r.signed() * 0.12,
        0.35 + r.next() * 0.6,
        lerp(z, bz, u) + r.signed() * 0.12,
        (bx - x) * 2,
        0.6 + r.next() * 0.9,
        (bz - z) * 2,
        BLOOD_LIGHT,
        1.2,
      );
    }
    for (let i = this.n(5); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        bx + r.signed() * 0.2,
        0.2 + r.next() * 0.6,
        bz + r.signed() * 0.2,
        r.signed() * 0.6,
        0.6 + r.next() * 0.6,
        r.signed() * 0.6,
        VAMPIRE_CLOAK,
        0.9,
      );
    }
    this.sparks.emit(FLASH, x, 0.6, z, 0, 0, 0, BLOOD_LIGHT, 0.45 * this.flashScale);
    this.lights.flash(x, 0.9, z, BLOOD_LIGHT, 8 * this.flashScale, 0.4);
  }

  /** A vampire (or its bat) gone for good: it crumbles into ash that burns red as it falls, its cape in rags. */
  vampireBurst(x: number, z: number, bat: boolean): void {
    const r = this.rng;
    const height = bat ? 0.62 : 0.55;
    for (let i = bat ? 7 : 13; i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.8 + r.next() * 2.2;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.12,
        height + r.signed() * 0.3,
        z + Math.sin(a) * 0.12,
        Math.cos(a) * speed,
        2.2 + r.next() * 2.8,
        Math.sin(a) * speed,
        i % 3 === 0 ? VAMPIRE_LINING : i % 3 === 1 ? VAMPIRE_CLOAK : VAMPIRE_ASH,
        (bat ? 0.7 : 1) + r.next() * 0.6,
        1.2 + r.next() * 0.7,
      );
    }
    for (let i = this.n(bat ? 8 : 13); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.24,
        0.15 + r.next() * height * 1.6,
        z + r.signed() * 0.24,
        r.signed() * 0.7,
        0.5 + r.next() * 1.2,
        r.signed() * 0.7,
        r.next() < 0.5 ? VAMPIRE_ASH : ASH,
        1.15,
      );
    }
    for (let i = this.n(bat ? 14 : 24); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.3 + r.next() * 1.6;
      this.sparks.emit(
        i % 5 === 0 ? STAR : EMBER,
        x + Math.cos(a) * 0.2,
        0.1 + r.next() * height * 1.7,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * speed,
        0.9 + r.next() * 1.8,
        Math.sin(a) * speed,
        r.next() < 0.7 ? BLOOD_LIGHT : ORANGE,
        1,
      );
    }
    this.lights.flash(x, 0.8, z, BLOOD_LIGHT, (bat ? 5 : 8) * this.flashScale, 0.45);
  }

  /** A bubble popping on an acid puddle. */
  acidBubble(x: number, z: number): void {
    const r = this.rng;
    this.sparks.emit(EMBER, x + r.signed() * 0.3, 0.05, z + r.signed() * 0.3, 0, 0.5 + r.next() * 0.6, 0, ACID, 0.8);
  }

  /**
   * A snowman taken out by a blast: lumps of snow flung about in a cloud of powder,
   * and everything it was dressed with - carrot, twigs, coal, scraps of its wool.
   */
  snowmanBurst(x: number, z: number): void {
    const r = this.rng;
    const chunk = (
      shape: 'shard' | 'splinter' | 'nut',
      color: Color,
      size: number,
      y: number,
      speed: number,
      life: number,
    ): void => {
      const a = r.next() * TAU;
      this.debris.spawn(
        shape,
        x + Math.cos(a) * 0.14,
        y,
        z + Math.sin(a) * 0.14,
        Math.cos(a) * speed,
        2.6 + r.next() * 3.4,
        Math.sin(a) * speed,
        color,
        size,
        life,
      );
    };
    for (let i = 0; i < 14; i++) {
      chunk(
        'shard',
        r.next() < 0.65 ? SNOW : SNOW_SHADE,
        1 + r.next() * 0.9,
        0.2 + r.next() * 0.7,
        1 + r.next() * 2.8,
        1.2,
      );
    }
    chunk('splinter', CARROT, 1.3, 0.9, 1.6, 1.9);
    for (let i = 0; i < 2; i++) chunk('splinter', TWIG, 1.4, 0.7, 2, 1.7);
    for (let i = 0; i < 3; i++) chunk('shard', WOOL_RED, 0.9, 1, 1.8, 1.7);
    for (let i = 0; i < 4; i++) chunk('nut', COAL, 0.5, 0.8, 2, 1.6);
    for (let i = this.n(16); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.6 + r.next() * 1.8;
      this.smoke.emit(
        SMOKE,
        x + Math.cos(a) * 0.2,
        0.2 + r.next() * 0.7,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * speed,
        0.4 + r.next() * 0.9,
        Math.sin(a) * speed,
        SNOW,
        1.1,
      );
    }
    this.iceSparks(x, 0.6, z, 14, 2.4);
    this.lights.flash(x, 1, z, ICE_LIGHT, 6 * this.flashScale, 0.3);
    this.shake(0.18);
  }

  /** Clods of earth thrown up from (x, z), `speed` outwards and `lift` up. */
  private clods(x: number, z: number, count: number, speed: number, lift: number): void {
    const r = this.rng;
    for (let i = 0; i < count; i++) {
      const a = r.next() * TAU;
      const v = speed * (0.4 + 0.8 * r.next());
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.2,
        0.12,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * v,
        lift * (0.6 + 0.6 * r.next()),
        Math.sin(a) * v,
        r.next() < 0.6 ? DIRT : DIRT_LIGHT,
        0.6 + r.next() * 0.7,
        0.8 + r.next() * 0.4,
      );
    }
  }

  /** A low cloud of earth around (x, z). */
  dirtPuff(x: number, z: number, amount: number): void {
    const r = this.rng;
    for (let i = this.n(amount); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.5 + r.next() * 1.1;
      this.smoke.emit(
        DUST,
        x + Math.cos(a) * 0.25,
        0.08,
        z + Math.sin(a) * 0.25,
        Math.cos(a) * speed,
        0.3 + r.next() * 0.6,
        Math.sin(a) * speed,
        DIRT_LIGHT,
        0.9,
      );
    }
  }

  /** A stroke of a mole digging itself in: earth thrown behind it, along (dx, dz). */
  dirtSpray(x: number, z: number, dx: number, dz: number): void {
    const r = this.rng;
    const side = r.signed();
    this.debris.spawn(
      'shard',
      x + dx * 0.15 + dz * side * 0.25,
      0.15,
      z + dz * 0.15 + dx * side * 0.25,
      dx * (1 + r.next() * 1.4) + dz * side,
      2 + r.next() * 1.4,
      dz * (1 + r.next() * 1.4) + dx * side,
      r.next() < 0.6 ? DIRT : DIRT_LIGHT,
      0.5 + r.next() * 0.5,
      0.7,
    );
    this.dirtPuff(x, z, 1);
  }

  /** Crumbs rolling off a mound that trembles. */
  dirtCrumbs(x: number, z: number): void {
    this.clods(x, z, 1, 0.9, 1.3);
    this.dirtPuff(x, z, 1);
  }

  /** A mole bursts out of its mound. */
  moleErupt(x: number, z: number): void {
    this.clods(x, z, 12, 2, 3.6);
    this.dirtPuff(x, z, 14);
    this.lights.flash(x, 0.8, z, LAMP_LIGHT, 4 * this.flashScale, 0.25);
    this.shake(0.12);
  }

  /** A mole taken out by a blast: tufts of fur, its helmet in pieces, a shower of earth. */
  moleBurst(x: number, z: number): void {
    const r = this.rng;
    const chunk = (shape: 'shard' | 'splinter' | 'nut', color: Color, size: number, life: number): void => {
      const a = r.next() * TAU;
      const speed = 1 + r.next() * 2.2;
      this.debris.spawn(
        shape,
        x + Math.cos(a) * 0.14,
        0.3 + r.next() * 0.6,
        z + Math.sin(a) * 0.14,
        Math.cos(a) * speed,
        2.4 + r.next() * 3,
        Math.sin(a) * speed,
        color,
        size,
        life,
      );
    };
    for (let i = 0; i < 8; i++) chunk('shard', MOLE_FUR, 1 + r.next() * 0.6, 1.2);
    for (let i = 0; i < 3; i++) chunk('shard', MOLE_PINK, 0.9, 1.3);
    for (let i = 0; i < 4; i++) chunk('shard', HELMET, 1.1, 1.8);
    chunk('nut', HELMET, 0.8, 1.8);
    this.clods(x, z, 9, 1.8, 3);
    this.dirtPuff(x, z, 14);
    this.lights.flash(x, 1, z, LAMP_LIGHT, 6 * this.flashScale, 0.3);
    this.shake(0.18);
  }

  /** The hole of a mole filling up: quietly by itself, or caving in under a blast. */
  holeFill(x: number, z: number, blown: boolean): void {
    if (blown) this.clods(x, z, 9, 1.7, 2.8);
    else this.clods(x, z, 3, 0.7, 1.2);
    this.dirtPuff(x, z, blown ? 10 : 6);
  }

  /** Glints of ice thrown out from a point. */
  private iceSparks(x: number, y: number, z: number, count: number, speed: number): void {
    const r = this.rng;
    for (let i = this.n(count); i > 0; i--) {
      const a = r.next() * TAU;
      const v = speed * (0.4 + 0.8 * r.next());
      this.sparks.emit(
        GLINT,
        x + r.signed() * 0.12,
        y + r.signed() * 0.15,
        z + r.signed() * 0.12,
        Math.cos(a) * v,
        0.8 + r.next() * speed,
        Math.sin(a) * v,
        ICE_LIGHT,
        0.9,
      );
    }
  }

  /** Powder kicked up from the floor: a snowman landing from a hop, feet sliding over ice. */
  snowPuff(x: number, z: number, amount: number): void {
    const r = this.rng;
    for (let i = this.n(amount); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.5 + r.next() * 0.6;
      this.smoke.emit(
        DUST,
        x + Math.cos(a) * 0.22,
        0.06,
        z + Math.sin(a) * 0.22,
        Math.cos(a) * speed,
        0.25 + r.next() * 0.4,
        Math.sin(a) * speed,
        SNOW,
        0.6,
      );
    }
  }

  /** The powder a snowball sheds as it flies along (dx, dz). */
  snowTrail(x: number, y: number, z: number, dx: number, dz: number): void {
    const r = this.rng;
    this.smoke.emit(
      DUST,
      x + r.signed() * 0.05,
      y + r.signed() * 0.05,
      z + r.signed() * 0.05,
      -dx * 0.5 + r.signed() * 0.25,
      -0.1 + r.next() * 0.3,
      -dz * 0.5 + r.signed() * 0.25,
      SNOW,
      0.45,
    );
    if (r.next() < 0.5) this.sparks.emit(GLINT, x, y, z, r.signed() * 0.6, 0.4, r.signed() * 0.6, ICE_LIGHT, 0.55);
  }

  /** A snowball flying along (dx, dz) bursts: a splash of snow thrown back, or a puff of steam when a flame `melted` it. */
  snowballBurst(x: number, y: number, z: number, dx: number, dz: number, melted: boolean): void {
    const r = this.rng;
    if (melted) {
      for (let i = this.n(7); i > 0; i--) {
        this.smoke.emit(
          SMOKE,
          x + r.signed() * 0.15,
          y,
          z + r.signed() * 0.15,
          r.signed() * 0.5,
          1.2,
          r.signed() * 0.5,
          PUFF_WHITE,
          0.7,
        );
      }
      for (let i = this.n(6); i > 0; i--) {
        this.smoke.emit(DROPLET, x, y, z, r.signed() * 1.6, 1 + r.next(), r.signed() * 1.6, WATER, 0.7);
      }
      return;
    }
    for (let i = this.n(11); i > 0; i--) {
      const side = r.signed();
      const back = 0.4 + r.next() * 1.6;
      this.smoke.emit(
        DUST,
        x,
        y + r.signed() * 0.1,
        z,
        -dx * back + dz * side * 1.8,
        0.4 + r.next() * 1.5,
        -dz * back + dx * side * 1.8,
        SNOW,
        0.9,
      );
    }
    for (let i = 0; i < 4; i++) {
      const side = r.signed();
      this.debris.spawn(
        'shard',
        x,
        y,
        z,
        -dx * (0.6 + r.next()) + dz * side * 1.6,
        1.4 + r.next() * 1.6,
        -dz * (0.6 + r.next()) + dx * side * 1.6,
        SNOW,
        0.5 + r.next() * 0.3,
        0.8,
      );
    }
    this.iceSparks(x, y, z, 6, 1.6);
  }

  /** An automaton caught by a snowball: frost shoots up around it as the block of ice closes. */
  freeze(x: number, z: number): void {
    const r = this.rng;
    const count = Math.max(10, this.n(20));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU;
      this.sparks.emit(
        GLINT,
        x + Math.cos(a) * 0.42,
        0.1 + r.next() * 0.9,
        z + Math.sin(a) * 0.42,
        Math.cos(a) * 0.6,
        1.2 + r.next() * 1.6,
        Math.sin(a) * 0.6,
        i % 3 === 0 ? PUFF_WHITE : ICE_LIGHT,
        1.2,
      );
    }
    this.snowPuff(x, z, 6);
    this.lights.flash(x, 1, z, ICE_LIGHT, 6 * this.flashScale, 0.3);
  }

  /** The block of ice around an automaton flying to pieces. */
  iceShatter(x: number, z: number): void {
    const r = this.rng;
    for (let i = 0; i < 11; i++) {
      const a = r.next() * TAU;
      const speed = 1.4 + r.next() * 2.2;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.32,
        0.2 + r.next() * 0.8,
        z + Math.sin(a) * 0.32,
        Math.cos(a) * speed,
        1.6 + r.next() * 2.6,
        Math.sin(a) * speed,
        r.next() < 0.7 ? ICE : SNOW,
        0.8 + r.next() * 0.6,
        0.9 + r.next() * 0.5,
      );
    }
    this.iceSparks(x, 0.6, z, 16, 2.6);
    this.shake(0.05);
  }

  /** A slab of ice melted by a blast: splinters of it and a cloud of steam. */
  iceBreak(x: number, z: number): void {
    const r = this.rng;
    for (let i = 0; i < 6; i++) {
      const a = r.next() * TAU;
      const speed = 1 + r.next() * 2;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.2,
        0.1,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * speed,
        2 + r.next() * 2.2,
        Math.sin(a) * speed,
        ICE,
        0.7 + r.next() * 0.4,
        0.9,
      );
    }
    for (let i = this.n(6); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.3,
        0.1,
        z + r.signed() * 0.3,
        r.signed() * 0.4,
        1,
        r.signed() * 0.4,
        PUFF_WHITE,
        0.8,
      );
    }
    this.iceSparks(x, 0.15, z, 7, 1.8);
  }

  /** Under the feet of an automaton sliding along (dx, dz): shavings of ice thrown to its sides. */
  iceSpray(x: number, z: number, dx: number, dz: number): void {
    const r = this.rng;
    const side = r.next() < 0.5 ? -1 : 1;
    this.sparks.emit(
      GLINT,
      x - dx * 0.2 + dz * side * 0.12,
      0.06,
      z - dz * 0.2 + dx * side * 0.12,
      -dx * 0.8 + dz * side * 1.4,
      0.7 + r.next() * 0.8,
      -dz * 0.8 + dx * side * 1.4,
      ICE_LIGHT,
      0.8,
    );
    if (r.next() < 0.5) this.snowPuff(x - dx * 0.2, z - dz * 0.2, 1);
  }

  /** A glint on a slab of ice. */
  iceGlint(x: number, z: number): void {
    const r = this.rng;
    this.sparks.emit(GLINT, x + r.signed() * 0.3, 0.06, z + r.signed() * 0.3, 0, 0.12, 0, PUFF_WHITE, 0.8);
  }

  /** The shield bubble bursting: a ring of pale shards of light. */
  shieldPop(x: number, y: number, z: number, light: Color): void {
    const count = Math.max(8, this.n(18));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU;
      const up = this.rng.signed() * 1.6;
      this.sparks.emit(
        GLINT,
        x + Math.cos(a) * 0.45,
        y + up * 0.2,
        z + Math.sin(a) * 0.45,
        Math.cos(a) * 3.2,
        up + 0.8,
        Math.sin(a) * 3.2,
        i % 3 === 0 ? light : PUFF_WHITE,
        1.3,
      );
    }
    this.sparks.emit(FLASH, x, y, z, 0, 0, 0, PUFF_WHITE, 0.5);
  }

  /** Fountain of sparks around the winner. */
  celebrationBurst(x: number, y: number, z: number, color: Color, light: Color): void {
    const r = this.rng;
    for (let i = this.n(22); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1.2 + r.next() * 2.8;
      this.sparks.emit(
        r.next() < 0.6 ? STAR : STREAK,
        x,
        y,
        z,
        Math.cos(a) * speed,
        3.5 + r.next() * 3.5,
        Math.sin(a) * speed,
        r.next() < 0.6 ? color : light,
        1.1,
      );
    }
    this.lights.flash(x, y + 0.6, z, color, 9 * this.flashScale, 0.5);
  }

  // ───────────────────────────── adventure ─────────────────────────────

  /** A blast striking the enemy generator: chips of its body, sparks of its glow, a flash. */
  generatorHit(x: number, y: number, z: number, palette: readonly Color[], glow: Color): void {
    const r = this.rng;
    for (let i = 0; i < 6; i++) {
      const a = r.next() * TAU;
      const speed = 1.2 + r.next() * 2.2;
      this.debris.spawn(
        'shard',
        x + Math.cos(a) * 0.3,
        y * (0.5 + r.next() * 0.8),
        z + Math.sin(a) * 0.3,
        Math.cos(a) * speed,
        2.4 + r.next() * 2.6,
        Math.sin(a) * speed,
        palette[i % palette.length]!,
        0.8 + r.next() * 0.5,
        1.1 + r.next() * 0.6,
      );
    }
    for (let i = this.n(16); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 1.4 + r.next() * 3;
      this.sparks.emit(GLINT, x, y, z, Math.cos(a) * speed, 1 + r.next() * 3, Math.sin(a) * speed, glow, 1.1);
    }
    this.lights.flash(x, y + 0.4, z, glow, 9 * this.flashScale, 0.25);
    this.shake(0.14);
  }

  /** The enemy generator destroyed: a burst of chunks, a column of its glow, smoke and a big flash. */
  generatorBurst(x: number, y: number, z: number, palette: readonly Color[], glow: Color): void {
    const r = this.rng;
    for (let i = 0; i < 22; i++) {
      const a = r.next() * TAU;
      const speed = 1.6 + r.next() * 3.6;
      this.debris.spawn(
        i % 4 === 0 ? 'nut' : 'shard',
        x + Math.cos(a) * 0.2,
        0.2 + r.next() * y * 1.2,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * speed,
        3.4 + r.next() * 4.2,
        Math.sin(a) * speed,
        palette[i % palette.length]!,
        1.1 + r.next() * 0.8,
        1.6 + r.next() * 0.8,
      );
    }
    for (let i = this.n(34); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.6 + r.next() * 2.6;
      this.sparks.emit(
        r.next() < 0.5 ? STAR : STREAK,
        x + Math.cos(a) * 0.2,
        y * r.next(),
        z + Math.sin(a) * 0.2,
        Math.cos(a) * speed,
        2.5 + r.next() * 5.5,
        Math.sin(a) * speed,
        r.next() < 0.25 ? HOT : glow,
        1.2,
      );
    }
    for (let i = this.n(12); i > 0; i--) {
      this.smoke.emit(
        SMOKE,
        x + r.signed() * 0.35,
        0.3 + r.next() * 0.6,
        z + r.signed() * 0.35,
        r.signed() * 0.9,
        0.7 + r.next() * 1.1,
        r.signed() * 0.9,
        r.next() < 0.5 ? ASH : SMOKE_GREY,
        1.4,
      );
    }
    _mixed.copy(glow).lerp(HOT, 0.3).multiplyScalar(this.flashScale);
    this.sparks.emit(FLASH, x, y, z, 0, 0, 0, _mixed, 1.5);
    this.lights.flash(x, y + 0.8, z, glow, 26 * this.flashScale, 0.6);
    this.shake(0.55);
  }

  /** The generator sending out an enemy: a stream of stars from its core (x0, y, z0) to the cell (x1, z1). */
  enemySpawn(x0: number, y: number, z0: number, x1: number, z1: number, glow: Color): void {
    const r = this.rng;
    for (let i = this.n(14); i > 0; i--) {
      const t = r.next();
      this.sparks.emit(
        STAR,
        lerp(x0, x1, t) + r.signed() * 0.12,
        lerp(y, 0.25, t) + r.next() * 0.2,
        lerp(z0, z1, t) + r.signed() * 0.12,
        (x1 - x0) * 1.2 + r.signed() * 0.4,
        1 + r.next() * 1.6,
        (z1 - z0) * 1.2 + r.signed() * 0.4,
        glow,
        0.8,
      );
    }
    for (let i = this.n(7); i > 0; i--) {
      const a = r.next() * TAU;
      this.smoke.emit(
        DUST,
        x1 + Math.cos(a) * 0.25,
        0.1,
        z1 + Math.sin(a) * 0.25,
        Math.cos(a) * 1.1,
        0.4 + r.next() * 0.4,
        Math.sin(a) * 1.1,
        SMOKE_GREY,
        0.9,
      );
    }
    this.lights.flash(x1, 0.8, z1, glow, 5 * this.flashScale, 0.25);
  }

  /** A mote of the generator's glow drawn into its core at (x, y, z) while it charges. */
  generatorMote(x: number, y: number, z: number, glow: Color): void {
    const r = this.rng;
    const a = r.next() * TAU;
    const d = 0.55 + r.next() * 0.35;
    this.sparks.emit(
      GLINT,
      x + Math.cos(a) * d,
      y + r.signed() * 0.35,
      z + Math.sin(a) * d,
      -Math.cos(a) * d * 3.2,
      1.4,
      -Math.sin(a) * d * 3.2,
      glow,
      0.7,
    );
  }

  /** A wisp of smoke and a stray spark from a damaged generator. */
  generatorWisp(x: number, y: number, z: number, glow: Color): void {
    const r = this.rng;
    this.smoke.emit(
      SMOKE,
      x + r.signed() * 0.2,
      y,
      z + r.signed() * 0.2,
      r.signed() * 0.2,
      0.7,
      r.signed() * 0.2,
      ASH,
      0.6,
    );
    if (r.next() < 0.5) {
      this.sparks.emit(
        GLINT,
        x + r.signed() * 0.25,
        y,
        z + r.signed() * 0.25,
        r.signed() * 1.2,
        1.5,
        r.signed() * 1.2,
        glow,
        0.6,
      );
    }
  }

  /** Dust (or sand, or soil) puffing up from a trap's cell; `swirl` 0..1 turns the puff into a whirl. */
  trapDust(x: number, z: number, color: Color, amount: number, swirl = 0): void {
    const r = this.rng;
    for (let i = this.n(amount); i > 0; i--) {
      const a = r.next() * TAU;
      const d = 0.15 + r.next() * 0.3;
      const out = 0.4 + r.next() * 0.8;
      this.smoke.emit(
        DUST,
        x + Math.cos(a) * d,
        0.06,
        z + Math.sin(a) * d,
        Math.cos(a) * out * (1 - swirl) - Math.sin(a) * swirl * 1.6,
        0.3 + r.next() * 0.7,
        Math.sin(a) * out * (1 - swirl) + Math.cos(a) * swirl * 1.6,
        color,
        0.8,
      );
    }
  }

  /** Sparks of a trap: embers and glints thrown from a point. */
  trapSparks(x: number, y: number, z: number, color: Color, count: number, up = 1.5): void {
    const r = this.rng;
    for (let i = this.n(count); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.6 + r.next() * 1.6;
      this.sparks.emit(
        r.next() < 0.5 ? EMBER : GLINT,
        x + r.signed() * 0.1,
        y,
        z + r.signed() * 0.1,
        Math.cos(a) * speed,
        up * (0.5 + r.next()),
        Math.sin(a) * speed,
        color,
        0.8,
      );
    }
  }

  /** Flames licking along a dragon's fire jet, from (x, y, z) heading (dx, dz) for `length` tiles. */
  fireJet(x: number, y: number, z: number, dx: number, dz: number, length: number): void {
    const r = this.rng;
    for (let i = this.n(5); i > 0; i--) {
      const t = r.next() * length;
      this.sparks.emit(
        EMBER,
        x + dx * t + r.signed() * 0.18,
        y + r.signed() * 0.12,
        z + dz * t + r.signed() * 0.18,
        dx * 3 + r.signed() * 0.6,
        0.6 + r.next() * 1.2,
        dz * 3 + r.signed() * 0.6,
        r.next() < 0.35 ? HOT : ORANGE,
        1.2,
      );
    }
    if (r.next() < 0.5) {
      const t = r.next() * length;
      this.smoke.emit(SMOKE, x + dx * t, y + 0.25, z + dz * t, dx * 0.5, 0.9, dz * 0.5, SMOKE_GREY, 0.7);
    }
  }

  // ───────────────────────────── arena ─────────────────────────────

  /** Something heavy hitting the water under the pier. */
  splash(x: number, y: number, z: number): void {
    const r = this.rng;
    for (let i = this.n(7); i > 0; i--) {
      const a = r.next() * TAU;
      const speed = 0.8 + r.next() * 1.8;
      this.smoke.emit(
        DROPLET,
        x + Math.cos(a) * 0.2,
        y + 0.05,
        z + Math.sin(a) * 0.2,
        Math.cos(a) * speed,
        3 + r.next() * 3.5,
        Math.sin(a) * speed,
        WATER,
      );
    }
    this.smoke.emit(DUST, x, y + 0.1, z, 0, 0.4, 0, WATER, 1.6);
  }
}
