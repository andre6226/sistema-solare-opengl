import * as THREE from 'three';
import { clamp, smoothstep } from '../math/dvec3';

export interface TravelTarget {
  readonly name: string;
  readonly worldPosition: THREE.Vector3;
  readonly scale: number;
}

export interface TravelPose {
  position: THREE.Vector3;
  forward: THREE.Vector3;
  fov: number;
}

export function travelRemaining(s: number, L: number, r1: number): number {
  return clamp(r1 * (Math.pow((0.5 * L + r1) / r1, 2.0 - 2.0 * s) - 1.0), 0.0, L);
}

export function travelDistance(s: number, L: number, r0: number, r1: number): number {
  if (s <= 0.5) return Math.min(L, r0 * (Math.pow((0.5 * L + r0) / r0, 2.0 * s) - 1.0));
  return L - travelRemaining(s, L, r1);
}

// Cinematic flight ported 1:1 from SolarSystem/Travel.hpp.
export class Travel<T extends TravelTarget = TravelTarget> {
  private from: T | null = null;
  private to: T | null = null;
  private readonly startOffset = new THREE.Vector3();
  private readonly lookStart = new THREE.Vector3(0, 0, -1);
  private readonly endDir = new THREE.Vector3(0, 0, 1);
  private endDist = 1.0;
  private duration = 5.0;
  private t = 0.0;

  active(): boolean { return this.from !== null; }
  origin(): T | null { return this.from; }
  destination(): T | null { return this.to; }
  arrivalDirection(): THREE.Vector3 { return this.endDir.clone(); }
  pastHalfway(): boolean { return this.eased() >= 0.5; }
  arrived(): boolean { return this.t >= 1.0; }
  stop(): void { this.from = null; this.to = null; }

  start(a: T, b: T, cameraPos: THREE.Vector3, cameraForward: THREE.Vector3, sunPos: THREE.Vector3): void {
    this.from = a;
    this.to = b;
    this.t = 0.0;
    this.startOffset.subVectors(cameraPos, a.worldPosition);
    this.lookStart.copy(cameraForward).normalize();

    const approach = new THREE.Vector3().subVectors(cameraPos, b.worldPosition).normalize();
    const toSun = new THREE.Vector3().subVectors(sunPos, b.worldPosition);
    const lit = toSun.length() < 1.0 ? approach.clone() : toSun.normalize();
    const half = new THREE.Vector3().addVectors(approach, lit);
    if (half.length() > 1e-3) {
      this.endDir.copy(half).normalize();
    } else {
      this.endDir.copy(lit);
    }
    this.endDist = 4.0 * b.scale;
    const endPoint = b.worldPosition.clone().addScaledVector(this.endDir, this.endDist);
    const L = endPoint.distanceTo(cameraPos);
    this.duration = clamp(2.0 + 0.4 * Math.log(Math.max(L / this.endDist, 1.0)), 3.0, 9.0);
  }

  step(realDelta: number): TravelPose {
    this.t = Math.min(1.0, this.t + realDelta / this.duration);
    return this.pose();
  }

  pose(): TravelPose {
    const s = this.eased();
    const from = this.from!;
    const to = this.to!;
    const p0 = from.worldPosition.clone().add(this.startOffset);
    const p1 = to.worldPosition.clone().addScaledVector(this.endDir, this.endDist);
    const leg = new THREE.Vector3().subVectors(p1, p0);
    const L = leg.length();

    const position = p1.clone();
    if (L > 0) {
      const dir = leg.divideScalar(L);
      if (s <= 0.5) {
        const d = travelDistance(s, L, Math.max(1.0, this.startOffset.length()), this.endDist);
        position.copy(p0).addScaledVector(dir, d);
      } else {
        const rem = travelRemaining(s, L, this.endDist);
        position.copy(p1).addScaledVector(dir, -rem);
      }
    }

    const toB = new THREE.Vector3().subVectors(to.worldPosition, position).normalize();
    const w = smoothstep(0.0, 0.35, this.t);
    const forward = slerpVec3(this.lookStart, toB, w);
    const cruise = Math.sin(Math.PI * s);
    return { position, forward, fov: 45.0 + 20.0 * cruise * cruise };
  }

  private eased(): number {
    return this.t * this.t * (3.0 - 2.0 * this.t);
  }
}

function slerpVec3(a: THREE.Vector3, b: THREE.Vector3, w: number): THREE.Vector3 {
  const d = clamp(a.dot(b), -1.0, 1.0);
  const angle = Math.acos(d);
  if (angle < 1e-4) return b.clone();
  const perp = b.clone().addScaledVector(a, -d);
  if (perp.length() < 1e-4) {
    const axis = Math.abs(a.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    perp.crossVectors(a, axis);
  }
  perp.normalize();
  return a.clone().multiplyScalar(Math.cos(angle * w)).addScaledVector(perp, Math.sin(angle * w));
}
