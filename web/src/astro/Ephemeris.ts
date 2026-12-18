import { v3Len, v3Scale, v3Sub, type Vec3 } from '../math/dvec3';

export interface ByteSource {
  readRange(start: number, endInclusive: number): Promise<ArrayBuffer>;
}

export class HttpRangeSource implements ByteSource {
  constructor(private readonly url: string) {}

  async readRange(start: number, endInclusive: number): Promise<ArrayBuffer> {
    const res = await fetch(this.url, {
      headers: { Range: `bytes=${start}-${endInclusive}` },
    });
    if (!res.ok && res.status !== 206) {
      throw new Error(`HTTP ${res.status} fetching ${this.url}`);
    }
    const buf = await res.arrayBuffer();
    // Fallback if a static host ignores Range and returns the whole file (200 OK).
    if (res.status === 200 && buf.byteLength > endInclusive - start + 1) {
      return buf.slice(start, endInclusive + 1);
    }
    return buf;
  }
}

export class BufferByteSource implements ByteSource {
  constructor(private readonly buffer: ArrayBuffer) {}

  async readRange(start: number, endInclusive: number): Promise<ArrayBuffer> {
    return this.buffer.slice(start, endInclusive + 1);
  }
}

export const enum DeItem {
  Mercury = 0,
  Venus = 1,
  EarthMoonBarycentre = 2,
  Mars = 3,
  Jupiter = 4,
  Saturn = 5,
  Uranus = 6,
  Neptune = 7,
  Pluto = 8,
  MoonGeocentric = 9,
  Sun = 10,
  Nutation = 11,
  Librations = 12,
}

export interface EphemerisState {
  position: Vec3;
  velocity: Vec3;
}

interface DeLayout {
  offset: number;
  count: number;
  subintervals: number;
}

const DE440_HEADER_BYTES = 8 + 8 + 8 + 8 + 4 + 4 + 39 * 4 + 12 * 8; // 292 bytes
const LIGHT_KM_PER_DAY = 299792.458 * 86400.0;
const DE440_RECORD_DAYS = 32.0;

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; ++i) out += String.fromCharCode(view.getUint8(offset + i));
  return out;
}

// JPL DE440 Chebyshev ephemeris (1900-2200), streamed in windows over HTTP Range requests
// (or loaded synchronously from a Buffer in tests). Positions in km, velocities in km/day, ICRF.
export class Ephemeris {
  private readonly items: DeLayout[] = [];
  private readonly gm: number[] = new Array(10).fill(0);
  private readonly jdStart: number;
  private readonly jdEnd: number;
  private readonly recordCount: number;
  private readonly recordWidth: number;
  private readonly earthMoonMassRatio: number;

  private readonly source: ByteSource | null;
  private cache: Float64Array = new Float64Array(0);
  private cacheStart = 0;
  private cacheCount = 0;
  private inflight: Promise<boolean> | null = null;
  private static readonly WINDOW_RECORDS = 16; // 16 * 32 d = 512 days (~130 KB per Range fetch)

  private constructor(headerBuf: ArrayBuffer, source: ByteSource | null, fullCoeffs?: Float64Array) {
    if (headerBuf.byteLength < DE440_HEADER_BYTES) {
      throw new Error('DE440BIN header truncated');
    }
    const view = new DataView(headerBuf);
    if (readAscii(view, 0, 8) !== 'DE440BIN') {
      throw new Error('not a DE440BIN file');
    }
    this.jdStart = view.getFloat64(8, true);
    this.jdEnd = view.getFloat64(16, true);
    const interval = view.getFloat64(24, true);
    this.recordCount = view.getInt32(32, true);
    this.recordWidth = view.getInt32(36, true);
    if (interval !== DE440_RECORD_DAYS || this.recordCount <= 0 || this.recordWidth <= 0) {
      throw new Error('DE440BIN bad header');
    }
    for (let i = 0; i < 13; ++i) {
      const base = 40 + i * 12;
      this.items.push({
        offset: view.getInt32(base, true) - 3,
        count: view.getInt32(base + 4, true),
        subintervals: view.getInt32(base + 8, true),
      });
    }
    const constBase = 40 + 39 * 4;
    this.earthMoonMassRatio = view.getFloat64(constBase, true);
    for (let i = 0; i < 10; ++i) {
      this.gm[i] = view.getFloat64(constBase + (2 + i) * 8, true);
    }

    this.source = source;
    if (fullCoeffs) {
      this.cache = fullCoeffs;
      this.cacheStart = 0;
      this.cacheCount = this.recordCount;
    }
  }

  static fromBuffer(buffer: ArrayBuffer): Ephemeris {
    const tmp = new Ephemeris(buffer, null);
    const expectedCoeffs = tmp.recordCount * tmp.recordWidth;
    const neededBytes = DE440_HEADER_BYTES + expectedCoeffs * 8;
    if (buffer.byteLength < neededBytes) {
      throw new Error('DE440BIN truncated');
    }
    // Copy into an aligned Float64Array (DE440_HEADER_BYTES = 292 is 4-byte, not 8-byte aligned).
    const coeffs = new Float64Array(buffer.slice(DE440_HEADER_BYTES, neededBytes));
    return new Ephemeris(buffer, null, coeffs);
  }

  static async load(source: ByteSource, initialJdTdb?: number): Promise<Ephemeris> {
    const headerBuf = await source.readRange(0, DE440_HEADER_BYTES - 1);
    const eph = new Ephemeris(headerBuf, source);
    if (initialJdTdb !== undefined) {
      await eph.ensureJd(initialJdTdb);
    }
    return eph;
  }

  firstJd(): number { return this.jdStart; }
  lastJd(): number { return this.jdEnd; }
  gravitationalParameter(index: number): number { return this.gm[index]; }
  earthMoonRatio(): number { return this.earthMoonMassRatio; }

  private recordForJd(jdTdb: number): number {
    const clamped = Math.min(Math.max(jdTdb, this.jdStart), this.jdEnd);
    return Math.min(Math.floor((clamped - this.jdStart) / DE440_RECORD_DAYS), this.recordCount - 1);
  }

  hasJd(jdTdb: number): boolean {
    const rec = this.recordForJd(jdTdb);
    return rec >= this.cacheStart && rec < this.cacheStart + this.cacheCount;
  }

  // Ensures the DE440 record for jdTdb (plus neighbours for light-time / +-1 day) is resident.
  async ensureJd(jdTdb: number): Promise<boolean> {
    if (!this.source) return false;
    const rec = this.recordForJd(jdTdb);
    const hasMargin =
      rec >= this.cacheStart + (this.cacheStart > 0 ? 1 : 0) &&
      rec < this.cacheStart + this.cacheCount - (this.cacheStart + this.cacheCount < this.recordCount ? 1 : 0);
    if (hasMargin && this.cacheCount > 0) return false;
    if (this.inflight) return this.inflight;

    const half = Ephemeris.WINDOW_RECORDS >> 1;
    const start = Math.max(0, rec - half);
    const count = Math.min(Ephemeris.WINDOW_RECORDS, this.recordCount - start);
    const byteStart = DE440_HEADER_BYTES + start * this.recordWidth * 8;
    const byteEnd = byteStart + count * this.recordWidth * 8 - 1;

    this.inflight = this.source
      .readRange(byteStart, byteEnd)
      .then((buf) => {
        const expected = count * this.recordWidth * 8;
        if (buf.byteLength < expected) throw new Error('DE440BIN window truncated');
        this.cache = new Float64Array(buf, 0, count * this.recordWidth);
        this.cacheStart = start;
        this.cacheCount = count;
        return true;
      })
      .finally(() => {
        this.inflight = null;
      });
    return this.inflight;
  }

  evaluate(item: DeItem, jdTdb: number): EphemerisState {
    const clamped = Math.min(Math.max(jdTdb, this.jdStart), this.jdEnd);
    let record = Math.min(Math.floor((clamped - this.jdStart) / DE440_RECORD_DAYS), this.recordCount - 1);
    if (this.cacheCount === 0) {
      return { position: [0, 0, 0], velocity: [0, 0, 0] };
    }
    // If streaming hasn't arrived yet after a large jump, clamp to the cached window and trigger fetch.
    if (record < this.cacheStart || record >= this.cacheStart + this.cacheCount) {
      void this.ensureJd(clamped);
      record = Math.min(Math.max(record, this.cacheStart), this.cacheStart + this.cacheCount - 1);
    }

    const recordStart = this.jdStart + record * DE440_RECORD_DAYS;
    const l = this.items[item];
    const span = DE440_RECORD_DAYS / l.subintervals;
    const sub = Math.min(Math.max(Math.floor((clamped - recordStart) / span), 0), l.subintervals - 1);
    const t = (2.0 * (clamped - recordStart - sub * span)) / span - 1.0;
    const components = item === DeItem.Nutation ? 2 : 3;
    const base = (record - this.cacheStart) * this.recordWidth + l.offset + sub * components * l.count;

    const pos: Vec3 = [0, 0, 0];
    const vel: Vec3 = [0, 0, 0];
    const c = this.cache;

    for (let k = 0; k < components; ++k) {
      const off = base + k * l.count;
      let tPrev = 1.0, tCur = t, dPrev = 0.0, dCur = 1.0;
      let p = c[off] + c[off + 1] * t;
      let v = c[off + 1];
      for (let n = 2; n < l.count; ++n) {
        const tNext = 2.0 * t * tCur - tPrev;
        const dNext = 2.0 * tCur + 2.0 * t * dCur - dPrev;
        const cn = c[off + n];
        p += cn * tNext;
        v += cn * dNext;
        tPrev = tCur;
        tCur = tNext;
        dPrev = dCur;
        dCur = dNext;
      }
      pos[k] = p;
      vel[k] = (v * 2.0) / span;
    }
    return { position: pos, velocity: vel };
  }

  heliocentric(planet: DeItem, jdTdb: number): EphemerisState {
    const s = this.evaluate(planet, jdTdb);
    let pos = s.position;
    let vel = s.velocity;
    if (planet === DeItem.EarthMoonBarycentre) {
      const moon = this.evaluate(DeItem.MoonGeocentric, jdTdb);
      const inv = 1.0 / (1.0 + this.earthMoonMassRatio);
      pos = v3Sub(pos, v3Scale(moon.position, inv));
      vel = v3Sub(vel, v3Scale(moon.velocity, inv));
    }
    const sun = this.evaluate(DeItem.Sun, jdTdb);
    return {
      position: v3Sub(pos, sun.position),
      velocity: v3Sub(vel, sun.velocity),
    };
  }

  earthForShadows(jdTdb: number): EphemerisState {
    const e = this.heliocentric(DeItem.EarthMoonBarycentre, jdTdb);
    const lt = v3Len(e.position) / LIGHT_KM_PER_DAY;
    return {
      position: v3Sub(e.position, v3Scale(e.velocity, lt)),
      velocity: e.velocity,
    };
  }

  moonForShadows(jdTdb: number): EphemerisState {
    const lightTime = v3Len(this.evaluate(DeItem.MoonGeocentric, jdTdb).position) / LIGHT_KM_PER_DAY;
    return this.evaluate(DeItem.MoonGeocentric, jdTdb - lightTime);
  }
}

export interface MoonTableHeader {
  wide: boolean;
  jdStart: number;
  segmentDays: number;
  segmentCount: number;
  order: number;
  fileSize?: number;
}

const MOON_HEADER_BYTES = 32;

// MOONCHEB (float32 moon correction) or BODYCHEB (float64 small-body barycentric position).
// Streams 128-segment windows (~20-40 KB) via HTTP Range requests, matching C++ MoonTable.
export class MoonTable {
  private readonly wide: boolean;
  private readonly jdStart: number;
  private readonly segmentDays: number;
  private readonly segmentCount: number;
  private readonly order: number;
  private readonly source: ByteSource | null;

  private cache: Float64Array = new Float64Array(0);
  private cacheStart = 0;
  private cacheCount = 0;
  private inflight: Promise<boolean> | null = null;
  private failed = false;
  private onLoaded?: () => void;

  static readonly WINDOW_SEGMENTS = 128;

  constructor(header: MoonTableHeader, source: ByteSource | null, onLoaded?: () => void) {
    this.wide = header.wide;
    this.jdStart = header.jdStart;
    this.segmentDays = header.segmentDays;
    this.segmentCount = header.segmentCount;
    this.order = header.order;
    this.source = source;
    this.onLoaded = onLoaded;
  }

  static fromBuffer(buffer: ArrayBuffer): MoonTable {
    if (buffer.byteLength < MOON_HEADER_BYTES) {
      throw new Error('MOONCHEB/BODYCHEB header truncated');
    }
    const view = new DataView(buffer);
    const magic = readAscii(view, 0, 8);
    const wide = magic === 'BODYCHEB';
    if (!wide && magic !== 'MOONCHEB') {
      throw new Error('not a MOONCHEB/BODYCHEB table');
    }
    const jdStart = view.getFloat64(8, true);
    const segmentDays = view.getFloat64(16, true);
    const segmentCount = view.getInt32(24, true);
    const order = view.getInt32(28, true);
    if (segmentCount <= 0 || order < 2 || segmentDays <= 0.0) {
      throw new Error('invalid MOONCHEB/BODYCHEB header');
    }
    const elemBytes = wide ? 8 : 4;
    const totalValues = segmentCount * 3 * order;
    const expectedBytes = MOON_HEADER_BYTES + totalValues * elemBytes;
    if (buffer.byteLength < expectedBytes) {
      throw new Error('MOONCHEB/BODYCHEB truncated');
    }
    const table = new MoonTable({ wide, jdStart, segmentDays, segmentCount, order }, null);
    if (wide) {
      table.cache = new Float64Array(buffer, MOON_HEADER_BYTES, totalValues);
    } else {
      const f32 = new Float32Array(buffer, MOON_HEADER_BYTES, totalValues);
      table.cache = Float64Array.from(f32);
    }
    table.cacheStart = 0;
    table.cacheCount = segmentCount;
    return table;
  }

  private segmentForJd(jdTdb: number): { u: number; segment: number } {
    const u = Math.min(Math.max((jdTdb - this.jdStart) / this.segmentDays, 0.0), this.segmentCount - 1e-9);
    const segment = Math.min(Math.floor(u), this.segmentCount - 1);
    return { u, segment };
  }

  hasJd(jdTdb: number): boolean {
    const { segment } = this.segmentForJd(jdTdb);
    return segment >= this.cacheStart && segment < this.cacheStart + this.cacheCount;
  }

  ensureJd(jdTdb: number): Promise<boolean> {
    if (!this.source || this.failed) return Promise.resolve(false);
    const { segment } = this.segmentForJd(jdTdb);
    if (segment >= this.cacheStart && segment < this.cacheStart + this.cacheCount) {
      return Promise.resolve(false);
    }
    if (this.inflight) return this.inflight;

    const half = MoonTable.WINDOW_SEGMENTS >> 1;
    const start = segment > half ? segment - half : 0;
    const count = Math.min(MoonTable.WINDOW_SEGMENTS, this.segmentCount - start);
    const values = count * 3 * this.order;
    const elemBytes = this.wide ? 8 : 4;
    const byteStart = MOON_HEADER_BYTES + start * 3 * this.order * elemBytes;
    const byteEnd = byteStart + values * elemBytes - 1;

    this.inflight = this.source
      .readRange(byteStart, byteEnd)
      .then((buf) => {
        if (buf.byteLength < values * elemBytes) {
          throw new Error('MoonTable window truncated');
        }
        if (this.wide) {
          this.cache = new Float64Array(buf, 0, values);
        } else {
          this.cache = Float64Array.from(new Float32Array(buf, 0, values));
        }
        this.cacheStart = start;
        this.cacheCount = count;
        this.onLoaded?.();
        return true;
      })
      .catch(() => {
        this.failed = true;
        return false;
      })
      .finally(() => {
        this.inflight = null;
      });
    return this.inflight;
  }

  offset(jdTdb: number): Vec3 {
    const { u, segment } = this.segmentForJd(jdTdb);
    if (segment < this.cacheStart || segment >= this.cacheStart + this.cacheCount) {
      void this.ensureJd(jdTdb);
      return [0, 0, 0];
    }
    const t = 2.0 * (u - segment) - 1.0;
    const segBase = (segment - this.cacheStart) * 3 * this.order;
    const c = this.cache;
    const result: Vec3 = [0, 0, 0];
    for (let axis = 0; axis < 3; ++axis) {
      const off = segBase + axis * this.order;
      let tPrev = 1.0, tCur = t;
      let sum = c[off] + c[off + 1] * t;
      for (let n = 2; n < this.order; ++n) {
        const tNext = 2.0 * t * tCur - tPrev;
        sum += c[off + n] * tNext;
        tPrev = tCur;
        tCur = tNext;
      }
      result[axis] = sum;
    }
    return result;
  }
}
