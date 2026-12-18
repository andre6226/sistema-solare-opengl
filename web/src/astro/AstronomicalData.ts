import {
  clamp,
  DEG2RAD,
  HALF_PI,
  mat3FromCols,
  mat3Mul,
  mat3MulVec,
  mat3Transpose,
  rotationX,
  rotationY,
  rotationZ,
  TWO_PI,
  v3,
  v3Add,
  v3Cross,
  v3Dot,
  v3Len,
  v3Neg,
  v3Norm,
  v3Scale,
  v3Sub,
  type Mat3,
  type Vec3,
} from '../math/dvec3';
import type { SatelliteOrbit } from './SatelliteOrbits';

export const AU_KM = 149597870.7;
export const J2000_EPOCH_JD = 2451545.0;
export const UNIX_EPOCH_JD = 2440587.5;
export const SECONDS_PER_DAY = 86400.0;
export const DAYS_PER_JULIAN_CENTURY = 36525.0;
export const SECONDS_PER_JULIAN_CENTURY = 3155760000.0;
export const UNIX_TO_J2000_SECONDS = 946728000.0;
export const ARCSEC = Math.PI / (180.0 * 3600.0);
export const J2000_OBLIQUITY_ARCSEC = 84381.406;
export const MOON_DISTANCE_LIMIT_KM = 6000000.0;

export const NORTH_GALACTIC_POLE_RA_DEG = 192.85948;
export const NORTH_GALACTIC_POLE_DEC_DEG = 27.12825;
export const GALACTIC_CENTRE_RA_DEG = 266.405;
export const GALACTIC_CENTRE_DEC_DEG = -28.936;
export const ECLIPTIC_OBLIQUITY_DEG = 23.4392911;

export interface KeplerianElements {
  a0: number; aDot: number;
  e0: number; eDot: number;
  i0: number; iDot: number;
  L0: number; LDot: number;
  wBar0: number; wBarDot: number;
  node0: number; nodeDot: number;
  isDistanceKm: boolean;
}

export interface BodyData {
  name: string;
  radiusKm: number;
  distanceFromParentKm: number;
  orbitalPeriodDays: number;
  rotationPeriodDays: number;
  axialTiltDegrees: number;
  orbit: KeplerianElements;
}

export interface KeplerianBasis {
  P_world: Vec3;
  Q_world: Vec3;
  a_km: number;
  e: number;
  M_rad: number;
  E_rad: number;
  focus_world: Vec3;
  periodDays: number;
}

export function emptyKeplerianBasis(): KeplerianBasis {
  return {
    P_world: [0, 0, 0],
    Q_world: [0, 0, 0],
    a_km: 0,
    e: 0,
    M_rad: 0,
    E_rad: 0,
    focus_world: [0, 0, 0],
    periodDays: 0,
  };
}

export function unixToJulianCenturies(unixSeconds: number): number {
  return (unixSeconds - UNIX_TO_J2000_SECONDS) / SECONDS_PER_JULIAN_CENTURY;
}

export function unixToJulianDate(unixSeconds: number): number {
  return UNIX_EPOCH_JD + unixSeconds / SECONDS_PER_DAY;
}

export function solveKepler(M_rad: number, e: number): number {
  let M = M_rad % TWO_PI;
  if (M > Math.PI) M -= TWO_PI;
  if (M < -Math.PI) M += TWO_PI;

  let E: number;
  if (e < 0.8) {
    E = M + e * Math.sin(M);
  } else {
    const sgn = Math.sin(M) >= 0.0 ? 1.0 : -1.0;
    E = M + sgn * 0.85 * e;
  }

  for (let iter = 0; iter < 15; ++iter) {
    const f = E - e * Math.sin(E) - M;
    const fPrime = 1.0 - e * Math.cos(E);
    E -= f / fPrime;
    if (Math.abs(f) < 1.0e-12) break;
  }
  return E;
}

export function evaluateKeplerianBasis(el: KeplerianElements, T: number): KeplerianBasis {
  const b = emptyKeplerianBasis();
  if (el.a0 <= 0.0) return b;

  const a = el.a0 + el.aDot * T;
  b.a_km = el.isDistanceKm ? a : a * AU_KM;
  b.e = clamp(el.e0 + el.eDot * T, 0.0, 0.9999);

  const i_rad = (el.i0 + el.iDot * T) * DEG2RAD;
  const L_rad = (el.L0 + el.LDot * T) * DEG2RAD;
  const wBar_rad = (el.wBar0 + el.wBarDot * T) * DEG2RAD;
  const node_rad = (el.node0 + el.nodeDot * T) * DEG2RAD;

  const w_rad = wBar_rad - node_rad;
  b.M_rad = L_rad - wBar_rad;
  b.E_rad = solveKepler(b.M_rad, b.e);

  const cosO = Math.cos(node_rad), sinO = Math.sin(node_rad);
  const cosW = Math.cos(w_rad), sinW = Math.sin(w_rad);
  const cosi = Math.cos(i_rad), sini = Math.sin(i_rad);

  const Px = cosO * cosW - sinO * sinW * cosi;
  const Py = sinO * cosW + cosO * sinW * cosi;
  const Pz = sinW * sini;

  const Qx = -cosO * sinW - sinO * cosW * cosi;
  const Qy = -sinO * sinW + cosO * cosW * cosi;
  const Qz = cosW * sini;

  b.P_world = [Px, Pz, -Py];
  b.Q_world = [Qx, Qz, -Qy];
  return b;
}

export function evaluateOrbitVertex(b: KeplerianBasis, E_rad: number): Vec3 {
  const cosE = Math.cos(E_rad);
  const sinE = Math.sin(E_rad);
  const xPrime = b.a_km * (cosE - b.e);
  const yPrime = b.a_km * Math.sqrt(Math.max(0.0, 1.0 - b.e * b.e)) * sinE;
  return v3Add(v3Scale(b.P_world, xPrime), v3Scale(b.Q_world, yPrime));
}

export function evaluateKeplerianPosition(el: KeplerianElements, T: number): Vec3 {
  if (el.a0 <= 0.0) return v3();
  const b = evaluateKeplerianBasis(el, T);
  return evaluateOrbitVertex(b, b.E_rad);
}

const DELTA_T_MEASURED: readonly number[] = [
  -2.70, -1.48, -0.08, 1.26, 2.59, 3.92, 5.20, 6.29, 7.68, 9.13,
  10.38, 11.64, 13.23, 14.69, 16.00, 17.19, 18.19, 19.13, 20.14, 20.86,
  21.41, 22.06, 22.51, 23.01, 23.46, 23.63, 23.95, 24.39, 24.34, 24.10,
  24.02, 23.98, 23.89, 23.93, 23.88, 23.91, 23.76, 23.91, 23.96, 24.04,
  24.35, 24.82, 25.30, 25.77, 26.27, 26.76, 27.27, 27.77, 28.25, 28.70,
  29.15, 29.57, 29.97, 30.36, 30.72, 31.07, 31.35, 31.68, 32.17, 32.67,
  33.15, 33.58, 33.99, 34.47, 35.03, 35.74, 36.55, 37.43, 38.29, 39.20,
  40.18, 41.17, 42.23, 43.37, 44.48, 45.48, 46.46, 47.52, 48.53, 49.59,
  50.54, 51.38, 52.17, 52.96, 53.79, 54.34, 54.87, 55.32, 55.82, 56.30,
  56.86, 57.57, 58.31, 59.12, 59.98, 60.79, 61.63, 62.30, 62.97, 63.47,
  63.83, 64.09, 64.30, 64.47, 64.57, 64.69, 64.85, 65.15, 65.46, 65.78,
  66.07, 66.32, 66.60, 66.91, 67.28, 67.64, 68.10, 68.59, 68.97, 69.22,
  69.36, 69.36, 69.29, 69.20, 69.18, 69.14, 69.11,
];

export function deltaTSeconds(unixUtc: number): number {
  const last = DELTA_T_MEASURED.length - 1;
  const year = 1970.0 + unixUtc / (365.2425 * SECONDS_PER_DAY);
  if (year <= 1900.0) return DELTA_T_MEASURED[0];
  if (year < 1900.0 + last) {
    const i = Math.trunc(year - 1900.0);
    return DELTA_T_MEASURED[i] + (DELTA_T_MEASURED[i + 1] - DELTA_T_MEASURED[i]) * (year - 1900.0 - i);
  }
  const t = (year - 1900.0 - last) / 100.0;
  return DELTA_T_MEASURED[last] + 100.0 * (DELTA_T_MEASURED[last] - DELTA_T_MEASURED[last - 1]) * t + 32.0 * t * t;
}

const ECLIPTIC_TO_WORLD: Mat3 = [1, 0, 0, 0, 0, -1, 0, 1, 0];
const ICRF_TO_WORLD: Mat3 = mat3Mul(ECLIPTIC_TO_WORLD, rotationX(-J2000_OBLIQUITY_ARCSEC * ARCSEC));
const SPHERE_MESH_TO_BODY: Mat3 = [-1, 0, 0, 0, 0, 1, 0, 1, 0];
const SHAPE_MODEL_MESH_TO_BODY: Mat3 = [1, 0, 0, 0, 0, 1, 0, -1, 0];
const SKY_TEXTURE_TO_GALACTIC: Mat3 = [-1, 0, 0, 0, 0, -1, 0, -1, 0];

export function eclipticToWorld(): Mat3 { return ECLIPTIC_TO_WORLD; }
export function icrfToWorld(): Mat3 { return ICRF_TO_WORLD; }
export function sphereMeshToBody(): Mat3 { return SPHERE_MESH_TO_BODY; }
export function shapeModelMeshToBody(): Mat3 { return SHAPE_MODEL_MESH_TO_BODY; }
export function skyTextureToGalactic(): Mat3 { return SKY_TEXTURE_TO_GALACTIC; }

export function poleToIcrf(ra: number, dec: number, w: number): Mat3 {
  return mat3Mul(mat3Mul(rotationZ(HALF_PI + ra), rotationX(HALF_PI - dec)), rotationZ(w));
}

export function earthToIcrf(jdUt1: number, jdTt: number, dpsi: number, deps: number, withSpin = true): Mat3 {
  const t = (jdTt - J2000_EPOCH_JD) / DAYS_PER_JULIAN_CENTURY;
  const zeta = (2.650545 + t * (2306.083227 + t * (0.2988499 + t * 0.01801828))) * ARCSEC;
  const z = (-2.650545 + t * (2306.077181 + t * (1.0927348 + t * 0.01826837))) * ARCSEC;
  const theta = (t * (2004.191903 - t * (0.4294934 + t * 0.04182264))) * ARCSEC;
  const eps = (J2000_OBLIQUITY_ARCSEC - t * (46.836769 + t * (0.0001831 - t * 0.00200340))) * ARCSEC;

  const du = jdUt1 - J2000_EPOCH_JD;
  const era = TWO_PI * ((0.7790572732640 + 1.00273781191135448 * du) % 1.0);
  const gmst = era + (0.014506 + t * (4612.156534 + t * 1.3915817)) * ARCSEC;
  const gast = gmst + dpsi * Math.cos(eps);

  const precession = mat3Mul(mat3Mul(rotationZ(z), rotationY(-theta)), rotationZ(zeta));
  const nutation = mat3Mul(mat3Mul(rotationX(eps + deps), rotationZ(dpsi)), rotationX(-eps));
  const toTrue = mat3Transpose(mat3Mul(nutation, precession));
  return withSpin ? mat3Mul(toTrue, rotationZ(gast)) : toTrue;
}

export function moonToIcrf(euler: Readonly<Vec3>): Mat3 {
  return mat3Mul(mat3Mul(rotationZ(euler[0]), rotationX(euler[1])), rotationZ(euler[2]));
}

export function osculatingBasis(r: Readonly<Vec3>, v: Readonly<Vec3>, mu: number): KeplerianBasis {
  const b = emptyKeplerianBasis();
  const rLen = v3Len(r);
  const h = v3Cross(r, v);
  const eVec = v3Sub(v3Scale(v3Cross(v, h), 1.0 / mu), v3Scale(r, 1.0 / rLen));
  b.a_km = 1.0 / (2.0 / rLen - v3Dot(v, v) / mu);
  const eLen = v3Len(eVec);
  b.e = Math.min(eLen, 0.9999);
  b.P_world = b.e > 1.0e-9 ? v3Scale(eVec, 1.0 / eLen) : v3Scale(r, 1.0 / rLen);
  b.Q_world = v3Norm(v3Cross(h, b.P_world));
  b.E_rad = Math.atan2(
    v3Dot(r, b.Q_world) / Math.sqrt(1.0 - b.e * b.e),
    v3Dot(r, b.P_world) + b.a_km * b.e,
  );
  b.M_rad = b.E_rad - b.e * Math.sin(b.E_rad);
  if (b.a_km > 0.0) {
    b.periodDays = (TWO_PI * Math.sqrt((b.a_km * b.a_km * b.a_km) / mu)) / SECONDS_PER_DAY;
  }
  return b;
}

export function satelliteBasis(s: SatelliteOrbit, days: number): KeplerianBasis {
  let lambda = s.meanLongitude0 + days * (s.meanMotion + days * s.meanMotionDrift);
  for (const l of s.librations) {
    lambda += l.amplitude * Math.sin(l.phase + l.rate * days);
  }
  const varpi = s.periapsisLongitude0 + s.periapsisRate * days;
  const node = s.node0 + s.nodeRate * days;
  const w = varpi - node;

  const z: Vec3 = [
    Math.cos(s.poleDec) * Math.cos(s.poleRa),
    Math.cos(s.poleDec) * Math.sin(s.poleRa),
    Math.sin(s.poleDec),
  ];
  const x = v3Norm(v3Cross([0, 0, 1], z));
  const laplace = mat3FromCols(x, v3Cross(z, x), z);

  const cO = Math.cos(node), sO = Math.sin(node), cw = Math.cos(w), sw = Math.sin(w);
  const ci = Math.cos(s.inclination), si = Math.sin(s.inclination);
  const b = emptyKeplerianBasis();
  b.P_world = mat3MulVec(laplace, [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si]);
  b.Q_world = mat3MulVec(laplace, [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si]);
  b.a_km = Math.abs(s.a);
  if (s.a < 0.0) {
    b.P_world = v3Neg(b.P_world);
    b.Q_world = v3Neg(b.Q_world);
  }
  b.e = s.e;
  b.M_rad = lambda - varpi;
  b.E_rad = solveKepler(b.M_rad, b.e);
  return b;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

export interface UtcParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

// Civil calendar arithmetic (Hinnant), exact for 1900-2200 matching AstronomicalData.hpp.
export function unixToUtcDateTimeParts(simUnixSeconds: number): UtcParts {
  const total = Math.floor(simUnixSeconds);
  let days = Math.trunc(total / 86400);
  let rem = total % 86400;
  if (rem < 0) {
    rem += 86400;
    days -= 1;
  }
  const hour = Math.trunc(rem / 3600);
  const minute = Math.trunc((rem % 3600) / 60);
  const second = rem % 60;

  const z = days + 719468;
  const era = Math.trunc((z >= 0 ? z : z - 146096) / 146097);
  const doe = z - era * 146097;
  const yoe = Math.trunc((doe - Math.trunc(doe / 1460) + Math.trunc(doe / 36524) - Math.trunc(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.trunc(yoe / 4) - Math.trunc(yoe / 100));
  const mp = Math.trunc((5 * doy + 2) / 153);
  const day = doy - Math.trunc((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
  return { year, month, day, hour, minute, second };
}

export function utcDateTimeToUnix(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): number {
  const y = year - (month <= 2 ? 1 : 0);
  const era = Math.trunc((y >= 0 ? y : y - 399) / 400);
  const yoe = y - era * 400;
  const doy = Math.trunc((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.trunc(yoe / 4) - Math.trunc(yoe / 100) + doy;
  const days = era * 146097 + doe - 719468;
  return days * 86400 + hour * 3600 + minute * 60 + second;
}

export function formatUtcDateTime(simUnixSeconds: number): string {
  const p = unixToUtcDateTimeParts(simUnixSeconds);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)} UTC`;
}

const LEAP_STEPS: readonly [number, number][] = [
  [1972, 7], [1973, 1], [1974, 1], [1975, 1], [1976, 1], [1977, 1], [1978, 1], [1979, 1],
  [1980, 1], [1981, 7], [1982, 7], [1983, 7], [1985, 7], [1988, 1], [1990, 1], [1991, 1],
  [1992, 7], [1993, 7], [1994, 7], [1996, 1], [1997, 7], [1999, 1], [2006, 1], [2009, 1],
  [2012, 7], [2015, 7], [2017, 1],
];
const UNIX_1972 = utcDateTimeToUnix(1972, 1, 1, 0, 0, 0);
const LEAP_UNIX: readonly number[] = LEAP_STEPS.map(([y, m]) => utcDateTimeToUnix(y, m, 1, 0, 0, 0));

export function ttMinusUtcSeconds(unixUtc: number): number {
  if (unixUtc < UNIX_1972) return deltaTSeconds(unixUtc);
  let taiMinusUtc = 10;
  for (const step of LEAP_UNIX) {
    if (unixUtc >= step) taiMinusUtc += 1;
  }
  return 32.184 + taiMinusUtc;
}

export function unixToJulianDateTdb(unixUtc: number): number {
  return unixToJulianDate(unixUtc) + ttMinusUtcSeconds(unixUtc) / SECONDS_PER_DAY;
}

export function unixToJulianDateUt1(unixUtc: number): number {
  return unixToJulianDate(unixUtc) + (ttMinusUtcSeconds(unixUtc) - deltaTSeconds(unixUtc)) / SECONDS_PER_DAY;
}

export function clampPickerValues(p: UtcParts): UtcParts {
  const year = clamp(Math.trunc(p.year), 1900, 2200);
  const month = clamp(Math.trunc(p.month), 1, 12);
  const day = clamp(Math.trunc(p.day), 1, daysInMonth(year, month));
  const hour = clamp(Math.trunc(p.hour), 0, 23);
  const minute = clamp(Math.trunc(p.minute), 0, 59);
  const second = clamp(Math.trunc(p.second), 0, 59);
  return { year, month, day, hour, minute, second };
}

export function equatorialDirection(raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}

export function galacticToWorld(): Mat3 {
  const zGal = v3Norm(equatorialDirection(NORTH_GALACTIC_POLE_RA_DEG, NORTH_GALACTIC_POLE_DEC_DEG));
  let xGal = v3Norm(equatorialDirection(GALACTIC_CENTRE_RA_DEG, GALACTIC_CENTRE_DEC_DEG));
  xGal = v3Norm(v3Sub(xGal, v3Scale(zGal, v3Dot(zGal, xGal))));
  const yGal = v3Cross(zGal, xGal);
  const galacticToEquatorial = mat3FromCols(xGal, yGal, zGal);

  const e = ECLIPTIC_OBLIQUITY_DEG * DEG2RAD;
  const equatorialToEcliptic: Mat3 = [
    1, 0, 0,
    0, Math.cos(e), -Math.sin(e),
    0, Math.sin(e), Math.cos(e),
  ];

  return mat3Mul(mat3Mul(ECLIPTIC_TO_WORLD, equatorialToEcliptic), galacticToEquatorial);
}

export class ScaleConverter {
  private readonly scaleFactor = 1.0;
  private readonly baseSpeed = 0.03;

  getOrbitRadius(body: BodyData): number {
    return body.distanceFromParentKm * this.scaleFactor;
  }

  getScale(body: BodyData): number {
    return body.radiusKm * this.scaleFactor;
  }

  getOrbitalSpeed(body: BodyData): number {
    if (body.orbitalPeriodDays === 0.0) return 0.0;
    return clamp(this.baseSpeed / body.orbitalPeriodDays, -2.0, 2.0);
  }

  getRotationSpeed(body: BodyData): number {
    if (body.rotationPeriodDays === 0.0) return 0.0;
    const period = body.axialTiltDegrees > 90.0 ? Math.abs(body.rotationPeriodDays) : body.rotationPeriodDays;
    return clamp(this.baseSpeed / period, -2.0, 2.0);
  }

  getAxialTilt(body: BodyData): number {
    return body.axialTiltDegrees * DEG2RAD;
  }
}
