import { stopRegionAttacks } from "../client-region-attack/client-region-attack.js";
import { clearOwnAttackTracking } from "../client-detached-attacks/client-detached-attacks.js";
import { createInitialLastContestRecapState } from "../client-last-contest-recap/client-last-contest-recap.js";
import { createInitialHouseChargesState } from "../client-house-charges/client-house-charges-state.js";
import { createInitialAfcState } from "../client-afc-upgrades/client-afc-state.js";
import { clearInsurgentMarches } from "../client-insurgent-march/client-insurgent-march.js";
import { resetMarchTracking } from "../client-march-summary/client-march-tally.js";
import { resetVictoryHoldAlertForNewSeason } from "../client-alerts/client-alerts.js";
import { resetRankNotice } from "../client-rank-notice/client-rank-notice.js";
import { resetMetPlayers } from "../client-alliance/client-met-players.js";
import { clearStoredDiscoveredTiles } from "../client-state/client-discovered-tiles-storage.js";
import type { ClientState } from "../client-state/client-state.js";
import { clearCameraLocation } from "../client-view-refresh.js";
import { hideMusterOrdersSheet } from "../client-muster-orders/client-muster-orders-sheet.js";
import { hideFlagOrdersPrompt } from "../client-muster-orders/client-flag-orders-prompt.js";
import { resetFortPerimeterCoverage } from "../client-fort-perimeter/client-fort-perimeter.js";

type RolloverState = Pick<
  ClientState,
  | "detachedAttacksByCommandId"
  | "scorchMarks"
  | "musterFlagPlanByTargetKey"
  | "launchFlagOrders"
  | "orderPreview"
  | "outgoingMusterAttacksByTile"
  | "musterTransitByCommand"
  | "deferredAttackByCommand"
  | "houseCharges"
  | "houseChargesDraftKeep"
  | "houseChargeFocusId"
  | "tiles"
  | "discoveredTiles"
  | "metPlayerIds"
  | "metPlayersScannedRevision"
  | "metPlayersLoadedFor"
  | "metPlayersSavedCount"
  | "leaderboard"
  | "seasonWinner"
  | "seasonVictory"
  | "seasonStats"
  | "seasonScoreHistory"
  | "seasonEndDismissed"
  | "lastContestRecap"
  | "seasonEndStarting"
  | "seasonStartError"
  | "seasonStartVoteCount"
  | "seasonStartVoted"
  | "victoryHoldAlert"
  | "victoryHoldAlertCollapsed"
  | "acknowledgedVictoryHoldAlertKeys"
  | "camX"
  | "camY"
  | "camSubX"
  | "camSubY"
  | "actionQueue"
  | "queuedTargetKeys"
  | "waypoint"
  | "selected"
  | "tileActionMenu"
  | "buildingPlacement"
  | "crystalTargeting"
  | "eventLog"
  | "eventLogFeedSeenIds"
  | "activityDashboard"
>;

// Drops everything the client holds about the previous season: map tiles,
// leaderboard, victory standings, season-end screen, camera position, queued
// actions and waypoints, open tile menus, the cached activity timeline and the
// event log. Player state that every INIT overwrites (gold, techs, social
// lists, home tile) is not listed here. The
// server then repopulates it (INIT, chunks, GLOBAL_STATUS_UPDATE). Without
// this a tab that was open through a rollover keeps showing the old season's
// leaderboard and tiles, because the new season sends nothing that overwrites
// a list it never mentions.
export const resetClientForNewSeason = (state: RolloverState): void => {
  Object.assign(state, createInitialAfcState());
  Object.assign(state, createInitialHouseChargesState()); // the old deal's choice is closed: it would tick the new guide's charges step
  state.tiles.clear(); // callers re-derive render caches from state.tiles afterwards, so clear it first
  resetFortPerimeterCoverage(); // the old season's forts did not fall
  state.discoveredTiles.clear();
  state.scorchMarks.clear(); // last season's burns; the new season's are backfilled on INIT
  resetMetPlayers(state);
  clearInsurgentMarches();
  resetMarchTracking(state);
  state.leaderboard = { overall: [], selfOverall: undefined, selfByTiles: undefined, selfByIncome: undefined, selfByTechs: undefined, byTiles: [], byIncome: [], byTechs: [] };
  state.seasonWinner = undefined;
  state.seasonVictory = [];
  state.seasonStats = undefined;
  state.seasonScoreHistory = [];
  resetVictoryHoldAlertForNewSeason(state);
  state.seasonEndDismissed = false;
  // The archive just gained a newer contest: drop the cached (now previous-but-one) recap.
  state.lastContestRecap = createInitialLastContestRecapState();
  state.seasonEndStarting = false;
  state.seasonStartError = undefined;
  state.seasonStartVoteCount = 0;
  state.seasonStartVoted = false;
  stopRegionAttacks(state);
  state.actionQueue = [];
  state.queuedTargetKeys.clear();
  state.musterFlagPlanByTargetKey.clear();
  state.launchFlagOrders.clear();
  // A flag's Orders panel, its map marks and a Give orders prompt all name last season's flag.
  hideMusterOrdersSheet();
  hideFlagOrdersPrompt();
  state.orderPreview = undefined;
  clearOwnAttackTracking(state);
  state.waypoint = [];
  state.selected = undefined;
  state.tileActionMenu.visible = false;
  state.tileActionMenu.currentTileKey = "";
  state.tileActionMenu.bulkKeys = [];
  state.buildingPlacement.active = false;
  state.crystalTargeting.active = false;
  state.eventLog = [];
  resetRankNotice(state);
  state.eventLogFeedSeenIds = undefined; // so the new season's log seeds the Activity Feed again instead of being treated as already seen
  // The dashboard refetches on open, so an undefined timeline never shows last season's cards in the meantime.
  state.activityDashboard.timeline = undefined;
  state.activityDashboard.worldPulse = undefined;
  state.activityDashboard.loading = false;
  state.activityDashboard.worldPulseLoading = false;
  state.activityDashboard.error = undefined;
  state.activityDashboard.worldPulseError = undefined;
  clearCameraLocation();
  clearStoredDiscoveredTiles();
  state.camX = 0;
  state.camY = 0;
  state.camSubX = 0;
  state.camSubY = 0;
};

// Called on every INIT. `bridgeDebugSeasonId` is the season the client last
// initialised against ("" on a fresh page load, when there is nothing stale in
// memory). A different incoming season means a rollover happened while this
// session was connected, or while its socket was down and reconnected in place.
// Returns true in that case so INIT can re-centre the camera on the new home tile.
export const applySeasonChangeOnInit = (
  state: RolloverState & Pick<ClientState, "bridgeDebugSeasonId" | "cameraRestoredSeasonId" | "cameraRestoredFromStorage" | "cameraRestoredPlayerId">,
  incomingSeasonId: string | undefined
): boolean => {
  if (!incomingSeasonId) return false;
  if (state.bridgeDebugSeasonId !== "" && state.bridgeDebugSeasonId !== incomingSeasonId) {
    resetClientForNewSeason(state);
    state.cameraRestoredFromStorage = false;
    return true;
  }
  // The season may also have rolled while the tab was closed: nothing is held
  // in memory then, but the saved camera carries the season it was saved in.
  const savedCameraSeasonId = state.cameraRestoredSeasonId;
  if (state.bridgeDebugSeasonId === "" && savedCameraSeasonId !== undefined && savedCameraSeasonId !== "" && savedCameraSeasonId !== incomingSeasonId) {
    // Only this account's save is stale; other accounts on this browser may be in the current season.
    clearCameraLocation(state.cameraRestoredPlayerId ?? undefined);
    state.cameraRestoredFromStorage = false;
    clearStoredDiscoveredTiles();
  }
  return false;
};
