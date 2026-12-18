import * as THREE from 'three';
import { clamp, DEG2RAD, TWO_PI } from '../math/dvec3';

// Exact UV sphere parameterisation matching SolarSystem/Sphere.hpp (50 parallels, 100 meridians)
// so sphereMeshToBody() and all planetary textures align to the degree with the C++ app.
export function createSphereGeometry(radius = 1, parallels = 50, meridians = 100): THREE.BufferGeometry {
  const vertexCount = (parallels + 1) * (meridians + 1);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  let vi = 0, ui = 0;
  for (let i = 0; i <= parallels; ++i) {
    const phi = (Math.PI * i) / parallels;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const v = 1 - i / parallels;
    for (let j = 0; j <= meridians; ++j) {
      const theta = (TWO_PI * j) / meridians;
      const nx = sinPhi * Math.cos(theta);
      const ny = cosPhi;
      const nz = sinPhi * Math.sin(theta);

      positions[vi] = radius * nx;
      positions[vi + 1] = radius * ny;
      positions[vi + 2] = radius * nz;
      normals[vi] = nx;
      normals[vi + 1] = ny;
      normals[vi + 2] = nz;
      vi += 3;

      uvs[ui] = 1 - j / meridians;
      uvs[ui + 1] = v;
      ui += 2;
    }
  }

  const indices = new Uint32Array(parallels * meridians * 6);
  let ii = 0;
  for (let i = 0; i < parallels; ++i) {
    for (let j = 0; j < meridians; ++j) {
      const p1 = i * (meridians + 1) + j;
      const p2 = p1 + meridians + 1;
      indices[ii++] = p1;
      indices[ii++] = p1 + 1;
      indices[ii++] = p2;
      indices[ii++] = p1 + 1;
      indices[ii++] = p2 + 1;
      indices[ii++] = p2;
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  return geom;
}

// Unit quad in the XZ plane matching SolarSystem/Quad.hpp (rings and comet tails).
export function createRingQuadGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    -1, 0, -1,
     1, 0, -1,
     1, 0,  1,
    -1, 0,  1,
  ]);
  const normals = new Float32Array([
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
  ]);
  const uvs = new Float32Array([
    0, 1,
    1, 1,
    1, 0,
    0, 0,
  ]);
  const indices = new Uint16Array([0, 1, 2, 2, 3, 0]);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  return geom;
}

// Port of SolarSystem/ShapeModel.hpp supporting Wavefront .obj, PDS .tab lat/lon grids and plate models.
export function parseShapeModel(
  text: string,
  fileName: string,
  longitudeOffsetDegrees = 180,
): THREE.BufferGeometry {
  const positions: [number, number, number][] = [];
  const faces: [number, number, number][] = [];

  if (fileName.toLowerCase().endsWith('.obj')) {
    parseWavefront(text, positions, faces);
  } else {
    parseTabular(text, positions, faces);
  }
  if (positions.length === 0 || faces.length === 0) {
    throw new Error(`shape model '${fileName}' contains no geometry`);
  }

  // Centre and normalise to unit bounding radius.
  let minX = positions[0][0], minY = positions[0][1], minZ = positions[0][2];
  let maxX = minX, maxY = minY, maxZ = minZ;
  for (const p of positions) {
    if (p[0] < minX) minX = p[0]; else if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1]; else if (p[1] > maxY) maxY = p[1];
    if (p[2] < minZ) minZ = p[2]; else if (p[2] > maxZ) maxZ = p[2];
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  let maxR = 0;
  for (const p of positions) {
    p[0] -= cx;
    p[1] -= cy;
    p[2] -= cz;
    const r = Math.hypot(p[0], p[1], p[2]);
    if (r > maxR) maxR = r;
  }
  if (maxR > 0) {
    for (const p of positions) {
      p[0] /= maxR;
      p[1] /= maxR;
      p[2] /= maxR;
    }
  }

  // Ensure outward CCW winding.
  let outward = 0, inward = 0;
  for (const f of faces) {
    const a = positions[f[0]], b = positions[f[1]], c = positions[f[2]];
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const dot = nx * (a[0] + b[0] + c[0]) + ny * (a[1] + b[1] + c[1]) + nz * (a[2] + b[2] + c[2]);
    if (dot >= 0) outward++; else inward++;
  }
  if (inward > outward) {
    for (const f of faces) {
      const tmp = f[1];
      f[1] = f[2];
      f[2] = tmp;
    }
  }

  // Area-weighted vertex normals.
  const normals: [number, number, number][] = positions.map(() => [0, 0, 0]);
  for (const f of faces) {
    const a = positions[f[0]], b = positions[f[1]], c = positions[f[2]];
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const idx of f) {
      normals[idx][0] += nx;
      normals[idx][1] += ny;
      normals[idx][2] += nz;
    }
  }
  for (let i = 0; i < normals.length; ++i) {
    const n = normals[i];
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len > 0) {
      n[0] /= len; n[1] /= len; n[2] /= len;
    } else {
      const p = positions[i];
      const pl = Math.hypot(p[0], p[1], p[2]) || 1;
      n[0] = p[0] / pl; n[1] = p[1] / pl; n[2] = p[2] / pl;
    }
  }

  // Equirectangular UVs matching Sphere.
  const offset = longitudeOffsetDegrees / 360;
  const uvs: [number, number][] = positions.map((p) => {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    const dx = p[0] / l, dy = p[1] / l, dz = p[2] / l;
    let theta = Math.atan2(dz, dx);
    if (theta < 0) theta += TWO_PI;
    let u = 1 - theta / TWO_PI + offset;
    u -= Math.floor(u);
    const v = 1 - Math.acos(clamp(dy, -1, 1)) / Math.PI;
    return [u, v];
  });

  // Split U seam across 1 -> 0 wrap.
  const originalCount = positions.length;
  const duplicated = new Map<number, number>();
  const wrappedCopy = (index: number): number => {
    const found = duplicated.get(index);
    if (found !== undefined) return found;
    const copy = positions.length;
    positions.push([...positions[index]]);
    normals.push([...normals[index]]);
    uvs.push([uvs[index][0] + 1, uvs[index][1]]);
    duplicated.set(index, copy);
    return copy;
  };
  for (const f of faces) {
    const u0 = uvs[f[0]][0], u1 = uvs[f[1]][0], u2 = uvs[f[2]][0];
    if (Math.max(u0, u1, u2) - Math.min(u0, u1, u2) <= 0.5) continue;
    for (let k = 0; k < 3; ++k) {
      if (f[k] < originalCount && uvs[f[k]][0] < 0.5) {
        f[k] = wrappedCopy(f[k]);
      }
    }
  }

  const posArr = new Float32Array(positions.length * 3);
  const normArr = new Float32Array(normals.length * 3);
  const uvArr = new Float32Array(uvs.length * 2);
  for (let i = 0; i < positions.length; ++i) {
    posArr[i * 3] = positions[i][0];
    posArr[i * 3 + 1] = positions[i][1];
    posArr[i * 3 + 2] = positions[i][2];
    normArr[i * 3] = normals[i][0];
    normArr[i * 3 + 1] = normals[i][1];
    normArr[i * 3 + 2] = normals[i][2];
    uvArr[i * 2] = uvs[i][0];
    uvArr[i * 2 + 1] = uvs[i][1];
  }
  const idxArr = new Uint32Array(faces.length * 3);
  for (let i = 0; i < faces.length; ++i) {
    idxArr[i * 3] = faces[i][0];
    idxArr[i * 3 + 1] = faces[i][1];
    idxArr[i * 3 + 2] = faces[i][2];
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geom.setIndex(new THREE.BufferAttribute(idxArr, 1));
  return geom;
}

function parseWavefront(
  text: string,
  positions: [number, number, number][],
  faces: [number, number, number][],
): void {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'v' && parts.length >= 4) {
      const x = Number(parts[1]), y = Number(parts[2]), z = Number(parts[3]);
      positions.push([x, z, -y]);
    } else if (parts[0] === 'f' && parts.length >= 4) {
      const corners: number[] = [];
      for (let i = 1; i < parts.length; ++i) {
        const token = parts[i].split('/')[0];
        if (!token) continue;
        corners.push(Number.parseInt(token, 10) - 1);
      }
      for (let i = 2; i < corners.length; ++i) {
        faces.push([corners[0], corners[i - 1], corners[i]]);
      }
    }
  }
}

function parseTabular(
  text: string,
  positions: [number, number, number][],
  faces: [number, number, number][],
): void {
  const lines = text.split(/\r?\n/);
  let firstCols = 0;
  for (const raw of lines) {
    const nums = raw.trim().split(/\s+/).filter(Boolean).map(Number).filter((n) => !Number.isNaN(n));
    if (nums.length > 0) {
      firstCols = nums.length;
      break;
    }
  }
  if (firstCols === 3) {
    const samples: [number, number, number][] = [];
    for (const raw of lines) {
      const p = raw.trim().split(/\s+/);
      if (p.length >= 3) {
        const lat = Number(p[0]), lon = Number(p[1]), r = Number(p[2]);
        if (!Number.isNaN(lat) && !Number.isNaN(lon) && !Number.isNaN(r)) {
          samples.push([lat, lon, r]);
        }
      }
    }
    if (samples.length < 4) return;
    let lonCount = 1;
    while (lonCount < samples.length && samples[lonCount][0] === samples[0][0]) lonCount++;
    const latCount = Math.floor(samples.length / lonCount);
    if (lonCount < 3 || latCount < 3) return;
    for (let k = 0; k < latCount * lonCount; ++k) {
      const phi = (90 - samples[k][0]) * DEG2RAD;
      const theta = samples[k][1] * DEG2RAD;
      const r = samples[k][2];
      positions.push([
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta),
      ]);
    }
    for (let i = 0; i + 1 < latCount; ++i) {
      for (let j = 0; j + 1 < lonCount; ++j) {
        const p1 = i * lonCount + j;
        const p2 = p1 + lonCount;
        faces.push([p1, p1 + 1, p2]);
        faces.push([p1 + 1, p2 + 1, p2]);
      }
    }
  } else {
    // PDS plate model: "<vertexTotal> <facetTotal>" header then vertices and faces.
    let idx = 0;
    let vertexTotal = 0, facetTotal = 0;
    while (idx < lines.length) {
      const nums = lines[idx++].trim().split(/\s+/).filter(Boolean).map(Number);
      if (nums.length >= 2 && !Number.isNaN(nums[0]) && !Number.isNaN(nums[1])) {
        vertexTotal = nums[0];
        facetTotal = nums[1];
        break;
      }
    }
    const readRow = (): [number, number, number] | null => {
      while (idx < lines.length) {
        const nums = lines[idx++].trim().split(/\s+/).filter(Boolean).map(Number).filter((n) => !Number.isNaN(n));
        if (nums.length === 3) return [nums[0], nums[1], nums[2]];
        if (nums.length >= 4) return [nums[1], nums[2], nums[3]];
      }
      return null;
    };
    for (let i = 0; i < vertexTotal; ++i) {
      const row = readRow();
      if (!row) break;
      positions.push(row);
    }
    for (let i = 0; i < facetTotal; ++i) {
      const row = readRow();
      if (!row) break;
      faces.push([row[0] - 1, row[1] - 1, row[2] - 1]);
    }
  }
}
