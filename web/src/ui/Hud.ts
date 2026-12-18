import {
  AU_KM,
  clampPickerValues,
  daysInMonth,
  formatUtcDateTime,
  MOON_DISTANCE_LIMIT_KM,
  unixToUtcDateTimeParts,
  utcDateTimeToUnix,
  type BodyData,
  type KeplerianBasis,
  type UtcParts,
} from '../astro/AstronomicalData';
import { isMinorBody } from '../astro/Orbits';
import { OrbitMode } from '../render/OrbitRenderer';
import type { ScreenMarker } from '../render/SkyLabels';
import type { CelestialBody } from '../scene/CelestialBody';
import { bestNameMatch } from '../scene/SolarSystem';

export interface HudSnapshot {
  targetName: string;
  targetPath: string[];
  data: BodyData | null;
  orbit: KeplerianBasis;
  satelliteCount: number;
  timeScale: number;
  paused: boolean;
  cameraDistance: number;
  fps: number;
  vramBytes: number;
  vramBudget: number;
  unixSeconds: number;
  orbitMode: OrbitMode;
  showStarNames: boolean;
  showConstellations: boolean;
}

export interface HudCallbacks {
  onFlyTo(name: string): void;
  onSelectBreadcrumb(name: string): void;
  onApplyUnixSeconds(unixSec: number): void;
  onTimeSlower(): void;
  onTimeFaster(): void;
  onTimeReset(): void;
  onTogglePause(): void;
  onToggleOrbits(): void;
  onToggleStarNames(): void;
  onToggleConstellations(): void;
  onModalStateChange(open: boolean): void;
}

function groupDigits(n: number): string {
  const s = String(Math.round(n));
  let out = '';
  for (let i = 0; i < s.length; ++i) {
    if (i > 0 && (s.length - i) % 3 === 0) out += ' ';
    out += s[i];
  }
  return out;
}

export function formatKm(km: number): string {
  return `${groupDigits(km)} km`;
}

export function formatDistance(km: number): string {
  if (km >= MOON_DISTANCE_LIMIT_KM) return `${(km / AU_KM).toFixed(2)} AU`;
  return formatKm(km);
}

export function formatDays(days: number): string {
  if (days >= 365.25) return `${(days / 365.25).toFixed(2)} yr`;
  if (days >= 1.0) return `${days.toFixed(2)} d`;
  return `${(days * 24.0).toFixed(1)} h`;
}

export function trimFloat(value: number): string {
  if (Math.abs(value) >= 1000) return value.toFixed(0);
  const raw = Math.abs(value) < 0.1 ? value.toFixed(3) : value.toFixed(2);
  return raw.replace(/\.?0+$/, '') || '0';
}

export function simPerSecond(scale: number): string {
  if (scale >= 365.25 * 86400) return `  ${(scale / (365.25 * 86400)).toFixed(1)} yr/s`;
  if (scale >= 86400) return `  ${(scale / 86400).toFixed(1)} d/s`;
  if (scale >= 3600) return `  ${(scale / 3600).toFixed(1)} h/s`;
  return '';
}

const PICKER_LABELS: readonly (keyof UtcParts)[] = ['year', 'month', 'day', 'hour', 'minute', 'second'];
const PICKER_TITLES = ['YEAR', 'MONTH', 'DAY', 'HOUR', 'MIN', 'SEC'];

export class HtmlHud {
  private readonly overlayCanvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private readonly breadcrumbEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly statsEl: HTMLElement;
  private readonly fpsEl: HTMLElement;
  private readonly vramEl: HTMLElement;
  private readonly utcBtn: HTMLButtonElement;
  private readonly timeEl: HTMLElement;
  private readonly distEl: HTMLElement;
  private readonly btnPause: HTMLButtonElement;
  private readonly btnOrbits: HTMLButtonElement;
  private readonly btnStars: HTMLButtonElement;
  private readonly btnConstellations: HTMLButtonElement;

  private readonly finderPanel: HTMLElement;
  private readonly finderInput: HTMLInputElement;
  private readonly finderHint: HTMLElement;
  private readonly finderList: HTMLElement;

  private readonly timeModal: HTMLElement;
  private readonly pickerInputs: HTMLInputElement[] = [];

  private readonly cb: HudCallbacks;
  private bodies: CelestialBody[] = [];
  private currentTargetName = 'Sun';
  private lastTelemetryKey = '';

  finderOpen = false;
  timePickerOpen = false;
  private pickerParts: UtcParts = { year: 2026, month: 1, day: 1, hour: 0, minute: 0, second: 0 };

  constructor(overlayCanvas: HTMLCanvasElement, callbacks: HudCallbacks) {
    this.overlayCanvas = overlayCanvas;
    const ctx = overlayCanvas.getContext('2d');
    if (!ctx) throw new Error('2D overlay canvas context unavailable');
    this.ctx = ctx;
    this.cb = callbacks;

    this.breadcrumbEl = document.getElementById('breadcrumb')!;
    this.titleEl = document.getElementById('body-title')!;
    this.statsEl = document.getElementById('body-stats')!;
    this.fpsEl = document.getElementById('fps-readout')!;
    this.vramEl = document.getElementById('vram-readout')!;
    this.utcBtn = document.getElementById('utc-button') as HTMLButtonElement;
    this.timeEl = document.getElementById('time-readout')!;
    this.distEl = document.getElementById('dist-readout')!;
    this.btnPause = document.getElementById('btn-pause') as HTMLButtonElement;
    this.btnOrbits = document.getElementById('btn-orbits') as HTMLButtonElement;
    this.btnStars = document.getElementById('btn-stars') as HTMLButtonElement;
    this.btnConstellations = document.getElementById('btn-constellations') as HTMLButtonElement;

    this.finderPanel = document.getElementById('finder-panel')!;
    this.finderInput = document.getElementById('finder-input') as HTMLInputElement;
    this.finderHint = document.getElementById('finder-hint')!;
    this.finderList = document.getElementById('finder-list')!;
    this.timeModal = document.getElementById('time-modal')!;

    this.setupButtons();
    this.buildPickerFields();
  }

  setBodies(bodies: CelestialBody[]): void {
    this.bodies = bodies;
    if (this.finderOpen) this.renderFinderList();
  }

  hideLoading(): void {
    document.getElementById('loading-banner')?.classList.add('hidden');
  }

  openFinder(): void {
    this.closeTimePicker();
    this.finderOpen = true;
    this.finderPanel.classList.remove('hidden');
    this.finderInput.value = '';
    this.renderFinderList();
    this.finderInput.focus();
    this.cb.onModalStateChange(true);
  }

  closeFinder(): void {
    if (!this.finderOpen) return;
    this.finderOpen = false;
    this.finderPanel.classList.add('hidden');
    this.finderInput.blur();
    this.cb.onModalStateChange(this.timePickerOpen);
  }

  openTimePicker(unixSeconds: number): void {
    this.closeFinder();
    this.timePickerOpen = true;
    this.pickerParts = unixToUtcDateTimeParts(unixSeconds);
    this.syncPickerInputs();
    this.timeModal.classList.remove('hidden');
    this.pickerInputs[0]?.focus();
    this.pickerInputs[0]?.select();
    this.cb.onModalStateChange(true);
  }

  closeTimePicker(): void {
    if (!this.timePickerOpen) return;
    this.timePickerOpen = false;
    this.timeModal.classList.add('hidden');
    this.cb.onModalStateChange(this.finderOpen);
  }

  private applyTimePicker(): void {
    this.readPickerInputs();
    const p = clampPickerValues(this.pickerParts);
    this.pickerParts = p;
    const unix = utcDateTimeToUnix(p.year, p.month, p.day, p.hour, p.minute, p.second);
    this.closeTimePicker();
    this.cb.onApplyUnixSeconds(unix);
  }

  private setupButtons(): void {
    document.getElementById('btn-slower')!.addEventListener('click', () => this.cb.onTimeSlower());
    document.getElementById('btn-faster')!.addEventListener('click', () => this.cb.onTimeFaster());
    document.getElementById('btn-reset-time')!.addEventListener('click', () => this.cb.onTimeReset());
    this.btnPause.addEventListener('click', () => this.cb.onTogglePause());
    this.btnOrbits.addEventListener('click', () => this.cb.onToggleOrbits());
    this.btnStars.addEventListener('click', () => this.cb.onToggleStarNames());
    this.btnConstellations.addEventListener('click', () => this.cb.onToggleConstellations());

    document.getElementById('btn-bodies')!.addEventListener('click', () => {
      if (this.finderOpen) this.closeFinder(); else this.openFinder();
    });
    document.getElementById('finder-close')!.addEventListener('click', () => this.closeFinder());

    this.finderInput.addEventListener('input', () => this.renderFinderList());
    this.finderInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closeFinder();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const names = this.bodies.map((b) => b.name);
        const idx = bestNameMatch(names, this.finderInput.value);
        if (idx >= 0) {
          this.closeFinder();
          this.cb.onFlyTo(this.bodies[idx].name);
        }
      }
    });

    const openPickerFromBtn = () => {
      const unix = Number(this.utcBtn.dataset.unix ?? Date.now() / 1000);
      this.openTimePicker(unix);
    };
    this.utcBtn.addEventListener('click', openPickerFromBtn);
    document.getElementById('btn-date')!.addEventListener('click', openPickerFromBtn);

    document.getElementById('picker-close')!.addEventListener('click', () => this.closeTimePicker());
    document.getElementById('picker-cancel')!.addEventListener('click', () => this.closeTimePicker());
    document.getElementById('picker-apply')!.addEventListener('click', () => this.applyTimePicker());
    document.getElementById('picker-now')!.addEventListener('click', () => {
      this.pickerParts = unixToUtcDateTimeParts(Date.now() / 1000);
      this.syncPickerInputs();
    });
    this.timeModal.addEventListener('click', (e) => {
      if (e.target === this.timeModal) this.closeTimePicker();
    });
    this.timeModal.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closeTimePicker();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.applyTimePicker();
      }
    });
  }

  private buildPickerFields(): void {
    const container = document.getElementById('picker-fields')!;
    container.innerHTML = '';
    PICKER_LABELS.forEach((key, idx) => {
      const col = document.createElement('div');
      col.className = 'picker-col';

      const label = document.createElement('label');
      label.textContent = PICKER_TITLES[idx];
      label.htmlFor = `picker-${key}`;

      const plus = document.createElement('button');
      plus.type = 'button';
      plus.className = 'picker-step';
      plus.textContent = '+';
      plus.addEventListener('click', () => this.adjustField(key, +1));

      const input = document.createElement('input');
      input.id = `picker-${key}`;
      input.type = 'number';
      input.inputMode = 'numeric';
      input.addEventListener('change', () => {
        this.readPickerInputs();
        this.pickerParts = clampPickerValues(this.pickerParts);
        this.syncPickerInputs();
      });

      const minus = document.createElement('button');
      minus.type = 'button';
      minus.className = 'picker-step';
      minus.textContent = '−';
      minus.addEventListener('click', () => this.adjustField(key, -1));

      col.append(label, plus, input, minus);
      container.append(col);
      this.pickerInputs.push(input);
    });
  }

  private adjustField(key: keyof UtcParts, delta: number): void {
    this.readPickerInputs();
    const p = { ...this.pickerParts };
    if (key === 'year') {
      p.year += delta;
    } else if (key === 'month') {
      p.month = ((p.month - 1 + delta + 12) % 12) + 1;
    } else if (key === 'day') {
      const maxD = daysInMonth(p.year, p.month);
      p.day = ((p.day - 1 + delta + maxD) % maxD) + 1;
    } else if (key === 'hour') {
      p.hour = (p.hour + delta + 24) % 24;
    } else if (key === 'minute') {
      p.minute = (p.minute + delta + 60) % 60;
    } else if (key === 'second') {
      p.second = (p.second + delta + 60) % 60;
    }
    this.pickerParts = clampPickerValues(p);
    this.syncPickerInputs();
  }

  private readPickerInputs(): void {
    PICKER_LABELS.forEach((key, idx) => {
      const v = Number.parseInt(this.pickerInputs[idx].value, 10);
      if (!Number.isNaN(v)) this.pickerParts[key] = v;
    });
  }

  private syncPickerInputs(): void {
    PICKER_LABELS.forEach((key, idx) => {
      const w = key === 'year' ? 4 : 2;
      this.pickerInputs[idx].value = String(this.pickerParts[key]).padStart(w, '0');
    });
  }

  private renderFinderList(): void {
    const q = this.finderInput.value.trim().toLowerCase();
    const names = this.bodies.map((b) => b.name);
    const bestIdx = bestNameMatch(names, q);
    const bestName = bestIdx >= 0 ? names[bestIdx] : '';

    this.finderHint.textContent = !q
      ? `${this.bodies.length} bodies — click any to fly there`
      : bestName
      ? `Enter: fly to ${bestName}`
      : 'No match';

    this.finderList.innerHTML = '';

    const groups = new Map<string, CelestialBody[]>();
    const addTo = (g: string, b: CelestialBody) => {
      let arr = groups.get(g);
      if (!arr) { arr = []; groups.set(g, arr); }
      arr.push(b);
    };

    for (const b of this.bodies) {
      if (q && !b.name.toLowerCase().includes(q)) continue;
      if (!b.parent) {
        addTo('Star', b);
      } else if (b.parent.name === 'Sun') {
        if (!isMinorBody(b.name, true)) addTo('Planets', b);
        else if (['Halley', 'Encke', 'Tempel 1', 'Churyumov-Gerasimenko', 'Hartley 2', 'Hale-Bopp'].includes(b.name)) {
          addTo('Comets', b);
        } else if (['Eros', 'Gaspra', 'Vesta', 'Pallas', 'Ida'].includes(b.name)) {
          addTo('Asteroids', b);
        } else {
          addTo('Dwarf Planets & Kuiper Belt', b);
        }
      } else {
        addTo(`Moons of ${b.parent.name}`, b);
      }
    }

    for (const [groupName, items] of groups) {
      const hdr = document.createElement('div');
      hdr.className = 'finder-group';
      hdr.textContent = groupName;
      this.finderList.append(hdr);

      for (const b of items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'finder-item';
        if (b.name === bestName) btn.classList.add('matched');
        if (b.name === this.currentTargetName) btn.classList.add('current');

        const title = document.createElement('span');
        title.textContent = b.name;
        const sub = document.createElement('span');
        sub.className = 'sub mono';
        sub.textContent = b.data ? formatKm(b.data.radiusKm) : '';
        btn.append(title, sub);
        btn.addEventListener('click', () => {
          this.closeFinder();
          this.cb.onFlyTo(b.name);
        });
        this.finderList.append(btn);
      }
    }
  }

  updateDom(s: HudSnapshot): void {
    this.currentTargetName = s.targetName;

    // Telemetry panel: only rewrite DOM when target or changing orbit readouts update.
    const orbitKey = s.orbit.periodDays > 0
      ? `${s.orbit.a_km.toFixed(0)}:${s.orbit.periodDays.toFixed(2)}`
      : '';
    const telemetryKey = `${s.targetName}|${s.targetPath.join('>')}|${orbitKey}|${s.satelliteCount}`;
    if (telemetryKey !== this.lastTelemetryKey) {
      this.lastTelemetryKey = telemetryKey;
      this.titleEl.textContent = s.targetName;

      this.breadcrumbEl.innerHTML = '';
      s.targetPath.forEach((step, idx) => {
        if (idx > 0) {
          const sep = document.createElement('span');
          sep.textContent = '›';
          this.breadcrumbEl.append(sep);
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = step;
        btn.addEventListener('click', () => this.cb.onSelectBreadcrumb(step));
        this.breadcrumbEl.append(btn);
      });

      this.statsEl.innerHTML = '';
      const addRow = (k: string, v: string) => {
        const dt = document.createElement('dt');
        dt.textContent = k;
        const dd = document.createElement('dd');
        dd.textContent = v;
        this.statsEl.append(dt, dd);
      };
      const d = s.data;
      if (d) {
        addRow('RADIUS', formatKm(d.radiusKm));
        if (s.orbit.periodDays > 0) {
          addRow('ORBIT RADIUS', formatDistance(s.orbit.a_km));
          addRow('ORBITAL PERIOD', formatDays(s.orbit.periodDays));
        } else {
          if (d.distanceFromParentKm > 0) addRow('ORBIT RADIUS', formatDistance(d.distanceFromParentKm));
          if (d.orbitalPeriodDays !== 0) addRow('ORBITAL PERIOD', formatDays(d.orbitalPeriodDays));
        }
        if (d.rotationPeriodDays !== 0) {
          const retro = d.rotationPeriodDays < 0 ? '  retro' : '';
          addRow('DAY LENGTH', `${formatDays(Math.abs(d.rotationPeriodDays))}${retro}`);
        }
        addRow('AXIAL TILT', `${d.axialTiltDegrees.toFixed(2)}°`);
        if (s.satelliteCount > 0) addRow('SATELLITES', String(s.satelliteCount));
      }
    }

    // Status readouts.
    this.fpsEl.textContent = `${Math.round(s.fps)} FPS`;
    this.vramEl.textContent = `4K · ${(s.vramBytes / (1024 * 1024)).toFixed(0)}/${(s.vramBudget / (1024 * 1024)).toFixed(0)} MB`;
    this.utcBtn.textContent = formatUtcDateTime(s.unixSeconds);
    this.utcBtn.dataset.unix = String(s.unixSeconds);

    const effectiveScale = s.paused ? 0 : s.timeScale;
    this.timeEl.textContent = s.paused
      ? `TIME PAUSED (${trimFloat(s.timeScale)}×)`
      : `TIME ${trimFloat(effectiveScale)}×${simPerSecond(effectiveScale)}`;
    this.btnPause.textContent = s.paused ? '▶' : '⏸';
    this.distEl.textContent = `DIST ${formatDistance(s.cameraDistance)}`;

    // Toolbar toggles.
    const orbitLabels = ['Orbits: Planets', 'Orbits: All', 'Orbits: Off'];
    this.btnOrbits.textContent = orbitLabels[s.orbitMode];
    this.btnOrbits.classList.toggle('active', s.orbitMode !== OrbitMode.None);
    this.btnStars.classList.toggle('active', s.showStarNames);
    this.btnConstellations.classList.toggle('active', s.showConstellations);
  }

  // Draws 2D body dots, body labels and sky labels onto the transparent overlay canvas.
  drawOverlay(
    markers: readonly ScreenMarker[],
    skyLabels: readonly ScreenMarker[],
    width: number,
    height: number,
    dpr: number,
  ): void {
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (this.overlayCanvas.width !== targetW || this.overlayCanvas.height !== targetH) {
      this.overlayCanvas.width = targetW;
      this.overlayCanvas.height = targetH;
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.font = '11.5px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'alphabetic';

    // 1. Sky labels (constellations first, then stars) with overlap rejection.
    const placedSky: [number, number][] = [];
    for (const m of skyLabels) {
      const w = ctx.measureText(m.name).width;
      const lx = m.radius > 0 ? m.x + m.radius + 3 : m.x - 0.5 * w;
      const ly = m.y + 4;
      let overlaps = false;
      for (const p of placedSky) {
        if (Math.abs(lx - p[0]) < 60 && Math.abs(ly - p[1]) < 13) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      placedSky.push([lx, ly]);
      ctx.fillStyle = `rgba(${Math.round(m.color[0] * 255)}, ${Math.round(m.color[1] * 255)}, ${Math.round(m.color[2] * 255)}, ${m.labelAlpha.toFixed(3)})`;
      ctx.fillText(m.name, lx, ly);
    }

    // 2. Luminous dots for unresolved solar-system bodies.
    for (const m of markers) {
      if (m.dotAlpha <= 0.01 || m.radius <= 0.5) continue;
      const r = Math.round(m.color[0] * 255);
      const g = Math.round(m.color[1] * 255);
      const b = Math.round(m.color[2] * 255);
      const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.radius);
      grad.addColorStop(0, `rgba(${r},${g},${b},${m.dotAlpha.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(${r},${g},${b},${(m.dotAlpha * 0.65).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Body labels with overlap rejection (brightest / highest prominence wins).
    const placedLabels: [number, number][] = [];
    for (const m of markers) {
      if (m.labelAlpha <= 0.05) continue;
      const lx = m.x + m.radius + 5;
      const ly = m.y + 4;
      let overlaps = false;
      for (const p of placedLabels) {
        if (Math.abs(lx - p[0]) < 52 && Math.abs(ly - p[1]) < 13) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      placedLabels.push([lx, ly]);
      ctx.fillStyle = `rgba(240, 242, 247, ${m.labelAlpha.toFixed(3)})`;
      ctx.fillText(m.name, lx, ly);
    }
  }

  // Hit-tests click/tap coordinates against body markers (same logic as Hud::markerAt).
  markerAt(markers: readonly ScreenMarker[], x: number, y: number): string {
    this.ctx.font = '11.5px system-ui, -apple-system, sans-serif';
    let best = '';
    let bestDist = Infinity;
    for (const m of markers) {
      if (m.labelAlpha <= 0.05 && m.dotAlpha <= 0.01) continue;
      const lx = m.x + m.radius + 5;
      const ly = m.y + 4;
      const tw = this.ctx.measureText(m.name).width;
      const onLabel = x >= lx - 2 && x <= lx + tw + 2 && y >= ly - 13 && y <= ly + 4;
      const d = Math.hypot(x - m.x, y - m.y);
      if ((onLabel || d <= m.radius + 10) && d < bestDist) {
        best = m.name;
        bestDist = d;
      }
    }
    return best;
  }
}
