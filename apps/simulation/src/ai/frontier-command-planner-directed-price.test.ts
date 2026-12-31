/** A directed EXPAND (a step toward the expansion objective) loses no selection score for its price: it is the same everywhere. */
import { describe, expect, it } from "vitest";
import { analyzeOwnedFrontierTargetsFromLookup } from "./frontier-command-planner.js";
import { createAiExpandPricing } from "./ai-expand-pricing.js";

const tile = (x: number, y: number, ownerId?: string) => ({
  x,
  y,
  terrain: "LAND" as const,
  ...(ownerId ? { ownerId, ownershipState: "FRONTIER" as const } : {})
});

const directedScore = (domainIds: string[]): number | undefined => {
  const origin = tile(110, 100, "ai-1");
  const tiles = new Map<string, ReturnType<typeof tile>>([["110,100", origin], ["111,100", tile(111, 100)]]);
  const analysis = analyzeOwnedFrontierTargetsFromLookup(tiles, [origin], "ai-1", {
    expandPricing: createAiExpandPricing({ domainIds }, [{ x: 100, y: 100 }], 1_000),
    expansionObjective: { x: 130, y: 100, kind: "neutral_value" }
  });
  return analysis.directedExpand?.score;
};

describe("directed EXPAND price", () => {
  it("costs no selection score, far from home or at half price", () => {
    expect(directedScore([])).toBeDefined();
    expect(directedScore(["afc-dominion-4"])).toBe(directedScore([]));
  });
});
