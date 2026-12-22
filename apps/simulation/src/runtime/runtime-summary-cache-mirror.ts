import type { DomainTileState } from "@border-empires/game-domain";
import {
  addPendingSettlementToSummary,
  applyTileToPlayerSummary,
  removePendingSettlementFromSummary,
  removeTileFromPlayerSummary,
  type PendingSettlementRecord,
  type PlayerRuntimeSummary
} from "../player-runtime-summary.js";
import { incrementalAdd, incrementalRemove, type PlannerTileKeysCacheEntry } from "../planner-tile-keys-cache.js";

// Extracted from runtime.ts (500-line source budget, AGENTS.md): the runtime's
// tile-write and pending-settlement hooks into each player's runtime summary.
// Every summary mutation is mirrored into the planner's per-player tile-key
// cache (O(1)) and marks the player's planner tile collection dirty, so the
// summary and the cache never drift apart.

export type SummaryCacheMirrorDeps = {
  readonly summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  readonly plannerTileKeyCacheByPlayer: ReadonlyMap<string, PlannerTileKeysCacheEntry>;
  readonly pendingSettlementsByTile: Map<string, PendingSettlementRecord>;
  readonly markPlannerPlayerTileCollectionDirty: (playerId: string) => void;
};

export type SummaryCacheMirror = {
  readonly applyTile: (tileKey: string, tile: DomainTileState) => void;
  readonly removeTile: (tileKey: string, tile: DomainTileState) => void;
  readonly addPendingSettlement: (record: PendingSettlementRecord) => void;
  readonly removePendingSettlement: (tileKey: string) => PendingSettlementRecord | undefined;
};

export const createSummaryCacheMirror = (deps: SummaryCacheMirrorDeps): SummaryCacheMirror => ({
  applyTile: (tileKey, tile) => {
    if (!tile.ownerId) return;
    applyTileToPlayerSummary(deps.summaryForPlayer(tile.ownerId), tileKey, tile);
    const cacheEntry = deps.plannerTileKeyCacheByPlayer.get(tile.ownerId);
    if (cacheEntry) {
      incrementalAdd(cacheEntry.territory, tileKey);
      if (tile.ownershipState === "FRONTIER") incrementalAdd(cacheEntry.frontier, tileKey);
    }
    deps.markPlannerPlayerTileCollectionDirty(tile.ownerId);
  },
  removeTile: (tileKey, tile) => {
    if (!tile.ownerId) return;
    removeTileFromPlayerSummary(deps.summaryForPlayer(tile.ownerId), tileKey, tile);
    const cacheEntry = deps.plannerTileKeyCacheByPlayer.get(tile.ownerId);
    if (cacheEntry) {
      incrementalRemove(cacheEntry.territory, tileKey);
      incrementalRemove(cacheEntry.frontier, tileKey);
    }
    deps.markPlannerPlayerTileCollectionDirty(tile.ownerId);
  },
  addPendingSettlement: (record) => {
    deps.pendingSettlementsByTile.set(record.tileKey, record);
    addPendingSettlementToSummary(deps.summaryForPlayer(record.ownerId), record);
    const cacheEntry = deps.plannerTileKeyCacheByPlayer.get(record.ownerId);
    if (cacheEntry) incrementalAdd(cacheEntry.pendingSettlement, record.tileKey);
    deps.markPlannerPlayerTileCollectionDirty(record.ownerId);
  },
  removePendingSettlement: (tileKey) => {
    const record = deps.pendingSettlementsByTile.get(tileKey);
    if (!record) return undefined;
    deps.pendingSettlementsByTile.delete(tileKey);
    removePendingSettlementFromSummary(deps.summaryForPlayer(record.ownerId), tileKey);
    const cacheEntry = deps.plannerTileKeyCacheByPlayer.get(record.ownerId);
    if (cacheEntry) incrementalRemove(cacheEntry.pendingSettlement, tileKey);
    deps.markPlannerPlayerTileCollectionDirty(record.ownerId);
    return record;
  }
});
