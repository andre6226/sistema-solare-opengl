import * as THREE from 'three';
import {
  emptyKeplerianBasis,
  evaluateKeplerianBasis,
  evaluateOrbitVertex,
  type BodyData,
  type KeplerianBasis,
} from '../astro/AstronomicalData';
import {
  mat3Col,
  mat3Identity,
  mat3Inverse,
  mat3Mul,
  mat3MulVec,
  mat3Transpose,
  rotationX,
  rotationY,
  TWO_PI,
  v3,
  v3Add,
  v3Sub,
  type Mat3,
  type Vec3,
} from '../math/dvec3';
import { BASE_FRAG, BASE_VERT } from '../render/shaders';
import type { ManagedTexture, TextureManager } from '../render/TextureManager';

export const enum BodyType {
  Planet = 0,
  Sun = 1,
  Ring = 2,
  Sky = 3,
  SunGlow = 4,
  CometTail = 5,
}

export class LazyTextureSlot {
  url: string;
  readonly srgb: boolean;
  readonly singleChannel: boolean;
  entry: ManagedTexture | null = null;
  failed = false;
  loading = false;

  constructor(url = '', srgb = true, singleChannel = false) {
    this.url = url;
    this.srgb = srgb;
    this.singleChannel = singleChannel;
  }

  resident(): boolean { return this.entry !== null; }

  requestLoad(texMgr: TextureManager, onLoaded?: () => void): void {
    if (this.entry || this.failed || this.loading || !this.url) return;
    this.loading = true;
    texMgr
      .load(this.url, this.srgb, this.singleChannel)
      .then((loaded) => {
        this.entry = loaded;
        this.loading = false;
        onLoaded?.();
      })
      .catch(() => {
        this.failed = true;
        this.loading = false;
      });
  }

  evict(texMgr: TextureManager): void {
    if (!this.entry) return;
    texMgr.release(this.entry);
    this.entry = null;
  }
}

export function createBaseBodyMaterial(
  type: BodyType,
  fallbackTexture: THREE.Texture,
): THREE.RawShaderMaterial {
  const isSky = type === BodyType.Sky;
  const isRing = type === BodyType.Ring;
  const isAdditive = type === BodyType.SunGlow || type === BodyType.CometTail;

  const casterPos: THREE.Vector3[] = [];
  for (let i = 0; i < 8; ++i) casterPos.push(new THREE.Vector3());

  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: BASE_VERT,
    fragmentShader: BASE_FRAG,
    side: isSky ? THREE.BackSide : isRing || type === BodyType.CometTail ? THREE.DoubleSide : THREE.FrontSide,
    depthTest: !isSky,
    depthWrite: !isSky && !isRing && !isAdditive,
    transparent: isSky || isRing || isAdditive,
    blending: isSky
      ? THREE.CustomBlending
      : isAdditive
      ? THREE.CustomBlending
      : THREE.NormalBlending,
    blendSrc: isSky ? THREE.OneFactor : THREE.SrcAlphaFactor,
    blendDst: isSky || isAdditive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    blendEquation: THREE.AddEquation,
    uniforms: {
      uModel: { value: new THREE.Matrix4() },
      uView: { value: new THREE.Matrix4() },
      uProjection: { value: new THREE.Matrix4() },
      uNormalMatrix: { value: new THREE.Matrix3() },
      bodyType: { value: type },
      cameraPos: { value: new THREE.Vector3() },
      lightPos: { value: new THREE.Vector3() },
      bodyTexture: { value: fallbackTexture },
      parentCenter: { value: new THREE.Vector3() },
      parentRadius: { value: 0 },
      parentPolarRadius: { value: 0 },
      ringTexture: { value: fallbackTexture },
      ringCenter: { value: new THREE.Vector3() },
      ringNormal: { value: new THREE.Vector3(0, 1, 0) },
      ringOuterRadius: { value: 0 },
      ringInner: { value: 0.5 },
      ringDustBelow: { value: 0 },
      sunRadius: { value: 0 },
      shadowCasterCount: { value: 0 },
      shadowCasterPos: { value: casterPos },
      shadowCasterRadius: { value: new Float32Array(8) },
      shadowCasterSoft: { value: new Float32Array(8) },
      casterHasAtmosphere: { value: 0 },
      airless: { value: 0 },
      cometTail: { value: new THREE.Vector2() },
      cloudTexture: { value: fallbackTexture },
      hasClouds: { value: 0 },
      nightTexture: { value: fallbackTexture },
      hasNight: { value: 0 },
      bodyPole: { value: new THREE.Vector3(0, 1, 0) },
      atmoColor: { value: new THREE.Vector3() },
    },
  });
}

function wrapAngle(angle: number): number {
  let a = angle % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a;
}

// Conservative geometric test matching CelestialBody::casterCanShadow in C++.
export function casterCanShadow(
  bodyPos: THREE.Vector3,
  bodyRadius: number,
  casterPos: THREE.Vector3,
  casterRadius: number,
  casterSoft: number,
  casterAtmosphere: boolean,
  sunPos: THREE.Vector3,
  sunRadius: number,
): boolean {
  const sx = sunPos.x - bodyPos.x, sy = sunPos.y - bodyPos.y, sz = sunPos.z - bodyPos.z;
  const sunDist = Math.hypot(sx, sy, sz);
  if (sunDist <= 0) return false;
  const sdx = sx / sunDist, sdy = sy / sunDist, sdz = sz / sunDist;
  const cx = casterPos.x - bodyPos.x, cy = casterPos.y - bodyPos.y, cz = casterPos.z - bodyPos.z;
  const along = cx * sdx + cy * sdy + cz * sdz;
  const effCasterR = casterRadius * (1 + casterSoft) + (casterAtmosphere ? 60.0 : 0.0);
  if (along < -(bodyRadius + effCasterR) || along > sunDist + effCasterR) return false;

  const perpSq = Math.max(0, cx * cx + cy * cy + cz * cz - along * along);
  const sunAng = sunRadius / Math.max(sunDist - bodyRadius, 1.0);
  const coneAngle = sunAng + (casterAtmosphere ? 0.021 : 0.0);
  const reach = (bodyRadius + effCasterR + (Math.max(along, 0) + bodyRadius) * coneAngle) * 1.05;
  return perpSq <= reach * reach;
}

export class CelestialBody {
  static readonly MIN_DRAW_ANGULAR_RADIUS = 0.00015;

  readonly name: string;
  readonly texture: LazyTextureSlot;
  readonly clouds: LazyTextureSlot;
  readonly night: LazyTextureSlot;
  tint: [number, number, number] = [0.99, 0.99, 0.97];
  lastUsedFrame = 0;
  permanent = false;

  orbitRadius: number;
  orbitalSpeed: number;
  rotationSpeed: number;
  axialTilt: number;
  scale: number;
  orbitAngle = 0;
  rotationAngle = 0;

  hasEphemerisOffset = false;
  ephemerisOffset: Vec3 = [0, 0, 0];
  hasPole = false;
  airless = false;
  atmosphere: [number, number, number] = [0, 0, 0];
  limbSoftness = 0;
  ringInner = 0.5;
  ringDustBelow = 0;
  bodyFrame: Mat3 = mat3Identity();
  equatorFrame: Mat3 = mat3Identity();
  shape: [number, number, number] = [1, 1, 1];
  orbitBasis: KeplerianBasis = emptyKeplerianBasis();
  type: BodyType = BodyType.Planet;
  tiltChildren = true;
  navigable = true;
  data: BodyData | null = null;

  // Double-precision heliocentric state (km), shifted by -origin before GPU upload.
  exactPosition: Vec3 = [0, 0, 0];
  exactOrientation: Mat3 = mat3Identity();

  readonly worldPosition = new THREE.Vector3();
  readonly modelMatrix = new THREE.Matrix4();
  readonly normalMatrix = new THREE.Matrix3();

  parent: CelestialBody | null = null;
  readonly satellites: CelestialBody[] = [];

  readonly mesh: THREE.Mesh;
  readonly material: THREE.RawShaderMaterial;

  constructor(
    name: string,
    texUrl: string,
    geometry: THREE.BufferGeometry,
    fallbackTexture: THREE.Texture,
    orbitRadius: number,
    orbitalSpeed: number,
    rotationSpeed: number,
    axialTilt: number,
    scale: number,
    type: BodyType = BodyType.Planet,
  ) {
    this.name = name;
    this.texture = new LazyTextureSlot(texUrl, true, false);
    this.clouds = new LazyTextureSlot('', false, true);
    this.night = new LazyTextureSlot('', true, false);
    this.orbitRadius = orbitRadius;
    this.orbitalSpeed = orbitalSpeed;
    this.rotationSpeed = rotationSpeed;
    this.axialTilt = axialTilt;
    this.scale = scale;
    this.type = type;

    this.material = createBaseBodyMaterial(type, fallbackTexture);
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = type === BodyType.Sky ? 2 : type === BodyType.Ring ? 30 : 10;
  }

  hasResidentTextures(): boolean {
    return this.texture.resident() || this.clouds.resident() || this.night.resident();
  }

  evictTextures(texMgr: TextureManager): void {
    if (this.permanent) return;
    this.texture.evict(texMgr);
    this.clouds.evict(texMgr);
    this.night.evict(texMgr);
  }

  addSatellite(sat: CelestialBody): void {
    sat.parent = this;
    this.satellites.push(sat);
  }

  setRadii(rx: number, ry: number, rz: number): void {
    this.scale = Math.max(rx, ry, rz);
    this.shape = [rx / this.scale, ry / this.scale, rz / this.scale];
  }

  setEphemerisOffset(offset: Vec3, basis: KeplerianBasis): void {
    this.hasEphemerisOffset = true;
    this.ephemerisOffset = offset;
    this.orbitBasis = basis;
  }

  setPole(body: Mat3, equator: Mat3): void {
    this.hasPole = true;
    this.bodyFrame = body;
    this.equatorFrame = equator;
  }

  setOrbitAngle(a: number): void { this.orbitAngle = wrapAngle(a); }
  setRotationAngle(a: number): void { this.rotationAngle = wrapAngle(a); }

  isTransparent(): boolean { return this.type === BodyType.Ring; }

  getBoundingRadius(): number {
    let r = this.scale;
    for (const child of this.satellites) {
      if (child.orbitRadius === 0) r = Math.max(r, child.scale);
    }
    return r;
  }

  update(
    julianCenturies: number,
    deltaTime: number,
    parentPos: Readonly<Vec3> = [0, 0, 0],
    parentRot: Readonly<Mat3> = mat3Identity(),
  ): void {
    this.rotationAngle = wrapAngle(this.rotationAngle + this.rotationSpeed * deltaTime);

    let relPosition: Vec3 = [0, 0, 0];
    if (this.hasEphemerisOffset) {
      relPosition = this.ephemerisOffset;
    } else if (this.data && this.data.orbit.a0 > 0) {
      const b = evaluateKeplerianBasis(this.data.orbit, julianCenturies);
      b.P_world = mat3MulVec(parentRot, b.P_world);
      b.Q_world = mat3MulVec(parentRot, b.Q_world);
      this.orbitBasis = b;
      relPosition = mat3MulVec(parentRot, evaluateOrbitVertex(b, b.E_rad));
    } else if (this.orbitRadius > 0) {
      this.orbitAngle = wrapAngle(this.orbitAngle + this.orbitalSpeed * deltaTime);
      const local: Vec3 = [
        Math.cos(this.orbitAngle) * this.orbitRadius,
        0,
        -Math.sin(this.orbitAngle) * this.orbitRadius,
      ];
      relPosition = mat3MulVec(parentRot, local);
    }

    this.exactPosition = v3Add(parentPos, relPosition);

    let tiltedRot: Mat3;
    if (this.hasPole) {
      tiltedRot = this.equatorFrame;
    } else if (this.type === BodyType.Ring || this.type === BodyType.Sky) {
      tiltedRot = [
        parentRot[0], parentRot[1], parentRot[2],
        parentRot[3], parentRot[4], parentRot[5],
        parentRot[6], parentRot[7], parentRot[8],
      ];
    } else {
      tiltedRot = rotationX(-this.axialTilt);
    }

    const spinRot: Mat3 = this.hasPole
      ? this.bodyFrame
      : mat3Mul(tiltedRot, rotationY(this.rotationAngle));

    this.exactOrientation = spinRot;

    // normalMatrix = transpose(inverse(exactOrientation * diag(shape)))
    const sx = this.shape[0], sy = this.shape[1], sz = this.shape[2];
    const orientScaled: Mat3 = [
      spinRot[0] * sx, spinRot[1] * sx, spinRot[2] * sx,
      spinRot[3] * sy, spinRot[4] * sy, spinRot[5] * sy,
      spinRot[6] * sz, spinRot[7] * sz, spinRot[8] * sz,
    ];
    this.normalMatrix.fromArray(mat3Transpose(mat3Inverse(orientScaled)));

    this.applyOrigin(v3(), false);

    const childRot = this.tiltChildren ? tiltedRot : mat3Identity();
    for (const sat of this.satellites) {
      sat.update(julianCenturies, deltaTime, this.exactPosition, childRot);
    }
  }

  // Shifts render coordinates so focused target sits at (0,0,0), keeping float32 jitter-free.
  applyOrigin(origin: Readonly<Vec3>, recurse = true): void {
    const d = v3Sub(this.exactPosition, origin);
    this.worldPosition.set(d[0], d[1], d[2]);

    const o = this.exactOrientation;
    const sx = this.scale * this.shape[0];
    const sy = this.scale * this.shape[1];
    const sz = this.scale * this.shape[2];
    const m = this.modelMatrix.elements;
    m[0] = o[0] * sx; m[4] = o[3] * sy; m[8]  = o[6] * sz; m[12] = d[0];
    m[1] = o[1] * sx; m[5] = o[4] * sy; m[9]  = o[7] * sz; m[13] = d[1];
    m[2] = o[2] * sx; m[6] = o[5] * sy; m[10] = o[8] * sz; m[14] = d[2];
    m[3] = 0;         m[7] = 0;         m[11] = 0;         m[15] = 1;

    if (!recurse) return;
    for (const sat of this.satellites) {
      sat.applyOrigin(origin, true);
    }
  }

  syncUniforms(
    view: THREE.Matrix4,
    projection: THREE.Matrix4,
    cameraPos: THREE.Vector3,
    sunPos: THREE.Vector3,
    sunRadius: number,
    fallbackTex: THREE.Texture,
  ): void {
    const u = this.material.uniforms;
    u.uModel.value.copy(this.modelMatrix);
    u.uView.value.copy(view);
    u.uProjection.value.copy(projection);
    u.uNormalMatrix.value.copy(this.normalMatrix);
    u.cameraPos.value.copy(cameraPos);
    u.lightPos.value.copy(sunPos);
    u.sunRadius.value = sunRadius;
    u.bodyType.value = this.type;

    if (this.type === BodyType.Ring && this.parent) {
      u.parentCenter.value.copy(this.parent.worldPosition);
      u.parentRadius.value = this.parent.scale;
      u.parentPolarRadius.value = this.parent.scale * this.parent.shape[1];
      u.ringInner.value = this.ringInner;
      u.ringDustBelow.value = this.ringDustBelow;
    }

    // Dynamic eclipse shadow casters (up to 8).
    let casterCount = 0;
    const posArr = u.shadowCasterPos.value as THREE.Vector3[];
    const radArr = u.shadowCasterRadius.value as Float32Array;
    const softArr = u.shadowCasterSoft.value as Float32Array;

    if (this.type === BodyType.Planet && this.parent) {
      const addCaster = (c: CelestialBody, hasAtmo: boolean) => {
        if (casterCount >= 8) return;
        if (
          sunRadius > 0 &&
          !casterCanShadow(
            this.worldPosition, this.scale,
            c.worldPosition, c.scale, c.limbSoftness, hasAtmo,
            sunPos, sunRadius,
          )
        ) {
          return;
        }
        posArr[casterCount].copy(c.worldPosition);
        radArr[casterCount] = c.scale;
        softArr[casterCount] = c.limbSoftness;
        casterCount++;
      };

      if (this.parent.type === BodyType.Sun) {
        for (const sat of this.satellites) {
          if (sat.navigable) addCaster(sat, false);
        }
      } else {
        addCaster(this.parent, this.parent.name === 'Earth');
        for (const sat of this.parent.satellites) {
          if (sat !== this && sat.navigable) addCaster(sat, false);
        }
      }
    }

    u.shadowCasterCount.value = casterCount;
    u.airless.value = this.type === BodyType.Planet && this.airless ? 1.0 : 0.0;
    u.casterHasAtmosphere.value =
      this.type === BodyType.Planet && this.parent !== null && this.parent.name === 'Earth' ? 1.0 : 0.0;

    // Ring shadows on parent planet.
    let ringOuter = 0;
    if (this.type === BodyType.Planet) {
      for (const sat of this.satellites) {
        if (sat.type !== BodyType.Ring || !sat.texture.entry) continue;
        const rn = mat3Col(sat.exactOrientation, 1);
        u.ringCenter.value.copy(this.worldPosition);
        u.ringNormal.value.set(rn[0], rn[1], rn[2]);
        ringOuter = sat.scale;
        u.ringInner.value = sat.ringInner;
        u.ringTexture.value = sat.texture.entry.texture;
      }
    }
    u.ringOuterRadius.value = ringOuter;

    u.hasClouds.value = this.clouds.entry ? 1.0 : 0.0;
    u.cloudTexture.value = this.clouds.entry ? this.clouds.entry.texture : fallbackTex;
    u.hasNight.value = this.night.entry ? 1.0 : 0.0;
    u.nightTexture.value = this.night.entry ? this.night.entry.texture : fallbackTex;

    const pole = mat3Col(this.exactOrientation, 1);
    const poleLen = Math.hypot(pole[0], pole[1], pole[2]) || 1;
    u.bodyPole.value.set(pole[0] / poleLen, pole[1] / poleLen, pole[2] / poleLen);

    if (this.type === BodyType.Planet) {
      u.atmoColor.value.set(this.atmosphere[0], this.atmosphere[1], this.atmosphere[2]);
    } else {
      u.atmoColor.value.set(0, 0, 0);
    }

    u.bodyTexture.value = this.texture.entry ? this.texture.entry.texture : fallbackTex;
  }
}
