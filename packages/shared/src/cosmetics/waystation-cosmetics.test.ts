import { describe, expect, it } from "vitest";

import { sellableCosmeticProduct } from "./cosmetic-shop-contract.js";
import { isCosmeticId, sanitizeCosmeticSelection } from "./cosmetics.js";
import { WAYSTATION_LOOK_COSMETICS, WAYSTATION_LOOK_PRODUCTS } from "./waystation-cosmetics.js";

// Chrome vanguard was withdrawn (owner, 2026-12-23): it was the standard
// soldiers with their dark kit in chrome, not good enough to sell or drop.
describe("withdrawn Chrome vanguard", () => {
  it("is no longer a cosmetic, a product or a waystation drop", () => {
    expect(isCosmeticId("ancillaries-chrome")).toBe(false);
    expect(WAYSTATION_LOOK_COSMETICS.map((look) => look.id)).not.toContain("ancillaries-chrome");
    expect(WAYSTATION_LOOK_PRODUCTS.map((product) => product.id)).not.toContain("ancillaries-chrome");
    expect(sellableCosmeticProduct("ancillaries-chrome")).toBeUndefined();
  });

  it("falls back to the default soldiers for an account that had it on", () => {
    expect(sanitizeCosmeticSelection({ ancillaries: "ancillaries-chrome", musterFlag: "flag-aether-circuit" })).toEqual({ musterFlag: "flag-aether-circuit" });
  });
});
