import {
  CanvasTexture,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector3
} from "three";
import { TOWER } from "../client-map-3d-ambaric-transformer-body.js";
import { createSiphonDrainOverlay, type SiphonDrainGround, type SiphonDrainOverlay } from "../client-map-3d-siphon-drain/client-map-3d-siphon-drain.js";

// Floats a small crystal-blue badge with an hourglass (⧗) above an owned
// observatory whose crystal-casting is still on cooldown
// (`tile.observatory.cooldownUntil > now`). It mirrors the unfed-town
// badge (see client-map-3d-unfed-badge-overlay.ts): one shared canvas
// texture, a single InstancedMesh of textured planes, and a slow bob so
// the eye is drawn to observatories that can't cast yet. Detailed
// remaining time lives in the tile-menu overview; this badge is just the
// at-a-glance "recharging" marker.
//
// It also carries the Siphon "siphon mode" badge (docs/game-mechanics.md "Siphon"): a
// crimson disc with a teal drain spiral over ANY visible tower locked into
// siphon mode (`tile.observatory.siphon`), so the victim can see which tower
// is draining them as well as the caster. Same float/bob/tilt as the
// cooldown badge, own InstancedMesh + texture; the 2D renderer's twin is
// client-siphon-overlay-2d.ts. It also owns the drained land's half of the
// Siphon visual (client-map-3d-siphon-drain/: electricity running along the
// ground from each drained tile to this tower), so the whole Siphon look shares one clear/commit/tick lifecycle.

const BADGE_SIZE = 0.36;
const CANVAS_SIZE = 192;

// Must clear the aether tower's own opaque spire tip (TOWER.spireTipY,
// client-map-3d-ambaric-transformer-body.ts) -- this badge used to float above a
// much shorter generic structure mesh, but PR #1695 replaced that with the
// full ambaric-transformer model (shaft/core/spire up to ~2.3 units tall) without
// raising this constant, so the badge sat inside the tower's solid geometry
// and got silently depth-tested away every frame despite being added to the
// scene correctly (the cooldown itself still showed fine in the tile-menu
// overview, which reads the same data through an unrelated path).
const FLOAT_BASE = TOWER.spireTipY + 0.2;
const BOB_AMPLITUDE = 0.07;
const BOB_PERIOD_MS = 2400;
const PHASE_PER_INSTANCE = Math.PI * 0.37;
// Back-tilt around X so the face reads from the default perspective
// camera tilt (PERSPECTIVE_TILT_RADIANS = 0.6) — matches the unfed badge.
const PLANE_TILT_X = -0.50;

const drawBadgeCanvas = (): HTMLCanvasElement | null => {
  // The unit test imports this in a Node env with no `document`; skip
  // canvas painting there. The overlay still builds the InstancedMesh
  // (with no texture) so the regression assertions pass.
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_SIZE;
  canvas.height = CANVAS_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // Disc background: crystal-blue fill with a darker rim, echoing the
  // cyan aether/crystal palette used for crystal-action targeting.
  const center = CANVAS_SIZE / 2;
  const radius = center - 14;
  ctx.fillStyle = "#bfe8ff";
  ctx.strokeStyle = "#1f5d7a";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(center, center, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  paintCooldownGlyph(ctx, center);
  return canvas;
};

/** ⧗ hourglass centred — the universal "recharging / wait" glyph. It is a one-colour text symbol, so it takes the rim's dark blue; left on the disc's fill it vanished into the disc. */
export const paintCooldownGlyph = (ctx: Pick<CanvasRenderingContext2D, "font" | "textAlign" | "textBaseline" | "fillStyle" | "fillText">, center: number): void => {
  ctx.font = `${Math.round(CANVAS_SIZE * 0.6)}px "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "DejaVu Sans", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#1f5d7a";
  ctx.fillText("⧗", center, center + CANVAS_SIZE * 0.02);
};

const drawSiphonBadgeCanvas = (): HTMLCanvasElement | null => {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_SIZE;
  canvas.height = CANVAS_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const center = CANVAS_SIZE / 2;
  ctx.fillStyle = "#5a0f1c";
  ctx.strokeStyle = "#ff6d73";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(center, center, center - 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Inward spiral — "draining toward this tower".
  ctx.strokeStyle = "#46f0d2";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let step = 0; step <= 60; step += 1) {
    const t = step / 60;
    const angle = t * Math.PI * 4;
    const r = (center - 34) * (1 - t * 0.85);
    const px = center + Math.cos(angle) * r;
    const py = center + Math.sin(angle) * r;
    if (step === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  return canvas;
};

export type ObservatoryCooldownBadgeOverlay = {
  readonly group: Group;
  readonly clear: () => void;
  readonly addInstance: (centerX: number, centerZ: number, surfaceY: number) => void;
  /** Siphon-mode lock badge (any owner's tower with `observatory.siphon`). */
  readonly addSiphonModeInstance: (centerX: number, centerZ: number, surfaceY: number) => void;
  readonly siphonDrain: Pick<SiphonDrainOverlay, "addDrainedTile">;
  readonly commit: () => void;
  readonly tick: (nowMs: number) => void;
  readonly dispose: () => void;
};

type BadgeLayer = {
  readonly clear: () => void;
  readonly addInstance: (centerX: number, centerZ: number, surfaceY: number) => void;
  readonly commit: () => void;
  readonly tick: (bobPhase: number) => void;
  readonly dispose: () => void;
};

const createBadgeLayer = (group: Group, name: string, canvas: HTMLCanvasElement | null, maxTiles: number): BadgeLayer => {
  const texture = canvas ? new CanvasTexture(canvas) : null;
  if (texture) {
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
  }

  const planeGeometry = new PlaneGeometry(BADGE_SIZE, BADGE_SIZE);
  const material = new MeshBasicMaterial({ toneMapped: false,
    map: texture,
    transparent: true,
    side: DoubleSide,
    depthWrite: false
  });

  const mesh = new InstancedMesh(planeGeometry, material, maxTiles);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.count = 0;
  // 27, not 7: must clear the road overlay's renderOrder (25, see
  // client-map-3d-road-overlay.ts) — both are transparent, and this badge
  // sitting below the road in draw order got painted over by it wherever a
  // road passes under a floating badge (see client-map-3d-unfed-badge-overlay.ts
  // for the same fix). Stays below the transient selection/waypoint marker
  // band (28+).
  mesh.renderOrder = 27;
  group.add(mesh);

  const xs = new Float32Array(maxTiles);
  const ys = new Float32Array(maxTiles);
  const zs = new Float32Array(maxTiles);

  const tempMatrix = new Matrix4();
  const tempPos = new Vector3();
  const tempQuat = new Quaternion();
  const tempEuler = new Euler();
  const unitScale = new Vector3(1, 1, 1);
  let count = 0;
  let lastBobPhase = 0;

  const applyMatrix = (
    idx: number,
    centerX: number,
    surfaceY: number,
    centerZ: number,
    bobPhase: number
  ): void => {
    const phase = bobPhase + idx * PHASE_PER_INSTANCE;
    const bob = Math.sin(phase) * BOB_AMPLITUDE;
    tempPos.set(centerX, surfaceY + FLOAT_BASE + bob, centerZ);
    tempEuler.set(PLANE_TILT_X, 0, 0, "XYZ");
    tempQuat.setFromEuler(tempEuler);
    tempMatrix.compose(tempPos, tempQuat, unitScale);
    mesh.setMatrixAt(idx, tempMatrix);
  };

  const clear = (): void => {
    count = 0;
  };

  const addInstance = (centerX: number, centerZ: number, surfaceY: number): void => {
    if (count >= maxTiles) return;
    xs[count] = centerX;
    ys[count] = surfaceY;
    zs[count] = centerZ;
    applyMatrix(count, centerX, surfaceY, centerZ, lastBobPhase);
    count += 1;
  };

  const commit = (): void => {
    mesh.count = count;
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
    mesh.instanceMatrix.needsUpdate = true;
  };

  const tick = (bobPhase: number): void => {
    lastBobPhase = bobPhase;
    if (count === 0) return;
    for (let i = 0; i < count; i += 1) {
      applyMatrix(i, xs[i]!, ys[i]!, zs[i]!, lastBobPhase);
    }
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
    mesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = (): void => {
    planeGeometry.dispose();
    material.dispose();
    texture?.dispose();
  };

  return { clear, addInstance, commit, tick, dispose };
};

export const createObservatoryCooldownBadgeOverlay = (
  scene: Scene,
  maxTiles: number,
  ground: SiphonDrainGround = { cornerYAt: () => 0 }
): ObservatoryCooldownBadgeOverlay => {
  const group = new Group();
  group.name = "observatory-cooldown-badge-overlay";
  scene.add(group);

  const cooldown = createBadgeLayer(group, "observatory-cooldown-badge", drawBadgeCanvas(), maxTiles);
  const siphonMode = createBadgeLayer(group, "observatory-siphon-mode-badge", drawSiphonBadgeCanvas(), maxTiles);
  const siphonDrain = createSiphonDrainOverlay(group, ground);
  const layers = [cooldown, siphonMode];

  const tick = (nowMs: number): void => {
    const bobPhase = ((nowMs % BOB_PERIOD_MS) / BOB_PERIOD_MS) * Math.PI * 2;
    for (const layer of layers) layer.tick(bobPhase);
    siphonDrain.tick(nowMs);
  };

  const dispose = (): void => {
    scene.remove(group);
    for (const layer of layers) layer.dispose();
    siphonDrain.dispose();
  };

  return {
    group,
    clear: () => { for (const layer of layers) layer.clear(); siphonDrain.clear(); },
    addInstance: cooldown.addInstance,
    addSiphonModeInstance: siphonMode.addInstance,
    siphonDrain,
    commit: () => { for (const layer of layers) layer.commit(); siphonDrain.commit(); },
    tick,
    dispose
  };
};
