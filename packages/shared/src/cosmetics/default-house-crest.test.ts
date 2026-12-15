import { describe, expect, it } from "vitest";

import { FREE_CREST_COSMETIC_IDS, PAID_CREST_COSMETIC_IDS } from "./cosmetics.js";
import { defaultHouseCrestFor } from "./default-house-crest.js";

describe("defaultHouseCrestFor", () => {
  it("gives the AIs the free crests in order, so the first twelve differ", () => {
    expect(FREE_CREST_COSMETIC_IDS).toHaveLength(12);
    const crests = Array.from({ length: FREE_CREST_COSMETIC_IDS.length }, (_, index) => defaultHouseCrestFor(`ai-${index + 1}`));
    expect(crests).toEqual([...FREE_CREST_COSMETIC_IDS]);
    expect(defaultHouseCrestFor(`ai-${FREE_CREST_COSMETIC_IDS.length + 1}`)).toBe(FREE_CREST_COSMETIC_IDS[0]);
  });

  it("gives any other id a stable free crest", () => {
    const crest = defaultHouseCrestFor("guest-7f3a");
    expect(FREE_CREST_COSMETIC_IDS).toContain(crest);
    expect(defaultHouseCrestFor("guest-7f3a")).toBe(crest);
    const spread = new Set(Array.from({ length: 200 }, (_, index) => defaultHouseCrestFor(`guest-${index}`)));
    expect(spread.size).toBe(FREE_CREST_COSMETIC_IDS.length);
  });

  it("never gives away a paid crest", () => {
    expect(PAID_CREST_COSMETIC_IDS.length).toBeGreaterThan(0);
    for (let index = 0; index < 500; index += 1) {
      expect(PAID_CREST_COSMETIC_IDS).not.toContain(defaultHouseCrestFor(`guest-${index}`));
      expect(PAID_CREST_COSMETIC_IDS).not.toContain(defaultHouseCrestFor(`ai-${index + 1}`));
    }
  });
});
