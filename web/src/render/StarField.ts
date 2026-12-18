import * as THREE from 'three';
import { icrfToWorld } from '../astro/AstronomicalData';
import { STARS_FRAG, STARS_VERT } from './shaders';

// Yale Bright Star Catalogue (~9,096 stars) rendered at infinity with proper motion & Gaussian PSF.
export class StarField {
  readonly mesh: THREE.Points | null = null;
  private readonly material: THREE.RawShaderMaterial | null = null;

  private constructor(mesh: THREE.Points, material: THREE.RawShaderMaterial) {
    this.mesh = mesh;
    this.material = material;
  }

  static async load(url: string): Promise<StarField | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 12) return null;
      const view = new DataView(buf);
      let magic = '';
      for (let i = 0; i < 8; ++i) magic += String.fromCharCode(view.getUint8(i));
      const count = view.getInt32(8, true);
      if (magic !== 'STARS001' || count <= 0 || buf.byteLength < 12 + count * 40) return null;

      const raw = new Float32Array(buf, 12, count * 10);
      const dir = new Float32Array(count * 3);
      const pm = new Float32Array(count * 3);
      const mag = new Float32Array(count);
      const color = new Float32Array(count * 3);
      for (let i = 0; i < count; ++i) {
        const b = i * 10;
        dir[i * 3] = raw[b]; dir[i * 3 + 1] = raw[b + 1]; dir[i * 3 + 2] = raw[b + 2];
        pm[i * 3] = raw[b + 3]; pm[i * 3 + 1] = raw[b + 4]; pm[i * 3 + 2] = raw[b + 5];
        mag[i] = raw[b + 6];
        color[i * 3] = raw[b + 7]; color[i * 3 + 1] = raw[b + 8]; color[i * 3 + 2] = raw[b + 9];
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
      geom.setAttribute('aPm', new THREE.BufferAttribute(pm, 3));
      geom.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
      geom.setAttribute('aColor', new THREE.BufferAttribute(color, 3));

      const icrf = new THREE.Matrix3().fromArray(icrfToWorld());

      const mat = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: STARS_VERT,
        fragmentShader: STARS_FRAG,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendEquation: THREE.AddEquation,
        uniforms: {
          uView: { value: new THREE.Matrix4() },
          uProjection: { value: new THREE.Matrix4() },
          uIcrfToWorld: { value: icrf },
          uYearsSinceJ2000: { value: 0 },
          uPixelRatio: { value: 1 },
        },
      });

      const points = new THREE.Points(geom, mat);
      points.frustumCulled = false;
      return new StarField(points, mat);
    } catch {
      return null;
    }
  }

  updateUniforms(view: THREE.Matrix4, projection: THREE.Matrix4, yearsSinceJ2000: number, pixelRatio: number): void {
    if (!this.material) return;
    this.material.uniforms.uView.value.copy(view);
    this.material.uniforms.uProjection.value.copy(projection);
    this.material.uniforms.uYearsSinceJ2000.value = yearsSinceJ2000;
    this.material.uniforms.uPixelRatio.value = pixelRatio;
  }
}
