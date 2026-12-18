import * as THREE from 'three';
import './style.css';
import { clampPickerValues, utcDateTimeToUnix } from './astro/AstronomicalData';
import { clamp, DEG2RAD } from './math/dvec3';
import { OrbitMode } from './render/OrbitRenderer';
import { SRGB_BLIT_FRAG, SRGB_BLIT_VERT } from './render/shaders';
import type { ScreenMarker } from './render/SkyLabels';
import { makeLookAt, makePerspective, OrbitCamera } from './scene/Camera';
import type { CelestialBody } from './scene/CelestialBody';
import { SolarSystem } from './scene/SolarSystem';
import { Travel } from './scene/Travel';
import { HtmlHud } from './ui/Hud';

const MAX_FRAME_DELTA = 0.1;
const MIN_TIME_SCALE = 0.001;
const MAX_TIME_SCALE = 1.0e8;

interface UrlOptions {
  dateUnix?: number;
  focus?: string;
  distanceKm?: number;
  azimuth?: number;
  elevation?: number;
  orbitMode?: OrbitMode;
  paused?: boolean;
}

function parseUrlOptions(): UrlOptions {
  const params = new URLSearchParams(window.location.search);
  const opts: UrlOptions = {};

  const dateStr = params.get('date');
  if (dateStr) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{1,2}):(\d{1,2})$/.exec(dateStr.trim());
    if (m) {
      const p = clampPickerValues({
        year: Number(m[1]), month: Number(m[2]), day: Number(m[3]),
        hour: Number(m[4]), minute: Number(m[5]), second: Number(m[6]),
      });
      opts.dateUnix = utcDateTimeToUnix(p.year, p.month, p.day, p.hour, p.minute, p.second);
    }
  }

  const focus = params.get('focus');
  if (focus) opts.focus = focus;

  const dist = Number(params.get('distance'));
  if (Number.isFinite(dist) && dist > 0) opts.distanceKm = dist;

  const az = Number(params.get('azimuth'));
  if (Number.isFinite(az)) opts.azimuth = az;

  const el = Number(params.get('elevation'));
  if (Number.isFinite(el)) opts.elevation = el;

  const orbits = params.get('orbits');
  if (orbits === 'on') opts.orbitMode = OrbitMode.Planets;
  else if (orbits === 'all') opts.orbitMode = OrbitMode.All;
  else if (orbits === 'off') opts.orbitMode = OrbitMode.None;

  if (params.get('paused') === '1' || params.get('paused') === 'true') {
    opts.paused = true;
  }
  return opts;
}

async function boot(): Promise<void> {
  const glCanvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
  const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;

  const renderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    antialias: false, // MSAA runs on the linear HalfFloat RenderTarget instead
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.autoClear = false;
  // We handle linear -> sRGB encoding explicitly in our blit pass to match GL_FRAMEBUFFER_SRGB.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const dummyCamera = new THREE.Camera();

  // Linear RGBA16F render target with 4x MSAA so every additive/alpha pass blends in linear light.
  let renderTarget = createLinearTarget(renderer, 1, 1);

  const blitScene = new THREE.Scene();
  const blitGeom = new THREE.BufferGeometry();
  blitGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const blitMat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: SRGB_BLIT_VERT,
    fragmentShader: SRGB_BLIT_FRAG,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uSource: { value: renderTarget.texture },
    },
  });
  const blitMesh = new THREE.Mesh(blitGeom, blitMat);
  blitMesh.frustumCulled = false;
  blitScene.add(blitMesh);

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const resize = () => {
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    const rtW = Math.max(1, Math.round(width * dpr));
    const rtH = Math.max(1, Math.round(height * dpr));
    renderTarget.dispose();
    renderTarget = createLinearTarget(renderer, rtW, rtH);
    blitMat.uniforms.uSource.value = renderTarget.texture;
  };
  resize();
  window.addEventListener('resize', resize);

  const opts = parseUrlOptions();
  const solarSystem = await SolarSystem.create(renderer, opts.dateUnix);
  if (opts.orbitMode !== undefined) solarSystem.setOrbitMode(opts.orbitMode);

  const camera = new OrbitCamera(30, 0, 20);
  if (opts.focus && solarSystem.selectByName(opts.focus)) {
    const toSun = solarSystem.sun.worldPosition.clone().sub(solarSystem.currentTarget.worldPosition);
    camera.setDirection(toSun.length() > 0 ? toSun : new THREE.Vector3(0, 0, 1), opts.azimuth ?? 0, opts.elevation ?? 0);
  }
  camera.focusOn(solarSystem.getTargetRadius());
  if (opts.distanceKm !== undefined) camera.setDistance(opts.distanceKm);

  let previousTarget = solarSystem.currentTarget.name;
  let timeScale = 1.0;
  let paused = opts.paused ?? false;
  let smoothedFps = 60.0;
  let modalOpen = false;

  const travel = new Travel<CelestialBody>();
  const lastMarkers: ScreenMarker[] = [];
  const lastSkyLabels: ScreenMarker[] = [];
  const lastCameraPos = new THREE.Vector3();
  const lastForward = new THREE.Vector3(0, 0, -1);

  const flyTo = (name: string) => {
    const dest = solarSystem.findBody(name);
    if (!dest || dest === solarSystem.currentTarget) return;
    travel.start(solarSystem.currentTarget, dest, lastCameraPos, lastForward, solarSystem.sun.worldPosition);
  };

  const hud = new HtmlHud(overlayCanvas, {
    onFlyTo: flyTo,
    onSelectBreadcrumb: (name) => {
      travel.stop();
      if (solarSystem.selectByName(name)) {
        camera.focusOn(solarSystem.getTargetRadius());
        previousTarget = solarSystem.currentTarget.name;
      }
    },
    onApplyUnixSeconds: (unixSec) => {
      void solarSystem.jumpToUnixSeconds(unixSec);
    },
    onTimeSlower: () => {
      paused = false;
      timeScale = clamp(timeScale / 1.5, MIN_TIME_SCALE, MAX_TIME_SCALE);
    },
    onTimeFaster: () => {
      paused = false;
      timeScale = clamp(timeScale * 1.5, MIN_TIME_SCALE, MAX_TIME_SCALE);
    },
    onTimeReset: () => {
      paused = false;
      timeScale = 1.0;
    },
    onTogglePause: () => {
      paused = !paused;
    },
    onToggleOrbits: () => {
      solarSystem.toggleOrbitLines();
    },
    onToggleStarNames: () => {
      solarSystem.toggleStarNames();
    },
    onToggleConstellations: () => {
      solarSystem.toggleConstellations();
    },
    onModalStateChange: (open) => {
      modalOpen = open;
    },
  });
  hud.setBodies(solarSystem.getNavigableBodies());
  hud.hideLoading();

  // --- Mouse & Touch interaction on the WebGL canvas ---
  let dragging = false;
  let pressX = 0, pressY = 0;
  let lastX = 0, lastY = 0;
  let pinchDist = 0;

  glCanvas.addEventListener('pointerdown', (e) => {
    if (modalOpen) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activePointers.size === 0) {
      dragging = true;
      pressX = lastX = e.clientX;
      pressY = lastY = e.clientY;
    }
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 2) {
      dragging = false;
      pinchDist = currentPinchDistance();
    }
    glCanvas.setPointerCapture(e.pointerId);
  });

  const activePointers = new Map<number, { x: number; y: number }>();
  const currentPinchDistance = (): number => {
    const pts = [...activePointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  glCanvas.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (modalOpen) return;

    if (activePointers.size === 2) {
      const d = currentPinchDistance();
      if (pinchDist > 0 && d > 0) {
        camera.zoom((d - pinchDist) * 0.04);
      }
      pinchDist = d;
      return;
    }

    if (dragging) {
      camera.rotate(e.clientX - lastX, e.clientY - lastY);
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });

  const onPointerEnd = (e: PointerEvent) => {
    const wasSingle = activePointers.size === 1;
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinchDist = 0;

    if (wasSingle && dragging && !modalOpen && Math.hypot(e.clientX - pressX, e.clientY - pressY) < 6) {
      const hit = hud.markerAt(lastMarkers, e.clientX, e.clientY);
      if (hit) flyTo(hit);
    }
    dragging = false;
  };
  glCanvas.addEventListener('pointerup', onPointerEnd);
  glCanvas.addEventListener('pointercancel', onPointerEnd);

  glCanvas.addEventListener(
    'wheel',
    (e) => {
      if (modalOpen) return;
      e.preventDefault();
      // Normalize wheel deltas across trackpads and mice.
      const delta = -Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY) / 100, 3);
      camera.zoom(delta);
    },
    { passive: false },
  );

  // --- Keyboard shortcuts matching SolarSystem/InputHandler.hpp ---
  window.addEventListener('keydown', (e) => {
    if (hud.finderOpen || hud.timePickerOpen) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    switch (e.key) {
      case 'ArrowUp':    e.preventDefault(); solarSystem.selectParent(); break;
      case 'ArrowDown':  e.preventDefault(); solarSystem.selectFirstChild(); break;
      case 'ArrowRight': e.preventDefault(); solarSystem.selectNextSibling(); break;
      case 'ArrowLeft':  e.preventDefault(); solarSystem.selectPreviousSibling(); break;
      case 'Shift':      paused = false; timeScale = clamp(timeScale * 1.5, MIN_TIME_SCALE, MAX_TIME_SCALE); break;
      case 'Control':    paused = false; timeScale = clamp(timeScale / 1.5, MIN_TIME_SCALE, MAX_TIME_SCALE); break;
      case ' ':          e.preventDefault(); paused = false; timeScale = 1.0; break;
      case 'p': case 'P': paused = !paused; break;
      case 'o': case 'O': solarSystem.toggleOrbitLines(); break;
      case 'l': case 'L': solarSystem.toggleStarNames(); break;
      case 'c': case 'C': solarSystem.toggleConstellations(); break;
      case 't': case 'T': e.preventDefault(); hud.openTimePicker(solarSystem.getSimUnixSeconds()); break;
      case 'f': case 'F': e.preventDefault(); hud.openFinder(); break;
      default: return;
    }
  });

  // Expose minimal debug hook for automated browser verification.
  (window as unknown as Record<string, unknown>).__solarSystem = {
    solarSystem,
    camera,
    flyTo,
    getState: () => ({
      target: solarSystem.currentTarget.name,
      unixSeconds: solarSystem.getSimUnixSeconds(),
      vramBytes: solarSystem.texMgr.totalVramBytes,
      bodyCount: solarSystem.bodies.length,
      markerCount: lastMarkers.length,
    }),
  };

  // --- Main loop ---
  const viewMatrix = new THREE.Matrix4();
  const projectionMatrix = new THREE.Matrix4();
  const cameraPos = new THREE.Vector3();
  const upVec = new THREE.Vector3();
  const zeroVec = new THREE.Vector3(0, 0, 0);
  const transMat = new THREE.Matrix4();
  const clearColor = new THREE.Color().setRGB(0.0015, 0.0015, 0.0039, THREE.LinearSRGBColorSpace);

  let prevTime = performance.now();

  const frame = (now: number) => {
    requestAnimationFrame(frame);

    const realDelta = Math.min(Math.max((now - prevTime) * 0.001, 0), MAX_FRAME_DELTA);
    prevTime = now;
    if (realDelta > 0) {
      smoothedFps += (1 / realDelta - smoothedFps) * 0.1;
    }

    if (travel.active() && solarSystem.currentTarget !== travel.origin() && solarSystem.currentTarget !== travel.destination()) {
      travel.stop();
    }

    const currentName = solarSystem.currentTarget.name;
    if (currentName !== previousTarget) {
      camera.focusOn(solarSystem.getTargetRadius());
      previousTarget = currentName;
    }

    if (!hud.timePickerOpen && !paused) {
      solarSystem.update(realDelta * timeScale);
    } else {
      solarSystem.update(0);
    }

    const aspect = width / height;
    const targetPos = solarSystem.currentTarget.worldPosition;
    camera.getViewMatrix(targetPos, viewMatrix);
    camera.getProjectionMatrix(aspect, projectionMatrix);
    camera.getPosition(targetPos, cameraPos);

    if (travel.active()) {
      let pose = travel.step(realDelta);
      if (travel.pastHalfway() && solarSystem.currentTarget !== travel.destination()) {
        solarSystem.selectByName(travel.destination()!.name);
        pose = travel.pose();
      }
      upVec.set(Math.abs(pose.forward.y) > 0.999 ? 1 : 0, Math.abs(pose.forward.y) > 0.999 ? 0 : 1, 0);
      cameraPos.copy(pose.position);
      makeLookAt(zeroVec, pose.forward, upVec, viewMatrix);
      transMat.makeTranslation(-pose.position.x, -pose.position.y, -pose.position.z);
      viewMatrix.multiply(transMat);
      makePerspective(pose.fov * DEG2RAD, aspect, camera.nearPlane, camera.farPlane, projectionMatrix);

      if (travel.arrived()) {
        camera.focusOn(travel.destination()!.getBoundingRadius());
        camera.setDirection(travel.arrivalDirection());
        previousTarget = solarSystem.currentTarget.name;
        travel.stop();
      }
    }

    lastCameraPos.copy(cameraPos);
    const ve = viewMatrix.elements;
    lastForward.set(-ve[2], -ve[6], -ve[10]);

    solarSystem.prepareFrame(viewMatrix, projectionMatrix, cameraPos, dpr);

    // 1. Render sky first (stars + constellations + Milky Way), then solar system
    //    in linear light into MSAA HalfFloat render target.
    renderer.setRenderTarget(renderTarget);
    renderer.setClearColor(clearColor, 1);
    renderer.clear(true, true, false);
    renderer.render(solarSystem.skyScene, dummyCamera);
    renderer.render(solarSystem.scene, dummyCamera);

    // 2. Blit linear -> sRGB to the canvas.
    renderer.setRenderTarget(null);
    renderer.clear(true, false, false);
    renderer.render(blitScene, dummyCamera);

    // 3. Project markers and update HTML HUD + 2D overlay.
    solarSystem.collectMarkers(viewMatrix, projectionMatrix, cameraPos, width, height, lastMarkers);
    solarSystem.collectSkyLabels(viewMatrix, projectionMatrix, cameraPos, width, height, lastSkyLabels);
    hud.drawOverlay(lastMarkers, lastSkyLabels, width, height, dpr);
    hud.updateDom({
      targetName: solarSystem.currentTarget.name,
      targetPath: solarSystem.getTargetPath(),
      data: solarSystem.currentTarget.data,
      orbit: solarSystem.getTargetOrbit(),
      satelliteCount: solarSystem.getTargetSatelliteCount(),
      timeScale,
      paused,
      cameraDistance: cameraPos.distanceTo(solarSystem.currentTarget.worldPosition),
      fps: smoothedFps,
      vramBytes: solarSystem.texMgr.totalVramBytes,
      vramBudget: solarSystem.texMgr.vramBudget,
      unixSeconds: solarSystem.getSimUnixSeconds(),
      orbitMode: solarSystem.orbitRenderer.mode,
      showStarNames: solarSystem.skyLabels?.showStarNames ?? true,
      showConstellations: solarSystem.skyLabels?.showConstellations ?? true,
    });
  };

  requestAnimationFrame(frame);
}

function createLinearTarget(renderer: THREE.WebGLRenderer, width: number, height: number): THREE.WebGLRenderTarget {
  const maxSamples = Math.min(4, renderer.capabilities.maxSamples || 0);
  const hasFloatRT =
    renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float');
  return new THREE.WebGLRenderTarget(width, height, {
    type: hasFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    colorSpace: THREE.LinearSRGBColorSpace,
    depthBuffer: true,
    stencilBuffer: false,
    samples: maxSamples,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
}

boot().catch((err) => {
  console.error('[fatal]', err);
  const banner = document.getElementById('loading-banner');
  if (banner) {
    banner.textContent = `Startup error: ${err instanceof Error ? err.message : String(err)}`;
    banner.classList.remove('hidden');
  }
});
