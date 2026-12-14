/**
 * The fixed lights of the stage: a soft sky/ground fill, a warm key light from
 * the front left (the only shadow caster) and a coloured rim from behind.
 */
import { DirectionalLight, HemisphereLight, Matrix4, Vector3, type Scene } from 'three';
import { damp } from '../core/math';
import type { QualityProfile } from '../core/quality';
import type { LightPalette, StageLayout } from './themeKit';

/** Direction the key light comes from. */
const KEY_FROM = new Vector3(-0.52, 1, 0.6).normalize();
const RIM_FROM = new Vector3(0.65, 0.55, -0.8).normalize();
const KEY_DISTANCE = 40;

const _view = new Matrix4();
const _corner = new Vector3();
const _origin = new Vector3();
const _up = new Vector3(0, 1, 0);

export class StageLighting {
  private readonly scene: Scene;
  private readonly hemi = new HemisphereLight(0xffffff, 0xffffff, 1);
  private readonly key = new DirectionalLight(0xffffff, 1);
  private readonly rim = new DirectionalLight(0xffffff, 1);
  private palette: LightPalette | null = null;
  private mood = 1;
  private moodTarget = 1;

  constructor(scene: Scene) {
    this.scene = scene;
    this.key.position.copy(KEY_FROM).multiplyScalar(KEY_DISTANCE);
    this.rim.position.copy(RIM_FROM).multiplyScalar(KEY_DISTANCE);
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.035;
    scene.add(this.hemi, this.key, this.key.target, this.rim, this.rim.target);
  }

  setTheme(palette: LightPalette): void {
    this.palette = palette;
    this.hemi.color.setHex(palette.hemiSky);
    this.hemi.groundColor.setHex(palette.hemiGround);
    this.key.color.setHex(palette.keyColor);
    this.rim.color.setHex(palette.rimColor);
    this.apply();
  }

  /** 1 is the normal lighting; lower values dim the stage (a round that ends in a draw). */
  setMood(level: number, immediately = false): void {
    this.moodTarget = level;
    if (immediately) {
      this.mood = level;
      this.apply();
    }
  }

  update(dt: number): void {
    if (this.mood === this.moodTarget) return;
    this.mood = damp(this.mood, this.moodTarget, 2.2, dt);
    if (Math.abs(this.mood - this.moodTarget) < 0.002) this.mood = this.moodTarget;
    this.apply();
  }

  private apply(): void {
    const palette = this.palette;
    if (!palette) return;
    this.hemi.intensity = palette.hemiIntensity * (0.45 + 0.55 * this.mood);
    this.key.intensity = palette.keyIntensity * this.mood;
    this.rim.intensity = palette.rimIntensity * this.mood;
  }

  setShadows(profile: QualityProfile): void {
    const { key } = this;
    const sizeChanged = key.shadow.mapSize.x !== profile.shadowMapSize;
    if (key.castShadow === profile.shadows && !sizeChanged) return;
    key.castShadow = profile.shadows;
    if (profile.shadows) {
      key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      key.shadow.radius = profile.shadowRadius;
    }
    // The old map has the wrong size (or is no longer needed): it is rebuilt on demand.
    key.shadow.map?.dispose();
    key.shadow.map = null;
  }

  /** Fits the shadow frustum of the key light around the stage of the current round. */
  fit(layout: StageLayout, propHeight: number): void {
    const camera = this.key.shadow.camera;
    _view.lookAt(this.key.position, _origin, _up).setPosition(this.key.position).invert();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < 8; i++) {
      _corner
        .set(
          (i & 1) === 0 ? -layout.outerX : layout.outerX,
          (i & 2) === 0 ? -0.4 : propHeight + 1.2,
          (i & 4) === 0 ? -layout.outerZ : layout.outerZ,
        )
        .applyMatrix4(_view);
      minX = Math.min(minX, _corner.x);
      maxX = Math.max(maxX, _corner.x);
      minY = Math.min(minY, _corner.y);
      maxY = Math.max(maxY, _corner.y);
      minZ = Math.min(minZ, _corner.z);
      maxZ = Math.max(maxZ, _corner.z);
    }
    camera.left = minX - 0.3;
    camera.right = maxX + 0.3;
    camera.bottom = minY - 0.3;
    camera.top = maxY + 0.3;
    // The camera looks down its negative Z axis.
    camera.near = Math.max(0.5, -maxZ - 1);
    camera.far = -minZ + 1;
    camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.scene.remove(this.hemi, this.key, this.key.target, this.rim, this.rim.target);
    this.key.shadow.map?.dispose();
    this.key.shadow.map = null;
    this.hemi.dispose();
    this.key.dispose();
    this.rim.dispose();
  }
}
