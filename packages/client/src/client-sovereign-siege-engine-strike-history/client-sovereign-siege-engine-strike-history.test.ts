import { describe, expect, it } from "vitest";
import { sovereignSiegeEngineStrikeRecordToFeedEntry } from "./client-sovereign-siege-engine-strike-history.js";

const record = { strikeId: "s", occurredAt: 1, casterName: "Vel", targetX: 4, targetY: 9, townName: "", populationTier: "TOWN", populationLost: 0, targetOwnerName: "Unknown Empire" };

describe("Worldbreaker Shot history card", () => {
  // Review of PR #3342: a shot on empty ground read "struck Unknown Empire's city — 0 lives lost".
  it("says where a shot on empty ground landed instead of naming a city", () => {
    expect(sovereignSiegeEngineStrikeRecordToFeedEntry(record).text).toBe("Vel fired a Worldbreaker Shot at (4, 9).");
  });

  it("names the town and the lives lost when one was hit", () => {
    const text = sovereignSiegeEngineStrikeRecordToFeedEntry({ ...record, townName: "Ash", populationLost: 5_000_000, targetOwnerName: "Rho" }).text;
    expect(text).toContain("Rho's Ash");
    expect(text).toContain((5_000_000).toLocaleString());
  });

  // The shooter gets no popup, so this card is where they read that the town is gone.
  it("says when the town was destroyed", () => {
    const text = sovereignSiegeEngineStrikeRecordToFeedEntry({ ...record, townName: "Ash", populationLost: 5, targetOwnerName: "Rho", townDestroyed: true }).text;
    expect(text).toBe("Vel wiped Rho's Ash off the map with the Worldbreaker Shot — 5 lives lost.");
  });
});
