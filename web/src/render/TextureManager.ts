import * as THREE from 'three';

export interface ManagedTexture {
  texture: THREE.Texture;
  vramBytes: number;
  width: number;
  height: number;
}

export const MAX_WEB_TEXTURE_SIZE = 4096;
// 256 MB holds permanent 4K Stars (42.7 MB) + Sun (10.7 MB) + rings (1.5 MB)
// plus 4K Earth (42.7 + 10.7 R8 clouds + 42.7 night = 96 MB) + Moon (~10-42 MB)
// with headroom, while evicting older bodies in LRU order across a full tour.
export const DEFAULT_VRAM_BUDGET = 256 * 1024 * 1024;

export class TextureManager {
  readonly fallback: THREE.DataTexture;
  totalVramBytes = 0;
  readonly vramBudget: number;
  private readonly maxSize: number;
  private readonly maxAnisotropy: number;

  constructor(renderer: THREE.WebGLRenderer, vramBudget = DEFAULT_VRAM_BUDGET) {
    this.vramBudget = vramBudget;
    this.maxSize = Math.min(MAX_WEB_TEXTURE_SIZE, renderer.capabilities.maxTextureSize || MAX_WEB_TEXTURE_SIZE);
    this.maxAnisotropy = Math.max(1, renderer.capabilities.getMaxAnisotropy());

    const px = new Uint8Array([204, 204, 204, 255]);
    this.fallback = new THREE.DataTexture(px, 1, 1, THREE.RGBAFormat);
    this.fallback.colorSpace = THREE.SRGBColorSpace;
    this.fallback.minFilter = THREE.NearestFilter;
    this.fallback.magFilter = THREE.NearestFilter;
    this.fallback.generateMipmaps = false;
    this.fallback.needsUpdate = true;
  }

  async load(url: string, srgb = true, singleChannel = false): Promise<ManagedTexture> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} loading texture ${url}`);
    const blob = await res.blob();

    // Decode first to inspect dimensions, then downscale if > 4096 or GPU limit.
    let bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
    let w = bitmap.width;
    let h = bitmap.height;
    if (w > this.maxSize || h > this.maxSize) {
      const scale = this.maxSize / Math.max(w, h);
      const nw = Math.max(1, Math.round(w * scale));
      const nh = Math.max(1, Math.round(h * scale));
      bitmap.close();
      bitmap = await createImageBitmap(blob, {
        imageOrientation: 'flipY',
        premultiplyAlpha: 'none',
        resizeWidth: nw,
        resizeHeight: nh,
        resizeQuality: 'high',
      });
      w = bitmap.width;
      h = bitmap.height;
    }

    if (singleChannel && !srgb) {
      // Upload Earth's cloud mask as R8 (1 byte/texel instead of 4).
      const canvas = typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(w, h)
        : Object.assign(document.createElement('canvas'), { width: w, height: h });
      const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
      if (!ctx) {
        bitmap.close();
        throw new Error('2D canvas context unavailable for single-channel extraction');
      }
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const rgba = ctx.getImageData(0, 0, w, h).data;
      const red = new Uint8Array(w * h);
      for (let i = 0; i < red.length; ++i) red[i] = rgba[i * 4];

      const tex = new THREE.DataTexture(red, w, h, THREE.RedFormat, THREE.UnsignedByteType);
      tex.internalFormat = 'R8';
      tex.unpackAlignment = 1;
      tex.flipY = false; // already flipped via createImageBitmap({ imageOrientation: 'flipY' })
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = this.maxAnisotropy;
      tex.needsUpdate = true;

      const vramBytes = Math.floor((w * h * 1 * 4) / 3);
      this.totalVramBytes += vramBytes;
      return { texture: tex, vramBytes, width: w, height: h };
    }

    const tex = new THREE.Texture(bitmap);
    tex.flipY = false; // ImageBitmap already flipped via imageOrientation: 'flipY'
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;

    const vramBytes = Math.floor((w * h * 4 * 4) / 3);
    this.totalVramBytes += vramBytes;
    return { texture: tex, vramBytes, width: w, height: h };
  }

  release(entry: ManagedTexture): void {
    const img = entry.texture.image as ImageBitmap | undefined;
    if (img && typeof img.close === 'function') img.close();
    entry.texture.dispose();
    this.totalVramBytes = Math.max(0, this.totalVramBytes - entry.vramBytes);
  }
}
