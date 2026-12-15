import { describe, expect, it } from "vitest";

import {
  COSMETIC_CATALOG,
  COSMETIC_PRODUCTS,
  CREST_COSMETIC_IDS,
  FREE_COSMETIC_IDS,
  FREE_CREST_COSMETIC_IDS,
  PAID_CREST_COSMETIC_IDS,
  accountTitleFor,
  cosmeticBelongsToSlot,
  isCrestCosmeticId,
  isFreeCosmetic,
  ownedWithFreeCosmetics,
  sanitizeCosmeticSelection,
  sellableCosmeticProduct
} from "../index.js";

describe("House crests", () => {
  it("offers a small set of crests in the crest slot", () => {
    expect(CREST_COSMETIC_IDS.length).toBeGreaterThanOrEqual(10);
    expect(CREST_COSMETIC_IDS.length).toBeLessThanOrEqual(24);
    for (const id of CREST_COSMETIC_IDS) expect(cosmeticBelongsToSlot(id, "crest")).toBe(true);
  });

  it("keeps the first twelve free, and only crests are free", () => {
    expect([...FREE_COSMETIC_IDS].sort()).toEqual([...FREE_CREST_COSMETIC_IDS].sort());
    expect(FREE_CREST_COSMETIC_IDS).toEqual(CREST_COSMETIC_IDS.slice(0, 12));
    expect(isFreeCosmetic("crest-anchor")).toBe(true);
    expect(isFreeCosmetic("flag-high-noble")).toBe(false);
    expect(isFreeCosmetic("nope")).toBe(false);
  });

  it("has no crown, which would read as the earned Duke title", () => {
    for (const entry of COSMETIC_CATALOG) if (entry.slot === "crest") expect(`${entry.id} ${entry.label}`).not.toMatch(/crown/i);
  });

  it("adds the free crests to what an account owns, once each", () => {
    const owned = ownedWithFreeCosmetics(["flag-high-noble", "crest-cog"]);
    expect(owned.filter((id) => id === "crest-cog")).toHaveLength(1);
    expect(owned).toContain("flag-high-noble");
    for (const id of FREE_CREST_COSMETIC_IDS) expect(owned).toContain(id);
    for (const id of PAID_CREST_COSMETIC_IDS) expect(owned).not.toContain(id);
  });

  it("sells every paid crest on its own for USD 0.99, granting just that crest", () => {
    expect(PAID_CREST_COSMETIC_IDS.length).toBeGreaterThanOrEqual(8);
    for (const id of PAID_CREST_COSMETIC_IDS) {
      expect(isFreeCosmetic(id)).toBe(false);
      const product = sellableCosmeticProduct(id);
      expect(product?.priceUsdCents).toBe(99);
      expect(product?.grants).toEqual([id]);
      expect(product?.title).toBeUndefined();
      expect(id.length).toBeLessThanOrEqual(24);
    }
    // No free crest is ever sold.
    for (const product of COSMETIC_PRODUCTS) for (const id of product.grants) expect(isFreeCosmetic(id)).toBe(false);
  });

  it("does not make a crest buyer a Count", () => {
    expect(accountTitleFor(PAID_CREST_COSMETIC_IDS)).toBeUndefined();
  });

  it("does not let free crests grant a title", () => {
    expect(accountTitleFor(FREE_COSMETIC_IDS)).toBeUndefined();
  });

  it("keeps a crest in a selection and drops one in the wrong slot", () => {
    expect(sanitizeCosmeticSelection({ crest: "crest-kraken" })).toEqual({ crest: "crest-kraken" });
    expect(sanitizeCosmeticSelection({ musterFlag: "crest-kraken", crest: "flag-high-noble" })).toEqual({});
    expect(isCrestCosmeticId("crest-stag")).toBe(true);
    expect(isCrestCosmeticId("flag-high-noble")).toBe(false);
  });
});
