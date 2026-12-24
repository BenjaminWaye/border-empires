// @vitest-environment happy-dom
import { cosmeticProduct, type CosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { catalogueHtml } from "./client-cosmetic-shop-catalogue.js";
import { productDetailHtml } from "./client-cosmetic-shop-detail.js";
import { isShopLivePreview } from "./client-cosmetic-shop-html.js";
import { productStatus, shopPriceCents } from "./client-cosmetic-shop-panel.js";

const set = cosmeticProduct("set-void-legion") as CosmeticProduct;
const options = { color: "#4fb3ff", houseName: "House Vell" };

const hero = (ownedCosmetics: string[]): HTMLElement => {
  const el = document.createElement("div");
  el.innerHTML = catalogueHtml([{ product: set, status: "buyable", context: { ownedCosmetics } }], "#4fb3ff", true);
  return el.querySelector<HTMLElement>(".shop-hero-card") as HTMLElement;
};

describe("Void Legion set in the Court", () => {
  it("features the set as the shelves' hero, with its picture, its three pieces and its price", () => {
    const el = hero([]);
    expect(el.querySelector(".shop-hero-title")?.textContent).toBe("The Void Legion");
    expect(el.querySelector<HTMLImageElement>(".shop-art img")?.getAttribute("src")).toBe("/shop/set-void-legion.webp");
    expect(Array.from(el.querySelectorAll(".shop-pieces li")).map((li) => li.textContent?.trim())).toEqual(["Void Legion standard", "Void plate ancillaries", "Void Legion buildings"]);
    expect(el.querySelectorAll(".shop-pieces img")).toHaveLength(3);
    expect(el.querySelector(".shop-pill")?.textContent).toBe("USD 7.99");
    expect(el.querySelector<HTMLElement>("[data-shop-open]")?.dataset.shopOpen).toBe("set-void-legion");
    // A shelf never buys: only the product's page does.
    expect(el.querySelector("[data-shop-buy], [data-shop-claim]")).toBeNull();
  });

  it("ticks the pieces already owned and offers to complete the set at the reduced price", () => {
    const el = hero(["ancillaries-void-plate"]);
    expect(el.querySelector(".shop-pieces li.is-owned")?.textContent).toContain("Void plate ancillaries");
    expect(el.querySelector(".shop-pill")?.textContent).toBe("USD 7.99 USD 7.00");
    expect(el.querySelector(".shop-cta")?.textContent).toBe("Complete the set");
  });

  it("sells the set on its page with its live diorama over the still, and lists the three pieces", () => {
    const page = productDetailHtml(set, "buyable", options);
    expect(page).toContain(`data-shop-live="set-diorama"`);
    expect(page).toContain(`data-shop-live="set-flags"`);
    expect(page).toContain("Pay USD 7.99");
    expect(page).toContain("Each piece can also turn up when you open a waystation");
    expect(isShopLivePreview("set-diorama")).toBe(true);
  });

  it("counts the set as owned once every piece is owned, however they were found", () => {
    expect(productStatus(set, [], ["flag-void-legion", "ancillaries-void-plate"], true)).toBe("buyable");
    expect(productStatus(set, [], ["flag-void-legion", "ancillaries-void-plate", "buildings-void-legion"], true)).toBe("owned");
    expect(productDetailHtml(set, "owned", options)).toContain("Choose which pieces your House shows");
  });

  it("charges a partly owned set only for its missing pieces", () => {
    expect(shopPriceCents(set, [])).toBe(799);
    expect(shopPriceCents(set, ["ancillaries-void-plate"])).toBe(700);
    expect(shopPriceCents(set, ["flag-void-legion", "ancillaries-void-plate"])).toBe(400);
    const page = productDetailHtml(set, "buyable", { ...options, ownedCosmetics: ["flag-void-legion", "buildings-void-legion"] });
    expect(page).toContain("Pay USD 0.99");
    expect(page).toContain("You already have 2 of its 3 pieces");
    expect(page).toContain("<s>USD 7.99</s>");
    expect(page.match(/✓ Owned/g)).toHaveLength(2);
  });

  it("keeps the full price when no piece is owned", () => {
    const page = productDetailHtml(set, "buyable", { ...options, ownedCosmetics: ["crest-nova"] });
    expect(page).toContain("Pay USD 7.99");
    expect(page).not.toContain("shop-set-note");
  });
});
