import { structurePlacementMetadata, structureShowsOnTile, type BuildableStructureType, type ResourceType } from "@border-empires/shared";
import { foodReachOn } from "../client-food-reach/client-food-reach.js";
import type { Tile } from "../client-types.js";

const tileResource = (resource: string | undefined): ResourceType | undefined => {
  switch (resource) {
    case "FARM": case "FISH": case "TITANIUM": case "GEMS": case "UMBRITE": return resource;
    default: return undefined;
  }
};

// Hydroworks goes on a town's plots: worth it once a grown town of yours has a Hydrogarden in reach that no other one feeds.
const townReachesUnboostedGarden = (ownedTiles: readonly Tile[]): boolean => {
  const me = ownedTiles[0]?.ownerId;
  if (!me) return false;
  const tiles = new Map(ownedTiles.map((tile) => [`${tile.x},${tile.y}`, tile]));
  const towns = ownedTiles.filter((tile) => tile.town && tile.town.populationTier !== "SETTLEMENT" && tile.ownershipState === "SETTLED");
  return foodReachOn({ tiles, me }, "HYDROWORKS", towns.map((town) => `${town.x},${town.y}`)).some(({ food }) => food > 0);
};

// Use the same resource/surface restrictions as the build menu. Only known,
// owned, unoccupied sites count; an undiscovered Farm cannot justify a badge.
export const hasManifestBuildSite = (type: BuildableStructureType, ownedTiles: readonly Tile[]): boolean => {
  if (type === "HYDROWORKS") return townReachesUnboostedGarden(ownedTiles);
  const metadata = structurePlacementMetadata(type);
  // Summaries cannot establish support-ring caps or border eligibility.
  // Do not promise construction until those rules can be verified too.
  if (metadata.requiresBorder || metadata.placementMode !== "same_tile") return false;
  return ownedTiles.some((tile) => {
    if (tile.fogged || tile.terrain !== "LAND" || tile.siegeBattery || tile.observatory || tile.economicStructure) return false;
    if (tile.ownershipState !== "SETTLED") return false;
    const townTier = tile.town?.populationTier ?? tile.townPopulationTier;
    return structureShowsOnTile(type, {
      ownershipState: tile.ownershipState,
      resource: tileResource(tile.resource),
      dockId: tile.dockId,
      townPopulationTier: townTier === "SETTLEMENT" ? undefined : townTier
    });
  });
};
