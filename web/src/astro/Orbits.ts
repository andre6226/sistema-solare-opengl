import {
  clamp,
  mat3MulVec,
  smoothstep,
  TWO_PI,
  v3Add,
  v3Dot,
  v3Len,
  v3Norm,
  v3Scale,
  v3Sub,
  type Mat3,
  type Vec3,
} from '../math/dvec3';
import {
  AU_KM,
  emptyKeplerianBasis,
  evaluateOrbitVertex,
  J2000_EPOCH_JD,
  osculatingBasis,
  satelliteBasis,
  SECONDS_PER_DAY,
  type KeplerianBasis,
} from './AstronomicalData';
import { DeItem, type Ephemeris, type MoonTable } from './Ephemeris';
import type { SatelliteOrbit } from './SatelliteOrbits';

const MAJOR_PLANETS = new Set([
  'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto',
]);

export function orbitFade(viewKm: number, orbitKm: number): number {
  return smoothstep(0.003, 0.03, viewKm / orbitKm);
}

export function isMinorBody(name: string, orbitsTheSun: boolean): boolean {
  return orbitsTheSun && !MAJOR_PLANETS.has(name);
}

export function moonPosition(s: SatelliteOrbit, table: MoonTable, jdTdb: number): Vec3 {
  const b = satelliteBasis(s, jdTdb - J2000_EPOCH_JD);
  return v3Add(evaluateOrbitVertex(b, b.E_rad), table.offset(jdTdb));
}

export function moonLine(s: SatelliteOrbit, table: MoonTable, jdTdb: number): KeplerianBasis {
  const dt = 1.0e-3;
  const pPlus = moonPosition(s, table, jdTdb + dt);
  const pMinus = moonPosition(s, table, jdTdb - dt);
  const v = v3Scale(v3Sub(pPlus, pMinus), 1.0 / (2.0 * dt * SECONDS_PER_DAY));
  const n = s.meanMotion / SECONDS_PER_DAY;
  const a = Math.abs(s.a);
  return osculatingBasis(moonPosition(s, table, jdTdb), v, n * n * a * a * a);
}

export function offAnyEllipse(s: SatelliteOrbit): boolean {
  return s.fitErrorDeg > 10.0;
}

export function measuredTurn(s: SatelliteOrbit, table: MoonTable, jdTdb: number): KeplerianBasis {
  const turn = TWO_PI / s.meanMotion;
  const steps = 64;
  let swept = 0.0, nearest = 1e30, farthest = 0.0;
  let prev = moonPosition(s, table, jdTdb - 0.5 * turn);
  for (let k = 1; k <= steps; ++k) {
    const p = moonPosition(s, table, jdTdb + (k / steps - 0.5) * turn);
    swept += Math.acos(clamp(v3Dot(v3Norm(prev), v3Norm(p)), -1.0, 1.0));
    const len = v3Len(p);
    if (len < nearest) nearest = len;
    if (len > farthest) farthest = len;
    prev = p;
  }
  const b = emptyKeplerianBasis();
  b.a_km = 0.5 * (nearest + farthest);
  b.periodDays = (turn * TWO_PI) / swept;
  return b;
}

export function smallBodyLine(
  eph: Ephemeris,
  table: MoonTable,
  jdTdb: number,
): { basis: KeplerianBasis; fromSun: Vec3 } {
  const sunAt = (jd: number) => eph.evaluate(DeItem.Sun, jd).position;
  const sunNow = sunAt(jdTdb);
  const p = v3Sub(table.offset(jdTdb), sunNow);
  const w = smoothstep(3.0, 10.0, v3Len(p) / AU_KM);
  const rel = (jd: number) => v3Sub(table.offset(jd), v3Scale(sunAt(jd), 1.0 - w));
  let planets = 0.0;
  for (let i = 1; i < 10; ++i) planets += eph.gravitationalParameter(i);
  const vel = v3Scale(v3Sub(rel(jdTdb + 0.5), rel(jdTdb - 0.5)), 1.0 / SECONDS_PER_DAY);
  const basis = osculatingBasis(rel(jdTdb), vel, eph.gravitationalParameter(0) + w * planets);
  basis.focus_world = v3Scale(sunNow, -w);
  return { basis, fromSun: p };
}

export function plutoBarycentreOffset(charon: Readonly<Vec3>, eph: Ephemeris): Vec3 {
  return v3Scale(charon, 106.10 / eph.gravitationalParameter(9));
}

export function rotatedBasis(b: KeplerianBasis, toWorld: Readonly<Mat3>): KeplerianBasis {
  return {
    ...b,
    P_world: mat3MulVec(toWorld, b.P_world),
    Q_world: mat3MulVec(toWorld, b.Q_world),
    focus_world: mat3MulVec(toWorld, b.focus_world),
  };
}
