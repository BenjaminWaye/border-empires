import { describe, expect, it } from "vitest";

import { HOUR, NOW, memory, price } from "./ai-diplomacy-pricing-test-helpers.js";
import { fealtyRefusalLine, leaderboardPlace, weighFealtySurvival, type FealtyRealmSizes } from "./ai-fealty-survival.js";

// The worked examples from the plan the owner approved (2026-11-30): land = 1,000 Dominance tiles.
const realm = (overrides: Partial<FealtyRealmSizes>): FealtyRealmSizes => ({
  mergedShare: 0.57, aiRealmTiles: 120, requesterRealmTiles: 450, aiRank: 4, rankedCount: 10, bordersRealm: true, ...overrides
});
const friendly = { stanceKind: "OUTMATCHED" as const, bordersTouch: false, memory: memory({ goodwillCoin: 600 }) };
const weigh = (sizes: FealtyRealmSizes, aiToRequesterStrength: number | undefined = 1, aiLosingWar = false) =>
  weighFealtySurvival({ sizes, aiToRequesterStrength, aiLosingWar });

describe("weighFealtySurvival", () => {
  it("swears to a strong realm on its border to survive with a good finish (the owner's case)", () => {
    expect(weigh(realm({}), 0.5)).toEqual({ swear: true, cost: 2, ambition: 0, threat: 3, placement: 1 });
  });

  it("refuses a realm it doesn't border: nothing to fear", () => {
    expect(weigh(realm({ bordersRealm: false }), 0.5)).toMatchObject({ swear: false, refusal: "NO_THREAT", threat: 0, placement: 1 });
  });

  it("refuses while it can still win the Contest itself", () => {
    const contender = realm({ mergedShare: 0.65, aiRealmTiles: 300, requesterRealmTiles: 350, aiRank: 2 });
    expect(weigh(contender, 0.9)).toMatchObject({ swear: false, refusal: "CONTENDER", cost: 2, ambition: 2, threat: 1, placement: 0 });
    // First on the leaderboard is a contender whatever the realm sizes.
    expect(weigh(realm({ aiRank: 1 }), 0.5)).toMatchObject({ swear: false, refusal: "CONTENDER" });
  });

  // Owner 2026-11-30: handing over the crown is a cost, not a wall.
  it("hands over the crown only when survival outweighs it", () => {
    const crown = realm({ mergedShare: 0.68 });
    expect(weigh(crown, 1)).toMatchObject({ swear: false, refusal: "CROWN", cost: 3, threat: 2, placement: 1 });
    expect(weigh(crown, 0.5)).toMatchObject({ swear: true, cost: 3, threat: 3, placement: 1 });
    // A contender never does: 5 points it can't outweigh.
    expect(weigh(realm({ mergedShare: 0.68, aiRank: 1 }), 0.5, true)).toMatchObject({ swear: false, refusal: "CONTENDER" });
  });

  it("doesn't weigh a realm well short of Dominance", () => {
    expect(weigh(realm({ mergedShare: 0.35, bordersRealm: false, aiRank: 1 }))).toEqual({ swear: true, cost: 0, ambition: 0, threat: 0, placement: 0 });
  });

  it("swears to a much larger neighbour even from low on the board", () => {
    expect(weigh(realm({ mergedShare: 0.47, aiRealmTiles: 90, requesterRealmTiles: 380, aiRank: 8 }))).toMatchObject({ swear: true, threat: 2, placement: 0 });
    expect(weigh(realm({ mergedShare: 0.6, aiRealmTiles: 250, requesterRealmTiles: 350, aiRank: 8 }))).toMatchObject({ swear: false, refusal: "TOO_LITTLE_THREAT" });
  });

  it("counts losing a war to the requester as a threat, and unknown strength as none", () => {
    const near = realm({ mergedShare: 0.47, aiRealmTiles: 250, requesterRealmTiles: 350, aiRank: 8 });
    expect(weigh(near, undefined, true)).toMatchObject({ swear: true, threat: 2 });
    expect(weigh(near, undefined)).toMatchObject({ swear: false, threat: 1 });
  });

  it("ranks ties at the better place", () => {
    expect(leaderboardPlace([{ id: "a", tiles: 5 }, { id: "ai", tiles: 3 }, { id: "b", tiles: 3 }, { id: "c", tiles: 1 }], "ai")).toEqual({ aiRank: 2, rankedCount: 4 });
  });
});

describe("demanding an AI's fealty near Dominance", () => {

  // Regression (owner 2026-11-30): the refusal said "unless it is its largest House", a rule that no longer exists.
  it("gives the real reason it won't swear, and still takes the requester's oath", () => {
    const result = price({ ...friendly, fealtyRealm: realm({ mergedShare: 0.65, aiRealmTiles: 300, requesterRealmTiles: 350, aiRank: 2 }) });
    expect(result.pricing.required.aiSworn).toBeNull();
    expect(result.aiSwornRefusal).toBe("Milo still means to win this Contest itself and won't swear fealty to a rival realm.");
    expect(result.pricing.required.alliance).toBe(0);
    expect(result).not.toHaveProperty("allianceRefusal");
  });

  it("swears when the threat outweighs the cost", () => {
    const result = price({ ...friendly, aiToRequesterStrength: 0.5, aiToRequesterSize: 0.5, fealtyRealm: realm({}) });
    expect(result).not.toHaveProperty("aiSwornRefusal");
    expect(result.pricing.required.aiSworn).toBe(0);
  });

  it("words every refusal for the requester", () => {
    expect(fealtyRefusalLine("Milo", "CROWN")).toBe("Milo won't swear fealty: its oath would hand your realm Diplomatic Dominance.");
    expect(fealtyRefusalLine("Milo", "NO_THREAT")).toBe("Milo has nothing to fear from your realm and won't help it toward Diplomatic Dominance.");
    expect(fealtyRefusalLine("Milo", "TOO_LITTLE_THREAT")).toBe("Milo doesn't fear your realm enough to help it toward Diplomatic Dominance.");
  });
});

// Owner 2026-11-30: a House losing a war may kneel to the winner.
describe("surrender", () => {
  const losing = memory({ lastCombatAt: NOW - HOUR, lastPlayerAttackAt: NOW - HOUR, tilesTakenFromAi: 15 });

  it("lets an AI losing a war swear to the winner for nothing, past the fight and its mood", () => {
    const result = price({ memory: losing, aiToRequesterSize: 1.5 });
    expect(result.opinion.war.aiLosing).toBe(true);
    // As liege it still won't bind itself to an empire it just fought.
    expect(result.allianceRefusal).toBe("Milo won't bind itself by oath to an empire it fought within the last day.");
    expect(result).not.toHaveProperty("aiSwornRefusal");
    // A bigger House usually asks tribute to kneel; a beaten one asks nothing.
    expect(result.pricing.required.aiSworn).toBe(0);
  });

  // Regression (review 2026-11-30): an outmatched AI that had lost no land counted as losing, and swore for nothing.
  it("doesn't surrender a war in which it has lost no land", () => {
    const repelled = memory({ lastCombatAt: NOW - HOUR, lastPlayerAttackAt: NOW - HOUR });
    const result = price({ stanceKind: "OUTMATCHED", memory: repelled });
    expect(result.opinion.war.aiLosing).toBe(true);
    expect(result.aiSwornRefusal).toBe("Milo won't bind itself by oath to an empire it fought within the last day.");
  });

  it("still never swears to a truce-breaker, or to a House half its size", () => {
    expect(price({ memory: losing, brokeTruce: true }).aiSwornRefusal).toBe("Milo will never bind itself by oath to someone who broke a truce with them.");
    expect(price({ memory: losing, aiToRequesterSize: 2 }).aiSwornRefusal).toBe(
      "Milo is more than twice your size and won't swear fealty to you. You could swear fealty to it instead."
    );
  });

  it("weighs the realm near Dominance, counting the lost war as a threat", () => {
    const near = realm({ mergedShare: 0.47, aiRealmTiles: 250, requesterRealmTiles: 350, aiRank: 8 });
    expect(price({ memory: losing, fealtyRealm: near })).not.toHaveProperty("aiSwornRefusal");
    // A friendly AI at peace weighs the same realm as too little threat.
    expect(price({ ...friendly, fealtyRealm: near }).aiSwornRefusal).toBe("Milo doesn't fear your realm enough to help it toward Diplomatic Dominance.");
  });
});
