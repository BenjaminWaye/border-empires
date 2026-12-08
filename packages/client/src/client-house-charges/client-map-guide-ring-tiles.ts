// The tiles the map guide rings this frame, shared by the 2D canvas
// (client-map-guide-overlays-2d.ts) and true 3D (client-map-3d-map-guide-overlay.ts)
// so both draw the same list in the same order.
//
// A scout find the player just tapped goes first, then a flag's order preview
// (client-muster-order-preview.ts): the 3D ring overlay draws at most 32
// markers and drops the rest, and those are what the player asked to see.

import type { ClientState } from "../client-state/client-state.js";
import { scoutFindingRingTiles } from "../client-scout-drone/client-scout-finding-highlight.js";
import { houseChargeMarkerTiles } from "./client-house-charges-map.js";
import { orderPreviewRingTiles } from "../client-muster-orders/client-muster-order-preview.js";

/** What the order preview reads, optional so every renderer state type can pass through. */
export type OrderRingState = Partial<Pick<ClientState, "orderPreview" | "selected" | "allies" | "activeTruces" | "tilesRevision">>;

export type MapGuideRingState = Pick<ClientState, "onboardingHighlightTiles" | "houseCharges" | "houseChargeFocusId" | "tiles" | "me"> &
  Partial<Pick<ClientState, "scoutFindingHighlight">> & OrderRingState;

export const mapGuideRingTiles = (state: MapGuideRingState, wallNowMs: number): ReadonlyArray<{ x: number; y: number }> => {
  const scout = scoutFindingRingTiles(state, wallNowMs);
  const orders = orderPreviewRingTiles(state, wallNowMs);
  const charges = houseChargeMarkerTiles(state);
  if (scout.length === 0 && orders.length === 0 && charges.length === 0) return state.onboardingHighlightTiles;
  return [...scout, ...orders, ...state.onboardingHighlightTiles, ...charges];
};
