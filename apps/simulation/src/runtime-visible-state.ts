import { nextManpowerBatchAmount } from "./runtime-manpower.js";
import { districtOverlayProjection } from "./town-district/town-district-projection.js";
import { coinIncomeAdjustmentsInSnapshot } from "./coin-income-adjustments/coin-income-adjustments.js";
import type { PlayerUpdateEconomySnapshot } from "./player-update-economy/player-update-economy.js";
import type { ManpowerBreakdown } from "@border-empires/sim-protocol";
import { afcPlayerExportFields } from "./afc-specializations/afc-player-export.js";
import type { DomainTileState } from "@border-empires/game-domain";
import {
  autoSettlePrefsForOutput,
  WORLD_HEIGHT,
  WORLD_WIDTH
} from "@border-empires/shared";
import type { VisibilityAuditSample } from "./tile-delta-visibility-filter.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import type { DockRouteDefinition } from "./dock-network/dock-network.js";
import type { PlayerRuntimeSummary } from "./player-runtime-summary.js";
import { activeDevelopmentProcessCountForSummary, cloneStrategicProduction, waypointQueueWireEntries, type PendingSettlementRecord } from "./player-runtime-summary.js";
import { toPersistedDevQueueEntries } from "./runtime-dev-queue-restore.js";
import { revealedResourceValueForPlayer, visionRadiusBonusForPlayer } from "./tech-domain-bridge/tech-domain-bridge.js";
import type {
  LockRecord,
  RuntimePlayer,
  RuntimeTileYieldEconomyContext,
  SimulationTileWireDelta,
  StrategicResourceKey
} from "./runtime-types.js";
import type { RuntimeExportState } from "./runtime-state-export.js";
import type { RuntimeVisibilityClassification } from "./runtime-visibility-classifier.js";
import { overlayJsonFieldsFromTile, townWireFields, waystationRewardHiddenFromViewer } from "./tile-overlay-fields/tile-overlay-fields.js";

type VisibilityPlayerProjectionDeps = {
  supplyStateForPlayer?: (id: string) => import("@border-empires/shared").ResourceSupplyPlayerState;
  players: ReadonlyMap<string, RuntimePlayer>;
  relicMapHintsForPlayer?: (id: string) => import("@border-empires/shared").RelicMapHint[];
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  applyManpowerRegen: (player: RuntimePlayer) => void;
  refreshManpowerOnly: (player: RuntimePlayer) => void;
  incomePerMinuteForPlayer: (playerId: string) => number;
  cachedEconomySnapshot: (player: RuntimePlayer) => { strategicProductionPerMinute: Record<StrategicResourceKey, number> } & Pick<PlayerUpdateEconomySnapshot, "economyBreakdown">;
  playerManpowerCap: (player: RuntimePlayer) => number;
  playerManpowerRegenPerMinute: (player: RuntimePlayer) => number;
  playerLogisticsThroughputPerMinute: (player: RuntimePlayer) => number;
  playerManpowerBreakdown: (player: RuntimePlayer) => ManpowerBreakdown;
};

type VisibleStateSharedDeps = VisibilityPlayerProjectionDeps & {
  tiles: ReadonlyMap<string, DomainTileState>;
  locksByCommandId: ReadonlyMap<string, LockRecord>;
  pendingSettlementsByTile: ReadonlyMap<string, PendingSettlementRecord>;
  docks: readonly DockRouteDefinition[];
  playerYieldCollectionEpochByPlayer: ReadonlyMap<string, number>;
  terrainEpoch: number;
  classifyVisibilityForPlayer: (playerId: string) => RuntimeVisibilityClassification;
  emitVisibilityAudit: (
    playerId: string,
    tile: { x: number; y: number; ownerId?: string | undefined },
    tileKey: string,
    redacted: boolean,
    classification: RuntimeVisibilityClassification
  ) => void;
  /** Seed sparse-delta baseline for every visible tile so command/tick deltas
   *  do not emit spurious null fields on first emission. */
  seedLastEmitted?: (tileKey: string, tile: DomainTileState) => void;
  /**
   * Current persistent-border reach owner at (x, y), if any — see
   * runtime-aether-bridge-reach.ts's reachBorderOwnerAt. Must be sourced from
   * the SAME reachBorder read that feeds seedLastEmitted above: seedLastEmitted
   * marks this tile's reachOwnerId as already-sent in the sparse-delta cache
   * at connect time, so if this export omits it, the field would never reach
   * the client at all — the cache would believe it already had, forever.
   */
  reachBorderOwnerAt: (x: number, y: number) => string | undefined;
};

export function emitVisibilityAudit(input: {
  onVisibilityAudit: ((sample: VisibilityAuditSample) => void) | undefined;
  playerId: string;
  tile: { x: number; y: number; ownerId?: string | undefined };
  tileKey: string;
  redacted: boolean;
  classification: RuntimeVisibilityClassification;
}): void {
  const onVisibilityAudit = input.onVisibilityAudit;
  if (!onVisibilityAudit) return;
  if (!input.tile.ownerId || input.classification.allyAndSelfIds.has(input.tile.ownerId)) return;
  const reasons: string[] = [...input.classification.coverageReasonsForTile(input.tileKey)];
  if (input.classification.lockOriginKeys.has(input.tileKey)) reasons.push("lock-origin");
  if (input.classification.dockRevealKeys.has(input.tileKey)) reasons.push("dock-reveal");
  if (input.classification.lockTargetOnlyKeys.has(input.tileKey)) reasons.push("lock-target");
  onVisibilityAudit({
    playerId: input.playerId,
    tileKey: input.tileKey,
    x: input.tile.x,
    y: input.tile.y,
    ownerId: input.tile.ownerId,
    reasons,
    redacted: input.redacted
  });
}

export function exportVisibleStateForPlayer(
  input: VisibleStateSharedDeps & { playerId: string }
): RuntimeExportState {
  const classification = input.classifyVisibilityForPlayer(input.playerId);
  const { lockTargetOnlyKeys, visibleKeys, allyAndSelfIds } = classification;

  return {
    tiles: [...visibleKeys]
      .map((tileKey) => {
        const tile = input.tiles.get(tileKey);
        if (!tile) return null;
        input.seedLastEmitted?.(tileKey, tile);
        return visibleTileProjection(input, input.playerId, tile, lockTargetOnlyKeys, allyAndSelfIds, classification);
      })
      .filter((entry): entry is RuntimeExportState["tiles"][number] => entry !== null)
      .sort((left, right) => left.x - right.x || left.y - right.y),
    players: visiblePlayersProjection(input, input.playerId),
    ...visibleSharedState(input)
  };
}

export async function exportVisibleStateForPlayerAsync(
  input: VisibleStateSharedDeps & {
    playerId: string;
    yieldToEventLoop: () => Promise<void>;
  }
): Promise<RuntimeExportState> {
  // Yield before the vision expansion so that a login gRPC request can
  // complete its handshake before we enter the (potentially 100–500 ms)
  // classifyVisibilityForPlayer call.  The expansion is O(territory × r²) on
  // a cold cache miss (busted by every replaceTileState), so on an active game
  // the cache is almost always cold when a player logs in mid-tick.
  await input.yieldToEventLoop();
  const classification = input.classifyVisibilityForPlayer(input.playerId);
  // No yield here — the tile-chunk loop yields every TILE_CHUNK tiles anyway, so a
  // redundant setImmediate between classification and the loop only adds latency.
  const { lockTargetOnlyKeys, visibleKeys, allyAndSelfIds } = classification;

  const TILE_CHUNK = 2_000;
  const tiles: RuntimeExportState["tiles"] = [];
  let idx = 0;
  for (const tileKey of visibleKeys) {
    const tile = input.tiles.get(tileKey);
    if (tile) {
      input.seedLastEmitted?.(tileKey, tile);
      tiles.push(visibleTileProjection(input, input.playerId, tile, lockTargetOnlyKeys, allyAndSelfIds, classification));
    }
    idx += 1;
    if (idx % TILE_CHUNK === 0) await input.yieldToEventLoop();
  }
  tiles.sort((left, right) => left.x - right.x || left.y - right.y);
  await input.yieldToEventLoop();

  return {
    tiles,
    players: visiblePlayersProjection(input, input.playerId),
    ...visibleSharedState(input)
  };
}

export function exportTilesInAreaForPlayer(input: {
  playerId: string;
  centerX: number;
  centerY: number;
  radius: number;
  fullVisibility: boolean | undefined;
  tiles: ReadonlyMap<string, DomainTileState>;
  players: ReadonlyMap<string, RuntimePlayer>;
  tileDeltaFromState: (tile: DomainTileState, context?: RuntimeTileYieldEconomyContext, options?: { full?: boolean }) => SimulationTileWireDelta;
  tileYieldEconomyContextForPlayer: (player: RuntimePlayer) => RuntimeTileYieldEconomyContext;
  filterTileDeltasForPlayer: (tileDeltas: readonly SimulationTileWireDelta[], playerId: string) => SimulationTileWireDelta[];
}): SimulationTileWireDelta[] {
  const wrapX = (value: number): number => ((value % WORLD_WIDTH) + WORLD_WIDTH) % WORLD_WIDTH;
  const wrapY = (value: number): number => ((value % WORLD_HEIGHT) + WORLD_HEIGHT) % WORLD_HEIGHT;
  const tileOwner = input.tiles.get(simulationTileKey(wrapX(input.centerX), wrapY(input.centerY)))?.ownerId;
  const ownerForContext = tileOwner ? input.players.get(tileOwner) : undefined;
  const tileYieldContext = ownerForContext ? input.tileYieldEconomyContextForPlayer(ownerForContext) : undefined;
  const collected: SimulationTileWireDelta[] = [];
  const seen = new Set<string>();
  const r = Math.max(0, Math.floor(input.radius));
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      const x = wrapX(input.centerX + dx);
      const y = wrapY(input.centerY + dy);
      const tileKey = simulationTileKey(x, y);
      if (seen.has(tileKey)) continue;
      seen.add(tileKey);
      const tile = input.tiles.get(tileKey);
      if (!tile) continue;
      const delta = input.tileDeltaFromState(
        tile,
        tile.ownerId && ownerForContext && tile.ownerId === ownerForContext.id ? tileYieldContext : undefined,
        { full: true }
      );
      collected.push(input.fullVisibility
        ? {
            ...delta,
            ...(waystationRewardHiddenFromViewer(tile.waystation, input.playerId) ? { waystationJson: undefined } : {}),
            ...districtOverlayProjection(input.tiles, tile, () => true, input.playerId)
          }
        : delta);
    }
  }
  if (input.fullVisibility) return collected;
  return input.filterTileDeltasForPlayer(collected, input.playerId);
}

function visibleTileProjection(
  input: Pick<VisibleStateSharedDeps, "emitVisibilityAudit" | "players" | "reachBorderOwnerAt" | "tiles">,
  playerId: string,
  tile: DomainTileState,
  lockTargetOnlyKeys: ReadonlySet<string>,
  allyAndSelfIds: ReadonlySet<string>,
  classification: RuntimeVisibilityClassification
): RuntimeExportState["tiles"][number] {
  const tileKey = simulationTileKey(tile.x, tile.y);
  const isLockTargetOnly = lockTargetOnlyKeys.has(tileKey);
  const ownedByOther = Boolean(tile.ownerId) && !allyAndSelfIds.has(tile.ownerId as string);
  if (isLockTargetOnly && ownedByOther) {
    input.emitVisibilityAudit(playerId, tile, tileKey, true, classification);
    return { x: tile.x, y: tile.y, terrain: tile.terrain };
  }
  if (ownedByOther) input.emitVisibilityAudit(playerId, tile, tileKey, false, classification);
  // Resource-reveal gating: a tile's Iron/Supply/Crystal resource type must
  // stay hidden until the viewing player has researched the tech that
  // reveals it. This is the login/full-export path; the streaming
  // (tile-delta-visibility-filter.ts) and fog-of-war first-exposure
  // (tile-delta-reveal-only.ts) paths apply the exact same gate via the
  // shared revealedResourceValueForPlayer helper, so this can't drift out
  // of sync with either of them again.
  const viewer = input.players.get(playerId);
  const resourceValue = revealedResourceValueForPlayer(tile.resource, viewer);
  const reachOwnerId = input.reachBorderOwnerAt(tile.x, tile.y);
  return {
    x: tile.x,
    y: tile.y,
    terrain: tile.terrain,
    ...(resourceValue ? { resource: resourceValue } : {}),
    // Public terrain clue, never resource-gated (see prospect-signatures.ts).
    ...(tile.prospectSignature ? { prospectSignature: tile.prospectSignature } : {}),
    ...(tile.dockId ? { dockId: tile.dockId } : {}),
    ...(tile.ownerId ? { ownerId: tile.ownerId } : {}),
    ...(tile.ownershipState ? { ownershipState: tile.ownershipState } : {}),
    ...(reachOwnerId ? { reachOwnerId } : {}),
    ...(typeof tile.frontierDecayAt === "number" ? { frontierDecayAt: tile.frontierDecayAt } : {}),
    ...(tile.frontierDecayKind ? { frontierDecayKind: tile.frontierDecayKind } : {}),
    ...townWireFields(tile.town),
    // Every overlay (fort, muster, AFC, ...) from the one shared key list --
    // this projection once silently omitted muster, so an active flag never
    // reached a reconnecting client. Truthy-guarded: this bulk login /
    // full-visibility export reports what IS there, not what changed; a stale
    // local belief is corrected by REQUEST_TILE_DETAIL, same as before.
    ...overlayJsonFieldsFromTile(tile, playerId),
    ...districtOverlayProjection(input.tiles, tile, key => classification.visibleKeys.has(key) &&
      !(classification.lockTargetOnlyKeys.has(key) && !allyAndSelfIds.has(input.tiles.get(key)?.ownerId ?? "")), playerId)
  };
}

function visiblePlayersProjection(
  input: VisibilityPlayerProjectionDeps,
  visiblePlayerId: string
): RuntimeExportState["players"] {
  return [...input.players.values()]
    .map((player) => {
      // Full economy accrual (applyManpowerRegen) only for the requesting
      // player — everyone else gets the manpower-only refresh, matching the
      // self-only cachedEconomySnapshot() branch on strategicProductionPerMinute
      // below, and the same skip-for-others pattern already proven safe in
      // exportPlannerWorldView / exportPlannerPlayerViews / exportPlayerDebugSnapshot
      // (see refreshManpowerOnly's doc comment: this export recomputing full
      // accrual for every player, every call, is exactly what caused the prior
      // sync_players_export event-loop block — same shape as this one, just a
      // different export function no one had gotten to yet). The manpower
      // number itself stays fully correct either way; only OTHER players'
      // gold/resource accrual is deferred to their own next command or tick.
      if (player.id === visiblePlayerId) {
        input.applyManpowerRegen(player);
      } else {
        input.refreshManpowerOnly(player);
      }
      const summary = input.summaryForPlayer(player.id);
      const economy = player.id === visiblePlayerId ? input.cachedEconomySnapshot(player) : undefined;
      return {
        ...(player.id === visiblePlayerId ? input.supplyStateForPlayer?.(player.id) : {}),
        id: player.id,
        ...(player.name ? { name: player.name } : {}),
        points: player.points,
        manpower: player.manpower,
        ...(economy ? {
          ...coinIncomeAdjustmentsInSnapshot(economy),
          manpowerCap: input.playerManpowerCap(player),
          manpowerRegenPerMinute: input.playerManpowerRegenPerMinute(player),
          nextManpowerBatchAmount: nextManpowerBatchAmount(player, input.playerManpowerCap(player), input.playerManpowerRegenPerMinute(player)),
          logisticsThroughputPerMinute: input.playerLogisticsThroughputPerMinute(player),
          manpowerBreakdown: input.playerManpowerBreakdown(player)
        } : {}),
        ...(typeof player.manpowerCapSnapshot === "number" ? { manpowerCapSnapshot: player.manpowerCapSnapshot } : {}),
        techIds: [...player.techIds].sort(),
        domainIds: [...(player.domainIds ?? [])].sort(),
        ...afcPlayerExportFields(player),
        strategicResources: { ...(player.strategicResources ?? {}) },
        allies: [...player.allies].sort(),
        truces: [...(player.truces ?? [])].sort(),
        vision: player.mods?.vision ?? 1,
        visionRadiusBonus: visionRadiusBonusForPlayer(player),
        incomeMultiplier: player.mods?.income ?? 1,
        ownedTownTileKeys: [...summary.ownedTownTierByTile.keys()],
        settledTileCount: summary.settledTileCount,
        townCount: summary.townCount,
        incomePerMinute: input.incomePerMinuteForPlayer(player.id),
        strategicProductionPerMinute: player.id === visiblePlayerId
          ? economy!.strategicProductionPerMinute
          : cloneStrategicProduction(summary.strategicProductionPerMinute),
        activeDevelopmentProcessCount: activeDevelopmentProcessCountForSummary(summary),
        relicDevelopmentBonus: player.relicDevelopmentBonus ?? 0,
        // Both price the next Manifest: without them a login showed 100 Coin for what cost 70 (playtest 2026-12-31).
        ...(player.manifestsGifted ? { manifestsGifted: player.manifestsGifted } : {}),
        ...(player.wonderTechGoldDiscount ? { wonderTechGoldDiscount: player.wonderTechGoldDiscount } : {}),
        ...(player.id === visiblePlayerId && player.revealedEmpireId ? { revealedEmpireId: player.revealedEmpireId } : {}),
        ...(player.id === visiblePlayerId && input.relicMapHintsForPlayer ? { relicMapHints: input.relicMapHintsForPlayer(player.id) } : {}),
        autoSettle: autoSettlePrefsForOutput(player.autoSettle),
        // This reconnect/login snapshot path (exportVisibleStateForPlayerAsync)
        // never carried devQueue/waypointQueue -- only the separate full
        // exportState() (runtime-state-export.ts, used for checkpointing/
        // persistence, not login) did. Both durable queues therefore silently
        // vanished on every ordinary reconnect: they survived fine mid-session
        // (nothing here runs then) because the live in-memory queue was never
        // actually cleared, but the client's INIT payload -- built from this
        // function -- never included them, so restore always saw "nothing on
        // the server" and had nothing to fall back on once local memory/
        // sessionStorage was gone too. Same flattening runtime-state-export.ts
        // already does for the persistence path.
        ...(summary.devQueue.length ? { devQueue: toPersistedDevQueueEntries(summary.devQueue) } : {}),
        ...(summary.waypointQueue.length ? { waypointQueue: waypointQueueWireEntries(summary.waypointQueue) } : {})
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
}

function visibleSharedState(input: Pick<
  VisibleStateSharedDeps,
  | "pendingSettlementsByTile"
  | "locksByCommandId"
  | "docks"
  | "playerYieldCollectionEpochByPlayer"
  | "terrainEpoch"
>): Omit<RuntimeExportState, "tiles" | "players"> {
  return {
    pendingSettlements: [...input.pendingSettlementsByTile.values()]
      .map((settlement) => ({ ...settlement }))
      .sort((left, right) => left.tileKey.localeCompare(right.tileKey)),
    activeLocks: [...input.locksByCommandId.values()]
      .map((lock) => ({
        commandId: lock.commandId,
        playerId: lock.playerId,
        actionType: lock.actionType,
        originKey: lock.originKey,
        targetKey: lock.targetKey,
        resolvesAt: lock.resolvesAt,
        ...(lock.combatResolution ? { combatResolutionJson: JSON.stringify(lock.combatResolution) } : {})
      }))
      .sort((left, right) => left.commandId.localeCompare(right.commandId)),
    docks: input.docks.map((dock) => ({ ...dock, ...(dock.connectedDockIds?.length ? { connectedDockIds: [...dock.connectedDockIds] } : {}) })),
    playerYieldCollectionEpochByPlayer: [...input.playerYieldCollectionEpochByPlayer.entries()]
      .map(([playerId, collectedAt]) => ({ playerId, collectedAt }))
      .sort((left, right) => left.playerId.localeCompare(right.playerId)),
    terrainEpoch: input.terrainEpoch
  };
}
