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
  PerspectiveCamera,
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

/** World units per galaxy unit: the disc is 200 across, well inside the starfield's 225–900 shell. */
const DISC_RADIUS = 100;
const FOV_DEGREES = 55;
/** An unclaimed star's ring, in pixels: small with the whole galaxy in view, a fingertip's target zoomed in. */
const FREE_RING_MIN_PX = 7;
const FREE_RING_MAX_PX = 14;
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

/** An unclaimed star: a grey ring round a dot, so it reads as a place to take, not as background sky. */
const openRing = (): Texture | undefined => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(32, 32, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,1)";
  ctx.beginPath();
  ctx.arc(32, 32, 9, 0, Math.PI * 2);
  ctx.fill();
  return new CanvasTexture(canvas);
};

const cloud = (points: ReadonlyArray<{ x: number; y: number }>, colour: number, size: number, dot: Texture | undefined, additive: boolean): Points => {
  const positions = new Float32Array(points.length * 3);
  points.forEach((point, i) => {
    positions[i * 3] = point.x * DISC_RADIUS;
    // The map's y grows downward; the camera's up is +y.
    positions[i * 3 + 1] = -point.y * DISC_RADIUS;
    positions[i * 3 + 2] = 0;
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  // Sized in pixels whatever the zoom, so a far star is still a dot and a near one is not a ball.
  const material = new PointsMaterial({
    color: new Color(colour), size, sizeAttenuation: false, transparent: true, depthWrite: false,
    ...(dot ? { map: dot, alphaTest: 0.01 } : {}),
    ...(additive ? { blending: AdditiveBlending } : {})
  });
  return new Points(geometry, material);
};

const disposeCloud = (points: Points | undefined): void => {
  if (!points) return;
  points.geometry.dispose();
  (points.material as PointsMaterial).dispose();
};

/** Undefined where WebGL does not start; the caller falls back to the 2D sky. */
export const createSectorMapSky3d = (canvas: HTMLCanvasElement): SectorMapSky | undefined => {
  // Asked on a spare canvas first: three logs an error of its own when it cannot get a context.
  const probe = document.createElement("canvas");
  if (!probe.getContext("webgl2") && !probe.getContext("webgl")) return undefined;
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true });
  } catch {
    return undefined;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene();
  scene.background = new Color(0x030712);
  const starfield = createStarfield();
  scene.add(starfield.group);
  const dot = roundDot();
  const ring = openRing();
  const dust = cloud(skyDustPoints(), 0x8fa6e6, 2, dot, true);
  scene.add(dust);
  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.05, 3000);
  camera.up.set(0, 1, 0);

  let free: Points | undefined;
  let held: Points | undefined;
  let drawnStars: { free: readonly number[]; held: readonly number[] } | undefined;
  let frame: SkyFrame | undefined;
  let pending = 0;
  const size = new Vector2();

  const setStars = (next: SkyFrame): void => {
    if (drawnStars && drawnStars.free === next.free && drawnStars.held === next.held) return;
    for (const old of [free, held]) if (old) scene.remove(old);
    disposeCloud(free);
    disposeCloud(held);
    held = cloud(next.held.map(galaxyStarPoint), 0xf6e2b4, 4, dot, false);
    free = cloud(next.free.map(galaxyStarPoint), 0xb8bdcc, FREE_RING_MAX_PX, ring, false);
    scene.add(held, free);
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
    draw: (next) => {
      frame = next;
      setStars(next);
      if (!pending) pending = requestAnimationFrame(render);
    },
    dispose: () => {
      if (pending) cancelAnimationFrame(pending);
      disposeCloud(free);
      disposeCloud(held);
      disposeCloud(dust);
      dot?.dispose();
      ring?.dispose();
      starfield.dispose();
      renderer.dispose();
    }
  };
};
