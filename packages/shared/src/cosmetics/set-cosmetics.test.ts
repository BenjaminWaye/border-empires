import { describe, expect, it } from "vitest";

import {
  COSMETIC_PRODUCTS,
  WAYSTATION_DROP_COSMETIC_IDS,
  accountTitleFor,
  cosmeticDefinition,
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
      grants: ["flag-void-legion", "ancillaries-void-plate", "buildings-void-legion"]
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
});
