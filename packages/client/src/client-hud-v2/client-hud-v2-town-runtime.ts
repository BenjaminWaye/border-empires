import { townVivariaComing } from "./client-hud-v2-town-vivaria.js";
import { marchShortAfterBuild } from "../client-march-arrival/client-march-build-short.js";
import { freeSlotsOf } from "../client-tile-action-logic/client-resource-slot-reason.js";
import { townBuildTarget, townPlotTakes } from "./client-hud-v2-town-build-target.js";
import { affordablePlotBuilds, repeatablePlotBuilding } from "./client-hud-v2-town-plot-fill.js";
import { buildNoGainText } from "./client-hud-v2-town-plot-effect.js";
import { clearTownPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";
import { pushFeed } from "../client-alerts/client-alerts.js";
import { TOWN_PLOTS_TAKEN_REASON, townTileOpenPlotReason } from "../client-tile-action-logic/client-town-tile-support-gate.js";
import { RESOURCE_NETWORKS, structureRequiresTownOrSupportTile } from "@border-empires/shared";
import { townGrowthUpgradeQuote } from "../client-town-growth/client-town-growth-quote.js";
import { townNextTierBiotaShortfall } from "../client-town-biota/client-town-next-tier-biota.js";
import { townTierUpgradeNote } from "../client-town-tier-upgrade-fx/client-town-tier-upgrade-result.js";
import { townDormantRows } from "./client-hud-v2-town-dormant.js";
import { dormantResourcesForTile, structureTypeForTileAction } from "../client-tile-action-support/client-tile-action-support.js";
import { refineryStatusFor } from "../client-refineries/refinery-client-status.js";
// Runtime for the town screen: decides when a selected tile opens it (your
// town, or a tile in its support ring), renders it from the tile menu views,
// and runs town actions on the town even while a support tile is selected.

import type { Terrain } from "@border-empires/shared";
import { supportPlotAnchorTown } from "../client-town-support-plot-lookup.js";
import { townPlotsCardHtml } from "./client-hud-v2-town-plots-card.js";
import { townArmyLinkHtml, townRegimentsCardHtml } from "./client-hud-v2-town-regiments.js";
import { townFarmPlotGroups } from "./client-hud-v2-town-farm-plots-built.js";
import { townBuildPlots, townPlotCounts } from "./client-hud-v2-town-plots.js";
import { BUILD_PLACED_FLASH_MS, buildPlacedPresses, nextPlaceFlash, placeButtonState, type PlaceFlash } from "../client-queue-logic/client-build-placed-feedback.js";
import type { Tile, TileActionDef, TileMenuView } from "../client-types.js";
import { buildingActionCategory } from "../client-tile-menu-building-category/client-tile-menu-building-category.js";
import { closeUpOn, endCloseUp, TOWN_ZOOM } from "./client-hud-v2-camera.js";
import { foodFixLabel } from "../client-food-fix/client-food-fix-store.js";
import { clearScreen, focusCamera, screen, SCREEN_HOST_ID, screenCentre, setScreen, writeHtml, type HudV2Deps } from "./client-hud-v2-context.js";
import { createFlagTapTracker } from "./client-hud-v2-flag-tap.js";
import { TOWN_SCREEN_SKELETON, townScreenRegions } from "./client-hud-v2-town.js";
import { townGarrisonState } from "./client-hud-v2-town-garrison-state.js";
import { garrisonableTownPlotsFor, townPlotGarrison } from "../client-town-plot-garrison/client-town-plot-garrison.js";
import { unwatchTownBarHeight, watchTownBarHeight } from "./client-hud-v2-town-bar-height.js";
import { biotaSteps, type BiotaStep } from "./client-hud-v2-town-biota-steps.js";
import { markTownWorkSent, runTownWorkAction, townQueuePosition, townWorkLocked } from "./client-hud-v2-town-work.js";
import { pickTownFocus, selectTownFocus, selectedTownFocus, townFocusExtras } from "./client-hud-v2-town-focus-pick.js";
import { townTileAtFocus } from "../client-town-focus/client-town-focus-projection.js";
import type { TownFocus } from "@border-empires/shared";

type TownContext = { townKey: string; focusKey: string; focusView: TileMenuView };

let current: TownContext | undefined;
let placingTownBuild = false;
/** Kept so closing from places without deps (menu hidden, another screen) can still restore the camera. */
let lastDeps: HudV2Deps | undefined;

const keyOf = (t: { x: number; y: number }): string => `${t.x},${t.y}`;

/** The town this tile belongs to on the town screen, if any: your town itself, or the town whose support ring holds your tile. */
export const townForTile = (deps: Pick<HudV2Deps, "state" | "wrapX" | "wrapY">, tile: Tile | undefined): Tile | undefined => {
  const { state } = deps;
  if (!tile || tile.ownerId !== state.me) return undefined;
  if (tile.town) return tile;
  // An AFC has its own modules and upgrades panel, even inside a town ring.
  if (tile.afc) return undefined;
  return supportPlotAnchorTown(tile, {
    tiles: state.tiles,
    wrapX: deps.wrapX,
    wrapY: deps.wrapY,
    keyFor: (x, y) => `${x},${y}`,
    terrainAt: (x, y): Terrain => state.tiles.get(`${x},${y}`)?.terrain ?? "LAND",
    me: state.me
  });
};

const TOWN_LIST_TTL_MS = 2_000;
let townListCache: { at: number; towns: Tile[] } | undefined;

/** Your towns in a stable order, for the ◁ ▷ steppers. Scans all tiles, so cached briefly. */
export const myTowns = (deps: Pick<HudV2Deps, "state">, nowMs = Date.now()): Tile[] => {
  if (townListCache && nowMs - townListCache.at < TOWN_LIST_TTL_MS) return townListCache.towns;
  const out: Tile[] = [];
  for (const tile of deps.state.tiles.values()) if (tile.town && tile.ownerId === deps.state.me) out.push(tile);
  out.sort((a, b) => (a.town?.name ?? "").localeCompare(b.town?.name ?? "") || a.x - b.x || a.y - b.y);
  townListCache = { at: nowMs, towns: out };
  return out;
};

/** Drops the cached town list, so the next myTowns call rescans. */
export const forgetMyTowns = (): void => {
  townListCache = undefined;
};

/**
 * Next steps for an unruly town: the charter, your biota sites, the nearest deposit you've seen.
 * Scans every known tile, so the result is kept until the tiles, techs, town or allocation change:
 * the town screen re-renders on every view update, Place press and work action.
 */
let biotaStepsCache: { key: string; steps: BiotaStep[] } | undefined;
/** Your town still on FRONTIER: nobody has sent a garrison ("none"), or one is under way, queued or planned. */

const townBiotaSteps = (state: HudV2Deps["state"], town: Tile, townKey: string): BiotaStep[] => {
  const techId = RESOURCE_NETWORKS.LUXURY_BIOTA.tech;
  const otherTownsSlots = (state.manpowerBreakdown.biotaTowns ?? [])
    .reduce((sum, entry) => sum + (entry.tileKey === townKey ? 0 : entry.received), 0);
  const plotList = townBuildPlots(state.tiles, town, state.me, new Set([...state.developmentQueue.map((entry) => entry.tileKey), ...state.settleProgressByTile.keys(), ...state.autoSettleTargets]));
  const plots = plotList ? townPlotCounts(plotList) : undefined;
  const key = `${state.tilesRevision}|${state.tiles.size}|${state.techIds.join(",")}|${townKey}|${otherTownsSlots}|${plots ? `${plots.open}/${plots.locked}/${plots.building}/${plots.built}` : "-"}`;
  if (biotaStepsCache?.key === key) return biotaStepsCache.steps;
  const steps = biotaSteps({
    me: state.me,
    tiles: state.tiles.values(),
    techIds: state.techIds,
    techName: state.techCatalog.find((tech) => tech.id === techId)?.name,
    techs: state.techCatalog,
    otherTownsSlots,
    from: town,
    plots
  });
  biotaStepsCache = { key, steps };
  return steps;
};

/** Open plots (empty, garrisoned, nothing queued) in the town's ring; gates "Place several…". */
const townOpenPlotCount = (state: HudV2Deps["state"], town: Tile): number => {
  const busy = new Set([...state.developmentQueue.map((entry) => entry.tileKey), ...state.settleProgressByTile.keys(), ...state.autoSettleTargets]);
  const plots = townBuildPlots(state.tiles, town, state.me, busy);
  return plots ? townPlotCounts(plots).open : 0;
};

export const renderTownScreen = (deps: HudV2Deps): void => {
  if (screen.id !== "town" || !current) return;
  const town = deps.state.tiles.get(current.townKey);
  const focus = deps.state.tiles.get(current.focusKey);
  if (!town || !focus) return;
  const townView = current.townKey === current.focusKey ? current.focusView : deps.actionFlow.tileMenuViewForTile(town);
  const towns = myTowns(deps);
  const townKey = current.townKey;
  const biota = deps.state.manpowerBreakdown.biotaTowns?.find((entry) => entry.tileKey === townKey);
  const upgrade = townGrowthUpgradeQuote(deps.state.tiles, town, deps.state.me);
  const upgradeShortfall = upgrade?.available
    ? townNextTierBiotaShortfall(deps.state, town, upgrade.targetTier)
    : undefined;
  const growthShortfall = upgrade && !upgrade.available ? townNextTierBiotaShortfall(deps.state, town, upgrade.targetTier) : undefined;
  const biotaShort = (biota && biota.received < biota.needed) || upgradeShortfall?.kind === "town";
  const upgradeNote = townTierUpgradeNote(townKey, Date.now());
  const regions = townScreenRegions({
    // At its shown focus: Coin/day, growth per minute and the next-tier time move as soon as a focus is confirmed.
    town: townTileAtFocus(town),
    focus,
    townView,
    focusView: current.focusView,
    townIndex: Math.max(0, towns.findIndex((t) => keyOf(t) === current?.townKey)),
    townCount: towns.length,
    buildSelection: screen.townBuildSelection,
    category: screen.townCategory,
    focusQueuePosition: townQueuePosition(deps.state.developmentQueue, current.focusKey),
    focusWorkLocked: townWorkLocked(current.focusKey, current.focusView.work ?? []),
    autoSettle: deps.state.autoSettle,
    garrison: townGarrisonState(deps.state, town),
    plotGarrison: townPlotGarrison(garrisonableTownPlotsFor(deps.state, town), deps.state),
    dormantResourcesFor: (tile, field) => dormantResourcesForTile(deps.state, tile, field),
    dormantHere: townDormantRows(deps.state, town),
    refineryStatusOf: (tile) => refineryStatusFor(deps.state, tile),
    armyHtml: townArmyLinkHtml(deps.state, town),
    plotsHtml: townPlotsCardHtml(deps.state, town) + townRegimentsCardHtml(deps.state, town),
    farmPlots: townFarmPlotGroups(deps.state, town),
    canPlaceMany: (actionId) => {
      const type = repeatablePlotBuilding(actionId);
      return Boolean(type && townOpenPlotCount(deps.state, town) > 1 && affordablePlotBuilds(deps.state, type, 2) > 1);
    },
    marchShort: (cost) => marchShortAfterBuild(deps.state, cost, Date.now()),
    buildNoGain: (actionId) => buildNoGainText(deps.state, town, actionId),
    foodFixLabel: foodFixLabel(),
    foodShort: freeSlotsOf(deps.state.resourceSlots, "FOOD") < 0,
    vivariaComing: biotaShort ? townVivariaComing(deps.state, town) : 0,
    biota,
    ...(deps.state.me ? { me: deps.state.me, focusExtras: townFocusExtras(deps.state, towns, townKey) } : {}),
    ...(biotaShort || growthShortfall?.kind === "town" ? { biotaSteps: townBiotaSteps(deps.state, town, townKey) } : {}),
    ...(upgrade && upgradeShortfall ? { upgradeBiota: { target: upgrade.targetTier, shortfall: upgradeShortfall } } : {}),
    ...(growthShortfall ? { growthBiota: growthShortfall } : {}),
    ...(upgradeNote ? { upgradeNote } : {}),
    ...placeButtonState(placeFlash, screen.townBuildSelection, Date.now())
  });
  writeHtml("v2t-left", regions.left);
  writeHtml("v2t-build", regions.build);
  writeHtml("v2t-bar", regions.bar);
  watchTownBarHeight(document.getElementById("v2t-bar"));
};

/** A Town focus press: previews `focus` on the open town (Confirm switches). */
export const runTownFocusPick = (deps: HudV2Deps, focus: TownFocus): void => {
  if (!current) return;
  selectTownFocus(deps, current.townKey, focus);
  renderTownScreen(deps);
  // A preview (a tap, or keys 1–4 while the card is closed) must be visible; writeHtml keeps it open from here on.
  document.querySelector<HTMLDetailsElement>("#v2t-left details.v2tf")?.setAttribute("open", "");
};

/** Confirm on the open town: switches to the previewed focus, which then locks until the next refill. */
export const runTownFocusConfirm = (deps: HudV2Deps): void => {
  if (!current) return;
  const focus = selectedTownFocus(current.townKey);
  if (focus) pickTownFocus(deps, current.townKey, focus);
  renderTownScreen(deps);
};

/**
 * Runs a work card's button on the selected tile, then re-reads its view: a queue change (jump, cancel) lands
 * before any tile update. Rush and cancel-construction lock the cards until the server's update (markTownWorkSent).
 */
export const runTownWork = (deps: HudV2Deps, action: string, tileKey: string): void => {
  const work = current?.focusKey === tileKey ? current.focusView.work ?? [] : [];
  if (townWorkLocked(tileKey, work)) return;
  const ran = runTownWorkAction(deps, action, tileKey);
  if (ran && (action === "rush_buy" || action === "cancel_structure_build")) markTownWorkSent(tileKey, work);
  const focus = current ? deps.state.tiles.get(current.focusKey) : undefined;
  if (current && focus) current.focusView = deps.actionFlow.tileMenuViewForTile(focus);
  renderTownScreen(deps);
};

let mapGuardInstalled = false;

/**
 * The map hides the tile menu on any mousedown outside it (client-map-input.ts), which would close and
 * reopen the town screen (zooming out and back in) on every support-tile click. While the town screen is
 * open, a mousedown on the map stops at the canvas: its own pan/select handlers still run, and the click
 * that follows decides whether the screen stays (a tile of this town) or closes (anything else). A mousedown
 * inside the town screen stops at its host for the same reason.
 */
export const installMapGuard = (): void => {
  if (mapGuardInstalled) return;
  const canvas = document.getElementById("game");
  if (!canvas) return;
  mapGuardInstalled = true;
  canvas.addEventListener("mousedown", (event) => {
    if (screen.id === "town") event.stopPropagation();
  });
  // The same window listener fired for clicks inside the town screen itself (build list, Place, stats),
  // hiding the menu and so closing the screen before the click landed.
  document.getElementById(SCREEN_HOST_ID)?.addEventListener("mousedown", (event) => {
    if (screen.id === "town") event.stopPropagation();
  });
};

/** First tap on a flagged town tile selects the flag; a second opens the town screen (see client-hud-v2-flag-tap.ts). */
const flagTaps = createFlagTapTracker();
/** The town openTownAt is opening: its next menu view opens the town screen without the flag's second tap. */
let pickedTownKey: string | undefined;
/** The building openTownAt asked the town screen to open on (a Farm Plot from a FOOD-slot pointer). */
let pickedTownBuild: TileActionDef["id"] | undefined;

/** Dock listener: the tile bar was hidden, by a press on the map (`byMapPress`) or any other close. */
export const townOnMenuHidden = (byMapPress: number | undefined): void => {
  if (placingTownBuild) return;
  flagTaps.onHidden(byMapPress);
  if (screen.id === "town") closeTownScreen(true);
};

/** Dock listener: returns true when the town screen takes this tile. */
export const townOnMenuView = (deps: HudV2Deps, view: TileMenuView, tileKey: string, tapPress: number | undefined = undefined): boolean => {
  const tile = deps.state.tiles.get(tileKey);
  const town = townForTile(deps, tile);
  // A town picked from the Towns list or the steppers always opens, even with a muster flag on it.
  const picked = pickedTownKey === tileKey;
  const pickedBuild = picked ? pickedTownBuild : undefined;
  pickedTownKey = undefined;
  pickedTownBuild = undefined;
  const openTown = flagTaps.onView({ tileKey, flagged: Boolean(tile?.muster), inTown: Boolean(town), tapPress, townScreenOpen: screen.id === "town" }) || picked;
  if (screen.id !== null && screen.id !== "town") return false;
  if (!town) {
    // Selecting a tile outside the town: zoom back out but stay where the player is looking.
    if (screen.id === "town") closeTownScreen(true);
    return false;
  }
  if (!openTown) {
    if (screen.id === "town") closeTownScreen(true);
    return false;
  }
  if (current?.townKey !== keyOf(town)) {
    screen.townBuildSelection = undefined;
    placeFlash = undefined;
  }
  if (screen.id !== "town" || current?.focusKey !== tileKey) screen.townCategory = undefined;
  if (pickedBuild) {
    screen.townBuildSelection = pickedBuild;
    screen.townCategory = buildingActionCategory({ id: pickedBuild, label: "" });
  }
  // Close in on the town when the screen opens or moves to another town from the town itself (a tap on it,
  // the Towns list, the steppers). A tap on a support tile -- a grain plot to Garrison -- leaves the camera
  // where the player is working: the close-up there jumped to the town and glided back after every Garrison
  // (first-15 playtest 2026-11-28). Picking support tiles never moves the camera.
  const fromTownTile = picked || tileKey === keyOf(town);
  if (fromTownTile && (screen.id !== "town" || current?.townKey !== keyOf(town))) closeUpOn(deps, town.x, town.y, TOWN_ZOOM);
  lastDeps = deps;
  installMapGuard();
  current = { townKey: keyOf(town), focusKey: tileKey, focusView: view };
  if (screen.id !== "town" && deps.state.activePanel) {
    // A legacy side panel would sit under the build list; the town screen replaces it.
    deps.state.activePanel = null;
    queueMicrotask(deps.renderHud);
  }
  setScreen("town", TOWN_SCREEN_SKELETON);
  renderTownScreen(deps);
  if (pickedBuild) scrollToPickedBuild(pickedBuild);
  return true;
};

/** A link's building may sit far down the list: bring its row to the top, or the tap looks as if it did nothing. */
const scrollToPickedBuild = (build: TileActionDef["id"]): void => {
  const panel = document.getElementById("v2t-build");
  const row = panel?.querySelector<HTMLElement>(`[data-v2-build-pick="${build}"]`);
  // The list scrolls on wide screens; on phones the whole panel does (client-hud-v2-compact-screens.css).
  const list = [row?.closest<HTMLElement>("[data-v2-scroll]"), panel].find((el) => el && el.scrollHeight > el.clientHeight);
  if (row && list) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top;
};

/** The town screen's latest Place press that went through (runTileActionOn); kept after its "✓" fades for "Place another". */
let placeFlash: PlaceFlash | undefined;
let placeFlashTimer: ReturnType<typeof setTimeout> | undefined;

/** The open town screen's town and selected tile, if it is open. */
export const townScreenKeys = (): { townKey: string; focusKey: string } | undefined =>
  current && { townKey: current.townKey, focusKey: current.focusKey };

export const closeTownScreen = (keepPosition = false): void => {
  clearTownPlotPlacement();
  current = undefined;
  placeFlash = undefined;
  screen.townBuildSelection = undefined;
  if (lastDeps) endCloseUp(lastDeps, keepPosition);
  unwatchTownBarHeight();
  if (screen.id === "town") clearScreen();
};

/**
 * Runs a tile action on `targetKey` (the town) while a support tile is selected: the town's own menu is opened
 * first, so the action -- and anything it opens that reads the selection later -- targets the town. The town
 * screen then shows the town itself as the build target.
 */
export const runTileActionOn = (deps: HudV2Deps, actionId: TileActionDef["id"], targetKey: string | undefined, originKey: string | undefined): void => {
  const type = structureTypeForTileAction(actionId);
  const pressesBefore = buildPlacedPresses().count;
  const repeat = screen.id === "town" && current && type && structureRequiresTownOrSupportTile(type);
  const saved = repeat ? current : undefined;
  if (repeat && saved) {
    const town = deps.state.tiles.get(saved.townKey);
    if (town && (!targetKey || targetKey === saved.townKey)) {
      const target = townBuildTarget(deps, town, actionId);
      if (!target) {
        // Never a silent Place: say why no plot could take this building.
        pushFeed(deps.state, townTileOpenPlotReason(deps.state, town) ?? TOWN_PLOTS_TAKEN_REASON, "error", "warn");
        deps.renderHud();
        return;
      }
      targetKey = keyOf(target);
    }
  }
  const selection = screen.townBuildSelection;
  const category = screen.townCategory;
  const run = (): void => {
    const menu = deps.state.tileActionMenu;
    const target = targetKey ? deps.state.tiles.get(targetKey) : undefined;
    if (!target || targetKey === menu.currentTileKey || menu.mode !== "single") {
      deps.actionFlow.handleTileAction(actionId, targetKey, originKey);
      return;
    }
    deps.state.selected = { x: target.x, y: target.y };
    if (saved) {
      // A town plot build: aim the action at the plot without opening the plot's own menu, which built and
      // drew its whole tile menu and redrew the town screen around it -- only to reopen the town's at once.
      menu.currentTileKey = targetKey ?? "";
      deps.actionFlow.handleTileAction(actionId, targetKey, originKey);
      return;
    }
    const centre = screenCentre();
    deps.actionFlow.openSingleTileActionMenu(target, centre.x, centre.y);
    deps.actionFlow.handleTileAction(actionId, targetKey, originKey);
  };
  placingTownBuild = Boolean(repeat);
  try { run(); } finally { placingTownBuild = false; }
  if (type) {
    // This press's own confirmation: a press rejected locally clears an earlier "✓ Placed" rather than inherit it.
    const presses = buildPlacedPresses();
    const went = presses.count !== pressesBefore;
    placeFlash = nextPlaceFlash(placeFlash, { went, outcome: presses.outcome }, actionId, Date.now());
    if (placeFlashTimer) clearTimeout(placeFlashTimer);
    placeFlashTimer = went && placeFlash ? setTimeout(() => renderTownScreen(deps), BUILD_PLACED_FLASH_MS + 50) : undefined;
  }
  const town = saved && deps.state.tiles.get(saved.townKey);
  // Back to the town for the next press (which reserves another empty plot before dispatch).
  if (saved && town && reopenTown(deps, town, selection, category)) return;
  if (type) renderTownScreen(deps);
};

/**
 * Reopens the town's menu after a plot build, keeping the picked building and its tab. Reopening redraws the town
 * screen (flash included); it is drawn again only when that reset the tab (the focus was a picked plot).
 * False when the town screen did not come back.
 */
const reopenTown = (deps: HudV2Deps, town: Tile, selection: string | undefined, category: typeof screen.townCategory): boolean => {
  deps.state.selected = { x: town.x, y: town.y };
  deps.state.tileActionMenu.currentTileKey = keyOf(town);
  screen.townBuildSelection = selection;
  screen.townCategory = category;
  const centre = screenCentre();
  deps.actionFlow.openSingleTileActionMenu(town, centre.x, centre.y);
  if (screen.id !== "town") return false;
  if (screen.townBuildSelection !== selection || screen.townCategory !== category) {
    screen.townBuildSelection = selection;
    screen.townCategory = category;
    renderTownScreen(deps);
  }
  return true;
};

/**
 * Builds `actionId` on the first `limit` of `plotKeys` (the town's plots, in order) that can take it, the way
 * that many Place presses would, stopping early at the first the game refuses (queue full). Plots are checked
 * one at a time as the batch reaches them, so it stops looking once `limit` are placed. The town screen is
 * drawn once at the end; each queued build still redraws the HUD as a single press does. Returns how many went.
 */
export const runTownPlotBuilds = (deps: HudV2Deps, actionId: TileActionDef["id"], plotKeys: readonly string[], limit: number): number => {
  const saved = current;
  const town = saved && deps.state.tiles.get(saved.townKey);
  if (screen.id !== "town" || !saved || !town || limit <= 0) return 0;
  const selection = screen.townBuildSelection;
  const category = screen.townCategory;
  const menu = deps.state.tileActionMenu;
  let placed = 0;
  placingTownBuild = true;
  try {
    for (const key of plotKeys) {
      if (placed >= limit) break;
      const plot = deps.state.tiles.get(key);
      if (!plot || !townPlotTakes(deps, town, plot, actionId)) continue;
      const before = buildPlacedPresses().count;
      deps.state.selected = { x: plot.x, y: plot.y };
      menu.mode = "single";
      menu.currentTileKey = key;
      deps.actionFlow.handleTileAction(actionId, key, undefined);
      if (buildPlacedPresses().count === before) break;
      placed += 1;
    }
  } finally {
    placingTownBuild = false;
    // Even if a build threw: never leave the selection and menu aimed at a plot under an open town screen.
    const presses = buildPlacedPresses();
    placeFlash = nextPlaceFlash(placeFlash, { went: placed > 0, outcome: presses.outcome }, actionId, Date.now());
    if (placeFlashTimer) clearTimeout(placeFlashTimer);
    placeFlashTimer = placed > 0 && placeFlash ? setTimeout(() => renderTownScreen(deps), BUILD_PLACED_FLASH_MS + 50) : undefined;
    reopenTown(deps, town, selection, category);
  }
  return placed;
};

/** ◁ ▷: open the previous / next town and move the camera there. */
export const stepTown = (deps: HudV2Deps, delta: number): void => {
  const towns = myTowns(deps);
  if (towns.length < 2 || !current) return;
  const at = towns.findIndex((t) => keyOf(t) === current?.townKey);
  const listed = towns[(at + delta + towns.length) % towns.length];
  if (listed) openTownAt(deps, listed.x, listed.y);
};

/** Moves the camera to your town at (x, y) and opens its town screen, the way a press on it would; `build` opens it with that building picked. */
export const openTownAt = (deps: HudV2Deps, x: number, y: number, build?: TileActionDef["id"]): void => {
  // The cached list may predate a tile-detail reply; open the current record.
  const next = deps.state.tiles.get(keyOf({ x, y }));
  if (!next?.town || next.ownerId !== deps.state.me) return;
  pickedTownKey = keyOf(next);
  pickedTownBuild = build;
  focusCamera(deps, next.x, next.y);
  // Match a map press: even a previously full tile can have stale economy
  // fields, so bypass the ordinary full-detail/freshness shortcut on a step.
  deps.actionFlow.requestTileDetailIfNeeded(next, { force: true });
  const centre = screenCentre();
  deps.actionFlow.openSingleTileActionMenu(next, centre.x, centre.y);
};
