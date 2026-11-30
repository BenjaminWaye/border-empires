import type { DomainTileState } from "@border-empires/game-domain";

import type { SimulationRuntime } from "../runtime/runtime.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { SpawnPlacementIndex } from "./spawn-placement-index.js";

// 60x60 of land with a town and farms every 20 tiles. Its live fair-spawn
// roster includes (32,53), 27 tiles from (59,59), and (12,7)/(34,7), 52 away.
export const buildBandTestTiles = (): DomainTileState[] => {
  const tiles: DomainTileState[] = [];
  for (let y = 0; y < 60; y += 1) for (let x = 0; x < 60; x += 1) tiles.push({ x, y, terrain: "LAND" });
  const byKey = new Map(tiles.map((tile) => [simulationTileKey(tile.x, tile.y), tile]));
  for (let y = 10; y < 60; y += 20) for (let x = 10; x < 60; x += 20) {
    byKey.get(simulationTileKey(x, y))!.town = { type: "MARKET", populationTier: "TOWN" } as DomainTileState["town"];
    for (let dx = 1; dx <= 4; dx += 1) byKey.get(simulationTileKey(x + dx, y))!.resource = "FARM";
  }
  return tiles;
};

/** The in-band site: 27 tiles from an AI House at (59,59). The farthest-site pick lands 52 away instead. */
export const BAND_SITE = { x: 32, y: 53 } as const;

export const withOwner = (tiles: DomainTileState[], x: number, y: number, ownerId: string, ownershipState: DomainTileState["ownershipState"]): DomainTileState[] =>
  tiles.map((tile) => (tile.x === x && tile.y === y ? { ...tile, ownerId, ownershipState } : tile));

/** The saved roster is this map's own live roster (the runtime's world is larger than the 60x60 of land). */
export const bandTestFairSpawnSites = () =>
  [...new SpawnPlacementIndex().fairSpawnSites(new Map(buildBandTestTiles().map((tile) => [simulationTileKey(tile.x, tile.y), tile])))];

export const landingOf = (runtime: SimulationRuntime, playerId: string): { x: number; y: number } | undefined => {
  const afc = runtime.exportSnapshotSections().initialState.tiles.find((tile) => tile.ownerId === playerId && tile.afc);
  return afc ? { x: afc.x, y: afc.y } : undefined;
};
