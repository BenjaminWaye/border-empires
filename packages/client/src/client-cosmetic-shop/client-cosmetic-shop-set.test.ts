import { cosmeticProduct, type CosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { isShopLivePreview } from "./client-cosmetic-shop-html.js";
import { productCardHtml, productConfirmHtml, productStatus, shopPriceCents } from "./client-cosmetic-shop-panel.js";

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

  it("shows a partly owned set at the price of its missing pieces, as Complete the set", () => {
    expect(shopPriceCents(set, [])).toBe(799);
    expect(shopPriceCents(set, ["ancillaries-void-plate"])).toBe(700);
    expect(shopPriceCents(set, ["flag-void-legion", "ancillaries-void-plate"])).toBe(400);
    const pitch = productCardHtml(set, "buyable", "House Vell", { ownedCosmetics: ["flag-void-legion"] });
    expect(pitch).toContain("Complete the set · USD 4.99");
    expect(pitch).toContain("You already have 1 of its 3 pieces");
    expect(pitch).not.toContain("USD 7.99");
    const confirm = productConfirmHtml(set, "#4fb3ff", ["flag-void-legion", "buildings-void-legion"]);
    expect(confirm).toContain("Pay USD 0.99");
    expect(confirm).toContain("You already have 2 of its 3 pieces");
    // Still lists every piece: buying the set grants them all.
    expect(confirm).toContain("Void Legion standard · Void plate ancillaries · Void Legion buildings");
  });

  it("keeps the full price and the set's own call to action when no piece is owned", () => {
    const pitch = productCardHtml(set, "buyable", "House Vell", { ownedCosmetics: ["crest-nova"] });
    expect(pitch).toContain("Raise the Void Legion · USD 7.99");
    expect(pitch).not.toContain("Complete the set");
    expect(pitch).not.toContain("shop-set-note");
  });

  it("continues an open checkout at the amount that checkout charges", () => {
    const pitch = productCardHtml(set, "awaiting_payment", "House Vell", { ownedCosmetics: ["flag-void-legion"], checkoutAmountCents: 499 });
    expect(pitch).toContain("Continue payment · USD 4.99");
  });
});
