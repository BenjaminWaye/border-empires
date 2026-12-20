// Which town a wire-shaped support tile serves, and the Census Hall discount built on it. Split out of
// live-town-summary.ts (500-line cap). The DomainTileState twin is economy-network-support-ring.ts.
import { hasWideSupportRing, isPreferredSupportTown, supportRingCandidates, supportRingRadiusForTier, townHasCensusHallDiscount, wideSupportRingScanRadiusFor } from "@border-empires/shared";
import { parseStructure, type RuntimeState } from "./snapshot-tile-cache.js";

export const supportTileBelongsToTown = (
  supportTile: RuntimeState["tiles"][number],
  townX: number,
  townY: number,
  ownerId: string,
  tilesByKey: ReadonlyMap<string, RuntimeState["tiles"][number]>
): boolean => {
  let assignedTown: RuntimeState["tiles"][number] | undefined;
  let assignedDistance = 0;
  // See the matching comment in economy-network-support-ring.ts's
  // supportTileBelongsToTown -- only scan the wider distance-2 shell when
  // supportTile is actually within range of one of this player's real
  // GREAT_CITY/METROPOLIS towns, not merely because they own one somewhere.
  const scanRadius = wideSupportRingScanRadiusFor(
    tilesByKey,
    ownerId,
    supportTile.x,
    supportTile.y,
    (t) => (t.ownershipState === "SETTLED" && Boolean(t.townType) && hasWideSupportRing(t.townPopulationTier) ? t.ownerId : undefined)
  );
  for (const { tile: candidate, dx, dy } of supportRingCandidates(tilesByKey, supportTile.x, supportTile.y, scanRadius)) {
    if (candidate.ownerId !== ownerId || candidate.ownershipState !== "SETTLED") continue;
    if (!candidate.townType || candidate.townPopulationTier === "SETTLEMENT") continue;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    if (distance > supportRingRadiusForTier(candidate.townPopulationTier)) continue;
    if (isPreferredSupportTown({ x: candidate.x, y: candidate.y, distance }, assignedTown && { x: assignedTown.x, y: assignedTown.y, distance: assignedDistance })) {
      assignedTown = candidate;
      assignedDistance = distance;
    }
  }
  return assignedTown?.x === townX && assignedTown.y === townY;
};

// The Census Hall discount by the rule the charge uses (townHasCensusHallDiscount): never the town's own tile,
// unlike live-town-summary.ts's hasSupportedStructure (Review of PR 3356: the quote said 30 where the charge was 40).
export const censusHallDiscountFor = (
  town: RuntimeState["tiles"][number],
  populationTier: string,
  ownerId: string,
  tilesByKey: ReadonlyMap<string, RuntimeState["tiles"][number]>
): boolean =>
  townHasCensusHallDiscount(tilesByKey, town.x, town.y, populationTier, (support) => {
    if (support.ownerId !== ownerId || support.ownershipState !== "SETTLED") return false;
    const structure = parseStructure<{ type?: string; status?: string; ownerId?: string }>(support.economicStructureJson);
    return structure?.type === "CENSUS_HALL" && structure.status === "active" && (structure.ownerId ?? ownerId) === ownerId &&
      supportTileBelongsToTown(support, town.x, town.y, ownerId, tilesByKey);
  });
