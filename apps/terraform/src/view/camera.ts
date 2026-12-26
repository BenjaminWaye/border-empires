import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from "three";
import { clamp01 } from "./layout.js";

const TAP_SLOP = 8;
const NEAR = 9;
const FAR = 44;

export type CameraRig = {
  readonly camera: PerspectiveCamera;
  readonly target: Vector3;
  readonly zoom: () => number;
  /** Glides to a point; `zoom` keeps the current distance when omitted. */
  readonly flyTo: (x: number, z: number, zoom?: number) => void;
  readonly jumpTo: (x: number, z: number, zoom: number) => void;
  readonly update: (dt: number, nowMs: number) => void;
  readonly resize: (width: number, height: number) => void;
  /** Leaves this much of the screen's bottom clear of the point looked at. */
  /** Goes back to where the map was before `reveal`, unless the player has moved it since. */
  readonly restore: () => void;
  readonly setCovered: (pixels: number) => void;
  /** Moves the view sideways a little, for a slow tour. */
  readonly nudge: (dx: number) => void;
  /** Pans only as far as needed to keep a point between two screen heights. */
  readonly reveal: (x: number, z: number, top: number, bottom: number) => void;
  readonly shake: (strength: number) => void;
};

export const createCamera = (canvas: HTMLCanvasElement, width: number, depth: number, onTap: (x: number, z: number) => void): CameraRig => {
  const camera = new PerspectiveCamera(38, 1, 0.5, 220);
  const target = new Vector3(width / 2, 0, depth / 2);
  const goal = target.clone();
  let distance = 34;
  let distanceGoal = 34;
  let covered = 0;
  let coveredGoal = 0;
  let tremor = 0;
  let screen = { width: 1, height: 1 };
  const ray = new Raycaster();
  const ground = new Plane(new Vector3(0, 1, 0), -0.25);
  const pointers = new Map<number, { x: number; y: number }>();
  let travelled = 0;
  let hidden: number | undefined;
  let pinch = 0;

  const groundAt = (x: number, y: number): Vector3 | null => {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((x - box.left) / box.width) * 2 - 1, -((y - box.top) / box.height) * 2 + 1), camera);
    return ray.ray.intersectPlane(ground, new Vector3());
  };
  const keepInside = (): void => { goal.z = Math.max(1, Math.min(depth - 1, goal.z)); };
  const setZoom = (value: number): void => { distanceGoal = Math.max(NEAR, Math.min(FAR, value)); };

  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    if (pointers.size === 0) travelled = 0;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pinch = 0;
  });
  canvas.addEventListener("pointermove", (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    if (pointers.size === 1) {
      travelled += Math.hypot(event.clientX - last.x, event.clientY - last.y);
      const from = groundAt(last.x, last.y);
      const to = groundAt(event.clientX, event.clientY);
      if (from && to && travelled > TAP_SLOP) { hidden = undefined; goal.x += from.x - to.x; goal.z += from.z - to.z; keepInside(); target.copy(goal); }
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      travelled = TAP_SLOP * 2;
      const [a, b] = [...pointers.values()];
      if (!a || !b) return;
      const spread = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0 && spread > 0) { setZoom(distanceGoal * (pinch / spread)); distance = distanceGoal; }
      pinch = spread;
    }
  });
  const release = (event: PointerEvent): void => {
    const held = pointers.delete(event.pointerId);
    pinch = 0;
    if (held && event.type === "pointerup" && pointers.size === 0 && travelled <= TAP_SLOP) { const at = groundAt(event.clientX, event.clientY); if (at) onTap(at.x, at.z); }
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("wheel", (event) => { event.preventDefault(); setZoom(distanceGoal * Math.exp(event.deltaY * 0.0012)); }, { passive: false });
  addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLElement && event.target.closest("button, input, select, dialog")) return;
    const step = distance * 0.09;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (move) { goal.x += move[0] ?? 0; goal.z += move[1] ?? 0; keepInside(); }
    if (event.key === "+" || event.key === "=") setZoom(distanceGoal * 0.85);
    if (event.key === "-") setZoom(distanceGoal * 1.18);
  });

  return {
    camera,
    target,
    zoom: () => distance,
    flyTo: (x, z, zoom) => {
      hidden = undefined;
      // Take the short way round the planet.
      goal.set(target.x + (x - target.x) - Math.round((x - target.x) / width) * width, 0, z);
      keepInside();
      if (zoom !== undefined) setZoom(zoom);
    },
    jumpTo: (x, z, zoom) => { goal.set(x, 0, z); keepInside(); target.copy(goal); setZoom(zoom); distance = distanceGoal; },
    update: (dt, nowMs) => {
      const step = 1 - Math.exp(-dt * 5);
      target.lerp(goal, step);
      distance += (distanceGoal - distance) * step;
      covered += (coveredGoal - covered) * step;
      const shift = Math.floor(target.x / width) * width;
      if (shift !== 0) { target.x -= shift; goal.x -= shift; }
      tremor = Math.max(0, tremor - dt * 0.7);
      const tilt = 0.72 + 0.3 * clamp01((distance - NEAR) / (FAR - NEAR));
      const jolt = tremor * tremor * 0.35;
      camera.position.set(target.x + Math.sin(nowMs * 0.071) * jolt, Math.sin(tilt) * distance + Math.sin(nowMs * 0.093) * jolt, target.z + Math.cos(tilt) * distance);
      camera.lookAt(target.x, 0.2, target.z);
      camera.setViewOffset(screen.width, screen.height, 0, covered / 2, screen.width, screen.height);
      camera.updateMatrixWorld();
    },
    resize: (w, h) => { screen = { width: w, height: h }; camera.aspect = w / h; camera.fov = w < h ? 46 : 38; camera.updateProjectionMatrix(); },
    nudge: (dx) => { goal.x += dx; target.x += dx; },
    reveal: (x, z, top, bottom) => {
      const near = target.x + (x - target.x) - Math.round((x - target.x) / width) * width;
      const point = new Vector3(near, 0.25, z).project(camera);
      const at = ((1 - point.y) / 2) * screen.height;
      const want = Math.max(top, Math.min(bottom, at));
      if (Math.abs(point.x) > 0.92) goal.x = near;
      if (want === at) return;
      const from = groundAt(canvas.getBoundingClientRect().left + screen.width / 2, canvas.getBoundingClientRect().top + at);
      const to = groundAt(canvas.getBoundingClientRect().left + screen.width / 2, canvas.getBoundingClientRect().top + want);
      if (!from || !to) return;
      hidden ??= goal.z;
      goal.z += from.z - to.z;
      keepInside();
    },
    restore: () => { if (hidden !== undefined) goal.z = hidden; hidden = undefined; },
    setCovered: (pixels) => { coveredGoal = pixels; },
    shake: (strength) => { tremor = Math.max(tremor, strength); }
  };
};
