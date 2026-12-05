// The true-3D sky behind the Sector Map (client-sector-map-sky.ts explains the
// split): Space View's own starfield and nebula (createStarfield) all around,
// and the galaxy's stars as point clouds on a flat disc. The camera looks
// straight down at the disc from the height that makes one galaxy unit as many
// pixels as the DOM markers above use, so a sector's marker sits exactly on its
// star at every zoom. Drawn on demand (one frame per change), never in a loop.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Scene,
  Vector2,
  WebGLRenderer,
  type Texture
} from "three";
import { galaxyStarPoint } from "@border-empires/shared";

import { createStarfield } from "../client-space-view/client-space-map-3d/client-space-starfield.js";
import { skyDustPoints, skyPixelsPerUnit, type SectorMapSky, type SkyFrame } from "./client-sector-map-sky.js";

/** World units per galaxy unit: the disc is 200 across, well inside the starfield (scaled out by STARFIELD_SCALE). */
const DISC_RADIUS = 100;
const FOV_DEGREES = 55;
/** An unclaimed star's ring, in pixels: small with the whole galaxy in view, a fingertip's target zoomed in. */
const FREE_RING_MIN_PX = 7;
const FREE_RING_MAX_PX = 14;
/** The arms' haze: soft blobs this big in world units (the disc is 200 across), drawn faintly. */
const HAZE_SIZE = 18;
const HAZE_OPACITY = 0.1;
const STARFIELD_SCALE = 3;
/** On a phone the rings step back so the open sectors lead (UI review 2026-12-05). */
const NARROW_PX = 600;
const NARROW_RING_SCALE = 0.7;
const NARROW_RING_OPACITY = 0.55;

/** A soft round dot, so stars are not drawn as squares. */
const roundDot = (): Texture | undefined => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.8)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  return new CanvasTexture(canvas);
};

/** An unclaimed star: a fine ring round a glowing dot, so it reads as a place to take, not as background sky. */
const openRing = (): Texture | undefined => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.stroke();
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 30);
  glow.addColorStop(0, "rgba(255,255,255,1)");
  glow.addColorStop(0.45, "rgba(255,255,255,0.85)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(64, 64, 30, 0, Math.PI * 2);
  ctx.fill();
  return new CanvasTexture(canvas);
};

/** A warm glow, for the galaxy's core: brightest in the middle, gone at the edge. */
const coreGlow = (): Texture | undefined => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, "rgba(255,240,205,0.95)");
  gradient.addColorStop(0.12, "rgba(246,210,140,0.55)");
  gradient.addColorStop(0.4, "rgba(170,120,190,0.16)");
  gradient.addColorStop(1, "rgba(60,40,110,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  return new CanvasTexture(canvas);
};

/** The core's glow covers this much of the disc's width. */
const CORE_GLOW_SIZE = 1.1;

type CloudLook = { additive?: boolean; opacity?: number; inWorldUnits?: boolean };

const cloud = (points: ReadonlyArray<{ x: number; y: number }>, colour: number, size: number, dot: Texture | undefined, look: CloudLook = {}): Points => {
  const positions = new Float32Array(points.length * 3);
  points.forEach((point, i) => {
    positions[i * 3] = point.x * DISC_RADIUS;
    // The map's y grows downward; the camera's up is +y.
    positions[i * 3 + 1] = -point.y * DISC_RADIUS;
    positions[i * 3 + 2] = 0;
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  // Stars are sized in pixels whatever the zoom, so a far star is still a dot and a near one is not a ball;
  // haze is sized in galaxy units, so it zooms with the disc.
  const material = new PointsMaterial({
    color: new Color(colour), size, sizeAttenuation: look.inWorldUnits ?? false, transparent: true, depthWrite: false,
    opacity: look.opacity ?? 1,
    ...(dot ? { map: dot, alphaTest: 0.003 } : {}),
    ...(look.additive ? { blending: AdditiveBlending } : {})
  });
  return new Points(geometry, material);
};

const disposeCloud = (points: Points | undefined): void => {
  if (!points) return;
  points.geometry.dispose();
  (points.material as PointsMaterial).dispose();
};

let webglStarts: boolean | undefined;
/**
 * Whether WebGL starts here, asked once per page on a spare canvas (three logs an error of its own when it
 * cannot get a context). The probe's context is given back at once: browsers keep only about 16 alive, and
 * the oldest lost would be the game's own 3D map.
 */
const webglAvailable = (): boolean => {
  if (webglStarts !== undefined) return webglStarts;
  const probe = document.createElement("canvas");
  const context = probe.getContext("webgl2") ?? probe.getContext("webgl");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  webglStarts = Boolean(context);
  return webglStarts;
};

/** Undefined where WebGL does not start; the caller falls back to the 2D sky. */
export const createSectorMapSky3d = (canvas: HTMLCanvasElement): SectorMapSky | undefined => {
  if (!webglAvailable()) return undefined;
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true });
  } catch {
    return undefined;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene();
  scene.background = new Color(0x030712);
  const dot = roundDot();
  const ring = openRing();
  const glow = coreGlow();
  const starfield = createStarfield(dot ? { dot } : {});
  // Space View's starfield is a shell 225–900 across; the camera here can rise to about 300, among its nearest
  // stars, which then drew as big blobs. Pushed out, every one of them is far away.
  starfield.group.scale.setScalar(STARFIELD_SCALE);
  scene.add(starfield.group);
  const dustPoints = skyDustPoints();
  // Haze along the arms first, then the dust's own fine points over it.
  const haze = cloud(dustPoints, 0x6c5ad6, HAZE_SIZE, dot, { additive: true, opacity: HAZE_OPACITY, inWorldUnits: true });
  const dust = cloud(dustPoints, 0x9fb2ee, 2, dot, { additive: true });
  const coreGeometry = new PlaneGeometry(DISC_RADIUS * 2 * CORE_GLOW_SIZE, DISC_RADIUS * 2 * CORE_GLOW_SIZE);
  const coreMaterial = new MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, blending: AdditiveBlending, ...(glow ? { map: glow } : { opacity: 0 }) });
  const core = new Mesh(coreGeometry, coreMaterial);
  scene.add(haze, core, dust);
  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.05, 950 * STARFIELD_SCALE + 1000);
  camera.up.set(0, 1, 0);

  let free: Points | undefined;
  let held: Points | undefined;
  let heldGlow: Points | undefined;
  let drawnStars: { free: readonly number[]; held: readonly number[] } | undefined;
  let frame: SkyFrame | undefined;
  let pending = 0;
  const size = new Vector2();

  const setStars = (next: SkyFrame): void => {
    if (drawnStars && drawnStars.free === next.free && drawnStars.held === next.held) return;
    for (const old of [free, held, heldGlow]) if (old) scene.remove(old);
    disposeCloud(free);
    disposeCloud(held);
    disposeCloud(heldGlow);
    const heldPoints = next.held.map(galaxyStarPoint);
    // A taken star burns warm: a bright point inside a soft halo.
    heldGlow = cloud(heldPoints, 0xf2b860, 12, dot, { additive: true, opacity: 0.16 });
    held = cloud(heldPoints, 0xfff1d0, 5, dot);
    free = cloud(next.free.map(galaxyStarPoint), 0xc4cadb, FREE_RING_MAX_PX, ring);
    scene.add(heldGlow, held, free);
    drawnStars = { free: next.free, held: next.held };
  };

  const render = (): void => {
    pending = 0;
    if (!frame) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width <= 0 || height <= 0) return;
    renderer.getSize(size);
    if (size.x !== width || size.y !== height) renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // The height at which half the canvas's height covers as many galaxy units as the markers' scale says.
    const perUnit = skyPixelsPerUnit(frame.view, frame.boxPx || Math.min(width, height));
    const lift = ((height / 2) * DISC_RADIUS) / (perUnit * Math.tan((FOV_DEGREES / 2) * (Math.PI / 180)));
    const cx = frame.view.x * DISC_RADIUS;
    const cy = -frame.view.y * DISC_RADIUS;
    // Rings shrink as the map zooms out, so the whole disc does not turn into a carpet of them.
    // Haze is in galaxy units, so it grows as the map zooms in: fade it, or it floods the close view.
    (haze.material as PointsMaterial).opacity = HAZE_OPACITY / frame.view.zoom ** 0.75;
    if (free) {
      const material = free.material as PointsMaterial;
      const narrow = width < NARROW_PX;
      material.size = Math.min(FREE_RING_MAX_PX, FREE_RING_MIN_PX + frame.view.zoom * 1.75) * (narrow ? NARROW_RING_SCALE : 1);
      material.opacity = narrow ? NARROW_RING_OPACITY : 1;
    }
    camera.position.set(cx, cy, lift);
    camera.lookAt(cx, cy, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };

  return {
    canvas,
    draw: (next, now) => {
      frame = next;
      setStars(next);
      if (now) {
        if (pending) cancelAnimationFrame(pending);
        render();
      } else if (!pending) pending = requestAnimationFrame(render);
    },
    dispose: () => {
      if (pending) cancelAnimationFrame(pending);
      disposeCloud(free);
      disposeCloud(held);
      disposeCloud(heldGlow);
      disposeCloud(dust);
      disposeCloud(haze);
      coreGeometry.dispose();
      coreMaterial.dispose();
      dot?.dispose();
      ring?.dispose();
      glow?.dispose();
      starfield.dispose();
      renderer.dispose();
      // dispose() keeps the WebGL context alive until garbage collection; each open of the map would add one.
      renderer.forceContextLoss();
    }
  };
};
