import * as THREE from 'three';
import { eclipticToWorld } from '../astro/AstronomicalData';
import { BELT_FRAG, BELT_VERT } from './shaders';

// ~58,000 numbered main-belt asteroids solved per vertex on the GPU (matching AsteroidBelt.hpp).
export class AsteroidBelt {
  readonly mesh: THREE.Points;
  private readonly material: THREE.RawShaderMaterial;
  private readonly epochJd: number;

  private constructor(mesh: THREE.Points, material: THREE.RawShaderMaterial, epochJd: number) {
    this.mesh = mesh;
    this.material = material;
    this.epochJd = epochJd;
  }

  static async load(url: string): Promise<AsteroidBelt | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 20) return null;
      const view = new DataView(buf);
      let magic = '';
      for (let i = 0; i < 8; ++i) magic += String.fromCharCode(view.getUint8(i));
      const epochJd = view.getFloat64(8, true);
      const count = view.getInt32(16, true);
      if (magic !== 'BELTKEP1' || count <= 0 || buf.byteLength < 20 + count * 28) return null;

      const raw = new Float32Array(buf, 20, count * 7);
      const elems = new Float32Array(count * 4);
      const phase = new Float32Array(count * 3);
      for (let i = 0; i < count; ++i) {
        const b = i * 7;
        elems[i * 4] = raw[b];
        elems[i * 4 + 1] = raw[b + 1];
        elems[i * 4 + 2] = raw[b + 2];
        elems[i * 4 + 3] = raw[b + 3];
        phase[i * 3] = raw[b + 4];
        phase[i * 3 + 1] = raw[b + 5];
        phase[i * 3 + 2] = raw[b + 6];
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('aElements', new THREE.BufferAttribute(elems, 4));
      geom.setAttribute('aPhase', new THREE.BufferAttribute(phase, 3));

      const ecl = new THREE.Matrix3().fromArray(eclipticToWorld());

      const mat = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: BELT_VERT,
        fragmentShader: BELT_FRAG,
        depthTest: true,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneFactor,
        blendEquation: THREE.AddEquation,
        uniforms: {
          uView: { value: new THREE.Matrix4() },
          uProjection: { value: new THREE.Matrix4() },
          uSunPos: { value: new THREE.Vector3() },
          uDaysSinceEpoch: { value: 0 },
          uEclipticToWorld: { value: ecl },
          uBeltAlpha: { value: 0 },
          uPixelRatio: { value: 1 },
        },
      });

      const points = new THREE.Points(geom, mat);
      points.frustumCulled = false;
      points.visible = false;
      return new AsteroidBelt(points, mat, epochJd);
    } catch {
      return null;
    }
  }

  updateUniforms(
    view: THREE.Matrix4,
    projection: THREE.Matrix4,
    sunPos: THREE.Vector3,
    jdTdb: number,
    alpha: number,
    pixelRatio: number,
  ): void {
    this.mesh.visible = alpha > 0;
    if (alpha <= 0) return;
    this.material.uniforms.uView.value.copy(view);
    this.material.uniforms.uProjection.value.copy(projection);
    this.material.uniforms.uSunPos.value.copy(sunPos);
    this.material.uniforms.uDaysSinceEpoch.value = jdTdb - this.epochJd;
    this.material.uniforms.uBeltAlpha.value = alpha;
    this.material.uniforms.uPixelRatio.value = pixelRatio;
  }
}
