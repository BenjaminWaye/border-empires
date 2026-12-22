import { describe, expect, it } from "vitest";

import { capTownPopulationTier, initialTownGrowthTierCap, nextTownGrowthUpgrade, townPopulationTierFromPopulation, townTierUpgradeGoldCost } from "./town-growth.js";

describe("town growth", () => {
  it("keeps higher population bands locked behind the purchased growth cap", () => {
    expect(townPopulationTierFromPopulation(250_000, 10_000)).toBe("CITY");
    expect(capTownPopulationTier("CITY", "TOWN")).toBe("TOWN");
    expect(capTownPopulationTier("GREAT_CITY", "CITY")).toBe("CITY");
  });

  it("initializes fresh settlements without downgrading legacy founded cities", () => {
    expect(initialTownGrowthTierCap(3_500, 10_000, true)).toBe("TOWN");
    expect(initialTownGrowthTierCap(50_000, 10_000, true)).toBe("TOWN");
    expect(initialTownGrowthTierCap(150_000, 10_000, true)).toBe("CITY");
    expect(initialTownGrowthTierCap(150_000, 10_000)).toBe("CITY");
  });

  it("surfaces a low-cost settlement-to-town upgrade gated behind 10k population", () => {
    expect(nextTownGrowthUpgrade("SETTLEMENT", 5000)).toEqual({
      targetTier: "TOWN",
      requiredPopulation: 10_000,
      goldCost: 20,
      available: false
    });
    expect(nextTownGrowthUpgrade("SETTLEMENT", 10_000)).toEqual({
      targetTier: "TOWN",
      requiredPopulation: 10_000,
      goldCost: 20,
      available: true
    });
  });

  it("surfaces the next manual growth step for towns and cities", () => {
    expect(nextTownGrowthUpgrade("TOWN", 120_000)).toEqual({
      targetTier: "CITY",
      requiredPopulation: 100_000,
      goldCost: 40,
      available: true
    });
    expect(nextTownGrowthUpgrade("CITY", 500_000)).toEqual({
      targetTier: "GREAT_CITY",
      requiredPopulation: 1_000_000,
      goldCost: 80,
      available: false
    });
    expect(nextTownGrowthUpgrade("GREAT_CITY", 6_000_000)).toEqual({
      targetTier: "METROPOLIS",
      requiredPopulation: 5_000_000,
      goldCost: 160,
      available: true
    });
    expect(nextTownGrowthUpgrade("METROPOLIS", 6_000_000)).toBeUndefined();
  });

  // Playtest Run 7: the server charged 25% less with a Census Hall but every
  // quote showed the raw price.
  it("quotes the Census Hall discount the server charges", () => {
    expect(nextTownGrowthUpgrade("TOWN", 120_000, true)?.goldCost).toBe(30);
    expect(nextTownGrowthUpgrade("CITY", 1_200_000, true)?.goldCost).toBe(60);
    expect(nextTownGrowthUpgrade("GREAT_CITY", 6_000_000, true)?.goldCost).toBe(120);
    expect(nextTownGrowthUpgrade("SETTLEMENT", 10_000, true)?.goldCost).toBe(townTierUpgradeGoldCost("TOWN", true));
    expect(townTierUpgradeGoldCost("TOWN", true)).toBe(15);
    expect(nextTownGrowthUpgrade("GREAT_CITY", 6_000_000, false)?.goldCost).toBe(160);
  });
});
