import * as THREE from 'three';
import { evaluateOrbitVertex } from '../astro/AstronomicalData';
import { isMinorBody, orbitFade } from '../astro/Orbits';
import { TWO_PI, v3Add, v3Sub } from '../math/dvec3';
import type { CelestialBody } from '../scene/CelestialBody';
import { ORBIT_FRAG, ORBIT_VERT } from './shaders';

export const enum OrbitMode {
  Planets = 0,
  All = 1,
  None = 2,
}

const NUM_SEGMENTS = 180;

interface OrbitSlot {
  line: THREE.LineLoop;
  positions: Float32Array;
  material: THREE.RawShaderMaterial;
}

// Orbit line renderer ported 1:1 from SolarSystem/OrbitRenderer.hpp with logarithmic depth
// and zero-sagitta alignment (vertex 0 sits at the body's current eccentric anomaly E(t)).
export class OrbitRenderer {
  readonly group = new THREE.Group();
  mode: OrbitMode = OrbitMode.Planets;
  private readonly slots: OrbitSlot[] = [];

  toggle(): OrbitMode {
    this.mode = ((this.mode + 1) % 3) as OrbitMode;
    return this.mode;
  }

  isVisible(): boolean { return this.mode !== OrbitMode.None; }
  showsMinorBodies(): boolean { return this.mode === OrbitMode.All; }

  static shouldRenderOrbit(
    body: CelestialBody,
    currentTarget: CelestialBody | null,
    sun: CelestialBody | null,
    minorBodies: boolean,
  ): boolean {
    if (!body.navigable || body === sun || body === currentTarget) return false;
    const parent = body.parent;
    if (!parent) return false;
    if (!body.data || body.data.orbit.a0 <= 0) return false;

    if (parent === sun) {
      return minorBodies || !isMinorBody(body.name, true);
    }
    if (!currentTarget || currentTarget === sun) return false;
    if (currentTarget === parent) return true;
    const targetParent = currentTarget.parent;
    if (targetParent && targetParent !== sun && targetParent === parent) return true;
    return false;
  }

  private getSlot(index: number): OrbitSlot {
    while (this.slots.length <= index) {
      const positions = new Float32Array(NUM_SEGMENTS * 3);
      const geom = new THREE.BufferGeometry();
      const attr = new THREE.BufferAttribute(positions, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geom.setAttribute('position', attr);

      const material = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: ORBIT_VERT,
        fragmentShader: ORBIT_FRAG,
        depthTest: true,
        depthWrite: false,
        transparent: true,
        uniforms: {
          uView: { value: new THREE.Matrix4() },
          uProjection: { value: new THREE.Matrix4() },
          uOrbitColor: { value: new THREE.Vector4(1, 1, 1, 0.22) },
        },
      });
      const line = new THREE.LineLoop(geom, material);
      line.frustumCulled = false;
      line.visible = false;
      this.group.add(line);
      this.slots.push({ line, positions, material });
    }
    return this.slots[index];
  }

  update(
    bodies: readonly CelestialBody[],
    sun: CelestialBody | null,
    currentTarget: CelestialBody | null,
    view: THREE.Matrix4,
    projection: THREE.Matrix4,
    viewKm: number,
  ): void {
    let used = 0;
    if (this.isVisible()) {
      const origin = currentTarget ? currentTarget.exactPosition : ([0, 0, 0] as const);
      const step = TWO_PI / NUM_SEGMENTS;
      const minorBodies = this.showsMinorBodies();

      for (const body of bodies) {
        if (!OrbitRenderer.shouldRenderOrbit(body, currentTarget, sun, minorBodies)) continue;
        const basis = body.orbitBasis;
        if (basis.a_km <= 0) continue;
        const fade = orbitFade(viewKm, basis.a_km);
        if (fade <= 0) continue;

        const parentExact = body.parent ? body.parent.exactPosition : ([0, 0, 0] as const);
        const shift = v3Add(v3Sub(parentExact, origin), basis.focus_world);

        const slot = this.getSlot(used++);
        const pos = slot.positions;
        for (let k = 0; k < NUM_SEGMENTS; ++k) {
          const vRel = evaluateOrbitVertex(basis, basis.E_rad + k * step);
          pos[k * 3] = shift[0] + vRel[0];
          pos[k * 3 + 1] = shift[1] + vRel[1];
          pos[k * 3 + 2] = shift[2] + vRel[2];
        }
        (slot.line.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        slot.material.uniforms.uView.value.copy(view);
        slot.material.uniforms.uProjection.value.copy(projection);
        slot.material.uniforms.uOrbitColor.value.set(body.tint[0], body.tint[1], body.tint[2], 0.22 * fade);
        slot.line.visible = true;
      }
    }

    for (let i = used; i < this.slots.length; ++i) {
      this.slots[i].line.visible = false;
    }
  }
}
