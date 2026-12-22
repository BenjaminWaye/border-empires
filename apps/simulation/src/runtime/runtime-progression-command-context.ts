import { maintainAfcCoreTownForTileChange } from "../afc-specializations/afc-core-towns.js";
import type { DomainTileState } from "@border-empires/game-domain";
import { maintainTownConnectivityForTileChange } from "../economy-network/town-connectivity-incremental.js";
import { flushRadiusYieldRefresh } from "../radius-yield-refresh/radius-yield-refresh.js";
import { reconcileOutpostVisionBonus, resyncPlayerOutpostVisionBonuses, type OutpostVisionCoverageDeps } from "../runtime-outpost-vision.js";
import type { PlayerRuntimeSummary } from "../player-runtime-summary.js";
import type { RuntimeEconomyCaches } from "../runtime-economy-caches/runtime-economy-caches.js";
import { mapTile } from "../runtime-snapshot-sections.js";
import type { RuntimePlayer, SimulationTileWireDelta } from "../runtime-types.js";
import { reconcileTownVisionBonus, resyncPlayerTownVisionBonuses } from "../runtime-town-vision/runtime-town-vision.js";
import type { RuntimeProgressionCommandContext } from "../runtime-progression-command-handlers.js";
import { tileResourceMatchesRevealCategory } from "../tech-domain-bridge/tech-domain-bridge.js";
import type { VisibilityCoverageTracker, VisibilityTransitionCallbacks } from "../visibility-coverage-cache.js";

/**
 * Raw runtime resources the progression command context (UPGRADE_TOWN_TIER,
 * CHOOSE_TECH, CHOOSE_DOMAIN) needs. This is the "port" the
 * SimulationRuntime composition root fills in with `this.*` closures — see
 * `progressionCommandContext()` in runtime.ts.
 */
export interface ProgressionCommandContextDeps {
  readonly beforeResourceSupplyChange?: (id: string) => void;
  readonly afterResourceSupplyChange?: (id: string) => void;
  readonly settleEconomyBeforeUpgrade?: (player: RuntimePlayer) => void;
  readonly isTileLocked?: (key: string) => boolean;
  readonly reconcileAfcReach?: (playerId: string, commandId: string) => void;
  readonly players: Map<string, RuntimePlayer>;
  readonly tiles: Map<string, DomainTileState>;
  readonly emitEvent: RuntimeProgressionCommandContext["emitEvent"];
  readonly emitPlayerStateUpdate: RuntimeProgressionCommandContext["emitPlayerStateUpdate"];
  readonly recordPersonalImpact?: RuntimeProgressionCommandContext["recordPersonalImpact"];
  readonly tileDeltaFromState: RuntimeProgressionCommandContext["tileDeltaFromState"];
  readonly replaceTileState: RuntimeProgressionCommandContext["replaceTileState"];
  readonly autoClaimFrontier: RuntimeProgressionCommandContext["autoClaimFrontier"];
  readonly snapshotTileCache: Map<string, DomainTileState>;
  // The economy caches the progression handlers maintain or drop (one bundle, not eight separate maps).
  readonly economyCaches: Pick<RuntimeEconomyCaches, "townConnectivityStateByPlayer" | "economySnapshotCacheByPlayer" | "resourceSlotDemandCacheByPlayer" | "resourceSlotDormancyCacheByPlayer" | "tileYieldContextCacheByPlayer" | "townNetworkCacheByPlayer" | "manpowerStructureBonusCacheByPlayer" | "upkeepAccrualCacheByPlayer">;
  readonly dockLinksByDockTileKey: ReadonlyMap<string, readonly string[]>;
  readonly settledTilesForPlayer: (playerId: string) => readonly DomainTileState[];
  readonly outpostVisionDeps: () => OutpostVisionCoverageDeps;
  readonly visibilityCoverage: VisibilityCoverageTracker;
  readonly visionTransitionCallbacks: VisibilityTransitionCallbacks;
  readonly now: () => number;
  readonly invalidateTileStringifyCache: (tileKey: string) => void;
  readonly summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  readonly ownedOutpostTilesForPlayer: (playerId: string) => DomainTileState[];
  readonly incomePerMinuteForPlayer: RuntimeProgressionCommandContext["incomePerMinuteForPlayer"];
  readonly resourceSlotSupplyForPlayer: RuntimeProgressionCommandContext["resourceSlotSupplyForPlayer"];
  readonly resourceSlotDemandForPlayer: RuntimeProgressionCommandContext["resourceSlotDemandForPlayer"];
  readonly tileDeltaRevealOnly: (tile: DomainTileState, playerId?: string) => SimulationTileWireDelta;
  // Event-driven auto-settle eligibility hook (see
  // runtime-auto-settle-eligibility.ts) -- UPGRADE_TOWN_TIER's setTileState
  // call bypasses replaceTileState's own hook entirely, so it needs this
  // wired in here instead. Also covers a captured/lost town's ring via the
  // same tile-diff shape, should a future setTileState caller need it.
  readonly maintainAutoSettleEligibility: (tileKey: string, previous: DomainTileState | undefined, next: DomainTileState) => void;
  // Tech-unlock hook (see runtime-auto-settle-eligibility.ts's Design §4):
  // sweeps only this player's existing frontier resource tiles of the
  // newly-unlocked resource category, attempting settle on each.
  readonly sweepFrontierResourceTechUnlock: (playerId: string, revealedCategory: string) => void;
}

export function buildProgressionCommandContext(deps: ProgressionCommandContextDeps): RuntimeProgressionCommandContext {
  return {
    ...(deps.beforeResourceSupplyChange ? { beforeResourceSupplyChange: deps.beforeResourceSupplyChange } : {}),
    ...(deps.afterResourceSupplyChange ? { afterResourceSupplyChange: deps.afterResourceSupplyChange } : {}),
    ...(deps.settleEconomyBeforeUpgrade ? { settleEconomyBeforeUpgrade: deps.settleEconomyBeforeUpgrade } : {}),
    now: deps.now,
    ...(deps.isTileLocked ? { isTileLocked: deps.isTileLocked } : {}),
    ...(deps.reconcileAfcReach ? { reconcileAfcReach: deps.reconcileAfcReach } : {}),
    players: deps.players,
    tiles: deps.tiles,
    emitEvent: (event) => deps.emitEvent(event),
    emitPlayerStateUpdate: (command, playerId) => deps.emitPlayerStateUpdate(command, playerId),
    ...(deps.recordPersonalImpact ? { recordPersonalImpact: deps.recordPersonalImpact } : {}),
    tileDeltaFromState: (tile) => deps.tileDeltaFromState(tile),
    replaceTileState: (tileKey, tile, commandId) => deps.replaceTileState(tileKey, tile, commandId),
    autoClaimFrontier: (tileKeys, ownerId, causeCommandId) => deps.autoClaimFrontier(tileKeys, ownerId, causeCommandId),
    setTileState: (tileKey, tile) => {
      const previous = deps.tiles.get(tileKey);
      maintainAfcCoreTownForTileChange(deps.players, tileKey, previous, tile);
      deps.tiles.set(tileKey, tile); deps.snapshotTileCache.set(tileKey, mapTile(tile));
      // This path deliberately skips refreshEconomyCachesForTileChange (the
      // progression handlers invalidate the economy caches themselves), but
      // the corridor union-find still has to be maintained: UPGRADE_TOWN_TIER
      // crossing the SETTLEMENT boundary turns a corridor tile into a
      // connectivity barrier, and leaving the structure merged across it
      // inflates connectedTownCount for towns on either side.
      maintainTownConnectivityForTileChange(deps.economyCaches.townConnectivityStateByPlayer, tileKey, previous, tile);
      flushRadiusYieldRefresh({ tileKey, previous, next: tile, tiles: deps.tiles, dockLinksByDockTileKey: deps.dockLinksByDockTileKey, settledTilesForPlayer: (p) => deps.settledTilesForPlayer(p), tileDeltaFromState: (t) => deps.tileDeltaFromState(t), emitEvent: (e) => deps.emitEvent(e), now: () => deps.now() });
      reconcileTownVisionBonus({ players: deps.players, coverage: deps.visibilityCoverage, callbacks: deps.visionTransitionCallbacks }, previous, tile);
      reconcileOutpostVisionBonus(deps.outpostVisionDeps(), previous, tile);
      deps.maintainAutoSettleEligibility(tileKey, previous, tile);
    },
    invalidateTileStringifyCache: (tileKey) => deps.invalidateTileStringifyCache(tileKey),
    summaryForPlayer: (playerId) => deps.summaryForPlayer(playerId),
    invalidateEconomySnapshot: (playerId) => {
      deps.economyCaches.economySnapshotCacheByPlayer.delete(playerId);
      // UPGRADE_TOWN_TIER changes the town's FOOD slot demand
      // (townFoodSlotDemandForTier) — this setTileState path skips
      // refreshEconomyCachesForTileChange (see its own comment above), so
      // the resource-slot caches need invalidating here instead.
      deps.economyCaches.resourceSlotDemandCacheByPlayer.delete(playerId);
      deps.economyCaches.resourceSlotDormancyCacheByPlayer.delete(playerId);
    },
    invalidateTileYieldContext: (playerId) => {
      deps.economyCaches.tileYieldContextCacheByPlayer.delete(playerId);
      // UPGRADE_TOWN_TIER can move a town across the SETTLEMENT boundary,
      // which now changes graph membership in buildConnectedTownNetworkForPlayer
      // (settlements are excluded) — the cached network must be rebuilt too,
      // not just the yield context that wraps it.
      deps.economyCaches.townNetworkCacheByPlayer.delete(playerId);
      deps.economyCaches.manpowerStructureBonusCacheByPlayer.delete(playerId);
    },
    invalidateUpkeepAccrual: (playerId) => deps.economyCaches.upkeepAccrualCacheByPlayer.delete(playerId),
    resyncVisionRadius: (playerId) => {
      deps.visibilityCoverage.resyncVisionRadius(playerId, deps.visionTransitionCallbacks);
      // A base-radius change also moves every owned town's +1 reveal ring (and each AFC's, once it outgrows AFC_VISION_RADIUS).
      const summary = deps.summaryForPlayer(playerId);
      resyncPlayerTownVisionBonuses({ players: deps.players, coverage: deps.visibilityCoverage, callbacks: deps.visionTransitionCallbacks }, playerId, summary.ownedTownTierByTile, summary.ownedAfcTileKeys);
      // A tech unlock (e.g. Survey Corps) can also move every owned outpost's
      // ring — and since applyOutpostVisionBonusForTile is dormancy-aware,
      // this also doubles as the dormancy resync for a slot-waiver change
      // (§23.2) or a townFoodSlotDemandForTier bump (UPGRADE_TOWN_TIER).
      resyncPlayerOutpostVisionBonuses(deps.outpostVisionDeps(), playerId, deps.ownedOutpostTilesForPlayer(playerId));
    },
    incomePerMinuteForPlayer: (playerId) => deps.incomePerMinuteForPlayer(playerId),
    resourceSlotSupplyForPlayer: (playerId) => deps.resourceSlotSupplyForPlayer(playerId),
    resourceSlotDemandForPlayer: (playerId) => deps.resourceSlotDemandForPlayer(playerId),
    // §23.2: a tech/domain choice can change slot waivers, which the
    // tile-mutation-only cache invalidation below doesn't catch.
    invalidateResourceSlotDemand: (playerId) => {
      deps.economyCaches.resourceSlotDemandCacheByPlayer.delete(playerId); deps.economyCaches.resourceSlotDormancyCacheByPlayer.delete(playerId);
    },
    resyncRevealedResourceTilesForPlayer: (playerId, category) => {
      const tileDeltas: SimulationTileWireDelta[] = [];
      deps.visibilityCoverage.forEachVisibleKey(playerId, (tileKey) => {
        const tile = deps.tiles.get(tileKey);
        if (tile?.resource && tileResourceMatchesRevealCategory(tile.resource, category)) {
          tileDeltas.push(deps.tileDeltaRevealOnly(tile, playerId));
        }
      });
      if (tileDeltas.length > 0) {
        deps.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: `tech-reveal:${category}:${playerId}`, playerId, tileDeltas });
      }
    },
    sweepFrontierResourceTechUnlock: (playerId, revealedCategory) => deps.sweepFrontierResourceTechUnlock(playerId, revealedCategory)
  };
}
