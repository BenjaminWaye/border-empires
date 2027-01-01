import { openTechDetailFromTileMenu } from "../client-tile-action-support/client-tech-locked-tile-action.js";
import { hasPost } from "../client-garrison-post/post.js";
import { defenderGarrisonField } from "../client-map-3d-capture-hold-garrison.js";
import type { GarrisonFacing } from "../client-map-3d-popup-marine/popup-marine-garrison.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { applyGatewayTileDeltaBatch } from "../client-gateway-sync/client-gateway-sync.js";
import { marchCardFollowsArmy } from "../client-march-follow/client-march-card-army.js";
import { arrowGestureConfirmInvalidatedByTileDeltaBatch } from "../client-arrow-gesture-confirm-invalidate.js";
import { hideArrowGestureConfirmSheet } from "../client-arrow-gesture-confirm-sheet.js";
import { emitTownCaptureIfCaptured } from "../client-town-capture/client-town-capture-detect.js";
import { emitWaystationActivationIfActivated } from "../client-waystation-activation/client-waystation-activation-detect.js";
import { hasWaystationActivationBeenShown, markWaystationActivationSeen } from "../client-waystation-activation/client-waystation-activation-catchup.js";
import { showWaystationActivationOverlayWhenClear } from "../client-waystation-activation/client-waystation-activation-gate.js";
import { announceDiscoveryTipForState, refreshOnboardingChecklistHighlight, renderDiscoveryTipOverlayForState } from "../client-onboarding-ui-gate/client-onboarding-ui-overlays.js";
import { offerFirstDockTip } from "../client-first-dock-tip/client-first-dock-tip.js";
import { registerActiveBattleFromTileDelta } from "../client-battle-overlay/client-battle-overlay.js";
import { triggerSiegeBombardmentForNewBattle } from "../client-battle-overlay/client-siege-bombardment.js";
import { siegeAlreadyFiredAtLaunch } from "../client-battle-overlay/client-siege-live-attacks.js";
import { wrapTileX, wrapTileY } from "../client-app-runtime-utils.js";
import { detectAfcModuleDeliveries, recordAfcModuleDeliveries, snapshotAfcModules } from "../client-afc-module-delivery/client-afc-module-delivery-detect.js";
import { announceLostAfcs } from "../client-afc-slot-notices/client-afc-lost-alert.js";
import { followMovedFlags, withoutOwnFlagGlimpses } from "../client-march-follow/client-march-follow.js";
import { announceEndedMarches, marchingFlagsAmong } from "../client-march-summary/client-march-summary.js";
import { celebrateTownTierUpgrades } from "../client-town-tier-upgrade-fx/client-town-tier-celebration.js";
import { emitTownTierUpgrades } from "../client-town-tier-upgrade-fx/client-town-tier-upgrade-detect.js";
import { announceTownTierUpgrade } from "../client-town-tier-upgrade-fx/client-town-tier-upgrade-result.js";
import { detectWaystationOpenings, recordWaystationOpenings } from "../client-waystation-holo-crates/holo-crate-open-fx.js";
import { serverClock } from "../client-server-clock/client-server-clock.js";
import { emitSalvageDeliveries } from "../client-salvage-delivery-fx/client-salvage-delivery-detect.js";
import { announceBeatenStrikes } from "../client-battle-warnings/client-beaten-strike.js";
import { battleWarnings, detectOwnTileLosses, recordOwnTileLosses, recordTilesCutOff, recordTilesTakenBack } from "../client-battle-warnings/client-battle-warnings.js";
import { snapshotSalvageLoadsShipped } from "../client-salvage-delivery-fx/client-salvage-delivery-fx.js";
import { confirmMusterOrdersFromTiles } from "../client-action-feedback/client-muster-confirm.js";
import { opensNewFlag } from "../client-regiments/client-regiments-new-flag.js";
import { announceAfcModulesDocked, announceColonialCharterEngines } from "../client-action-feedback/client-unlock-notices.js";
import { confirmBuildsFromTiles } from "../client-action-markers/client-build-confirm.js";

export type TileDeltaBatchUpdate = { x: number; y: number; ownerId?: string; ownershipState?: "FRONTIER" | "SETTLED" | "BARBARIAN"; combatJson?: string; waystationJson?: string };

// Moved to client-onboarding-ui-overlays.ts (it now applies the onboarding UI gate); re-exported for client-network.ts.
export { refreshOnboardingChecklistHighlight };

export type TileDeltaBatchHandlerDeps = {
  state: ClientState;
  keyFor: (x: number, y: number) => string;
  mergeIncomingTileDetail: (existing: Tile | undefined, incoming: Tile) => Tile;
  mergeServerTileWithOptimisticState: (tile: Tile) => Tile;
  clearRenderCaches: () => void;
  buildMiniMapBase: () => void;
  frontierQueueDebug: (event: string, payload?: Record<string, unknown>) => void;
  clearLateFrontierAck: (tileKey: string) => void;
  currentActionCanResolveFromFrontierOwnership: (targetKey: string) => boolean;
  currentActionCanResolveFromPostCombatTileSync: (targetKey: string) => boolean;
  resolveFrontierCapture: (source: "FRONTIER_RESULT" | "TILE_DELTA" | "TILE_DELTA_BATCH") => void;
  openSingleTileActionMenu: (tile: Tile, clientX: number, clientY: number, options?: { requestAttackPreview?: boolean; preserveTab?: boolean }) => void;
  renderHud: () => void;
  requestViewRefresh: () => void;
  pushFeed: (msg: string, type?: string, severity?: string) => void;
};

/** Handles a gateway TILE_DELTA_BATCH message: merges tiles, resolves any queued
 * frontier action the batch confirms, refreshes the open tile menu, and
 * announces a town-capture hero popup when a tracked capture lands. */
export const handleTileDeltaBatchMessage = (msg: Record<string, unknown>, deps: TileDeltaBatchHandlerDeps): void => {
  const { state, keyFor } = deps;
  const tileUpdates = Array.isArray(msg.tiles) ? withoutOwnFlagGlimpses(msg.tiles as TileDeltaBatchUpdate[], state.me) : undefined;
  const batchTouchesFrontierQueue =
    Array.isArray(tileUpdates) &&
    tileUpdates.some((update) => {
      const updateKey = keyFor(update.x, update.y);
      if (updateKey === state.actionTargetKey) return true;
      if (state.queuedTargetKeys.has(updateKey)) return true;
      return state.actionQueue.some((entry) => keyFor(entry.x, entry.y) === updateKey);
    });
  if (batchTouchesFrontierQueue) {
    deps.frontierQueueDebug("tile_delta_batch_matches_frontier_target", {
      updates: tileUpdates?.map((update) => ({ key: keyFor(update.x, update.y), ownerId: update.ownerId, ownershipState: update.ownershipState }))
    });
  }
  const previousTileByKey = new Map<string, { ownerId?: string; town?: Tile["town"]; townPopulationTier?: Tile["townPopulationTier"]; defenderGarrison?: GarrisonFacing; defenderHadPost?: boolean; ownershipState?: Tile["ownershipState"]; optimisticPending?: Tile["optimisticPending"] } | undefined>();
  const previousAfcModulesByKey = new Map<string, ReadonlySet<string> | undefined>();
  const myAfcKeysBefore = new Set<string>();
  const previousShippedByKey = new Map<string, number | undefined>();
  if (Array.isArray(tileUpdates)) {
    for (const update of tileUpdates) {
      const updateKey = keyFor(update.x, update.y);
      const existing = state.tiles.get(updateKey);
      const garrison = update.combatJson && existing?.ownerId
        ? defenderGarrisonField(state, keyFor, updateKey, existing.ownerId, Date.now()).defenderGarrison : undefined;
      previousAfcModulesByKey.set(updateKey, snapshotAfcModules(existing));
      previousShippedByKey.set(updateKey, snapshotSalvageLoadsShipped(existing));
      if (existing?.afc?.ownerId === state.me && existing.ownerId === state.me) myAfcKeysBefore.add(updateKey);
      previousTileByKey.set(
        updateKey,
        existing
          ? {
              ...(existing.ownerId ? { ownerId: existing.ownerId } : {}),
              ...(garrison ? { defenderGarrison: garrison } : {}),
              defenderHadPost: !!update.combatJson && hasPost(existing, state),
              ...(existing.town ? { town: existing.town } : {}),
              ...(existing.townPopulationTier ? { townPopulationTier: existing.townPopulationTier } : {}),
              ...(existing.ownershipState ? { ownershipState: existing.ownershipState } : {}),
              ...(existing.optimisticPending ? { optimisticPending: existing.optimisticPending } : {})
            }
          : undefined
      );
    }
  }
  const marchingBefore = marchingFlagsAmong(state, Array.isArray(tileUpdates) ? tileUpdates.map((u) => keyFor(u.x, u.y)) : []);
  // Before the merge: it deletes the collected rig, which the opening animation replaces.
  const waystationOpenings = Array.isArray(tileUpdates) ? detectWaystationOpenings(state.tiles, tileUpdates, keyFor, state.me, Date.now() + serverClock.offsetMs()) : [];
  applyGatewayTileDeltaBatch(
    { state, keyFor, mergeIncomingTileDetail: deps.mergeIncomingTileDetail, mergeServerTileWithOptimisticState: deps.mergeServerTileWithOptimisticState, clearRenderCaches: deps.clearRenderCaches, buildMiniMapBase: deps.buildMiniMapBase },
    tileUpdates
  );
  if (tileUpdates) followMovedFlags(state, tileUpdates, marchingBefore, keyFor);
  if (Array.isArray(tileUpdates)) {
    // performance.now(), not Date.now(): the battle overlay's render loop
    // (client-map-3d.ts) ticks against performance.now(), so stamping
    // startAt/clashAt/endAt with Date.now() here made nowMs < startAt on
    // every frame forever (epoch ms vastly outscales page-uptime ms) and
    // froze every battle's dots at their spawn position.
    const nowMs = performance.now();
    const fortDeps = { tiles: state.tiles, keyFor, wrapX: wrapTileX, wrapY: wrapTileY, dormantStructures: state.dormantStructures };
    for (const update of tileUpdates) {
      const updateKey = keyFor(update.x, update.y);
      const wasNewBattle = !state.activeBattles.has(updateKey);
      const previous = previousTileByKey.get(updateKey);
      registerActiveBattleFromTileDelta(state, keyFor, update, nowMs,
        previous?.ownerId && previous.defenderGarrison ? { ownerId: previous.ownerId, facing: previous.defenderGarrison } : undefined,
        previous?.defenderHadPost ? previous.ownerId : undefined);
      const battle = wasNewBattle ? state.activeBattles.get(updateKey) : undefined;
      // A siege structure that already fired when this attack launched
      // (client-siege-live-attacks.ts) doesn't fire a second time here.
      if (battle && !siegeAlreadyFiredAtLaunch(state, updateKey, battle.attackerOwnerId)) triggerSiegeBombardmentForNewBattle(state, fortDeps, battle, nowMs);
    }
  }
  let resolvedQueuedFrontierCapture = false;
  if (Array.isArray(tileUpdates) && tileUpdates.length > 0) {
    for (const update of tileUpdates) {
      const updateKey = keyFor(update.x, update.y);
      const resolved = state.tiles.get(updateKey);
      if (resolved) state.tiles.set(updateKey, resolved);
      if (resolved?.ownerId === state.me && (resolved.ownershipState === "FRONTIER" || resolved.ownershipState === "SETTLED")) {
        state.frontierSyncWaitUntilByTarget.delete(updateKey);
        deps.clearLateFrontierAck(updateKey);
        state.actionQueue = state.actionQueue.filter((entry) => keyFor(entry.x, entry.y) !== updateKey);
        state.queuedTargetKeys.delete(updateKey);
      }
      if (
        !resolvedQueuedFrontierCapture &&
        updateKey === state.actionTargetKey &&
        ((deps.currentActionCanResolveFromFrontierOwnership(updateKey) && resolved?.ownerId === state.me && resolved.ownershipState === "FRONTIER") ||
          deps.currentActionCanResolveFromPostCombatTileSync(updateKey))
      ) {
        resolvedQueuedFrontierCapture = true;
      }
    }
  }
  if (state.firstChunkAt === 0 && Array.isArray(tileUpdates) && tileUpdates.length > 0) {
    state.firstChunkAt = Date.now();
    state.chunkFullCount = Math.max(state.chunkFullCount, 1);
    state.hasOwnedTileInCache = [...state.tiles.values()].some((tile) => tile.ownerId === state.me);
    if (state.hasOwnedTileInCache) { state.needsSeasonJoin = false; state.joinSeasonOverlayOpen = false; }
  }
  if (resolvedQueuedFrontierCapture) deps.resolveFrontierCapture("TILE_DELTA_BATCH");
  if (Array.isArray(tileUpdates)) {
    const keys = tileUpdates.map((u) => keyFor(u.x, u.y));
    confirmBuildsFromTiles(keys, (key) => state.tiles.get(key), state.me);
    const raised = confirmMusterOrdersFromTiles(keys, (key) => state.tiles.get(key), state.me);
    if (raised && opensNewFlag(state, raised)) deps.openSingleTileActionMenu(raised, state.tileActionMenu.x, state.tileActionMenu.y, { requestAttackPreview: false });
  }
  // F5: dismiss a stale arrow-gesture confirm sheet if this batch reveals the
  // armed origin flag is no longer ours (see client-arrow-gesture-confirm-invalidate.ts).
  marchCardFollowsArmy(state);
  if (Array.isArray(tileUpdates) && arrowGestureConfirmInvalidatedByTileDeltaBatch(state, tileUpdates, keyFor)) {
    state.pendingArrowGestureConfirm = undefined;
    hideArrowGestureConfirmSheet();
    deps.pushFeed("Arrow gesture cancelled — that flag is no longer yours.", "combat", "info");
  }
  // Re-render the tile action menu if the delta touched the currently selected
  // own tile (e.g. SET_MUSTER returns a tile delta that changes muster state).
  if (state.tileActionMenu.visible && state.tileActionMenu.mode === "single" && state.tileActionMenu.currentTileKey && Array.isArray(tileUpdates)) {
    const touchedKeys = new Set<string>(tileUpdates.map((u) => keyFor(u.x, u.y)));
    if (touchedKeys.has(state.tileActionMenu.currentTileKey)) {
      const refreshedTile = state.tiles.get(state.tileActionMenu.currentTileKey);
      if (refreshedTile) deps.openSingleTileActionMenu(refreshedTile, state.tileActionMenu.x, state.tileActionMenu.y, { requestAttackPreview: false, preserveTab: true });
    }
  }
  const batchPlayerManpower = (msg as { playerManpower?: unknown }).playerManpower;
  if (typeof batchPlayerManpower === "number" && (msg as { playerId?: unknown }).playerId === state.me) state.manpower = batchPlayerManpower;
  if (Array.isArray(tileUpdates) && tileUpdates.length > 0) {
    const nowMs = Date.now();
    for (const update of tileUpdates) {
      const updateKey = keyFor(update.x, update.y);
      const previous = previousTileByKey.get(updateKey);
      const resolved = state.tiles.get(updateKey);
      // Unsettle transition only: same owner, SETTLED -> FRONTIER. A capture
      // (ownerId change) is a different event, already handled below by
      // emitTownCaptureIfCaptured -- keep the two visuals from overlapping.
      if (
        previous?.ownershipState === "SETTLED" &&
        resolved?.ownershipState === "FRONTIER" &&
        previous.ownerId &&
        previous.ownerId === resolved.ownerId
      ) {
        state.unsettleFxQueue.push({ x: update.x, y: update.y, queuedAt: nowMs });
      }
    }
    // Marches first: a lost AFC's error card must be the one left showing.
    announceEndedMarches(state, marchingBefore, nowMs, deps.renderHud);
    announceLostAfcs(state, myAfcKeysBefore, deps.pushFeed);
    emitTownTierUpgrades({ state, tileUpdates, previousTileByKey, keyFor, nowMs, pushFeed: deps.pushFeed, celebrate: celebrateTownTierUpgrades, announce: (upgrade) => announceTownTierUpgrade(state, upgrade, nowMs) });
    // "Under attack" banner + lost-tile flash (client-battle-warnings.ts).
    const tileLosses = detectOwnTileLosses(state.me, tileUpdates, (x, y) => previousTileByKey.get(keyFor(x, y)), (x, y) => state.tiles.get(keyFor(x, y))?.ownerId);
    if (tileLosses.length > 0) recordOwnTileLosses(battleWarnings, state, tileLosses, nowMs);
    announceBeatenStrikes(battleWarnings, state, tileUpdates, (x, y) => previousTileByKey.get(keyFor(x, y)), (x, y) => state.tiles.get(keyFor(x, y))?.ownerId, nowMs);
    recordTilesTakenBack(battleWarnings, state.me, tileUpdates, (x, y) => previousTileByKey.get(keyFor(x, y)), (x, y) => state.tiles.get(keyFor(x, y))?.ownerId);
    recordTilesCutOff(battleWarnings, state.me, tileUpdates, (x, y) => state.tiles.get(keyFor(x, y)));
    if (waystationOpenings.length) recordWaystationOpenings(state, waystationOpenings, keyFor, nowMs);
    emitSalvageDeliveries({ state, tileUpdates, previousShippedByKey, keyFor, nowEpochMs: Date.now() });
    const afcDeliveries = detectAfcModuleDeliveries({ tileUpdates, previousAfcModulesByKey, tiles: state.tiles, me: state.me, keyFor, nowMs: performance.now() });
    recordAfcModuleDeliveries(state, afcDeliveries, keyFor, performance.now());
    // Unlock notices (client-unlock-notices.ts): a module docking, the Colonial Charter's free engines landing.
    announceAfcModulesDocked(afcDeliveries, state.techCatalog);
    announceColonialCharterEngines(msg.commandId, tileUpdates, (x, y) => state.tiles.get(keyFor(x, y)), state.me);
    emitTownCaptureIfCaptured({
      tileUpdates,
      previousTileByKey,
      tiles: state.tiles,
      me: state.me,
      meName: state.meName,
      keyFor,
      techIds: state.techIds,
      onJumpToTown: (x, y) => {
        state.camX = x;
        state.camY = y;
        state.camSubX = 0;
        state.camSubY = 0;
        state.selected = { x, y };
        deps.requestViewRefresh();
      }
    });
    if (state.discoveryTipQueue) {
      offerFirstDockTip({ tileUpdates, tiles: state.tiles, me: state.me, authEmail: state.authEmail, keyFor }, (dock) =>
        announceDiscoveryTipForState(state, "FIRST_DOCK", () => deps.renderHud(), dock));
    }
    emitWaystationActivationIfActivated({
      tileUpdates,
      me: state.me,
      techCatalog: state.techCatalog,
      onJumpToLocation: (x, y) => {
        state.camX = x;
        state.camY = y;
        state.camSubX = 0;
        state.camSubY = 0;
        state.selected = { x, y };
        deps.requestViewRefresh();
      },
      onViewTech: (techId) => {
        openTechDetailFromTileMenu(state, techId);
        deps.renderHud();
      }
    }, {
      showOverlay: (info) => showWaystationActivationOverlayWhenClear(info, state),
      markSeen: (x, y) => markWaystationActivationSeen(state, x, y),
      isSeen: (x, y) => hasWaystationActivationBeenShown(state, x, y)
    });
  }
  renderDiscoveryTipOverlayForState(state, () => deps.renderHud());
  refreshOnboardingChecklistHighlight(state);
  deps.renderHud();
};
