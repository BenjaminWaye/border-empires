// Builds the sim-computed half of GET /api/activity's response (see
// packages/game-domain/src/activity-dashboard-types.ts for the shared
// ActivityDashboardSnapshot shape and simulation-service.ts's
// GetActivityDashboard RPC handler, which is the only caller). The gateway
// merges this with its own social-state views (alliances/breaks/truces) and
// the existing leaderboard to produce the full response --
// activity-api-response.ts in apps/realtime-gateway.
import type { ActivityDashboardSnapshot } from "@border-empires/game-domain";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";

import {
  computeBiggestSwing24h,
  computeFrontlineHotspots,
  computeTerritoryMomentum,
  computeWars,
  orderedPairKey
} from "../territory-flip-log/territory-flip-log-aggregations.js";
import type { TerritoryFlip } from "../territory-flip-log/territory-flip-log.js";
import { computeFortificationRanking, type FortificationRankingTile } from "../fortification/fortification-ranking.js";
import { computeTopMilitaryBuilder24h } from "../military-build-log/military-build-log-aggregations.js";
import type { MilitaryBuild } from "../military-build-log/military-build-log.js";
import { computeBiggestBattle24h, computeFiercestAttacker24h, computeManpowerLostTotal24h, computeToughestTarget24h } from "../combat-manpower-log/combat-manpower-log-aggregations.js";
import type { CombatManpowerLoss } from "../combat-manpower-log/combat-manpower-log.js";
import { BARBARIAN_PLAYER_ID } from "../ai/system-job-barbarian-planner.js";

/**
 * Active-alliance pair keys, mirrored sim-side on `DomainPlayer.allies` by
 * SYNC_ALLIANCE (see runtime.ts) -- so computeWars can exclude allied pairs
 * without a cross-process call into the gateway's social state.
 */
export const alliedPairKeysFromPlayers = (players: ReadonlyMap<string, DomainPlayer>): Set<string> => {
  const keys = new Set<string>();
  for (const [playerId, player] of players) {
    for (const allyId of player.allies) keys.add(orderedPairKey(playerId, allyId));
  }
  return keys;
};

export const buildActivityDashboardSnapshot = (input: {
  tiles: ReadonlyMap<string, DomainTileState>;
  players: ReadonlyMap<string, DomainPlayer>;
  flipLogEntries: readonly TerritoryFlip[];
  combatManpowerLogEntries: readonly CombatManpowerLoss[];
  /** Optional so callers that predate the military build log need not pass an empty list. */
  militaryBuildEntries?: readonly MilitaryBuild[];
  now: number;
}): ActivityDashboardSnapshot => {
  const fortificationTiles: FortificationRankingTile[] = [];
  const tilesOwnedBy = new Map<string, number>();
  for (const tile of input.tiles.values()) {
    fortificationTiles.push({ ownerId: tile.ownerId, fort: tile.fort });
    if (tile.ownerId) tilesOwnedBy.set(tile.ownerId, (tilesOwnedBy.get(tile.ownerId) ?? 0) + 1);
  }
  return {
    generatedAt: input.now,
    fortification: computeFortificationRanking(fortificationTiles),
    wars: computeWars(input.flipLogEntries, alliedPairKeysFromPlayers(input.players), BARBARIAN_PLAYER_ID),
    territoryMomentum: computeTerritoryMomentum(input.flipLogEntries, {
      excludeBarbarianId: BARBARIAN_PLAYER_ID,
      currentOwnerOf: (tileId) => input.tiles.get(tileId)?.ownerId
    }).map((entry) => ({ ...entry, tilesOwned: tilesOwnedBy.get(entry.playerId) ?? 0 })),
    biggestSwing24h: computeBiggestSwing24h(input.flipLogEntries, BARBARIAN_PLAYER_ID, (tileId) => input.tiles.get(tileId)?.ownerId),
    frontlineHotspots: computeFrontlineHotspots(input.flipLogEntries, input.combatManpowerLogEntries, BARBARIAN_PLAYER_ID),
    manpowerLost24h: computeManpowerLostTotal24h(input.combatManpowerLogEntries),
    biggestBattle24h: computeBiggestBattle24h(input.combatManpowerLogEntries, BARBARIAN_PLAYER_ID),
    fiercestAttacker24h: computeFiercestAttacker24h(input.combatManpowerLogEntries, BARBARIAN_PLAYER_ID),
    toughestTarget24h: computeToughestTarget24h(input.combatManpowerLogEntries, BARBARIAN_PLAYER_ID),
    topMilitaryBuilder24h: computeTopMilitaryBuilder24h(input.militaryBuildEntries ?? [], BARBARIAN_PLAYER_ID)
  };
};
