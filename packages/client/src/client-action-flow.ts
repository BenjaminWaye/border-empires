import { processPendingMusterAttacksWithFlagOrders as processPendingMusterAttacksFromModule } from "./client-launch-attack-effort/client-pending-muster-with-orders.js";
import { processAutoBuilds } from "./client-structure-build-trigger/client-process-auto-builds.js"; import { blockOfflineGameCommand } from "./client-offline-command-guard/client-offline-command-guard.js";
import { dispatchTileAetherAction } from "./client-afc-upgrades/client-afc-tower-action.js";
import { createGarrisonManyFlow } from "./client-garrison-many/client-garrison-many.js";
import { openDiplomacyForPlayer } from "./client-tile-action-diplomacy/client-tile-action-diplomacy.js";
import { devQueueTierForIndex, devQueueTierRelativeIndex, FRONTIER_CLAIM_COST, rushBuyPriceGold, SETTLE_MANPOWER_COST, structureSkipsSettledRequirement, type BuildableStructureType, type ChosenStructureTier, type FrontierDecayKind, type SlotResource } from "@border-empires/shared";
import { enqueueAdjacentExpandWaypoint, waypointBlockReasonMessage } from "./client-adjacent-expand-claim/client-adjacent-expand-claim.js";
import { isRelayBeaconPlacementRetap, startRelayBeaconChain } from "./client-relay-beacon-placement/client-relay-beacon-placement.js";
import { persistedFoggedTileFallback } from "./client-action-flow-fogged-tile-fallback.js";
import { isPendingExpansionTarget } from "./client-action-flow-pending-expansion-target.js";
import { constructionCountdownLineForTile as constructionCountdownLineForTileFromModule } from "./client-construction-countdown/client-construction-countdown.js";
import { handleConverterTileAction } from "./client-converter-actions.js";
import { canAffordCost } from "./client-constants.js";
import { resolveMyReachCached } from "./client-reach-authoritative/client-reach-authoritative.js";
import { playerDisplayNameForOwnerFromState } from "./client-owner-name/client-owner-name.js";
import { captureAttackProgressView, incomingAttackProgressView } from "./client-battle-progress/client-battle-progress.js";
import { connectedEnemyRegionKeys, connectedOwnedFrontierKeys } from "./client-connected-region/client-connected-region.js";
import { ownTowerReadyInMs } from "./client-observatory-cooldown/client-observatory-cooldown.js";
import { formatCooldownShort } from "./client-app-runtime-utils.js";
import {
  activeTruceWithPlayerFromState,
  explainActionFailureFromServer
} from "./client-player-actions.js";
import { createPlayerActionShortcuts } from "./client-player-action-shortcuts/client-player-action-shortcuts.js";
import { ensureClientCommandEnvelope } from "./client-command-envelope/client-command-envelope.js";
import { pacedSocketSend } from "./client-command-pacer/client-command-pacer.js";
import { clearMusterTransitForAttack } from "./client-muster-transit/client-muster-transit.js";
import { handleMarchPickClick } from "./client-march-origin-picking/client-march-origin-picking.js";
import { handleScoutDronePickClick } from "./client-scout-drone/client-scout-drone-picking.js"; import { openRelicSiteCardAt } from "./client-relic-overlay/relic-site-plates.js"; // a tap on a relic site opens its card, not a scout plan
import { handleCrystalTargetingClick } from "./client-tile-action-logic/client-crystal-targeting.js";
import { dispatchMusterTileAction } from "./client-muster-tile-actions.js";
import { dispatchSimpleTileCommand } from "./client-abandon-territory-confirm/client-abandon-territory-confirm.js";
import { recordClientDebugEvent } from "./client-debug/client-debug.js";
import { blockUnsupportedRewriteMessage } from "./client-send-message-guard/client-send-message-guard.js";
import { showVisibleActionWarning } from "./client-visible-action-warning.js";
import { createAttackPreviewReaders } from "./client-attack-preview-flow/client-attack-preview-flow.js";
import {
  activeSettlementProgressEntries as activeSettlementProgressEntriesFromModule,
  applyPendingSettlementsFromServer as applyPendingSettlementsFromServerFromModule,
  attackQueueFailureReason as attackQueueFailureReasonFromModule,
  buildFrontierQueue as buildFrontierQueueFromModule,
  cancelQueuedSettlement as cancelQueuedSettlementFromModule,
  cancelQueuedBuild as cancelQueuedBuildFromModule,
  moveQueuedEntryToFront as moveQueuedEntryToFrontFromModule,
  waypointIndexForTile as waypointIndexForTileFromModule,
  cancelQueuedWaypointEntry as cancelQueuedWaypointEntryFromModule,
  moveWaypointToFront as moveWaypointToFrontFromModule,
  actionQueueIndexForTile as actionQueueIndexForTileFromModule,
  cancelQueuedExpandEntry as cancelQueuedExpandEntryFromModule,
  moveActionQueueEntryToFront as moveActionQueueEntryToFrontFromModule,
  cleanupExpiredSettlementProgress as cleanupExpiredSettlementProgressFromModule,
  clearSettlementProgressByKey as clearSettlementProgressByKeyFromModule,
  clearSettlementProgressForTile as clearSettlementProgressForTileFromModule,
  developmentSlotReason as developmentSlotReasonFromModule,
  developmentSlotSummary as developmentSlotSummaryFromModule,
  dropQueuedTargetKeyIfAbsent as dropQueuedTargetKeyIfAbsentFromModule,
  enqueueTarget as enqueueTargetFromModule,
  primarySettlementProgress as primarySettlementProgressFromModule,
  processActionQueue as processActionQueueFromModule,
  processDevelopmentQueue as processDevelopmentQueueFromModule,
  queuedSettleAwaitsManpower,
  queueDevelopmentAction as queueDevelopmentActionFromModule,
  queueSpecificTargets as queueSpecificTargetsFromModule,
  queuedDevelopmentEntryForTile as queuedDevelopmentEntryForTileFromModule,
  queuedSettlementIndexForTile as queuedSettlementIndexForTileFromModule,
  queuedEntryIndexForTile as queuedEntryIndexForTileFromModule,
  reconcileActionQueue as reconcileActionQueueFromModule,
  requestAttackPreviewForTarget as requestAttackPreviewForTargetFromModule,
  requestSettlement as requestSettlementFromModule,
  resetAttackPreviewState,
  sendDevelopmentBuild as sendDevelopmentBuildFromModule,
  settlementProgressForTile as settlementProgressForTileFromModule,
  syncOptimisticSettlementTile as syncOptimisticSettlementTileFromModule,
  type DevelopmentSlotSummary
} from "./client-queue-logic/client-queue-logic.js";
import { cancelQueuedAutoSettle as cancelQueuedAutoSettleFromModule } from "./client-queue-logic/client-cancel-queued-auto-settle.js";
import { handleTownPlotAction, requestGarrisonWithTownRing } from "./client-town-ring-garrison/client-town-plot-garrison.js";
import { processAutoSettleTargetsForState } from "./client-auto-settle-targets/client-process-auto-settle-targets.js";
import { structureDisplayLabel as structureDisplayLabelFromModule } from "./client-structure-display-label/client-structure-display-label.js";
import { queueSettleForExpandingTile as queueSettleForExpandingTileFromModule } from "./client-settle-land-queue/client-settle-land-queue.js";
import {
  triggerBuildForStructureType as triggerBuildForStructureTypeFromModule,
  type BuildDispatchDeps
} from "./client-structure-build-trigger/client-structure-build-trigger.js";
import { announceDiscoveryTipForState } from "./client-onboarding-ui-gate/client-onboarding-ui-overlays.js";
import {
  buildFortOnSelected as buildFortOnSelectedFromModule,
  buildSiegeBatteryOnSelected as buildSiegeBatteryOnSelectedFromModule,
  cancelOngoingCapture as cancelOngoingCaptureFromModule,
  hideTileActionMenu as hideTileActionMenuFromModule,
  settleSelected as settleSelectedFromModule,
  uncaptureSelected as uncaptureSelectedFromModule
} from "./client-selected-actions/client-selected-actions.js";
import {
  aetherWallDirectionTargetTiles as aetherWallDirectionTargetTilesFromModule,
  beginCrystalTargeting as beginCrystalTargetingFromModule,
  canPlaceAetherWallFromOrigin as canPlaceAetherWallFromOriginFromModule,
  clearCrystalTargeting as clearCrystalTargetingFromModule,
  computeCrystalTargets as computeCrystalTargetsFromModule,
  crystalTargetingTitle as crystalTargetingTitleFromModule,
  crystalTargetingTone as crystalTargetingToneFromModule,
  executeCrystalTargeting as executeCrystalTargetingFromModule,
  hasAetherBridgeCapability as hasAetherBridgeCapabilityFromModule,
  hasAetherWallCapability as hasAetherWallCapabilityFromModule,
  hasOwnedLandWithinClientRange as hasOwnedLandWithinClientRangeFromModule,
  hasRevealCapability as hasRevealCapabilityFromModule,
  hasSiphonCapability as hasSiphonCapabilityFromModule,
  hasTerrainShapingCapability as hasTerrainShapingCapabilityFromModule,
  isOwnedBorderTile as isOwnedBorderTileFromModule,
  lineStepsBetween as lineStepsBetweenFromModule,
  menuActionsForSingleTile as menuActionsForSingleTileFromModule,
  validAetherWallDirectionsForTile as validAetherWallDirectionsForTileFromModule,
  tileActionAvailability as tileActionAvailabilityFromModule
} from "./client-tile-action-logic/client-tile-action-logic.js";
import {
  chebyshevDistanceClient as chebyshevDistanceClientFromModule,
  dockSupportedByHarborExchangeForTile as dockSupportedByHarborExchangeForTileFromModule,
  dormantResourcesForTile as dormantResourcesForTileFromModule, observatoryTileRank,
  hideTechLockedTileAction as hideTechLockedTileActionFromModule,
  hostileObservatoryProtectingTile as hostileObservatoryProtectingTileFromModule,
  isTileOwnedByAlly as isTileOwnedByAllyFromModule,
  requiredTechForTileAction as requiredTechForTileActionFromModule,
  shouldOptimisticallyBuildOnSelectedTile as shouldOptimisticallyBuildOnSelectedTileFromModule,
  splitTileActionsIntoTabs as splitTileActionsIntoTabsFromModule,
  tileActionIsBuilding as tileActionIsBuildingFromModule,
  tileActionIsCrystal as tileActionIsCrystalFromModule
} from "./client-tile-action-support/client-tile-action-support.js";
import { handleGenericBuildAction } from "./client-generic-build-action.js";
import { afcArmTapMenuOptions, handleAfcTileAction, ownAfcFootprintTapTarget } from "./client-afc-tile-action.js";
import {
  areaEffectModifiersForTileWithDomainDebugLog
} from "./client-structure-effects/client-structure-effects.js";
import { createBuildingPlacementFlow } from "./client-building-placement/client-building-placement.js";
import { openBulkTileActionMenu as openBulkTileActionMenuFromModule, openSingleTileActionMenu as openSingleTileActionMenuFromModule, renderTileActionMenu as renderTileActionMenuFromModule } from "./client-tile-action-menu-ui/client-tile-action-menu-ui.js";
import {
  buildDetailTextForAction as buildDetailTextForActionFromModule,
  constructionProgressForTile as constructionProgressForTileFromModule,
  menuOverviewForTile as menuOverviewForTileFromModule,
  ownTownDetailRecoveryNeeded, ownTownEconomyFieldsPartial,
  tileMenuViewForTile as tileMenuViewForTileFromModule,
  tileProductionRequirementLabel as tileProductionRequirementLabelFromModule
} from "./client-tile-menu-view/client-tile-menu-view.js";
import { quickforgeRushBuyContextForState } from "./client-tile-menu-view/client-tile-menu-quickforge-rush-buy.js"; import { buildMusterCommitView } from "./client-muster-commit-tab/client-muster-commit-tab.js";
import { constructionRemainingMsForTile } from "./client-construction-remaining-ms/client-construction-remaining-ms.js";
import {
  createQueuedDevelopmentProgressBuilders,
  queuedWaypointProgressForTile as queuedWaypointProgressForTileFromModule,
  queuedExpandProgressForTile as queuedExpandProgressForTileFromModule,
  queuedAutoSettleNextForTile as queuedAutoSettleNextForTileFromModule
} from "./client-tile-menu-queue-progress/client-tile-menu-queue-progress.js";
import { confirmPromptOffer, confirmTapAction, confirmTapActionForTile, confirmTapReady, createTapConfirm, neutralTileClickOutcome, offerBesideTileSheet } from "./client-tile-interaction/client-tile-interaction.js";
import { createSheetDismissDisarm } from "./client-tile-interaction/client-tap-confirm-dismiss.js";
import { createTapConfirmButton } from "./client-tap-confirm-button/client-tap-confirm-button.js";
import { handleWaypointAction } from "./client-waypoint-action-handlers.js";
import { openUnexploredTileActionMenu } from "./client-unexplored-tile-menu/client-unexplored-tile-menu.js";
import { revealWholeMapInTrue3DMode } from "./client-renderer-mode.js";
import type { RealtimeSocket } from "./client-socket-types.js";
import type { ClientState } from "./client-state/client-state.js";
import type {
  ActiveTruceView,
  CrystalTargetingAbility,
  OptimisticStructureKind,
  Tile,
  TileActionDef,
  TileMenuProgressView,
  TileMenuTab,
  TileMenuView,
  TileOverviewLine,
  TileTimedProgress
} from "./client-types.js";
import { debugTileLog, tileMatchesDebugKey, tileSyncDebugEnabled, verboseTileDebugEnabled } from "./client-debug/client-debug.js";
import { createMusterWatchGuard } from "./client-muster-watch/client-muster-watch.js";
import { retortTargetResourceForAction } from "./client-retort-target-resource.js";
import { attackWireMessage } from "./client-attack-commit/client-attack-commit.js";
import { launchAttacksWithEffort, type AttackLaunchDeps } from "./client-launch-attack-effort/client-launch-attack-effort.js";
import { dispatchPactGatedAction } from "./client-pact-attack-gate/client-pact-attack-gate.js";
import { announcePredictedCombatOutcome } from "./client-network/client-combat-result-notifications.js";
import { FRONTIER_CLAIM_BLOCKED_TITLE, frontierClaimBlockedMessage, reportBulkFrontierClaim } from "./client-frontier-claim-blocked/client-frontier-claim-blocked.js";

type ActionFlowDeps = Record<string, any> & {
  state: ClientState;
  ws: RealtimeSocket;
  wsUrl: string;
  canvas: HTMLCanvasElement;
  techPickEl: HTMLSelectElement;
  tileActionMenuEl: HTMLDivElement;
  placementOverlayEl: HTMLDivElement;
  placementLabelEl: HTMLDivElement;
};
export { shouldRefreshTileDetailOnPress, shouldSendTileDetailRequest } from "./client-tile-interaction/client-tile-detail-request-rules.js";
import { shouldRefreshTileDetailOnPress, shouldSendTileDetailRequest, type TileDetailRequestOptions } from "./client-tile-interaction/client-tile-detail-request-rules.js";

export const createClientActionFlow = (deps: ActionFlowDeps) => {
  const {
    state,
    ws,
    wsUrl,
    techPickEl,
    tileActionMenuEl,
    keyFor,
    parseKey,
    wrapX,
    wrapY,
    terrainAt,
    viewportSize,
    isAdjacent,
    pickOriginForTarget,
    setAuthStatus,
    syncAuthOverlay,
    pushFeed,
    renderHud,
    requestViewRefresh,
    selectedTile,
    applyOptimisticTileState,
    clearOptimisticTileState,
    applyOptimisticStructureBuild,
    applyOptimisticStructureRemoval,
    applyOptimisticStructureCancel,
    mergeServerTileWithOptimisticState,
    hideTileActionMenu: hideTileActionMenuFromDeps,
    ownerSpawnShieldActive,
    worldTileRawFromPointer,
    computeDragPreview,
    showCaptureAlert,
    notifyInsufficientGoldForFrontierAction,
    supportedOwnedTownsForTile,
    supportedOwnedDocksForTile,
    townHasSupportStructure,
    prettyToken,
    terrainLabel,
    displayTownGoldPerMinute,
    tileHistoryLines,
    structureGoldCost,
    structureCostText
  } = deps;

  const requireAuthedSession = (
    message = state.authRetrying
      ? "Server is reconnecting. Please wait a moment."
      : "Finish sign-in before interacting with the map."
  ): boolean => {
    if (state.authReady && state.authSessionReady && state.connection === "initialized") return true;
    if (!state.authReady && ws.readyState === ws.OPEN && state.authSessionReady && state.connection === "initialized") return true;
    if (!state.authReady) {
      setAuthStatus(message, "error");
      syncAuthOverlay();
      return false;
    }
    if (state.authSessionReady && state.connection === "initialized") return true;
    setAuthStatus(message, "error");
    syncAuthOverlay();
    return false;
  };


  const sendGameMessage = (payload: unknown, message?: string): boolean => {
    if (blockOfflineGameCommand(state, showCaptureAlert) || !requireAuthedSession(message)) {
      return false;
    }
    if (
      blockUnsupportedRewriteMessage(payload, {
        state,
        pushFeed,
        showCaptureAlert
      })
    ) {
      return false;
    }
    const maybeRewritePayload =
      payload && typeof payload === "object"
        ? (payload as { type?: unknown; commandId?: unknown; clientSeq?: unknown; disabled?: unknown })
        : undefined;
    ensureClientCommandEnvelope(state, maybeRewritePayload);
    if (
      typeof window !== "undefined" &&
      (window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1" ||
        window.location.hostname === "0.0.0.0" ||
        window.localStorage.getItem("tile-sync-debug") === "1")
    ) {
      const typedPayload = payload as {
        type?: string;
        x?: number;
        y?: number;
        fromX?: number;
        fromY?: number;
        toX?: number;
        toY?: number;
        commandId?: string;
        clientSeq?: number;
      };
      if (
        typedPayload.type === "SETTLE" ||
        typedPayload.type === "EXPAND" ||
        typedPayload.type === "ATTACK" ||
        typedPayload.type === "REQUEST_TILE_DETAIL"
      ) {
        console.info("[tile-sync] client_send", typedPayload);
      }
    }
    if (maybeRewritePayload?.type === "SET_FOG_DISABLED") {
      recordClientDebugEvent("info", "fog-reveal", "ws-send", {
        disabled: maybeRewritePayload.disabled === true,
        authSessionReady: state.authSessionReady,
        connection: state.connection,
        fogDisabled: state.fogDisabled,
        eligible: state.mapRevealEligible
      });
      console.info("[fog-reveal] ws-send", {
        disabled: maybeRewritePayload.disabled === true,
        authSessionReady: state.authSessionReady,
        connection: state.connection,
        fogDisabled: state.fogDisabled,
        eligible: state.mapRevealEligible
      });
    }
    return pacedSocketSend(ws, payload, () => ws.readyState === ws.OPEN && state.authSessionReady && state.connection === "initialized");
  };

  const requestTileDetailIfNeeded = (tile: Tile | undefined, options: TileDetailRequestOptions = {}): void => {
    // Detail-level=full means the gateway already enriched this tile once.
    // Skip unless the most recent payload dropped owner-economy fields (which
    // the partial gate detects), in which case a fresh REQUEST_TILE_DETAIL
    // is the recovery path.
    if (!shouldSendTileDetailRequest(tile, state.me, options)) return;
    if (ws.readyState !== ws.OPEN || !state.authSessionReady || state.connection !== "initialized") return;
    const tileKey = keyFor(tile.x, tile.y);
    const now = Date.now();
    const lastRequestedAt = state.tileDetailRequestedAt.get(tileKey) ?? 0;
    const lastReceivedAt = state.tileDetailReceivedAt.get(tileKey) ?? 0;
    // Recovery path: when shouldSendTileDetailRequest fired because an owned
    // town is missing economy fields (Production/Support/Upkeep), the prior
    // full-detail response is by definition stale — bypass the 60s freshness
    // gate so the recovery REQUEST_TILE_DETAIL actually reaches the gateway.
    // The in-flight dedupe + 1.5s throttle still suppress runaway re-sends.
    const isOwnedTownRecovery = ownTownDetailRecoveryNeeded(tile, state.me);
    if (!options.force) {
      // Skip if a fresh full-detail response landed within the last 60s — town
      // economy fields don't change fast enough to justify another round-trip,
      // and the gateway path is expensive under load. Skipped for the owned-
      // town recovery path above.
      if (!isOwnedTownRecovery && now - lastReceivedAt < 60_000) return;
      // Skip if a request is already in flight (sent but no response yet).
      // 15s cap protects against a dropped response stranding the tile forever.
      if (lastRequestedAt > lastReceivedAt && now - lastRequestedAt < 15_000) return;
      // Fallback throttle preserves the prior 1.5s send-rate ceiling.
      if (now - lastRequestedAt < 1500) return;
    }
    ws.send(JSON.stringify({ type: "REQUEST_TILE_DETAIL", x: tile.x, y: tile.y }));
    state.tileDetailRequestedAt.set(tileKey, now);
  };

  const { sendAllianceRequest, sendTruceRequest, breakAlliance, breakTruce, chooseTech, chooseDomain } =
    createPlayerActionShortcuts({ state, techPickEl, ws, wsUrl, setAuthStatus, syncAuthOverlay, pushFeed, renderHud, sendGameMessage });
  const activeTruceWithPlayer = (playerId?: string | null): ActiveTruceView | undefined =>
    activeTruceWithPlayerFromState(state, playerId);

  const explainActionFailure = (
    code: string,
    message: string,
    opts?: { cooldownRemainingMs?: number; formatCooldownShort?: (ms: number) => string }
  ): string => explainActionFailureFromServer(code, message, { ...opts, combatLock: { state, wrap: (x, y) => ({ x: wrapX(x), y: wrapY(y) }) } });

  const enqueueTarget = (x: number, y: number): boolean => enqueueTargetFromModule(state, x, y, keyFor);

  const buildFrontierQueue = (
    candidates: string[],
    enqueue: (x: number, y: number) => boolean
  ): { queued: number; skipped: number; queuedKeys: string[] } =>
    buildFrontierQueueFromModule(state, candidates, { keyFor, parseKey, wrapX, wrapY, enqueue, hasOrigin: (x, y) => Boolean(pickOriginForTarget(x, y, false)) });

  const queueDragSelection = (): { queued: number; skipped: number } =>
    buildFrontierQueue([...state.dragPreviewKeys], (x, y) => enqueueTarget(x, y));

  const applyPendingSettlementsFromServer = (
    entries: Array<{ x: number; y: number; startedAt: number; resolvesAt: number }> | undefined
  ): void =>
    applyPendingSettlementsFromServerFromModule(state, entries, {
      keyFor,
      syncOptimisticSettlementTile,
      clearOptimisticTileState,
      requestViewRefresh
    });

  const queueSpecificTargets = (
    targetKeys: string[]
  ): { queued: number; skipped: number; queuedKeys: string[] } =>
    queueSpecificTargetsFromModule(state, targetKeys, {
      parseKey,
      keyFor,
      isTileOwnedByAlly,
      pickOriginForTarget,
      enqueueTarget,
      buildFrontierQueue
    });

  const attackQueueFailureReason = (tile: Tile): string =>
    attackQueueFailureReasonFromModule(state, tile, { ownerSpawnShieldActive, pickOriginForTarget });

  const dropQueuedTargetKeyIfAbsent = (targetKey: string): void =>
    dropQueuedTargetKeyIfAbsentFromModule(state, targetKey, { keyFor });

  const processPendingMusterAttacks = (): void =>
    processPendingMusterAttacksFromModule(state, { keyFor, isAdjacent, pushFeed, sendGameMessage });

  const reconcileActionQueue = (): void => {
    reconcileActionQueueFromModule(state, { keyFor, pickOriginForTarget, clearOptimisticTileState });
    processPendingMusterAttacks();
  };

  const developmentSlotSummary = (): DevelopmentSlotSummary => developmentSlotSummaryFromModule(state, { busyDevelopmentProcessCount: deps.busyDevelopmentProcessCount });

  const developmentSlotReason = (summary = developmentSlotSummary()): string => developmentSlotReasonFromModule(summary);

  const requestSettlement = (
    x: number,
    y: number,
    opts?: { allowQueueWhenBusy?: boolean; fromQueue?: boolean; suppressWarnings?: boolean; forceQueue?: boolean; manpowerReserved?: boolean }
  ): boolean =>
    requestSettlementFromModule(state, x, y, {
      keyFor,
      pushFeed,
      renderHud,
      queueDevelopmentAction,
      developmentSlotSummary,
      developmentSlotReason,
      showCaptureAlert, sendGameMessage,
      syncOptimisticSettlementTile,
      ...(opts ? { opts } : {})
    });

  const sendDevelopmentBuild = (
    payload: ClientState["developmentQueue"][number] extends infer T ? T extends { kind: "BUILD"; payload: infer P } ? P : never : never,
    optimistic: () => void,
    opts: {
      x: number;
      y: number;
      label: string;
      optimisticKind: OptimisticStructureKind;
      allowQueueWhenBusy?: boolean;
      fromQueue?: boolean;
      suppressWarnings?: boolean;
    }
  ): boolean =>
    sendDevelopmentBuildFromModule(state, payload, optimistic, opts, {
      keyFor,
      queueDevelopmentAction,
      developmentSlotSummary,
      developmentSlotReason,
      pushFeed, showCaptureAlert,
      renderHud,
      sendGameMessage
    });

  const optimisticStructureBuildForAction = (actionId: TileActionDef["id"], tile: Tile, kind: OptimisticStructureKind) => (): void => {
    if (!shouldOptimisticallyBuildOnSelectedTile(actionId, tile)) return;
    applyOptimisticStructureBuild(tile.x, tile.y, kind);
  };

  const structureDisplayLabel = (structureType: BuildableStructureType): string =>
    structureDisplayLabelFromModule(structureType, state);

  const buildDispatchDeps = (): BuildDispatchDeps => ({ sendDevelopmentBuild, applyOptimisticStructureBuild, structureDisplayLabel });

  const triggerBuildForStructureType = (structureType: BuildableStructureType, tile: Tile, tier?: ChosenStructureTier): void =>
    triggerBuildForStructureTypeFromModule(structureType, tile, state, { ...buildDispatchDeps(), renderPlacementOverlay, renderHud }, tier);

  // Owned-tile build entry point: settles-then-builds on a FRONTIER tile (mirroring the Relay Beacon frontier chain) or
  // builds immediately on SETTLED -- or, for the siege ladder (structureSkipsSettledRequirement), on FRONTIER too, no settle. A 2nd build click on a tile already queued is blocked, not overwritten.
  const handleBuildAction = (actionId: string, structureType: BuildableStructureType, selected: Tile, tier?: ChosenStructureTier, placementConfirmed = false): void => {
    const targetKey = keyFor(selected.x, selected.y);
    const isActiveCaptureTarget = isPendingExpansionTarget(state, selected.x, selected.y);
    const skipsSettle = structureSkipsSettledRequirement(structureType);
    if (selected.ownerId !== state.me && !isActiveCaptureTarget) { hideTileActionMenu(); return; }
    // A Relay Beacon on own FRONTIER land also opens placement (reach preview + Confirm) before the garrison spends.
    if (selected.ownershipState === "SETTLED" || (selected.ownerId === state.me && (skipsSettle || (structureType === "RELAY_BEACON" && !placementConfirmed)))) {
      hideTileActionMenu();
      triggerBuildForStructureType(structureType, selected, tier);
      return;
    }
    if (state.autoBuildTargets.has(targetKey)) {
      showVisibleActionWarning({ pushFeed, showCaptureAlert }, "Build already queued", "A build is already queued for this tile.");
      hideTileActionMenu();
      return;
    }
    // Still waiting on an in-flight EXPAND -- siege ladder builds the instant it lands (no settle step), everything else still settles first.
    if (!skipsSettle) state.autoSettleTargets.add(targetKey);
    state.autoBuildTargets.set(targetKey, structureType);
    sendGameMessage({ type: "CLAIM_CONTINUATION_SET", x: selected.x, y: selected.y, structureType, ...(tier ? { tier } : {}) }); // server-durable continuation, see runtime-claim-continuation-command-handlers.ts
    pushFeed(
      skipsSettle || isActiveCaptureTarget
        ? `Queued ${skipsSettle ? "build" : "garrison + build"} ${structureDisplayLabel(structureType)} at (${selected.x}, ${selected.y}) — starts once the expansion completes.`
        : `Garrisoning (${selected.x}, ${selected.y}) — garrison + build ${structureDisplayLabel(structureType)}.`,
      "info", "info"
    );
    // processAutoSettleTargets fires requestSettlement itself once owned (tick loop).
    if (!isActiveCaptureTarget && !skipsSettle) requestSettlement(selected.x, selected.y);
    hideTileActionMenu();
  };

  const processAutoBuildTargets = (): void => processAutoBuilds(state, triggerBuildForStructureType, { pushFeed });

  // Runtime loop's periodic tick: auto-settle targets and town ring garrisons (client-process-auto-settle-targets.ts).
  const processAutoSettleTargets = (): void => processAutoSettleTargetsForState(state, requestSettlement);

  const processDevelopmentQueue = (): boolean =>
    processDevelopmentQueueFromModule(state, {
      ws,
      authSessionReady: state.authSessionReady && state.connection === "initialized",
      developmentSlotSummary,
      requestSettlement: (x, y, opts) => requestSettlement(x, y, opts),
      sendDevelopmentBuild: (payload, optimistic, opts) => sendDevelopmentBuild(payload, optimistic, opts),
      applyOptimisticStructureBuild,
      applyOptimisticStructureRemoval,
      pushFeed,
      renderHud,
      sendGameMessage
    });

  // The muster-transit deferred send; carries the chosen effort (client-attack-commit.ts).
  const sendAttackMessage = (fromX: number, fromY: number, toX: number, toY: number, commandId: string, clientSeq: number, commitManpower?: number): void =>
    ws.send(JSON.stringify(attackWireMessage(state, { fromX, fromY, toX, toY, commandId, clientSeq, commitManpower })));

  const processActionQueue = (): boolean =>
    processActionQueueFromModule(state, {
      ws,
      authSessionReady: state.authSessionReady && state.connection === "initialized",
      keyFor,
      isAdjacent,
      isTileOwnedByAlly,
      pickOriginForTarget,
      notifyInsufficientGoldForFrontierAction,
      applyOptimisticTileState,
      pushFeed,
      renderHud,
      sendSetMuster: (x, y, mode) => sendGameMessage({ type: "SET_MUSTER", x, y, mode }),
      sendGameMessage
    });

  const combatResolutionAlert = (
    msg: Record<string, unknown>,
    context?: { targetTileBefore: Tile | undefined; originTileBefore: Tile | undefined }
  ): { title: string; detail: string; tone: "success" | "warn"; manpowerLoss?: number } =>
    deps.combatResolutionAlert(msg, context);

  const applyCombatOutcomeMessage = (msg: Record<string, unknown>, opts?: { predicted?: boolean }): void => {
    const target = msg.target as { x: number; y: number } | undefined;
    const targetBefore = (() => (target ? state.tiles.get(keyFor(target.x, target.y)) : undefined))();
    const originBefore = (() => {
      const origin = msg.origin as { x: number; y: number } | undefined;
      return origin ? state.tiles.get(keyFor(origin.x, origin.y)) : undefined;
    })();
    const changes =
      (msg.changes as Array<{
        x: number;
        y: number;
        ownerId?: string;
        ownershipState?: "FRONTIER" | "SETTLED" | "BARBARIAN";
        breachShockUntil?: number;
        frontierDecayAt?: number | null;
        frontierDecayKind?: FrontierDecayKind | null;
      }>) ??
      [];
    const resolvedCaptureTargetKey = state.capture ? keyFor(state.capture.target.x, state.capture.target.y) : "";
    for (const c of changes) {
      const tileKey = keyFor(c.x, c.y);
      state.incomingAttacksByTile.delete(tileKey);
      const existing = state.tiles.get(tileKey);
      const incoming: Tile = {
        ...(existing ?? { x: c.x, y: c.y, terrain: terrainAt(c.x, c.y), fogged: false }),
        x: c.x,
        y: c.y,
        fogged: false
      };
      if (c.ownerId) incoming.ownerId = c.ownerId;
      else delete incoming.ownerId;
      if (c.ownershipState) incoming.ownershipState = c.ownershipState;
      else if (!c.ownerId) delete incoming.ownershipState;
      if (typeof c.breachShockUntil === "number") incoming.breachShockUntil = c.breachShockUntil;
      else if ("breachShockUntil" in c && !c.breachShockUntil) delete incoming.breachShockUntil;
      if (typeof c.frontierDecayAt === "number") incoming.frontierDecayAt = c.frontierDecayAt; else if ("frontierDecayAt" in c && !c.frontierDecayAt) delete incoming.frontierDecayAt;
      if (c.frontierDecayKind) incoming.frontierDecayKind = c.frontierDecayKind; else if ("frontierDecayKind" in c && !c.frontierDecayKind) delete incoming.frontierDecayKind;
      const merged = mergeServerTileWithOptimisticState(incoming);
      if (!merged.optimisticPending) clearOptimisticTileState(tileKey);
      state.tiles.set(tileKey, merged);
      // A claim of ours that just landed in no-man's-land (no one's reach; not a town/dock that garrisons itself): explain why it can't be garrisoned and how it can be lost.
      if (merged.ownerId === state.me && existing?.ownerId !== state.me && merged.ownershipState === "FRONTIER" && !merged.reachOwnerId && !merged.town && !merged.dockId && state.discoveryTipQueue && !resolveMyReachCached(state).has(tileKey)) announceDiscoveryTipForState(state, "OUT_OF_REACH_EXPAND", renderHud, { x: merged.x, y: merged.y });
    }
    const resultAlert = combatResolutionAlert(msg, {
      targetTileBefore: targetBefore,
      originTileBefore: originBefore
    });
    const resultTargetKey = target ? keyFor(target.x, target.y) : "";
    const predictedAlreadyShown = Boolean(
      (state.pendingCombatReveal &&
        state.pendingCombatReveal.targetKey === resultTargetKey &&
        state.pendingCombatReveal.revealed &&
        state.pendingCombatReveal.title === resultAlert.title &&
        state.pendingCombatReveal.detail === resultAlert.detail) ||
        (resultTargetKey &&
          deps.wasPredictedCombatAlreadyShown(state.revealedPredictedCombatByKey, resultTargetKey, resultAlert.title, resultAlert.detail))
    );
    if (!predictedAlreadyShown) announcePredictedCombatOutcome(state, msg, targetBefore?.ownerId, resultAlert, { showCaptureAlert });
    if (resultTargetKey) {
      if (opts?.predicted) state.revealedPredictedCombatByKey.set(resultTargetKey, { title: resultAlert.title, detail: resultAlert.detail });
      else state.revealedPredictedCombatByKey.delete(resultTargetKey);
    }
    if (state.pendingCombatReveal && state.pendingCombatReveal.targetKey === resultTargetKey) state.pendingCombatReveal = undefined;
    const resolvedCurrentKey = state.actionCurrent ? keyFor(state.actionCurrent.x, state.actionCurrent.y) : "";
    const targetKey = resolvedCaptureTargetKey || state.actionTargetKey;
    let handedOffToSettle = false;
    if (targetKey && state.autoSettleTargets.has(targetKey)) {
      const settledTile = state.tiles.get(targetKey);
      // Can land outside reach (e.g. a Relay Beacon dying mid-capture); mirror
      // processAutoSettleTargets and drop the doomed settle instead of sending it.
      if (settledTile && settledTile.ownerId === state.me && settledTile.ownershipState === "FRONTIER") {
        if (!resolveMyReachCached(state).has(targetKey)) state.autoBuildTargets.delete(targetKey);
        else if (requestSettlement(settledTile.x, settledTile.y)) {
          handedOffToSettle = true;
          pushFeed(`Auto-garrison started at (${settledTile.x}, ${settledTile.y}).`, "combat", "info");
        }
      }
      state.autoSettleTargets.delete(targetKey);
    }
    if (!handedOffToSettle) state.autoBuildTargets.delete(targetKey);
    state.capture = undefined;
    // Only this attack's flag entry — other flags may still be marching.
    clearMusterTransitForAttack(state, msg.commandId, target);
    if (!handedOffToSettle) {
      state.actionInFlight = false;
      state.actionAcceptedAck = false;
      state.combatStartAck = false;
      state.actionStartedAt = 0;
      if (targetKey) dropQueuedTargetKeyIfAbsent(targetKey);
      if (resolvedCurrentKey) dropQueuedTargetKeyIfAbsent(resolvedCurrentKey);
      const startedNext = processActionQueue();
      if (!startedNext) {
        state.actionTargetKey = "";
        state.actionCurrent = undefined;
      }
    }
    for (const change of changes) {
      if (change.ownerId === state.me && change.ownershipState === "SETTLED") {
        clearSettlementProgressForTile(change.x, change.y);
      }
    }
    resetAttackPreviewState(state);
    renderHud();
  };

  const {
    requestAttackPreviewForHover,
    attackPreviewDetailForTarget,
    attackPreviewPendingForTarget,
    attackPreviewIsStaleForTarget,
    attackPreviewManpowerCostForTarget,
    attackPreviewBreakdownForTarget
  } = createAttackPreviewReaders(state, { ws, keyFor, pickOriginForTarget });

  const requestAttackPreviewForTarget = (to: Tile): void =>
    requestAttackPreviewForTargetFromModule(state, to, {
      ws,
      authSessionReady: state.authSessionReady && state.connection === "initialized",
      keyFor,
      pickOriginForTarget,
      onPreviewTimeout: () => {
        if (!state.tileActionMenu.visible || state.tileActionMenu.mode !== "single") return;
        if (state.tileActionMenu.currentTileKey !== keyFor(to.x, to.y)) return;
        openSingleTileActionMenu(to, state.tileActionMenu.x, state.tileActionMenu.y, { requestAttackPreview: false });
      }
    });

  const buildFortOnSelected = (): void => buildFortOnSelectedFromModule(state, { keyFor, pushFeed, showCaptureAlert, renderHud, sendGameMessage });
  // A town's Garrison also garrisons the tiles around it once the town lands (client-town-ring-garrison.ts).
  const requestGarrison = (x: number, y: number): boolean => {
    const tile = state.tiles.get(keyFor(x, y));
    return tile ? requestGarrisonWithTownRing(state, tile, (tx, ty) => requestSettlement(tx, ty), Date.now()) : requestSettlement(x, y);
  };
  const settleSelected = (): void => settleSelectedFromModule(state, { keyFor, pushFeed, showCaptureAlert, renderHud, requestSettlement: requestGarrison });
  const buildSiegeBatteryOnSelected = (): void => buildSiegeBatteryOnSelectedFromModule(state, { keyFor, pushFeed, showCaptureAlert, renderHud, sendGameMessage });
  const uncaptureSelected = (): void => uncaptureSelectedFromModule(state, { keyFor, pushFeed, showCaptureAlert, renderHud, sendGameMessage });
  const cancelOngoingCapture = (): void => cancelOngoingCaptureFromModule(state, sendGameMessage, (message) => pushFeed(message, "combat", "info"));

  const musterWatchGuard = createMusterWatchGuard();
  const sendUnwatchMusterIfWatching = (): void => {
    if (musterWatchGuard.shouldSendUnwatch()) sendGameMessage({ type: "UNWATCH_MUSTER" });
  };

  const tapConfirm = createTapConfirm(() => `${state.camX},${state.camY},${state.zoom}`); // a pan or zoom lapses the arm
  const confirmButton = createTapConfirmButton(); // the big confirm prompt at the tapped tile
  const sheetDismiss = createSheetDismissDisarm({ win: typeof window === "undefined" ? undefined : window, disarm: tapConfirm.disarm });
  const hideTileActionMenu = (): void => {
    sheetDismiss.sheetHidden(); // a dismissed selection never spends on a later tap
    sendUnwatchMusterIfWatching();
    if (typeof hideTileActionMenuFromDeps === "function") {
      hideTileActionMenuFromDeps();
      return;
    }
    hideTileActionMenuFromModule(state, tileActionMenuEl);
  };

  const tileActionIsCrystal = (id: TileActionDef["id"]): boolean => tileActionIsCrystalFromModule(id);
  const tileActionIsBuilding = (id: TileActionDef["id"]): boolean => tileActionIsBuildingFromModule(id);
  const requiredTechForTileAction = (actionId: TileActionDef["id"]): string | undefined => requiredTechForTileActionFromModule(actionId);
  const hideTechLockedTileAction = (action: TileActionDef): boolean => hideTechLockedTileActionFromModule(action, state);
  const shouldOptimisticallyBuildOnSelectedTile = (actionId: TileActionDef["id"], tile: Tile): boolean =>
    shouldOptimisticallyBuildOnSelectedTileFromModule(actionId, tile);
  const splitTileActionsIntoTabs = (actions: TileActionDef[]): Pick<TileMenuView, "actions" | "buildings" | "crystal" | "lockedBuildings"> =>
    splitTileActionsIntoTabsFromModule(actions, state);
  const isTileOwnedByAlly = (tile: Tile): boolean => isTileOwnedByAllyFromModule(tile, state);
  const chebyshevDistanceClient = (ax: number, ay: number, bx: number, by: number): number =>
    chebyshevDistanceClientFromModule(ax, ay, bx, by);
  const hostileObservatoryProtectingTile = (tile: Tile): ReturnType<typeof hostileObservatoryProtectingTileFromModule> => hostileObservatoryProtectingTileFromModule(state, tile);

  const shouldResetFrontierActionStateForError = (errorCode: string): boolean => {
    if (!errorCode) return true;
    switch (errorCode) {
      case "SETTLE_INVALID":
      case "FORT_BUILD_INVALID":
      case "OBSERVATORY_BUILD_INVALID":
      case "SIEGE_BATTERY_BUILD_INVALID":
      case "ECONOMIC_STRUCTURE_BUILD_INVALID":
      case "STRUCTURE_CANCEL_INVALID":
      case "TOWN_UNFED":
        return false;
      default:
        return true;
    }
  };

  const abilityCooldownRemainingMs = (abilityId: keyof ClientState["abilityCooldowns"]): number => {
    const selectedTile = state.selected ? state.tiles.get(keyFor(state.selected.x, state.selected.y)) : undefined;
    if (selectedTile && (abilityId === "siphon" || abilityId === "create_mountain" || abilityId === "remove_mountain")) {
      return ownTowerReadyInMs(state, selectedTile, Date.now());
    }
    return Math.max(0, (state.abilityCooldowns[abilityId] ?? 0) - Date.now());
  };

  const formatCountdownClock = (ms: number): string => {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  };

  const clearSettlementProgressByKey = (tileKey: string): void =>
    clearSettlementProgressByKeyFromModule(state, tileKey, { clearOptimisticTileState });

  const clearSettlementProgressForTile = (x: number, y: number): void =>
    clearSettlementProgressForTileFromModule(state, x, y, { keyFor, clearSettlementProgressByKey });

  type QueuedDevelopmentAction = ClientState["developmentQueue"][number];

  const queueDevelopmentAction = (entry: QueuedDevelopmentAction): boolean =>
    queueDevelopmentActionFromModule(state, entry, { pushFeed, renderHud, sendGameMessage });

  const syncOptimisticSettlementTile = (x: number, y: number, awaitingServerConfirm: boolean): void =>
    syncOptimisticSettlementTileFromModule(state, x, y, awaitingServerConfirm, { applyOptimisticTileState });

  const settlementProgressForTile = (x: number, y: number): TileTimedProgress | undefined =>
    settlementProgressForTileFromModule(state, x, y, { keyFor, syncOptimisticSettlementTile, requestViewRefresh });

  const queuedDevelopmentEntryForTile = (tileKey: string): QueuedDevelopmentAction | undefined =>
    queuedDevelopmentEntryForTileFromModule(state, tileKey);

  const queuedSettlementIndexForTile = (tileKey: string): number =>
    devQueueTierRelativeIndex(queuedSettlementIndexForTileFromModule(state, tileKey));

  const queuedEntryIndexForTile = (tileKey: string): number => queuedEntryIndexForTileFromModule(state, tileKey);

  const devQueueStateForTile = (tileKey: string): "planned" | "queued" =>
    devQueueTierForIndex(queuedEntryIndexForTileFromModule(state, tileKey));

  const cancelQueuedSettlement = (tileKey: string): boolean => cancelQueuedSettlementFromModule(state, tileKey, { pushFeed, renderHud, sendGameMessage });

  const cancelQueuedBuild = (tileKey: string): boolean => cancelQueuedBuildFromModule(state, tileKey, { pushFeed, renderHud, sendGameMessage });

  const moveQueuedEntryToFront = (tileKey: string): boolean => moveQueuedEntryToFrontFromModule(state, tileKey, { pushFeed, renderHud, sendGameMessage });

  const cancelQueuedWaypointEntry = (x: number, y: number): boolean => cancelQueuedWaypointEntryFromModule(state, x, y, { pushFeed, renderHud, sendGameMessage });

  const moveWaypointToFront = (x: number, y: number): boolean => moveWaypointToFrontFromModule(state, x, y, { pushFeed, renderHud, sendGameMessage });

  const cancelQueuedExpandEntry = (x: number, y: number): boolean => cancelQueuedExpandEntryFromModule(state, x, y, { keyFor, pushFeed, renderHud });

  const moveActionQueueEntryToFront = (x: number, y: number): boolean => moveActionQueueEntryToFrontFromModule(state, x, y, { pushFeed, renderHud });

  const cleanupExpiredSettlementProgress = (): boolean =>
    cleanupExpiredSettlementProgressFromModule(state, { syncOptimisticSettlementTile, clearSettlementProgressByKey, requestViewRefresh });

  const activeSettlementProgressEntries = (): TileTimedProgress[] =>
    activeSettlementProgressEntriesFromModule(state, { cleanupExpiredSettlementProgress });

  const primarySettlementProgress = (): TileTimedProgress | undefined =>
    primarySettlementProgressFromModule(state, { settlementProgressForTile, activeSettlementProgressEntries });

  const constructionCountdownLineForTile = (tile: Tile): string =>
    constructionCountdownLineForTileFromModule(tile, formatCountdownClock, deps.economicStructureName);

  const buildDetailTextForAction = (actionId: string, tile: Tile, supportedTown?: Tile): string | undefined =>
    buildDetailTextForActionFromModule(actionId, tile, supportedTown);

  const tileProductionRequirementLabel = (tile: Tile): string | undefined => tileProductionRequirementLabelFromModule(tile, prettyToken);

  const constructionProgressForTile = (tile: Tile): TileMenuProgressView | undefined =>
    constructionProgressForTileFromModule(tile, formatCountdownClock, quickforgeRushBuyContextForState(state), state.me);

  const { queuedSettlementProgressForTile, queuedBuildProgressForTile } = createQueuedDevelopmentProgressBuilders({
    keyFor, queuedDevelopmentEntryForTile, queuedSettlementIndexForTile, queuedEntryIndexForTile, devQueueStateForTile,
    settleAwaitsManpower: (tileKey) => queuedSettleAwaitsManpower(state, tileKey)
  });

  const queuedWaypointProgressForTile = (tile: Tile): TileMenuProgressView | undefined =>
    queuedWaypointProgressForTileFromModule(tile, {
      waypointIndexForTile: (x, y) => waypointIndexForTileFromModule(state, x, y),
      waypointCount: () => state.waypoint.length
    });

  const queuedExpandProgressForTile = (tile: Tile): TileMenuProgressView | undefined =>
    queuedExpandProgressForTileFromModule(tile, {
      actionQueueIndexForTile: (x, y) => actionQueueIndexForTileFromModule(state, x, y),
      actionQueueLength: () => state.actionQueue.length
    });

  const queuedAutoSettleNextForTile = (tile: Tile): TileMenuProgressView["queuedNext"] =>
    queuedAutoSettleNextForTileFromModule(tile, {
      keyFor,
      hasAutoSettleTarget: (tileKey) => state.autoSettleTargets.has(tileKey),
      autoBuildStructureLabelForTile: (tileKey) => {
        const structureType = state.autoBuildTargets.get(tileKey);
        return structureType ? structureDisplayLabel(structureType) : undefined;
      }
    });

  const cancelQueuedAutoSettle = (tileKey: string): boolean => cancelQueuedAutoSettleFromModule(state, tileKey, { pushFeed, renderHud });

  // Pure getter used during render; the seed/clear lifecycle below decides
  // when an entry exists, so the menu view itself never mutates state.
  const townPartialLoadingStartedAt = (tileKey: string): number =>
    state.tileTownPartialSince.get(tileKey) ?? Date.now();

  const dormantResourcesForTile = (tile: Tile, field: "fort" | "observatory" | "siegeBattery" | "economicStructure"): SlotResource[] | undefined =>
    dormantResourcesForTileFromModule(state, tile, field);
  const observatoryCrystalSlotCountForTile = (tile: Tile): number => observatoryTileRank(state, tile);
  const menuOverviewForTile = (tile: Tile): TileOverviewLine[] => {
    if (tile.ownerId === state.me && tile.ownershipState === "SETTLED" && tile.town) {
      const tileKey = `${tile.x},${tile.y}`;
      if (ownTownEconomyFieldsPartial(tile, state.me)) {
        if (!state.tileTownPartialSince.has(tileKey)) state.tileTownPartialSince.set(tileKey, Date.now());
      } else {
        state.tileTownPartialSince.delete(tileKey);
      }
    }
    return menuOverviewForTileFromModule(tile, {
      state,
      prettyToken,
      terrainLabel,
      displayTownGoldPerMinute,
      populationPerMinuteLabel: deps.populationPerMinuteLabel,
      townNextGrowthEtaLabel: deps.townNextGrowthEtaLabel,
      supportedOwnedTownsForTile,
      connectedDockCountForTile: (dockTile: Tile) =>
        dockTile.dockId
          ? state.dockPairs.filter(
              (pair) =>
                (pair.ax === dockTile.x && pair.ay === dockTile.y) ||
                (pair.bx === dockTile.x && pair.by === dockTile.y)
            ).length
          : 0,
      dockSupportedByHarborExchangeForTile: (dockTile: Tile) => dockSupportedByHarborExchangeForTileFromModule(state, dockTile),
      hostileObservatoryProtectingTile,
      constructionCountdownLineForTile,
      tileHistoryLines,
      isTileOwnedByAlly, townPartialLoadingStartedAt,
      dormantResourcesForTile,
      observatoryCrystalSlotCountForTile,
      structureInfoButtonHtml: deps.structureInfoButtonHtml,
      areaEffectModifiersForTile: (targetTile: Tile) =>
        areaEffectModifiersForTileWithDomainDebugLog(targetTile, state.tiles.values(), state.me, state.domainCatalog, state.domainIds, state.selected)
    });
  };

  const captureProgressForTile = (tile: Tile): TileMenuProgressView | undefined => captureAttackProgressView(state, tile, formatCountdownClock, (t) => attackPreviewBreakdownForTarget(t)?.winChance);
  const incomingAttackProgressForTile = (tile: Tile): TileMenuProgressView | undefined => incomingAttackProgressView(state, tile, keyFor, formatCountdownClock);

  const tileMenuViewForTile = (tile: Tile): TileMenuView => {
    const menuTile = tile;
    requestTileDetailIfNeeded(menuTile);
    const view = tileMenuViewForTileFromModule(menuTile, {
      menuActionsForSingleTile,
      splitTileActionsIntoTabs,
      settlementProgressForTile: (x, y) => {
        const progress = settlementProgressForTile(x, y);
        if (!progress) return undefined;
        const remainingMs = Math.max(0, progress.resolvesAt - Date.now());
        const totalMs = Math.max(1, progress.resolvesAt - progress.startAt);
        return {
          title: "Garrison moving in",
          detail: progress.awaitingServerConfirm
            ? "Garrison timer finished locally. Waiting for server confirmation."
            : "Troops are moving in. Once garrisoned, this tile can be defended and built on, and its town or resource starts producing. Nothing is built here.",
          remainingLabel: progress.awaitingServerConfirm ? "Syncing..." : formatCountdownClock(remainingMs),
          progress: progress.awaitingServerConfirm
            ? 1
            : Math.max(0, Math.min(1, (Date.now() - progress.startAt) / totalMs)),
          note: progress.awaitingServerConfirm
            ? "Keeping the tile garrisoned client-side until the server responds."
            : "Troops are moving in to garrison this tile.",
          // §6.3 rush-buy: hidden once the timer's already elapsed locally
          // (awaitingServerConfirm) — nothing left to pay to speed up.
          ...(progress.awaitingServerConfirm
            ? {}
            : {
                cancelLabel: "Cancel garrison",
                cancelActionId: "cancel_settle" as const,
                rushBuyLabel: `Rush ◉${rushBuyPriceGold(remainingMs, totalMs, SETTLE_MANPOWER_COST)}`,
                rushBuyActionId: "rush_buy" as const
              })
        };
      },
      captureProgressForTile,
      incomingAttackProgressForTile,
      queuedSettlementProgressForTile,
      queuedBuildProgressForTile,
      queuedExpandProgressForTile,
      queuedWaypointProgressForTile,
      queuedAutoSettleNextForTile,
      constructionProgressForTile,
      menuOverviewForTile,
      prettyToken,
      playerNameForOwner: (ownerId?: string | null) => playerDisplayNameForOwnerFromState(state, ownerId),
      terrainLabel,
      isTileOwnedByAlly,
      combatBreakdownForTile: attackPreviewBreakdownForTarget, musterCommit: buildMusterCommitView(menuTile, state, { me: state.me, keyFor }),
      state,
      pendingOwnershipTile: isPendingExpansionTarget(state, menuTile.x, menuTile.y)
    });
    if (tileMatchesDebugKey(tile.x, tile.y, 1, { fallbackTile: state.selected })) {
      if (verboseTileDebugEnabled()) {
        debugTileLog("tile-menu-view", {
          x: tile.x,
          y: tile.y,
          detailLevel: tile.detailLevel,
          ownerId: tile.ownerId,
          ownershipState: tile.ownershipState,
          resource: tile.resource,
          fort: tile.fort
            ? {
                ownerId: tile.fort.ownerId,
                status: tile.fort.status,
                disabledUntil: tile.fort.disabledUntil ?? null,
                completesAt: tile.fort.completesAt ?? null
              }
            : null,
          economicStructure: tile.economicStructure?.type,
          buildings: view.buildings.map((building) => ({
            id: building.id,
            disabled: building.disabled,
            disabledReason: building.disabledReason
          })),
          overviewLineCount: view.overviewLines.length
        });
      }
    }
    return view;
  };

  const tileActionLogicDeps = () => ({
    keyFor,
    parseKey,
    wrapX,
    wrapY,
    terrainAt,
    chebyshevDistanceClient,
    isTileOwnedByAlly,
    hostileObservatoryProtectingTile,
    abilityCooldownRemainingMs,
    formatCooldownShort,
    pushFeed,
    hideTileActionMenu,
    selectedTile,
    renderHud,
    requireAuthedSession,
    ws,
    attackPreviewDetailForTarget,
    attackPreviewPendingForTarget,
    attackPreviewManpowerCostForTarget,
    pickOriginForTarget,
    buildDetailTextForAction,
    developmentSlotSummary,
    developmentSlotReason,
    structureGoldCost,
    structureCostText,
    supportedOwnedTownsForTile,
    supportedOwnedDocksForTile,
    townHasSupportStructure,
    activeTruceWithPlayer,
    ownerSpawnShieldActive,
    connectedOwnedFrontierKeysFor: (tile: Tile) => connectedOwnedFrontierKeys(state, tile, { keyFor, wrapX, wrapY })
  });

  const hasRevealCapability = (): boolean => hasRevealCapabilityFromModule(state);
  const hasAetherBridgeCapability = (): boolean => hasAetherBridgeCapabilityFromModule(state);
  const hasAetherWallCapability = (): boolean => hasAetherWallCapabilityFromModule(state);
  const hasSiphonCapability = (): boolean => hasSiphonCapabilityFromModule(state);
  const hasTerrainShapingCapability = (): boolean => hasTerrainShapingCapabilityFromModule(state);

  const hasOwnedLandWithinClientRange = (x: number, y: number, range: number): boolean =>
    hasOwnedLandWithinClientRangeFromModule(state, x, y, range, tileActionLogicDeps());

  const crystalTargetingTitle = (ability: CrystalTargetingAbility): string => crystalTargetingTitleFromModule(ability);
  const crystalTargetingTone = (ability: CrystalTargetingAbility): "amber" | "cyan" | "red" => crystalTargetingToneFromModule(ability);
  const clearCrystalTargeting = (): void => clearCrystalTargetingFromModule(state);

  const lineStepsBetween = (ax: number, ay: number, bx: number, by: number): Array<{ x: number; y: number }> =>
    lineStepsBetweenFromModule(ax, ay, bx, by, tileActionLogicDeps());

  const computeCrystalTargets = (ability: CrystalTargetingAbility): { validTargets: Set<string>; originByTarget: Map<string, string> } =>
    computeCrystalTargetsFromModule(state, ability, tileActionLogicDeps());

  const beginCrystalTargeting = (ability: CrystalTargetingAbility): void =>
    beginCrystalTargetingFromModule(state, ability, tileActionLogicDeps());

  const executeCrystalTargeting = (tile: Tile): boolean =>
    executeCrystalTargetingFromModule(state, tile, tileActionLogicDeps());

  const tileActionAvailability = (
    enabled: boolean,
    reason: string,
    cost?: string
  ): Pick<TileActionDef, "disabled" | "disabledReason" | "cost"> => tileActionAvailabilityFromModule(enabled, reason, cost);

  const isOwnedBorderTile = (x: number, y: number): boolean => isOwnedBorderTileFromModule(state, x, y, tileActionLogicDeps());
  const validAetherWallDirectionsForTile = (tile: Tile): Array<ClientState["aetherWallTargeting"]["direction"]> =>
    validAetherWallDirectionsForTileFromModule(state, tile, tileActionLogicDeps());
  const aetherWallDirectionTargetTiles = (
    tile: Tile
  ): Array<{ x: number; y: number; direction: ClientState["aetherWallTargeting"]["direction"]; dx: number; dy: number }> =>
    aetherWallDirectionTargetTilesFromModule(state, tile, tileActionLogicDeps());

  type AetherWallLength = ClientState["aetherWallTargeting"]["length"];

  const preferredAetherWallLength = (
    x: number,
    y: number,
    direction: ClientState["aetherWallTargeting"]["direction"]
  ): AetherWallLength | undefined => {
    const candidateLengths: readonly AetherWallLength[] = [3, 2, 1];
    for (const length of candidateLengths) {
      if (canPlaceAetherWallFromOriginFromModule(state, x, y, direction, length, tileActionLogicDeps())) return length;
    }
    return undefined;
  };

  const menuActionsForSingleTile = (tile: Tile): TileActionDef[] =>
    menuActionsForSingleTileFromModule(state, tile, tileActionLogicDeps());

  const tileActionMenuUiDeps = () => ({
    tileActionMenuEl,
    viewportSize,
    hideTileActionMenu,
    tileMenuViewForTile,
    handleTileAction,
    cancelQueuedSettlement,
    cancelQueuedBuild,
    cancelQueuedAutoSettle,
    moveQueuedEntryToFront,
    cancelQueuedWaypointEntry,
    moveWaypointToFront,
    cancelQueuedExpandEntry,
    moveActionQueueEntryToFront,
    cancelOngoingCapture,
    sendGameMessage,
    applyOptimisticStructureCancel,
    clearSettlementProgressByKey,
    renderHud,
    requestAttackPreviewForTarget,
    keyFor,
    isTileOwnedByAlly
  });

  const renderTileActionMenu = (view: TileMenuView, clientX: number, clientY: number): void =>
    renderTileActionMenuFromModule(state, view, clientX, clientY, tileActionMenuUiDeps());

  const openSingleTileActionMenu = (tile: Tile, clientX: number, clientY: number, options?: { requestAttackPreview?: boolean; openTab?: TileMenuTab; afcArmSocket?: number }): void => {
    if (tile.muster?.ownerId === state.me) {
      musterWatchGuard.noteWatchSent();
      sendGameMessage({ type: "WATCH_MUSTER", x: tile.x, y: tile.y });
    } else {
      sendUnwatchMusterIfWatching();
    }
    openSingleTileActionMenuFromModule(state, tile, clientX, clientY, tileActionMenuUiDeps(), options);
  };

  const openBulkTileActionMenu = (targetKeys: string[], clientX: number, clientY: number): void =>
    openBulkTileActionMenuFromModule(state, targetKeys, clientX, clientY, tileActionMenuUiDeps());

  const attackLaunchDeps = (): AttackLaunchDeps => ({
    keyFor, pickOriginForTarget, isTileOwnedByAlly, queueSpecificTargets, processActionQueue, attackQueueFailureReason, pushFeed, showCaptureAlert, hideTileActionMenu,
    regionKeysFor: (tile) => connectedEnemyRegionKeys(state, tile, { keyFor, wrapX, wrapY }) });

  const garrisonMany = createGarrisonManyFlow(state, {
    keyFor, hideTileActionMenu, renderHud, requestSettlement, processDevelopmentQueue, pushFeed
  });

  const handleTileAction = (actionId: string, _targetKeyOverride?: string, _originKeyOverride?: string): void => {
    tapConfirm.disarm(); // an action button ran: the next map tap selects again, never re-fires it
    if (state.garrisonMany.active) garrisonMany.cancel();
    const singleTargetKey = state.tileActionMenu.mode === "single" ? state.tileActionMenu.currentTileKey : "";
    const selectedKey = singleTargetKey || (state.selected ? keyFor(state.selected.x, state.selected.y) : "");
    const selected = state.tiles.get(selectedKey);
    // Waypoint actions need only coordinates, so unexplored targets (absent from state.tiles) still work.
    const selectedCoords = selected ?? (singleTargetKey ? parseKey(singleTargetKey) : state.selected);
    const bulkKeys = state.tileActionMenu.mode === "bulk" ? state.tileActionMenu.bulkKeys : [];
    const fromBulk = bulkKeys.length > 0;
    const targets = fromBulk ? bulkKeys : selectedCoords ? [keyFor(selectedCoords.x, selectedCoords.y)] : [];
    if (targets.length === 0) {
      hideTileActionMenu();
      return;
    }

    if (handleWaypointAction({ state, selected: selectedCoords, actionId, keyFor, pushFeed, renderHud, hideTileActionMenu, showCaptureAlert, processActionQueue, sendGameMessage, originKey: _originKeyOverride, openTileMenu: (tile) => openSingleTileActionMenu(tile, window.innerWidth / 2, window.innerHeight / 2) })) return;

    if (actionId === "settle_many" && selected) {
      clearCrystalTargeting();
      cancelBuildingPlacement();
      garrisonMany.begin(selected);
      return;
    }
    if (actionId === "settle_land") {
      if (fromBulk) {
        const neutralTargets = targets.filter((k) => {
          const t = state.tiles.get(k);
          return t && t.terrain === "LAND" && !t.ownerId;
        });
        const out = queueSpecificTargets(neutralTargets);
        if (out.queued > 0) processActionQueue();
        reportBulkFrontierClaim(state, out, neutralTargets, { pushFeed, showCaptureAlert });
      } else if (selected) {
        const k = keyFor(selected.x, selected.y);
        if (!selected.ownerId) {
          // Tile is neutral but already mid-EXPAND (active capture, or still
          // waiting its turn in the action queue) -- a second EXPAND here
          // would just be rejected as a duplicate/locked target. Queue the
          // settle instead: processAutoSettleTargets (tick loop) fires it
          // automatically the moment this tile lands FRONTIER-owned.
          const alreadyExpanding = isPendingExpansionTarget(state, selected.x, selected.y) || actionQueueIndexForTileFromModule(state, selected.x, selected.y) >= 0;
          if (alreadyExpanding) {
            queueSettleForExpandingTileFromModule(state, selected.x, selected.y, k, {
              pushFeed,
              showVisibleActionWarning: (title, message) => showVisibleActionWarning({ pushFeed, showCaptureAlert }, title, message),
              renderHud
            });
            hideTileActionMenu();
            return;
          }
          const adjacentOrigin = pickOriginForTarget(selected.x, selected.y, false);
          if (adjacentOrigin) {
            const out = queueSpecificTargets([k]);
            if (out.queued > 0) {
              processActionQueue();
            } else {
              showVisibleActionWarning({ pushFeed, showCaptureAlert }, FRONTIER_CLAIM_BLOCKED_TITLE, frontierClaimBlockedMessage(state, [k]));
            }
          } else {
            // Not adjacent yet, but still inside reach (that's the only way
            // this row is visible at all -- see the targetInReach gate on
            // "settle_land" in client-tile-action-logic.ts). Walk there
            // first via the exact same waypoint mechanism "Add Waypoint"
            // used to offer as a separate button for this case -- one
            // action that does the right thing regardless of distance,
            // instead of forcing the player to notice two different buttons.
            handleWaypointAction({
              state,
              selected,
              actionId: "expand_here",
              keyFor,
              pushFeed,
              renderHud,
              hideTileActionMenu,
              showCaptureAlert,
              processActionQueue,
              sendGameMessage
            });
            return;
          }
        } else if (selected.ownerId === state.me && selected.ownershipState === "FRONTIER") {
          requestGarrison(selected.x, selected.y);
        }
        state.autoSettleTargets.delete(k);
      }
      hideTileActionMenu();
      return;
    }
    if ((!fromBulk || actionId === "break_truce") && dispatchPactGatedAction(actionId, selected, state, { isTileOwnedByAlly, activeTruceWithPlayer, playerNameForOwner: (ownerId) => playerDisplayNameForOwnerFromState(state, ownerId) ?? "your ally", breakTruce, breakAlliance, pushFeed, hideTileActionMenu })) return;
    if (actionId === "launch_attack") {
      launchAttacksWithEffort(state, { targetKeys: targets, scope: fromBulk ? "bulk" : "single", selected }, attackLaunchDeps());
      return;
    }
    if (actionId === "attack_connected_region") {
      const regionKeys = !fromBulk && selected ? connectedEnemyRegionKeys(state, selected, { keyFor, wrapX, wrapY }) : [];
      launchAttacksWithEffort(state, { targetKeys: regionKeys, scope: "region", selected }, attackLaunchDeps());
      return;
    }
    if (!selected) {
      hideTileActionMenu();
      return;
    }
    if (handleAfcTileAction({ actionId, selected, sendGameMessage, hideMenu: hideTileActionMenu, armAfcLanding: (structureType) => { state.buildingPlacement = { active: true, structureType, x: selected.x, y: selected.y }; renderPlacementOverlay(); renderHud(); } })) return;
    if (handleTownPlotAction(actionId, selected, { state, sendGameMessage, requestSettlement, now: Date.now() })) return hideTileActionMenu(); // growth + "Garrison N plots"
    if (handleGenericBuildAction({ actionId, selected, handleBuildAction, pushFeed, hideMenu: hideTileActionMenu, state, viewForTile: tileMenuViewForTile, queueDevelopmentAction, renderPlacementOverlay: () => { renderPlacementOverlay(); renderHud(); } })) return;
    if (actionId === "upgrade_umbrite_works" || actionId === "upgrade_titanium_works" || actionId === "upgrade_aether_condenser" || actionId === "enable_converter_structure" || actionId === "disable_converter_structure" || actionId === "set_converter_structure_mode" || actionId === "enable_observatory" || actionId === "disable_observatory" || actionId === "cancel_siphon") {
      handleConverterTileAction({ selected, sendGameMessage, sendDevelopmentBuild, optimisticStructureBuildForAction })(actionId);
    }
    if (actionId === "build_relay_beacon_frontier") {
      hideTileActionMenu();
      if (selected && !selected.ownerId) triggerBuildForStructureType("RELAY_BEACON", selected); // reach preview + Confirm before anything is spent
      return;
    }
    if (actionId === "remove_structure") {
      const optimisticKind =
        selected.fort
          ? "FORT"
          : selected.observatory
            ? "OBSERVATORY"
            : selected.siegeBattery
              ? "SIEGE_BATTERY"
              : selected.economicStructure?.type;
      const structureLabel =
        selected.fort
          ? "Fort"
          : selected.observatory
            ? "Aether Tower"
            : selected.siegeBattery
              ? "Siege Battery"
              : selected.economicStructure
                ? deps.economicStructureName(selected.economicStructure.type)
                : undefined;
      if (optimisticKind && structureLabel) {
        sendDevelopmentBuild({ type: "REMOVE_STRUCTURE", x: selected.x, y: selected.y }, () => applyOptimisticStructureRemoval(selected.x, selected.y), {
          x: selected.x,
          y: selected.y,
          label: `Remove ${structureLabel} at (${selected.x}, ${selected.y})`,
          optimisticKind
        });
      }
    }
    dispatchMusterTileAction(actionId, selected, { state, sendGameMessage, pushFeed, renderHud });
    dispatchSimpleTileCommand(actionId, selected, sendGameMessage);
    if (actionId === "diplomacy" && selected.ownerId && selected.ownerId !== state.me && !selected.ownerId.startsWith("barbarian")) {
      openDiplomacyForPlayer(state, selected.ownerId);
      renderHud();
    }
    if (actionId === "reveal_empire" && selected.ownerId && selected.ownerId !== state.me && selected.ownerId !== "barbarian") {
      if (sendGameMessage({ type: "REVEAL_EMPIRE", targetPlayerId: selected.ownerId })) {
        state.revealEmpireFxQueue.push({ x: selected.x, y: selected.y, queuedAt: Date.now() });
      }
    }
    if (actionId === "survey_sweep") {
      if (sendGameMessage({ type: "SURVEY_SWEEP", x: selected.x, y: selected.y })) {
        state.surveySweepFxQueue.push({ x: selected.x, y: selected.y, queuedAt: Date.now() });
      }
    }
    dispatchTileAetherAction(actionId, selected, state, sendGameMessage);
    const retortTargetResource = retortTargetResourceForAction(actionId);
    if (retortTargetResource) {
      if (sendGameMessage({ type: "RETORT_RECAST", x: selected.x, y: selected.y, targetResource: retortTargetResource })) {
        state.retortRecastFxQueue.push({ x: selected.x, y: selected.y, targetResource: retortTargetResource, queuedAt: Date.now() });
      }
    }
    if (actionId === "reveal_empire_stats" && selected.ownerId && selected.ownerId !== state.me && selected.ownerId !== "barbarian") {
      if (sendGameMessage({ type: "REVEAL_EMPIRE_STATS", targetPlayerId: selected.ownerId })) {
        state.revealEmpireStatsFxQueue.push({ x: selected.x, y: selected.y, queuedAt: Date.now() });
      }
    }
    if (actionId === "aether_wall") {
      const selectedDirections = validAetherWallDirectionsForTile(selected);
      if (selectedDirections.length === 1) {
        const direction = selectedDirections[0]!;
        const length = preferredAetherWallLength(selected.x, selected.y, direction);
        if (length !== undefined) sendGameMessage({ type: "CAST_AETHER_WALL", x: selected.x, y: selected.y, direction, length });
        else pushFeed("Aether Wall cannot extend from that selected tile.", "combat", "warn");
      } else if (selectedDirections.length > 1) {
        beginCrystalTargeting("aether_wall");
      } else {
        pushFeed("Select one of your garrisoned border tiles before casting Aether Wall.", "combat", "warn");
      }
    }
    if (actionId === "aether_bridge") beginCrystalTargeting("aether_bridge");
    if (actionId === "aether_emp") beginCrystalTargeting("aether_emp");
    if (actionId === "imperial_exchange_levy") beginCrystalTargeting("imperial_exchange_levy");
    if (actionId === "aegis_lock") {
      if (sendGameMessage({ type: "AEGIS_LOCK", fromX: selected.x, fromY: selected.y })) {
        state.aegisLockFxQueue.push({ x: selected.x, y: selected.y, queuedAt: Date.now() });
      }
    }
    if (actionId === "astral_dock_launch") {
      if (sendGameMessage({ type: "ASTRAL_DOCK_LAUNCH", fromX: selected.x, fromY: selected.y })) {
        state.astralDockLaunchFxQueue.push({ x: selected.x, y: selected.y, queuedAt: Date.now() });
      }
    }
    if (actionId === "siphon_tile") beginCrystalTargeting("siphon");
    if (actionId === "sovereign_siege_engine_strike") beginCrystalTargeting("sovereign_siege_engine_strike");
    if (actionId === "sky_dock_bombard") beginCrystalTargeting("sky_dock_bombard");
    if (actionId !== "muster_expand_cap") hideTileActionMenu(); // repeated presses: leave menu open, it re-renders in place (client-tile-delta-batch-handler.ts)
  };

  const { isPlacementValidForTile, cancelBuildingPlacement, confirmBuildingPlacement, renderPlacementOverlay, removePlacementOverlay } =
    createBuildingPlacementFlow(state, {
      keyFor, pushFeed, renderHud, sendDevelopmentBuild, applyOptimisticStructureBuild, sendGameMessage,
      confirmPrompt: confirmButton,
      startRelayBeaconChain: (tile) => startRelayBeaconChain(state, tile, {
        keyFor, sendGameMessage, processActionQueue, warn: (title, detail) => showVisibleActionWarning({ pushFeed, showCaptureAlert }, title, detail),
        garrisonThenBuild: (t) => handleBuildAction("build_relay_beacon", "RELAY_BEACON", t, undefined, true)
      }),
      placementOverlayEl: deps.placementOverlayEl,
      placementLabelEl: deps.placementLabelEl
    });

  const mapInteractionFlags = {
    suppressNextClick: false
  };

  const handleTileSelection = (wx: number, wy: number, clientX: number, clientY: number): void => {
    if (mapInteractionFlags.suppressNextClick) {
      mapInteractionFlags.suppressNextClick = false;
      return;
    }
    const confirmTap = tapConfirm.take(wx, wy); // select first, then confirm (client-tile-interaction.ts)
    hideTileActionMenu();
    confirmButton.notePoint(clientX, clientY);
    const reTap = (): void => { mapInteractionFlags.suppressNextClick = false; handleTileSelection(wx, wy, clientX, clientY); }; // the prompt confirms exactly like a second tap

    if (garrisonMany.select(wx, wy)) return;

    const clicked = state.tiles.get(keyFor(wx, wy));
    const vis = deps.tileVisibilityStateAt(wx, wy, clicked);
    if (state.aetherWallTargeting.active) {
      const selectedOrigin = state.selected ? state.tiles.get(keyFor(state.selected.x, state.selected.y)) : undefined;
      if (selectedOrigin) {
        const clickedDirection = aetherWallDirectionTargetTiles(selectedOrigin).find((target) => target.x === wx && target.y === wy);
        if (clickedDirection) {
          const length = preferredAetherWallLength(selectedOrigin.x, selectedOrigin.y, clickedDirection.direction);
          if (length !== undefined) {
            state.aetherWallTargeting.direction = clickedDirection.direction;
            state.aetherWallTargeting.length = length;
            sendGameMessage({
              type: "CAST_AETHER_WALL",
              x: selectedOrigin.x,
              y: selectedOrigin.y,
              direction: clickedDirection.direction,
              length
            });
            clearCrystalTargeting();
          }
          renderHud();
          return;
        }
      }
      if (vis === "unexplored") {
        renderHud();
        return;
      }
      if (clicked) {
        const clickedKey = keyFor(wx, wy);
        if (!state.aetherWallTargeting.validOrigins.has(clickedKey)) {
          if (vis === "visible") pushFeed("Aether Wall origin must be one of your visible garrisoned border tiles.", "combat", "warn");
          renderHud();
          return;
        }
        state.selected = { x: wx, y: wy };
        const validDirections = validAetherWallDirectionsForTile(clicked);
        if (validDirections.length === 1) {
          const direction = validDirections[0]!;
          const length = preferredAetherWallLength(clicked.x, clicked.y, direction);
          if (length !== undefined) {
            state.aetherWallTargeting.direction = direction;
            state.aetherWallTargeting.length = length;
            sendGameMessage({ type: "CAST_AETHER_WALL", x: clicked.x, y: clicked.y, direction, length });
            clearCrystalTargeting();
          }
          renderHud();
          return;
        }
        if (validDirections.length > 0 && !validDirections.includes(state.aetherWallTargeting.direction)) {
          state.aetherWallTargeting.direction = validDirections[0]!;
        }
        const preferredLength = preferredAetherWallLength(clicked.x, clicked.y, state.aetherWallTargeting.direction);
        if (preferredLength !== undefined) state.aetherWallTargeting.length = preferredLength;
      }
      renderHud();
      return;
    }
    if (state.crystalTargeting.active) {
      handleCrystalTargetingClick(state, clicked, wx, wy, vis, executeCrystalTargeting, pushFeed);
      renderHud();
      return;
    }
    if (openRelicSiteCardAt(state, wx, wy) || handleScoutDronePickClick(state, wx, wy, { pushFeed, sendGameMessage, renderHud }) || handleMarchPickClick(state, wx, wy, vis, { pushFeed, sendGameMessage, renderHud, keyFor })) return;
    if (isRelayBeaconPlacementRetap(state, wx, wy) && isPlacementValidForTile(clicked)) return confirmBuildingPlacement(); // re-tapping a valid previewed tile confirms
    if (state.buildingPlacement.active) { state.buildingPlacement.x = wx; state.buildingPlacement.y = wy; state.selected = { x: wx, y: wy }; renderPlacementOverlay(); renderHud(); return; }
    // Local reach approximation (client-reach-overlay.ts MOCK-DATA SEAM); only logged by the tile-sync debug below.
    const isTargetInLocalReach = (x: number, y: number): boolean =>
      resolveMyReachCached(state).has(keyFor(x, y));
    // Claims an adjacent tile on the confirming tap (visible or fogged); a stale fogged guess is
    // tolerated via frontierSyncWaitUntilByTarget like any other rejected attempt.
    const queueAdjacentExpandClaim = (x: number, y: number): void => {
      const isAlreadyQueued = actionQueueIndexForTileFromModule(state, x, y) >= 0 || waypointIndexForTileFromModule(state, x, y) >= 0;
      const isActiveCapture = Boolean(state.capture && state.capture.target.x === x && state.capture.target.y === y);
      if (isAlreadyQueued || isActiveCapture) {
        const activeTile = state.tiles.get(keyFor(x, y));
        if (activeTile) openSingleTileActionMenu(activeTile, clientX, clientY, isActiveCapture ? { openTab: "buildings" } : undefined);
        requestAttackPreviewForHover();
        renderHud();
        return;
      }
      if (!canAffordCost(state.gold, FRONTIER_CLAIM_COST)) {
        notifyInsufficientGoldForFrontierAction("claim");
        requestAttackPreviewForHover();
        renderHud();
        return;
      }
      const blockReason = enqueueAdjacentExpandWaypoint(state, x, y, keyFor, sendGameMessage, processActionQueue); if (blockReason) showVisibleActionWarning({ pushFeed, showCaptureAlert }, "Frontier claim blocked", waypointBlockReasonMessage(blockReason));
      requestAttackPreviewForHover();
      renderHud();
    };
    if (vis === "unexplored") {
      // Unexplored ground, even next to the player's land, offers Explore, never a direct claim (docs/explore-scout-plan.md).
      openUnexploredTileActionMenu(state, wx, wy, clientX, clientY, { keyFor, pickOriginForTarget, renderTileActionMenu, resetAttackPreviewState });
      renderHud();
      return;
    }
    if (vis === "fogged") {
      state.selected = { x: wx, y: wy };
      resetAttackPreviewState(state);
      const isLand = clicked?.terrain === "LAND";
      const isNeutral = !clicked?.ownerId;
      const frontierOrigin = isLand && isNeutral && confirmTap ? pickOriginForTarget(wx, wy, false) : undefined;
      if (frontierOrigin) {
        queueAdjacentExpandClaim(wx, wy);
        return;
      }
      tapConfirm.arm(wx, wy);
      const foggedTile = persistedFoggedTileFallback(state, wx, wy, clicked, terrainAt(wx, wy), keyFor);
      const adjacentClaim = isLand && isNeutral && Boolean(pickOriginForTarget(wx, wy, false)); // only an adjacent claim confirms on a re-tap here
      confirmButton.offer(offerBesideTileSheet(adjacentClaim ? confirmPromptOffer(confirmTapAction(menuActionsForSingleTile(foggedTile))) : undefined), reTap);
      openSingleTileActionMenu(foggedTile, clientX, clientY);
      renderHud();
      return;
    }
    if (!clicked) {
      state.selected = { x: wx, y: wy };
      resetAttackPreviewState(state);
      if (revealWholeMapInTrue3DMode) {
        const placeholder: Tile = { x: wx, y: wy, terrain: terrainAt(wx, wy), fogged: false };
        openSingleTileActionMenu(placeholder, clientX, clientY);
        requestViewRefresh(2, true);
      }
      renderHud();
      return;
    }

    const to = ownAfcFootprintTapTarget(state.tiles, state.me, wx, wy) ?? clicked; // an own AFC's support tile opens the AFC
    if (shouldRefreshTileDetailOnPress(to, vis)) requestTileDetailIfNeeded(to, { force: true });
    state.selected = { x: to.x, y: to.y };
    const frontierOrigin = pickOriginForTarget(to.x, to.y, false);
    const clickOutcome = neutralTileClickOutcome({
      isLand: to.terrain === "LAND",
      isFogged: Boolean(to.fogged),
      hasFrontierOrigin: Boolean(frontierOrigin),
      isNeutral: !to.ownerId,
      confirmTap
    });
    // Enable via localStorage.setItem("tile-sync-debug", "1") in the
    // browser console, then click a tile -- prints what the click decided.
    if (tileSyncDebugEnabled()) {
      console.log("[tile-click]", {
        x: to.x,
        y: to.y,
        ownerId: to.ownerId ?? null,
        terrain: to.terrain,
        fogged: Boolean(to.fogged),
        hasFrontierOrigin: Boolean(frontierOrigin),
        targetInReach: isTargetInLocalReach(to.x, to.y),
        clickOutcome
      });
    }
    if (clickOutcome === "queue-adjacent-neutral") {
      // An already-queued or active-capture tile opens its progress detail instead (queueAdjacentExpandClaim).
      queueAdjacentExpandClaim(to.x, to.y);
      return;
    }
    // A second tap fires the sheet's claim/attack: not on own land (Garrison), not against an ally or truce partner.
    const pactHolder = isTileOwnedByAlly(to) || Boolean(to.ownerId && activeTruceWithPlayer(to.ownerId));
    const confirmAction = confirmTapActionForTile(menuActionsForSingleTile(to), { ownTile: to.ownerId === state.me, pactHolder });
    if (confirmTap && confirmAction && confirmTapReady(confirmAction)) {
      handleTileAction(confirmAction.id);
      renderHud();
      return;
    }
    tapConfirm.arm(wx, wy);
    confirmButton.offer(offerBesideTileSheet(confirmAction && (() => confirmPromptOffer(confirmTapAction(menuActionsForSingleTile(state.tiles.get(keyFor(to.x, to.y)) ?? to))))), reTap); // live: an attack's cost lands with its preview
    openSingleTileActionMenu(to, clientX, clientY, to === clicked ? undefined : afcArmTapMenuOptions(to, wx, wy)); // an arm tap spotlights that arm's module
    requestAttackPreviewForHover();
    renderHud();
  };

  return {
    requireAuthedSession,
    sendGameMessage,
    requestTileDetailIfNeeded,
    sendAllianceRequest,
    sendTruceRequest,
    breakAlliance,
    breakTruce,
    activeTruceWithPlayer,
    chooseTech,
    chooseDomain,
    explainActionFailure,
    enqueueTarget,
    buildFrontierQueue,
    queueDragSelection,
    applyPendingSettlementsFromServer,
    queueSpecificTargets,
    attackQueueFailureReason,
    dropQueuedTargetKeyIfAbsent,
    reconcileActionQueue, processPendingMusterAttacks,
    requestSettlement,
    sendDevelopmentBuild,
    processAutoSettleTargets,
    processAutoBuildTargets,
    processDevelopmentQueue,
    processActionQueue,
    applyCombatOutcomeMessage,
    requestAttackPreviewForHover,
    requestAttackPreviewForTarget,
    attackPreviewDetailForTarget,
    attackPreviewPendingForTarget,
    attackPreviewIsStaleForTarget,
    attackPreviewManpowerCostForTarget,
    buildFortOnSelected,
    settleSelected,
    buildSiegeBatteryOnSelected,
    uncaptureSelected,
    cancelOngoingCapture,
    hideTileActionMenu,
    tileActionIsCrystal,
    tileActionIsBuilding,
    requiredTechForTileAction,
    hideTechLockedTileAction,
    splitTileActionsIntoTabs,
    isTileOwnedByAlly,
    chebyshevDistanceClient,
    hostileObservatoryProtectingTile,
    developmentSlotSummary,
    developmentSlotReason,
    shouldResetFrontierActionStateForError,
    abilityCooldownRemainingMs,
    formatCooldownShort,
    formatCountdownClock,
    clearSettlementProgressByKey,
    clearSettlementProgressForTile,
    queueDevelopmentAction,
    syncOptimisticSettlementTile,
    settlementProgressForTile,
    queuedDevelopmentEntryForTile,
    queuedSettlementIndexForTile,
    cancelQueuedSettlement,
    cleanupExpiredSettlementProgress,
    activeSettlementProgressEntries,
    primarySettlementProgress,
    constructionCountdownLineForTile,
    constructionRemainingMsForTile,
    buildDetailTextForAction,
    tileProductionRequirementLabel,
    constructionProgressForTile,
    queuedSettlementProgressForTile,
    menuOverviewForTile,
    tileMenuViewForTile,
    tileActionLogicDeps,
    hasRevealCapability,
    hasAetherBridgeCapability,
    hasAetherWallCapability,
    hasSiphonCapability,
    hasTerrainShapingCapability,
    hasOwnedLandWithinClientRange,
    crystalTargetingTitle,
    crystalTargetingTone,
    clearCrystalTargeting,
    lineStepsBetween,
    computeCrystalTargets,
    beginCrystalTargeting,
    executeCrystalTargeting,
    tileActionAvailability,
    isOwnedBorderTile,
    validAetherWallDirectionsForTile,
    aetherWallDirectionTargetTiles,
    menuActionsForSingleTile,
    tileActionMenuUiDeps,
    renderTileActionMenu,
    openSingleTileActionMenu,
    openBulkTileActionMenu,
    sendDeferredAttack: sendAttackMessage,
    handleTileAction,
    mapInteractionFlags,
    handleTileSelection,
    worldTileRawFromPointer,
    computeDragPreview,
    confirmBuildingPlacement,
    cancelBuildingPlacement,
    isPlacementValidForTile,
    renderPlacementOverlay,
    removePlacementOverlay
  };
};
