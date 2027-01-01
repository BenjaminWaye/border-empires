// Phones: building on a town's plots is a map step, not a list-and-Place step
// (2026-11-18 playtest: the list showed 1.5 rows under the town card, Place
// named a building scrolled out of view, and the plot was picked for you,
// out of sight). Tapping a plot building on the town screen, or its Place,
// hides the town screen; the town's open plots glow on the map (2D and
// true-3D, via client-town-plot-placement.ts), the plot Place would have
// auto-picked is chosen, a tap on another glowing plot moves it, and the bar
// at the foot builds or cancels. For a building a town holds many of, a slider
// in the bar frames more plots the further it is pulled and shows their total
// cost (client-hud-v2-town-plot-count.ts); Build N builds them all.
// Desktop keeps the list and Place (its map stays visible beside the panels),
// and opens this pick from the town screen's "Place several…" and for a building
// that gives more on some plots (building-site/), whose figures hover over each.
import { DEV_QUEUE_TOTAL_CAP, siteGroundFor, structureRequiresTownOrSupportTile } from "@border-empires/shared";
import { pushFeed } from "../client-alerts/client-alerts.js";
import { buildActionIconHtml } from "../client-build-menu-icons/client-build-menu-icons.js";
import { TOWN_PLOTS_TAKEN_REASON, TOWN_PLOTS_FULL_REASON, townTileOpenPlotReason } from "../client-tile-action-logic/client-town-tile-support-gate.js";
import { structureTypeForTileAction } from "../client-tile-action-support/client-tile-action-support.js";
import { clearTownPlotPlacement, setTownPlotPlacement, townPlotPickSelection, townPlotPlacement, type TownPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { screen, writeHtml, type HudV2Deps } from "./client-hud-v2-context.js";
import { bestCandidate, tileBuildings, townPlotCandidates, townPlotOpen, townPlotTakes } from "./client-hud-v2-town-build-target.js";
import { plainEffectFigure } from "./client-hud-v2-build-effects.js";
import { plotEffectIsWarning } from "./client-hud-v2-town-plot-effect.js";
import { plotBuildLimit, repeatablePlotBuilding } from "./client-hud-v2-town-plot-fill.js";
import { installTownPlotCountBinding, pickConfirmLabel, pickCount, pickCountHtml, pickEffectText, pickHintText, pickLimitNote, pickMaxCount } from "./client-hud-v2-town-plot-count.js";
import { foodReachOn, isFoodReachType } from "../client-food-reach/client-food-reach.js";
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

/**
 * `count`: the slider's row, already drawn (pickCountHtml); "" for a single building. `count` is how many the
 * pick builds now, for the hint and the Build label. `effect`: what they add to the town (pickEffectText).
 */
export const townPlotPickBarHtml = (pick: TownPlotPlacement, action: Pick<TileActionDef, "id" | "label" | "cost">, slider = "", count = 1, note = "", effect = ""): string => {
  const placed = pick.placed ?? 0;
  return `<div class="v2t-pick-bar">
    <div class="v2t-pick-head"><span class="v2t-pick-ico">${buildActionIconHtml(action.id) ?? ""}</span><span class="v2t-pick-text"><span class="v2t-pick-name">${esc(action.label)}</span>${action.cost ? `<span class="v2t-pick-cost">${esc(pickBarCost(action.cost))}</span>` : ""}</span></div>
    ${slider}
    ${effect ? `<div class="v2t-pick-effect${plotEffectIsWarning(effect) ? " v2t-warn" : ""}">${esc(effect)}</div>` : ""}
    <div class="v2t-pick-hint${pick.missed ? " v2t-warn" : ""}" role="status">${esc(pickHintText(pick, count, note))}</div>
    <div class="v2t-pick-acts"><button type="button" class="v2s-btn" data-v2-plot-pick="cancel">${placed > 0 ? "Done" : "Cancel"}</button><button type="button" class="v2s-btn v2s-btn-primary" data-v2-plot-pick="confirm" data-hud-v2-action="${esc(action.id)}">${pickConfirmLabel(count, placed)}</button></div>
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
    // Spending elsewhere or plots lost can lower the most the slider offers below the count picked.
    const max = pickMaxCount(deps.state, pick);
    const count = pickCount(pick, max);
    if (count !== (pick.count ?? 1)) setTownPlotPlacement({ ...pick, count });
    const slider = pickCountHtml(deps.state, { ...pick, count }, action.label.replace(/^Build /, ""), max);
    writeHtml(TOWN_PLOT_PICK_HOST_ID, townPlotPickBarHtml({ ...pick, count }, action, slider, count, pickLimitNote(deps.state, pick), pickEffectText(deps.state, pick, count)));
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

/**
 * Starts the map pick for `actionId` on the open town screen; false when this press is not a plot build it
 * takes. A phone's row or Place starts it with one plot; the town screen's "Place several…" (any screen size,
 * `many`) starts it with the slider at the most the player can build.
 */
export const startTownPlotPick = (deps: HudV2Deps, actionId: string, opts: { many?: boolean } = {}): boolean => {
  const type = structureTypeForTileAction(actionId as TileActionDef["id"]);
  if (!opts.many && !isCompact() && !(type && (siteGroundFor(type) || isFoodReachType(type))) && !plainEffectFigure(actionId as TileActionDef["id"])) return false;
  const town = openTown(deps);
  if (!town || !plotAction(deps, town, actionId)) return false;
  const plots = townPlotCandidates(deps, town, actionId as TileActionDef["id"]);
  const candidates = plots.map(keyOf);
  const best = bestCandidate(deps, town, actionId as TileActionDef["id"], plots);
  if (!best) {
    reportNoPlot(deps, town);
    return true;
  }
  screen.townBuildSelection = actionId;
  installTownPlotCountBinding(deps);
  const pick: TownPlotPlacement = { townKey: keyOf(town), actionId, candidates, chosenKey: keyOf(best),
    ...(isFoodReachType(type) ? { reaches: new Map(foodReachOn(deps.state, type, candidates).map(({ key, reached }) => [key, reached])) } : {}) };
  setTownPlotPlacement(opts.many ? { ...pick, count: pickMaxCount(deps.state, pick) } : pick, onPlotTap(deps));
  renderBar(deps);
  deps.renderHud();
  return true;
};

/**
 * Build here: re-checks the town's row in full and the chosen plot (it may have been taken since), then builds
 * through the town screen's Place path.
 */
const confirm = (deps: HudV2Deps): void => {
  const pick = townPlotPlacement();
  const town = pick && deps.state.tiles.get(pick.townKey);
  if (!pick || !town) return stop();
  const actionId = pick.actionId as TileActionDef["id"];
  const count = pickCount(pick, pickMaxCount(deps.state, pick));
  if ((pick.count ?? 1) > 1 && count !== pick.count) {
    // Spent elsewhere since the slider was set: never build fewer than the button said without a word.
    setTownPlotPlacement({ ...pick, count });
    pushFeed(deps.state, `Coin, manpower or free slots now cover ${count}; the count was lowered. Press Build again to go ahead.`, "info", "warn");
    renderBar(deps);
    return;
  }
  // The town's own row, re-read in full (coin, manpower, tech, one-per-town limits, construction gates, and the free
  // slots after queued builds): anything may have changed since the pick opened, and a refused press says why here
  // rather than queueing a build that fails when its turn comes.
  const row = tileBuildings(deps, town).find((b) => b.id === actionId);
  if (!row || row.disabled) {
    if (townTileOpenPlotReason(deps.state, town)) {
      // Every plot was taken meanwhile: close the pick, as when the chosen plot finds no other below.
      stop();
      reportNoPlot(deps, town);
      renderTownScreen(deps);
      return;
    }
    // The bar closes on a disabled row (renderBar), back to the town screen where the row shows the same reason.
    pushFeed(deps.state, row?.disabledReason ?? "This can't be built here now.", "error", "warn");
    renderBar(deps);
    return;
  }
  if (count > 1) return buildMany(deps, pick, town, count);
  // Only the chosen plot is checked; the whole ring is scanned again only when it can no longer take it.
  const chosen = deps.state.tiles.get(pick.chosenKey);
  if (!chosen || !townPlotTakes(deps, town, chosen, actionId)) {
    const plots = townPlotCandidates(deps, town, actionId);
    const fresh = plots.map(keyOf);
    const best = bestCandidate(deps, town, actionId, plots);
    if (!best) {
      stop();
      reportNoPlot(deps, town);
      renderTownScreen(deps);
      return;
    }
    setTownPlotPlacement({ ...pick, candidates: fresh, chosenKey: keyOf(best), missed: false });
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
  // single tap. The rest are re-checked cheaply (taken, lost or queued meanwhile drop out); the next Build here
  // re-checks the row in full and the framed plot.
  if (!repeatablePlotBuilding(pick.actionId)) return;
  const rest = pick.candidates.filter((key) => {
    const tile = key !== pick.chosenKey ? deps.state.tiles.get(key) : undefined;
    return Boolean(tile && townPlotOpen(deps.state, town, tile));
  });
  const ordered = [...(pick.ordered ?? []), pick.chosenKey];
  const best = bestCandidate(deps, town, actionId, rest.flatMap((key) => deps.state.tiles.get(key) ?? []), ordered);
  const next = best && keyOf(best);
  if (!next || screen.id !== "town" || townScreenKeys()?.townKey !== pick.townKey) return;
  setTownPlotPlacement({ ...pick, candidates: rest, chosenKey: next, missed: false, placed: (pick.placed ?? 0) + 1, ordered }, onPlotTap(deps));
  renderBar(deps);
};

/**
 * Build N: the framed plots, chosen one first. A framed plot taken meanwhile is skipped and the next open plot
 * takes its place (the batch re-checks each as it reaches it), so N still go up when N plots can take them.
 * Fewer than N says how many went and why the rest did not.
 */
const buildMany = (deps: HudV2Deps, pick: TownPlotPlacement, town: Tile, count: number): void => {
  const framed = townPlotPickSelection({ ...pick, count: pick.candidates.length });
  stop();
  screen.townBuildSelection = pick.actionId;
  const placed = runTownPlotBuilds(deps, pick.actionId as TileActionDef["id"], framed, count);
  if (placed < count) {
    const why = shortfallReason(deps, town, pick.actionId);
    pushFeed(deps.state, placed === 0 ? `Nothing was built: ${why}.` : `Queued ${placed} of ${count}: ${why}.`, placed === 0 ? "error" : "info", "warn");
    if (placed === 0) renderTownScreen(deps);
  }
  deps.renderHud();
};

/** Why a batch stopped short: the money, the resource slots, the build queue, or the plots. */
export const shortfallReason = (deps: HudV2Deps, town: Tile, actionId: string): string => {
  const type = repeatablePlotBuilding(actionId);
  const limit = type ? plotBuildLimit(deps.state, type, 1) : undefined;
  if (limit?.count === 0) return limit.slot ? `no free ${limit.slot} slot for more` : "not enough coin or manpower for more";
  if (deps.state.developmentQueue.length >= DEV_QUEUE_TOTAL_CAP) return "the build queue is full";
  const reason = townTileOpenPlotReason(deps.state, town) ?? TOWN_PLOTS_TAKEN_REASON;
  // Two sentences on a build row; here it ends one ("Queued 3 of 5: ...").
  return reason === TOWN_PLOTS_FULL_REASON ? "plots full, remove a building first" : reason.replace(/\.$/, "");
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
    else cancelTownPlotPick(deps);
    return true;
  }
  const many = target.closest<HTMLElement>("[data-v2-place-many]")?.dataset.v2PlaceMany;
  if (many) return startTownPlotPick(deps, many, { many: true });
  const row = target.closest<HTMLElement>("[data-v2-build-pick]")?.dataset.v2BuildPick;
  // Desktop: the row only picks the building; its Place asks where.
  if (row) return isCompact() && startTownPlotPick(deps, row);
  const place = target.closest<HTMLButtonElement>("[data-hud-v2-action]");
  const keys = townScreenKeys();
  if (!place || place.disabled || !place.closest("#v2t-build") || place.dataset.targetKey !== keys?.townKey) return false;
  return startTownPlotPick(deps, place.dataset.hudV2Action ?? "");
};
