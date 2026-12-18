import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  clampPickerValues,
  daysInMonth,
  earthToIcrf,
  SECONDS_PER_DAY,
  unixToJulianDate,
  unixToJulianDateTdb,
  unixToJulianDateUt1,
  unixToUtcDateTimeParts,
  utcDateTimeToUnix,
} from '../src/astro/AstronomicalData';
import {
  BufferByteSource,
  DeItem,
  Ephemeris,
  MoonTable,
  type MoonTableHeader,
} from '../src/astro/Ephemeris';
import { isMinorBody, moonPosition, orbitFade } from '../src/astro/Orbits';
import { SATELLITE_ORBIT_BY_NAME } from '../src/astro/SatelliteOrbits';
import { mat3Inverse, mat3Mul, mat3MulVec, mat3Transpose, rotationX, rotationY, rotationZ, v3Add, v3Cross, v3Len, v3Norm } from '../src/math/dvec3';
import { parseShapeModel } from '../src/render/Geometries';
import { casterCanShadow } from '../src/scene/CelestialBody';
import {
  bestNameMatch,
  isBodyActiveForStreaming,
  pickEvictionVictim,
  shouldLoadBodyTexture,
  TEXTURE_KEEP_RADIUS,
  TEXTURE_LOAD_RADIUS,
  type TextureStreamEntry,
} from '../src/scene/SolarSystem';
import { travelDistance, travelRemaining } from '../src/scene/Travel';

const RESOURCES = path.resolve(__dirname, '../../resources');

function readArrayBuffer(filePath: string): ArrayBuffer {
  const buf = fs.readFileSync(filePath);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

describe('Calendar & Time Picker arithmetic', () => {
  it('computes leap years and daysInMonth accurately', () => {
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2023, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(1900, 2)).toBe(28);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 10)).toBe(31);
  });

  it('round-trips pre-1970 and future UTC timestamps exactly', () => {
    const epochs = [
      -2208988800, // 1900-01-01
      -1596629465, // 1919-05-29 Eddington eclipse
      0,           // 1970-01-01
      946728000,   // 2000-01-01 12:00:00
      1712600280,  // 2024-04-08 Great North American Eclipse
      7289654399,  // 2200-12-31 23:59:59
    ];
    for (const orig of epochs) {
      const p = unixToUtcDateTimeParts(orig);
      expect(utcDateTimeToUnix(p.year, p.month, p.day, p.hour, p.minute, p.second)).toBe(orig);
    }
  });

  it('clamps picker values and leap days cleanly', () => {
    expect(clampPickerValues({ year: 1850, month: 15, day: 35, hour: 26, minute: 70, second: 90 })).toEqual({
      year: 1900, month: 12, day: 31, hour: 23, minute: 59, second: 59,
    });
    expect(clampPickerValues({ year: 2024, month: 2, day: 31, hour: 0, minute: 0, second: 0 }).day).toBe(29);
    expect(clampPickerValues({ year: 2023, month: 2, day: 31, hour: 0, minute: 0, second: 0 }).day).toBe(28);
  });
});

describe('NASA JPL DE440 Ephemeris & Eclipses', () => {
  const deBuf = readArrayBuffer(path.join(RESOURCES, 'de440_1900_2200.bin'));
  const ephFull = Ephemeris.fromBuffer(deBuf);

  it('matches NASA solar eclipse catalogue 1901-2200 within 2 s and 0.0005 Earth radii', async () => {
    const streamed = await Ephemeris.load(new BufferByteSource(deBuf));
    const eclipses = [
      { y: 1901, mo: 5, d: 18, h: 5, mi: 33, s: 48, gamma: -0.3626 },
      { y: 1919, mo: 5, d: 29, h: 13, mi: 8, s: 55, gamma: -0.2955 },
      { y: 1973, mo: 6, d: 30, h: 11, mi: 38, s: 41, gamma: -0.0785 },
      { y: 1999, mo: 8, d: 11, h: 11, mi: 4, s: 9, gamma: 0.5062 },
      { y: 2026, mo: 8, d: 12, h: 17, mi: 47, s: 6, gamma: 0.8977 },
      { y: 2027, mo: 8, d: 2, h: 10, mi: 7, s: 50, gamma: 0.1421 },
      { y: 2099, mo: 9, d: 14, h: 16, mi: 57, s: 53, gamma: 0.3942 },
      { y: 2200, mo: 4, d: 14, h: 15, mi: 49, s: 57, gamma: 0.5847 },
    ];

    for (const x of eclipses) {
      const jd0 = unixToJulianDate(utcDateTimeToUnix(x.y, x.mo, x.d, x.h, x.mi, x.s));
      await streamed.ensureJd(jd0);

      let best = 1e9, bestDt = 0;
      for (let dt = -120; dt <= 120; dt += 0.25) {
        const jd = jd0 + dt / SECONDS_PER_DAY;
        const moon = streamed.moonForShadows(jd).position;
        const earth = streamed.earthForShadows(jd).position;
        const axis = v3Norm(v3Add(moon, earth));
        const miss = v3Len(v3Cross(moon, axis)) / 6378.137;
        if (miss < best) { best = miss; bestDt = dt; }
      }
      expect(Math.abs(bestDt)).toBeLessThanOrEqual(2.0);
      expect(Math.abs(best - Math.abs(x.gamma))).toBeLessThan(0.0005);

      // Windowed Range-streamed DE440 must be bit-identical to full-buffer DE440.
      expect(streamed.evaluate(DeItem.EarthMoonBarycentre, jd0).position)
        .toEqual(ephFull.evaluate(DeItem.EarthMoonBarycentre, jd0).position);
    }
  });

  it('places the subsolar point near Greenwich at noon UTC', () => {
    const unix = utcDateTimeToUnix(2026, 6, 21, 12, 0, 0);
    const jdUt = unixToJulianDateUt1(unix);
    const jdTdb = unixToJulianDateTdb(unix);
    const nut = ephFull.evaluate(DeItem.Nutation, jdTdb).position;
    const toIcrf = earthToIcrf(jdUt, jdTdb, nut[0], nut[1], true);
    const sunFromEarth = v3Norm(ephFull.heliocentric(DeItem.EarthMoonBarycentre, jdTdb).position.map((v) => -v) as [number, number, number]);
    const subSolar = mat3MulVec(mat3Transpose(toIcrf), sunFromEarth);
    const lonDeg = Math.atan2(subSolar[1], subSolar[0]) * (180 / Math.PI);
    const latDeg = Math.asin(subSolar[2]) * (180 / Math.PI);
    expect(Math.abs(lonDeg)).toBeLessThan(5); // equation of time at June solstice < 2 min (~0.5 deg)
    expect(latDeg).toBeGreaterThan(23.3);
    expect(latDeg).toBeLessThan(23.6);
  });
});

describe('Windowed MoonTable (MOONCHEB & BODYCHEB) cache consistency', () => {
  it('matches full buffer bit-for-bit across 1900, 2026 and 2199', async () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../public/ephemeris-manifest.json'), 'utf-8'),
    ) as Record<string, MoonTableHeader>;

    for (const rel of ['moons/Io.bin', 'bodies/Halley.bin']) {
      const buf = readArrayBuffer(path.join(RESOURCES, rel));
      const full = MoonTable.fromBuffer(buf);
      const streamed = new MoonTable(manifest[rel], new BufferByteSource(buf));

      for (const jd of [2415050.5, 2461000.5, 2524200.5, 2461000.5]) {
        await streamed.ensureJd(jd);
        expect(streamed.offset(jd)).toEqual(full.offset(jd));
      }
    }

    // Verify Io moonPosition stays finite and near ~421,700 km.
    const ioOrbit = SATELLITE_ORBIT_BY_NAME.get('Io')!;
    const ioBuf = readArrayBuffer(path.join(RESOURCES, 'moons/Io.bin'));
    const ioTable = MoonTable.fromBuffer(ioBuf);
    const r = v3Len(moonPosition(ioOrbit, ioTable, 2461000.5));
    expect(r).toBeGreaterThan(418000);
    expect(r).toBeLessThan(426000);
  });
});

describe('Lazy 4K texture streaming, shadow culling, travel & shape models', () => {
  it('enforces hysteresis and LRU eviction budget across a full tour', () => {
    expect(shouldLoadBodyTexture(TEXTURE_LOAD_RADIUS + 0.0001, false)).toBe(true);
    expect(shouldLoadBodyTexture(TEXTURE_KEEP_RADIUS + 0.0001, false)).toBe(false);
    expect(isBodyActiveForStreaming(TEXTURE_KEEP_RADIUS + 0.0001, false)).toBe(true);
    expect(isBodyActiveForStreaming(TEXTURE_KEEP_RADIUS - 0.0001, false)).toBe(false);
    expect(shouldLoadBodyTexture(0, true)).toBe(true);

    const entries: TextureStreamEntry[] = [
      { permanent: true, resident: true, active: false, lastUsedFrame: 1 },
      { permanent: false, resident: true, active: true, lastUsedFrame: 2 },
      { permanent: false, resident: true, active: false, lastUsedFrame: 10 },
      { permanent: false, resident: true, active: false, lastUsedFrame: 5 },
    ];
    expect(pickEvictionVictim(entries, 300, 256)).toBe(3); // oldest evictable non-active
    expect(pickEvictionVictim(entries, 200, 256)).toBe(-1); // within budget
  });

  it('conservatively culls non-aligned shadow casters while keeping eclipses', () => {
    const sunPos = new THREE.Vector3(-1.496e8, 0, 0);
    const earthPos = new THREE.Vector3(0, 0, 0);
    const moonEclipse = new THREE.Vector3(384400, 0, 0);
    const moonSide = new THREE.Vector3(0, 384400, 0);

    expect(casterCanShadow(moonEclipse, 1737.4, earthPos, 6378, 2 / 85, true, sunPos, 696340)).toBe(true);
    expect(casterCanShadow(moonSide, 1737.4, earthPos, 6378, 2 / 85, true, sunPos, 696340)).toBe(false);
  });

  it('preserves Travel exponential distance endpoints & monotonicity', () => {
    const L = 1.5e8, r0 = 25000, r1 = 7000;
    expect(travelDistance(0, L, r0, r1)).toBeCloseTo(0, 5);
    expect(travelDistance(1, L, r0, r1)).toBeCloseTo(L, 5);
    expect(travelRemaining(0.5, L, r1)).toBeCloseTo(0.5 * L, 1);
    expect(travelDistance(0.25, L, r0, r1)).toBeLessThan(travelDistance(0.5, L, r0, r1));
    expect(travelDistance(0.5, L, r0, r1)).toBeLessThan(travelDistance(0.75, L, r0, r1));
  });

  it('matches body names with prefix priority and minor-body rules', () => {
    expect(bestNameMatch(['Dione', 'Io', 'Titan'], 'io')).toBe(1);
    expect(bestNameMatch(['Dione', 'Europa', 'Titan'], 'rop')).toBe(1);
    expect(isMinorBody('Pluto', true)).toBe(false);
    expect(isMinorBody('Ceres', true)).toBe(true);
    expect(orbitFade(100, 1e8)).toBe(0);
    expect(orbitFade(1e8, 1e8)).toBe(1);
  });

  it('inverts column-major 3x3 rotation and non-uniform scale matrices accurately', () => {
    const r = mat3Mul(mat3Mul(rotationZ(1.1), rotationX(-0.4)), rotationY(0.7));
    const s = [2, 0, 0, 0, 0.9, 0, 0, 0, 1.3] as const;
    const m = mat3Mul(r, s);
    const prod = mat3Mul(m, mat3Inverse(m));
    const expected = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (let i = 0; i < 9; ++i) expect(prod[i]).toBeCloseTo(expected[i], 12);

    // For a pure rotation R, transpose(inverse(R)) must equal R (not R^T).
    const normalMat = mat3Transpose(mat3Inverse(r));
    for (let i = 0; i < 9; ++i) expect(normalMat[i]).toBeCloseTo(r[i], 12);
  });

  it('parses real NASA .obj and .tab shape models cleanly', () => {
    const eros = parseShapeModel(fs.readFileSync(path.join(RESOURCES, 'models/Eros.obj'), 'utf-8'), 'Eros.obj');
    const phobos = parseShapeModel(fs.readFileSync(path.join(RESOURCES, 'models/Phobos.tab'), 'utf-8'), 'Phobos.tab');
    expect(eros.getAttribute('position').count).toBeGreaterThan(100);
    expect(eros.index!.count).toBeGreaterThan(300);
    expect(phobos.getAttribute('position').count).toBeGreaterThan(100);
    expect(phobos.index!.count).toBeGreaterThan(300);
  });
});
