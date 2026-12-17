/**
 * Shared bits of the worlds of the adventure: they have no festival around the
 * stage, so their own props carry the lights - candles, crystals, screens - as
 * unlit vertex-coloured parts (bright enough to bloom at the highest quality)
 * with a soft additive halo each, which reads as "lit" with or without bloom.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { POINT_SIZE_SCALE } from '../../core/camera';
import { paintingToTexture } from '../../core/canvas';
import { mergeParts } from '../../core/model';
import type { ResourceBag } from '../../core/resources';
import { paintSoftDot } from '../painters';

const _color = new Color();

/** Unlit vertex-coloured material: for flames, crystals, screens and light strips. */
export function glowMaterial(bag: ResourceBag): MeshBasicMaterial {
  return bag.add(new MeshBasicMaterial({ vertexColors: true }));
}

/** Multiplies the vertex colours of a part: above 1 they bloom at the highest quality. */
export function brighten(geometry: BufferGeometry, factor: number): BufferGeometry {
  const color = geometry.getAttribute('color');
  for (let i = 0; i < color.count; i++) {
    color.setXYZ(i, color.getX(i) * factor, color.getY(i) * factor, color.getZ(i) * factor);
  }
  return geometry;
}

/** The halo texture of a kit (owned by the kit's bag). */
export function haloTexture(bag: ResourceBag): Texture {
  return bag.add(paintingToTexture(paintSoftDot(64, 0.45)));
}

/** A soft halo around a light, in world units. */
export interface Halo {
  x: number;
  y: number;
  z: number;
  color: number;
  /** 0..1 */
  strength: number;
}

/** What a world puts around its stage, gathered while building and turned into a few meshes at the end. */
export class Dressing {
  /** Lit, vertex-coloured parts: one merged mesh that casts and receives shadows. */
  readonly solid: BufferGeometry[] = [];
  /** Unlit parts. */
  readonly glowing: BufferGeometry[] = [];
  readonly halos: Halo[] = [];

  halo(x: number, y: number, z: number, color: number, strength = 1): void {
    this.halos.push({ x, y, z, color, strength });
  }

  /** The meshes of the dressing; everything it creates goes into the round's bag. */
  build(roundBag: ResourceBag, plain: Material, glow: Material, halo: Texture, haloSize: number): Object3D[] {
    const objects: Object3D[] = [];
    if (this.solid.length > 0) {
      const mesh = new Mesh(roundBag.add(mergeParts(this.solid)), plain);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      objects.push(mesh);
    }
    if (this.glowing.length > 0) {
      objects.push(new Mesh(roundBag.add(mergeParts(this.glowing)), glow));
    }
    if (this.halos.length > 0) {
      const positions = new Float32Array(this.halos.length * 3);
      const colors = new Float32Array(this.halos.length * 3);
      this.halos.forEach((h, i) => {
        positions.set([h.x, h.y, h.z], i * 3);
        _color.set(h.color).multiplyScalar(0.55 * h.strength);
        colors.set([_color.r, _color.g, _color.b], i * 3);
      });
      const geometry = roundBag.add(new BufferGeometry());
      geometry.setAttribute('position', new BufferAttribute(positions, 3));
      geometry.setAttribute('color', new BufferAttribute(colors, 3));
      const material = roundBag.add(
        new PointsMaterial({
          map: halo,
          size: haloSize * POINT_SIZE_SCALE,
          sizeAttenuation: true,
          vertexColors: true,
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      const points = new Points(geometry, material);
      points.renderOrder = 12;
      points.frustumCulled = false;
      objects.push(points);
    }
    return objects;
  }
}
