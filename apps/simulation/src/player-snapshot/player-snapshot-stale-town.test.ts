import { describe, expect, it } from "vitest";
import { buildPlayerSubscriptionSnapshot } from "./player-snapshot.js";

describe("buildPlayerSubscriptionSnapshot with a stale stored town", () => {
  it("refreshes stale complete town growth summaries from live rewrite state", () => {
    const snapshot = buildPlayerSubscriptionSnapshot("player-1", {
      tiles: [
        {
          x: 10,
          y: 10,
          terrain: "LAND",
          ownerId: "player-1",
          ownershipState: "SETTLED",
          townJson: JSON.stringify({
            name: "Old Growth",
            type: "MARKET",
            populationTier: "TOWN",
            population: 25_000,
            maxPopulation: 100_000,
            populationGrowthPerMinute: 0,
            baseGoldPerMinute: 2,
            goldPerMinute: 0,
            cap: 0,
            supportCurrent: 0,
            supportMax: 0,
            isFed: false,
            connectedTownCount: 0,
            connectedTownBonus: 0,
            hasManufactory: false,
            manufactoryActive: false,
            hasIncubationEngine: false,
            incubationEngineActive: false,
          }),
          townType: "MARKET",
          townName: "Old Growth",
          townPopulationTier: "TOWN"
        },
        // §5.4: a town needs real FOOD slot supply to be fed/not-dormant
        // (4 slots for a TOWN — two FISH tiles). Placed away from the town so
        // it doesn't change supportCurrent/supportMax (a §5 v1 global pool).
        { x: 30, y: 30, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
        { x: 31, y: 30, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
        { x: 32, y: 30, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
        // A town makes coin once it has a working coin building.
        { x: 11, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructureJson: JSON.stringify({ type: "MANUFACTORY", status: "active", ownerId: "player-1" }) }
      ],
      players: [
        {
          id: "player-1",
          strategicResources: { FOOD: 3 },
          allies: [],
          vision: 1,
          visionRadiusBonus: 0,
          territoryTileKeys: ["10,10", "11,10", "30,30", "31,30", "32,30"]
        }
      ],
      pendingSettlements: [],
      activeLocks: []
    });

    const townTile = snapshot.tiles.find((tile) => tile.x === 10 && tile.y === 10);
    const town = townTile?.townJson ? JSON.parse(townTile.townJson) : undefined;
    expect(town).toEqual(
      expect.objectContaining({
        name: "Old Growth",
        isFed: true
      })
    );
    expect(town.populationGrowthPerMinute).toBeGreaterThan(0);
    expect(town.goldPerMinute).toBeGreaterThan(0);
  });
});
