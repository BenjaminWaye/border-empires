// The biota outlook for one of the player's towns at its next tier, from client state: the listed supply, the
// developed biota sites, and the town's own active Vivaria at that tier, counted as the simulation counts them
// (countSupportedStructures: the town tile and the support tiles assigned to it). The next tier's ring can be wider
// (a City's is radius 2, a Town's 1) and the assignment changes with it (a nearer or tied town now loses tiles to
// it), so the count is taken with the town already at the next tier.
import { supportRingCandidates, supportRingRadiusForTier, type PopulationTier } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import type { Tile } from "../client-types.js";
import { nextTierBiotaShortfall, type NextTierBiotaShortfall } from "./client-town-biota-forecast.js";

const activeVivarium = (tile: Tile | undefined, ownerId: string): boolean =>
  tile?.ownerId === ownerId && tile.ownershipState === "SETTLED" && tile.economicStructure?.type === "VIVARIUM" && tile.economicStructure.ownerId === ownerId && tile.economicStructure.status === "active";

/** `tiles` with one tile replaced, without copying the map (support-ring lookups only call get). */
const withTile = (tiles: ReadonlyMap<string, Tile>, key: string, tile: Tile): ReadonlyMap<string, Tile> =>
  new Proxy(tiles as Map<string, Tile>, {
    get(target, prop) {
      if (prop === "get") return (k: string) => (k === key ? tile : target.get(k));
      if (prop === "has") return (k: string) => k === key || target.has(k);
      const value: unknown = Reflect.get(target, prop, target);
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    }
  });

/** Active Vivaria supporting `town`, at `tier` when given (default: its current tier). */
export const townActiveVivariumCount = (tiles: ReadonlyMap<string, Tile>, town: Tile, ownerId: string, tier?: PopulationTier): number => {
  const atTier = tier && town.town && town.town.populationTier !== tier ? { ...town, town: { ...town.town, populationTier: tier } } : town;
  const view = atTier === town ? tiles : withTile(tiles, `${town.x},${town.y}`, atTier);
  let count = activeVivarium(town, ownerId) ? 1 : 0;
  for (const { tile } of supportRingCandidates(view, town.x, town.y, supportRingRadiusForTier(atTier.town?.populationTier))) {
    if (!activeVivarium(tile, ownerId)) continue;
    const assigned = assignedTownForSupportTile(view, tile, ownerId);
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
    townActiveVivariumCount(state.tiles, town, ownerId, targetTier)
  );
};
