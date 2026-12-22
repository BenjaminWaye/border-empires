// The client's town tier-upgrade quote. Goes through the shared
// nextTownGrowthUpgrade with the Census Hall flag so the price shown is the
// price the sim charges (Playtest Run 7: the quote ignored the discount).
import { nextTownGrowthUpgrade, townHasCensusHallDiscount, type TownGrowthUpgradeView } from "@border-empires/shared";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import type { Tile } from "../client-types.js";

/** The Census Hall discount by the rule the sim charges with (townHasCensusHallDiscount): an active hall on a ring tile assigned to this town. */
export const townHasActiveCensusHall = (tiles: ReadonlyMap<string, Tile>, town: Tile, me: string | undefined): boolean => {
  const ownerId = town.ownerId ?? me;
  if (!ownerId) return false;
  return townHasCensusHallDiscount(tiles, town.x, town.y, town.town?.populationTier, (support) => {
    const structure = support.economicStructure;
    if (support.ownerId !== ownerId || support.ownershipState !== "SETTLED" || structure?.ownerId !== ownerId) return false;
    if (structure.type !== "CENSUS_HALL" || structure.status !== "active") return false;
    const assigned = assignedTownForSupportTile(tiles, support, ownerId);
    return assigned?.x === town.x && assigned.y === town.y;
  });
};

export const townGrowthUpgradeQuote = (
  tiles: ReadonlyMap<string, Tile>,
  town: Tile,
  me: string | undefined
): TownGrowthUpgradeView | undefined => {
  if (!town.town || typeof town.town.population !== "number") return undefined;
  return nextTownGrowthUpgrade(town.town.populationTier, town.town.population, townHasActiveCensusHall(tiles, town, me));
};
