import { WORLD_WIDTH, WORLD_HEIGHT } from "@border-empires/shared";
import { collectBattleRenderEntries } from "../client-map-3d-capture-overlays.js";
import { drawBattleMarkers2D } from "../client-battle-overlay/client-battle-overlay-2d.js";
import { isTrue3DRendererActive } from "../client-renderer-mode.js";
import { createAfcMapOverlays } from "../client-afc-upgrades/client-afc-map-overlays.js";
import type { ClientState } from "../client-state/client-state.js";
import { createSalvageReadyToasts } from "../client-salvage-tribute/client-salvage-ready-toasts.js";
import { createTownNameplates } from "../client-town-nameplates/client-town-nameplates.js";
import { townHasPlotsToGarrison } from "../client-town-plot-garrison/client-town-plot-garrison.js";
import { createWaystationReadyToasts } from "../client-waystation-site/client-waystation-ready-toasts.js";
import { createRefineryFieldToasts } from "../client-refineries/refinery-field-toasts.js";
import { createMapTipPins } from "../client-map-tip-pins/client-map-tip-pins.js";
import { createPlotYieldLayer } from "../client-plot-yields/client-plot-yields.js";
import { createActionMarkerLayer } from "../client-action-markers/client-action-marker-layer.js";
import { createCrestMomentLayer } from "../client-crest-moments/client-crest-moment-layer.js";
import { createRelicSitePlates, type RelicSiteActions } from "../client-relic-overlay/relic-site-plates.js";
import { advanceWaystationOpenings } from "../client-waystation-holo-crates/holo-crate-open-fx.js";
import { isMapCoveredByRewardCard } from "../client-waystation-holo-crates/holo-crate-map-covered.js";

type AfcMapOverlays = ReturnType<typeof createAfcMapOverlays>;
type MapOverlayTiles = Parameters<AfcMapOverlays["render"]>[0];
type MapOverlayProjection = Parameters<AfcMapOverlays["render"]>[1];

/** Screen overlays for visible tiles: 2D battle markers, town plates, relic site plates, AFC signals, salvage and refinery toasts, tip pins, action markers, crest moments. */
export function createMapScreenOverlays(canvas: HTMLCanvasElement, state: ClientState, openAfcUpgrades: () => void, relicActions: RelicSiteActions): {
  render: (tiles: MapOverlayTiles, projection: MapOverlayProjection) => void;
} {
  const townNameplates = createTownNameplates(canvas, state, () => townHasPlotsToGarrison(state));
  const afcMapOverlays = createAfcMapOverlays(canvas, state, openAfcUpgrades);
  const salvageToasts = createSalvageReadyToasts(canvas, state);
  const waystationToasts = createWaystationReadyToasts(canvas, state);
  const refineryToasts = createRefineryFieldToasts(canvas, state);
  const tipPins = createMapTipPins(canvas);
  const plotYields = createPlotYieldLayer(canvas, state);
  const relicPlates = createRelicSitePlates(canvas, state, relicActions);
  const actionMarkers = createActionMarkerLayer(canvas);
  const crestMoments = createCrestMomentLayer(canvas, state);
  return {
    render(tiles, projection) {
      // Collected waystations: one clock for both renderers, on screen or not.
      advanceWaystationOpenings(state, Date.now(), isMapCoveredByRewardCard);
      if (!isTrue3DRendererActive()) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const nowMs = performance.now();
          const { skirmishes } = collectBattleRenderEntries(state, (x, y) => `${x},${y}`,
            (id) => state.playerColors.get(id) ?? "#f06a74", () => 0, 0, 0, nowMs);
          // Match the 3D layer's 16 concurrent fights without growing a store.
          const pending = new Map(skirmishes.slice(0, 16).map((entry) => {
            const x = ((Math.round(entry.tgtWorldX - 0.5) % WORLD_WIDTH) + WORLD_WIDTH) % WORLD_WIDTH;
            const y = ((Math.round(entry.tgtWorldZ - 0.5) % WORLD_HEIGHT) + WORLD_HEIGHT) % WORLD_HEIGHT;
            return [`${x},${y}`, entry] as const;
          }));
          drawBattleMarkers2D(ctx, state, tiles, projection, nowMs, pending);
        }
      }
      townNameplates.render(tiles, projection);
      afcMapOverlays.render(tiles, projection);
      salvageToasts.render(tiles, projection);
      refineryToasts.render(tiles, projection);
      waystationToasts.render(tiles, projection);
      // The season lobby renders no tiles and a placeholder projection: no pins then.
      // After the waystation cards: a tile with an Activate card has no pin over it (one layer, both renderers).
      tipPins.render(projection, tiles.length > 0, waystationToasts.cardTiles());
      // What the building being placed would give on each plot (one layer, both renderers).
      plotYields.render(projection, tiles.length > 0);
      relicPlates.render(projection, tiles.length > 0);
      // Confirmed claims, builds and deals: a fading marker on the tile, or an edge arrow toward it (one layer, both renderers).
      actionMarkers.render(projection, tiles.length > 0);
      // A House's gilded crest blazing over ground it just took (one layer, both renderers).
      crestMoments.render(projection, tiles.length > 0);
    }
  };
}
