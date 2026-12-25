import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { COSMETIC_PRODUCTS, type CosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { catalogueHtml } from "./client-cosmetic-shop-catalogue.js";
import { productDetailHtml } from "./client-cosmetic-shop-detail.js";
import { allShopStills, productPicture } from "./client-cosmetic-shop-previews.js";

// Regression (playtest 2026-12-23, "there are images missing"): the Void
// Legion set's two pictures and the aether-age looks' pictures had no still,
// so wherever WebGL was missing, slow or out of contexts they stayed empty
// frames; a look with no picture at all (the withdrawn Chrome vanguard) showed
// a bare tile. Every product now has a picture, and every frame holds one.

const PUBLIC = fileURLToPath(new URL("../../public", import.meta.url));
const products = COSMETIC_PRODUCTS as readonly CosmeticProduct[];

/** Every picture frame in a page, with what it holds. */
const frames = (html: string): string[] => html.match(/<figure[\s\S]*?<\/figure>/g) ?? [];

describe("the Court's pictures", () => {
  it("has a picture for every product it sells", () => {
    expect(products.filter((product) => productPicture(product) === undefined).map((product) => product.id)).toEqual([]);
  });

  it("ships every still it shows", () => {
    const missing = allShopStills().filter((src) => !existsSync(`${PUBLIC}${src}`));
    expect(missing).toEqual([]);
    expect(allShopStills().length).toBeGreaterThanOrEqual(9);
  });

  it("never draws an empty frame, on the shelves or on any product's page", () => {
    const entries = products.map((product) => ({ product, status: "buyable" as const, context: {} }));
    const pages = [catalogueHtml(entries, "#d23c3c", true), ...products.map((product) => productDetailHtml(product, "buyable", { color: "#d23c3c", houseName: "Vell" }))];
    for (const html of pages) {
      expect(html.match(/data-shop-live=/g)?.length ?? 0).toBe(frames(html).filter((frame) => frame.includes("data-shop-live=")).length);
      for (const frame of frames(html)) expect(frame, frame.slice(0, 120)).toMatch(/<img [^>]*src="\/shop\/[^"]+\.webp"|<svg /);
    }
  });

  it("gives every card on the shelves a picture, and runs no live 3D picture there", () => {
    const html = catalogueHtml(products.map((product) => ({ product, status: "buyable" as const, context: {} })), "#d23c3c", true);
    const cards = html.split(/(?=<button class="shop-card|<section class="shop-(?:hero|title)-card)/).slice(1);
    expect(cards).toHaveLength(products.length);
    for (const card of cards) expect(frames(card)).toHaveLength(1);
    expect(html).not.toContain("data-shop-live");
  });
});
