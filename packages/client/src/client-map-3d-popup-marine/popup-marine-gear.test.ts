import { describe, expect, it } from "vitest";
import { MARINE_MODEL_KEYS, marineModelBake, marineModelFallbacks, marineModelFor, marineModelLook, marineModelSurfaceMasked, perMarineModel } from "./popup-marine-gear.js";

describe("marineModelFor", () => {
  it("picks the factory and cosmetic looks for a House's squad", () => {
    expect(marineModelFor(undefined)).toBe("standard");
    expect(marineModelFor({ titanium: true })).toBe("heavy");
    expect(marineModelFor({ skin: "ancillaries-lancet-guard" })).toBe("lancet");
    expect(marineModelFor({ titanium: true, skin: "ancillaries-lancet-guard" })).toBe("lancetTitan");
  });

  it("dresses a waystation look on the standard marine, or in heavy armour for a titanium squad", () => {
    expect(marineModelFor({ skin: "ancillaries-void-plate" })).toBe("voidPlate");
    expect(marineModelFor({ skin: "ancillaries-chrome" })).toBe("chrome");
    // A paid look never hides a Titanium Weapons Factory: it is worn over the heavy armour.
    expect(marineModelFor({ titanium: true, skin: "ancillaries-void-plate" })).toBe("voidPlateTitan");
    expect(marineModelFor({ titanium: true, skin: "ancillaries-chrome" })).toBe("chromeTitan");
    // The Void Legion is a bake of its own, in titanium plate too; chrome is a material over the standard or heavy bake.
    expect(marineModelBake("voidPlate")).toBe("voidPlate");
    expect(marineModelBake("voidPlateTitan")).toBe("voidPlateTitan");
    expect(marineModelBake("chrome")).toBe("standard");
    expect(marineModelSurfaceMasked("chromeTitan")).toBe(true);
    expect(marineModelSurfaceMasked("voidPlate")).toBe(true);
    expect(marineModelSurfaceMasked("chrome")).toBe(false);
    expect(marineModelLook("voidPlateTitan")).toBeUndefined();
    expect(marineModelLook("chromeTitan")).toBe("chrome");
    expect(marineModelFallbacks("voidPlateTitan")).toEqual(["voidPlateTitan", "heavy", "standard"]);
    expect(marineModelLook("heavy")).toBeUndefined();
    expect(marineModelFallbacks("chromeTitan")).toEqual(["chromeTitan", "heavy", "standard"]);
    expect(marineModelFor({ planetaryDefense: true, skin: "ancillaries-chrome" })).toBe("planetaryDefense");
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
