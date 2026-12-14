// Exposure score for fortifying an owned garrison; shared by the Fort-tier
// chooser (structure-command-planner.ts) and the Palisade fallback
// (defence-build-planner.ts).
import { forEachFrontierNeighbor } from "../../frontier-topology.js";
import type { StructurePlannerTile, TileLookup } from "../structure-command-planner.js";

/** Lowest score a Fort-tier site needs. */
export const FORT_MIN_SITE_SCORE = 70;

/**
 * How exposed and valuable an owned garrison is: towns, docks and resources
 * first, then thin necks (≤3 land sides) and hostile sides.
 */
export const defenceSiteScore = (playerId: string, tile: StructurePlannerTile, tilesByKey: TileLookup): number => {
  let adjacentLandCount = 0;
  let hostileAdjacency = 0;
  let neutralAdjacency = 0;
  forEachFrontierNeighbor(tile.x, tile.y, (nx, ny) => {
    const neighbor = tilesByKey.get(`${nx},${ny}`);
    if (!neighbor || neighbor.terrain !== "LAND") return;
    adjacentLandCount++;
    if (neighbor.ownerId && neighbor.ownerId !== playerId) hostileAdjacency++;
    else if (!neighbor.ownerId) neutralAdjacency++;
  });
  let score = 0;
  if (tile.town) score += 140;
  if (tile.dockId) score += 120;
  if (tile.resource) score += 80;
  if (adjacentLandCount <= 3) score += 70;
  if (tile.dockId && adjacentLandCount <= 3) score += 110;
  return score + hostileAdjacency * 24 + neutralAdjacency * (tile.dockId ? 10 : 4);
};
