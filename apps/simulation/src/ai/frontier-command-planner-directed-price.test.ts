/**
 * A directed EXPAND (a step toward the expansion objective) loses selection
 * score for its distance price exactly once: the penalty must not also leak
 * in through the 10% share of the candidate's class score.
 */
import { describe, expect, it } from "vitest";
import { analyzeOwnedFrontierTargetsFromLookup } from "./frontier-command-planner.js";
import { EXPAND_PRICE_SCORE_PER_MANPOWER, createAiExpandPricing } from "./ai-expand-pricing.js";

const tile = (x: number, y: number, ownerId?: string) => ({
  x,
  y,
  terrain: "LAND" as const,
  ...(ownerId ? { ownerId, ownershipState: "FRONTIER" as const } : {})
});

const directedScore = (anchors: Array<{ x: number; y: number }>): number | undefined => {
  const origin = tile(110, 100, "ai-1");
  const tiles = new Map<string, ReturnType<typeof tile>>([["110,100", origin], ["111,100", tile(111, 100)]]);
  const analysis = analyzeOwnedFrontierTargetsFromLookup(tiles, [origin], "ai-1", {
    expandPricing: createAiExpandPricing({}, anchors, 1_000),
    expansionObjective: { x: 130, y: 100, kind: "neutral_value" }
  });
  return analysis.directedExpand?.score;
};

describe("directed EXPAND price penalty", () => {
  it("subtracts the distance price's score penalty once", () => {
    // Anchor on the target: base price. Anchor 11 tiles away: 10 + 8 × 5 = 50.
    const unpriced = directedScore([{ x: 111, y: 100 }]);
    const priced = directedScore([{ x: 100, y: 100 }]);
    expect(unpriced).toBeDefined();
    expect(unpriced! - priced!).toBe((50 - 10) * EXPAND_PRICE_SCORE_PER_MANPOWER);
  });
});
