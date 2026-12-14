/**
 * Soft dark discs on the floor under characters, charges and pickups. They
 * replace real-time shadows on the lowest quality level.
 */
import {
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  type Scene,
  type Texture,
} from 'three';

const CAPACITY = 96;
const _matrix = new Matrix4();

export class BlobShadows {
  private readonly scene: Scene;
  private readonly mesh: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;
  private count = 0;
  enabled = false;

  constructor(scene: Scene, softDot: Texture) {
    this.scene = scene;
    const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const material = new MeshBasicMaterial({
      map: softDot,
      color: 0x0c0720,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    this.mesh = new InstancedMesh(geometry, material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Starts a new frame: every blob must be added again. */
  begin(): void {
    this.count = 0;
  }

  add(x: number, z: number, diameter: number): void {
    if (!this.enabled || this.count >= CAPACITY) return;
    _matrix.makeScale(diameter, 1, diameter).setPosition(x, 0.012, z);
    this.mesh.setMatrixAt(this.count++, _matrix);
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count > 0) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
