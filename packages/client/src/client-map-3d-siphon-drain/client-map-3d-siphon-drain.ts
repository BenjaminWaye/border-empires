import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  Vector3
} from "three";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { TOWER } from "../client-map-3d-ambaric-transformer-body.js";
import { toroidDelta } from "../client-map-3d-pointer-pick.js";
import { siphonTethersFor, type SiphonDrainPoint } from "../client-siphon-drain/client-siphon-drain.js";

// 3D Siphon drain (docs/game-mechanics.md "Siphon"): the persistent half of
// the visual the cast FX (client-map-3d-siphon-fx/) plays once.
//   - Whirl: a crimson-and-teal spiral turning slowly on the ground of every
//     drained tile, an annulus so it reads around the building on the tile.
//   - Tether: one arc per siphon from the drained tiles' centre to the tip of
//     the caster's Aether Tower, with teal motes flowing towards the tower.
// Same colours as the tower's siphon-mode badge, so the drained land and the
// tower that drains it read as one thing. Fed during the terrain rebuild
// (client-map-3d-building-instances.ts); `tick` only animates.

const WHIRL_SIZE = 0.94;
const WHIRL_LIFT = 0.035;
const WHIRL_TURN_MS = 6_000;
const TETHER_SEGMENTS = 24;
const TETHER_START_LIFT = 0.12;
const MOTES_PER_TETHER = 10;
const MOTE_TRAVEL_MS = 2_600;
const MAX_TETHERS = 64;
const TEAL = "#46f0d2";
const CRIMSON = "#e0364f";
const TETHER_LINE = "#0f8f7c"; // deeper than the motes so the arc holds on pale sand and snow

const drawWhirlCanvas = (): HTMLCanvasElement | null => {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const c = 128;
  ctx.strokeStyle = "rgba(224, 54, 79, 0.85)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(c, c, 118, 0, Math.PI * 2);
  ctx.stroke();
  // Three arms curling inward from the rim, fading as they sink.
  ctx.lineCap = "round";
  for (let arm = 0; arm < 3; arm += 1) {
    const offset = (arm / 3) * Math.PI * 2;
    for (let step = 0; step < 40; step += 1) {
      const t0 = step / 40;
      const t1 = (step + 1) / 40;
      const point = (t: number): [number, number] => {
        const angle = offset + t * Math.PI * 1.4;
        const r = 112 - t * 62;
        return [c + Math.cos(angle) * r, c + Math.sin(angle) * r];
      };
      const [x0, y0] = point(t0);
      const [x1, y1] = point(t1);
      ctx.strokeStyle = `rgba(70, 240, 210, ${(1 - t0 * 0.7).toFixed(3)})`;
      ctx.lineWidth = 14 - t0 * 8;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }
  return canvas;
};

export type SiphonDrainOverlay = {
  readonly group: Group;
  readonly clear: () => void;
  /** A drained tile. `towerKey` is undefined for a legacy timed stamp: whirl, no tether. */
  readonly addDrainedTile: (sceneX: number, sceneZ: number, surfaceY: number, wx: number, wy: number, towerKey: string | undefined) => void;
  /** A tower in siphon mode inside the rebuild window, so its tether ends on the real spire tip. */
  readonly addSiphonTower: (towerKey: string, sceneX: number, sceneZ: number, surfaceY: number) => void;
  readonly commit: () => void;
  readonly tick: (nowMs: number) => void;
  readonly dispose: () => void;
  /** Test hook: committed tethers and whirl count. */
  readonly debugState: () => { whirls: number; tethers: number };
};

const parseTowerKey = (key: string): { x: number; y: number } | undefined => {
  const [x, y] = key.split(",").map(Number);
  return Number.isFinite(x) && Number.isFinite(y) ? { x: x!, y: y! } : undefined;
};

export const createSiphonDrainOverlay = (parent: Group, maxTiles: number): SiphonDrainOverlay => {
  const group = new Group();
  group.name = "siphon-drain-overlay";
  parent.add(group);

  const canvas = drawWhirlCanvas();
  const texture = canvas ? new CanvasTexture(canvas) : null;
  if (texture) {
    texture.colorSpace = SRGBColorSpace;
    texture.center.set(0.5, 0.5);
  }
  const whirlGeometry = new PlaneGeometry(WHIRL_SIZE, WHIRL_SIZE);
  whirlGeometry.rotateX(-Math.PI * 0.5);
  const whirlMaterial = new MeshBasicMaterial({ toneMapped: false, map: texture, color: texture ? "#ffffff" : CRIMSON, transparent: true, opacity: 0.9, side: DoubleSide, depthWrite: false });
  const whirlMesh = new InstancedMesh(whirlGeometry, whirlMaterial, maxTiles);
  whirlMesh.name = "siphon-drain-whirl";

  const linePositions = new Float32Array(MAX_TETHERS * TETHER_SEGMENTS * 2 * 3);
  const lineGeometry = new BufferGeometry();
  lineGeometry.setAttribute("position", new BufferAttribute(linePositions, 3));
  lineGeometry.setDrawRange(0, 0);
  const lineMaterial = new LineBasicMaterial({ toneMapped: false, color: TETHER_LINE, transparent: true, opacity: 0.85, depthWrite: false });
  const tetherLines = new LineSegments(lineGeometry, lineMaterial);
  tetherLines.name = "siphon-drain-tether";

  const moteGeometry = new SphereGeometry(0.05, 8, 6);
  const moteMaterial = new MeshBasicMaterial({ toneMapped: false, color: TEAL, transparent: true, opacity: 0.95, depthWrite: false });
  const moteMesh = new InstancedMesh(moteGeometry, moteMaterial, MAX_TETHERS * MOTES_PER_TETHER);
  moteMesh.name = "siphon-drain-motes";

  for (const object of [whirlMesh, tetherLines, moteMesh]) {
    object.frustumCulled = false;
    object.renderOrder = 6; // with the attack plate: above the ground tint, below floating badges
  }
  whirlMesh.count = 0;
  moteMesh.count = 0;
  group.add(whirlMesh, tetherLines, moteMesh);

  const matrix = new Matrix4();
  const position = new Vector3();
  const identity = new Quaternion();
  const scale = new Vector3(1, 1, 1);
  const points: SiphonDrainPoint[] = [];
  const surfaceByTower = new Map<string, number>();
  const drainYByTower = new Map<string, { sum: number; count: number }>();
  let whirls = 0;
  // Committed bezier control points per tether: p0, p1, p2 (x, y, z each).
  const curves = new Float32Array(MAX_TETHERS * 9);
  let tetherCount = 0;

  const clear = (): void => {
    points.length = 0;
    surfaceByTower.clear();
    drainYByTower.clear();
    whirls = 0;
    tetherCount = 0;
  };

  const addDrainedTile = (sceneX: number, sceneZ: number, surfaceY: number, wx: number, wy: number, towerKey: string | undefined): void => {
    if (whirls >= maxTiles) return;
    position.set(sceneX, surfaceY + WHIRL_LIFT, sceneZ);
    matrix.compose(position, identity, scale);
    whirlMesh.setMatrixAt(whirls, matrix);
    whirls += 1;
    if (!towerKey) return;
    points.push({ towerKey, wx, wy, sx: sceneX, sz: sceneZ });
    const drainY = drainYByTower.get(towerKey);
    if (drainY) { drainY.sum += surfaceY; drainY.count += 1; } else drainYByTower.set(towerKey, { sum: surfaceY, count: 1 });
  };

  const addSiphonTower = (towerKey: string, _sceneX: number, _sceneZ: number, surfaceY: number): void => {
    surfaceByTower.set(towerKey, surfaceY);
  };

  const bezier = (index: number, t: number, out: Vector3): Vector3 => {
    const o = index * 9;
    const u = 1 - t;
    const a = u * u, b = 2 * u * t, c = t * t;
    return out.set(
      a * curves[o]! + b * curves[o + 3]! + c * curves[o + 6]!,
      a * curves[o + 1]! + b * curves[o + 4]! + c * curves[o + 7]!,
      a * curves[o + 2]! + b * curves[o + 5]! + c * curves[o + 8]!
    );
  };

  const commit = (): void => {
    whirlMesh.count = whirls;
    whirlMesh.instanceMatrix.needsUpdate = true;
    const tethers = siphonTethersFor(points, parseTowerKey, toroidDelta, { width: WORLD_WIDTH, height: WORLD_HEIGHT });
    tetherCount = Math.min(tethers.length, MAX_TETHERS);
    const a = new Vector3();
    const b = new Vector3();
    for (let i = 0; i < tetherCount; i += 1) {
      const tether = tethers[i]!;
      const drainY = drainYByTower.get(tether.towerKey);
      const groundY = drainY ? drainY.sum / drainY.count : 0;
      const fromY = groundY + TETHER_START_LIFT;
      const toY = (surfaceByTower.get(tether.towerKey) ?? groundY) + TOWER.spireTipY;
      const length = Math.hypot(tether.toX - tether.fromX, tether.toZ - tether.fromZ);
      const lift = Math.min(4, 0.8 + length * 0.15);
      curves.set([
        tether.fromX, fromY, tether.fromZ,
        (tether.fromX + tether.toX) / 2, Math.max(fromY, toY) + lift, (tether.fromZ + tether.toZ) / 2,
        tether.toX, toY, tether.toZ
      ], i * 9);
      for (let s = 0; s < TETHER_SEGMENTS; s += 1) {
        bezier(i, s / TETHER_SEGMENTS, a);
        bezier(i, (s + 1) / TETHER_SEGMENTS, b);
        linePositions.set([a.x, a.y, a.z, b.x, b.y, b.z], (i * TETHER_SEGMENTS + s) * 6);
      }
    }
    lineGeometry.setDrawRange(0, tetherCount * TETHER_SEGMENTS * 2);
    (lineGeometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
    moteMesh.count = tetherCount * MOTES_PER_TETHER;
  };

  const moteAt = new Vector3();
  const tick = (nowMs: number): void => {
    if (texture) texture.rotation = -((nowMs % WHIRL_TURN_MS) / WHIRL_TURN_MS) * Math.PI * 2; // turns inward, like the badge spiral
    whirlMaterial.opacity = 0.72 + 0.18 * Math.sin((nowMs / 900) % (Math.PI * 2));
    if (tetherCount === 0) return;
    for (let i = 0; i < tetherCount; i += 1) {
      for (let m = 0; m < MOTES_PER_TETHER; m += 1) {
        // Motes travel from the drained land to the tower, swelling mid-flight.
        const t = (((nowMs + (m / MOTES_PER_TETHER) * MOTE_TRAVEL_MS) % MOTE_TRAVEL_MS) / MOTE_TRAVEL_MS);
        bezier(i, t, moteAt);
        const size = 0.45 + 0.75 * Math.sin(t * Math.PI);
        scale.set(size, size, size);
        matrix.compose(moteAt, identity, scale);
        moteMesh.setMatrixAt(i * MOTES_PER_TETHER + m, matrix);
      }
    }
    scale.set(1, 1, 1);
    moteMesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = (): void => {
    parent.remove(group);
    for (const disposable of [whirlGeometry, whirlMaterial, lineGeometry, lineMaterial, moteGeometry, moteMaterial]) disposable.dispose();
    texture?.dispose();
  };

  return { group, clear, addDrainedTile, addSiphonTower, commit, tick, dispose, debugState: () => ({ whirls, tethers: tetherCount }) };
};
