import { WAYSTATION_LOOK_PRODUCTS, cosmeticProduct, type CosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { isShopLivePreview, productConfirmHtml } from "./client-cosmetic-shop-html.js";
import { isLookProduct, lookSectionHtml } from "./client-cosmetic-shop-looks.js";

const looks = WAYSTATION_LOOK_PRODUCTS.map((product) => product as CosmeticProduct);

describe("aether-age looks in the shop", () => {
  it("lists both standards and both ancillaries skins with a live picture of each pair and a $0.99 buy tile each", () => {
    const html = lookSectionHtml(looks.map((product) => ({ product, status: "buyable" as const })));
    expect(html).toContain("Aether-age looks");
    expect(html).toContain("Sometimes found when you open a waystation. Or buy one now, $0.99 each.");
    expect(html).toContain(`data-shop-live="look-flags"`);
    expect(html).toContain(`data-shop-live="look-guards"`);
    for (const id of ["flag-aether-circuit", "flag-warp-chevron", "ancillaries-void-plate", "ancillaries-chrome"]) {
      expect(html).toContain(`data-shop-claim="${id}"`);
    }
    expect(html.match(/\$0\.99<\/span>/g)).toHaveLength(4);
    // Never the attribute of the "Choose your looks" button, which closes the shop.
    expect(html).not.toMatch(/data-shop-looks[\s>]/);
  });

  it("shows an owned look as owned, with no buy button", () => {
    const html = lookSectionHtml(looks.map((product) => ({ product, status: product.id === "ancillaries-chrome" ? "owned" as const : "buyable" as const })));
    expect(html).not.toContain(`data-shop-claim="ancillaries-chrome"`);
    expect(html).toContain("Owned");
  });

  it("tells the looks from the other products, and confirms one with its description", () => {
    expect(looks.every(isLookProduct)).toBe(true);
    expect(isLookProduct(cosmeticProduct("title-count") as CosmeticProduct)).toBe(false);
    const confirm = productConfirmHtml(looks[0] as CosmeticProduct);
    expect(confirm).toContain(`data-shop-buy="flag-aether-circuit"`);
    expect(confirm).toContain("Pay USD 0.99");
    expect(confirm).toContain("glowing aether circuitry");
    expect(isShopLivePreview("look-guards")).toBe(true);
    expect(isShopLivePreview("nope")).toBe(false);
  });
});
