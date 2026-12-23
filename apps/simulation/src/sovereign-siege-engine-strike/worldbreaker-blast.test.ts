import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { worldbreakerBlastTile, worldbreakerCraterTiles, worldbreakerTierAfter } from "./worldbreaker-blast.js";

const LOSS = 5_000_000;
const tile = (extra: Partial<DomainTileState>): DomainTileState => ({ x: 5, y: 5, terrain: "LAND", ownerId: "p2", ownershipState: "SETTLED", ...extra });

describe("worldbreakerBlastTile", () => {
  it("destroys a town the loss empties and keeps the tile's owner", () => {
    const outcome = worldbreakerBlastTile(tile({ town: { type: "MARKET", populationTier: "METROPOLIS", population: 5_000_000, name: "Vel" } }), LOSS);
    expect(outcome.tile.town).toBeUndefined();
    expect(outcome.tile.ownerId).toBe("p2");
    expect(outcome.town).toMatchObject({ name: "Vel", destroyed: true, populationLost: 5_000_000, populationAfter: 0 });
  });

  it("destroys a Settlement whose population was never counted", () => {
    const outcome = worldbreakerBlastTile(tile({ town: { type: "FARMING", populationTier: "SETTLEMENT" } }), LOSS);
    expect(outcome.tile.town).toBeUndefined();
    expect(outcome.town?.destroyed).toBe(true);
  });

  it("leaves a survivor the rest of its population at its new tier", () => {
    const outcome = worldbreakerBlastTile(tile({ town: { type: "MARKET", populationTier: "METROPOLIS", population: 5_050_000 } }), LOSS);
    expect(outcome.tile.town).toMatchObject({ population: 50_000, populationTier: "TOWN", populationGrowthPerMinute: 0, growthEndedByWorldbreaker: true });
    expect(outcome.town?.destroyed).toBe(false);
  });

  it("destroys every building on the tile", () => {
    const outcome = worldbreakerBlastTile(
      tile({
        economicStructure: { ownerId: "p2", type: "INCUBATION_ENGINE", status: "active" } as never,
        fort: { ownerId: "p2", status: "active" } as never,
        observatory: { ownerId: "p2", status: "active" } as never
      }),
      LOSS
    );
    expect(outcome.structuresDestroyed).toBe(3);
    expect(outcome.tile.economicStructure).toBeUndefined();
    expect(outcome.tile.fort).toBeUndefined();
    expect(outcome.tile.observatory).toBeUndefined();
  });

  it("reports no change for bare ground", () => {
    const bare = tile({});
    const outcome = worldbreakerBlastTile(bare, LOSS);
    expect(outcome.changed).toBe(false);
    expect(outcome.tile).toBe(bare);
  });
});

describe("worldbreakerCraterTiles", () => {
  it("is the 3x3 around the target, wrapped round the world's edge", () => {
    const tiles = worldbreakerCraterTiles(0, 0, 1, { width: 100, height: 80 });
    expect(tiles).toHaveLength(9);
    expect(tiles).toContainEqual({ x: 99, y: 79 });
    expect(tiles).toContainEqual({ x: 1, y: 1 });
  });
});

describe("worldbreakerTierAfter", () => {
  it("keeps a Settlement a Settlement", () => {
    expect(worldbreakerTierAfter("SETTLEMENT", 3_000_000)).toBe("SETTLEMENT");
  });
});
