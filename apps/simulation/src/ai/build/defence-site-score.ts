// Exposure score for fortifying an owned garrison; shared by the Fort-tier
// chooser (structure-command-planner.ts) and the Palisade fallback
// (defence-build-planner.ts).
import { fortPerimeterSourceVariant } from "@border-empires/shared";

import { forEachFrontierNeighbor } from "../../frontier-topology.js";
import type { StructurePlannerTile, TileLookup } from "../structure-command-planner.js";

/** Lowest score a Fort-tier site needs. */
export const FORT_MIN_SITE_SCORE = 70;

/**
 * What standing under another fortification's perimeter takes off a site's
 * score. A Palisade covers its neighbours for 1.12x and costs two hostile
 * sides, enough to leave gaps along a straight border; the Fort tiers cover
 * for 1.5x or more, so ground they reach needs none of its own. Towns and docks
 * pay nothing: they are worth a fort whatever stands next to them.
 */
export const PALISADE_COVER_PENALTY = 48;
export const FORT_COVER_PENALTY = 96;

/** One being built or upgraded counts as standing, so the next build doesn't go right beside it. */
const asStanding = (tile: StructurePlannerTile | undefined): StructurePlannerTile | undefined =>
  tile?.fort?.status === "under_construction" ? { ...tile, fort: { ...tile.fort, status: "active" } } : tile;

const coverPenalty = (playerId: string, tile: StructurePlannerTile, tilesByKey: TileLookup, building: "PALISADE" | "FORT"): number => {
  if (tile.town || tile.dockId) return 0;
  // No clock: planner tiles carry no disabledUntil, so a briefly disabled fort still counts as cover.
  const cover = fortPerimeterSourceVariant(playerId, tile.x, tile.y, (x, y) => asStanding(tilesByKey.get(`${x},${y}`)), 0);
  if (cover === undefined) return 0;
  if (cover !== "PALISADE") return FORT_COVER_PENALTY;
  // A Fort is worth building beside a Palisade: it is far stronger, and AIs don't upgrade Palisades.
  return building === "FORT" ? 0 : PALISADE_COVER_PENALTY;
};

/**
 * How exposed and valuable an owned garrison is: towns, docks and resources
 * first, then thin necks (≤3 land sides) and hostile sides, less what a
 * neighbouring fortification already covers.
 */
export const defenceSiteScore = (playerId: string, tile: StructurePlannerTile, tilesByKey: TileLookup, building: "PALISADE" | "FORT"): number => {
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
  return score + hostileAdjacency * 24 + neutralAdjacency * (tile.dockId ? 10 : 4) - coverPenalty(playerId, tile, tilesByKey, building);
};
