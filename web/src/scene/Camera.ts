import * as THREE from 'three';
import { clamp, DEG2RAD, RAD2DEG } from '../math/dvec3';

// Orbital camera matching SolarSystem/Camera.hpp (spherical coordinates around target).
export class OrbitCamera {
  distance: number;
  azimuth: number;   // degrees
  elevation: number; // degrees, clamped [-89, 89]

  minDistance = 1.0;
  maxDistance = 3.0e10;
  nearPlane = 0.1;
  farPlane = 3.0e10;
  fieldOfView = 45.0;

  private static readonly SENSITIVITY = 0.4;
  private static readonly ZOOM_FACTOR = 0.9;

  private readonly _pos = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _view = new THREE.Matrix4();
  private readonly _proj = new THREE.Matrix4();

  constructor(initialDistance = 4.0, initialAzimuth = 0.0, initialElevation = 20.0) {
    this.distance = initialDistance;
    this.azimuth = initialAzimuth;
    this.elevation = initialElevation;
  }

  rotate(deltaX: number, deltaY: number): void {
    this.azimuth -= deltaX * OrbitCamera.SENSITIVITY;
    this.elevation = clamp(this.elevation + deltaY * OrbitCamera.SENSITIVITY, -89.0, 89.0);
  }

  focusOn(targetRadius: number): void {
    this.minDistance = 1.1 * targetRadius;
    this.maxDistance = 1.5e10;
    this.nearPlane = Math.max(0.01, targetRadius * 0.01);
    this.farPlane = 3.0e10;
    this.distance = clamp(4.0 * targetRadius, this.minDistance, this.maxDistance);
  }

  setDistance(d: number): void {
    this.distance = clamp(d, this.minDistance, this.maxDistance);
  }

  setDirection(fromTarget: THREE.Vector3, azimuthOffset = 0, elevationOffset = 0): void {
    const len = fromTarget.length();
    if (len <= 0) return;
    const ux = fromTarget.x / len;
    const uy = clamp(fromTarget.y / len, -1, 1);
    const uz = fromTarget.z / len;
    this.azimuth = Math.atan2(ux, uz) * RAD2DEG + azimuthOffset;
    this.elevation = clamp(Math.asin(uy) * RAD2DEG + elevationOffset, -89.0, 89.0);
  }

  zoom(amount: number): void {
    this.distance = clamp(this.distance * Math.pow(OrbitCamera.ZOOM_FACTOR, amount), this.minDistance, this.maxDistance);
  }

  getPosition(target: THREE.Vector3, out = this._pos): THREE.Vector3 {
    const az = this.azimuth * DEG2RAD;
    const el = this.elevation * DEG2RAD;
    const cosEl = Math.cos(el);
    out.set(
      target.x + this.distance * cosEl * Math.sin(az),
      target.y + this.distance * Math.sin(el),
      target.z + this.distance * cosEl * Math.cos(az),
    );
    return out;
  }

  getViewMatrix(target: THREE.Vector3, out = this._view): THREE.Matrix4 {
    const eye = this.getPosition(target, this._pos);
    return makeLookAt(eye, target, this._up, out);
  }

  getProjectionMatrix(aspectRatio: number, out = this._proj): THREE.Matrix4 {
    return makePerspective(this.fieldOfView * DEG2RAD, aspectRatio, this.nearPlane, this.farPlane, out);
  }
}

// Right-handed view matrix matching glm::lookAt(eye, center, up).
export function makeLookAt(
  eye: THREE.Vector3,
  center: THREE.Vector3,
  up: THREE.Vector3,
  out: THREE.Matrix4,
): THREE.Matrix4 {
  let fx = center.x - eye.x, fy = center.y - eye.y, fz = center.z - eye.z;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;

  let sx = fy * up.z - fz * up.y;
  let sy = fz * up.x - fx * up.z;
  let sz = fx * up.y - fy * up.x;
  const sl = Math.hypot(sx, sy, sz) || 1;
  sx /= sl; sy /= sl; sz /= sl;

  const ux = sy * fz - sz * fy;
  const uy = sz * fx - sx * fz;
  const uz = sx * fy - sy * fx;

  const e = out.elements;
  e[0] = sx;  e[4] = sy;  e[8]  = sz;  e[12] = -(sx * eye.x + sy * eye.y + sz * eye.z);
  e[1] = ux;  e[5] = uy;  e[9]  = uz;  e[13] = -(ux * eye.x + uy * eye.y + uz * eye.z);
  e[2] = -fx; e[6] = -fy; e[10] = -fz; e[14] = (fx * eye.x + fy * eye.y + fz * eye.z);
  e[3] = 0;   e[7] = 0;   e[11] = 0;   e[15] = 1;
  return out;
}

// Right-handed perspective matrix matching glm::perspective(fovyRad, aspect, near, far).
export function makePerspective(
  fovyRad: number,
  aspect: number,
  near: number,
  far: number,
  out: THREE.Matrix4,
): THREE.Matrix4 {
  const f = 1.0 / Math.tan(fovyRad * 0.5);
  const nf = 1.0 / (near - far);
  const e = out.elements;
  e[0] = f / aspect; e[4] = 0; e[8]  = 0;                   e[12] = 0;
  e[1] = 0;          e[5] = f; e[9]  = 0;                   e[13] = 0;
  e[2] = 0;          e[6] = 0; e[10] = (far + near) * nf;   e[14] = 2 * far * near * nf;
  e[3] = 0;          e[7] = 0; e[11] = -1;                  e[15] = 0;
  return out;
}
