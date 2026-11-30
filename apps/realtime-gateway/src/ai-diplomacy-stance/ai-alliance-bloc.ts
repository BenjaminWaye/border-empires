// Realms (Houses joined by oaths of fealty) and the Diplomatic Dominance
// victory: a realm that controls enough land wins for its top liege
// (diplomatic-dominance-leader.ts). Whether an AI swears into, or stays in, a
// realm near that line is a survival-versus-ambition weighing
// (ai-fealty-survival.ts); this file sizes the realms it reads.
//
// Sizes compare leaderboard tile counts. "How close to winning" uses the
// victory check's own numbers from the season summary: each member's weighted
// controlled tiles against the world's LAND tiles. When those are missing (a
// summary saved before they existed) the AI can't weigh an oath and says so,
// and never leaves one on a guess.
import { FEALTY_LEAVE_HYSTERESIS, FEALTY_THREAT_STRENGTH_RATIO, leaderboardPlace, weighFealtySurvival, type FealtyRealmSizes, type FealtySurvivalVerdict } from "./ai-fealty-survival.js";

export type AllyLookup = (playerId: string) => readonly string[];
export type TileLookup = (playerId: string) => number;
export type LeaderboardTiles = ReadonlyArray<{ id: string; tiles: number }>;
/** The season summary's Dominance numbers (see CurrentSeasonSummary.landTileCount / dominanceTilesByPlayerId). */
export type DominanceTotals = { landTileCount?: number; dominanceTilesByPlayerId?: Readonly<Record<string, number>> };
/** Leaderboard sizes plus the Dominance numbers (absent: unknown, so blocs are always judged strictly). */
export type SeasonSizes = DominanceTotals & { tiles: LeaderboardTiles };
/** How the victory check sizes a bloc: members' weighted controlled tiles against the world's land. */
export type DominanceSizing = { landTileCount: number; dominanceTilesOf: TileLookup };

/** undefined when the summary lacks either number: callers then can't weigh an oath. */
export const dominanceSizingFor = (totals: DominanceTotals | undefined): DominanceSizing | undefined => {
  const landTileCount = totals?.landTileCount;
  const byPlayer = totals?.dominanceTilesByPlayerId;
  if (!byPlayer || landTileCount === undefined || !(landTileCount > 0)) return undefined;
  return { landTileCount, dominanceTilesOf: (playerId) => byPlayer[playerId] ?? 0 };
};

const realmTiles = (members: Iterable<string>, tilesOf: TileLookup): number => {
  let total = 0;
  for (const playerId of members) total += tilesOf(playerId);
  return total;
};

/**
 * Tile counts from the leaderboard, or undefined when it can't vouch for the
 * AI's own size (empty, or the AI isn't on it): callers then neither join nor
 * leave an alliance on a guess. Players missing from a populated leaderboard
 * are inactive and genuinely hold no land.
 */
export const tileLookupFor = (entries: LeaderboardTiles, aiPlayerId: string): TileLookup | undefined => {
  const tiles = new Map<string, number>();
  for (const entry of entries) tiles.set(entry.id, entry.tiles);
  if (!tiles.has(aiPlayerId)) return undefined;
  return (playerId) => tiles.get(playerId) ?? 0;
};

/** Every player reachable through alliances from `startId`, never passing through `excludeId`. */
export const allianceBloc = (startId: string, alliesOf: AllyLookup, excludeId?: string): Set<string> => {
  const bloc = new Set<string>([startId]);
  const queue = [startId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const ally of alliesOf(current)) {
      if (ally === excludeId || bloc.has(ally)) continue;
      bloc.add(ally);
      queue.push(ally);
    }
  }
  return bloc;
};

/**
 * What the weighing reads about the AI swearing into the requester's realm, or undefined when the
 * leaderboard can't vouch for the AI or the Dominance numbers are missing.
 */
export const fealtyRealmSizes = (input: {
  aiPlayerId: string;
  requesterId: string;
  alliesOf: AllyLookup;
  tiles: LeaderboardTiles;
  dominance: DominanceSizing | undefined;
  /** The AI's land touches one of these Houses (the requester's realm). */
  bordersAny: (members: ReadonlySet<string>) => boolean;
}): FealtyRealmSizes | undefined => {
  const tilesOf = tileLookupFor(input.tiles, input.aiPlayerId);
  if (!tilesOf || !input.dominance) return undefined;
  const requesterRealm = allianceBloc(input.requesterId, input.alliesOf, input.aiPlayerId);
  const aiRealm = allianceBloc(input.aiPlayerId, input.alliesOf, input.requesterId);
  const merged = new Set([...requesterRealm, ...aiRealm]);
  return {
    mergedShare: realmTiles(merged, input.dominance.dominanceTilesOf) / input.dominance.landTileCount,
    aiRealmTiles: realmTiles(aiRealm, tilesOf),
    requesterRealmTiles: realmTiles(requesterRealm, tilesOf),
    ...leaderboardPlace(input.tiles, input.aiPlayerId),
    bordersRealm: input.bordersAny(requesterRealm)
  };
};

/**
 * The AI's lieges whose realm it should now leave, with the verdict behind each. Only an oath the AI
 * swore is re-weighed: a liege's own realm is its own to win. The review has no map view, so it assumes
 * the AI still borders its liege's realm and is still outmatched by it, and judges land; refusing needs
 * FEALTY_LEAVE_HYSTERESIS more.
 */
export const alliancesAiShouldLeave = (
  aiPlayerId: string,
  alliesOf: AllyLookup,
  isLiegeOf: (allyId: string) => boolean,
  tiles: LeaderboardTiles,
  dominance: DominanceSizing | undefined
): Array<{ allyId: string; verdict: FealtySurvivalVerdict }> => {
  const tilesOf = tileLookupFor(tiles, aiPlayerId);
  if (!tilesOf || !dominance) return [];
  const mergedShare = realmTiles(allianceBloc(aiPlayerId, alliesOf), dominance.dominanceTilesOf) / dominance.landTileCount;
  const place = leaderboardPlace(tiles, aiPlayerId);
  const leaving: Array<{ allyId: string; verdict: FealtySurvivalVerdict }> = [];
  for (const allyId of alliesOf(aiPlayerId)) {
    if (!isLiegeOf(allyId)) continue;
    const verdict = weighFealtySurvival({
      sizes: {
        mergedShare,
        aiRealmTiles: realmTiles(allianceBloc(aiPlayerId, alliesOf, allyId), tilesOf),
        requesterRealmTiles: realmTiles(allianceBloc(allyId, alliesOf, aiPlayerId), tilesOf),
        ...place,
        bordersRealm: true
      },
      // Strength isn't known here either: assume the liege still outmatches it, as when it swore (a
      // surrender counted it), so an unseen point never tips a standing oath into a walk-out.
      aiToRequesterStrength: 1 / FEALTY_THREAT_STRENGTH_RATIO,
      aiLosingWar: false,
      margin: FEALTY_LEAVE_HYSTERESIS
    });
    if (!verdict.swear) leaving.push({ allyId, verdict });
  }
  return leaving;
};
