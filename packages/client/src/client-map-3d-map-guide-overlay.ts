import { BufferGeometry, CircleGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, RingGeometry, Scene } from "three";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { MAX_TINT_TILES, chargeTintStyle, houseChargeAreaEdges, houseChargeTintTiles, type ChargeMapPoint, type ChargeTintStyle } from "./client-house-charges/client-house-charges-map.js";
import { houseChargeSearchGuide } from "./client-house-charges/client-house-charges-search-guide.js";
import {
  CHARGE_LINK_DOT_RADIUS,
  CHARGE_MARKER_GARRISONED,
  CHARGE_MARKER_GARRISONED_RADIUS,
  CHARGE_MARKER_OPEN,
  CHARGE_MARKER_OPEN_INNER_RADIUS,
  CHARGE_MARKER_OPEN_OUTER_RADIUS,
  CHARGE_MARKER_SHADOW_RADIUS,
  CHARGE_MARKER_UNOWNED_RADIUS,
  CHARGE_RING_DOT_RADIUS
} from "./client-house-charges/client-map-guide-overlays-2d.js";
import { createOnboardingChecklistHighlightOverlay, type OnboardingChecklistHighlightTile } from "./client-map-3d-onboarding-checklist-highlight.js";
import { RENDER_ORDER } from "./client-map-3d-render-order.js";
import { mapGuideRingTiles } from "./client-house-charges/client-map-guide-ring-tiles.js";
import { ORDER_PATH_DOT_RADIUS, ORDER_TARGET_COLOR, ORDER_TARGET_RADIUS, ORDER_TARGET_SHADOW_RADIUS, orderMarks, type OrderMarksState } from "./client-muster-orders/client-muster-order-marks.js";
import { ORDER_PREVIEW_MAX_TILES } from "./client-muster-orders/client-muster-order-preview.js";
import type { ClientState } from "./client-state/client-state.js";

// True-3D map guidance, the counterpart of the 2D client-map-guide-overlays-2d.ts: a flag's order marks,
// the onboarding guide's ring markers plus a focused House Charge's and a clicked scout find's markers
// (one ring overlay, client-map-3d-onboarding-checklist-highlight.ts), the
// charge's dotted rough circles and link (client-house-charges-search-guide.ts)
// and its area: a gold outline plus one small marker per tile (a Three Monumental Cities
// landmass keeps a flat gold wash), at each tile's real scene position
// (client-house-charges/client-house-charges-map.ts decides what).

/** Dots per guide mesh: a few rough circles of ~75 dots, or one wide landmass circle, plus slack. */
const MAX_GUIDE_DOTS = 1_024;
const TINT_SIZE = 0.94;
const CORNER_TILES: ReadonlyArray<readonly [number, number]> = [[-1, -1], [0, -1], [-1, 0], [0, 0]];
const wrap = (value: number, size: number): number => ((value % size) + size) % size;
/** Width of the area outline band, in tiles: the 2D outline's share (size * 0.12), so it still shows when zoomed out to fit an area. */
const OUTLINE_WIDTH = 0.12;

const createTintMesh = (geometry: BufferGeometry, material: MeshBasicMaterial, name: string, renderOrder: number = RENDER_ORDER.houseChargeAreaTint, capacity = MAX_TINT_TILES): InstancedMesh => {
  const mesh = new InstancedMesh(geometry, material, capacity);
  mesh.name = name;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  return mesh;
};

/**
 * A tile-centre marker (CHARGE_MARKER_* in the 2D overlay). Like the guide dots they skip the depth test:
 * a flat square per tile sank into hills and broke up into patches (owner 2026-12-06).
 */
const markerMaterial = (color: string, opacity: number): MeshBasicMaterial =>
  new MeshBasicMaterial({ toneMapped: false, color, transparent: true, opacity, depthWrite: false, depthTest: false });

const flat = <T extends BufferGeometry>(geometry: T): T => {
  geometry.rotateX(-Math.PI * 0.5);
  return geometry;
};

/** Dots sit at fractional positions with the nearest tile's height, so they skip the depth test rather than sink into hills between tiles. */
const createDotMesh = (radius: number, color: string, name: string, opacity = 0.92): InstancedMesh => {
  const geometry = new CircleGeometry(radius, 10);
  geometry.rotateX(-Math.PI * 0.5);
  const mesh = new InstancedMesh(geometry, new MeshBasicMaterial({ toneMapped: false, color, transparent: true, opacity, depthWrite: false, depthTest: false }), MAX_GUIDE_DOTS);
  mesh.name = name;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER.houseChargeGuideDots;
  return mesh;
};

const disposeDotMesh = (mesh: InstancedMesh): void => {
  mesh.geometry.dispose();
  (mesh.material as MeshBasicMaterial).dispose();
};

export type MapGuideScenePoint = OnboardingChecklistHighlightTile;
export type MapGuideState = Pick<ClientState, "onboardingHighlightTiles" | "houseCharges" | "houseChargeFocusId" | "tiles" | "me"> & Partial<Pick<ClientState, "scoutFindingHighlight" | "garrisonMany" | "tilesRevision" | "scoutDronePicking">> & OrderMarksState;

export type MapGuideOverlay = {
  /**
   * `cornerSurfaceY` gives the terrain height at tile corner (x, y) (corner (i, j) is the top-left of tile (i, j); any
   * integer, wrapped by the caller), so the outline lies on the real tile edges. Without it, the mean of the four tiles'
   * `surfaceY` around the corner is used.
   */
  readonly sync: (state: MapGuideState, toScene: (x: number, y: number) => MapGuideScenePoint, nowMs: number, cornerSurfaceY?: (x: number, y: number) => number) => void;
  readonly dispose: () => void;
};

export const createMapGuideOverlay = (scene: Scene): MapGuideOverlay => {
  const rings = createOnboardingChecklistHighlightOverlay(scene);
  const geometry = new PlaneGeometry(TINT_SIZE, TINT_SIZE);
  geometry.rotateX(-Math.PI * 0.5);
  // Four-segment circles and rings are diamonds, matching the 2D markers.
  const shadowGeometry = flat(new CircleGeometry(CHARGE_MARKER_SHADOW_RADIUS, 4));
  const garrisonedGeometry = flat(new CircleGeometry(CHARGE_MARKER_GARRISONED_RADIUS, 4));
  const openGeometry = flat(new RingGeometry(CHARGE_MARKER_OPEN_INNER_RADIUS, CHARGE_MARKER_OPEN_OUTER_RADIUS, 4));
  const unownedGeometry = flat(new CircleGeometry(CHARGE_MARKER_UNOWNED_RADIUS, 10));
  const shadowMaterial = markerMaterial("#120e08", 0.55);
  const garrisonedMaterial = markerMaterial(CHARGE_MARKER_GARRISONED, 1);
  const openMaterial = markerMaterial(CHARGE_MARKER_OPEN, 1);
  const unownedMaterial = markerMaterial("#ffe8aa", 0.6);
  const shadow = createTintMesh(shadowGeometry, shadowMaterial, "house-charge-area-marker-shadow", RENDER_ORDER.houseChargeAreaMarker);
  const garrisoned = createTintMesh(garrisonedGeometry, garrisonedMaterial, "house-charge-area-garrisoned", RENDER_ORDER.houseChargeAreaMarker + 0.01);
  const open = createTintMesh(openGeometry, openMaterial, "house-charge-area-open", RENDER_ORDER.houseChargeAreaMarker + 0.01);
  const unowned = createTintMesh(unownedGeometry, unownedMaterial, "house-charge-area-unowned", RENDER_ORDER.houseChargeAreaMarker + 0.01);
  // A Three Monumental Cities landmass: the 2D CHARGE_TINT_PLAIN gold wash, no hatching.
  const plainMaterial = new MeshBasicMaterial({ toneMapped: false, color: "#f0cf82", transparent: true, opacity: 0.28, depthWrite: false });
  const plain = createTintMesh(geometry, plainMaterial, "house-charge-area-plain");
  // Gold outline around the area, the 2D overlay's CHARGE_OUTLINE: one flat band per outer tile side (WebGL lines are
  // always 1px, too thin to show the area's edge once the tiles inside carry only markers). Skips the depth test like
  // the markers; each band runs a band-width past the side so corners close.
  const outlineGeometry = flat(new PlaneGeometry(1 + OUTLINE_WIDTH, OUTLINE_WIDTH));
  const outlineMaterial = markerMaterial(CHARGE_MARKER_OPEN, 0.9);
  const outlineCapacity = MAX_TINT_TILES * 4;
  const outlineMesh = createTintMesh(outlineGeometry, outlineMaterial, "house-charge-area-outline", RENDER_ORDER.houseChargeAreaOutline, outlineCapacity);
  const ringDots = createDotMesh(CHARGE_RING_DOT_RADIUS, "#f0cf82", "house-charge-search-ring");
  const linkDots = createDotMesh(CHARGE_LINK_DOT_RADIUS, "#fff4d6", "house-charge-search-link");
  // A flag's order targets (client-muster-order-marks.ts): red diamonds on dark ones, and the path from the flag.
  const orderShadowGeometry = flat(new CircleGeometry(ORDER_TARGET_SHADOW_RADIUS, 4));
  const orderTargetGeometry = flat(new CircleGeometry(ORDER_TARGET_RADIUS, 4));
  const orderShadowMaterial = markerMaterial("#120e08", 0.6);
  const orderTargetMaterial = markerMaterial(ORDER_TARGET_COLOR, 1);
  const orderShadow = createTintMesh(orderShadowGeometry, orderShadowMaterial, "order-target-shadow", RENDER_ORDER.houseChargeAreaMarker, ORDER_PREVIEW_MAX_TILES);
  const orderTarget = createTintMesh(orderTargetGeometry, orderTargetMaterial, "order-target", RENDER_ORDER.houseChargeAreaMarker + 0.01, ORDER_PREVIEW_MAX_TILES);
  const orderPath = createDotMesh(ORDER_PATH_DOT_RADIUS, "#ffbeaa", "order-path", 0.9);
  // Under the target diamonds, as in 2D (the path's last dot meets the first target's shadow).
  orderPath.renderOrder = RENDER_ORDER.houseChargeAreaMarker - 0.01;
  scene.add(shadow, garrisoned, open, unowned, plain, outlineMesh, ringDots, linkDots, orderShadow, orderTarget, orderPath);
  const meshByStyle: Record<ChargeTintStyle, InstancedMesh> = { plain, garrisoned, ownOpen: open, unowned };
  const matrix = new Matrix4();
  const rotation = new Matrix4();
  const slope = new Matrix4();
  const stretch = new Matrix4();
  /** A tile corner's height, shared by the bands that meet there. */
  const cornerHeight = (cornerX: number, cornerY: number, toScene: (x: number, y: number) => MapGuideScenePoint, cornerSurfaceY?: (x: number, y: number) => number): number => {
    if (cornerSurfaceY) return cornerSurfaceY(cornerX, cornerY);
    let sum = 0;
    for (const [dx, dy] of CORNER_TILES) sum += toScene(wrap(cornerX + dx, WORLD_WIDTH), wrap(cornerY + dy, WORLD_HEIGHT)).surfaceY;
    return sum / CORNER_TILES.length;
  };
  /** Places dots at fractional tile positions: height from the nearest tile, x/z offset within it. */
  const placeDots = (mesh: InstancedMesh, dots: readonly ChargeMapPoint[], toScene: (x: number, y: number) => MapGuideScenePoint): void => {
    const count = Math.min(dots.length, MAX_GUIDE_DOTS);
    for (let index = 0; index < count; index += 1) {
      const dot = dots[index]!;
      const tileX = Math.round(dot.x);
      const tileY = Math.round(dot.y);
      const point = toScene(((tileX % WORLD_WIDTH) + WORLD_WIDTH) % WORLD_WIDTH, ((tileY % WORLD_HEIGHT) + WORLD_HEIGHT) % WORLD_HEIGHT);
      matrix.makeTranslation(point.sceneX + dot.x - tileX, point.surfaceY + 0.02, point.sceneZ + dot.y - tileY);
      mesh.setMatrixAt(index, matrix);
    }
    mesh.count = count;
    if (count > 0) mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    sync: (state, toScene, nowMs, cornerSurfaceY) => {
      const guide = houseChargeSearchGuide(state, WORLD_WIDTH, WORLD_HEIGHT);
      placeDots(ringDots, guide.ringDots, toScene);
      placeDots(linkDots, guide.linkDots, toScene);
      const marks = orderMarks(state, Date.now());
      placeDots(orderPath, marks.pathDots, toScene);
      const targets = Math.min(marks.targets.length, ORDER_PREVIEW_MAX_TILES);
      for (let index = 0; index < targets; index += 1) {
        const point = toScene(marks.targets[index]!.x, marks.targets[index]!.y);
        matrix.makeTranslation(point.sceneX, point.surfaceY + 0.02, point.sceneZ);
        orderShadow.setMatrixAt(index, matrix);
        orderTarget.setMatrixAt(index, matrix);
      }
      orderShadow.count = targets;
      orderTarget.count = targets;
      if (targets > 0) {
        orderShadow.instanceMatrix.needsUpdate = true;
        orderTarget.instanceMatrix.needsUpdate = true;
      }
      const ringTiles = mapGuideRingTiles(state, Date.now());
      rings.sync(ringTiles.map((tile) => toScene(tile.x, tile.y)), nowMs);
      const counts: Record<ChargeTintStyle, number> = { garrisoned: 0, ownOpen: 0, unowned: 0, plain: 0 };
      let shadows = 0;
      const tintTiles = houseChargeTintTiles(state);
      let edges = 0;
      for (const edge of houseChargeAreaEdges(tintTiles, WORLD_WIDTH, WORLD_HEIGHT)) {
        if (edges >= outlineCapacity) break;
        // Each band runs between two tile corners at the corners' shared height, so neighbouring bands meet on slopes.
        // Corner (i, j) is the top-left of tile (i, j). After the quarter turn, an E/W band's local -x end lies south.
        const vertical = edge.side === "E" || edge.side === "W";
        const cx = edge.side === "E" ? edge.x + 1 : edge.x;
        const cy = edge.side === "S" ? edge.y + 1 : edge.y;
        const [startX, startY, endX, endY] = vertical ? [cx, cy + 1, cx, cy] : [cx, cy, cx + 1, cy];
        const start = cornerHeight(startX, startY, toScene, cornerSurfaceY);
        const end = cornerHeight(endX, endY, toScene, cornerSurfaceY);
        const point = toScene(edge.x, edge.y);
        const offset = edge.side === "N" || edge.side === "W" ? -0.5 : 0.5;
        // Tilt the band's local +x end (east, or north once turned) up by the rise, stretched to keep its length.
        const rise = end - start;
        rotation.makeRotationY(vertical ? Math.PI * 0.5 : 0).multiply(slope.makeRotationZ(Math.atan2(rise, 1))).multiply(stretch.makeScale(Math.hypot(1, rise), 1, 1));
        matrix.makeTranslation(point.sceneX + (vertical ? offset : 0), (start + end) / 2 + 0.02, point.sceneZ + (vertical ? 0 : offset)).multiply(rotation);
        outlineMesh.setMatrixAt(edges, matrix);
        edges += 1;
      }
      outlineMesh.count = edges;
      if (edges > 0) outlineMesh.instanceMatrix.needsUpdate = true;
      outlineMesh.visible = edges > 0;
      for (const tile of tintTiles) {
        const key = chargeTintStyle(tile);
        const mesh = meshByStyle[key];
        if (counts[key] >= MAX_TINT_TILES) continue;
        const point = toScene(tile.x, tile.y);
        matrix.makeTranslation(point.sceneX, point.surfaceY + (key === "plain" ? 0 : 0.02), point.sceneZ);
        mesh.setMatrixAt(counts[key], matrix);
        counts[key] += 1;
        if (key === "garrisoned" || key === "ownOpen") {
          shadow.setMatrixAt(shadows, matrix);
          shadows += 1;
        }
      }
      shadow.count = shadows;
      if (shadows > 0) shadow.instanceMatrix.needsUpdate = true;
      for (const key of Object.keys(meshByStyle) as ChargeTintStyle[]) {
        const mesh = meshByStyle[key];
        const count = counts[key];
        mesh.count = count;
        if (count > 0) mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose: () => {
      rings.dispose();
      scene.remove(shadow, garrisoned, open, unowned, plain, outlineMesh, ringDots, linkDots, orderShadow, orderTarget, orderPath);
      disposeDotMesh(ringDots);
      disposeDotMesh(linkDots);
      disposeDotMesh(orderPath);
      // InstancedMesh.dispose frees each mesh's instance buffers; the outline alone holds 16k matrices.
      for (const mesh of [shadow, garrisoned, open, unowned, plain, outlineMesh, orderShadow, orderTarget]) mesh.dispose();
      for (const disposable of [geometry, shadowGeometry, garrisonedGeometry, openGeometry, unownedGeometry, outlineGeometry, orderShadowGeometry, orderTargetGeometry]) disposable.dispose();
      for (const material of [outlineMaterial, shadowMaterial, garrisonedMaterial, openMaterial, unownedMaterial, plainMaterial, orderShadowMaterial, orderTargetMaterial]) material.dispose();
    }
  };
};
