import { describe, expect, it } from "vitest";
import { personalImpactCardsForPlayer } from "./personal-activity-impact-cards.js";

describe("personalImpactCardsForPlayer — town upgrades", () => {
  it("turns the player's own TOWN_UPGRADED events into Chronicle cards", () => {
    const cards = personalImpactCardsForPlayer("p1", [
      { id: "town-upgraded:a", kind: "TOWN_UPGRADED", playerId: "p1", occurredAt: 1, x: 3, y: 4, townName: "Aelwatch", townTier: "CITY", goldCost: 30 },
      { id: "town-upgraded:b", kind: "TOWN_UPGRADED", playerId: "p2", occurredAt: 2, x: 5, y: 6, townTier: "GREAT_CITY", goldCost: 80 }
    ]);
    expect(cards.townUpgrades).toEqual([expect.objectContaining({ id: "town-upgraded:a", kind: "TOWN_UPGRADED", townTier: "CITY", goldCost: 30 })]);
  });
});
