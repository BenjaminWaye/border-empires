import { describe, expect, it } from "vitest";
import { MARINE_MODEL_KEYS, marineModelFallbacks, marineModelFor, marineModelSurfaceMasked, perMarineModel } from "./popup-marine-gear.js";

describe("marineModelFor", () => {
  it("picks the factory and cosmetic looks for a House's squad", () => {
    expect(marineModelFor(undefined)).toBe("standard");
    expect(marineModelFor({ titanium: true })).toBe("heavy");
    expect(marineModelFor({ skin: "ancillaries-lancet-guard" })).toBe("lancet");
    expect(marineModelFor({ titanium: true, skin: "ancillaries-lancet-guard" })).toBe("lancetTitan");
  });

  // The patrol on a camp and the squad that fights for it must be the same
  // soldiers, so nothing else in the gear may change the sentry.
  it("always dresses a Planetary Defense squad in the sentry", () => {
    expect(marineModelFor({ planetaryDefense: true })).toBe("planetaryDefense");
    expect(marineModelFor({ planetaryDefense: true, titanium: true, skin: "ancillaries-lancet-guard" })).toBe("planetaryDefense");
  });
});

describe("marine model tables", () => {
  it("cover every model, the sentry falling back to the standard marine", () => {
    expect(Object.keys(perMarineModel(() => 0)).sort()).toEqual([...MARINE_MODEL_KEYS].sort());
    for (const model of MARINE_MODEL_KEYS) {
      const fallbacks = marineModelFallbacks(model);
      expect(fallbacks[0]).toBe(model);
      expect(fallbacks[fallbacks.length - 1]).toBe("standard");
    }
    expect(marineModelFallbacks("planetaryDefense")).toEqual(["planetaryDefense", "standard"]);
    // The sentry's bake writes the bare-metal/glow surface mask.
    expect(marineModelSurfaceMasked("planetaryDefense")).toBe(true);
  });
});
