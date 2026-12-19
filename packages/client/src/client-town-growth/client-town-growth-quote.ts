// The client's town tier-upgrade quote. Goes through the shared
// nextTownGrowthUpgrade with the Census Hall flag so the price shown is the
// price the sim charges (Playtest Run 7: the quote ignored the discount).
import { nextTownGrowthUpgrade, type TownGrowthUpgradeView } from "@border-empires/shared";
import { townHasSupportStructureType } from "../client-support-structures/client-support-structures.js";
import type { Tile } from "../client-types.js";

/** An active Census Hall in the town's own support ring, as the sim's UPGRADE_TOWN_TIER handler checks it. */
export const townHasActiveCensusHall = (tiles: ReadonlyMap<string, Tile>, town: Tile, me: string | undefined): boolean =>
  townHasSupportStructureType(tiles, town, town.ownerId ?? me, "CENSUS_HALL", true);

export const townGrowthUpgradeQuote = (
  tiles: ReadonlyMap<string, Tile>,
  town: Tile,
  me: string | undefined
): TownGrowthUpgradeView | undefined => {
  if (!town.town || typeof town.town.population !== "number") return undefined;
  return nextTownGrowthUpgrade(town.town.populationTier, town.town.population, townHasActiveCensusHall(tiles, town, me));
};
