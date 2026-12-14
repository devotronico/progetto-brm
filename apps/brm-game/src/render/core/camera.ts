/**
 * The camera rig. It owns the three poses of the game - the fitted 'game' view,
 * the 'attract' orbit and the celebration close-up - eases between them, and
 * adds the screen shake on top.
 */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { CameraMode, ViewInsets } from '../../contracts';
import { DEG, clamp, easeInOutCubic } from './math';

/** The box that the 'game' view keeps on screen: the grid, walls included, up to the tallest prop. */
export interface ArenaBounds {
  halfX: number;
  halfZ: number;
  height: number;
}

const FOV = 32;
/**
 * Factor that turns a size in world units into the `size` of a PointsMaterial:
 * three.js attenuates points as if the field of view were 90 degrees.
 */
export const POINT_SIZE_SCALE = 1 / Math.tan((FOV * DEG) / 2);
const GAME_PITCH = 60 * DEG;
const ATTRACT_PITCH = 31 * DEG;
/** Orbit speed in radians per second: one turn takes about 80 seconds. */
const ATTRACT_SPEED = 0.078;
const CELEBRATE_PITCH = 41 * DEG;
const CELEBRATE_DISTANCE = 10.5;
/** Fraction of the shorter viewport side kept free around the arena. */
const MARGIN = 0.022;
const MODE_BLEND_SECONDS = 1.5;
const CELEBRATE_BLEND_SECONDS = 2.2;
const SHAKE_DECAY = 1.7;
const SHAKE_ANGLE = 0.9 * DEG;
const SHAKE_SHIFT = 0.11;

class Pose {
  readonly position = new Vector3();
  readonly quaternion = new Quaternion();

  copy(other: Pose): this {
    this.position.copy(other.position);
    this.quaternion.copy(other.quaternion);
    return this;
  }
}

const _right = new Vector3();
const _up = new Vector3();
const _forward = new Vector3();
const _axisX = new Vector3(1, 0, 0);
const _axisY = new Vector3(0, 1, 0);
const _quatPitch = new Quaternion();
const _quatShake = new Quaternion();
const _corner = new Vector3();

/** Orientation of a camera turned `yaw` around the vertical and looking down by `pitch`. */
function orient(out: Quaternion, yaw: number, pitch: number): Quaternion {
  return out.setFromAxisAngle(_axisY, yaw).multiply(_quatPitch.setFromAxisAngle(_axisX, -pitch));
}

export class CameraRig {
  readonly camera = new PerspectiveCamera(FOV, 1, 0.5, 420);

  private mode: CameraMode = 'game';
  private width = 1;
  private height = 1;
  private readonly insets: ViewInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  private readonly bounds: ArenaBounds = { halfX: 7.5, halfZ: 6.5, height: 1 };

  private readonly gamePose = new Pose();
  private readonly target = new Pose();
  private readonly from = new Pose();
  /** The eased pose, before the shake is applied. */
  private readonly current = new Pose();
  private blend = 1;
  private blendSeconds = MODE_BLEND_SECONDS;
  private placed = false;

  private orbit = 0.6;
  private readonly focus = new Vector3();
  private focused = false;
  private focusTime = 0;

  private shakeEnabled = true;
  private shakeScale = 1;
  private trauma = 0;
  private shakeTime = 0;

  setViewport(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.solveGamePose();
  }

  setInsets(insets: ViewInsets): void {
    this.insets.top = Math.max(0, insets.top);
    this.insets.right = Math.max(0, insets.right);
    this.insets.bottom = Math.max(0, insets.bottom);
    this.insets.left = Math.max(0, insets.left);
    this.solveGamePose();
  }

  /**
   * Frames a new arena. The camera cuts to it when it was resting on the previous
   * framing, and eases over when it was elsewhere (a celebration close-up).
   */
  setArena(bounds: ArenaBounds): void {
    const resized =
      bounds.halfX !== this.bounds.halfX || bounds.halfZ !== this.bounds.halfZ || bounds.height !== this.bounds.height;
    this.bounds.halfX = bounds.halfX;
    this.bounds.halfZ = bounds.halfZ;
    this.bounds.height = bounds.height;
    const wasFocused = this.focused;
    this.focused = false;
    this.solveGamePose();
    if (!this.placed) return;
    if (wasFocused || this.blend < 1 || (resized && this.mode === 'attract')) this.startBlend(MODE_BLEND_SECONDS);
  }

  setMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.focused = false;
    if (this.placed) this.startBlend(MODE_BLEND_SECONDS);
  }

  /** Eases in on a world position (the winner); the framing goes back to the mode's own on the next arena. */
  celebrate(x: number, y: number, z: number): void {
    this.focus.set(x, y, z);
    this.focused = true;
    this.focusTime = 0;
    if (this.placed) this.startBlend(CELEBRATE_BLEND_SECONDS);
  }

  /** Moves the celebration focus (the winner hops around while it dances). */
  moveFocus(x: number, y: number, z: number): void {
    if (this.focused) this.focus.set(x, y, z);
  }

  setShakeEnabled(enabled: boolean): void {
    this.shakeEnabled = enabled;
    if (!enabled) this.trauma = 0;
  }

  /** Scales every shake from now on (reduced motion keeps only a hint of it). */
  setShakeScale(scale: number): void {
    this.shakeScale = clamp(scale, 0, 1);
    this.trauma = Math.min(this.trauma, this.shakeScale);
  }

  /** Adds camera shake; `amount` is in "trauma" units, 1 being the strongest shake there is. */
  addShake(amount: number): void {
    if (this.shakeEnabled) this.trauma = Math.min(this.shakeScale, this.trauma + amount * this.shakeScale);
  }

  /** Current shake, in trauma units (0 = none). */
  get shakeLevel(): number {
    return this.trauma;
  }

  /** Stops any shake at once (new round). */
  calm(): void {
    this.trauma = 0;
  }

  update(dt: number): void {
    if (this.focused) {
      this.focusTime += dt;
      const yaw = Math.sin(this.focusTime * 0.35) * 0.16;
      orient(this.target.quaternion, yaw, CELEBRATE_PITCH);
      _forward.set(0, 0, -1).applyQuaternion(this.target.quaternion);
      this.target.position.copy(this.focus).addScaledVector(_forward, -CELEBRATE_DISTANCE);
    } else if (this.mode === 'game') {
      this.target.copy(this.gamePose);
    } else {
      this.orbit += ATTRACT_SPEED * dt;
      this.solveOrbitPose(this.target);
    }

    if (!this.placed) {
      this.placed = true;
      this.blend = 1;
    }
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendSeconds);
      const k = easeInOutCubic(this.blend);
      this.current.position.lerpVectors(this.from.position, this.target.position, k);
      this.current.quaternion.slerpQuaternions(this.from.quaternion, this.target.quaternion, k);
    } else {
      this.current.copy(this.target);
    }

    const camera = this.camera;
    camera.position.copy(this.current.position);
    camera.quaternion.copy(this.current.quaternion);
    if (this.trauma > 0) {
      this.shakeTime += dt;
      const t = this.shakeTime;
      const power = this.trauma * this.trauma;
      const angle = SHAKE_ANGLE * power;
      _quatShake.setFromAxisAngle(_axisX, Math.sin(t * 53.1 + 1.3) * angle);
      camera.quaternion.multiply(_quatShake);
      _quatShake.setFromAxisAngle(_forward.set(0, 0, 1), Math.sin(t * 41.7) * angle * 0.8);
      camera.quaternion.multiply(_quatShake);
      camera.position.x += (Math.sin(t * 47.3) + Math.sin(t * 71.9 + 2.1) * 0.5) * SHAKE_SHIFT * power;
      camera.position.y += (Math.sin(t * 59.9 + 0.7) + Math.sin(t * 83.3) * 0.5) * SHAKE_SHIFT * power;
      this.trauma = Math.max(0, this.trauma - SHAKE_DECAY * dt);
    }
    camera.updateMatrixWorld();
  }

  /**
   * Where the arena box lands on screen with the camera as it is now, in CSS px
   * from the top-left corner, next to the viewport and its insets (for the
   * sandbox checks of the framing).
   */
  frameOf(): {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
    insets: ViewInsets;
  } {
    const { bounds, width, height } = this;
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (let i = 0; i < 8; i++) {
      _corner.set(
        (i & 1) === 0 ? -bounds.halfX : bounds.halfX,
        (i & 2) === 0 ? 0 : bounds.height,
        (i & 4) === 0 ? -bounds.halfZ : bounds.halfZ,
      );
      _corner.project(this.camera);
      const x = ((_corner.x + 1) / 2) * width;
      const y = ((1 - _corner.y) / 2) * height;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { left, top, right, bottom, width, height, insets: { ...this.insets } };
  }

  private startBlend(seconds: number): void {
    this.from.copy(this.current);
    this.blend = 0;
    this.blendSeconds = seconds;
  }

  /**
   * Finds the closest camera position, for the fixed orientation of the 'game'
   * view, from which every corner of the arena box projects inside the viewport
   * minus the insets. With the orientation fixed, each side of that rectangle is
   * a linear constraint on the position, so the tightest fit has a closed form:
   * the depth comes from whichever of the horizontal and the vertical pair is
   * the more demanding, and the arena is centred along the other one.
   */
  private solveGamePose(): void {
    const pose = this.gamePose;
    orient(pose.quaternion, 0, GAME_PITCH);
    _right.set(1, 0, 0).applyQuaternion(pose.quaternion);
    _up.set(0, 1, 0).applyQuaternion(pose.quaternion);
    _forward.set(0, 0, -1).applyQuaternion(pose.quaternion);

    const { width, height, insets, bounds } = this;
    const margin = Math.min(width, height) * MARGIN;
    // Safe rectangle in normalised device coordinates; it never collapses below a fifth of the viewport.
    let left = -1 + (2 * (insets.left + margin)) / width;
    let right = 1 - (2 * (insets.right + margin)) / width;
    let bottom = -1 + (2 * (insets.bottom + margin)) / height;
    let top = 1 - (2 * (insets.top + margin)) / height;
    if (right - left < 0.4) {
      const mid = clamp((left + right) / 2, -0.8, 0.8);
      left = mid - 0.2;
      right = mid + 0.2;
    }
    if (top - bottom < 0.4) {
      const mid = clamp((bottom + top) / 2, -0.8, 0.8);
      bottom = mid - 0.2;
      top = mid + 0.2;
    }
    const tanV = Math.tan((FOV * DEG) / 2);
    const tanH = tanV * (width / height);

    let maxRight = -Infinity;
    let minLeft = Infinity;
    let maxTop = -Infinity;
    let minBottom = Infinity;
    for (let i = 0; i < 8; i++) {
      _corner.set(
        (i & 1) === 0 ? -bounds.halfX : bounds.halfX,
        (i & 2) === 0 ? 0 : bounds.height,
        (i & 4) === 0 ? -bounds.halfZ : bounds.halfZ,
      );
      const qx = _corner.dot(_right);
      const qy = _corner.dot(_up);
      const qz = _corner.dot(_forward);
      maxRight = Math.max(maxRight, qx - right * tanH * qz);
      minLeft = Math.min(minLeft, qx - left * tanH * qz);
      maxTop = Math.max(maxTop, qy - top * tanV * qz);
      minBottom = Math.min(minBottom, qy - bottom * tanV * qz);
    }
    const depth = Math.min(
      (minLeft - maxRight) / ((right - left) * tanH),
      (minBottom - maxTop) / ((top - bottom) * tanV),
    );
    const x = (maxRight + right * tanH * depth + minLeft + left * tanH * depth) / 2;
    const y = (maxTop + top * tanV * depth + minBottom + bottom * tanV * depth) / 2;
    pose.position.set(0, 0, 0).addScaledVector(_right, x).addScaledVector(_up, y).addScaledVector(_forward, depth);
  }

  /** A low orbit that keeps the arena filling the frame whatever the aspect ratio. */
  private solveOrbitPose(pose: Pose): void {
    const { bounds } = this;
    orient(pose.quaternion, this.orbit, ATTRACT_PITCH);
    _forward.set(0, 0, -1).applyQuaternion(pose.quaternion);
    const tanV = Math.tan((FOV * DEG) / 2);
    const tanH = tanV * (this.width / this.height);
    const radius = Math.hypot(bounds.halfX, bounds.halfZ) * 0.74;
    const distance = Math.max(radius / tanH, (radius * Math.sin(ATTRACT_PITCH) + bounds.height) / tanV) * 1.04;
    pose.position.set(0, 0.2, 0).addScaledVector(_forward, -distance);
  }
}
