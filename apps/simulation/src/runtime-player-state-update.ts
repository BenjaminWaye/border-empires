import type { DomainTileState } from "@border-empires/game-domain";
import { afcInstallationPreviews } from "./afc-specializations/afc-installation-previews.js";
import { nextManpowerBatchAmount } from "./runtime-manpower.js";
import { developmentProcessLimitForPlayer } from "./development-process-limit.js";
import { empireIntegrity, instantGarrisonsRemaining, autoSettlePrefsForOutput, type PlayerRespawnNotice, type ResourceSlotSources } from "@border-empires/shared";
import { takeLandingNotice } from "./landing-notice/landing-notice.js";
import type { ManpowerBreakdown } from "@border-empires/sim-protocol";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { buildModBreakdownForPlayer, recomputeMods } from "./tech-domain-bridge/tech-domain-bridge.js";
import { expandDistanceCostMultForPlayer } from "./expand-manpower-price/expand-manpower-price.js";
import { EXPAND_MANPOWER_COST, type ExpandPriceAnchor } from "@border-empires/shared";
import { settleManpowerCostFor } from "./runtime-settlement-rules.js";
import { playerMusterFlagLimit } from "./runtime-muster-tick/muster-auto-fire-shared.js";
import { computeEmpireStorageCap, type EmpireStorageCap } from "./runtime-empire-storage.js";
import type { PlayerRuntimeSummary } from "./player-runtime-summary.js";
import { waypointQueueWireEntries } from "./player-runtime-summary.js";
import type { PlayerDefensibilityMetrics } from "./player-defensibility-metrics.js";
import type { PlayerUpdateEconomySnapshot } from "./player-update-economy/player-update-economy.js";
import type { RuntimePlayer } from "./runtime-types.js";
import type { PendingRespawnNoticeContext } from "./player-respawn-notice.js";
import type { WeaponsFactoryBreakdownCounts } from "./tech-domain-bridge/weapons-factory-mod-breakdown.js";
import { achievementStatsFor, updateAchievements } from "./achievements/achievement-view.js";
import { isAiControlledActor } from "./runtime-player-factory.js";
import type { DormantStructureDetail, ResourceSlotTotals } from "./resource-slot-view/resource-slot-view.js";

/** Dependencies {@link emitPlayerStateUpdate} needs to build and emit a PLAYER_UPDATE message. */
export type RuntimePlayerStateUpdateContext = {
  supplyStateForPlayer?: (id: string) => import("@border-empires/shared").ResourceSupplyPlayerState;
  players: ReadonlyMap<string, RuntimePlayer>;
  /** Map pointers for this player: relic hints, the guide's town lead while they hold no town (guide-town-lead.ts) and its camp lead. */
  mapHintsForPlayer?: (id: string) => import("./guide-town-lead/player-map-hints.js").PlayerMapHints;
  hasActiveOwnedAfc?: (playerId: string) => boolean;
  /** For what an open AFC upgrade would deliver now; absent in fixtures that don't cover it. */
  settledTilesForPlayer?: (playerId: string) => readonly DomainTileState[];
  tiles?: ReadonlyMap<string, DomainTileState>;
  /** The knock-out notice still waiting for this House's Redeploy (runtime-respawn-helpers.ts), for the landless card's cause line. */
  pendingRespawnNoticeFor: (playerId: string) => Pick<PendingRespawnNoticeContext, "at" | "reasonCode" | "fellToPlayerId" | "withdrawn" | "fellAtUnknown"> | undefined;
  /** The notice of this House's last landing; a redeploy's own update carries it once (landing-notice.ts). */
  lastRespawnNoticeFor?: (playerId: string) => PlayerRespawnNotice | undefined;
  /** Who took the most of this player's land in the last 24h (elimination-captor.ts; the flip log survives a restart). */
  topCaptorOf: (playerId: string) => string | undefined;
  lastEmittedStorageCapByPlayer: Map<string, EmpireStorageCap>;
  applyManpowerRegen: (player: RuntimePlayer) => void;
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  /** Settled towns, AFCs and docks EXPAND is priced from (expand-manpower-price.ts). */
  expandPriceAnchorsForPlayer: (playerId: string) => ExpandPriceAnchor[];
  cachedDefensibilityMetrics: (playerId: string, summary: PlayerRuntimeSummary) => PlayerDefensibilityMetrics;
  cachedEconomySnapshot: (player: RuntimePlayer) => PlayerUpdateEconomySnapshot;
  resourceSlotSupplyForPlayer: (playerId: string) => ResourceSlotTotals;
  resourceSlotDemandForPlayer: (playerId: string) => ResourceSlotTotals;
  // Labelled rows behind the supply total; read after resourceSlotSupplyForPlayer (same cached rebuild).
  resourceSlotSourcesForPlayer: (playerId: string) => ResourceSlotSources | undefined;
  dormantStructuresForPlayer: (playerId: string) => DormantStructureDetail[];
  emitPlayerMessage: (command: Pick<CommandEnvelope, "commandId" | "playerId">, payload: Record<string, unknown>) => void;
  playerManpowerCap: (player: RuntimePlayer) => number;
  playerManpowerRegenPerMinute: (player: RuntimePlayer) => number;
  playerLogisticsThroughputPerMinute: (player: RuntimePlayer) => number;
  playerManpowerBreakdown: (player: RuntimePlayer) => ManpowerBreakdown;
  pendingSettlementsSnapshotForPlayer: (playerId: string) => Array<{ x: number; y: number; startedAt: number; resolvesAt: number }>;
  autoSettlementQueueForPlayer: (playerId: string) => Array<{ x: number; y: number }>;
  activeDevelopmentProcessCountForPlayer: (playerId: string) => number;
  weaponsFactoryCountsForPlayer: (playerId: string) => WeaponsFactoryBreakdownCounts;
  /** Tiles this player has explored (explored-tiles-store.ts), for the Cartographer achievement. */
  exploredCountForPlayer?: (playerId: string) => number;
  now?: () => number;
};

/** relicMapHints, guideTownLead (null once the player holds a town, so the client drops its old one) and guideCampLead (null once they have seen a camp). */
const mapHintFields = (context: RuntimePlayerStateUpdateContext, playerId: string): Record<string, unknown> => {
  const hints = context.mapHintsForPlayer?.(playerId);
  return hints ? { relicMapHints: hints.relicMapHints, guideTownLead: hints.guideTownLead ?? null, guideCampLead: hints.guideCampLead ?? null } : {};
};

/** Why a landless House has no land: who took it and when, or its own withdrawal. */
export type LandlessCause = { fellToPlayerId?: string; fellAt?: number; withdrawn?: true };

/**
 * Who took a landless House's land, from its pending knock-out notice: `lastRespawnNoticeByPlayerId` only fills once
 * a Redeploy lands, so it would name the previous knock-out's captor. A restart rebuilds that notice from the
 * saved knock-out (knock-out-record.ts). A House can hold an `auth_recovery` one instead, or have fallen before the
 * record was saved, so without an `eliminated` notice the persisted 24h flip log answers.
 * Sent on every landless update (empty when unknown) so the client never keeps an older one.
 */
export const landlessCause = (context: Pick<RuntimePlayerStateUpdateContext, "pendingRespawnNoticeFor" | "topCaptorOf">, playerId: string): LandlessCause => {
  const pending = context.pendingRespawnNoticeFor(playerId);
  const knockOut = pending?.reasonCode === "eliminated" ? pending : undefined;
  if (knockOut?.withdrawn) return { withdrawn: true };
  const fellToPlayerId = knockOut?.fellToPlayerId ?? context.topCaptorOf(playerId);
  // When the knock-out happened, for the card's "5h ago" (Playtest Run 7: the card said who, never when).
  const fellAt = knockOut && !knockOut.fellAtUnknown && Number.isFinite(knockOut.at) ? { fellAt: knockOut.at } : {};
  return fellToPlayerId ? { fellToPlayerId, ...fellAt } : fellAt;
};

/**
 * Build and emit the PLAYER_UPDATE message for one player: manpower regen,
 * cached economy/defensibility snapshots, storage cap (only included in the
 * payload when it changed since the last emission), and settlement/dev-slot
 * state. Defensibility is computed before the economy snapshot so the latter
 * finds the defensibility cache warm for its integrity multiplier (it would
 * otherwise rebuild it itself; runtime-economy.ts integrityEconMultForPlayer).
 */
export function emitPlayerStateUpdate(
  context: RuntimePlayerStateUpdateContext,
  command: Pick<CommandEnvelope, "commandId" | "playerId">,
  playerId: string = command.playerId
): void {
  const player = context.players.get(playerId);
  if (!player) return;
  // The regen also runs the economy/upkeep accrual, which the income tick
  // relies on reaching every player (AI included) through this call.
  context.applyManpowerRegen(player);
  // AI and barbarian players have no client, so the PLAYER_UPDATE built below
  // was thrown away. Building one rebuilds the economy, defensibility and town
  // network caches (70-200ms each on prod); a burst for all 20 AIs blocked the
  // sim for 2.5s on 2026-12-13 (bug report e9325a27).
  if (isAiControlledActor(player.id, player.isAi)) return;
  const summary = context.summaryForPlayer(playerId);
  const metrics = context.cachedDefensibilityMetrics(playerId, summary);
  const economy = context.cachedEconomySnapshot(player);
  player.strategicProductionPerMinute = economy.strategicProductionPerMinute;
  const storageCap = computeEmpireStorageCap(summary, economy.strategicProductionPerMinute);
  const lastCap = context.lastEmittedStorageCapByPlayer.get(playerId);
  const capChanged =
    !lastCap ||
    lastCap.GOLD !== storageCap.GOLD ||
    lastCap.FOOD !== storageCap.FOOD;
  if (capChanged) context.lastEmittedStorageCapByPlayer.set(playerId, storageCap);
  const supplyState = context.supplyStateForPlayer?.(playerId);
  const integrityPct = Math.round(Math.max(0, Math.min(1, empireIntegrity(metrics.T, metrics.Es, metrics.Ts))) * 100);
  const achievements = updateAchievements(player, achievementStatsFor(player, { townTiers: summary.ownedTownTierByTile.values(), tilesExplored: context.exploredCountForPlayer?.(playerId) ?? 0, ownedTiles: metrics.T, integrityPct }), context.now?.() ?? Date.now());
  context.emitPlayerMessage(
    { commandId: command.commandId, playerId },
    {
      ...(player.afcRecovery ? { afcRecovery: structuredClone(player.afcRecovery) } : {}),
      ...(player.afcUpgradeRuleset ? { afcUpgradeRuleset: player.afcUpgradeRuleset } : {}),
      ...(player.afcUpgradeRuleset && context.hasActiveOwnedAfc ? { afcUpgradeInstallAllowed: context.hasActiveOwnedAfc(player.id) } : {}),
      // Only sent with a Manifest or upgrade before, so "Current delivery: 4" stood after four more farms (run 13, pt-techtree).
      ...(player.afcUpgradeRuleset && context.settledTilesForPlayer && context.tiles ? { afcInstallationPreviews: afcInstallationPreviews(player, () => context.settledTilesForPlayer!(playerId), context.tiles) } : {}),
      type: "PLAYER_UPDATE",
      ...takeLandingNotice(context.lastRespawnNoticeFor?.(playerId)),
      ...mapHintFields(context, playerId),
      gold: player.points,
      mods: player.mods ?? recomputeMods(player),
      modBreakdown: buildModBreakdownForPlayer(player, context.weaponsFactoryCountsForPlayer(playerId)),
      manpower: player.manpower,
      manpowerCap: context.playerManpowerCap(player),
      manpowerRegenPerMinute: context.playerManpowerRegenPerMinute(player),
      nextManpowerBatchAmount: nextManpowerBatchAmount(player, context.playerManpowerCap(player), context.playerManpowerRegenPerMinute(player)),
      // EXPAND is priced per tile by distance from these anchors
      // (expand-manpower-price.ts); the client prices each target with the
      // same rule. expandManpowerCost is the base price, the cheapest claim.
      expandManpowerCost: EXPAND_MANPOWER_COST,
      expandPriceAnchors: context.expandPriceAnchorsForPlayer(playerId),
      expandDistanceCostMult: expandDistanceCostMultForPlayer(player),
      settleManpowerCost: settleManpowerCostFor(player),
      // Free (0 ms) garrisons left of the first INSTANT_GARRISON_COUNT, so the client predicts the right time.
      instantGarrisonsRemaining: instantGarrisonsRemaining(player.lifetimeGarrisons),
      logisticsThroughputPerMinute: context.playerLogisticsThroughputPerMinute(player),
      manpowerBreakdown: context.playerManpowerBreakdown(player),
      incomePerMinute: economy.incomePerMinute,
      strategicResources: {
        FOOD: player.strategicResources?.FOOD ?? 0,
        TITANIUM: player.strategicResources?.TITANIUM ?? 0,
        CRYSTAL: player.strategicResources?.CRYSTAL ?? 0,
        UMBRITE: player.strategicResources?.UMBRITE ?? 0
      },
      strategicProductionPerMinute: economy.strategicProductionPerMinute,
      resourceTradeHoldings: supplyState?.resourceTradeHoldings,
      resourceTradeAgreements: supplyState?.resourceTradeAgreements,
      resourceSlots: {
        supply: context.resourceSlotSupplyForPlayer(playerId),
        demand: context.resourceSlotDemandForPlayer(playerId),
        ...(() => { const sources = context.resourceSlotSourcesForPlayer(playerId); return sources ? { sources } : {}; })(),
        ...(economy.networkSupply ? { bonusSupply: economy.networkSupply } : {})
      },
      // §14.2: which of this player's structures are currently dormant
      // (slot demand not covered by supply), and which resource(s) each one
      // is short — feeds the client's greyed-out/"unpowered" indicator.
      dormantStructures: context.dormantStructuresForPlayer(playerId),
      // §20: durable per-player event log, sent in full like
      // strategicResources/dormantStructures above rather than diffed —
      // bounded to PLAYER_EVENT_LOG_MAX_ENTRIES, so the redundancy costs
      // little and keeps this consistent with every other field here.
      eventLog: player.eventLog ?? [],
      economyBreakdown: economy.economyBreakdown,
      upkeepPerMinute: economy.upkeepPerMinute,
      upkeepLastTick: economy.upkeepLastTick,
      T: metrics.T,
      // Live (not the cached metrics): true opens the client's "Your empire fell" + Redeploy (client-landing-wait.ts).
      landless: summary.territoryTileKeys.size === 0,
      ...(summary.territoryTileKeys.size === 0 ? { landlessCause: landlessCause(context, playerId) } : {}),
      E: metrics.E,
      Ts: metrics.Ts,
      Es: metrics.Es,
      // Authoritative empire-integrity percentage (global perimeter-ratio
      // model, defensibilityScore) — sent alongside the raw T/E/Ts/Es counts
      // (still used by client breakdown/tips UI) so the client can display the
      // real mechanic instead of recomputing an approximation client-side from
      // just two aggregate numbers.
      integrityPct,
      achievements,
      pendingSettlements: context.pendingSettlementsSnapshotForPlayer(playerId),
      autoSettlementQueue: context.autoSettlementQueueForPlayer(playerId),
      devQueue: summary.devQueue.map((entry) => ({
        tileKey: entry.tileKey,
        x: entry.x,
        y: entry.y,
        kind: entry.kind,
        ...(entry.structureType ? { structureType: entry.structureType } : {}),
        ...(entry.tier ? { tier: entry.tier } : {}),
        queuedAt: entry.queuedAt,
        // Lets the client dispatch a reserved entry without its own manpower check, and hold a waiting one.
        ...(entry.reservedManpower ? { manpowerReserved: true } : {}),
        ...(entry.awaitingManpower ? { awaitingManpower: true } : {})
      })),
      waypointQueue: waypointQueueWireEntries(summary.waypointQueue),
      developmentProcessLimit: developmentProcessLimitForPlayer(player),
      activeDevelopmentProcessCount: context.activeDevelopmentProcessCountForPlayer(playerId),
      // Base MUSTER_MAX_TILES plus tech/domain/wonder bonuses -- the same cap
      // handleSetMusterCommand enforces server-side. Sent down so the client
      // can tell it's at its cap *before* attempting to auto-create a new
      // muster flag, instead of firing a SET_MUSTER that's silently rejected
      // and only discovered 5s later via the request-timeout fallback.
      musterFlagLimit: playerMusterFlagLimit(player),
      autoSettle: autoSettlePrefsForOutput(player.autoSettle),
      ...(capChanged ? { storageCap } : {})
    }
  );
}
