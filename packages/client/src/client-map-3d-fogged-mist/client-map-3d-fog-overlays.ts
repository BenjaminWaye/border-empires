// The remembered-land overlays drawn under the fogged mist, split out of
// client-map-3d.ts (far past the file-length limit). Fogged tiles get a
// slate wash quad (normal blend at FOGGED_WASH_OPACITY, regardless of
// frontier/settled -- reuses both mesh buckets identically) plus a separate,
// dimmer ownership tint of the last-witnessed owner. Kept as distinct overlay
// instances from the live ownership overlay so the live SETTLED_OPACITY
// (0.85) constant is never touched. The owner tint is an explicit multiply
// blend -- alpha blend read washed-out.
// Where they drape a hill dome that rises out of the mist, they are drawn
// after the dome's own haze, so they take the mist themselves
// (client-map-3d-fogged-mist-haze.ts) -- otherwise the wash paints most of
// the haze back out and every remembered hill breaks the fog as a dark patch
// cut off at the sheet's height.
import { AdditiveBlending, DoubleSide, type Material, Mesh, MeshBasicMaterial, type Scene } from "three";
import { createOwnershipOverlay, HILL_DRAPE_CLEARANCE, type OwnershipOverlay } from "../client-map-3d-ownership-overlay.js";
import { OWNERSHIP_RISE_ABOVE_HEIGHTFIELD } from "../client-map-3d-ownership-shore.js";
import { FOG_OVERLAY_RENDER_ORDERS, FOG_TINT_RENDER_ORDERS } from "../client-map-3d-render-order.js";
import { FOGGED_WASH_OPACITY } from "../client-unexplored-storm/client-unexplored-storm-palette.js";
import type { ShoreFringe } from "../client-map-3d-shore/client-map-3d-shore-sand.js";
import { applyFoggedEdgeClip, applyFoggedEdgeClipToOverlay, type FoggedEdgeUniforms } from "./client-map-3d-fogged-edge-clip.js";
import { createRememberedBorderOverlay } from "./client-map-3d-remembered-border.js";
import { applyFoggedMistHaze, type FoggedMistHazeMode, type FoggedMistHazeUniforms } from "./client-map-3d-fogged-mist-haze.js";

/** How far the fog overlays' hill drapes ride over the dome (rise + drape clearance). */
export const FOG_HILL_OVERLAY_LIFT = OWNERSHIP_RISE_ABOVE_HEIGHTFIELD + HILL_DRAPE_CLEARANCE;

export type FogOverlays = {
  /** Slate wash: remembered land dimmed and desaturated under the fogged mist. */
  readonly fogDarkenOverlay: OwnershipOverlay;
  /** The last-witnessed owner's tint on remembered land. */
  readonly fogOwnershipOverlay: OwnershipOverlay;
  /** The outline of another House's remembered land. */
  readonly rememberedBorderOverlay: OwnershipOverlay;
  /** Carries both out over the beach fringe, evenly (no waterline fade). */
  readonly extendOntoShore: (fringe: ShoreFringe) => void;
};

// Flat buckets lie under the sheet, where the haze's own height gate skips
// them. Gated on the ground under them (each bucket's own lift off it),
// exactly where the sheet stops covering that ground.
const applyFoggedMistHazeToFlatBuckets = (overlay: OwnershipOverlay, uniforms: FoggedMistHazeUniforms, mode: FoggedMistHazeMode): void => {
  for (const mesh of [overlay.settledMesh, overlay.frontierMesh]) applyFoggedMistHaze(mesh.material as Material, uniforms, mode, OWNERSHIP_RISE_ABOVE_HEIGHTFIELD);
};

/**
 * The owner tint's hill drapes stay unhazed and get an additive pass on the
 * same geometry, drawn right after them, that puts the mist back exactly
 * (BLEND_MULTIPLY_MIST in client-map-3d-fogged-mist-haze.ts). Fading the tint
 * to white instead left every remembered hill top above the sheet a shade
 * darker than the tinted ground the sheet covers round it: a patch with a
 * hard outline wherever the dome crosses the sheet. Edge-clipped like the
 * tint, so it eases out with it at the fog's edge.
 */
const addMultiplyHillMistPasses = (scene: Scene, overlay: OwnershipOverlay, edgeUniforms: FoggedEdgeUniforms, hazeUniforms: FoggedMistHazeUniforms): void => {
  for (const tint of [overlay.settledHillMesh, overlay.frontierHillMesh]) {
    // The tint's opacity too: BLEND_MULTIPLY_MIST reads it back as the fragment's alpha.
    const material = new MeshBasicMaterial({ toneMapped: false, vertexColors: true, transparent: true, opacity: (tint.material as Material).opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    applyFoggedEdgeClip(material, edgeUniforms, "multiply");
    applyFoggedMistHaze(material, hazeUniforms, "multiplyMist", FOG_HILL_OVERLAY_LIFT);
    const mist = new Mesh(tint.geometry, material);
    mist.frustumCulled = false;
    // Wash, then tint, then add: D' * S + M * a * (1 - S) (FOG_TINT_RENDER_ORDERS).
    mist.renderOrder = tint.renderOrder + FOG_HILL_MIST_PASS_ORDER_STEP;
    scene.add(mist);
    // Goes with the tint: the overlay owns (and disposes) the shared geometry.
    (tint.material as Material).addEventListener("dispose", () => {
      scene.remove(mist);
      material.dispose();
    });
  }
};

/** How far after its tint bucket each additive hill mist pass draws (under the next render-order slot). */
export const FOG_HILL_MIST_PASS_ORDER_STEP = 0.0025;

export const createFogOverlays = (scene: Scene, maxTiles: number, edgeUniforms: FoggedEdgeUniforms, hazeUniforms: FoggedMistHazeUniforms): FogOverlays => {
  const fogDarkenOverlay = createOwnershipOverlay(scene, maxTiles, { settled: FOGGED_WASH_OPACITY, frontier: FOGGED_WASH_OPACITY }, undefined, { settled: "normal", frontier: "normal" }, FOG_OVERLAY_RENDER_ORDERS);
  const fogOwnershipOverlay = createOwnershipOverlay(scene, maxTiles, { settled: 0.4, frontier: 0.12 }, undefined, { settled: "multiply", frontier: "multiply" }, FOG_TINT_RENDER_ORDERS);
  const rememberedBorderOverlay = createRememberedBorderOverlay(scene, maxTiles);
  // Both end on the fogged mist's organic edge just past the tiles in sight, not on a square tile edge.
  applyFoggedEdgeClipToOverlay(fogDarkenOverlay, edgeUniforms, "alpha");
  applyFoggedEdgeClipToOverlay(fogOwnershipOverlay, edgeUniforms, "multiply");
  applyFoggedMistHazeToFlatBuckets(fogDarkenOverlay, hazeUniforms, "normal");
  for (const mesh of [fogDarkenOverlay.settledHillMesh, fogDarkenOverlay.frontierHillMesh]) applyFoggedMistHaze(mesh.material as Material, hazeUniforms, "normal", FOG_HILL_OVERLAY_LIFT);
  applyFoggedMistHazeToFlatBuckets(fogOwnershipOverlay, hazeUniforms, "multiply");
  addMultiplyHillMistPasses(scene, fogOwnershipOverlay, edgeUniforms, hazeUniforms);
  const extendOntoShore = (fringe: ShoreFringe): void => {
    fogDarkenOverlay.extendOntoShore(fringe);
    fogOwnershipOverlay.extendOntoShore(fringe);
  };
  return { fogDarkenOverlay, fogOwnershipOverlay, rememberedBorderOverlay, extendOntoShore };
};
