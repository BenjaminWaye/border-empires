// The biota forecast for one of the player's towns at its next tier, from client state: the listed supply, the
// developed biota sites, and (for a town the list doesn't hold yet, such as a Town about to become a City) its own
// active Vivaria, counted as the simulation counts them (countSupportedStructures: the town tile and the support
// tiles assigned to it).
import { supportRingCandidates, supportRingRadiusForTier, type PopulationTier } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import type { Tile } from "../client-types.js";
import { nextTierBiotaShortfall, type NextTierBiotaShortfall } from "./client-town-biota-forecast.js";

const activeVivarium = (tile: Tile | undefined, ownerId: string): boolean =>
  tile?.ownerId === ownerId && tile.ownershipState === "SETTLED" && tile.economicStructure?.type === "VIVARIUM" && tile.economicStructure.ownerId === ownerId && tile.economicStructure.status === "active";

/** Active Vivaria supporting `town`. */
export const townActiveVivariumCount = (tiles: ReadonlyMap<string, Tile>, town: Tile, ownerId: string): number => {
  let count = activeVivarium(town, ownerId) ? 1 : 0;
  for (const { tile } of supportRingCandidates(tiles, town.x, town.y, supportRingRadiusForTier(town.town?.populationTier))) {
    if (!activeVivarium(tile, ownerId)) continue;
    const assigned = assignedTownForSupportTile(tiles, tile, ownerId);
    if (assigned?.x === town.x && assigned.y === town.y) count += 1;
  }
  return count;
};

export const townNextTierBiotaShortfall = (
  state: Pick<ClientState, "tiles" | "me" | "manpowerBreakdown" | "resourceSlots">,
  town: Tile,
  targetTier: PopulationTier
): NextTierBiotaShortfall | undefined => {
  const ownerId = town.ownerId ?? state.me;
  return nextTierBiotaShortfall(
    `${town.x},${town.y}`,
    targetTier,
    state.manpowerBreakdown.biotaTowns,
    state.resourceSlots.bonusSupply?.supply.LUXURY_BIOTA ?? 0,
    townActiveVivariumCount(state.tiles, town, ownerId)
  );
};
