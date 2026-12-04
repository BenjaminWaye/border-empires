// Folds open hosted sectors' crownings into the season archives the galaxy
// layer reads (galaxy-holdings.ts and everything built on it), so an open
// sector's winner holds a Planet and its other Houses their Outposts and
// Stipends exactly as a public contest's do.
//
// The galaxy finds an owner through the player id bound to an account on
// this server. A hosted sector names accounts by sign-in uid instead, so each
// is mapped when the rows are built (reused briefly, HOSTED_ARCHIVE_ROWS_TTL_MS):
// an account that has never signed in here has no player id yet, and its
// holding shows as unclaimed until it does.
import type { SeasonArchiveRow, SeasonGalaxyTierSnapshot } from "@border-empires/sim-protocol";
import { hostedGalaxySeasonId, isSeasonalAiPlayerId } from "@border-empires/shared";

import type { HostedGalaxyCrowningStore, StoredHostedCrowning } from "./hosted-galaxy-crowning-store.js";

export type PlayerIdForAccount = (authUid: string) => Promise<string | undefined>;

/** A placeholder no binding ever has: the holding reads as unclaimed until the account signs in here. */
const unboundPlayerId = (sectorId: string, player: { authUid?: string; playerId: string }): string =>
  player.authUid ? `hosted-account:${player.authUid}` : `hosted-player:${sectorId}:${player.playerId}`;

const localPlayerId = async (sectorId: string, player: { authUid?: string; playerId: string }, playerIdFor: PlayerIdForAccount): Promise<string> => {
  // AI Houses keep their seasonal id: AI Dukes are keyed by it and the Sector (galaxy-holdings.ts).
  if (!player.authUid && isSeasonalAiPlayerId(player.playerId)) return player.playerId;
  const bound = player.authUid ? await playerIdFor(player.authUid) : undefined;
  return bound ?? unboundPlayerId(sectorId, player);
};

export const hostedCrowningArchiveRow = async (entry: StoredHostedCrowning, playerIdFor: PlayerIdForAccount): Promise<SeasonArchiveRow> => {
  const { crowning } = entry;
  const galaxyTiers: SeasonGalaxyTierSnapshot[] = await Promise.all(crowning.galaxyTiers.map(async (tier) => ({
    playerId: await localPlayerId(crowning.sectorId, tier, playerIdFor),
    playerName: tier.playerName,
    tier: tier.tier,
    ...(tier.specialization ? { specialization: tier.specialization } : {}),
    ...(tier.influence !== undefined ? { influence: tier.influence } : {})
  })));
  return {
    seasonId: hostedGalaxySeasonId(crowning.sectorId),
    seasonSequence: entry.afterSeasonSequence,
    endedAt: crowning.endedAt,
    updatedAt: entry.receivedAt,
    winner: {
      playerId: await localPlayerId(crowning.sectorId, crowning.winner, playerIdFor),
      playerName: crowning.winner.playerName,
      crownedAt: crowning.crownedAt,
      objectiveId: crowning.winner.objectiveId,
      objectiveName: crowning.winner.objectiveName
    },
    galaxyTiers,
    mostTerritory: [],
    mostPoints: [],
    longestSurvivalMs: [],
    replayEvents: []
  };
};

/**
 * How long resolved hosted rows are reused. Every login's Duke check and
 * every galaxy tick reads the galaxy archives; without this each read would
 * look up every hosted House's account. A new credit is shown at once (the
 * store only grows, so a longer list is a new credit); an account that signs
 * in here for the first time is matched to its holding within this window.
 */
export const HOSTED_ARCHIVE_ROWS_TTL_MS = 30_000;

/** Credited hosted sectors as archive rows, reused for HOSTED_ARCHIVE_ROWS_TTL_MS. One entry: the latest list. */
export const createHostedArchiveRows = (deps: {
  store: HostedGalaxyCrowningStore;
  playerIdFor: PlayerIdForAccount;
  now?: () => number;
}): (() => Promise<SeasonArchiveRow[]>) => {
  const now = deps.now ?? Date.now;
  let memo: { count: number; at: number; rows: SeasonArchiveRow[] } | undefined;
  return async () => {
    const credited = await deps.store.list();
    if (credited.length === 0) return [];
    const at = now();
    if (memo && memo.count === credited.length && at - memo.at < HOSTED_ARCHIVE_ROWS_TTL_MS) return memo.rows;
    const rows = await Promise.all(credited.map((entry) => hostedCrowningArchiveRow(entry, deps.playerIdFor)));
    memo = { count: credited.length, at, rows };
    return rows;
  };
};

/** The public contests' archives, then every credited hosted sector's. */
export const createGalaxyArchiveSource = (deps: {
  listSeasonArchives: () => Promise<SeasonArchiveRow[]>;
  hostedRows: () => Promise<SeasonArchiveRow[]>;
}): (() => Promise<SeasonArchiveRow[]>) =>
  async () => {
    const [archives, hosted] = await Promise.all([deps.listSeasonArchives(), deps.hostedRows()]);
    return hosted.length === 0 ? archives : [...archives, ...hosted];
  };
