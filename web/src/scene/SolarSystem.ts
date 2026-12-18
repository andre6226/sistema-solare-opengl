import * as THREE from 'three';
import {
  DAYS_PER_JULIAN_CENTURY,
  earthToIcrf,
  emptyKeplerianBasis,
  galacticToWorld,
  icrfToWorld,
  J2000_EPOCH_JD,
  moonToIcrf,
  osculatingBasis,
  poleToIcrf,
  ScaleConverter,
  SECONDS_PER_DAY,
  shapeModelMeshToBody,
  skyTextureToGalactic,
  sphereMeshToBody,
  unixToJulianCenturies,
  unixToJulianDate,
  unixToJulianDateTdb,
  unixToJulianDateUt1,
  type BodyData,
  type KeplerianBasis,
} from '../astro/AstronomicalData';
import * as Bodies from '../astro/BodyCatalog';
import {
  DeItem,
  Ephemeris,
  HttpRangeSource,
  MoonTable,
  type MoonTableHeader,
} from '../astro/Ephemeris';
import { IAU_BY_NAME, type IauBody } from '../astro/IauRotation';
import {
  isMinorBody,
  measuredTurn,
  moonLine,
  moonPosition,
  offAnyEllipse,
  plutoBarycentreOffset,
  rotatedBasis,
  smallBodyLine,
} from '../astro/Orbits';
import { SATELLITE_ORBIT_BY_NAME, type SatelliteOrbit } from '../astro/SatelliteOrbits';
import {
  clamp,
  DEG2RAD,
  mat3Mul,
  mat3MulVec,
  TWO_PI,
  v3,
  v3Neg,
  v3Scale,
  v3Sub,
  type Mat3,
  type Vec3,
} from '../math/dvec3';
import { AsteroidBelt } from '../render/AsteroidBelt';
import { createRingQuadGeometry, createSphereGeometry, parseShapeModel } from '../render/Geometries';
import { OrbitMode, OrbitRenderer } from '../render/OrbitRenderer';
import { SkyLabels, type ScreenMarker } from '../render/SkyLabels';
import { StarField } from '../render/StarField';
import { TextureManager } from '../render/TextureManager';
import { BodyType, CelestialBody, createBaseBodyMaterial } from './CelestialBody';

export const FIRST_UNIX_SECONDS = -2208988800.0; // 1900-01-01 00:00:00 UTC
export const LAST_UNIX_SECONDS = 7289654399.0;   // 2200-12-31 23:59:59 UTC

export const TEXTURE_LOAD_RADIUS = 0.001;
export const TEXTURE_KEEP_RADIUS = 0.0005;

export interface TextureStreamEntry {
  permanent: boolean;
  resident: boolean;
  active: boolean;
  lastUsedFrame: number;
}

export function pickEvictionVictim(
  entries: readonly TextureStreamEntry[],
  totalBytes: number,
  budgetBytes: number,
): number {
  if (totalBytes <= budgetBytes) return -1;
  let victim = -1;
  for (let i = 0; i < entries.length; ++i) {
    const e = entries[i];
    if (e.permanent || !e.resident || e.active) continue;
    if (victim < 0 || e.lastUsedFrame < entries[victim].lastUsedFrame) victim = i;
  }
  return victim;
}

export function isBodyActiveForStreaming(angularRadius: number, isTarget: boolean): boolean {
  return isTarget || angularRadius > TEXTURE_KEEP_RADIUS;
}

export function shouldLoadBodyTexture(angularRadius: number, isTarget: boolean): boolean {
  return isTarget || angularRadius > TEXTURE_LOAD_RADIUS;
}

export function bestNameMatch(names: readonly string[], typed: string): number {
  const key = typed.trim().toLowerCase();
  if (!key) return -1;
  let contains = -1;
  for (let i = 0; i < names.length; ++i) {
    const lower = names[i].toLowerCase();
    if (lower.startsWith(key)) return i;
    if (contains < 0 && lower.includes(key)) contains = i;
  }
  return contains;
}

const DEFAULT_TINTS: Record<string, [number, number, number]> = {
  Venus: [1.00, 0.87, 0.67],
  Earth: [0.90, 0.94, 1.00],
  Mars: [1.00, 0.64, 0.53],
  Jupiter: [1.00, 0.94, 0.87],
  Saturn: [1.00, 0.95, 0.85],
  Uranus: [0.81, 0.98, 1.00],
  Neptune: [0.49, 0.60, 1.00],
  Pluto: [1.00, 0.97, 0.91],
  Io: [1.00, 0.94, 0.80],
  Europa: [1.00, 0.98, 0.92],
  Amalthea: [1.00, 0.70, 0.60],
  Metis: [1.00, 0.92, 0.84],
  Thebe: [1.00, 0.90, 0.83],
  Adrastea: [1.00, 0.94, 0.88],
  Hyperion: [1.00, 0.89, 0.79],
  Titania: [1.00, 0.89, 0.83],
  Makemake: [1.00, 0.79, 0.73],
  Quaoar: [1.00, 0.80, 0.70],
  Gonggong: [1.00, 0.75, 0.65],
  Sedna: [1.00, 0.67, 0.56],
  Arrokoth: [1.00, 0.73, 0.63],
  Eris: [0.95, 0.97, 1.00],
  Halley: [1.00, 0.94, 0.89],
  Encke: [1.00, 0.94, 0.89],
  'Tempel 1': [1.00, 0.94, 0.89],
  'Churyumov-Gerasimenko': [1.00, 0.94, 0.89],
  'Hartley 2': [1.00, 0.94, 0.89],
  'Hale-Bopp': [1.00, 0.94, 0.89],
};

const WITH_ATMOSPHERE = new Set([
  'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Titan',
]);

const DE_BODY_MAP = new Map<string, DeItem>([
  ['Mercury', DeItem.Mercury],
  ['Venus', DeItem.Venus],
  ['Earth', DeItem.EarthMoonBarycentre],
  ['Moon', DeItem.MoonGeocentric],
  ['Mars', DeItem.Mars],
  ['Jupiter', DeItem.Jupiter],
  ['Saturn', DeItem.Saturn],
  ['Uranus', DeItem.Uranus],
  ['Neptune', DeItem.Neptune],
  ['Pluto', DeItem.Pluto],
]);

const SMALL_BODY_TABLES = new Set([
  'Ceres', 'Pallas', 'Vesta', 'Ida', 'Eros', 'Gaspra', 'Haumea', 'Eris', 'Makemake',
  'Halley', 'Encke', 'Tempel 1', 'Churyumov-Gerasimenko', 'Hartley 2', 'Hale-Bopp',
  'Quaoar', 'Orcus', 'Gonggong', 'Sedna', 'Arrokoth',
]);

interface BodyLink {
  body: CelestialBody;
  deItem: DeItem | -1;
  iau: IauBody | null;
  meshToBody: Mat3;
  moon: SatelliteOrbit | null;
  moonTable: MoonTable | null;
}

interface CometTailPair {
  comet: CelestialBody;
  dustMesh: THREE.Mesh;
  ionMesh: THREE.Mesh;
}

export class SolarSystem {
  // Separate scene for the sky (stars, constellation lines, Milky Way) rendered
  // before `scene`, because Three.js draws all transparent objects after opaque
  // ones within a single scene — which would otherwise paint stars over planets.
  readonly skyScene = new THREE.Scene();
  readonly scene = new THREE.Scene();
  readonly texMgr: TextureManager;
  readonly orbitRenderer = new OrbitRenderer();
  readonly bodies: CelestialBody[] = [];

  sun!: CelestialBody;
  skySphere!: CelestialBody;
  currentTarget!: CelestialBody;

  private readonly sphereGeometry = createSphereGeometry(1, 50, 100);
  private readonly ringGeometry = createRingQuadGeometry();
  private readonly converter = new ScaleConverter();
  private readonly links: BodyLink[] = [];
  private readonly transparentBodies: CelestialBody[] = [];
  private readonly comets: CelestialBody[] = [];
  private readonly cometTailPairs: CometTailPair[] = [];
  private readonly sunGlowMesh: THREE.Mesh;
  private readonly skyOrientation = mat3Mul(galacticToWorld(), skyTextureToGalactic());

  private ephemeris: Ephemeris | null = null;
  private manifest: Record<string, MoonTableHeader> = {};
  private starField: StarField | null = null;
  skyLabels: SkyLabels | null = null;
  private asteroidBelt: AsteroidBelt | null = null;

  private simTimeSeconds: number;
  private ephemerisApplied = false;
  private ephemerisDirty = true;
  private frameCounter = 0;
  private readonly resourceBase: string;

  private readonly _viewProj = new THREE.Matrix4();
  private readonly _clip = new THREE.Vector4();
  private readonly _toBody = new THREE.Vector3();
  private readonly _toSun = new THREE.Vector3();
  private readonly _identityMat3 = new THREE.Matrix3();
  private readonly _glowMat = new THREE.Matrix4();

  private static defaultBaseUrl(): string {
    const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
    return base.endsWith('/') ? base : `${base}/`;
  }

  private constructor(renderer: THREE.WebGLRenderer, resourceBase = `${SolarSystem.defaultBaseUrl()}resources`) {
    this.resourceBase = resourceBase.replace(/\/$/, '');
    this.texMgr = new TextureManager(renderer);
    this.simTimeSeconds = clamp(Date.now() / 1000, FIRST_UNIX_SECONDS, LAST_UNIX_SECONDS);

    const glowMat = createBaseBodyMaterial(BodyType.SunGlow, this.texMgr.fallback);
    this.sunGlowMesh = new THREE.Mesh(this.sphereGeometry, glowMat);
    this.sunGlowMesh.frustumCulled = false;
    this.sunGlowMesh.renderOrder = 20;
    this.scene.add(this.sunGlowMesh);

    this.orbitRenderer.group.renderOrder = 50;
    this.scene.add(this.orbitRenderer.group);
  }

  static async create(
    renderer: THREE.WebGLRenderer,
    initialUnixSeconds?: number,
    resourceBase = `${SolarSystem.defaultBaseUrl()}resources`,
  ): Promise<SolarSystem> {
    const sys = new SolarSystem(renderer, resourceBase);
    if (initialUnixSeconds !== undefined) {
      sys.simTimeSeconds = clamp(initialUnixSeconds, FIRST_UNIX_SECONDS, LAST_UNIX_SECONDS);
    }

    const baseUrl = SolarSystem.defaultBaseUrl();
    const jd0 = unixToJulianDateTdb(sys.simTimeSeconds);
    const [eph, manifestRes] = await Promise.all([
      Ephemeris.load(new HttpRangeSource(`${sys.resourceBase}/de440_1900_2200.bin`), jd0).catch((err) => {
        console.warn('[ephemeris] failed to load DE440, falling back to Kepler:', err);
        return null;
      }),
      fetch(`${baseUrl}ephemeris-manifest.json`)
        .then((r) => (r.ok ? (r.json() as Promise<Record<string, MoonTableHeader>>) : {}))
        .catch(() => ({} as Record<string, MoonTableHeader>)),
    ]);

    sys.ephemeris = eph;
    sys.manifest = manifestRes;
    sys.buildSystem();
    sys.currentTarget = sys.sun;
    sys.setSimUnixSeconds(sys.simTimeSeconds);

    // Load sky catalogue, labels, and asteroid belt asynchronously without delaying first frame.
    void StarField.load(`${sys.resourceBase}/stars.bin`).then((sf) => {
      if (!sf?.mesh) return;
      sf.mesh.renderOrder = 0;
      sys.starField = sf;
      sys.skyScene.add(sf.mesh);
    });
    void SkyLabels.load(`${sys.resourceBase}/sky_labels.txt`).then((sl) => {
      sys.skyLabels = sl;
      if (sl.linesMesh) {
        sl.linesMesh.renderOrder = 1;
        sys.skyScene.add(sl.linesMesh);
      }
    });
    void AsteroidBelt.load(`${sys.resourceBase}/asteroid_belt.bin`).then((ab) => {
      if (!ab) return;
      ab.mesh.renderOrder = 40;
      sys.asteroidBelt = ab;
      sys.scene.add(ab.mesh);
    });

    return sys;
  }

  getSimUnixSeconds(): number { return this.simTimeSeconds; }
  getJulianDate(): number { return unixToJulianDate(this.simTimeSeconds); }
  getJulianCenturies(): number { return unixToJulianCenturies(this.simTimeSeconds); }

  async jumpToUnixSeconds(s: number): Promise<void> {
    const clamped = clamp(s, FIRST_UNIX_SECONDS, LAST_UNIX_SECONDS);
    const jdTdb = unixToJulianDateTdb(clamped);
    const tasks: Promise<unknown>[] = [];
    if (this.ephemeris) tasks.push(this.ephemeris.ensureJd(jdTdb));
    const link = this.links.find((l) => l.body === this.currentTarget);
    if (link?.moonTable) tasks.push(link.moonTable.ensureJd(jdTdb));
    await Promise.all(tasks);
    this.ephemerisDirty = true;
    this.setSimUnixSeconds(clamped);
  }

  setSimUnixSeconds(s: number): void {
    const clamped = clamp(s, FIRST_UNIX_SECONDS, LAST_UNIX_SECONDS);
    if (this.ephemerisApplied && !this.ephemerisDirty && clamped === this.simTimeSeconds) return;
    this.simTimeSeconds = clamped;
    this.ephemerisApplied = true;
    this.ephemerisDirty = false;

    const jdTdb = unixToJulianDateTdb(this.simTimeSeconds);
    if (this.ephemeris && !this.ephemeris.hasJd(jdTdb)) {
      void this.ephemeris.ensureJd(jdTdb).then((loaded) => {
        if (loaded) this.ephemerisDirty = true;
      });
    }

    const T = unixToJulianCenturies(this.simTimeSeconds);
    this.syncRotationsToEpoch(T);
    this.applyEphemeris();
    this.sun.update(T, 0);
    this.recenterOnTarget();
  }

  update(deltaSeconds: number): void {
    this.setSimUnixSeconds(this.simTimeSeconds + deltaSeconds);
  }

  private recenterOnTarget(): void {
    this.sun.applyOrigin(this.currentTarget.exactPosition, true);
  }

  selectParent(): boolean {
    if (this.currentTarget.parent) {
      this.currentTarget = this.currentTarget.parent;
      this.recenterOnTarget();
      return true;
    }
    return false;
  }

  selectFirstChild(): boolean {
    for (const child of this.currentTarget.satellites) {
      if (child.navigable) {
        this.currentTarget = child;
        this.recenterOnTarget();
        return true;
      }
    }
    return false;
  }

  selectNextSibling(): boolean { return this.moveToSibling(+1); }
  selectPreviousSibling(): boolean { return this.moveToSibling(-1); }

  private moveToSibling(direction: number): boolean {
    const parent = this.currentTarget.parent;
    if (!parent) return false;
    const siblings = parent.satellites;
    const idx = siblings.indexOf(this.currentTarget);
    if (idx < 0) return false;
    for (let i = idx + direction; i >= 0 && i < siblings.length; i += direction) {
      if (siblings[i].navigable) {
        this.currentTarget = siblings[i];
        this.recenterOnTarget();
        return true;
      }
    }
    return false;
  }

  findBody(name: string): CelestialBody | null {
    return this.bodies.find((b) => b.navigable && b.name === name) ?? null;
  }

  findByPrefix(typed: string): CelestialBody | null {
    const nav = this.bodies.filter((b) => b.navigable);
    const idx = bestNameMatch(nav.map((b) => b.name), typed);
    return idx < 0 ? null : nav[idx];
  }

  selectByName(name: string): boolean {
    const found = this.findBody(name);
    if (!found) return false;
    this.currentTarget = found;
    this.recenterOnTarget();
    return true;
  }

  getNavigableBodies(): CelestialBody[] {
    return this.bodies.filter((b) => b.navigable);
  }

  getTargetPath(): string[] {
    const chain: string[] = [];
    for (let n: CelestialBody | null = this.currentTarget; n !== null; n = n.parent) {
      chain.push(n.name);
    }
    chain.reverse();
    return chain;
  }

  getTargetRadius(): number { return this.currentTarget.getBoundingRadius(); }

  getTargetSatelliteCount(): number {
    return this.currentTarget.satellites.filter((s) => s.navigable).length;
  }

  getTargetOrbit(): KeplerianBasis {
    for (const link of this.links) {
      if (link.body !== this.currentTarget || !link.moonTable) continue;
      if (!link.moon) return this.currentTarget.orbitBasis;
      if (offAnyEllipse(link.moon)) {
        const jdTdb = unixToJulianDateTdb(this.simTimeSeconds);
        if (link.moonTable.hasJd(jdTdb)) {
          return measuredTurn(link.moon, link.moonTable, jdTdb);
        }
      }
    }
    return emptyKeplerianBasis();
  }

  toggleOrbitLines(): OrbitMode { return this.orbitRenderer.toggle(); }
  setOrbitMode(mode: OrbitMode): void { this.orbitRenderer.mode = mode; }
  toggleStarNames(): boolean {
    if (!this.skyLabels) return false;
    this.skyLabels.showStarNames = !this.skyLabels.showStarNames;
    return this.skyLabels.showStarNames;
  }
  toggleConstellations(): boolean {
    if (!this.skyLabels) return false;
    this.skyLabels.showConstellations = !this.skyLabels.showConstellations;
    return this.skyLabels.showConstellations;
  }

  // Synchronizes every Three.js mesh, shader uniform, visibility and texture stream for the frame.
  prepareFrame(
    view: THREE.Matrix4,
    projection: THREE.Matrix4,
    cameraPos: THREE.Vector3,
    pixelRatio: number,
  ): void {
    this.updateTextureStreaming(cameraPos);

    // Sky sphere follows camera position with galactic orientation.
    this.skySphere.exactPosition = [cameraPos.x, cameraPos.y, cameraPos.z];
    this.skySphere.exactOrientation = this.skyOrientation;
    this.skySphere.applyOrigin([0, 0, 0], false);

    const jdTdb = unixToJulianDateTdb(this.simTimeSeconds);
    const yearsSinceJ2000 = (jdTdb - J2000_EPOCH_JD) / 365.25;
    if (this.starField) {
      this.starField.updateUniforms(view, projection, yearsSinceJ2000, pixelRatio);
    }
    if (this.skyLabels) {
      this.skyLabels.updateUniforms(view, projection);
    }

    const sunPos = this.sun.worldPosition;
    const sunRadius = this.sun.scale;

    this.skySphere.mesh.visible = true;
    this.skySphere.syncUniforms(view, projection, cameraPos, sunPos, sunRadius, this.texMgr.fallback);

    // Opaque bodies with sub-pixel culling (never culls Sun, Sky, or currentTarget).
    for (const body of this.bodies) {
      if (body.isTransparent()) continue;
      let visible = body.type === BodyType.Sun || body.type === BodyType.Sky || body === this.currentTarget;
      if (!visible) {
        const dist = body.worldPosition.distanceTo(cameraPos);
        visible = dist <= 0 || body.scale / dist >= CelestialBody.MIN_DRAW_ANGULAR_RADIUS;
      }
      body.mesh.visible = visible;
      if (visible) {
        body.syncUniforms(view, projection, cameraPos, sunPos, sunRadius, this.texMgr.fallback);
      }
    }

    // Solar corona.
    const sunDist = sunPos.distanceTo(cameraPos);
    if (sunDist > sunRadius) {
      this.sunGlowMesh.visible = true;
      const glowR = sunRadius * 1.45;
      const m = this._glowMat.elements;
      m[0] = glowR; m[4] = 0;     m[8]  = 0;     m[12] = sunPos.x;
      m[1] = 0;     m[5] = glowR; m[9]  = 0;     m[13] = sunPos.y;
      m[2] = 0;     m[6] = 0;     m[10] = glowR; m[14] = sunPos.z;
      m[3] = 0;     m[7] = 0;     m[11] = 0;     m[15] = 1;
      const u = (this.sunGlowMesh.material as THREE.RawShaderMaterial).uniforms;
      u.uModel.value.copy(this._glowMat);
      u.uView.value.copy(view);
      u.uProjection.value.copy(projection);
      u.uNormalMatrix.value.copy(this._identityMat3);
      u.cameraPos.value.copy(cameraPos);
      u.lightPos.value.copy(sunPos);
      u.sunRadius.value = sunRadius;
      u.bodyType.value = BodyType.SunGlow;
      u.parentRadius.value = 0;
    } else {
      this.sunGlowMesh.visible = false;
    }

    // Comet ion and dust tails.
    this.updateCometTails(view, projection, cameraPos);

    // Transparent rings sorted back-to-front by distance from camera.
    this.transparentBodies.sort(
      (a, b) => b.worldPosition.distanceToSquared(cameraPos) - a.worldPosition.distanceToSquared(cameraPos),
    );
    for (let i = 0; i < this.transparentBodies.length; ++i) {
      const ring = this.transparentBodies[i];
      ring.mesh.renderOrder = 30 + i;
      ring.mesh.visible = true;
      ring.syncUniforms(view, projection, cameraPos, sunPos, sunRadius, this.texMgr.fallback);
    }

    // Main asteroid belt (fades in from 3.3 to 6.7 AU when minor bodies are visible).
    if (this.asteroidBelt) {
      const fromSun = cameraPos.distanceTo(sunPos);
      const alpha = this.orbitRenderer.showsMinorBodies()
        ? clamp((fromSun - 5.0e8) / 5.0e8, 0.0, 1.0)
        : 0.0;
      this.asteroidBelt.updateUniforms(view, projection, sunPos, jdTdb, alpha, pixelRatio);
    }

    // Orbit lines.
    this.orbitRenderer.update(this.bodies, this.sun, this.currentTarget, view, projection, cameraPos.length());
  }

  private updateCometTails(
    view: THREE.Matrix4,
    projection: THREE.Matrix4,
    cameraPos: THREE.Vector3,
  ): void {
    const sunPos = this.sun.worldPosition;
    const fromSun = new THREE.Vector3();
    const axis = new THREE.Vector3();
    const vel = new THREE.Vector3();
    const behind = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    const side = new THREE.Vector3();
    const up = new THREE.Vector3();
    const model = new THREE.Matrix4();

    for (const pair of this.cometTailPairs) {
      const head = pair.comet.worldPosition;
      fromSun.subVectors(head, sunPos);
      const distKm = fromSun.length();
      const rAu = distKm / 1.495978707e8;
      const activity = clamp((3.0 - rAu) / 1.5, 0.0, 1.0);
      if (activity <= 0 || distKm <= 0) {
        pair.dustMesh.visible = false;
        pair.ionMesh.visible = false;
        continue;
      }

      const length = Math.min(1.0e7 / (rAu * rAu), 3.0e7);
      const coma = 0.012 * length;
      axis.copy(fromSun).divideScalar(distKm);
      const halfLength = 0.5 * (length + coma);
      const halfWidth = 0.16 * length;

      const orbit = pair.comet.orbitBasis;
      const sinE = Math.sin(orbit.E_rad);
      const cosE = Math.cos(orbit.E_rad) * Math.sqrt(Math.max(0, 1 - orbit.e * orbit.e));
      vel.set(
        -sinE * orbit.P_world[0] + cosE * orbit.Q_world[0],
        -sinE * orbit.P_world[1] + cosE * orbit.Q_world[1],
        -sinE * orbit.P_world[2] + cosE * orbit.Q_world[2],
      );
      if (vel.lengthSq() > 0) vel.normalize(); else vel.set(0, 0, 1);

      behind.copy(vel).negate().addScaledVector(axis, -axis.dot(vel.clone().negate()));
      const behindNorm = behind.clone();
      if (behindNorm.lengthSq() > 1e-18) behindNorm.normalize();

      const updateOne = (mesh: THREE.Mesh, dust: number) => {
        mesh.visible = true;
        if (dust) {
          dir.copy(axis).addScaledVector(behind, 0.45).normalize();
        } else {
          dir.copy(axis);
        }
        toCam.subVectors(cameraPos, head);
        side.crossVectors(dir, toCam);
        if (side.lengthSq() < 1e-12) side.crossVectors(dir, new THREE.Vector3(0, 1, 0));
        side.normalize();
        up.crossVectors(side, dir);

        const me = model.elements;
        me[0] = dir.x * halfLength;  me[4] = up.x;  me[8]  = side.x * halfWidth;  me[12] = head.x + dir.x * (halfLength - coma);
        me[1] = dir.y * halfLength;  me[5] = up.y;  me[9]  = side.y * halfWidth;  me[13] = head.y + dir.y * (halfLength - coma);
        me[2] = dir.z * halfLength;  me[6] = up.z;  me[10] = side.z * halfWidth;  me[14] = head.z + dir.z * (halfLength - coma);
        me[3] = 0;                   me[7] = 0;     me[11] = 0;                   me[15] = 1;

        const u = (mesh.material as THREE.RawShaderMaterial).uniforms;
        u.uModel.value.copy(model);
        u.uView.value.copy(view);
        u.uProjection.value.copy(projection);
        u.uNormalMatrix.value.copy(this._identityMat3);
        u.cameraPos.value.copy(cameraPos);
        u.lightPos.value.copy(sunPos);
        u.bodyType.value = BodyType.CometTail;
        u.parentRadius.value = coma / (length + coma);
        u.airless.value = activity;
        u.cometTail.value.set(dust, dust ? 0.6 * behindNorm.dot(side) : 0.0);
      };

      updateOne(pair.dustMesh, 1);
      updateOne(pair.ionMesh, 0);
    }
  }

  collectMarkers(
    view: THREE.Matrix4,
    projection: THREE.Matrix4,
    cameraPos: THREE.Vector3,
    width: number,
    height: number,
    out: ScreenMarker[],
  ): void {
    out.length = 0;
    this._viewProj.multiplyMatrices(projection, view);
    const targetR = this.currentTarget.scale;
    const camLenSq = cameraPos.lengthSq();
    const showMinor = this.orbitRenderer.showsMinorBodies();

    for (const b of this.bodies) {
      if (!b.navigable || b === this.currentTarget) continue;

      const pos = b.worldPosition;
      this._toBody.subVectors(pos, cameraPos);
      const dist = this._toBody.length();
      if (dist <= 0) continue;

      const angularRadius = b.scale / dist;
      if (angularRadius > 0.035) continue;

      const parent = b.parent;
      if (parent && parent !== this.sun) {
        const inSameSystem = parent === this.currentTarget || this.currentTarget.parent === parent;
        if (!inSameSystem && b.orbitRadius / dist < 0.012) continue;
      }

      if (targetR > 0) {
        const dx = this._toBody.x / dist, dy = this._toBody.y / dist, dz = this._toBody.z / dist;
        const t = -(cameraPos.x * dx + cameraPos.y * dy + cameraPos.z * dz);
        if (t > 0 && t < dist) {
          if (camLenSq - t * t < targetR * targetR) continue;
        }
      }

      this._clip.set(pos.x, pos.y, pos.z, 1).applyMatrix4(this._viewProj);
      if (this._clip.w <= 0) continue;
      const ndcX = this._clip.x / this._clip.w;
      const ndcY = this._clip.y / this._clip.w;
      if (ndcX < -1 || ndcX > 1 || ndcY < -1 || ndcY > 1) continue;

      const sx = (ndcX * 0.5 + 0.5) * width;
      const sy = (1 - (ndcY * 0.5 + 0.5)) * height;

      let phase = 1.0;
      if (b !== this.sun) {
        this._toSun.subVectors(this.sun.worldPosition, pos);
        const sunDist = this._toSun.length();
        if (sunDist > 0) {
          phase = 0.5 * (1 + this._toSun.dot(this._toBody) / (-sunDist * dist));
        }
      }

      const logAng = Math.log10(Math.max(angularRadius, 1.0e-9));
      let prominence = clamp((logAng + 8.5) / 5.5, 0.20, 1.0);
      if (b === this.sun) prominence = 1.0;

      const pointFade = clamp((0.0018 - angularRadius) / (0.0018 - 0.0008), 0.0, 1.0);
      const phaseFactor = b === this.sun ? 1.0 : Math.pow(clamp(phase, 0, 1), 0.75);

      let labelAlpha = (0.35 + 0.55 * prominence) * (0.25 + 0.75 * phaseFactor);
      if (!showMinor && isMinorBody(b.name, parent === this.sun)) labelAlpha = 0.0;

      const screenDiscRadius = angularRadius * height * 1.2;
      const dotRadius = (b === this.sun ? 7.0 : 2.0 + 3.8 * prominence) * (0.4 + 0.6 * phaseFactor);
      out.push({
        name: b.name,
        x: sx,
        y: sy,
        radius: pointFade > 0.01 ? dotRadius : Math.max(4.0, screenDiscRadius),
        dotAlpha: (0.25 + 0.75 * prominence) * phaseFactor * pointFade,
        labelAlpha,
        prominence: prominence * (0.25 + 0.75 * phaseFactor),
        color: b === this.sun ? [1.0, 0.92, 0.65] : b.tint,
      });
    }

    out.sort((a, b) => b.prominence - a.prominence);
  }

  collectSkyLabels(
    view: THREE.Matrix4,
    projection: THREE.Matrix4,
    cameraPos: THREE.Vector3,
    width: number,
    height: number,
    out: ScreenMarker[],
  ): void {
    if (!this.skyLabels) {
      out.length = 0;
      return;
    }
    this.skyLabels.collect(view, projection, cameraPos, this.currentTarget.scale, width, height, out);
  }

  private bodyAngularRadius(b: CelestialBody, cameraPos: THREE.Vector3): number {
    const dist = b.worldPosition.distanceTo(cameraPos);
    return dist > 0 ? b.scale / dist : 1.0;
  }

  private evictTexturesToBudget(cameraPos: THREE.Vector3): void {
    while (this.texMgr.totalVramBytes > this.texMgr.vramBudget) {
      const entries: TextureStreamEntry[] = this.bodies.map((b) => ({
        permanent: b.permanent,
        resident: b.hasResidentTextures(),
        active: isBodyActiveForStreaming(this.bodyAngularRadius(b, cameraPos), b === this.currentTarget),
        lastUsedFrame: b.lastUsedFrame,
      }));
      const victim = pickEvictionVictim(entries, this.texMgr.totalVramBytes, this.texMgr.vramBudget);
      if (victim < 0) break;
      this.bodies[victim].evictTextures(this.texMgr);
    }
  }

  private updateTextureStreaming(cameraPos: THREE.Vector3): void {
    this.frameCounter++;
    for (const b of this.bodies) {
      const ang = this.bodyAngularRadius(b, cameraPos);
      if (isBodyActiveForStreaming(ang, b === this.currentTarget)) {
        b.lastUsedFrame = this.frameCounter;
      }
    }

    const onLoaded = () => this.evictTexturesToBudget(cameraPos);
    for (const b of this.bodies) {
      const ang = this.bodyAngularRadius(b, cameraPos);
      if (!shouldLoadBodyTexture(ang, b === this.currentTarget)) continue;
      b.texture.requestLoad(this.texMgr, onLoaded);
      b.clouds.requestLoad(this.texMgr, onLoaded);
      b.night.requestLoad(this.texMgr, onLoaded);
      b.lastUsedFrame = this.frameCounter;
    }

    this.evictTexturesToBudget(cameraPos);
  }

  private syncRotationsToEpoch(julianCenturies: number): void {
    const D = julianCenturies * DAYS_PER_JULIAN_CENTURY;
    for (const body of this.bodies) {
      const d = body.data;
      if (d && d.rotationPeriodDays !== 0) {
        const period = d.axialTiltDegrees > 90 ? Math.abs(d.rotationPeriodDays) : d.rotationPeriodDays;
        body.setRotationAngle((D / period) * TWO_PI);
      }
    }
  }

  private plutoCentreOffset(item: DeItem, jdTdb: number): Vec3 {
    if (item !== DeItem.Pluto || !this.ephemeris) return v3();
    for (const m of this.links) {
      if (m.moon && m.moon.name === 'Charon' && m.moonTable) {
        return plutoBarycentreOffset(moonPosition(m.moon, m.moonTable, jdTdb), this.ephemeris);
      }
    }
    return v3();
  }

  private applyEphemeris(): void {
    const eph = this.ephemeris;
    if (!eph) return;

    const jdUt = unixToJulianDateUt1(this.simTimeSeconds);
    const jdTdb = unixToJulianDateTdb(this.simTimeSeconds);
    const T = (jdTdb - J2000_EPOCH_JD) / DAYS_PER_JULIAN_CENTURY;
    const toWorld = icrfToWorld();
    const sunBary = eph.evaluate(DeItem.Sun, jdTdb);
    let totalSolarSystemMu = 0;
    for (let i = 0; i < 10; ++i) totalSolarSystemMu += eph.gravitationalParameter(i);

    for (const link of this.links) {
      if (link.deItem === DeItem.MoonGeocentric) {
        const m = eph.moonForShadows(jdTdb);
        const posW = mat3MulVec(toWorld, m.position);
        const velW = v3Scale(mat3MulVec(toWorld, m.velocity), 1 / SECONDS_PER_DAY);
        link.body.setEphemerisOffset(posW, osculatingBasis(posW, velW, eph.gravitationalParameter(3)));
      } else if (link.moon && link.moonTable) {
        const pos = moonPosition(link.moon, link.moonTable, jdTdb);
        const line = moonLine(link.moon, link.moonTable, jdTdb);
        link.body.setEphemerisOffset(mat3MulVec(toWorld, pos), rotatedBasis(line, toWorld));
      } else if (link.moonTable) {
        if (link.moonTable.hasJd(jdTdb)) {
          const { basis, fromSun } = smallBodyLine(eph, link.moonTable, jdTdb);
          link.body.setEphemerisOffset(mat3MulVec(toWorld, fromSun), rotatedBasis(basis, toWorld));
        } else {
          // Trigger HTTP Range fetch for this small body; Kepler fallback keeps it placed until arrival.
          void link.moonTable.ensureJd(jdTdb);
        }
      } else if (link.deItem >= 0) {
        const item = link.deItem as DeItem;
        if (item >= DeItem.Saturn) {
          const bary = eph.evaluate(item, jdTdb);
          const helioPos = v3Sub(bary.position, sunBary.position);
          const b = osculatingBasis(
            mat3MulVec(toWorld, bary.position),
            v3Scale(mat3MulVec(toWorld, bary.velocity), 1 / SECONDS_PER_DAY),
            totalSolarSystemMu,
          );
          b.focus_world = mat3MulVec(toWorld, v3Neg(sunBary.position));
          const offset = v3Sub(helioPos, this.plutoCentreOffset(item, jdTdb));
          link.body.setEphemerisOffset(mat3MulVec(toWorld, offset), b);
        } else {
          const p =
            item === DeItem.EarthMoonBarycentre
              ? eph.earthForShadows(jdTdb)
              : (() => {
                  const bary = eph.evaluate(item, jdTdb);
                  return {
                    position: v3Sub(bary.position, sunBary.position),
                    velocity: v3Sub(bary.velocity, sunBary.velocity),
                  };
                })();
          const mu = eph.gravitationalParameter(0) + eph.gravitationalParameter(item + 1);
          const posW = mat3MulVec(toWorld, p.position);
          const velW = v3Scale(mat3MulVec(toWorld, p.velocity), 1 / SECONDS_PER_DAY);
          link.body.setEphemerisOffset(posW, osculatingBasis(posW, velW, mu));
        }
      }

      if (link.body.name === 'Earth') {
        const nut = eph.evaluate(DeItem.Nutation, jdTdb).position;
        link.body.setPole(
          mat3Mul(mat3Mul(toWorld, earthToIcrf(jdUt, jdTdb, nut[0], nut[1], true)), link.meshToBody),
          mat3Mul(mat3Mul(toWorld, earthToIcrf(jdUt, jdTdb, nut[0], nut[1], false)), link.meshToBody),
        );
      } else if (link.body.name === 'Moon') {
        const frame = mat3Mul(
          mat3Mul(toWorld, moonToIcrf(eph.evaluate(DeItem.Librations, jdTdb).position)),
          link.meshToBody,
        );
        link.body.setPole(frame, frame);
      } else if (link.iau) {
        const b = link.iau;
        let ra = b.ra[0] + T * (b.ra[1] + T * b.ra[2]);
        let dec = b.dec[0] + T * (b.dec[1] + T * b.dec[2]);
        const d = jdTdb - J2000_EPOCH_JD;
        let w = b.pm[0] + d * (b.pm[1] + d * b.pm[2]);
        for (const term of b.terms) {
          const arg = (term.a0 + T * (term.a1 + T * term.a2)) * DEG2RAD;
          ra += term.ra * Math.sin(arg);
          dec += term.dec * Math.cos(arg);
          w += term.pm * Math.sin(arg);
        }
        const raRad = ra * DEG2RAD;
        const decRad = dec * DEG2RAD;
        const wRad = (w % 360.0) * DEG2RAD;
        link.body.setPole(
          mat3Mul(mat3Mul(toWorld, poleToIcrf(raRad, decRad, wRad)), link.meshToBody),
          mat3Mul(mat3Mul(toWorld, poleToIcrf(raRad, decRad, 0.0)), link.meshToBody),
        );
      }
    }
  }

  private addRings(
    planet: CelestialBody,
    name: string,
    texFile: string,
    innerKm: number,
    outerKm: number,
    dustBelowKm: number,
  ): void {
    const rings = new CelestialBody(
      name,
      `${this.resourceBase}/${encodeURIComponent(texFile)}`,
      this.ringGeometry,
      this.texMgr.fallback,
      0, 0, 0, 0, outerKm,
      BodyType.Ring,
    );
    rings.ringInner = innerKm / outerKm;
    rings.ringDustBelow = dustBelowKm / outerKm;
    rings.navigable = false;
    rings.permanent = true;
    rings.texture.requestLoad(this.texMgr);
    planet.addSatellite(rings);
    this.bodies.push(rings);
    this.transparentBodies.push(rings);
    this.scene.add(rings.mesh);
  }

  private loadShapeAsync(body: CelestialBody, link: BodyLink, modelRelPath: string): void {
    const url = `${this.resourceBase}/${modelRelPath}`;
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((text) => {
        const geom = parseShapeModel(text, modelRelPath, 180);
        body.mesh.geometry = geom;
        link.meshToBody = shapeModelMeshToBody();
        if (link.iau && link.iau.radii[0] > 0) {
          body.shape = [1, 1, 1];
          body.scale = this.converter.getScale(body.data!);
        }
        this.ephemerisDirty = true;
      })
      .catch(() => {
        // Keep unit sphere fallback.
      });
  }

  private createBody(data: BodyData, parent: CelestialBody | null, shapeRelPath?: string): CelestialBody {
    const orbitRadius = this.converter.getOrbitRadius(data);
    const scale = this.converter.getScale(data);
    const orbitalSpeed = this.converter.getOrbitalSpeed(data);
    const rotationSpeed = this.converter.getRotationSpeed(data);
    const axialTilt = this.converter.getAxialTilt(data);
    const type = data.name === 'Sun' ? BodyType.Sun : BodyType.Planet;

    const body = new CelestialBody(
      data.name,
      `${this.resourceBase}/${encodeURIComponent(data.name + '.jpg')}`,
      this.sphereGeometry,
      this.texMgr.fallback,
      orbitRadius,
      orbitalSpeed,
      rotationSpeed,
      axialTilt,
      scale,
      type,
    );
    body.tint = DEFAULT_TINTS[data.name] ?? [0.99, 0.99, 0.97];
    body.data = data;
    body.airless = !WITH_ATMOSPHERE.has(data.name);
    body.setOrbitAngle(this.bodies.length * 2.39996322972865332);

    if (parent) {
      parent.addSatellite(body);
    } else if (!this.sun) {
      this.sun = body;
    }

    const link: BodyLink = {
      body,
      deItem: DE_BODY_MAP.get(data.name) ?? -1,
      iau: IAU_BY_NAME.get(data.name) ?? null,
      meshToBody: sphereMeshToBody(),
      moon: SATELLITE_ORBIT_BY_NAME.get(data.name) ?? null,
      moonTable: null,
    };

    const onTableLoaded = () => { this.ephemerisDirty = true; };
    if (SMALL_BODY_TABLES.has(data.name)) {
      const key = `bodies/${data.name}.bin`;
      const hdr = this.manifest[key];
      if (hdr) {
        link.moonTable = new MoonTable(
          hdr,
          new HttpRangeSource(`${this.resourceBase}/bodies/${encodeURIComponent(data.name + '.bin')}`),
          onTableLoaded,
        );
      }
    }
    if (link.moon) {
      const key = `moons/${data.name}.bin`;
      const hdr = this.manifest[key];
      if (hdr) {
        link.moonTable = new MoonTable(
          hdr,
          new HttpRangeSource(`${this.resourceBase}/moons/${encodeURIComponent(data.name + '.bin')}`),
          onTableLoaded,
        );
      }
    }

    if (link.iau && link.iau.radii[0] > 0 && !shapeRelPath) {
      const r = link.iau.radii;
      body.setRadii(r[0], r[2], r[1]);
    }

    this.links.push(link);
    this.bodies.push(body);
    this.scene.add(body.mesh);

    if (shapeRelPath) {
      this.loadShapeAsync(body, link, shapeRelPath);
    }
    return body;
  }

  private addComet(data: BodyData, radii?: [number, number, number]): CelestialBody {
    const c = this.createBody(data, this.sun);
    if (radii) c.setRadii(radii[0], radii[1], radii[2]);
    this.comets.push(c);

    const dustMesh = new THREE.Mesh(this.ringGeometry, createBaseBodyMaterial(BodyType.CometTail, this.texMgr.fallback));
    const ionMesh = new THREE.Mesh(this.ringGeometry, createBaseBodyMaterial(BodyType.CometTail, this.texMgr.fallback));
    dustMesh.frustumCulled = false;
    ionMesh.frustumCulled = false;
    dustMesh.renderOrder = 21;
    ionMesh.renderOrder = 22;
    dustMesh.visible = false;
    ionMesh.visible = false;
    this.scene.add(dustMesh, ionMesh);
    this.cometTailPairs.push({ comet: c, dustMesh, ionMesh });
    return c;
  }

  private buildSystem(): void {
    // --- THE CENTRE ---
    this.sun = this.createBody(Bodies.Sun, null);
    this.sun.tiltChildren = false;
    this.sun.permanent = true;
    this.sun.texture.requestLoad(this.texMgr);

    // --- BACKGROUND STAR SPHERE ---
    this.skySphere = new CelestialBody(
      'Stars',
      `${this.resourceBase}/Stars.jpg`,
      this.sphereGeometry,
      this.texMgr.fallback,
      0, 0, 0, 0, 2.5e10,
      BodyType.Sky,
    );
    this.skySphere.permanent = true;
    this.skySphere.navigable = false;
    this.skySphere.texture.requestLoad(this.texMgr);
    this.skyScene.add(this.skySphere.mesh);

    // --- INNER PLANETS AND ASTEROID ---
    this.createBody(Bodies.Mercury, this.sun);
    const venus = this.createBody(Bodies.Venus, this.sun);
    venus.atmosphere = [1.0 * 0.55, 0.90 * 0.55, 0.65 * 0.55];

    const earth = this.createBody(Bodies.Earth, this.sun);
    earth.tiltChildren = false;
    earth.clouds.url = `${this.resourceBase}/EarthClouds.jpg`;
    earth.night.url = `${this.resourceBase}/EarthNight.jpg`;
    earth.atmosphere = [0.30 * 0.45, 0.55 * 0.45, 1.0 * 0.45];
    earth.limbSoftness = 2.0 / 85.0;
    this.createBody(Bodies.Moon, earth);

    this.createBody(Bodies.Eros, this.sun, 'models/Eros.obj');

    const mars = this.createBody(Bodies.Mars, this.sun);
    mars.atmosphere = [0.95 * 0.18, 0.62 * 0.18, 0.42 * 0.18];
    this.createBody(Bodies.Phobos, mars, 'models/Phobos.tab');
    this.createBody(Bodies.Deimos, mars, 'models/Deimos.tab');

    // --- ASTEROIDS & DWARF PLANET CERES ---
    this.createBody(Bodies.Gaspra, this.sun, 'models/Gaspra.tab');
    this.createBody(Bodies.Vesta, this.sun, 'models/Vesta.tab');
    this.createBody(Bodies.Ceres, this.sun);
    this.createBody(Bodies.Pallas, this.sun, 'models/Pallas.obj');
    this.createBody(Bodies.Ida, this.sun, 'models/Ida.tab');

    // --- GAS GIANTS ---
    const jupiter = this.createBody(Bodies.Jupiter, this.sun);
    const saturn = this.createBody(Bodies.Saturn, this.sun);
    const uranus = this.createBody(Bodies.Uranus, this.sun);
    const neptune = this.createBody(Bodies.Neptune, this.sun);
    jupiter.limbSoftness = 0.006;
    saturn.limbSoftness = 0.007;
    uranus.limbSoftness = 0.016;
    neptune.limbSoftness = 0.016;

    // --- MOONS OF JUPITER ---
    for (const m of [
      Bodies.Metis, Bodies.Adrastea, Bodies.Amalthea, Bodies.Thebe,
      Bodies.Io, Bodies.Europa, Bodies.Ganymede, Bodies.Callisto,
    ]) {
      this.createBody(m, jupiter);
    }

    // --- MOONS OF SATURN ---
    for (const m of [
      Bodies.Pan, Bodies.Atlas, Bodies.Prometheus, Bodies.Pandora,
      Bodies.Epimetheus, Bodies.Janus, Bodies.Mimas, Bodies.Enceladus,
      Bodies.Tethys, Bodies.Dione, Bodies.Rhea,
    ]) {
      this.createBody(m, saturn);
    }
    this.createBody(Bodies.Titan, saturn).limbSoftness = 0.12;
    this.createBody(Bodies.Iapetus, saturn);
    this.createBody(Bodies.Hyperion, saturn).setRadii(180.1, 102.7, 133.0);

    // --- RINGS ---
    this.addRings(saturn, "Saturn's Rings", 'SaturnRings.png', 66000.0, 140920.0, 74490.0);
    this.addRings(uranus, "Uranus's Rings", 'UranusRings.png', 37850.0, 51250.0, 41350.0);

    // --- MOONS OF URANUS ---
    for (const m of [
      Bodies.Puck, Bodies.Miranda, Bodies.Ariel, Bodies.Umbriel, Bodies.Titania, Bodies.Oberon,
    ]) {
      this.createBody(m, uranus);
    }

    // --- MOONS OF NEPTUNE ---
    for (const m of [
      Bodies.Despina, Bodies.Galatea, Bodies.Larissa, Bodies.Triton, Bodies.Proteus, Bodies.Nereid,
    ]) {
      this.createBody(m, neptune);
    }

    // --- OUTER DWARF PLANETS AND MOONS ---
    const pluto = this.createBody(Bodies.Pluto, this.sun);
    this.createBody(Bodies.Charon, pluto);
    for (const d of [
      Bodies.Haumea, Bodies.Makemake, Bodies.Eris,
      Bodies.Quaoar, Bodies.Orcus, Bodies.Gonggong, Bodies.Sedna,
    ]) {
      this.createBody(d, this.sun);
    }
    this.createBody(Bodies.Arrokoth, this.sun).setRadii(18.0, 5.0, 10.0);

    // --- COMETS ---
    this.addComet(Bodies.Halley, [7.65, 3.6, 3.6]);
    this.addComet(Bodies.Encke);
    this.addComet(Bodies.Tempel1, [3.8, 2.45, 2.45]);
    this.addComet(Bodies.ChuryumovGerasimenko);
    this.addComet(Bodies.Hartley2, [1.1, 0.35, 0.35]);
    this.addComet(Bodies.HaleBopp);
  }
}
