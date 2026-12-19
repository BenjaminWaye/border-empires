// Which town a support tile serves, for the gateway's snapshot tiles. A tile in
// two towns' rings serves only one of them (isPreferredSupportTown), the same
// rule as the sim's supportTileBelongsToTown (apps/simulation/src/live-town-summary.ts,
// economy-network-support-ring.ts). Used where the gateway must not credit a
// town with a neighbour's structure, e.g. the Census Hall tier-upgrade discount
// (Playtest Run 7 review: the quote gave a discount the sim then didn't).
import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";
import { hasWideSupportRing, isPreferredSupportTown, supportRingCandidates, supportRingRadiusForTier, wideSupportRingScanRadiusFor } from "@border-empires/shared";

type SnapshotTile = PlayerSubscriptionSnapshot["tiles"][number];

export const snapshotSupportTileBelongsToTown = (
  supportTile: SnapshotTile,
  townX: number,
  townY: number,
  ownerId: string,
  tilesByKey: ReadonlyMap<string, SnapshotTile>
): boolean => {
  let assigned: { x: number; y: number; distance: number } | undefined;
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
    const next = { x: candidate.x, y: candidate.y, distance };
    if (isPreferredSupportTown(next, assigned)) assigned = next;
  }
  return assigned?.x === townX && assigned.y === townY;
};
