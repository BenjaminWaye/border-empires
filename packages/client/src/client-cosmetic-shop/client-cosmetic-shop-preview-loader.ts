// Loads the module behind each live shop picture on first use, so the shop
// pulls in the 3D models only when opened (client-bootstrap-panel-mounts.ts).
import type { ShopLivePreview } from "./client-cosmetic-shop-html.js";
import type { ShopStage } from "./client-cosmetic-shop-stage.js";

export type ShopPreviewMount = (slot: HTMLElement, houseColor: string) => ShopStage;

export const loadShopPreview = (kind: ShopLivePreview): Promise<ShopPreviewMount> => {
  switch (kind) {
    case "guard":
      return import("./client-cosmetic-shop-guard-preview.js").then((m) => (slot, color) => m.mountGuardPreview(slot, color));
    case "flag":
      return import("./client-cosmetic-shop-flag-preview.js").then((m) => (slot, color) => m.mountFlagPreview(slot, color));
    case "look-guards":
      return import("./client-cosmetic-shop-guard-preview.js").then((m) => (slot, color) => m.mountGuardPreview(slot, color, ["voidPlate", "chrome"]));
    case "look-flags":
      return import("./client-cosmetic-shop-flag-preview.js").then(
        (m) => (slot, color) => m.mountFlagPreview(slot, color, ["flag-aether-circuit", "flag-warp-chevron"])
      );
    case "set-diorama":
      return import("./client-cosmetic-shop-set-preview.js").then((m) => (slot, color) => m.mountSetPreview(slot, color));
    case "set-flags":
      return import("./client-cosmetic-shop-flag-preview.js").then((m) => (slot, color) => m.mountFlagPreview(slot, color, ["default", "flag-void-legion"]));
  }
};
