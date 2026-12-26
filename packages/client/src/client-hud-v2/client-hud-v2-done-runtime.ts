// Runs the "I'm done" lamp on the manpower orb: works out whether it is lit, and opens its sheet. Pressing it
// changes nothing in the game. It lists what can still be done now, or signs the visit off.

import { requestPersonalActivity } from "../client-activity-dashboard/client-activity-dashboard-network.js";
import { isAwaitingFreshPlayer } from "../client-player-freshness/client-player-freshness.js";
import { doneSuggestionsForState } from "../client-visit-done/client-visit-done-state.js";
import { visitResults, type DoneInput, type DoneSuggestion } from "../client-visit-done/client-visit-done.js";
import { forecastInputForState } from "../client-visit-forecast/client-visit-forecast-state.js";
import { visitForecast, type VisitForecast } from "../client-visit-forecast/client-visit-forecast.js";
import { screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { townOffersPlotBuild, visitStartedAt } from "./client-hud-v2-chronicle-runtime.js";
import { doneLampHtml, doneSuggestionsHtml, signOffHtml } from "./client-hud-v2-done.js";
import { openScreen } from "./client-hud-v2-screens.js";
import { myTowns } from "./client-hud-v2-town-runtime.js";
import { trackerNeeds, type TrackerInput } from "./client-hud-v2-tracker.js";
import "./client-hud-v2-done.css";

export const DONE_LAMP_ID = "hud-v2-done-lamp-slot";
export const DONE_SHEET_ID = "hud-v2-done";

/** The checks read every town's plots and the forecast every tile, so each is redone at most this often. */
const CHECK_MAX_AGE_MS = 5_000;
/** With the sheet closed, a town's build menu (tens of ms) is asked for less often still. */
const BUILD_CHECK_MAX_AGE_MS = 30_000;

type Sheet = "closed" | "todo" | "off";

let sheet: Sheet = "closed";
/** "I'm done anyway" was pressed: stay on the sign-off while things are still to do. */
let anyway = false;
let suggestions: { at: number; rows: DoneSuggestion[] } | undefined;
let builds: { at: number; rows: DoneSuggestion[] } | undefined;
let forecast: { at: number; value: VisitForecast } | undefined;
const written = new Map<string, string>();

export const doneSheetOpen = (): boolean => sheet !== "closed";

export const closeDoneSheet = (): void => {
  sheet = "closed";
  anyway = false;
};

/** Test-only: a fresh lamp for each case. */
export const resetDoneForTests = (): void => {
  closeDoneSheet();
  suggestions = builds = forecast = undefined;
  written.clear();
};

const stale = (cache: { at: number } | undefined, maxAge: number, nowMs: number): boolean =>
  !cache || nowMs - cache.at >= maxAge || nowMs < cache.at;

const currentSuggestions = (deps: HudV2Deps, flags: DoneInput["flags"], nowMs: number): DoneSuggestion[] => {
  if (!suggestions || stale(suggestions, CHECK_MAX_AGE_MS, nowMs)) {
    const towns = myTowns(deps, nowMs);
    const open = sheet !== "closed";
    const cheap = open ? [] : doneSuggestionsForState(deps.state, towns, flags, nowMs);
    let rows = cheap;
    if (cheap.length === 0) {
      if (!builds || open || stale(builds, BUILD_CHECK_MAX_AGE_MS, nowMs)) {
        builds = { at: nowMs, rows: doneSuggestionsForState(deps.state, towns, flags, nowMs, (town) => townOffersPlotBuild(deps, town)) };
      }
      rows = builds.rows;
    }
    suggestions = { at: nowMs, rows };
  }
  return suggestions.rows;
};

const write = (id: string, html: string): void => {
  if (written.get(id) === html) return;
  const el = document.getElementById(id);
  if (!el) return;
  const hadFocus = el.contains(document.activeElement);
  el.innerHTML = html;
  written.set(id, html);
  if (hadFocus) el.querySelector<HTMLElement>("button")?.focus();
};

const sheetHtml = (deps: HudV2Deps, rows: readonly DoneSuggestion[], nowMs: number): string => {
  const { state } = deps;
  if (sheet === "todo") return doneSuggestionsHtml(rows, state.manpower);
  if (!forecast || stale(forecast, CHECK_MAX_AGE_MS, nowMs)) {
    forecast = { at: nowMs, value: visitForecast(forecastInputForState(state, myTowns(deps, nowMs), nowMs)) };
  }
  const dash = state.activityDashboard;
  const results = !dash.loading && dash.timeline ? visitResults(dash.timeline.cards, visitStartedAt()) : undefined;
  return signOffHtml({ forecast: forecast.value, results, manpower: state.manpower });
};

/** This visit's results come from the activity timeline: ask for a fresh one without it opening the Chronicle. */
const signOff = (deps: HudV2Deps): void => {
  sheet = "off";
  forecast = undefined;
  // Unread activity opens the Chronicle on the first timeline of a login. That moment has passed.
  deps.state.activityDashboard.autoOpenedThisSession = true;
  deps.state.activityDashboard.updatesAutoOpenedThisSession = true;
  requestPersonalActivity(deps.state, deps);
};

/** Draws the lamp and its sheet. `covered`: a screen, panel or tile sheet is up, which closes ours. */
export const renderDone = (deps: HudV2Deps, flags: TrackerInput["flags"], covered: boolean, nowMs: number): void => {
  const { state } = deps;
  if (covered) closeDoneSheet();
  // Figures from before the reconnect would light the lamp on an empty empire.
  const waiting = isAwaitingFreshPlayer(state, nowMs);
  const needs = trackerNeeds({ afcReady: 0, flags, manpowerCap: state.manpowerCap });
  const rows = waiting ? [] : currentSuggestions(deps, needs, nowMs);
  if (sheet === "todo" && rows.length === 0) signOff(deps);
  else if (sheet === "off" && !anyway && rows.length > 0) sheet = "todo";
  const open = sheet !== "closed";
  write(DONE_LAMP_ID, doneLampHtml(!waiting && rows.length === 0, open, document.body.classList.contains("hud-v2-compact")));
  document.body.classList.toggle("hud-v2-done-open", open);
  const el = document.getElementById(DONE_SHEET_ID);
  if (!el) return;
  el.hidden = !open;
  if (open) write(DONE_SHEET_ID, sheetHtml(deps, rows, nowMs));
};

/** A click on the lamp or in its sheet; true when handled. A suggestion closes the sheet and is left to the HUD. */
export const doneClick = (deps: HudV2Deps, target: Element, repaint: () => void): boolean => {
  const action = target.closest<HTMLElement>("[data-hud-v2-done]")?.dataset.hudV2Done;
  if (!action) {
    if (target.closest(".hud-v2-done-row")) closeDoneSheet();
    return false;
  }
  if (action === "press" && sheet === "closed") {
    // One thing at a time over the map.
    deps.actionFlow.hideTileActionMenu();
    if (deps.state.activePanel) deps.setActivePanel(null);
    deps.renderHud();
    suggestions = undefined;
    sheet = "todo";
  } else if (action === "anyway") {
    anyway = true;
    signOff(deps);
  } else {
    closeDoneSheet();
    if (action === "ahead") {
      screen.chronicleTab = "ahead";
      openScreen(deps, "chronicle");
    }
  }
  repaint();
  if (action === "press" && doneSheetOpen()) document.getElementById(DONE_SHEET_ID)?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  return true;
};
