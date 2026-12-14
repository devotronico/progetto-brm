/** Anything that owns GPU memory: geometries, materials, textures, render targets, instanced meshes. */
export interface Disposable {
  dispose(): void;
}

/**
 * Collects GPU resources so that a whole group (one round, one theme, the whole
 * renderer) can be released with a single call.
 */
export class ResourceBag implements Disposable {
  private readonly items: Disposable[] = [];

  add<T extends Disposable>(item: T): T {
    this.items.push(item);
    return item;
  }

  dispose(): void {
    for (let i = this.items.length - 1; i >= 0; i--) this.items[i]!.dispose();
    this.items.length = 0;
  }
}
