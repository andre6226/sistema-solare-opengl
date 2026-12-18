// Double-precision 3D vector & column-major 3x3 matrix helpers (matching GLM dvec3 / dmat3).
// JS numbers are IEEE-754 float64, so all orbital and ephemeris math stays in full double precision
// before camera-relative subtraction produces float32 render coordinates.

export type Vec3 = [number, number, number];

// Column-major 3x3 matrix: columns are [m[0..2], m[3..5], m[6..8]], matching glm::dmat3.
export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const TWO_PI = Math.PI * 2;
export const HALF_PI = Math.PI * 0.5;

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function v3(x = 0, y = 0, z = 0): Vec3 {
  return [x, y, z];
}

export function v3Add(a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function v3Sub(a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function v3Scale(a: Readonly<Vec3>, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function v3Neg(a: Readonly<Vec3>): Vec3 {
  return [-a[0], -a[1], -a[2]];
}

export function v3Dot(a: Readonly<Vec3>, b: Readonly<Vec3>): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function v3Cross(a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function v3LenSq(a: Readonly<Vec3>): number {
  return a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
}

export function v3Len(a: Readonly<Vec3>): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function v3Norm(a: Readonly<Vec3>): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}

export function mat3Identity(): Mat3 {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

export function mat3FromCols(c0: Readonly<Vec3>, c1: Readonly<Vec3>, c2: Readonly<Vec3>): Mat3 {
  return [c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], c2[0], c2[1], c2[2]];
}

export function mat3Col(m: Readonly<Mat3>, col: 0 | 1 | 2): Vec3 {
  const i = col * 3;
  return [m[i], m[i + 1], m[i + 2]];
}

export function mat3MulVec(m: Readonly<Mat3>, v: Readonly<Vec3>): Vec3 {
  return [
    m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
    m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
    m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
  ];
}

export function mat3Mul(a: Readonly<Mat3>, b: Readonly<Mat3>): Mat3 {
  return [
    a[0] * b[0] + a[3] * b[1] + a[6] * b[2],
    a[1] * b[0] + a[4] * b[1] + a[7] * b[2],
    a[2] * b[0] + a[5] * b[1] + a[8] * b[2],

    a[0] * b[3] + a[3] * b[4] + a[6] * b[5],
    a[1] * b[3] + a[4] * b[4] + a[7] * b[5],
    a[2] * b[3] + a[5] * b[4] + a[8] * b[5],

    a[0] * b[6] + a[3] * b[7] + a[6] * b[8],
    a[1] * b[6] + a[4] * b[7] + a[7] * b[8],
    a[2] * b[6] + a[5] * b[7] + a[8] * b[8],
  ];
}

export function mat3Transpose(m: Readonly<Mat3>): Mat3 {
  return [
    m[0], m[3], m[6],
    m[1], m[4], m[7],
    m[2], m[5], m[8],
  ];
}

export function mat3Inverse(m: Readonly<Mat3>): Mat3 {
  // m is column-major: col 0 = [m0,m1,m2], col 1 = [m3,m4,m5], col 2 = [m6,m7,m8].
  const m00 = m[0], m10 = m[1], m20 = m[2];
  const m01 = m[3], m11 = m[4], m21 = m[5];
  const m02 = m[6], m12 = m[7], m22 = m[8];

  // Cofactors C_ij; inverse = adjugate / det where adj_ij = C_ji.
  const c00 = m11 * m22 - m12 * m21;
  const c10 = -(m01 * m22 - m02 * m21);
  const c20 = m01 * m12 - m02 * m11;

  const det = m00 * c00 + m10 * c10 + m20 * c20;
  if (Math.abs(det) < 1e-30) return mat3Identity();
  const inv = 1 / det;

  const c01 = -(m10 * m22 - m12 * m20);
  const c11 = m00 * m22 - m02 * m20;
  const c21 = -(m00 * m12 - m02 * m10);

  const c02 = m10 * m21 - m11 * m20;
  const c12 = -(m00 * m21 - m01 * m20);
  const c22 = m00 * m11 - m01 * m10;

  // Store column-major: col j has (adj_0j, adj_1j, adj_2j) = (C_j0, C_j1, C_j2).
  return [
    c00 * inv, c01 * inv, c02 * inv,
    c10 * inv, c11 * inv, c12 * inv,
    c20 * inv, c21 * inv, c22 * inv,
  ];
}

// Active right-handed rotations, column-major, matching Astro::rotationX/Y/Z in AstronomicalData.hpp.
export function rotationX(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, c, s, 0, -s, c];
}

export function rotationY(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, -s, 0, 1, 0, s, 0, c];
}

export function rotationZ(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, 0, -s, c, 0, 0, 0, 1];
}
