import type { DomainTileState } from "@border-empires/game-domain";
import type { FiredSiegeEngines } from "../sovereign-siege-engine-strike/fired-siege-engines.js";
import type { ExploredTilesStore } from "../explored-tiles/explored-tiles-store.js";
import type { LostTile } from "../lost-tile-memory/lost-tile-memory.js";
import type { RememberedTilesStore } from "../remembered-tiles/remembered-tiles-store.js";
import { revealedResourceValueForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";
import type { RuntimePlayer } from "../runtime-types.js";
import { landlessCause, type RuntimePlayerStateUpdateContext } from "../runtime-player-state-update.js";
import type { FogMemory } from "./runtime-snapshot-sidecars.js";

export type FogMemoryContext = {
  exploredTiles: Pick<ExploredTilesStore, "encodedFor" | "mark">;
  rememberedTiles: Pick<RememberedTilesStore, "wireFor" | "recall" | "rememberInSight">;
  firedSiegeEngines: Pick<FiredSiegeEngines, "rememberFor">;
  tiles: ReadonlyMap<string, DomainTileState>;
  players: ReadonlyMap<string, RuntimePlayer>;
  activityLogs: { lostTilesOf: (playerId: string) => LostTile[] };
  playerSummaries: ReadonlyMap<string, { territoryTileKeys: ReadonlySet<string> }>;
  causes: Pick<RuntimePlayerStateUpdateContext, "pendingRespawnNoticeFor" | "topCaptorOf">;
};

/**
 * What a SubscribePlayer reply carries beside the cached snapshot (subscribe-player-reply.ts withFogMemory),
 * worked out at reply time. `landless` uses the same rule as PLAYER_UPDATE (runtime-player-state-update.ts) and
 * reads the summary without creating one. The sim's subscribe cache merges PLAYER_UPDATE too, but this stamp
 * overwrites both fields, so a reply is never staler than the runtime.
 */
export const fogMemoryForPlayer = (ctx: FogMemoryContext, playerId: string): FogMemory => {
  ctx.firedSiegeEngines.rememberFor(playerId, ctx, ctx);
  const landless = (ctx.playerSummaries.get(playerId)?.territoryTileKeys.size ?? 0) === 0;
  return {
    exploredTiles: ctx.exploredTiles.encodedFor(playerId),
    lostTiles: ctx.activityLogs.lostTilesOf(playerId),
    rememberedTiles: ctx.rememberedTiles.wireFor(playerId, (resource) => revealedResourceValueForPlayer(resource, ctx.players.get(playerId))),
    landless,
    landlessCause: landless ? landlessCause(ctx.causes, playerId) : {}
  };
};
