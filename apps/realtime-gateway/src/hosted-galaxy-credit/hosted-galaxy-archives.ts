// Folds open hosted sectors' crownings into the season archives the galaxy
// layer reads (galaxy-holdings.ts and everything built on it), so an open
// sector's winner holds a Planet and its other Houses their Outposts and
// Stipends exactly as a public contest's do.
//
// The galaxy finds an owner through the player id bound to an account on
// this server. A hosted sector names accounts by sign-in uid instead, so each
// is mapped on every read (a found binding is reused briefly,
// HOSTED_BINDING_TTL_MS): an account that has never signed in here has no
// player id yet, and its holding shows as unclaimed until it does.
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
 * How long a found account binding is reused. Every login's Duke check and
 * every galaxy tick reads the galaxy archives; without this each read would
 * look up every hosted House's account. Only found bindings are kept: an
 * account with none yet is looked up on every read, so a hosted winner who
 * signs in here for the first time holds their Planet on that same login.
 * Kept short because a binding can go (account deletion).
 */
export const HOSTED_BINDING_TTL_MS = 30_000;

/**
 * Credited hosted sectors as archive rows, built on every read from the
 * store's (cached) rows. The binding cache holds at most one entry per
 * account named in a credited crowning, so it is bounded by the store, and
 * entries past HOSTED_BINDING_TTL_MS are dropped on each read.
 */
export const createHostedArchiveRows = (deps: {
  store: HostedGalaxyCrowningStore;
  playerIdFor: PlayerIdForAccount;
  now?: () => number;
}): (() => Promise<SeasonArchiveRow[]>) => {
  const now = deps.now ?? Date.now;
  const found = new Map<string, { playerId: string; at: number }>();
  return async () => {
    const credited = await deps.store.list();
    if (credited.length === 0) return [];
    const at = now();
    for (const [authUid, binding] of found) if (at - binding.at >= HOSTED_BINDING_TTL_MS) found.delete(authUid);
    const playerIdFor: PlayerIdForAccount = async (authUid) => {
      const cached = found.get(authUid);
      if (cached) return cached.playerId;
      const playerId = await deps.playerIdFor(authUid);
      if (playerId !== undefined) found.set(authUid, { playerId, at });
      return playerId;
    };
    return Promise.all(credited.map((entry) => hostedCrowningArchiveRow(entry, playerIdFor)));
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
