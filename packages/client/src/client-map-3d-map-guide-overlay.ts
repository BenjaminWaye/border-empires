import { BufferAttribute, BufferGeometry, CircleGeometry, DynamicDrawUsage, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, MeshBasicMaterial, PlaneGeometry, RingGeometry, Scene } from "three";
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
import type { ClientState } from "./client-state/client-state.js";

// True-3D map guidance, the counterpart of the 2D client-map-guide-overlays-2d.ts:
// the onboarding guide's ring markers plus a focused House Charge's and a clicked scout find's markers
// (one ring overlay, client-map-3d-onboarding-checklist-highlight.ts), the
// charge's dotted rough circles and link (client-house-charges-search-guide.ts)
// and its area: a gold outline plus one small marker per tile (a Three Metropolises
// landmass keeps a flat gold wash), at each tile's real scene position
// (client-house-charges/client-house-charges-map.ts decides what).

/** Dots per guide mesh: a few rough circles of ~75 dots, or one wide landmass circle, plus slack. */
const MAX_GUIDE_DOTS = 1_024;
const TINT_SIZE = 0.94;

const createTintMesh = (geometry: BufferGeometry, material: MeshBasicMaterial, name: string, renderOrder: number = RENDER_ORDER.houseChargeAreaTint): InstancedMesh => {
  const mesh = new InstancedMesh(geometry, material, MAX_TINT_TILES);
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
const createDotMesh = (radius: number, color: string, name: string): InstancedMesh => {
  const geometry = new CircleGeometry(radius, 10);
  geometry.rotateX(-Math.PI * 0.5);
  const mesh = new InstancedMesh(geometry, new MeshBasicMaterial({ toneMapped: false, color, transparent: true, opacity: 0.92, depthWrite: false, depthTest: false }), MAX_GUIDE_DOTS);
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
export type MapGuideState = Pick<ClientState, "onboardingHighlightTiles" | "houseCharges" | "houseChargeFocusId" | "tiles" | "me"> & Partial<Pick<ClientState, "scoutFindingHighlight" | "garrisonMany" | "tilesRevision">>;

export type MapGuideOverlay = {
  readonly sync: (state: MapGuideState, toScene: (x: number, y: number) => MapGuideScenePoint, nowMs: number) => void;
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
  // A Three Metropolises landmass: the 2D CHARGE_TINT_PLAIN gold wash, no hatching.
  const plainMaterial = new MeshBasicMaterial({ toneMapped: false, color: "#f0cf82", transparent: true, opacity: 0.28, depthWrite: false });
  const plain = createTintMesh(geometry, plainMaterial, "house-charge-area-plain");
  // Gold outline around the shaded area, the 2D overlay's CHARGE_OUTLINE.
  // One preallocated buffer (every shaded tile's four sides at most), refilled in place each frame:
  // replacing the attribute per frame would leave a GPU buffer behind every time.
  const outlinePositions = new BufferAttribute(new Float32Array(MAX_TINT_TILES * 4 * 6), 3);
  outlinePositions.setUsage(DynamicDrawUsage);
  const outlineGeometry = new BufferGeometry();
  outlineGeometry.setAttribute("position", outlinePositions);
  outlineGeometry.setDrawRange(0, 0);
  // Drawn over the terrain like the markers, so the area's edge never breaks up over hills.
  const outlineMaterial = new LineBasicMaterial({ color: "#f0cf82", transparent: true, opacity: 0.95, depthWrite: false, depthTest: false });
  const outline = new LineSegments(outlineGeometry, outlineMaterial);
  outline.name = "house-charge-area-outline";
  outline.frustumCulled = false;
  outline.renderOrder = RENDER_ORDER.houseChargeAreaOutline;
  const ringDots = createDotMesh(CHARGE_RING_DOT_RADIUS, "#f0cf82", "house-charge-search-ring");
  const linkDots = createDotMesh(CHARGE_LINK_DOT_RADIUS, "#fff4d6", "house-charge-search-link");
  scene.add(shadow, garrisoned, open, unowned, plain, outline, ringDots, linkDots);
  const meshByStyle: Record<ChargeTintStyle, InstancedMesh> = { plain, garrisoned, ownOpen: open, unowned };
  const matrix = new Matrix4();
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
    sync: (state, toScene, nowMs) => {
      const guide = houseChargeSearchGuide(state, WORLD_WIDTH, WORLD_HEIGHT);
      placeDots(ringDots, guide.ringDots, toScene);
      placeDots(linkDots, guide.linkDots, toScene);
      const ringTiles = mapGuideRingTiles(state, Date.now());
      rings.sync(ringTiles.map((tile) => toScene(tile.x, tile.y)), nowMs);
      const counts: Record<ChargeTintStyle, number> = { garrisoned: 0, ownOpen: 0, unowned: 0, plain: 0 };
      let shadows = 0;
      const tintTiles = houseChargeTintTiles(state);
      const positions = outlinePositions.array as Float32Array;
      let written = 0;
      for (const edge of houseChargeAreaEdges(tintTiles, WORLD_WIDTH, WORLD_HEIGHT)) {
        if (written + 6 > positions.length) break;
        const point = toScene(edge.x, edge.y);
        const lift = point.surfaceY + 0.01;
        const [x1, z1, x2, z2] = edge.side === "N" ? [-0.5, -0.5, 0.5, -0.5] : edge.side === "S" ? [-0.5, 0.5, 0.5, 0.5] : edge.side === "E" ? [0.5, -0.5, 0.5, 0.5] : [-0.5, -0.5, -0.5, 0.5];
        positions[written] = point.sceneX + x1;
        positions[written + 1] = lift;
        positions[written + 2] = point.sceneZ + z1;
        positions[written + 3] = point.sceneX + x2;
        positions[written + 4] = lift;
        positions[written + 5] = point.sceneZ + z2;
        written += 6;
      }
      outlineGeometry.setDrawRange(0, written / 3);
      if (written > 0) outlinePositions.needsUpdate = true;
      outline.visible = written > 0;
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
      scene.remove(shadow, garrisoned, open, unowned, plain, outline, ringDots, linkDots);
      disposeDotMesh(ringDots);
      disposeDotMesh(linkDots);
      for (const disposable of [geometry, shadowGeometry, garrisonedGeometry, openGeometry, unownedGeometry, outlineGeometry]) disposable.dispose();
      for (const material of [outlineMaterial, shadowMaterial, garrisonedMaterial, openMaterial, unownedMaterial, plainMaterial]) material.dispose();
    }
  };
};
