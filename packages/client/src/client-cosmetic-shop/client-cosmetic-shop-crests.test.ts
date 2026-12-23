// @vitest-environment happy-dom
import { COSMETIC_PRODUCTS, PAID_CREST_PRODUCTS, cosmeticProduct, type CosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { crestConfirmPictureHtml, crestGalleryHtml, crestGallerySection, isCrestProduct } from "./client-cosmetic-shop-crests.js";
import { productConfirmHtml } from "./client-cosmetic-shop-html.js";

// Paid House crests, USD 0.99 each (owner request 2026-12-15): sold from a
// gallery in the Court, each as an insignia in the buyer's House colour.

const host = (html: string): HTMLElement => {
  const el = document.createElement("div");
  el.innerHTML = html;
  return el;
};

describe("the Court's crest gallery", () => {
  it("treats only the single-crest products as crests, never the Count bundle", () => {
    const crests = COSMETIC_PRODUCTS.filter(isCrestProduct).map((product) => product.id);
    expect(crests).toEqual(PAID_CREST_PRODUCTS.map((product) => product.id));
    expect(isCrestProduct(cosmeticProduct("title-count") as CosmeticProduct)).toBe(false);
  });

  it("draws every paid crest in the House colour, buyable for $0.99, and marks the owned ones", () => {
    const entries = PAID_CREST_PRODUCTS.map((product) => ({ product, status: product.id === "crest-dragon" ? ("owned" as const) : ("buyable" as const) }));
    const el = host(crestGalleryHtml(entries, "#2f6fd6"));
    const buyable = Array.from(el.querySelectorAll<HTMLElement>("[data-shop-claim]"));
    expect(buyable.map((b) => b.dataset.shopClaim)).toEqual(PAID_CREST_PRODUCTS.map((p) => p.id).filter((id) => id !== "crest-dragon"));
    expect(buyable[0]?.textContent).toContain("$0.99");
    expect(el.querySelectorAll(".shop-crest .shop-crest-emblem > svg.house-insignia")).toHaveLength(PAID_CREST_PRODUCTS.length);
    expect(el.querySelector('.shop-crest-emblem path[fill="#2f6fd6"]')).not.toBeNull();
    const owned = el.querySelector(".shop-crest.is-owned");
    expect(owned?.textContent).toContain("Dragon");
    expect(owned?.textContent).toContain("Owned");
    expect(owned?.querySelector("[data-shop-claim]")).toBeNull();
  });

  // Owner decision 2026-12-21: the six aether-age crests are sold and found in
  // waystations; since 2026-12-22 they carry the dashed keyline of a find,
  // never the Prism series' foil.
  it("groups the Prism series apart from the waystation crests", () => {
    const entries = PAID_CREST_PRODUCTS.map((product) => ({ product, status: "buyable" as const }));
    const el = host(crestGalleryHtml(entries, "#2f6fd6"));
    const sections = Array.from(el.querySelectorAll<HTMLElement>("[data-shop-crests]"));
    expect(sections).toHaveLength(2);
    const [prism, waystation] = sections;
    expect(prism?.querySelector(".shop-headline")?.textContent).toBe("Prism series");
    expect(prism?.querySelectorAll(".shop-crest")).toHaveLength(8);
    expect(prism?.querySelectorAll(".shop-crest svg.house-insignia.is-prism")).toHaveLength(8);
    expect(prism?.textContent).not.toMatch(/gold relic|gilded/i);
    expect(waystation?.dataset.shopCrests).toBe("waystation");
    expect(waystation?.querySelector(".shop-headline")?.textContent).toBe("Found in waystations");
    expect(waystation?.textContent).toContain("Sometimes found when you open a waystation. Or buy one now, $0.99 each.");
    const plain = Array.from(waystation?.querySelectorAll<HTMLElement>("[data-shop-claim]") ?? []).map((tile) => tile.dataset.shopClaim);
    expect(plain).toEqual(["crest-world-engine", "crest-aether-lance", "crest-starship", "crest-comet", "crest-reactor", "crest-nova"]);
    expect(waystation?.querySelector(".is-prism")).toBeNull();
    expect(waystation?.querySelectorAll("svg.house-insignia.is-found")).toHaveLength(6);
    expect(crestGallerySection(el, "crest-comet")).toBe(waystation);
    expect(crestGallerySection(el, "crest-orrery")).toBe(prism);
    expect(crestGallerySection(el, "title-count")).toBe(prism);
  });

  it("leaves out a group with nothing in it", () => {
    const el = host(crestGalleryHtml([{ product: cosmeticProduct("crest-nova") as CosmeticProduct, status: "owned" }], "#123456"));
    expect(el.querySelectorAll("[data-shop-crests]")).toHaveLength(1);
    expect(el.querySelector(".shop-headline")?.textContent).toBe("Found in waystations");
    expect(el.querySelector(".shop-crest.is-owned")?.getAttribute("data-shop-crest")).toBe("crest-nova");
  });

  it("offers no way to buy while paying or while the shop is shut", () => {
    for (const status of ["delivering", "confirming", "shut"] as const) {
      const el = host(crestGalleryHtml([{ product: PAID_CREST_PRODUCTS[0], status }], "#123456"));
      expect(el.querySelector("[data-shop-claim]")).toBeNull();
    }
    const resume = host(crestGalleryHtml([{ product: PAID_CREST_PRODUCTS[0], status: "awaiting_payment" }], "#123456"));
    expect(resume.querySelector<HTMLElement>("[data-shop-resume]")?.dataset.shopResume).toBe(PAID_CREST_PRODUCTS[0].id);
  });

  it("shows the crest large on the confirm step, with both consent boxes and the 0.99 price", () => {
    const product = PAID_CREST_PRODUCTS[0];
    const el = host(productConfirmHtml(product, "#c0392b"));
    expect(el.querySelector(".shop-crest-emblem.is-large svg")).not.toBeNull();
    expect(el.querySelectorAll('input[type="checkbox"]')).toHaveLength(2);
    expect(el.textContent).toContain("Pay USD 0.99");
    expect(crestConfirmPictureHtml(cosmeticProduct("title-count") as CosmeticProduct, "#000")).toBe("");
    const plain = host(crestConfirmPictureHtml(cosmeticProduct("crest-starship") as CosmeticProduct, "#000"));
    expect(plain.querySelector(".is-prism")).toBeNull();
    expect(plain.querySelector(".shop-crest-motion")?.textContent).toBe("A starship climbing, engines lit.");
  });
});
