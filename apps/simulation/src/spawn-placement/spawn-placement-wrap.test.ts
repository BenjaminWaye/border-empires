import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";

import { CoordGrid } from "./coord-grid.js";
import { SpawnPlacementIndex } from "./spawn-placement-index.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

// A 30x30 land patch with towns and farms, enough for fair-spawn sites to qualify.
const addEconomyPatch = (tiles: Map<string, DomainTileState>, originX: number, originY: number): void => {
  for (let y = originY; y < originY + 30; y += 1) {
    for (let x = originX; x < originX + 30; x += 1) tiles.set(simulationTileKey(x, y), { x, y, terrain: "LAND" });
  }
  for (const [tx, ty] of [[originX + 8, originY + 8], [originX + 20, originY + 20]] as const) {
    tiles.get(simulationTileKey(tx, ty))!.town = { type: "MARKET", populationTier: "TOWN" };
    for (let dx = 1; dx <= 4; dx += 1) tiles.get(simulationTileKey(tx + dx, ty))!.resource = "FARM";
  }
};

describe("spawn placement on the wrapping world", () => {
  it("measures nearest distance the short way across the x seam", () => {
    expect(WORLD_WIDTH).toBe(640);
    const grid = new CoordGrid(25);
    grid.set("seam", { x: 639, y: 50 });
    // x=2 and x=639 are three columns apart across the seam, not 637.
    expect(grid.nearestDistance(2, 50)).toBe(3);
    expect(grid.hasWithinChebyshev(2, 50, 4)).toBe(true);
    expect(grid.hasWithinManhattan(2, 50, 3)).toBe(true);
  });

  it("measures nearest distance the short way across the y seam", () => {
    const grid = new CoordGrid(25);
    grid.set("seam", { x: 100, y: WORLD_HEIGHT - 1 });
    expect(grid.nearestDistance(100, 1)).toBe(2);
  });

  it("does not send a late joiner to the seam beside land at x=639", () => {
    const tiles = new Map<string, DomainTileState>();
    addEconomyPatch(tiles, 0, 40);
    addEconomyPatch(tiles, 300, 40);
    const sites = new SpawnPlacementIndex().fairSpawnSites(tiles);
    const seamSite = sites.find((site) => site.x < 15);
    const middleSite = sites.find((site) => site.x >= 300);
    expect(seamSite).toBeDefined();
    expect(middleSite).toBeDefined();

    const index = new SpawnPlacementIndex();
    index.restoreFairSpawnSites([seamSite!, middleSite!]);
    // An empire at x=639, right across the seam from the seam site.
    const settled: DomainTileState = { x: WORLD_WIDTH - 1, y: seamSite!.y, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" };
    index.refreshForTileChange(simulationTileKey(settled.x, settled.y), settled);

    const claimed = index.claimFairSpawnSite(tiles, () => true);
    expect(claimed).toEqual({ ...middleSite!, rosterSource: "saved" });
  });
});
