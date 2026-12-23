// The shop's live picture of the gilded standard: a plain muster banner and
// the High-noble standard side by side, in the buyer's own House colour,
// waving as they do on the map; for the aether-age looks, the two waystation
// standards (client-cosmetic-shop-looks.ts). It is the map's own muster overlay
// (client-map-3d-muster-overlay.ts), so the page shows exactly what rivals see.
import type { MusterFlagDesign } from "../client-cosmetics/client-cosmetics.js";
import { createMusterOverlay } from "../client-map-3d-muster-overlay.js";
import { normalizeColorForThree } from "../client-three-color/client-three-color.js";
import { mountShopStage, type ShopStage } from "./client-cosmetic-shop-stage.js";

// Scene units: a flag's plinth is 0.27 across and its banner tops out near 1.3.
const GAP = 0.75;

/** Draws the two flags into `slot`, the element holding the still picture. */
export const mountFlagPreview = (
  slot: HTMLElement,
  houseColor: string,
  designs: readonly [MusterFlagDesign, MusterFlagDesign] = ["default", "flag-high-noble"]
): ShopStage =>
  mountShopStage(slot, async (scene, envMap, camera) => {
    const overlay = createMusterOverlay(scene, envMap);
    const color = normalizeColorForThree(houseColor, "#4fb3ff");
    overlay.addMuster(-GAP / 2, 0, 0, 0, color, false, 3, 7, 0, designs[0]);
    overlay.addMuster(GAP / 2, 0, 0, 0, color, false, 5, 7, 0, designs[1]);
    overlay.commit();
    camera.position.set(0, 0.85, 3.15);
    camera.lookAt(0, 0.58, 0);
    return {
      tick: (_dt, nowMs) => overlay.tick(nowMs),
      dispose: () => overlay.dispose()
    };
  });
