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

/** Draws the flags side by side into `slot`, the element holding the still picture (one look's page: one flag). */
export const mountFlagPreview = (
  slot: HTMLElement,
  houseColor: string,
  designs: readonly MusterFlagDesign[] = ["default", "flag-high-noble"]
): ShopStage =>
  mountShopStage(slot, async (scene, envMap, camera) => {
    const overlay = createMusterOverlay(scene, envMap);
    const color = normalizeColorForThree(houseColor, "#4fb3ff");
    designs.forEach((design, i) => overlay.addMuster((i - (designs.length - 1) / 2) * GAP, 0, 0, 0, color, false, 3 + i * 2, 7, 0, design));
    overlay.commit();
    // One flag stands closer, so it fills its frame as a pair does.
    if (designs.length === 1) camera.position.set(0.4, 0.8, 2.75);
    else camera.position.set(0, 0.85, 3.15);
    camera.lookAt(0, designs.length === 1 ? 0.5 : 0.58, 0);
    return {
      tick: (_dt, nowMs) => overlay.tick(nowMs),
      dispose: () => overlay.dispose()
    };
  });
