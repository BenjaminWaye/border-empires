import { describe, expect, it } from "vitest";

import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";

import { buildSnapshotTileDetail } from "./tile-detail-snapshot.js";

describe("buildSnapshotTileDetail nextPopulationTierUpgrade", () => {
  // Regression: nextPopulationTierUpgrade (packages/shared/src/town-growth)
  // was computed correctly by the simulation (live-town-summary.ts) but,
  // like townModifierTotals, stripped by toSharedVisibilityTownSummary's
  // allowlist before persistence -- and this path never recomputed it fresh
  // the way it does for townModifierTotals/growthModifiers/etc. So the
  // town-upgrade-ready map badge (client-town-growth.ts) never saw
  // `available: true` for any eligible town, including the town's own owner.
  it("computes nextPopulationTierUpgrade for the tile-detail path, not just the persisted (redacted) townJson", () => {
    const snapshot: PlayerSubscriptionSnapshot = {
      playerId: "player-1",
      tiles: [
        {
          x: 400,
          y: 400,
          terrain: "LAND",
          ownerId: "player-1",
          ownershipState: "SETTLED",
          // Simulates the real persisted shape: toSharedVisibilityTownSummary
          // already stripped nextPopulationTierUpgrade out of this JSON
          // before it was written — the fix must not depend on it being
          // present here.
          townJson: JSON.stringify({ type: "MARKET", populationTier: "TOWN", population: 1_392_626 }),
          townType: "MARKET",
          townPopulationTier: "TOWN"
        }
      ]
    };

    const detail = buildSnapshotTileDetail(snapshot, "player-1", 400, 400);
    const town = detail?.townJson
      ? (JSON.parse(detail.townJson as string) as {
          nextPopulationTierUpgrade?: { targetTier: string; requiredPopulation: number; available: boolean };
        })
      : undefined;

    // Population (1,392,626) is well past CITY_POPULATION_MIN (100,000), so
    // a TOWN-tier town's next upgrade (to CITY) must be reported available.
    expect(town?.nextPopulationTierUpgrade).toBeDefined();
    expect(town?.nextPopulationTierUpgrade?.targetTier).toBe("CITY");
    expect(town?.nextPopulationTierUpgrade?.available).toBe(true);
  });

  it("does not report nextPopulationTierUpgrade as available below the next tier's population threshold", () => {
    const snapshot: PlayerSubscriptionSnapshot = {
      playerId: "player-1",
      tiles: [
        {
          x: 401,
          y: 401,
          terrain: "LAND",
          ownerId: "player-1",
          ownershipState: "SETTLED",
          townJson: JSON.stringify({ type: "MARKET", populationTier: "TOWN", population: 5_000 }),
          townType: "MARKET",
          townPopulationTier: "TOWN"
        }
      ]
    };

    const detail = buildSnapshotTileDetail(snapshot, "player-1", 401, 401);
    const town = detail?.townJson
      ? (JSON.parse(detail.townJson as string) as { nextPopulationTierUpgrade?: { available: boolean } })
      : undefined;

    expect(town?.nextPopulationTierUpgrade?.available).toBe(false);
  });

  // Playtest Run 7: the sim charged 25% less with a Census Hall, but this
  // quote showed the full price.
  it("quotes the Census Hall discount when the town has an active Census Hall", () => {
    const snapshot: PlayerSubscriptionSnapshot = {
      playerId: "player-1",
      tiles: [
        {
          x: 402,
          y: 402,
          terrain: "LAND",
          ownerId: "player-1",
          ownershipState: "SETTLED",
          townJson: JSON.stringify({ type: "MARKET", populationTier: "TOWN", population: 150_000 }),
          townType: "MARKET",
          townPopulationTier: "TOWN"
        },
        {
          x: 403,
          y: 402,
          terrain: "LAND",
          ownerId: "player-1",
          ownershipState: "SETTLED",
          economicStructureJson: JSON.stringify({ type: "CENSUS_HALL", status: "active", ownerId: "player-1" })
        }
      ]
    };

    const detail = buildSnapshotTileDetail(snapshot, "player-1", 402, 402);
    const town = detail?.townJson
      ? (JSON.parse(detail.townJson as string) as { nextPopulationTierUpgrade?: { goldCost: number } })
      : undefined;

    expect(town?.nextPopulationTierUpgrade?.goldCost).toBe(20);
  });

  // Review of PR 3356: a Census Hall between two towns serves only one of them
  // (the nearer, ties to the smaller x then y), so only that town is discounted.
  it("discounts only the town the shared Census Hall tile is assigned to", () => {
    const town = (x: number) => ({
      x,
      y: 402,
      terrain: "LAND" as const,
      ownerId: "player-1",
      ownershipState: "SETTLED" as const,
      townJson: JSON.stringify({ type: "MARKET", populationTier: "TOWN", population: 150_000 }),
      townType: "MARKET" as const,
      townPopulationTier: "TOWN" as const
    });
    const snapshot: PlayerSubscriptionSnapshot = {
      playerId: "player-1",
      tiles: [
        town(402),
        town(404),
        {
          x: 403,
          y: 402,
          terrain: "LAND",
          ownerId: "player-1",
          ownershipState: "SETTLED",
          economicStructureJson: JSON.stringify({ type: "CENSUS_HALL", status: "active", ownerId: "player-1" })
        }
      ]
    };
    const costAt = (x: number): number | undefined => {
      const detail = buildSnapshotTileDetail(snapshot, "player-1", x, 402);
      const parsed = detail?.townJson ? (JSON.parse(detail.townJson as string) as { nextPopulationTierUpgrade?: { goldCost: number } }) : undefined;
      return parsed?.nextPopulationTierUpgrade?.goldCost;
    };
    expect(costAt(402)).toBe(20);
    expect(costAt(404)).toBe(40);
  });

  // Review of PR 3356: the charge never counts a hall on the town's own tile, so the quote mustn't either.
  it("quotes the full price for a Census Hall on the town tile itself", () => {
    const snapshot: PlayerSubscriptionSnapshot = {
      playerId: "player-1",
      tiles: [
        {
          x: 402,
          y: 402,
          terrain: "LAND",
          ownerId: "player-1",
          ownershipState: "SETTLED",
          townJson: JSON.stringify({ type: "MARKET", populationTier: "TOWN", population: 150_000 }),
          townType: "MARKET",
          townPopulationTier: "TOWN",
          economicStructureJson: JSON.stringify({ type: "CENSUS_HALL", status: "active", ownerId: "player-1" })
        }
      ]
    };
    const detail = buildSnapshotTileDetail(snapshot, "player-1", 402, 402);
    const parsed = detail?.townJson ? (JSON.parse(detail.townJson as string) as { nextPopulationTierUpgrade?: { goldCost: number } }) : undefined;
    expect(parsed?.nextPopulationTierUpgrade?.goldCost).toBe(40);
  });

  // Review of PR 3356: a town known only from its townJson still takes its share of the ring.
  it("reads a neighbour town's tier from its townJson when the flat field is missing", () => {
    const townJson = JSON.stringify({ type: "MARKET", populationTier: "TOWN", population: 150_000 });
    const snapshot: PlayerSubscriptionSnapshot = {
      playerId: "player-1",
      tiles: [
        { x: 402, y: 402, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", townJson },
        { x: 404, y: 402, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", townJson, townType: "MARKET", townPopulationTier: "TOWN" },
        {
          x: 403,
          y: 402,
          terrain: "LAND",
          ownerId: "player-1",
          ownershipState: "SETTLED",
          economicStructureJson: JSON.stringify({ type: "CENSUS_HALL", status: "active", ownerId: "player-1" })
        }
      ]
    };
    const detail = buildSnapshotTileDetail(snapshot, "player-1", 404, 402);
    const parsed = detail?.townJson ? (JSON.parse(detail.townJson as string) as { nextPopulationTierUpgrade?: { goldCost: number } }) : undefined;
    expect(parsed?.nextPopulationTierUpgrade?.goldCost).toBe(40);
  });
});

