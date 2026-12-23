import { cosmeticProduct, type CosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { isShopLivePreview } from "./client-cosmetic-shop-html.js";
import { productCardHtml, productConfirmHtml, productStatus } from "./client-cosmetic-shop-panel.js";

const set = cosmeticProduct("set-void-legion") as CosmeticProduct;

describe("Void Legion set in the Court", () => {
  it("pitches the set in its own colours with both live pictures, one button and the price", () => {
    const pitch = productCardHtml(set, "buyable", "House Vell");
    expect(pitch).toContain(`class="shop-product shop-set"`);
    expect(pitch).toContain("The Void Legion");
    expect(pitch).toContain(`data-shop-live="set-diorama"`);
    expect(pitch).toContain(`data-shop-live="set-flags"`);
    expect(pitch).toContain("Found in waystations");
    expect(pitch).toContain(`data-shop-claim="set-void-legion"`);
    expect(pitch).toContain("Raise the Void Legion · USD 7.99");
    // No title, so no roster; no still pictures to fall back on, so no broken images.
    expect(pitch).not.toContain("shop-roster");
    expect(pitch).not.toContain("<img");
    expect(isShopLivePreview("set-diorama")).toBe(true);
  });

  it("lists the three pieces on the confirm step", () => {
    const confirm = productConfirmHtml(set);
    expect(confirm).toContain("Void Legion standard · Void plate ancillaries · Void Legion buildings");
    expect(confirm).toContain("Pay USD 7.99");
  });

  it("counts the set as owned once every piece is owned, however they were found", () => {
    expect(productStatus(set, [], ["flag-void-legion", "ancillaries-void-plate"], true)).toBe("buyable");
    expect(productStatus(set, [], ["flag-void-legion", "ancillaries-void-plate", "buildings-void-legion"], true)).toBe("owned");
    expect(productCardHtml(set, "owned")).toContain("The Void Legion is yours");
  });
});
