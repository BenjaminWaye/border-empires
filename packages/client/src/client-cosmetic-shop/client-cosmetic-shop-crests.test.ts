// @vitest-environment happy-dom
import { COSMETIC_PRODUCTS, PAID_CREST_PRODUCTS, cosmeticProduct, type CosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { catalogueHtml, type ShelfEntry } from "./client-cosmetic-shop-catalogue.js";
import { isCrestProduct } from "./client-cosmetic-shop-crests.js";
import { productDetailHtml } from "./client-cosmetic-shop-detail.js";
import type { ProductStatus } from "./client-cosmetic-shop-html.js";

// Paid House crests, USD 0.99 each (owner request 2026-12-15): two shelves in
// the Court, each crest as an insignia in the buyer's House colour.

const shelves = (status: (id: string) => ProductStatus, color = "#2f6fd6"): HTMLElement => {
  const entries: ShelfEntry[] = PAID_CREST_PRODUCTS.map((product) => ({ product, status: status(product.id), context: {} }));
  const el = document.createElement("div");
  el.innerHTML = catalogueHtml(entries, color, true);
  return el;
};

describe("the Court's crest shelves", () => {
  it("treats only the single-crest products as crests, never the Count bundle", () => {
    expect(COSMETIC_PRODUCTS.filter(isCrestProduct).map((product) => product.id)).toEqual(PAID_CREST_PRODUCTS.map((product) => product.id));
    expect(isCrestProduct(cosmeticProduct("title-count") as CosmeticProduct)).toBe(false);
  });

  it("draws every paid crest in the House colour with its price, and marks the owned ones", () => {
    const el = shelves((id) => (id === "crest-dragon" ? "owned" : "buyable"));
    const cards = Array.from(el.querySelectorAll<HTMLElement>(".shop-card"));
    expect(cards.map((card) => card.dataset.shopOpen)).toEqual(PAID_CREST_PRODUCTS.map((p) => p.id));
    expect(el.querySelectorAll(".shop-card .shop-art-crest > svg.house-insignia")).toHaveLength(PAID_CREST_PRODUCTS.length);
    expect(el.querySelector('.shop-art-crest path[fill="#2f6fd6"]')).not.toBeNull();
    expect(cards[0]?.textContent).toContain("USD 0.99");
    const owned = el.querySelector(".shop-card.is-owned");
    expect(owned?.textContent).toContain("Dragon");
    expect(owned?.textContent).toContain("Owned");
    expect(owned?.textContent).not.toContain("USD");
  });

  // Owner decision 2026-12-21: the six aether-age crests are sold and found in
  // waystations; since 2026-12-22 they carry the dashed keyline of a find.
  it("shelves the Prism series apart from the waystation crests", () => {
    const el = shelves(() => "buyable");
    const prism = el.querySelector<HTMLElement>('[data-shop-crests="prism"]');
    const waystation = el.querySelector<HTMLElement>('[data-shop-crests="waystation"]');
    expect(prism?.querySelector("h3")?.textContent).toBe("Prism series");
    expect(prism?.querySelectorAll("svg.house-insignia.is-prism")).toHaveLength(8);
    expect(prism?.textContent).not.toMatch(/gold relic|gilded/i);
    expect(waystation?.querySelector("h3")?.textContent).toBe("Waystation crests");
    expect(waystation?.textContent).toContain("Sometimes found when you open a waystation. USD 0.99 each.");
    expect(Array.from(waystation?.querySelectorAll<HTMLElement>("[data-shop-open]") ?? []).map((card) => card.dataset.shopOpen))
      .toEqual(["crest-world-engine", "crest-aether-lance", "crest-starship", "crest-comet", "crest-reactor", "crest-nova"]);
    expect(waystation?.querySelectorAll("svg.house-insignia.is-found")).toHaveLength(6);
    expect(waystation?.querySelector(".is-prism")).toBeNull();
  });

  it("leaves out a shelf with nothing on it", () => {
    const el = document.createElement("div");
    el.innerHTML = catalogueHtml([{ product: cosmeticProduct("crest-nova") as CosmeticProduct, status: "owned", context: {} }], "#123456", true);
    expect(el.querySelectorAll("[data-shop-crests]")).toHaveLength(1);
  });

  it("shows a crest large on its page, with its blazon, both consent boxes and the 0.99 price", () => {
    const el = document.createElement("div");
    el.innerHTML = productDetailHtml(cosmeticProduct("crest-starship") as CosmeticProduct, "buyable", { color: "#c0392b", houseName: "Vell" });
    expect(el.querySelector(".shop-detail-art .shop-art-crest svg.house-insignia")).not.toBeNull();
    expect(el.querySelector(".shop-detail-title")?.textContent).toBe("Starship");
    expect(el.textContent).toContain("A starship climbing, engines lit.");
    expect(el.textContent).toContain("Can also turn up when you open a waystation.");
    expect(el.querySelectorAll('input[type="checkbox"]')).toHaveLength(2);
    expect(el.textContent).toContain("Pay USD 0.99");
  });
});
