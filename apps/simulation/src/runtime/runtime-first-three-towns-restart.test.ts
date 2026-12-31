import { MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { SimulationRuntime } from "./runtime.js";

describe("first-three-towns bonus across a restart", () => {
  it("restores first-three-town order from snapshot state after restart", () => {
    const runtime = new SimulationRuntime({
      seedTiles: new Map(),
      initialState: {
        tiles: [
          { x: 0, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "METROPOLIS", name: "Four" } },
          { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "TOWN", name: "One" } },
          { x: 20, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "TOWN", name: "Two" } },
          { x: 30, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "TOWN", name: "Three" } },
          // §5.4: each town needs 4 FOOD slots to not go dormant (TOWN_FOOD_SLOT_DEMAND),
          // plus METROPOLIS's +3 tier step (townFoodSlotDemandForTier) — 10 FISH
          // tiles (2 slots each = 20) cover all 4 towns' demand (7+4+4+4=19)
          // with a slot to spare.
          // Each town makes coin once it has a coin building (1 FOOD slot each).
          ...[0, 10, 20, 30].map((x) => ({ x, y: 11, terrain: "LAND" as const, ownerId: "player-1", ownershipState: "SETTLED" as const, economicStructure: { ownerId: "player-1", type: "MANUFACTORY" as const, status: "active" as const } })),
          ...[101, 111, 121].map((x) => ({ x, y: 10, terrain: "LAND" as const, resource: "FISH" as const, ownerId: "player-1", ownershipState: "SETTLED" as const })),
          { x: 1, y: 10, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
          { x: 11, y: 10, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
          { x: 21, y: 10, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
          { x: 31, y: 10, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
          { x: 41, y: 10, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
          { x: 51, y: 10, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
          { x: 61, y: 10, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
          { x: 71, y: 10, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
          { x: 81, y: 10, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" },
          { x: 91, y: 10, terrain: "LAND", resource: "FISH", ownerId: "player-1", ownershipState: "SETTLED" }
        ],
        activeLocks: [],
        players: [
          {
            id: "player-1",
            points: 0,
            manpower: 0,
            techIds: ["trade"],
            domainIds: ["mercantile-charter"],
            strategicResources: { FOOD: 10 },
            allies: [],
            ownedTownTileKeys: ["10,10", "20,10", "30,10", "0,10"]
          }
        ]
      }
    });

    const recovered = new SimulationRuntime({
      seedTiles: new Map(),
      initialState: runtime.exportSnapshotSections().initialState
    });
    const recoveredPlayer = recovered.exportState().players.find((player) => player.id === "player-1");

    expect(recoveredPlayer?.ownedTownTileKeys).toEqual(["10,10", "20,10", "30,10", "0,10"]);
    expect(recoveredPlayer?.incomePerMinute).toBeCloseTo((11 + 4 * 2 * 0.1) / 288 + 4 * MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN); // 13.2 at METROPOLIS's 2.1 multiplier; 11.0 now that a Monumental City with no sedative biota earns a Town's coin (biota-town-output.ts)
  });
});
