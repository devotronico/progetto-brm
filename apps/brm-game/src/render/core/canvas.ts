import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';

export interface Painting {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

export function createPainting(width: number, height = width): Painting {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D non disponibile');
  return { canvas, ctx };
}

export interface TextureOptions {
  /** Tile the texture (RepeatWrapping) instead of clamping it. */
  repeat?: boolean;
  anisotropy?: number;
  /** Disable for textures that are always shown at about their native size. */
  mipmaps?: boolean;
}

/** Wraps a painted canvas into an sRGB colour texture. */
export function paintingToTexture(painting: Painting, options: TextureOptions = {}): CanvasTexture {
  const texture = new CanvasTexture(painting.canvas);
  texture.colorSpace = SRGBColorSpace;
  const wrap = options.repeat ? RepeatWrapping : ClampToEdgeWrapping;
  texture.wrapS = wrap;
  texture.wrapT = wrap;
  texture.anisotropy = options.anisotropy ?? 1;
  if (options.mipmaps === false) {
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
  }
  return texture;
}
