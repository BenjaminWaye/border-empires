import { describe, expect, it } from "vitest";

import {
  COSMETIC_PRODUCTS,
  WAYSTATION_DROP_COSMETIC_IDS,
  accountTitleFor,
  cosmeticDefinition,
  cosmeticOrderAmountCents,
  cosmeticProduct,
  sanitizeCosmeticSelection
} from "./cosmetics.js";
import { VOID_LEGION_SET_PRICE_USD_CENTS } from "./set-cosmetics.js";

describe("Void Legion set", () => {
  const set = cosmeticProduct("set-void-legion");

  it("sells the standard, the Void plate ancillaries and the buildings together for USD 7.99, with no title", () => {
    expect(VOID_LEGION_SET_PRICE_USD_CENTS).toBe(799);
    expect(set).toEqual({
      id: "set-void-legion",
      name: "Void Legion set",
      priceUsdCents: 799,
      grants: ["flag-void-legion", "ancillaries-void-plate", "buildings-void-legion"],
      pieceSharesUsdCents: { "flag-void-legion": 300, "ancillaries-void-plate": 99, "buildings-void-legion": 400 }
    });
    expect(set?.grants.map((id) => cosmeticDefinition(id)?.slot)).toEqual(["musterFlag", "ancillaries", "buildings"]);
    expect(accountTitleFor(set?.grants ?? [])).toBeUndefined();
  });

  it("does not sell its new pieces one by one", () => {
    for (const id of ["flag-void-legion", "buildings-void-legion"]) {
      const sold = COSMETIC_PRODUCTS.filter((product) => (product.grants as readonly string[]).includes(id)).map((product) => product.id);
      expect(sold).toEqual(["set-void-legion"]);
    }
  });

  it("puts every piece in the waystation drop pool, so finding them all owns the set", () => {
    for (const id of set?.grants ?? []) expect(WAYSTATION_DROP_COSMETIC_IDS).toContain(id);
  });

  it("keeps a buildings choice in its own slot only", () => {
    expect(sanitizeCosmeticSelection({ buildings: "buildings-void-legion" })).toEqual({ buildings: "buildings-void-legion" });
    expect(sanitizeCosmeticSelection({ buildings: "flag-void-legion", musterFlag: "buildings-void-legion" })).toEqual({});
  });

  it("gives every set piece a share, and the shares add up to exactly the set price", () => {
    for (const product of COSMETIC_PRODUCTS.filter((entry) => entry.id.startsWith("set-"))) {
      const shares = (product as { pieceSharesUsdCents?: Record<string, number> }).pieceSharesUsdCents ?? {};
      expect(Object.keys(shares).sort()).toEqual([...product.grants].sort());
      expect(Object.values(shares).reduce((sum, cents) => sum + cents, 0)).toBe(product.priceUsdCents);
    }
  });

  it("charges only for the pieces the account is missing, and nothing to sell once it has them all", () => {
    if (!set) throw new Error("no set");
    expect(cosmeticOrderAmountCents(set, [])).toBe(799);
    expect(cosmeticOrderAmountCents(set, ["ancillaries-void-plate"])).toBe(700);
    expect(cosmeticOrderAmountCents(set, ["flag-void-legion", "crest-nova"])).toBe(499);
    expect(cosmeticOrderAmountCents(set, ["flag-void-legion", "buildings-void-legion"])).toBe(99);
    expect(cosmeticOrderAmountCents(set, set.grants)).toBeUndefined();
  });

  it("keeps every other product at its full price until all of it is owned", () => {
    const count = cosmeticProduct("title-count");
    const plate = cosmeticProduct("ancillaries-void-plate");
    if (!count || !plate) throw new Error("missing product");
    expect(cosmeticOrderAmountCents(count, ["flag-high-noble"])).toBe(499);
    expect(cosmeticOrderAmountCents(count, count.grants)).toBeUndefined();
    // Void plate stays on sale alone at its own price.
    expect(cosmeticOrderAmountCents(plate, ["flag-void-legion"])).toBe(99);
    expect(cosmeticOrderAmountCents(plate, ["ancillaries-void-plate"])).toBeUndefined();
  });
});
