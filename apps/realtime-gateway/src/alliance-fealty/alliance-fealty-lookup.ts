// Who is liege in an alliance offer that names no side (an older client, an
// AI counter with no record), and in a bond stored before every treaty had a
// liege (social-state-legacy-lieges.ts): the larger House on the season
// leaderboard's garrisoned tiles, the count the client's Diplomacy list shows.
// The leaderboard is the one AI diplomacy already caches
// (season-leaderboard-cache.ts). A House missing from it counts as 0 tiles,
// and a tie goes to the id that sorts first (allianceFealtyFromTiles), so the
// answer is always one of the two Houses.
import { allianceFealtyFromTiles } from "@border-empires/shared";

import type { SeasonSizes } from "../ai-diplomacy-stance/ai-alliance-bloc.js";
import type { SocialFealtyLookup } from "../social-state/social-state-types.js";

export const fealtyLookupFromSizes = (latest: () => SeasonSizes | undefined): SocialFealtyLookup => (fromPlayerId, toPlayerId) => {
  const entries = latest()?.tiles ?? [];
  const tilesOf = (playerId: string): number | undefined => entries.find((entry) => entry.id === playerId)?.tiles;
  return allianceFealtyFromTiles({ id: fromPlayerId, tiles: tilesOf(fromPlayerId) }, { id: toPlayerId, tiles: tilesOf(toPlayerId) });
};
