// Phones: building on a town's plots is a map step, not a list-and-Place step
// (2026-11-18 playtest: the list showed 1.5 rows under the town card, Place
// named a building scrolled out of view, and the plot was picked for you,
// out of sight). Tapping a plot building on the town screen, or its Place,
// hides the town screen; the town's open plots glow on the map (2D and
// true-3D, via client-town-plot-placement.ts), the plot Place would have
// auto-picked is chosen, a tap on another glowing plot moves it, and the bar
// at the foot builds or cancels.
// Desktop keeps the list and Place: its map stays visible beside the panels.
import { structureRequiresTownOrSupportTile } from "@border-empires/shared";
import { pushFeed } from "../client-alerts/client-alerts.js";
import { buildActionIconHtml } from "../client-build-menu-icons/client-build-menu-icons.js";
import { TOWN_PLOTS_TAKEN_REASON, townTileOpenPlotReason } from "../client-tile-action-logic/client-town-tile-support-gate.js";
import { structureTypeForTileAction } from "../client-tile-action-support/client-tile-action-support.js";
import { clearTownPlotPlacement, setTownPlotPlacement, townPlotPlacement, type TownPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { screen, writeHtml, type HudV2Deps } from "./client-hud-v2-context.js";
import { tileBuildings, townPlotCandidates, townPlotOpen, townPlotTakes, townRingKeys } from "./client-hud-v2-town-build-target.js";
import { affordablePlotBuilds, repeatablePlotBuilding } from "./client-hud-v2-town-plot-fill.js";
import { renderTownScreen, runTileActionOn, runTownPlotBuilds, townScreenKeys } from "./client-hud-v2-town-runtime.js";
import { buildPlacedPresses } from "../client-queue-logic/client-build-placed-feedback.js";

export const TOWN_PLOT_PICK_HOST_ID = "v2t-pick";

const keyOf = (t: { x: number; y: number }): string => `${t.x},${t.y}`;
const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const isCompact = (): boolean => typeof document !== "undefined" && document.body.classList.contains("hud-v2-compact");

/** The town screen's town, when it is open on the town itself (a selected support tile already is the plot). */
const openTown = (deps: Pick<HudV2Deps, "state">): Tile | undefined => {
  const keys = townScreenKeys();
  if (screen.id !== "town" || !keys || keys.focusKey !== keys.townKey) return undefined;
  return deps.state.tiles.get(keys.townKey);
};

/** The town's buildable action `actionId` when it goes on one of the town's plots, else undefined. */
const plotAction = (deps: Pick<HudV2Deps, "state" | "actionFlow">, town: Tile, actionId: string): TileActionDef | undefined => {
  const type = structureTypeForTileAction(actionId as TileActionDef["id"]);
  if (!type || !structureRequiresTownOrSupportTile(type)) return undefined;
  return tileBuildings(deps, town).find((b) => b.id === actionId && !b.disabled);
};

/**
 * The price alone -- what it costs, how long it takes, and its upkeep: a building's cost line also carries its
 * effect ("200 manpower • 1m • covers 1 of this town's luxury biota slot, so it ... • Upkeep: 1 FOOD slot"), which
 * wrapped to four lines and pushed the bar over a third of a small phone, over the plots being picked
 * (2026-12-11 review). The town screen the player chose it on already showed the effect.
 */
export const pickBarCost = (cost: string): string => {
  const parts = cost.split("•").map((part) => part.trim()).filter(Boolean);
  const upkeep = parts.find((part) => part.startsWith("Upkeep:"));
  const price = parts.filter((part) => part !== upkeep).slice(0, 2);
  return [...price, ...(upkeep ? [upkeep] : [])].join(" • ");
};

/** `allCount`: how many "Build on all" would queue (open plots the player can pay for); offered from 2. */
export const townPlotPickBarHtml = (pick: TownPlotPlacement, action: Pick<TileActionDef, "id" | "label" | "cost">, allCount = 0): string => {
  const others = pick.candidates.length - 1;
  const placed = pick.placed ?? 0;
  // Names the plot by what the player sees (its frame), not by world coordinates.
  const where = pick.missed
    ? "Tap a glowing plot to build there"
    : others > 0 ? `Builds on the framed plot · tap another glowing plot to move it (${others} more open)` : "Builds on the framed plot, the only open one";
  const hint = placed > 0 && !pick.missed ? `✓ ${placed} queued · ${where}` : where;
  // Ten Manufactories took twenty-odd taps, one pick each (2026-12-17 playtest): one press fills every open plot.
  const all = allCount > 1
    ? `<button type="button" class="v2s-btn v2t-pick-all" data-v2-plot-pick="all">Build ${allCount} — ${allCount === pick.candidates.length ? "every open plot" : "all you can afford"}</button>`
    : "";
  return `<div class="v2t-pick-bar">
    <div class="v2t-pick-head"><span class="v2t-pick-ico">${buildActionIconHtml(action.id) ?? ""}</span><span class="v2t-pick-text"><span class="v2t-pick-name">${esc(action.label)}</span>${action.cost ? `<span class="v2t-pick-cost">${esc(pickBarCost(action.cost))}</span>` : ""}</span></div>
    <div class="v2t-pick-hint${pick.missed ? " v2t-warn" : ""}" role="status">${esc(hint)}</div>
    <div class="v2t-pick-acts"><button type="button" class="v2s-btn" data-v2-plot-pick="cancel">${placed > 0 ? "Done" : "Cancel"}</button><button type="button" class="v2s-btn v2s-btn-primary" data-v2-plot-pick="confirm" data-hud-v2-action="${esc(action.id)}">Build here</button>${all}</div>
  </div>`;
};

const stop = (): void => {
  clearTownPlotPlacement();
  writeHtml(TOWN_PLOT_PICK_HOST_ID, "");
};

/**
 * Draws the bar; when the building can no longer go up here (coin spent elsewhere, town lost, view changed)
 * the pick ends and the town screen comes back, rather than leave hidden panels, no bar and dead map taps.
 */
const renderBar = (deps: HudV2Deps): void => {
  const pick = townPlotPlacement();
  const town = pick && deps.state.tiles.get(pick.townKey);
  const action = town && plotAction(deps, town, pick.actionId);
  if (pick && action) {
    const type = repeatablePlotBuilding(pick.actionId);
    const allCount = type ? affordablePlotBuilds(deps.state, type, pick.candidates.length) : 0;
    writeHtml(TOWN_PLOT_PICK_HOST_ID, townPlotPickBarHtml(pick, action, allCount));
    return;
  }
  stop();
  renderTownScreen(deps);
  deps.renderHud();
};

/** No plot can take it: say why, as the auto-placing Place does, rather than open an empty pick. */
const reportNoPlot = (deps: HudV2Deps, town: Tile): void => {
  pushFeed(deps.state, townTileOpenPlotReason(deps.state, town) ?? TOWN_PLOTS_TAKEN_REASON, "error", "warn");
  deps.renderHud();
};

const onPlotTap = (deps: HudV2Deps) => (x: number, y: number): boolean => {
  const pick = townPlotPlacement();
  // Another screen replaced the town screen without closing it: drop the pick and let the tap select.
  if (!pick || screen.id !== "town" || townScreenKeys()?.townKey !== pick.townKey) return false;
  const key = keyOf({ x, y });
  setTownPlotPlacement(pick.candidates.includes(key) ? { ...pick, chosenKey: key, missed: false } : { ...pick, missed: true });
  renderBar(deps);
  return true;
};

/** Starts the map pick for `actionId` on the open town screen; false when this press is not a phone plot build. */
export const startTownPlotPick = (deps: HudV2Deps, actionId: string): boolean => {
  if (!isCompact()) return false;
  const town = openTown(deps);
  if (!town || !plotAction(deps, town, actionId)) return false;
  const candidates = townPlotCandidates(deps, town, actionId as TileActionDef["id"]).map(keyOf);
  const first = candidates[0];
  if (!first) {
    reportNoPlot(deps, town);
    return true;
  }
  screen.townBuildSelection = actionId;
  setTownPlotPlacement({ townKey: keyOf(town), actionId, candidates, chosenKey: first }, onPlotTap(deps));
  renderBar(deps);
  deps.renderHud();
  return true;
};

/** Build here: re-checks the plot (it may have been taken since), then builds through the town screen's Place path. */
const confirm = (deps: HudV2Deps): void => {
  const pick = townPlotPlacement();
  const town = pick && deps.state.tiles.get(pick.townKey);
  if (!pick || !town) return stop();
  const actionId = pick.actionId as TileActionDef["id"];
  // Only the chosen plot is checked; the whole ring is scanned again only when it can no longer take it.
  const chosen = deps.state.tiles.get(pick.chosenKey);
  if (!chosen || !townPlotTakes(deps, town, chosen, actionId)) {
    const fresh = townPlotCandidates(deps, town, actionId).map(keyOf);
    const next = fresh[0];
    if (!next) {
      stop();
      reportNoPlot(deps, town);
      renderTownScreen(deps);
      return;
    }
    setTownPlotPlacement({ ...pick, candidates: fresh, chosenKey: next, missed: false });
    pushFeed(deps.state, "That plot can't take it any more; picked another open plot.", "info", "warn");
    renderBar(deps);
    return;
  }
  stop();
  screen.townBuildSelection = pick.actionId;
  const before = buildPlacedPresses().count;
  runTileActionOn(deps, actionId, pick.chosenKey, undefined);
  if (buildPlacedPresses().count === before) return;
  // A building a town can hold many of: stay on the map with the next open plot framed, so the next one is a
  // single tap. The rest are re-checked cheaply (taken, lost or queued meanwhile drop out); Build here still
  // checks the framed one in full.
  if (!repeatablePlotBuilding(pick.actionId)) return;
  const rest = pick.candidates.filter((key) => {
    const tile = key !== pick.chosenKey ? deps.state.tiles.get(key) : undefined;
    return Boolean(tile && townPlotOpen(deps.state, town, tile));
  });
  const next = rest[0];
  if (!next || screen.id !== "town" || townScreenKeys()?.townKey !== pick.townKey) return;
  setTownPlotPlacement({ ...pick, candidates: rest, chosenKey: next, missed: false, placed: (pick.placed ?? 0) + 1 }, onPlotTap(deps));
  renderBar(deps);
};

/** Not enough coin or manpower for one more: say so, rather than that no plot is open. */
const reportUnaffordable = (deps: HudV2Deps, town: Tile, actionId: string): void => {
  const label = plotAction(deps, town, actionId)?.label.replace(/^Build /, "") ?? "building";
  pushFeed(deps.state, `Not enough coin or manpower for another ${label}.`, "error", "warn");
};

/** Build on all: every open plot the pick shows that the player can pay for, chosen one first, in one press. */
const buildAll = (deps: HudV2Deps): void => {
  const pick = townPlotPlacement();
  const type = pick && repeatablePlotBuilding(pick.actionId);
  if (!pick || !type) return;
  const limit = affordablePlotBuilds(deps.state, type, pick.candidates.length);
  stop();
  const keys = [pick.chosenKey, ...pick.candidates.filter((key) => key !== pick.chosenKey)];
  const placed = runTownPlotBuilds(deps, pick.actionId as TileActionDef["id"], keys, limit);
  const town = deps.state.tiles.get(pick.townKey);
  if (placed === 0 && town) {
    if (limit === 0) reportUnaffordable(deps, town, pick.actionId);
    else reportNoPlot(deps, town);
    renderTownScreen(deps);
  }
  deps.renderHud();
};

/** Place on every open plot (the town screen's button, on any screen size): the same as Build on all. */
export const placeOnAllPlots = (deps: HudV2Deps, actionId: string): void => {
  const town = openTown(deps);
  const type = repeatablePlotBuilding(actionId);
  if (!town || !type || !plotAction(deps, town, actionId)) return;
  const keys = townRingKeys(deps, town);
  const limit = affordablePlotBuilds(deps.state, type, keys.length);
  if (limit === 0) return reportUnaffordable(deps, town, actionId);
  // The batch checks each plot as it reaches it and stops once `limit` are placed.
  const placed = runTownPlotBuilds(deps, actionId as TileActionDef["id"], keys, limit);
  if (placed === 0) reportNoPlot(deps, town);
  else deps.renderHud();
};

/** Cancel (or Esc): back to the town screen, nothing built. */
export const cancelTownPlotPick = (deps: HudV2Deps): boolean => {
  if (!townPlotPlacement()) return false;
  if (screen.id !== "town") {
    // Left behind by a screen that replaced the town screen: drop it, and let Esc act on that screen.
    stop();
    return false;
  }
  stop();
  renderTownScreen(deps);
  deps.renderHud();
  return true;
};

/**
 * Town screen clicks this flow takes: the pick bar's buttons, and -- on a phone, with the town itself
 * selected -- a plot building's row or its Place, which start the pick instead of picking a plot unseen.
 */
export const townPlotPickClick = (deps: HudV2Deps, target: Element): boolean => {
  const bar = target.closest<HTMLElement>("[data-v2-plot-pick]");
  if (bar) {
    if (bar.dataset.v2PlotPick === "confirm") confirm(deps);
    else if (bar.dataset.v2PlotPick === "all") buildAll(deps);
    else cancelTownPlotPick(deps);
    return true;
  }
  const fill = target.closest<HTMLElement>("[data-v2-place-all]")?.dataset.v2PlaceAll;
  if (fill) {
    placeOnAllPlots(deps, fill);
    return true;
  }
  const row = target.closest<HTMLElement>("[data-v2-build-pick]")?.dataset.v2BuildPick;
  if (row) return startTownPlotPick(deps, row);
  const place = target.closest<HTMLButtonElement>("[data-hud-v2-action]");
  const keys = townScreenKeys();
  if (!place || place.disabled || !place.closest("#v2t-build") || place.dataset.targetKey !== keys?.townKey) return false;
  return startTownPlotPick(deps, place.dataset.hudV2Action ?? "");
};
