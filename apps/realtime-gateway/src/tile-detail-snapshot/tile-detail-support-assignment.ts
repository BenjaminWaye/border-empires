// Which town a support tile serves, for the gateway's snapshot tiles. A tile in
// two towns' rings serves only one of them (isPreferredSupportTown), the same
// rule as the sim's supportTileBelongsToTown (apps/simulation/src/live-support-tile-assignment.ts,
// economy-network-support-ring.ts). Used where the gateway must not credit a
// town with a neighbour's structure, e.g. the Census Hall tier-upgrade discount
// (Playtest Run 7 review: the quote gave a discount the sim then didn't).
import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";
import {
  hasWideSupportRing,
  isPreferredSupportTown,
  supportRingCandidates,
  supportRingRadiusForTier,
  townHasCensusHallDiscount,
  wideSupportRingScanRadiusFor
} from "@border-empires/shared";

type SnapshotTile = PlayerSubscriptionSnapshot["tiles"][number];

const parseJson = <T>(value: string | undefined): T | undefined => {
  if (!value) return undefined;
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
};

/** A town tile's tier: the flat field, else the tier inside townJson (as tile-detail-snapshot.ts reads it); undefined off towns. */
export const snapshotTownTier = (tile: SnapshotTile | undefined): string | undefined => {
  if (!tile) return undefined;
  if (tile.townPopulationTier) return tile.townPopulationTier;
  if (!tile.townType && !tile.townJson) return undefined;
  return parseJson<{ populationTier?: string }>(tile.townJson)?.populationTier;
};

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
    (t) => (t.ownershipState === "SETTLED" && hasWideSupportRing(snapshotTownTier(t)) ? t.ownerId : undefined)
  );
  for (const { tile: candidate, dx, dy } of supportRingCandidates(tilesByKey, supportTile.x, supportTile.y, scanRadius)) {
    if (candidate.ownerId !== ownerId || candidate.ownershipState !== "SETTLED") continue;
    const tier = snapshotTownTier(candidate);
    if (!tier || tier === "SETTLEMENT") continue;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    if (distance > supportRingRadiusForTier(tier)) continue;
    const next = { x: candidate.x, y: candidate.y, distance };
    if (isPreferredSupportTown(next, assigned)) assigned = next;
  }
  return assigned?.x === townX && assigned.y === townY;
};

/** The Census Hall tier-upgrade discount, by the rule the sim charges with (townHasCensusHallDiscount). */
export const snapshotTownHasCensusHallDiscount = (tilesByKey: ReadonlyMap<string, SnapshotTile>, ownerId: string, x: number, y: number): boolean =>
  townHasCensusHallDiscount(tilesByKey, x, y, snapshotTownTier(tilesByKey.get(`${x},${y}`)), (support) => {
    if (support.ownerId !== ownerId || support.ownershipState !== "SETTLED") return false;
    const structure = parseJson<{ type?: string; status?: string; ownerId?: string }>(support.economicStructureJson);
    return structure?.type === "CENSUS_HALL" && structure.status === "active" && (structure.ownerId ?? ownerId) === ownerId &&
      snapshotSupportTileBelongsToTown(support, x, y, ownerId, tilesByKey);
  });
