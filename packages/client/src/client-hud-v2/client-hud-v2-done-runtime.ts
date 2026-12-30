// Runs the manpower orb's action button: the next thing to do, one at a time, then "I'm done". Pressing it changes
// nothing in the game. A suggestion goes to its place; "I'm done" lists what is left, or ends on the full-screen recap.

import { requestPersonalActivity } from "../client-activity-dashboard/client-activity-dashboard-network.js";
import { ownedRelayBeaconCount } from "../client-relay-beacon-food-slot/client-relay-beacon-food-slot.js";
import { isAwaitingFreshPlayer } from "../client-player-freshness/client-player-freshness.js";
import { patchHtmlInPlace } from "../client-dom-patch/client-dom-patch.js";
import { doneSuggestionsForState } from "../client-visit-done/client-visit-done-state.js";
import { doneKey, manifestCount, manifestsThisVisit, stillSeen, visitResults, type DoneInput, type DoneSuggestion } from "../client-visit-done/client-visit-done.js";
import { forecastInputForState } from "../client-visit-forecast/client-visit-forecast-state.js";
import { visitForecast, type VisitForecast } from "../client-visit-forecast/client-visit-forecast.js";
import { AFC_SCOUT_ACTION_ID, dispatchAfcScoutAction } from "../client-scout-drone/client-scout-drone-picking.js";
import { startRelayBeaconPlacement } from "./client-hud-v2-beacon-start.js";
import { focusCamera, screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { townOffersPlotBuild, visitStartedAt } from "./client-hud-v2-chronicle-runtime.js";
import { noteGuideGaugeTapped } from "../client-tutorial-guide/tutorial-guide-input-signals.js";
import { closeGame, closeKind } from "../client-visit-recap/client-close-game.js";
import { countUp, recapHtml } from "../client-visit-recap/client-visit-recap.js";
import { doneFaceHtml, doneSuggestionsHtml } from "./client-hud-v2-done.js";
import { setOverMapCard } from "./client-hud-v2-over-map.js";
import { closeScreen, openScreen } from "./client-hud-v2-screens.js";
import { myTowns } from "./client-hud-v2-town-runtime.js";
import { trackerNeeds, type TrackerInput } from "./client-hud-v2-tracker.js";
import "./client-hud-v2-done.css";
import "../client-visit-recap/client-visit-recap.css";

export const DONE_FACE_ID = "hud-v2-face-slot";
export const DONE_SHEET_ID = "hud-v2-done";
/** On <body>, not in the HUD: the drone report, the guide and the chat live there too and drew over it. */
export const DONE_RECAP_ID = "hud-v2-recap";

/** The checks read every town's plots and the forecast every tile, so each is redone at most this often. */
const CHECK_MAX_AGE_MS = 5_000;
/** A town's build menu (tens of ms) is asked for less often still. */
const BUILD_CHECK_MAX_AGE_MS = 30_000;
/** The recap stops waiting for this visit's results after this. */
const RESULTS_WAIT_MS = 4_000;

type Sheet = "closed" | "todo" | "off";

let sheet: Sheet = "closed";
const setSheet = (next: Sheet): void => {
  sheet = next;
  // The gauge and this sheet are one button: opening it is tapping the gauge (guide step "manpower-open").
  if (next !== "closed") noteGuideGaugeTapped();
  setOverMapCard("done", next !== "closed"); // the drone report covered "This visit" (fast playtest run 3)
};
let suggestions: { at: number; rows: DoneSuggestion[] } | undefined;
let builds: { at: number; rows: DoneSuggestion[] } | undefined;
/** Suggestions already looked at: the button moves on to the next, and says "I'm done" once it has been through them. */
let seen = new Set<string>();
/** Buildings and garrisons under way at the last look. */
let lastBusy: number | undefined;
/** Relay Beacons standing at the last look: the first ones are up at once, so the busy count never shows them. */
let lastBeacons: number | undefined;
/** The suggestion on the button: it stays until it is done or looked at, whatever turns up ahead of it meanwhile. */
let offered: string | undefined;
/** When the button last changed by itself. */
let faceChangedAt = -Infinity;
/** A tap this soon after that was aimed at what the button said before (fast playtest run 15: "Build" opened Relay Beacon placement, "Flag" flew home). */
export const FACE_CHANGE_GRACE_MS = 900;
let panelWired = false;
let repaintLast: (() => void) | undefined;
let forecast: { at: number; value: VisitForecast } | undefined;
const written = new Map<string, string>();
let signedOffAt = 0;
let counted = false;
let closeBlocked = false;

export const doneSheetOpen = (): boolean => sheet !== "closed";

export const closeDoneSheet = (): void => {
  setSheet("closed");
};

/** Test-only: a fresh button for each case. */
export const resetDoneForTests = (): void => {
  closeDoneSheet();
  suggestions = builds = forecast = lastBusy = lastBeacons = lastAttack = offered = undefined;
  faceChangedAt = -Infinity;
  seen.clear();
  written.clear();
};

const stale = (cache: { at: number } | undefined, maxAge: number, nowMs: number): boolean =>
  !cache || nowMs - cache.at >= maxAge || nowMs < cache.at;

/** Only the building comes from the last slow check: its other rows may be done by now. */
const withBuild = (rows: readonly DoneSuggestion[], slow: readonly DoneSuggestion[] = []): DoneSuggestion[] => {
  const isLast = (row: DoneSuggestion): boolean => row.kind === "garrison" || row.kind === "expand" || row.kind === "explore";
  const last = rows.filter(isLast);
  return [...rows.filter((row) => !isLast(row)), ...slow.filter((row) => row.kind === "build" || row.kind === "beacon"), ...last];
};

/** The Attacked button stays this long after the fight is over: it turned into Food under the finger (playtest 2026-12-29, pt-predator). */
const ATTACK_HOLD_MS = 4_000;
let lastAttack: { row: DoneSuggestion; at: number } | undefined;
const holdAttack = (rows: DoneSuggestion[], nowMs: number): DoneSuggestion[] => {
  const attack = rows.find((row) => row.kind === "attack");
  if (attack) lastAttack = { row: attack, at: nowMs };
  return attack || !lastAttack || nowMs - lastAttack.at > ATTACK_HOLD_MS ? rows : [lastAttack.row, ...rows];
};

const currentSuggestions = (deps: HudV2Deps, flags: DoneInput["flags"], nowMs: number): DoneSuggestion[] => {
  // Something started or finished: the building offered may be the one, or its slot is taken.
  if (deps.state.activeDevelopmentProcessCount !== lastBusy) suggestions = builds = undefined;
  if (!suggestions || stale(suggestions, CHECK_MAX_AGE_MS, nowMs)) {
    const beacons = ownedRelayBeaconCount(deps.state);
    if (beacons !== lastBeacons) builds = undefined;
    lastBeacons = beacons;
    const towns = myTowns(deps, nowMs);
    const cheap = doneSuggestionsForState(deps.state, towns, flags, nowMs);
    const hasBuild = builds?.rows.some((row) => row.kind === "build" || row.kind === "beacon") ?? false;
    // The slow town check waits until the player has been through everything else; a building already found is offered
    // ahead of a garrison, so it is checked again before that. Open land and drones come after both.
    const due = sheet !== "closed" || cheap.every((row) => row.kind === "explore" || row.kind === "expand" || seen.has(doneKey(row)) || (hasBuild && row.kind === "garrison"));
    if (due && sheet !== "off" && stale(builds, BUILD_CHECK_MAX_AGE_MS, nowMs)) {
      builds = { at: nowMs, rows: doneSuggestionsForState(deps.state, towns, flags, nowMs, (town) => townOffersPlotBuild(deps, town)) };
    }
    suggestions = { at: nowMs, rows: withBuild(cheap, builds?.rows) };
  }
  return holdAttack(suggestions.rows, nowMs);
};

/** `patch`: keep the elements still there, so a repaint doesn't take the focus or swallow a tap. */
const write = (id: string, html: string, patch = false): void => {
  if (written.get(id) === html) return;
  const el = document.getElementById(id);
  if (!el) return;
  const hadFocus = el.contains(document.activeElement);
  if (patch) patchHtmlInPlace(el, html);
  else el.innerHTML = html;
  written.set(id, html);
  if (hadFocus && !el.contains(document.activeElement)) el.querySelector<HTMLElement>("button")?.focus();
};

const recapElement = (): HTMLElement => {
  const found = document.getElementById(DONE_RECAP_ID);
  if (found) return found;
  const el = document.createElement("section");
  el.id = DONE_RECAP_ID;
  el.className = "hud-v2-recap";
  el.tabIndex = -1;
  el.hidden = true;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", "Visit recap");
  document.body.append(el);
  return el;
};

const renderRecap = (deps: HudV2Deps, nowMs: number): void => {
  const { state } = deps;
  const el = recapElement();
  // Tab must not reach the HUD's buttons behind it.
  const layer = document.getElementById(DONE_SHEET_ID)?.parentElement;
  if (layer && layer !== document.body) layer.toggleAttribute("inert", sheet === "off");
  if (sheet !== "off") {
    if (el.hidden) return;
    el.hidden = true;
    el.innerHTML = ""; // so the next one plays from the start
    written.delete(DONE_RECAP_ID);
    return;
  }
  // Its clicks don't reach the HUD's own handler from <body>.
  el.onclick = (event) => { if (event.target instanceof Element) doneClick(deps, event.target, () => repaintLast?.()); };
  if (!forecast || stale(forecast, CHECK_MAX_AGE_MS, nowMs)) {
    forecast = { at: nowMs, value: visitForecast(forecastInputForState(state, myTowns(deps, nowMs), nowMs)) };
  }
  const dash = state.activityDashboard;
  const results = !dash.loading && dash.timeline ? visitResults(dash.timeline.cards, visitStartedAt(), state.me, manifestsThisVisit(visitStartedAt(), manifestCount(state.techIds)))
    : nowMs - signedOffAt >= RESULTS_WAIT_MS ? [] : undefined;
  const opening = el.hidden;
  el.hidden = false;
  write(DONE_RECAP_ID, recapHtml({ forecast: forecast.value, results, manpower: state.manpower, close: closeKind(), closeBlocked }), true);
  if (opening) el.focus({ preventScroll: true });
  if (!counted && results && results.length > 0) {
    counted = true;
    countUp(el);
  }
};

/** This visit's results come from the activity timeline: ask for a fresh one without it opening the Chronicle. */
const signOff = (deps: HudV2Deps): void => {
  setSheet("off");
  forecast = undefined;
  signedOffAt = Date.now();
  counted = closeBlocked = false;
  // Unread activity opens the Chronicle on the first timeline of a login. That moment has passed.
  deps.state.activityDashboard.autoOpenedThisSession = true;
  deps.state.activityDashboard.updatesAutoOpenedThisSession = true;
  requestPersonalActivity(deps.state, deps);
};

/** Leaves any screen or panel: what the map shows next would hide under it, and the tap would seem to do nothing. */
const backToMap = (deps: HudV2Deps): void => {
  if (screen.id) closeScreen(deps, { toMap: true });
  if (deps.state.activePanel) deps.setActivePanel(null);
};

/** Open land in reach: the map, at home. Which tile to take is the player's to work out. */
const showHome = (deps: HudV2Deps): void => {
  backToMap(deps);
  deps.actionFlow.hideTileActionMenu();
  const home = deps.state.homeTile;
  if (home) focusCamera(deps, home.x, home.y);
  deps.renderHud();
};

/** One map pick at a time: these would take the next tap. Each one's own sheet goes with it. */
const dropMapPicks = (deps: HudV2Deps): void => {
  const { state } = deps;
  state.garrisonMany.active = false;
  if (!state.buildingPlacement.active) return;
  state.buildingPlacement.active = false;
  state.buildingPlacement.structureType = "";
  deps.actionFlow.renderPlacementOverlay?.();
};

/** The placement overlay on the best site: the player can move it, and nothing is spent before Confirm. */
const placeBeacon = (deps: HudV2Deps): void => {
  backToMap(deps);
  dropMapPicks(deps);
  deps.state.scoutDronePicking.active = false; // its stops stay, for when the plan is opened again
  deps.actionFlow.hideTileActionMenu();
  startRelayBeaconPlacement(deps);
};

/** Drones left: a flight plan with no stops yet. Where to send them is the player's to work out. */
const openFlightPlan = (deps: HudV2Deps): void => {
  const { state } = deps;
  backToMap(deps);
  dropMapPicks(deps);
  if (!state.scoutDronePicking.active) dispatchAfcScoutAction(AFC_SCOUT_ACTION_ID, state);
  deps.actionFlow.hideTileActionMenu();
  deps.renderHud();
};

const forgetSeen = (rows: readonly DoneSuggestion[], busy: number): void => {
  seen = new Set(stillSeen(seen, rows, lastBusy !== undefined && busy > lastBusy));
  lastBusy = busy;
};

/** The Manpower panel's own "I'm done" sits outside the HUD layer whose clicks reach doneClick. */
const wirePanel = (deps: HudV2Deps): void => {
  const panel = panelWired ? null : document.getElementById("side-panel");
  if (!panel) return;
  panelWired = true;
  panel.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("[data-hud-v2-done]")) doneClick(deps, event.target, () => repaintLast?.());
  });
};

/** Draws the button and its sheet. `covered`: a screen, panel or tile sheet is up, which closes ours. */
export const renderDone = (deps: HudV2Deps, flags: TrackerInput["flags"], covered: boolean, nowMs: number): void => {
  const { state } = deps;
  repaintLast = () => renderDone(deps, flags, false, Date.now());
  if (covered) closeDoneSheet();
  // Figures from before the reconnect would say "I'm done" on an empty empire.
  const waiting = isAwaitingFreshPlayer(state, nowMs);
  const needs = trackerNeeds({ afcReady: 0, flags, manpowerCap: state.manpowerCap });
  const rows = waiting ? [] : currentSuggestions(deps, needs, nowMs);
  if (!waiting) {
    manifestsThisVisit(visitStartedAt(), manifestCount(state.techIds));
    if (sheet === "todo" && rows.length === 0) signOff(deps);
    // The recap stays up until the player leaves it, whatever turns up to do meanwhile: it is being read.
    forgetSeen(rows, state.activeDevelopmentProcessCount);
  }
  const open = sheet !== "closed";
  const unseen = rows.filter((row) => !seen.has(doneKey(row)));
  // An attack can't wait behind the offer on the button; the grace below still catches a tap aimed at that offer.
  const next = open ? undefined : unseen.find((row) => row.kind === "attack") ?? unseen.find((row) => doneKey(row) === offered) ?? unseen[0];
  const face = open ? undefined : next ? doneKey(next) : "";
  if (face !== offered && offered !== undefined && !open) faceChangedAt = nowMs;
  offered = face;
  write(DONE_FACE_ID, doneFaceHtml(next, !waiting && rows.length === 0, open));
  wirePanel(deps);
  document.body.classList.toggle("hud-v2-done-open", open);
  const el = document.getElementById(DONE_SHEET_ID);
  if (!el) return;
  el.hidden = sheet !== "todo";
  if (sheet === "todo" && !waiting) write(DONE_SHEET_ID, doneSuggestionsHtml(rows, state.manpower), true);
  renderRecap(deps, nowMs);
};

const MAP_ACTIONS: Readonly<Record<string, (deps: HudV2Deps) => void>> = { explore: openFlightPlan, expand: showHome, beacon: placeBeacon };

/** A click on the button or in its sheet; true when handled. A suggestion is left to the HUD, which goes there. */
export const doneClick = (deps: HudV2Deps, target: Element, repaint: () => void): boolean => {
  const action = target.closest<HTMLElement>("[data-hud-v2-done]")?.dataset.hudV2Done;
  if (target.closest(".hud-v2-face")) {
    if (Date.now() - faceChangedAt < FACE_CHANGE_GRACE_MS) return true;
    offered = undefined; // what comes next is the answer to this tap, not a change under it
  }
  const onMap = action ? MAP_ACTIONS[action] : undefined;
  if (!action || onMap) {
    const next = target.closest<HTMLElement>("[data-hud-v2-done-next]")?.dataset.hudV2DoneNext;
    if (next) seen.add(next);
    // The button is the middle of the gauge: pressed while it says Manifest or Build, it goes there, and the guide's
    // "Tap your manpower gauge" stayed on for minutes (fast playtest run 10, pt-warlord).
    if (target.closest(".hud-v2-face")) noteGuideGaugeTapped();
    if (target.closest(".hud-v2-done-row")) closeDoneSheet();
    if (!onMap) return false;
    onMap(deps);
    repaint();
    return true;
  }
  if (action === "press" && sheet === "closed") {
    noteGuideGaugeTapped(); // even while reconnecting, when no sheet opens
    if (isAwaitingFreshPlayer(deps.state, Date.now())) return true;
    // One thing at a time over the map.
    deps.actionFlow.hideTileActionMenu();
    if (deps.state.activePanel) deps.setActivePanel(null);
    deps.renderHud();
    suggestions = builds = undefined;
    setSheet("todo");
  } else if (action === "anyway") {
    signOff(deps);
  } else if (action === "exit") {
    closeGame(() => {
      closeBlocked = true;
      repaint();
    });
    if (closeKind() === "app") closeDoneSheet(); // the map, not the goodbye, when they are back
  } else {
    closeDoneSheet();
    if (action === "ahead") {
      screen.chronicleTab = "ahead";
      openScreen(deps, "chronicle");
    }
  }
  repaint();
  if (action === "press" && sheet === "todo") document.getElementById(DONE_SHEET_ID)?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  return true;
};
