// Controller for the HUD, desktop and compact (phone) layouts (see client-hud-v2-layout.ts).
// It mounts its own layer over the map and re-renders it from ClientState on a
// short timer, writing each region only when its HTML changed. Tile actions go
// through the existing handlers; the destination screens live in
// client-hud-v2-screens.ts, the town and battle screens in their runtimes.

import { empireCoinIncome } from "../client-coin-income/client-coin-income.js";
import { holdRegionDuringPress, writeRegion, writtenRegion } from "./client-hud-v2-regions.js";
import { crestFor } from "../client-house-crest/client-house-crest.js";
import { warOpponentIds } from "../client-alliance/client-war-status.js";
import { latestOwnFight } from "../client-detached-attacks/client-detached-attacks.js";
import { musterFlagCap } from "@border-empires/shared";
import { clearAllWaypoints } from "../client-waypoint-action-handlers.js";
import { trackerWaypoints } from "./client-hud-v2-waypoint-status.js";
import type { ClientState } from "../client-state/client-state.js";
import { readyAfcUpgradeCount } from "../client-afc-upgrade-ready/client-afc-upgrade-ready.js";
import { deriveDevelopmentPanelData } from "../client-development-panel/client-development-html.js";
import { busyDevelopmentProcessCount } from "../client-development-queue/client-development-queue.js";
import { buildManpowerPanelMusterFlags } from "../client-muster-flags-panel/client-muster-flags-panel.js";
import { battleOnBarAction, battleOnMenuView, battleRowPlan, installBattleWatch, liveBattleTarget, reopenLiveBattle, shownBattleTileKey } from "./client-hud-v2-battle-runtime.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { focusCamera, screen, SCREEN_HOST_ID, type HudV2Deps } from "./client-hud-v2-context.js";
import { escapeOpensSettings } from "./client-hud-v2-escape.js";
import { hudV2GameOnScreen } from "./client-hud-v2-ready.js";
import { recordVisitProgress } from "./client-hud-v2-chronicle-progress.js";
import { currentHudV2Layout, type HudV2Layout } from "./client-hud-v2-layout.js";
import { navHtml } from "./client-hud-v2-nav.js";
import { navInputForState } from "./client-hud-v2-nav-input.js";
import { fallbackOwnerColor, resolveOwnerColor } from "../client-owner-colors/client-owner-colors.js";
import { orbHtml, orbInputForState } from "./client-hud-v2-orb.js";
import { createOrbGainPulse, ORB_GAIN_CHIP_ID, ORB_WRAP_ID } from "./client-hud-v2-orb-gain.js";
import { activeLens, installLens, lensMenu, mapOverview, overlaysHtml, setMapOverview } from "./client-hud-v2-overlays.js";
import { resourceBarHtml } from "./client-hud-v2-resource-bar.js";
import { isAwaitingFreshPlayer } from "../client-player-freshness/client-player-freshness.js";
import { applyResourceChip } from "./client-hud-v2-resource-panel.js";
import { hasRevealedResourceCategory } from "../client-tech-html/client-tech-html.js";
import { hereSectorTitle, rivalsHtml, seasonClockHtml } from "./client-hud-v2-rivals.js";
import { closeProfileFromCrest, closeScreen, openScreen, renderScreen, screenClick, screenEscape } from "./client-hud-v2-screens.js";
import { syncTechRequests } from "./client-hud-v2-tech-requests.js";
import { backToChronicle } from "./client-hud-v2-chronicle-show.js";
import { profileScreenStep } from "./client-hud-v2-profile.js";
import { takeOverLegacyDashboard } from "./client-hud-v2-chronicle-runtime.js";
import { syncHouseThreads } from "../client-house-threads/client-house-thread-runtime.js";
import { setDockListener } from "./client-hud-v2-tile-dock.js";
import { closeTownScreen, townOnMenuHidden, townOnMenuView } from "./client-hud-v2-town-runtime.js";
import { nextStepScanForState, nextStepsForState, type NextStepScan } from "./client-hud-v2-next-step.js";
import { foodShortageForState, primaryFoodFix } from "./client-hud-v2-food-shortage.js";
import { runFoodFix } from "./client-hud-v2-food-fix.js";
import { interceptHudExplainTap } from "../client-hud-explain/client-hud-explain.js";
import { setFoodFix, setFoodFixRunner } from "../client-food-fix/client-food-fix-store.js";
import { handleFoodShortageClick } from "./client-hud-v2-food-plots.js";
import { startRelayBeaconPlacement } from "./client-hud-v2-beacon-start.js";
import { RELAY_BEACON_TOWARD_ACTION_ID } from "../client-relay-beacon-toward/client-relay-beacon-toward.js";
import { syncHouseChargesBubble } from "../client-house-charges/client-house-charges-bubble.js";
import { celebrateFoundRegions } from "../client-house-charges/client-house-charges-found.js";
import { houseChargesBubbleCovered } from "../client-house-charges/client-house-charges-bubble-cover.js";
import { takeHouseChargeMapShowRequest } from "../client-house-charges/client-house-charges-panel.js";
import { closeScreenKeepingView } from "./client-hud-v2-camera.js";
import { applyHudV2MapReveal } from "./client-hud-v2-map-reveal.js";
import { syncBattleBanner } from "../client-battle-banner/client-battle-banner.js";
import { withFlagFacts } from "../client-regiments/client-regiments-flag-facts.js";
import { installPanelLinks } from "./client-hud-v2-panel-links.js";
import { regimentsEntryHtml } from "./client-hud-v2-regiments.js";
import { focusTileAndOpenMenu } from "./client-hud-v2-focus-tile.js";
import { manufactoryPointerSourceForState, setManufactoryPointerSource } from "./client-hud-v2-manufactory-pointer.js";
import { hudPointerClick, installAlertCenterToMap } from "./client-hud-v2-pointer-clicks.js";
import { captureIsBattle, createSlotPulse, handleSlotsToggle, tickSlots, trackerHtml, type TrackerInput } from "./client-hud-v2-tracker.js";
import { closeTreasury, compactLayerClick, compactTrackerHtml, syncBackEntry, syncTreasury, treasuryOpen } from "./client-hud-v2-compact.js";
import { refreshMetPlayerIds } from "../client-alliance/client-met-players.js";
import { takeRequestedDiplomacyTarget } from "../client-tile-action-diplomacy/client-tile-action-diplomacy.js";
import { SCREEN_TARGETS, SIDE_PANEL_TARGETS } from "./client-hud-v2-targets.js";
import { closeDoneSheet, doneClick, doneSheetOpen, DONE_FACE_ID, DONE_SHEET_ID, renderDone } from "./client-hud-v2-done-runtime.js";
import { INTEGRITY_TIP_SLOT_ID, integrityDropTipClick, syncIntegrityDropTip } from "./client-hud-v2-integrity-tip.js";
import "./client-hud-v2.css";
import "./client-hud-v2-screens.css";
import "./client-hud-v2-town-battle.css";
import "./client-hud-v2-profile.css";
import "./client-hud-v2-economy.css";
import "./client-hud-v2-compact.css";
import "./client-hud-v2-compact-screens.css";
import "./client-hud-v2-town-plot-pick.css";
import "./client-hud-v2-town-focus.css";
import { installTownKeys } from "./client-hud-v2-town-keys.js";
import "./client-hud-v2-compact-overlays.css";
import "./client-hud-v2-map-overview.css";

export type { HudV2Deps } from "./client-hud-v2-context.js";

const FAST_TICK_MS = 250;
/** The tracker scans owned tiles, so it refreshes on every 4th tick (1 s) instead of every tick. */
const TRACKER_EVERY_TICKS = 4;

const shellHtml = `
  <div class="hud-v2-top"><div id="hud-v2-bar" class="hud-v2-bar"></div><div id="${INTEGRITY_TIP_SLOT_ID}" class="hud-v2-integrity-tip-slot" role="status" hidden></div><div id="hud-v2-nav" class="hud-v2-nav"></div></div>
  <div class="hud-v2-right"><button type="button" id="hud-v2-season" class="hud-v2-season" data-hud-v2-open="ranks" data-hud-explain="victory" title="Ranks" aria-label="Victory race: open Ranks"></button><div id="hud-v2-rivals" class="hud-v2-rivals"></div></div>
  <aside id="hud-v2-tracker" class="hud-v2-tracker" aria-label="Tracker"></aside>
  <section id="hud-v2-tile" class="hud-v2-tile" hidden aria-label="Selected tile"></section>
  <section id="hud-v2-build" class="v2t-right hud-v2-build-side" hidden aria-label="Build"></section>
  <div id="${SCREEN_HOST_ID}" class="hud-v2-screen"></div>
  <div id="hud-v2-overlays" class="hud-v2-overlays"></div>
  <div id="${ORB_WRAP_ID}" class="hud-v2-orb-slot"><div id="hud-v2-orb-slot"></div><span id="${ORB_GAIN_CHIP_ID}" class="hud-v2-orb-gain" aria-hidden="true"></span><div id="${DONE_FACE_ID}"></div></div>
  <section id="${DONE_SHEET_ID}" class="hud-v2-done" role="dialog" aria-label="I'm done" hidden></section>
  <div class="hud-v2-dim" data-hud-v2-dim aria-hidden="true"></div>`;

const pulseOrbGain = createOrbGainPulse();

/** Opens a screen, a profile or a side panel. */
const openTarget = (deps: HudV2Deps, open: string): void => {
  const id = SCREEN_TARGETS[open];
  if (id) {
    // Its own tab while a Chronicle row is shown on the map: back to the list, not out of the Chronicle.
    if (screen.id === id && id === "chronicle" && backToChronicle(deps.state)) deps.requestViewRefresh();
    else if (screen.id === id) closeScreen(deps);
    else openScreen(deps, id);
    return;
  }
  if (open === "battle") {
    // Attacks reopen the live battle (over whatever screen is up); an expansion in progress just centres the map on it.
    const c = latestOwnFight(deps.state);
    const live = liveBattleTarget(deps.state);
    if (live && battleRowPlan(screen.id, shownBattleTileKey(), `${live.x},${live.y}`) === "close") closeScreen(deps, { toMap: true });
    if (!reopenLiveBattle(deps) && c) {
      focusCamera(deps, c.target.x, c.target.y);
      deps.renderHud();
    }
    return;
  }
  if (open === "self" && closeProfileFromCrest(deps)) return;
  if (screen.id === "town") closeTownScreen(true);
  const panel = SIDE_PANEL_TARGETS[open];
  if (open === "self") deps.state.activePlayerProfileId = deps.state.me || undefined;
  else if (panel) deps.setActivePanel(panel);
  deps.renderHud();
};

/** Resource chips open the Economy panel on that resource; Integrity opens its own panel. */
const openResourcePanel = (deps: HudV2Deps, chip: string, mode: "toggle" | "open" = "toggle"): void => {
  applyResourceChip(deps.state, chip, mode);
  deps.renderHud();
};

/** Whether the tracker's Dev slots section is unfolded; open until the player folds it. */
const slotsFold = { open: true };
/** The tracker's "Short N FOOD" header starts folded: one line until tapped. */
const foodFold = { open: false };

const onLayerClick = (deps: HudV2Deps, event: MouseEvent): void => {
  const target = event.target instanceof Element ? event.target : null;
  // "Manufactory +10 each" (short of coin) and "Farm Plot in <town> ›" (short of FOOD) go to the town that fixes it.
  if (target && hudPointerClick(deps, target)) return;
  if (!target || (target.closest("#hud-v2-tile") && !target.closest("[data-hud-v2-open]"))) return;
  if (integrityDropTipClick(target, deps)) return; // the Integrity drop tip under the bar (client-hud-v2-integrity-tip.ts)
  if (doneClick(deps, target, () => paintDone(deps, Date.now()))) return; // the orb's action button and its sheet
  // A HUD word's first tap explains it in one line (client-hud-explain.ts); later taps act.
  if (interceptHudExplainTap(target)) return;
  // Settings opens centred over a dimmed map; clicking the dim closes it.
  if (target.closest("[data-hud-v2-dim]")) {
    deps.state.activePanel = null;
    deps.renderHud();
    return;
  }
  // A red FOOD warning's one-tap fix (tracker, town screen): back to the map, where the fix shows.
  if (target.closest("[data-hud-v2-food-fix]")) {
    runFoodFixToMap(deps);
    return;
  }
  if (target.closest(`#${SCREEN_HOST_ID}`) && screenClick(deps, target)) return;
  // Phone: resource chips open their breakdown, the tracker folds to one line (client-hud-v2-compact.ts).
  if (document.body.classList.contains("hud-v2-compact") && event.currentTarget instanceof HTMLElement && compactLayerClick(target, {
    layer: event.currentTarget,
    barHtml: () => writtenRegion("bar"),
    // Bar chips toggle; Treasury rows always show their breakdown.
    openChip: (chip, mode) => openResourcePanel(deps, chip, mode),
    repaintTracker: () => renderTracker(deps.state, Date.now())
  })) return;
  const open = target.closest<HTMLElement>("[data-hud-v2-open]");
  if (open?.dataset.hudV2Open) {
    openTarget(deps, open.dataset.hudV2Open);
    return;
  }
  // Tracker "Queued expansions": stop every queued Expand To, here and on the server.
  if (target.closest("[data-hud-v2-cancel-waypoints]")) {
    // The queued expansions leave the tracker and the map; no card.
    clearAllWaypoints({ state: deps.state, sendGameMessage: deps.sendGameMessage });
    deps.renderHud();
    return;
  }
  // A tracker row "Relay Beacon to grain/fish": straight into beacon placement.
  const beacon = target.closest<HTMLElement>("[data-hud-v2-beacon]");
  if (beacon) {
    // A food row's beacon starts placement on a beacon site in reach nearest the grain or fish it names.
    const x = Number(beacon.dataset.hudV2BeaconX);
    const y = Number(beacon.dataset.hudV2BeaconY);
    startRelayBeaconPlacement(deps, beacon.dataset.hudV2BeaconX !== undefined && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined);
    return;
  }
  // Dev slots fold open in the tracker, next to the pips, instead of sending you to a side panel.
  if (handleSlotsToggle(target, slotsFold, () => renderTracker(deps.state, Date.now()))) return;
  if (handleFoodShortageClick(deps, target, foodFold, () => renderTracker(deps.state, Date.now()))) return;
  const chip = target.closest<HTMLElement>("[data-hud-v2-chip]");
  if (chip?.dataset.hudV2Chip) {
    openResourcePanel(deps, chip.dataset.hudV2Chip);
    return;
  }
  const dip = target.closest<HTMLElement>("[data-hud-v2-diplomacy]");
  if (dip?.dataset.hudV2Diplomacy) {
    openScreen(deps, "diplomacy", { diplomacyTarget: dip.dataset.hudV2Diplomacy });
    return;
  }
  const profile = target.closest<HTMLElement>("[data-hud-v2-profile]");
  if (profile?.dataset.hudV2Profile) {
    deps.state.activePlayerProfileId = profile.dataset.hudV2Profile;
    deps.renderHud();
    return;
  }
  const focus = target.closest<HTMLElement>("[data-hud-v2-focus-x]");
  if (focus) {
    const x = Number(focus.dataset.hudV2FocusX);
    const y = Number(focus.dataset.hudV2FocusY);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      // No order can be given on a tile under attack, and its menu covered the fight: show the place only.
      if ("hudV2FocusAttack" in focus.dataset) {
        focusCamera(deps, x, y);
        showActionMarker(x, y, "Under attack");
      } else focusTileAndOpenMenu(deps, x, y);
      deps.renderHud();
    }
  }
};

const runFoodFixToMap = (deps: HudV2Deps): void => {
  if (screen.id) closeScreen(deps, { toMap: true });
  runFoodFix(deps);
};

/**
 * Esc closes the open screen, profile or panel; with nothing open it toggles Settings (the system menu).
 * Runs in the capture phase so it sees the state before the map's own Esc handler clears the selection.
 */
const onEscape = (deps: HudV2Deps, event: KeyboardEvent): void => {
  if (event.key !== "Escape") return;
  const el = event.target instanceof HTMLElement ? event.target : null;
  if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
  if (document.querySelector(".break-pact-overlay") || (document.querySelector(".effort-confirm-overlay, .diplomacy-trade-overlay") && screen.id !== "diplomacy")) return;
  // Whatever this handler closes, the keypress stops here: the map's own Esc would also cancel
  // the attack in flight, crystal targeting and placement (client-map-input.ts).
  if (closeTopmost(deps)) {
    event.stopPropagation();
    return;
  }
  if (escapeOpensSettings(deps.state, document)) openTarget(deps, "settings");
};

/** Closes the topmost thing the HUD has open (Esc on desktop, back on a phone); false when nothing was open. */
const closeTopmost = (deps: HudV2Deps): boolean => {
  const { state } = deps;
  const closed = (): true => {
    deps.renderHud();
    return true;
  };
  if (treasuryOpen()) {
    closeTreasury();
    return closed();
  }
  if (doneSheetOpen()) {
    closeDoneSheet();
    paintDone(deps, Date.now());
    return closed();
  }
  if (mapOverview.open) {
    setMapOverview(false);
    renderLens(state);
    return closed();
  }
  if (state.activePlayerProfileId) {
    state.activePlayerProfileId = undefined;
    return closed();
  }
  // A building / ability info card (opened from a Manifest chip) closes before the screen under it.
  if (state.structureInfoKey || state.crystalAbilityInfoKey) {
    state.structureInfoKey = "";
    state.crystalAbilityInfoKey = "";
    return closed();
  }
  // A panel over a screen (Settings from the gear) closes before the screen; AFC's panel is its screen.
  if (state.activePanel && screen.id !== "afc") {
    state.activePanel = null;
    return closed();
  }
  // Leaving the town screen also closes its tile menu (done in closeScreen).
  return screenEscape(deps);
};

const tilePanelShown = (): boolean => document.querySelector("#hud-v2-tile:not([hidden])") !== null;

/** Phone back: the same order as Esc, then the selected tile's panel. */
const closeOnBack = (deps: HudV2Deps): void => {
  if (closeTopmost(deps)) return;
  if (tilePanelShown()) {
    deps.actionFlow.hideTileActionMenu();
    deps.renderHud();
  }
};

const renderFast = (state: ClientState, ownerColor: HudV2Deps["ownerColor"], nowMs: number): void => {
  writeRegion("bar", resourceBarHtml({
    gold: state.gold,
    netPerMinute: empireCoinIncome(state).netPerMinute,
    slotSupply: state.resourceSlots.supply,
    slotDemand: state.resourceSlots.demand,
    integrityPct: state.defensibilityPct,
    isRevealed: (key) => hasRevealedResourceCategory(key, state.techIds, state.techCatalog),
    pending: isAwaitingFreshPlayer(state, nowMs)
  }));
  syncTreasury(writtenRegion("bar"));
  syncIntegrityDropTip(document, state.integrityDropNotice, { nowMs, canSee: screen.id === null && !document.hidden, activePanel: state.activePanel });
  writeRegion("nav", navHtml(navInputForState(state, ownerColor(state.me), nowMs)));
  writeRegion("season", seasonClockHtml(state.seasonVictory, state.seasonWinner, state.me, (id) => state.playerNames.get(id) ?? "", hereSectorTitle(state.sectorListRows)));
  writeRegion("rivals", rivalsHtml({
    me: state.me,
    metPlayerIds: refreshMetPlayerIds(state),
    allies: state.allies,
    activeTruces: state.activeTruces,
    warPlayerIds: warOpponentIds(state, nowMs),
    nameOf: (id) => state.playerNames.get(id) ?? "",
    colorOf: ownerColor,
    crestOf: (id) => crestFor(state, id),
    nowMs
  }));
  renderLens(state);
  writeRegion("orb-slot", orbHtml(orbInputForState(state, nowMs, resolveOwnerColor(state.me, state.playerColors, fallbackOwnerColor), trackerScan?.flags))); // Base colour: the Diplomacy view recolours ownerColor.
  pulseOrbGain(state.musterCaptureLabels, nowMs); // nowMs and label startedAt are both wall-clock.
};

/** The "I'm done" lamp and sheet; anything opened over the map closes the sheet. */
const paintDone = (deps: HudV2Deps, nowMs: number): void =>
  renderDone(deps, trackerScan?.flags ?? [], screen.id !== null || deps.state.activePanel !== null || Boolean(deps.state.activePlayerProfileId) || tilePanelShown(), nowMs);

const renderLens = (state: ClientState): void => writeRegion("overlays", overlaysHtml(activeLens(state.showDiplomacyOverlay, state.showResourceOverlay), lensMenu.open, mapOverview.open));

/** The tracker's tile scans (four passes over every known tile), reused until tiles change or it goes stale. */
const TRACKER_SCAN_MAX_AGE_MS = 5_000;
type DevelopmentData = ReturnType<typeof deriveDevelopmentPanelData>;
let trackerScan: { key: string; at: number; buildSlots: { busy: number; limit: number }; flags: ReturnType<typeof buildManpowerPanelMusterFlags>; building: DevelopmentData["activeSlots"]; queue: DevelopmentData["queue"]; nextStep: NextStepScan; regimentsRow: string } | undefined;

const trackerScanKey = (state: ClientState): string =>
  [state.tilesRevision, state.settleProgressByTile.size, state.developmentQueue.length, state.activeDevelopmentProcessCount, state.manpower, state.manpowerCap, state.resourceSlots?.supply.FOOD, state.resourceSlots?.demand.FOOD].join("|");

const slotPulse = createSlotPulse();

const renderTracker = (state: ClientState, nowMs: number): void => {
  const key = trackerScanKey(state);
  if (!trackerScan || trackerScan.key !== key || nowMs - trackerScan.at > TRACKER_SCAN_MAX_AGE_MS) {
    const busy = Math.max(state.activeDevelopmentProcessCount, busyDevelopmentProcessCount(state.tiles.values(), state.me, state.settleProgressByTile.size));
    const development = deriveDevelopmentPanelData(state.tiles, state.me, state.settleProgressByTile, state.developmentQueue, busy, state.developmentProcessLimit);
    trackerScan = {
      key,
      at: nowMs,
      buildSlots: { busy: development.busy, limit: development.limit },
      flags: withFlagFacts(state, buildManpowerPanelMusterFlags(state.tiles.values(), state.me, state.manpowerCap, state.manpower, state.musterAmountRateByTile, (x, y) => state.tiles.get(`${x},${y}`))),
      building: development.activeSlots,
      queue: development.queue,
      nextStep: nextStepScanForState(state),
      regimentsRow: regimentsEntryHtml(state, "hud-v2-tracker-row")
    };
    setManufactoryPointerSource(manufactoryPointerSourceForState(state, trackerScan.nextStep.sources));
  }
  const elapsed = nowMs - trackerScan.at;
  // The slot's capture, or a running attack that already left the slot.
  const fight = latestOwnFight(state, nowMs);
  const capture = fight && !fight.silent
    ? { x: fight.target.x, y: fight.target.y, resolvesAt: fight.resolvesAt, battle: captureIsBattle(fight) }
    : undefined;
  const food = foodShortageForState(state, trackerScan.nextStep.food);
  // Unfed town nameplates and the town screen offer the same fix (client-food-fix-store.ts).
  setFoodFix(primaryFoodFix(food));
  const input: TrackerInput = {
    buildSlots: trackerScan.buildSlots,
    afcReady: readyAfcUpgradeCount(state),
    flags: trackerScan.flags,
    flagCap: musterFlagCap(state.manpowerCap, 0),
    waitingAttacks: state.pendingMusterAttacks,
    regimentsRow: trackerScan.regimentsRow,
    manpowerCap: state.manpowerCap,
    // Timers count down between scans without rescanning the tiles.
    building: tickSlots(trackerScan.building, elapsed),
    queue: trackerScan.queue,
    slotsOpen: slotsFold.open,
    slotsPulse: slotPulse(trackerScan.buildSlots.busy, trackerScan.queue.length, nowMs),
    capture,
    waypoints: trackerWaypoints(state.waypoint),
    nextSteps: nextStepsForState(state, trackerScan.nextStep),
    food,
    foodOpen: foodFold.open,
    nowMs
  };
  writeRegion("tracker", document.body.classList.contains("hud-v2-compact") ? compactTrackerHtml(input) : trackerHtml(input));
};

let started = false;

export const installHudV2 = (deps: HudV2Deps): void => {
  if (started || typeof document === "undefined") return;
  started = true;
  document.body.classList.add("hud-v2");
  const layer = document.createElement("div");
  layer.id = "hud-v2";
  layer.innerHTML = shellHtml;
  (document.getElementById("hud") ?? document.body).appendChild(layer);
  layer.addEventListener("click", (event) => onLayerClick(deps, event));
  installPanelLinks(document, (open) => openTarget(deps, open));
  holdRegionDuringPress("tracker");
  installAlertCenterToMap(deps);
  // Before onEscape, so Esc folds an open lens list first.
  installLens(deps, () => renderLens(deps.state));
  window.addEventListener("keydown", (event) => onEscape(deps, event), true);
  installTownKeys(deps);
  setDockListener({
    onMenuView: (view, tileKey, tapPress) => {
      battleOnMenuView(view, tileKey);
      return townOnMenuView(deps, view, tileKey, tapPress);
    },
    onMenuHidden: (byMapPress) => townOnMenuHidden(byMapPress),
    onBarAction: (id, view, tileKey) => {
      // Relay Beacon toward here: placement on a beacon site in reach toward this tile, centred (client-relay-beacon-toward.ts).
      const [x, y] = tileKey.split(",").map(Number);
      if (id === RELAY_BEACON_TOWARD_ACTION_ID && Number.isFinite(x) && Number.isFinite(y)) startRelayBeaconPlacement(deps, { x: x!, y: y! });
      battleOnBarAction(id, view, tileKey);
    }
  });
  installBattleWatch(deps);
  setFoodFixRunner(() => runFoodFixToMap(deps));
  let tick = 0;
  let lastLayout: HudV2Layout | undefined;
  const frame = (): void => {
    // Sign-in, map preparation, the first load and the season lobby hold the layer back.
    const layout = currentHudV2Layout();
    const onScreen = hudV2GameOnScreen(deps.state, document.body);
    document.body.classList.toggle("hud-v2-compact", layout === "compact");
    if (onScreen) recordVisitProgress(deps.state, Date.now(), document.visibilityState !== "hidden");
    // Desktop <-> compact (rotation, resize): a screen laid out for the other layout closes rather than stranding.
    if (lastLayout && layout !== lastLayout && screen.id) closeScreen(deps, { toMap: true });
    const chargeView = takeHouseChargeMapShowRequest(); // Show on map from a charge opened over a screen (your profile)
    if (chargeView && screen.id) closeScreenKeepingView(deps, chargeView, () => closeScreen(deps, { toMap: true }));
    applyHudV2MapReveal({
      screenOpen: screen.id !== null,
      closeScreenKeepingView: () => closeScreenKeepingView(deps, { x: deps.state.camX, y: deps.state.camY, zoom: deps.state.zoom }, () => closeScreen(deps, { toMap: true })),
      panelOpen: deps.state.activePanel !== null,
      compact: layout === "compact",
      closePanel: () => deps.setActivePanel(null)
    });
    lastLayout = layout;
    if (layout !== "compact") closeTreasury();
    // The map overview is a phone view: rotating to a desktop-sized layout, or leaving the game, closes it.
    if (mapOverview.open && (layout !== "compact" || !onScreen)) setMapOverview(false);
    // Phone back closes whatever is open: a screen, a profile, a hosted panel (Economy, Settings) or the tile panel.
    const closable = screen.id !== null || deps.state.activePanel !== null || Boolean(deps.state.activePlayerProfileId) || tilePanelShown() || mapOverview.open || doneSheetOpen();
    syncBackEntry(layout === "compact" && onScreen && closable, () => closeOnBack(deps));
    document.body.classList.toggle("hud-v2-waiting", !onScreen);
    if (!onScreen) lensMenu.open = false;
    deps.state.activityDashboard.chronicleOpen = onScreen && screen.id === "chronicle";
    const nowMs = Date.now();
    // Before the off-screen return, so the bubble also goes away on sign-out, the lobby and other waits.
    // The tile sheet, Build list and popups also hide it: the cards drew over their titles and buttons.
    const bubbleHidden = !onScreen || !deps.state.me || screen.id !== null || Boolean(deps.state.activePlayerProfileId) || doneSheetOpen() || houseChargesBubbleCovered(document, deps.state);
    if (onScreen && deps.state.me) celebrateFoundRegions(deps.state);
    syncHouseChargesBubble(deps.state, nowMs, bubbleHidden, () => {
      deps.setActivePanel("charges");
      deps.renderHud();
    }, deps.requestViewRefresh);
    // Taken before the off-screen return so a request made while the game is hidden is dropped, not kept.
    const diplomacyTarget = takeRequestedDiplomacyTarget(deps.state, onScreen && Boolean(deps.state.me));
    if (!onScreen || !deps.state.me) return;
    syncTechRequests(deps);
    syncBattleBanner(document, screen.id === null && !document.hidden, nowMs);
    renderFast(deps.state, deps.ownerColor, nowMs);
    syncHouseThreads(deps.state, deps.sendGameMessage, nowMs); // unread badge + "active recently" (client-house-threads/)
    if (tick % TRACKER_EVERY_TICKS === 0) renderTracker(deps.state, nowMs);
    paintDone(deps, nowMs);
    // The login briefing and release notes open as the Chronicle on the matching tab.
    const dashboardTab = takeOverLegacyDashboard(deps.state, screen.id);
    if (dashboardTab) {
      screen.chronicleTab = dashboardTab;
      openScreen(deps, "chronicle");
    }
    // A player profile (crest, a name, Ranks) opens as its own screen; dismissing it closes the screen.
    const profileStep = profileScreenStep(deps.state.activePlayerProfileId, screen.id);
    if (profileStep === "open") openScreen(deps, "profile");
    else if (profileStep === "close") closeScreen(deps);
    // A tile's Diplomacy action opens that empire's deal.
    if (diplomacyTarget) {
      deps.actionFlow.hideTileActionMenu();
      openScreen(deps, "diplomacy", { diplomacyTarget });
    }
    if (screen.id && screen.id !== "town") renderScreen(deps);
    tick += 1;
  };
  frame();
  setInterval(frame, FAST_TICK_MS);
};
