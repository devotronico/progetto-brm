/**
 * A fixed handful of shadow-less point lights that are lent to explosions for a
 * fraction of a second. They stay in the scene at zero intensity when idle, so
 * the number of lights seen by the shaders never changes (no recompiles).
 */
import { PointLight, type Color, type Scene } from 'three';

const LIGHT_COUNT = 3;

interface Flash {
  light: PointLight;
  peak: number;
  age: number;
  duration: number;
}

export class FlashLights {
  private readonly scene: Scene;
  private readonly flashes: Flash[] = [];

  constructor(scene: Scene) {
    this.scene = scene;
    for (let i = 0; i < LIGHT_COUNT; i++) {
      const light = new PointLight(0xffffff, 0, 9, 1.4);
      light.position.set(0, 1.4, 0);
      scene.add(light);
      this.flashes.push({ light, peak: 0, age: 1, duration: 1 });
    }
  }

  /** Lights up the dimmest pooled light at a position; it decays over `duration` seconds. */
  flash(x: number, y: number, z: number, color: Color, intensity: number, duration: number): void {
    let pick = this.flashes[0]!;
    for (const f of this.flashes) {
      if (f.light.intensity < pick.light.intensity) pick = f;
    }
    if (pick.light.intensity > intensity) return;
    pick.light.position.set(x, y, z);
    pick.light.color.copy(color);
    pick.light.intensity = intensity;
    pick.peak = intensity;
    pick.age = 0;
    pick.duration = duration;
  }

  update(dt: number): void {
    for (const f of this.flashes) {
      if (f.light.intensity <= 0) continue;
      f.age += dt;
      const t = 1 - f.age / f.duration;
      f.light.intensity = t > 0 ? f.peak * t * t : 0;
    }
  }

  clear(): void {
    for (const f of this.flashes) f.light.intensity = 0;
  }

  dispose(): void {
    for (const f of this.flashes) {
      this.scene.remove(f.light);
      f.light.dispose();
    }
    this.flashes.length = 0;
  }
}
