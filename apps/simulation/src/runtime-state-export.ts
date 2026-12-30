import { cloneAwayLand } from "./welcome-back/away-land.js";
import { nextManpowerBatchAmount } from "./runtime-manpower.js";
import { expandPriceAnchorsForPlayer } from "./expand-manpower-price/expand-manpower-price.js";
import type { CoinIncomeAdjustments } from "./coin-income-adjustments/coin-income-adjustments.js";
import { houseChargeExpansionObjective } from "./house-charges/house-charge-ai-objective.js";
import { afcPlayerExportFields } from "./afc-specializations/afc-player-export.js";
import { activeAfcModuleTechIds } from "./ai/ai-build-unlocks.js";
import type { AiTacticalView } from "./ai/ai-tactical-view.js";
import { TILE_OVERLAY_WIRE_FIELDS, type ManpowerBreakdown } from "@border-empires/sim-protocol";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { simulationTileKey } from "./seed-state/seed-state.js";
import type { DockRouteDefinition } from "./dock-network/dock-network.js";
import { TileDeltaStringifyCache } from "./tile-delta-stringify-cache/tile-delta-stringify-cache.js";
import type { PendingSettlementRecord, PlayerRuntimeSummary } from "./player-runtime-summary.js";
import { activeDevelopmentProcessCountForSummary, cloneStrategicProduction, waypointQueueWireEntries } from "./player-runtime-summary.js";
import { toPersistedDevQueueEntries } from "./runtime-dev-queue-restore.js";
import { visionRadiusBonusForPlayer } from "./tech-domain-bridge/tech-domain-bridge.js";
import type { FrontierCombatModifiers, SlotResource } from "@border-empires/shared";
import { autoSettlePrefsForOutput, regimentsEnabled } from "@border-empires/shared";
import { regimentDefenceForPlannerView } from "./ai/ai-regiment-defence-view.js";
import type { PlannerPlayerView, PlannerTileView } from "./ai/planner-world-view.js";
import type { PlannerOwnedStructureCounts } from "./ai/planner-owned-structure-counts.js";
import { toPlannerTileView } from "./ai/planner-world-view-slice.js";
import { selectExpansionObjective, sampleEnemyYieldKeysAcrossPlayers, type ExpansionObjective } from "./ai/ai-expansion-objective.js";
import { shouldYieldAt } from "./event-loop-yield.js";
import { musterStagedManpowerForPlayer } from "./runtime-muster-staged-manpower.js";
import { hostileNeighboursForPlannerView } from "./ai/ai-defence-threat-view.js";
import { poorOddsTargetKeysFor } from "./ai-attack-odds/poor-odds-memory.js";
import type { SnapshotExportInput } from "./runtime-snapshot-sections.js";
import { reachBorderOwnerAt } from "./runtime-aether-bridge-reach.js";
import { waystationRewardHiddenFromViewer } from "./tile-overlay-fields/tile-overlay-fields.js";

import type { RuntimeExportState } from "./runtime-export-state-types.js";
import type { TownEconomyEntry } from "./ai/build/town-economy-view.js";

const townEconomyField = (view: readonly TownEconomyEntry[] | undefined): { townEconomy?: readonly TownEconomyEntry[] } =>
  view && view.length > 0 ? { townEconomy: view } : {};
export type { RuntimeExportState } from "./runtime-export-state-types.js";

export type { RuntimeAiPlayerMetricsRow } from "./runtime-ai-player-metrics-row.js";

export { buildRuntimePlayerDebugSnapshot } from "./runtime-player-debug-snapshot.js";
export type { RuntimePlayerDebugSnapshot } from "./runtime-player-debug-snapshot.js";

// reachBorder comes from SnapshotExportInput (Runtime.reachBorder). It is read
// once per export so every tile agrees on the same border, and it feeds
// reachOwnerId below: reveal-map / season-end / spectator snapshots are built
// from this full-world export, and clients need reachOwnerId for rival reach
// borders and incursion hatching.
type RuntimeExportInput = { supplyStateForPlayer?: (id: string) => import("@border-empires/shared").ResourceSupplyPlayerState } & Omit<SnapshotExportInput, "recordedEventsByCommandId"> & {
  terrainEpoch: number;
  tileDeltaStringifyCache: TileDeltaStringifyCache;
  applyManpowerRegen: (player: DomainPlayer) => void;
  playerManpowerCap: (player: DomainPlayer) => number;
  playerManpowerRegenPerMinute: (player: DomainPlayer) => number;
  playerLogisticsThroughputPerMinute: (player: DomainPlayer) => number;
  playerManpowerBreakdown: (player: DomainPlayer) => ManpowerBreakdown;
  growthStalledNoFoodCounter: number;
  coinIncomeAdjustmentsForPlayer: (player: DomainPlayer) => CoinIncomeAdjustments;
};

const toRuntimeExportTile = (
  tile: DomainTileState,
  tileDeltaStringifyCache: TileDeltaStringifyCache,
  reachBorder: ReadonlyMap<string, string>
): RuntimeExportState["tiles"][number] => {
  const tileKey = simulationTileKey(tile.x, tile.y);
  const cached = tileDeltaStringifyCache.getOrComputeAll(tileKey, tile);
  const entry: RuntimeExportState["tiles"][number] = {
    x: tile.x,
    y: tile.y,
    terrain: tile.terrain
  };
  if (tile.resource) entry.resource = tile.resource;
  if (tile.dockId) entry.dockId = tile.dockId;
  if (tile.ownerId) entry.ownerId = tile.ownerId;
  if (tile.ownershipState) entry.ownershipState = tile.ownershipState;
  const reachOwnerId = reachBorderOwnerAt(reachBorder, tile.x, tile.y);
  if (reachOwnerId) entry.reachOwnerId = reachOwnerId;
  if (typeof tile.frontierDecayAt === "number") entry.frontierDecayAt = tile.frontierDecayAt;
  if (tile.frontierDecayKind) entry.frontierDecayKind = tile.frontierDecayKind;
  if (typeof tile.captureHoldUntil === "number") entry.captureHoldUntil = tile.captureHoldUntil;
  if (typeof tile.warScarLevel === "number") entry.warScarLevel = tile.warScarLevel;
  if (typeof tile.warScarUntil === "number") entry.warScarUntil = tile.warScarUntil;
  if (typeof tile.razedWreckUntil === "number") entry.razedWreckUntil = tile.razedWreckUntil;
  if (typeof tile.razedWreck === "string") entry.razedWreck = tile.razedWreck;
  if (typeof tile.campId === "string") entry.campId = tile.campId;
  if (cached.townJson) entry.townJson = cached.townJson;
  if (tile.town?.type) entry.townType = tile.town.type;
  if (tile.town?.name) entry.townName = tile.town.name;
  if (tile.town?.populationTier) entry.townPopulationTier = tile.town.populationTier;
  // Every overlay from the shared table (TILE_OVERLAY_WIRE_FIELDS): this list
  // was once hand-written and left out waystations.
  for (const { camel } of TILE_OVERLAY_WIRE_FIELDS) {
    if (camel === "waystationJson" && waystationRewardHiddenFromViewer(tile.waystation, undefined)) continue;
    const json = cached[camel];
    if (json) entry[camel] = json;
  }
  return entry;
};

export const buildRuntimeExportPlayers = (input: RuntimeExportInput): RuntimeExportState["players"] =>
  [...input.players.values()]
    .map((player) => {
      // NOT swapped to refreshManpowerOnly, unlike the sibling planner-view
      // exports: verified (the hard way, via 3 failing tests) that this
      // function's full applyManpowerRegen call is relied on as one of the
      // "real" accrual catch-up paths — e.g. chosenTrickleResource /
      // gold-upkeep tests advance fake timers with NO other tick or command
      // in between and then call exportState() (which routes through this
      // function) expecting deferred accrual to have landed. Skipping accrual
      // here would silently break that guarantee for every caller, not just
      // tests. See visiblePlayersProjection in runtime-visible-state.ts for
      // where the equivalent skip *was* safe to apply (self keeps full
      // accrual there; only OTHER viewed players — who have their own command/
      // tick path — get the cheaper refresh).
      input.applyManpowerRegen(player);
      const summary = input.summaryForPlayer(player.id);
      return {
        ...input.supplyStateForPlayer?.(player.id),
        id: player.id,
        ...(player.name ? { name: player.name } : {}),
        points: player.points,
        manpower: player.manpower,
        manpowerCap: input.playerManpowerCap(player),
        manpowerRegenPerMinute: input.playerManpowerRegenPerMinute(player),
        nextManpowerBatchAmount: nextManpowerBatchAmount(player, input.playerManpowerCap(player), input.playerManpowerRegenPerMinute(player)),
        logisticsThroughputPerMinute: input.playerLogisticsThroughputPerMinute(player),
        manpowerBreakdown: input.playerManpowerBreakdown(player),
        ...(typeof player.manpowerCapSnapshot === "number" ? { manpowerCapSnapshot: player.manpowerCapSnapshot } : {}),
        techIds: [...player.techIds].sort(),
        domainIds: [...(player.domainIds ?? [])].sort(),
        ...afcPlayerExportFields(player),
        strategicResources: { ...(player.strategicResources ?? {}) },
        allies: [...player.allies].sort(),
        truces: [...(player.truces ?? [])].sort(),
        ...(player.truceEndsAt?.size ? { truceEndsAt: Object.fromEntries(player.truceEndsAt) } : {}),
        ...(player.lieges?.size ? { lieges: [...player.lieges].sort() } : {}),
        vision: player.mods?.vision ?? 1,
        visionRadiusBonus: visionRadiusBonusForPlayer(player),
        incomeMultiplier: player.mods?.income ?? 1,
        ownedTownTileKeys: [...summary.ownedTownTierByTile.keys()],
        settledTileCount: summary.settledTileCount,
        townCount: summary.townCount,
        incomePerMinute: input.incomePerMinuteForPlayer(player.id),
        ...input.coinIncomeAdjustmentsForPlayer(player),
        strategicProductionPerMinute: cloneStrategicProduction(summary.strategicProductionPerMinute),
        activeDevelopmentProcessCount: activeDevelopmentProcessCountForSummary(summary),
        relicDevelopmentBonus: player.relicDevelopmentBonus ?? 0,
        // Derived from owned wonders (recomputed at boot); exported so the player snapshot prices Manifests as charged.
        ...(player.wonderTechGoldDiscount ? { wonderTechGoldDiscount: player.wonderTechGoldDiscount } : {}),
        ...(typeof player.lifetimeGarrisons === "number" && player.lifetimeGarrisons > 0 ? { lifetimeGarrisons: player.lifetimeGarrisons } : {}),
        ...(player.achievements ? { achievements: structuredClone(player.achievements) } : {}),
        ...(typeof player.redeploys === "number" && player.redeploys > 0 ? { redeploys: player.redeploys } : {}),
        ...(player.islandNames?.length ? { islandNames: player.islandNames.map((claim) => ({ ...claim })) } : {}),
        ...(player.houseCharges ? { houseCharges: structuredClone(player.houseCharges) } : {}),
        ...(player.regiments?.length ? { regiments: structuredClone(player.regiments) } : {}),
        ...(player.scoutChargeSpends?.length ? { scoutChargeSpends: [...player.scoutChargeSpends] } : {}),
        ...(player.scoutLastReport ? { scoutLastReport: player.scoutLastReport } : {}),
        ...(player.chartedHouseIds?.length ? { chartedHouseIds: [...player.chartedHouseIds] } : {}),
        ...(player.seenByHouseIds?.length ? { seenByHouseIds: [...player.seenByHouseIds] } : {}),
        ...(player.manifestsGifted ? { manifestsGifted: player.manifestsGifted } : {}),
        ...(player.scoutFlightSpends?.length ? { scoutFlightSpends: [...player.scoutFlightSpends] } : {}),
        ...(typeof player.lastActiveAt === "number" ? { lastActiveAt: player.lastActiveAt } : {}),
        ...(player.awayLand ? { awayLand: cloneAwayLand(player.awayLand) } : {}),
        autoSettle: autoSettlePrefsForOutput(player.autoSettle),
        ...(player.waystationResourceSlotBonus ? { waystationResourceSlotBonus: { ...player.waystationResourceSlotBonus } } : {}),
        ...(player.revealedEmpireId ? { revealedEmpireId: player.revealedEmpireId } : {}),
        ...(typeof player.wonderLastFreeRushBuyAt === "number" ? { wonderLastFreeRushBuyAt: player.wonderLastFreeRushBuyAt } : {}),
        ...(typeof player.wonderMusterExtraFlag === "number" ? { wonderMusterExtraFlag: player.wonderMusterExtraFlag } : {}),
        ...(typeof player.galacticWonderManpowerRegenBonusPerMinute === "number" ? { galacticWonderManpowerRegenBonusPerMinute: player.galacticWonderManpowerRegenBonusPerMinute } : {}),
        ...(typeof player.galacticWonderVisionRadiusBonus === "number" ? { galacticWonderVisionRadiusBonus: player.galacticWonderVisionRadiusBonus } : {}),
        ...(player.eventLog?.length ? { eventLog: player.eventLog } : {}),
        ...(summary.devQueue.length ? { devQueue: toPersistedDevQueueEntries(summary.devQueue) } : {}),
        ...(summary.waypointQueue.length ? { waypointQueue: waypointQueueWireEntries(summary.waypointQueue) } : {})
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));

export function buildRuntimeExportState(input: RuntimeExportInput): RuntimeExportState {
  const reachBorder = input.reachBorder();
  return {
    tiles: (() => {
      const result = new Array(input.tiles.size) as RuntimeExportState["tiles"];
      let i = 0;
      for (const tile of input.tiles.values()) {
        result[i] = toRuntimeExportTile(tile, input.tileDeltaStringifyCache, reachBorder);
        i += 1;
      }
      result.sort((left, right) => left.x - right.x || left.y - right.y);
      return result;
    })(),
    players: buildRuntimeExportPlayers(input),
    pendingSettlements: sortedPendingSettlements(input.pendingSettlementsByTile),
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
    playerYieldCollectionEpochByPlayer: sortedCollectionEpochs(input.playerYieldCollectionEpochByPlayer, "playerId"),
    terrainEpoch: input.terrainEpoch,
    growthStalledNoFoodCounter: input.growthStalledNoFoodCounter
  };
}

export async function buildRuntimeExportStateAsync(
  input: RuntimeExportInput,
  yieldToEventLoop: () => Promise<void>
): Promise<RuntimeExportState> {
  const tiles = new Array(input.tiles.size) as RuntimeExportState["tiles"];
  const reachBorder = input.reachBorder();
  let i = 0;
  for (const tile of input.tiles.values()) {
    if (shouldYieldAt(i, 2_000)) await yieldToEventLoop();
    tiles[i] = toRuntimeExportTile(tile, input.tileDeltaStringifyCache, reachBorder);
    i += 1;
  }
  await yieldToEventLoop();
  tiles.sort((left, right) => left.x - right.x || left.y - right.y);
  return {
    tiles,
    players: buildRuntimeExportPlayers(input),
    pendingSettlements: sortedPendingSettlements(input.pendingSettlementsByTile),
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
    playerYieldCollectionEpochByPlayer: sortedCollectionEpochs(input.playerYieldCollectionEpochByPlayer, "playerId"),
    terrainEpoch: input.terrainEpoch,
    growthStalledNoFoodCounter: input.growthStalledNoFoodCounter
  };
}

type PlannerTileKeys = {
  tileCollectionVersion: number;
  topologyVersion: number;
  topologyDirtyTileKeys: string[];
  territoryTileKeys: string[];
  frontierTileKeys: string[];
  hotFrontierTileKeys: string[];
  strategicFrontierTileKeys: string[];
  buildCandidateTileKeys: string[];
  pendingSettlementTileKeys: string[];
};

type ExpansionObjectiveCache = Map<string, { topologyVersion: number; beaconGeneration: number; objective: ExpansionObjective | undefined }>;

type PlannerExportInput = {
  now?: () => number;
  playerIds: string[];
  tiles: ReadonlyMap<string, DomainTileState>;
  docks: readonly DockRouteDefinition[];
  players: ReadonlyMap<string, DomainPlayer>;
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  plannerGatingLockPlayerIds: () => Set<string>;
  refreshManpowerOnly: (player: DomainPlayer) => void;
  plannerPlayerTileKeys: (playerId: string, summary: PlayerRuntimeSummary) => PlannerTileKeys;
  ownedStructureCountsForPlayer: (playerId: string) => PlannerOwnedStructureCounts;
  estimatedIncomePerMinuteForPlayer: (playerId: string) => number;
  // Fixed-border reach (packages/shared/src/reach/reach.ts) — see
  // PlannerPlayerView.reachTileKeys' doc comment for why this is required,
  // not optional: without it EXPAND-family planning is reach-blind.
  reachTileKeysForPlayer: (playerId: string) => string[];
  // See PlannerPlayerView.focusFrontTileKeys' doc comment.
  tacticalViewForPlayer?: (playerId: string, focusKeys: readonly string[]) => AiTacticalView;
  spatialFocusFrontForPlayer: (playerId: string) => string[];
  // Phase 1 of docs/ai-structure-building-rewrite-plan.md (§9): feed the
  // planner's diagnostic-only needVector. Optional so callers that don't care
  // about it (tests building a PlannerExportInput by hand) don't need to wire
  // four more closures — buildRuntimePlannerPlayerViews degrades to omitting
  // the corresponding PlannerPlayerView fields, and the planner then omits
  // needVector entirely (see automation-command-planner.ts's needVector gate).
  playerManpowerCap?: (playerId: string) => number;
  playerManpowerRegenPerMinute?: (playerId: string) => number;
  resourceSlotSupplyForPlayer?: (playerId: string) => Partial<Record<SlotResource, number>>;
  townEconomyViewForPlayer?: (playerId: string, options?: { rebuildOnMiss?: boolean }) => readonly TownEconomyEntry[] | undefined;
  resourceSlotDemandForPlayer?: (playerId: string) => Partial<Record<SlotResource, number>>;
  // Feeds food-slot-relief.ts's chooseFoodConsumingStructureToDisable — same
  // optional-degrades-gracefully pattern as the four fields above.
  foodDormantEconomicStructureKeysForPlayer?: (playerId: string) => ReadonlySet<string>;
  neutralBeaconTileKeys: ReadonlySet<string>;
  beaconGeneration: number;
  yieldBearingTilesByOwner: ReadonlyMap<string, ReadonlySet<string>>;
  expansionObjectiveCacheByPlayer: ExpansionObjectiveCache;
  musterTilesByOwner: ReadonlyMap<string, ReadonlySet<string>>;
  /** Who-fights-whom combat terms for the AI planner's odds check (runtime-attack-combat.ts). */
  attackSideModifiers?: (attackerId: string, defenderId: string) => FrontierCombatModifiers;
  landingTileKeysByOriginDockKey?: ReadonlyMap<string, readonly string[]>;
  // Instrumentation only (2026-07-29 login-stall investigation): a single-player
  // exportPlannerPlayerViews call was clocked at 6.6s in staging with no GC
  // pause to explain it, but every piece here reads as O(1)/bounded on
  // inspection. Wrapping the two candidates that have a "first access / cache
  // miss" full-rebuild branch (tile-key cache init, expansion objective) lets
  // the next event_loop_blocked capture attribute the real cost precisely
  // instead of guessing further from source alone.
  trackSync?: <T>(phase: string, details: Record<string, string | number> | undefined, task: () => T) => T;
};

export { buildRuntimePlannerWorldView } from "./ai/runtime-planner-world-view.js";

export function buildRuntimePlannerPlayerViews(input: PlannerExportInput): PlannerPlayerView[] {
  const track = <T>(phase: string, playerId: string, task: () => T): T =>
    input.trackSync ? input.trackSync(phase, { playerId }, task) : task();
  const lockPlayerIds = input.plannerGatingLockPlayerIds();
  const players: PlannerPlayerView[] = [];
  // 2026-07-29 login-stall investigation: sampleEnemyYieldKeysAcrossPlayers is
  // O(total yield-bearing tiles across every player) before it samples down —
  // this used to run once PER PLAYER inside selectExpansionObjective even
  // though every player in this same batch reads the exact same source map.
  // Computed at most once per call, and only if some player actually needs it
  // (a cache-miss), not for a batch where every player's cache is warm.
  let sampledEnemyYieldKeys: ReturnType<typeof sampleEnemyYieldKeysAcrossPlayers> | undefined;
  const getSampledEnemyYieldKeys = (): ReturnType<typeof sampleEnemyYieldKeysAcrossPlayers> =>
    sampledEnemyYieldKeys ??= sampleEnemyYieldKeysAcrossPlayers(input.yieldBearingTilesByOwner);
  for (const playerId of input.playerIds) {
    const player = input.players.get(playerId);
    if (!player) continue;
    track("planner_view_refresh_manpower", playerId, () => input.refreshManpowerOnly(player));
    const summary = track("planner_view_summary", playerId, () => input.summaryForPlayer(playerId));
    const tileKeys = track("planner_view_tile_keys", playerId, () => input.plannerPlayerTileKeys(playerId, summary));

    // Cache expansion objective keyed by (topologyVersion, beaconGeneration).
    // At steady state this is a pure integer compare — 0 work.
    const cached = input.expansionObjectiveCacheByPlayer.get(playerId);
    let expansionObjective: ExpansionObjective | undefined;
    if (
      cached &&
      cached.topologyVersion === tileKeys.topologyVersion &&
      cached.beaconGeneration === input.beaconGeneration
    ) {
      expansionObjective = cached.objective;
    } else {
      expansionObjective = track("planner_view_expansion_objective", playerId, () =>
        selectExpansionObjective({
          territoryTileKeys: tileKeys.territoryTileKeys,
          neutralBeaconTileKeys: input.neutralBeaconTileKeys,
          sampledEnemyYieldKeys: getSampledEnemyYieldKeys(),
          playerId
        }));
      input.expansionObjectiveCacheByPlayer.set(playerId, {
        topologyVersion: tileKeys.topologyVersion,
        beaconGeneration: input.beaconGeneration,
        objective: expansionObjective
      });
    }
    // No ordinary objective: an AI House steers toward its first unfinished House Charge instead.
    if (!expansionObjective && player.isAi) expansionObjective = houseChargeExpansionObjective(player, input.tiles);

    const ownedTileCount = tileKeys.territoryTileKeys.length;
    const frontierTileCount = tileKeys.frontierTileKeys.length;

    const structureCounts = track("planner_view_owned_structure_counts", playerId, () => input.ownedStructureCountsForPlayer(playerId));
    const focusKeys = track("planner_view_focus_front_tile_keys", playerId, () => input.spatialFocusFrontForPlayer(playerId));
    track("planner_view_push", playerId, () => {
      const installedModuleTechIds = activeAfcModuleTechIds(playerId, summary.ownedAfcTileKeys, input.tiles);
      players.push({
        id: player.id,
        points: player.points,
        manpower: player.manpower,
        techIds: [...player.techIds].sort(),
        ...(player.manifestsGifted ? { manifestsGifted: player.manifestsGifted } : {}),
        installedModuleTechIds,
        domainIds: [...(player.domainIds ?? [])].sort(),
        ...(player.afcUpgradeRuleset ? { afcUpgradeRuleset: player.afcUpgradeRuleset } : {}),
        ...(player.afcCampaign?.hijackReadyAt ? { afcHijackReadyAt: player.afcCampaign.hijackReadyAt } : {}),
          ...(player.afcCoreTownKeys ? { afcCoreTownKeys: [...player.afcCoreTownKeys] } : {}),
          ...(player.afcScarcityFoodSlots ? { afcScarcityFoodSlots: player.afcScarcityFoodSlots } : {}),
          ...(player.afcCampaign ? { afcCampaign: structuredClone(player.afcCampaign) } : {}),
        strategicResources: { ...(player.strategicResources ?? {}) },
        settledTileCount: summary.settledTileCount,
        townCount: summary.townCount,
        incomePerMinute: track("planner_view_income_per_minute", playerId, () => input.estimatedIncomePerMinuteForPlayer(playerId)),
        tileCollectionVersion: tileKeys.tileCollectionVersion,
        topologyVersion: tileKeys.topologyVersion,
        topologyDirtyTileKeys: tileKeys.topologyDirtyTileKeys,
        hasActiveLock: lockPlayerIds.has(player.id),
        territoryTileKeys: tileKeys.territoryTileKeys,
        reachTileKeys: track("planner_view_reach_tile_keys", playerId, () => input.reachTileKeysForPlayer(playerId)),
        focusFrontTileKeys: focusKeys,
        ...((player.techIds.has("crystal-lattices") || (structureCounts.OBSERVATORY ?? 0) > 0 || installedModuleTechIds.includes("crystal-lattices")) && input.tacticalViewForPlayer ? { tacticalView: input.tacticalViewForPlayer(playerId, focusKeys) } : {}),
        frontierTileKeys: tileKeys.frontierTileKeys,
        hotFrontierTileKeys: tileKeys.hotFrontierTileKeys,
        strategicFrontierTileKeys: tileKeys.strategicFrontierTileKeys,
        buildCandidateTileKeys: tileKeys.buildCandidateTileKeys,
        pendingSettlementTileKeys: tileKeys.pendingSettlementTileKeys,
        // Small (tens of tiles), safe to spread fresh every sync unlike the
        // territory-sized key sets above, which is why this bypasses the
        // incremental planner-tile-keys-cache machinery entirely.
        townTileKeys: [...summary.ownedTownTierByTile.keys()],
        // Settled towns, AFCs and docks (tens): what EXPAND's distance price is measured from.
        expandPriceAnchors: expandPriceAnchorsForPlayer(playerId, { townTileKeys: summary.ownedTownTierByTile.keys(), afcTileKeys: summary.ownedAfcTileKeys, docks: input.docks, tiles: input.tiles }),
        activeDevelopmentProcessCount: activeDevelopmentProcessCountForSummary(summary),
        ownedStructureCounts: structureCounts,
        ...(expansionObjective ? { expansionObjective } : {}),
        activeMusterCount: input.musterTilesByOwner.get(playerId)?.size ?? 0,
        musterTileKeys: [...(input.musterTilesByOwner.get(playerId) ?? [])],
        nonHostilePlayerIds: [...player.allies, ...(player.truces ?? [])],
        musterStagedManpower: musterStagedManpowerForPlayer(playerId, input.musterTilesByOwner.get(playerId), input.tiles),
        ...(player.truceEndsAt?.size ? { truceEndsAt: [...player.truceEndsAt.values()] } : {}),
        ...(player.isAi && regimentsEnabled() ? { regimentDefence: regimentDefenceForPlannerView({ playerId, regiments: player.regiments, townTileKeys: summary.ownedTownTierByTile.keys(), afcTileKeys: summary.ownedAfcTileKeys, flagTileKeys: input.musterTilesByOwner.get(playerId), tiles: input.tiles }) } : {}),
        ...(player.isAi ? { hostileNeighbours: track("planner_view_hostile_neighbours", playerId, () => hostileNeighboursForPlannerView(input, player, tileKeys)), poorOddsTargetKeys: poorOddsTargetKeysFor(input.tiles, playerId, input.now?.() ?? Date.now()) } : {}),
        ownedTileCount,
        frontierTileCount,
        ...(input.playerManpowerCap ? { manpowerCapacity: input.playerManpowerCap(playerId) } : {}),
        ...(input.playerManpowerRegenPerMinute
          ? { manpowerRegenPerMinute: input.playerManpowerRegenPerMinute(playerId) }
          : {}),
        ...(input.resourceSlotSupplyForPlayer
          ? { slotSupplyByResource: input.resourceSlotSupplyForPlayer(playerId) }
          : {}),
        ...(input.resourceSlotDemandForPlayer
          ? { slotDemandByResource: input.resourceSlotDemandForPlayer(playerId) }
          : {}),
        ...(input.foodDormantEconomicStructureKeysForPlayer
          ? { foodDormantEconomicStructureKeys: [...input.foodDormantEconomicStructureKeysForPlayer(playerId)] }
          : {}),
        ...townEconomyField(input.townEconomyViewForPlayer?.(playerId))
      });
    });
  }
  return players;
}

export function exportPlannerTilesForKeys(tiles: ReadonlyMap<string, DomainTileState>, tileKeys: Iterable<string>): PlannerTileView[] {
  const result: PlannerTileView[] = [];
  for (const tileKey of tileKeys) {
    const tile = tiles.get(tileKey);
    if (tile) result.push(toPlannerTileView(tile));
  }
  return result;
}

function sortedPendingSettlements(pendingSettlementsByTile: ReadonlyMap<string, PendingSettlementRecord>): PendingSettlementRecord[] {
  return [...pendingSettlementsByTile.values()]
    .map((settlement) => ({ ...settlement }))
    .sort((left, right) => left.tileKey.localeCompare(right.tileKey));
}

function sortedCollectionEpochs<Key extends "tileKey" | "playerId">(
  collection: ReadonlyMap<string, number>,
  key: Key
): Array<Record<Key, string> & { collectedAt: number }> {
  return [...collection.entries()]
    .map(([id, collectedAt]) => ({ [key]: id, collectedAt }) as Record<Key, string> & { collectedAt: number })
    .sort((left, right) => left[key].localeCompare(right[key]));
}
