import { describe, expect, it } from "vitest";
import { CITY_GROWTH_RATE_MULT, SETTLEMENT_GROWTH_RATE_MULT, townSizeGrowthRateMult } from "./server-game-constants.js";

describe("townSizeGrowthRateMult", () => {
  it("halves growth from City size up", () => {
    expect(townSizeGrowthRateMult("TOWN", 99_999)).toBe(1);
    expect(townSizeGrowthRateMult("CITY", 100_000)).toBe(CITY_GROWTH_RATE_MULT);
    expect(townSizeGrowthRateMult("GREAT_CITY", 1_000_000)).toBe(0.5);
  });

  it("can't be dodged by putting off the City upgrade", () => {
    expect(townSizeGrowthRateMult("TOWN", 500_000)).toBe(CITY_GROWTH_RATE_MULT);
  });

  it("keeps the settlement boost", () => {
    expect(townSizeGrowthRateMult("SETTLEMENT", 800)).toBe(SETTLEMENT_GROWTH_RATE_MULT);
  });
});
