// A hosted sector's crowning as the main gateway's galaxy needs it
// (docs/sector-map-plan.md §8, "Galaxy credit"): the winner and every Outpost
// and Stipend, each named by its account (sign-in uid), since player ids mean
// nothing on another server. The hosting service reads it from
// GET /admin/hosted/crowning and credits it to the galaxy for an open sector.
import type { CurrentSeasonSummary } from "@border-empires/sim-protocol";
import { parseHostedGalaxyCrowning, type HostedGalaxyCrowning } from "@border-empires/shared";

export type HostedCrowningDeps = {
  sectorId: string;
  getCurrentSeasonSummary: () => Promise<CurrentSeasonSummary>;
  /** The account bound to a player id on this server; undefined for AI Houses and anyone who never signed in. */
  authUidForPlayer: (playerId: string) => Promise<string | undefined>;
};

/** Undefined until the contest has ended with a winner. */
export const readHostedCrowning = async (deps: HostedCrowningDeps): Promise<HostedGalaxyCrowning | undefined> => {
  const summary = await deps.getCurrentSeasonSummary();
  const winner = summary.seasonWinner;
  if (summary.status !== "ended" || !winner) return undefined;
  const withUid = async (playerId: string): Promise<{ authUid?: string }> => {
    const authUid = await deps.authUidForPlayer(playerId);
    return authUid ? { authUid } : {};
  };
  const galaxyTiers = await Promise.all((summary.seasonGalaxyTiers ?? []).map(async (tier) => ({
    ...(await withUid(tier.playerId)),
    playerId: tier.playerId,
    playerName: tier.playerName,
    tier: tier.tier,
    ...(tier.specialization ? { specialization: tier.specialization } : {}),
    ...(tier.influence !== undefined ? { influence: tier.influence } : {})
  })));
  // Through the same parser the main gateway applies, so this server never offers what would be refused there.
  return parseHostedGalaxyCrowning({
    sectorId: deps.sectorId,
    seasonId: summary.seasonId,
    crownedAt: winner.crownedAt,
    endedAt: summary.endedAt ?? winner.crownedAt,
    winner: { ...(await withUid(winner.playerId)), playerId: winner.playerId, playerName: winner.playerName, objectiveId: winner.objectiveId, objectiveName: winner.objectiveName },
    galaxyTiers
  });
};
