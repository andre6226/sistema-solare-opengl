import * as THREE from 'three';
import { icrfToWorld } from '../astro/AstronomicalData';
import { clamp, DEG2RAD, mat3MulVec, type Vec3 } from '../math/dvec3';
import { SKY_LINES_FRAG, SKY_LINES_VERT } from './shaders';

export interface ScreenMarker {
  name: string;
  x: number;
  y: number;
  radius: number;
  dotAlpha: number;
  labelAlpha: number;
  prominence: number;
  color: [number, number, number];
}

interface SkyLabelItem {
  dirWorld: Vec3;
  alpha: number;
  name: string;
}

function directionFromRaDec(raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}

// Star names, constellation figures and constellation names (matching SolarSystem/SkyLabels.hpp).
export class SkyLabels {
  showStarNames = true;
  showConstellations = true;
  readonly linesMesh: THREE.LineSegments | null;
  private readonly material: THREE.RawShaderMaterial | null;
  private readonly starNames: SkyLabelItem[];
  private readonly constellationNames: SkyLabelItem[];

  private constructor(
    linesMesh: THREE.LineSegments | null,
    material: THREE.RawShaderMaterial | null,
    starNames: SkyLabelItem[],
    constellationNames: SkyLabelItem[],
  ) {
    this.linesMesh = linesMesh;
    this.material = material;
    this.starNames = starNames;
    this.constellationNames = constellationNames;
  }

  static async load(url: string): Promise<SkyLabels> {
    const starNames: SkyLabelItem[] = [];
    const constellationNames: SkyLabelItem[] = [];
    const segments: number[] = [];
    const toWorld = icrfToWorld();

    try {
      const res = await fetch(url);
      if (res.ok) {
        const text = await res.text();
        for (const rawLine of text.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line) continue;
          const kind = line[0];
          const rest = line.slice(1).trim();
          if (kind === 'L') {
            const p = rest.split(/\s+/);
            if (p.length >= 4) {
              const a = directionFromRaDec(Number(p[0]), Number(p[1]));
              const b = directionFromRaDec(Number(p[2]), Number(p[3]));
              segments.push(a[0], a[1], a[2], b[0], b[1], b[2]);
            }
          } else if (kind === 'S') {
            const m = /^(\S+)\s+(\S+)\s+(\S+)\s+(.+)$/.exec(rest);
            if (m) {
              const dir = mat3MulVec(toWorld, directionFromRaDec(Number(m[1]), Number(m[2])));
              const mag = Number(m[3]);
              starNames.push({ dirWorld: dir, alpha: clamp(0.85 - 0.12 * mag, 0.3, 0.85), name: m[4].trim() });
            }
          } else if (kind === 'C') {
            const m = /^(\S+)\s+(\S+)\s+(.+)$/.exec(rest);
            if (m) {
              const dir = mat3MulVec(toWorld, directionFromRaDec(Number(m[1]), Number(m[2])));
              constellationNames.push({ dirWorld: dir, alpha: 0.55, name: m[3].trim() });
            }
          }
        }
      }
    } catch {
      // Graceful degradation if sky_labels.txt is absent.
    }

    if (segments.length === 0) {
      return new SkyLabels(null, null, starNames, constellationNames);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('aDir', new THREE.BufferAttribute(new Float32Array(segments), 3));
    const icrf = new THREE.Matrix3().fromArray(toWorld);

    const mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: SKY_LINES_VERT,
      fragmentShader: SKY_LINES_FRAG,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      uniforms: {
        uView: { value: new THREE.Matrix4() },
        uProjection: { value: new THREE.Matrix4() },
        uIcrfToWorld: { value: icrf },
        uColor: { value: new THREE.Vector4(0.2, 0.32, 0.55, 0.45) },
      },
    });
    const lines = new THREE.LineSegments(geom, mat);
    lines.frustumCulled = false;
    return new SkyLabels(lines, mat, starNames, constellationNames);
  }

  updateUniforms(view: THREE.Matrix4, projection: THREE.Matrix4): void {
    if (!this.linesMesh || !this.material) return;
    this.linesMesh.visible = this.showConstellations;
    this.material.uniforms.uView.value.copy(view);
    this.material.uniforms.uProjection.value.copy(projection);
  }

  collect(
    view: THREE.Matrix4,
    projection: THREE.Matrix4,
    cameraPos: THREE.Vector3,
    targetRadius: number,
    width: number,
    height: number,
    out: ScreenMarker[],
  ): void {
    out.length = 0;
    const ve = view.elements;
    const pe = projection.elements;
    const camLenSq = cameraPos.lengthSq();
    const targetRSq = targetRadius * targetRadius;

    const addList = (list: SkyLabelItem[], color: [number, number, number], radius: number) => {
      for (const l of list) {
        const dx = l.dirWorld[0], dy = l.dirWorld[1], dz = l.dirWorld[2];
        // Occluded by focused target at (0,0,0).
        const t = -(cameraPos.x * dx + cameraPos.y * dy + cameraPos.z * dz);
        if (t > 0 && camLenSq - t * t < targetRSq) continue;

        // mat3(view) * dir
        const vx = ve[0] * dx + ve[4] * dy + ve[8] * dz;
        const vy = ve[1] * dx + ve[5] * dy + ve[9] * dz;
        const vz = ve[2] * dx + ve[6] * dy + ve[10] * dz;
        // projection * vec4(v, 1)
        const cx = pe[0] * vx + pe[4] * vy + pe[8] * vz + pe[12];
        const cy = pe[1] * vx + pe[5] * vy + pe[9] * vz + pe[13];
        const cw = pe[3] * vx + pe[7] * vy + pe[11] * vz + pe[15];
        if (cw <= 0) continue;
        const ndcX = cx / cw;
        const ndcY = cy / cw;
        if (Math.abs(ndcX) > 1 || Math.abs(ndcY) > 1) continue;

        out.push({
          name: l.name,
          x: (ndcX * 0.5 + 0.5) * width,
          y: (0.5 - ndcY * 0.5) * height,
          radius,
          dotAlpha: 0,
          labelAlpha: l.alpha,
          prominence: 0,
          color,
        });
      }
    };

    if (this.showConstellations) addList(this.constellationNames, [0.45, 0.60, 0.85], 0);
    if (this.showStarNames) addList(this.starNames, [0.80, 0.82, 0.88], 3);
  }
}
