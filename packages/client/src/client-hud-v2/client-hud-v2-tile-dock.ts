// Bridges the legacy floating tile menu into the new HUD. With the flag on,
// every render of the floating menu also renders the bottom action bar and
// hides the floating menu itself. Build ▸ and Aether ▸ open a right-hand
// sidebar on the map, and so do the views with no bar-sized form (an AFC's
// Modules, a muster flag's Attack commitment and Combat reports, see
// client-hud-v2-tile-views.ts): the legacy menu is never shown. Screens
// (town, battle) hook in through a listener; neutral land next to yours
// expands on the click, with no bar.

import { marchShortAfterBuild } from "../client-march-arrival/client-march-build-short.js";
import { regimentHomeAt } from "@border-empires/shared";
import { chargeRegionNameAt } from "../client-house-charges/client-house-charges-found.js";
import { dormantResourcesForTile } from "../client-tile-action-support/client-tile-action-support.js";
import { flagMenuAnchor, flagRowJustMoved, flagRowTops, noteMovedFlagRows, rememberPressedFlagRow, restoreFlagMenuAnchor } from "./client-hud-v2-flag-menu-anchor.js";
import { setFarmPlotPointerState } from "./client-hud-v2-farm-plot-pointer.js";
import { refineryStatusFor } from "../client-refineries/refinery-client-status.js";
import { readyAfcUpgradeCount } from "../client-afc-upgrade-ready/client-afc-upgrade-ready.js";
import { isSeaTerrain } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { TileActionDef, TileMenuView } from "../client-types.js";
import type { BuildingCategory } from "../client-tile-menu-building-category/client-tile-menu-building-category.js";
import { openTechDetailFromTileMenu } from "../client-tile-action-support/client-tech-locked-tile-action.js";
import { actionBarHtml, barBuildings, mainBarAction, selectBarButtons, type BarPanel } from "./client-hud-v2-action-bar.js";
import { ownerStanceTagHtml } from "./client-hud-v2-stance-tag.js";
import { aetherListHtml } from "./client-hud-v2-aether-list.js";
import { ownTowerShotsLeftText } from "../client-observatory-cooldown/client-observatory-cooldown.js";
import { buildListHtml, buildPlaceHtml } from "./client-hud-v2-build-list.js";
import { autoImproveOptionForTile } from "./client-resource-improvement-action.js";
import { MAX_FACTS, tileFactsFor, wonderName } from "./client-hud-v2-tile-facts.js";
import { leadWithMusterFacts, musterFactsFor } from "./client-hud-v2-muster-facts.js";
import { syncTileProgress } from "./client-hud-v2-tile-progress-live.js";
import { guardFacts } from "../client-regiments/client-regiments-guard.js";
import { regimentBuildPlace } from "../client-regiments/client-regiments-build-action.js";
import { flagRosterHtml } from "../client-regiments/client-regiments-roster.js";
import { serverClock } from "../client-server-clock/client-server-clock.js";
import { keepsFlagMenuOpen } from "../client-muster-tile-actions.js";
import { townRegimentsCardHtml, townRegimentsClick } from "./client-hud-v2-town-regiments.js";
import { isTileViewPanel, keepTileView, TILE_VIEW_TITLE, tileViewPanelHtml, wireTileView } from "./client-hud-v2-tile-views.js";

export type TileDockDeps = {
  tileActionMenuEl: HTMLElement;
  handleTileAction: (actionId: TileActionDef["id"], targetKeyOverride?: string, originKeyOverride?: string) => void;
  hideTileActionMenu: () => void;
  renderHud: () => void;
  /** Saves a muster flag's Attack commitment; without it the sidebar's Save does nothing. */
  sendGameMessage?: (payload: unknown) => boolean;
};

export type DockListener = {
  /**
   * Return true when a screen took over this tile (the bar then stays hidden). `tapPress` is set only for the
   * first render after a tap on the map (not a drag): the number of the map press that tap ended, so a screen
   * can tell a repeat tap from a re-render.
   */
  onMenuView: (view: TileMenuView, tileKey: string, tapPress: number | undefined) => boolean;
  /** The menu was hidden; `byMapPress` is the map press that hid it, undefined for any other close (✕, Esc, HUD). */
  onMenuHidden: (byMapPress: number | undefined) => void;
  onBarAction: (actionId: TileActionDef["id"], view: TileMenuView, tileKey: string) => void;
};

type DockState = {
  deps: TileDockDeps;
  state: ClientState;
  rerender: () => void;
  lastHtml: string;
  /** Last sidebar HTML written; ticks repaint, and a rewrite would drop a half-done click and the list's scroll. */
  lastSideHtml: string;
  lastView: TileMenuView | undefined;
  lastKey: string;
  /** Open sidebar (Build, Aether) or Details list for the current tile; reset on a new tile. */
  panel: BarPanel | undefined;
  buildSelection: string | undefined;
  buildCategory: BuildingCategory | undefined;
  /** `seq` of the last AFC arm tap honoured, so each new arm tap reopens Modules once. */
  lastArmSeq: number | undefined;
};

let dock: DockState | undefined;
let listener: DockListener | undefined;
const MAP_CLICK_WINDOW_MS = 800;
/** Last tap (pointer-up without a pan) on the map, and the last one a menu render already used. */
let lastMapTapAt = 0;
let consumedMapTapAt = 0;
/** Counts presses on the map; the press in progress (if any), and the one the last tap ended. */
let mapPressSeq = 0;
let mapPointerDown: { x: number; y: number; press: number } | undefined;
let lastTapPress = 0;
const TAP_SLOP_PX = 8;

const BAR_ID = "hud-v2-tile";
const BUILD_ID = "hud-v2-build";
const OWNERSHIP_HELP = "details.tile-ownership-help";
const BUILDING_BODY_CLASS = "hud-v2-building";
const DOCKED = "hud-v2-docked";

let trackedGame: HTMLElement | undefined;
let pressReleaseWatched = false;

/**
 * Watches pointer-ups on the map so a menu render can tell a tap from a re-render. Installed with the dock
 * listener at start-up: installing it with the dock itself (on the first menu render) missed the very tap
 * that opened that first menu.
 */
const trackMapTaps = (): void => {
  const game = document.getElementById("game");
  if (!game || game === trackedGame) return;
  trackedGame = game;
  game.addEventListener("pointerdown", (event) => {
    mapPressSeq += 1;
    mapPointerDown = { x: event.clientX, y: event.clientY, press: mapPressSeq };
  }, true);
  game.addEventListener("pointerup", (event) => {
    const now = Date.now();
    const down = mapPointerDown;
    mapPointerDown = undefined;
    if (down && Math.abs(event.clientX - down.x) <= TAP_SLOP_PX && Math.abs(event.clientY - down.y) <= TAP_SLOP_PX) {
      lastMapTapAt = now;
      lastTapPress = down.press;
    }
  }, true);
  if (pressReleaseWatched) return;
  pressReleaseWatched = true;
  // A press released off the map ends without a map pointer-up; it must not look like a press still in progress.
  const release = (): void => { mapPointerDown = undefined; };
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
};

/**
 * The open panel once a bar action has run: closed, except the Flag panel after Train Regiment, Call or Grow Flag,
 * which are pressed several times in a row (owner 2026-12-23: Train Regiment "closes the flag").
 */
export const panelAfterBarAction = (panel: BarPanel | undefined, actionId: string): BarPanel | undefined =>
  panel === "flag" && keepsFlagMenuOpen(actionId) ? panel : undefined;

/** Opens a list (Aether, Build) on the tile the bar shows now. */
export const showDockPanel = (panel: BarPanel): void => {
  if (!dock) return;
  dock.panel = panel;
  paintBar();
};

export const setDockListener = (next: DockListener): void => {
  listener = next;
  trackMapTaps();
};

const barEl = (): HTMLElement | null => document.getElementById(BAR_ID);

const hideSidebar = (): void => {
  const side = document.getElementById(BUILD_ID);
  if (side) side.hidden = true;
  document.body.classList.remove(BUILDING_BODY_CLASS);
  if (dock) dock.lastSideHtml = "";
};

const hideBar = (): void => {
  hideSidebar();
  const bar = barEl();
  if (!bar) return;
  bar.hidden = true;
  if (dock) {
    dock.lastHtml = "";
    dock.panel = undefined;
  }
};

const shotsLeftAt = (state: ClientState, tileKey: string): string | undefined => {
  const tile = state.tiles.get(tileKey);
  return tile ? ownTowerShotsLeftText(state, tile, Date.now()) : undefined;
};

/** Writes the bar (and the sidebar while Build, Aether or a tile view is open) for the current view. */
const paintBar = (): void => {
  const bar = barEl();
  if (!dock || !bar || !dock.lastView) return;
  const view = dock.lastView;
  // Aether ▸ disappears from the bar when the tile loses its abilities; its sidebar goes with it.
  if (dock.panel === "aether" && view.crystal.length === 0) dock.panel = undefined;
  // Likewise the status explainer, so a later status with help on this tile doesn't pop open untapped.
  if (dock.panel === "status" && !(view.statusText && view.statusHelpText)) dock.panel = undefined;
  // A tile view whose tab the tile no longer has (the flag was cleared) closes too.
  if (isTileViewPanel(dock.panel) && !view.tabs.includes(dock.panel)) dock.panel = undefined;
  if (dock.panel === "flag" && !view.actions.some((a) => a.flagMenu)) dock.panel = undefined;
  const tile = dock.state.tiles.get(dock.state.tileActionMenu.currentTileKey);
  const state = dock.state;
  // Your muster flag's size leads: it is why you tapped the flag.
  const facts = leadWithMusterFacts(musterFactsFor(tile, state), tileFactsFor(tile, view, state.me, Date.now(), (t, field) => dormantResourcesForTile(state, t, field), (t) => refineryStatusFor(state, t)), MAX_FACTS).concat(tile ? guardFacts(tile, state) : []);
  // A wonder's tile only knows its terrain ("Sand"); name the wonder instead.
  const wonder = wonderName(tile);
  // So does open ground in the desert or tundra a kept charge names; a town, dock or resource there keeps its own name.
  const place = wonder ?? (tile && !tile.town && !tile.dockId && !tile.resource && !tile.waystation ? chargeRegionNameAt(state, `${tile.x},${tile.y}`) : undefined);
  // Tagged wherever the panel names a foreign owner (any non-sea tile); your own tiles have no stance.
  const stanceTag = tile && !isSeaTerrain(tile.terrain) ? ownerStanceTagHtml(tile.ownerId, dock.state, Date.now()) : "";
  const rosterHtml = dock.panel === "flag" && tile?.muster?.ownerId === state.me ? flagRosterHtml({ ...tile.muster, x: tile.x, y: tile.y }, Date.now() + serverClock.offsetMs(), state.manpower) : "";
  const html = actionBarHtml(place && tile ? { ...view, title: `${place} (${tile.x}, ${tile.y})` } : view, dock.panel, facts, stanceTag, rosterHtml);
  if (html !== dock.lastHtml) {
    // The ownership explainer ("Your frontier") is a <details>: keep it open across repaints of the same tile.
    const key = dock.state.tileActionMenu.currentTileKey;
    const helpOpen = bar.dataset.tileKey === key && Boolean(bar.querySelector<HTMLDetailsElement>(OWNERSHIP_HELP)?.open);
    const menuAnchor = bar.dataset.tileKey === key ? flagMenuAnchor(bar) : undefined;
    const rowTops = menuAnchor ? flagRowTops(bar) : undefined;
    if (!syncTileProgress(bar, dock.lastHtml, html)) {
      const before = barActionIds(bar);
      bar.innerHTML = html;
      if (before !== barActionIds(bar)) barButtonsMovedAt = performance.now();
    }
    restoreFlagMenuAnchor(bar, menuAnchor);
    if (rowTops) noteMovedFlagRows(bar, rowTops, performance.now());
    bar.dataset.tileKey = key;
    if (helpOpen) bar.querySelector<HTMLDetailsElement>(OWNERSHIP_HELP)?.setAttribute("open", "");
    dock.lastHtml = html;
  }
  bar.hidden = false;
  const side = document.getElementById(BUILD_ID);
  if (!side) return;
  const sidePanel = dock.panel;
  if (sidePanel !== "build" && sidePanel !== "aether" && !isTileViewPanel(sidePanel)) {
    hideSidebar();
    return;
  }
  const key = dock.state.tileActionMenu.currentTileKey;
  const [x, y] = key.split(",");
  const focusLabel = `(${x}, ${y})`;
  side.setAttribute("aria-label", sidePanel === "aether" ? "Aether" : sidePanel === "build" ? "Build" : TILE_VIEW_TITLE[sidePanel]);
  const sideHtml = sidePanel === "aether" ? aetherListHtml({ abilities: view.crystal, focusLabel, shots: shotsLeftAt(dock.state, key) })
    : sidePanel === "build" ? buildSideHtml(view, key, focusLabel)
    : tileViewPanelHtml(sidePanel, view, focusLabel, afcRegimentsHtml(sidePanel, key));
  if (sideHtml !== dock.lastSideHtml) {
    // A repaint of the same tile's view keeps an unsaved commitment, opened reports and the socket picker.
    const sameView = isTileViewPanel(sidePanel) && side.dataset.tileKey === key && side.dataset.view === sidePanel && dock.lastSideHtml !== "";
    const keep = sameView ? keepTileView(side) : undefined;
    side.innerHTML = sideHtml;
    side.dataset.tileKey = key;
    side.dataset.view = sidePanel;
    dock.lastSideHtml = sideHtml;
    if (isTileViewPanel(sidePanel)) {
      const { deps, state } = dock;
      wireTileView(side, sidePanel, view, { state, sendGameMessage: deps.sendGameMessage ?? (() => false), renderHud: deps.renderHud }, keep);
    }
  }
  side.hidden = false;
  document.body.classList.add(BUILDING_BODY_CLASS);
};

/** An AFC's Regiments card under its Modules (empty for any other tile or panel). */
const afcRegimentsHtml = (panel: string, key: string): string => {
  const tile = dock?.state.tiles.get(key);
  return panel === "modules" && dock && tile?.afc ? townRegimentsCardHtml(dock.state, tile) : "";
};

const buildSideHtml = (view: TileMenuView, key: string, focusLabel: string): string => {
  const buildings = barBuildings(view, mainBarAction(selectBarButtons(view)));
  const place = { buildings, selection: dock?.buildSelection, targetKey: key, placeLabel: "Place", autoImprove: autoImproveOptionForTile(dock?.state.autoSettle, dock?.state.tiles.get(key)), marchShort: (cost: string | undefined) => (dock ? marchShortAfterBuild(dock.state, cost, Date.now()) : "") };
  return buildListHtml({
    ...place,
    focusLabel,
    focusHighlighted: true,
    category: dock?.buildCategory,
    emptyText: "Nothing to build here",
    closePanel: "build"
  }) + `<div class="hud-v2-build-place">${buildPlaceHtml(place)}</div>` + fortRegimentsHtml(key);
};

/** A fort's Regiments card under its Build list: forts hold regiments too (owner 2026-12-27). */
const fortRegimentsHtml = (key: string): string => {
  const tile = dock?.state.tiles.get(key);
  return dock && tile && regimentHomeAt(tile, dock.state.me)?.kind === "fort" ? townRegimentsCardHtml(dock.state, tile) : "";
};

/** A tap this soon after the bar's buttons changed was aimed at what stood there before. */
export const MOVED_BUTTON_GRACE_MS = 800;
let barButtonsMovedAt = -Infinity;
const barActionIds = (bar: HTMLElement): string =>
  Array.from(bar.querySelectorAll<HTMLElement>("[data-hud-v2-action]"), (button) => button.dataset.hudV2Action).join(",");

const onBarClick = (event: MouseEvent): void => {
  if (!dock) return;
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const { deps, state } = dock;
  if (flagRowJustMoved(target, performance.now(), MOVED_BUTTON_GRACE_MS)) return;
  rememberPressedFlagRow(event.currentTarget as HTMLElement, target);
  const structure = target.closest<HTMLButtonElement>("button[data-structure-info]");
  if (structure?.dataset.structureInfo) {
    state.structureInfoKey = structure.dataset.structureInfo;
    state.crystalAbilityInfoKey = "";
    deps.renderHud();
    return;
  }
  const tech = target.closest<HTMLButtonElement>("button[data-view-tech]");
  if (tech?.dataset.viewTech) {
    openTechDetailFromTileMenu(state, tech.dataset.viewTech);
    deps.hideTileActionMenu();
    deps.renderHud();
    return;
  }
  const progress = target.closest<HTMLButtonElement>("[data-v2-progress-action]");
  if (progress) {
    // Bind the hidden Progress tab before forwarding; the menu may still be on Actions.
    state.tileActionMenu.activeTab = "progress";
    state.tileActionMenu.renderSignature = "";
    dock.rerender();
    // Reuse the bound controller for queue, garrison, capture and rush actions.
    const original = Array.from(deps.tileActionMenuEl.querySelectorAll<HTMLButtonElement>("[data-progress-action]"))
      .find((button) => button.dataset.progressAction === progress.dataset.v2ProgressAction);
    if (original && !original.disabled) original.click();
    return;
  }
  const action = target.closest<HTMLButtonElement>("[data-hud-v2-action]");
  if (action && !action.disabled) {
    const id = action.dataset.hudV2Action as TileActionDef["id"];
    // Build ▸ Military ▸ Regiment: a message, not a tile action (client-regiments-build-action.ts).
    if (deps.sendGameMessage && regimentBuildPlace(deps.sendGameMessage, id, action.dataset.targetKey)) return;
    // The automatic garrison finished under a tap on Garrison, and Abandon had moved there (fast playtest run 3, pt-oldphone).
    if (id === "abandon_territory" && performance.now() - barButtonsMovedAt < MOVED_BUTTON_GRACE_MS) return;
    if (dock.lastView) listener?.onBarAction(id, dock.lastView, state.tileActionMenu.currentTileKey);
    dock.panel = panelAfterBarAction(dock.panel, id);
    deps.handleTileAction(id, action.dataset.targetKey, action.dataset.originKey);
    paintBar();
    return;
  }
  // An AFC's module choices (the Modules view) are the legacy menu's own action buttons.
  const moduleAction = target.closest<HTMLButtonElement>(".afc-slot-picker button[data-action]");
  if (moduleAction && !moduleAction.disabled && moduleAction.dataset.action) {
    deps.handleTileAction(moduleAction.dataset.action as TileActionDef["id"], moduleAction.dataset.targetKey, moduleAction.dataset.originKey);
    return;
  }
  // A Regiments card (an AFC's under its Modules, a fort's under its Build list): Send.
  if (deps.sendGameMessage && townRegimentsClick({ sendGameMessage: deps.sendGameMessage }, target)) return;
  // The sheet's own ✕: phones have no Esc, and on a phone the sheet fills the screen, so there is no outside to tap.
  if (target.closest("[data-hud-v2-panel-close]")) {
    dock.panel = undefined;
    paintBar();
    return;
  }
  const panel = target.closest<HTMLElement>("[data-hud-v2-panel]");
  if (panel) {
    const next = panel.dataset.hudV2Panel as BarPanel;
    dock.panel = dock.panel === next ? undefined : next;
    paintBar();
    return;
  }
  const pick = target.closest<HTMLElement>("[data-v2-build-pick]");
  if (pick) {
    dock.buildSelection = pick.dataset.v2BuildPick;
    paintBar();
    return;
  }
  const category = target.closest<HTMLElement>("[data-v2-build-category]");
  if (category) {
    dock.buildCategory = category.dataset.v2BuildCategory as BuildingCategory;
    dock.buildSelection = undefined;
    paintBar();
    return;
  }
  if (target.closest("[data-hud-v2-close]")) {
    deps.hideTileActionMenu();
    return;
  }
  const owner = target.closest<HTMLElement>("[data-player-name-id]");
  if (owner?.dataset.playerNameId) {
    state.activePlayerProfileId = owner.dataset.playerNameId;
    deps.renderHud();
  }
};

/** The floating menu hides by setting display:none; follow it so the bar never outlives its tile. */
const watchMenuVisibility = (menuEl: HTMLElement): void => {
  new MutationObserver(() => {
    if (menuEl.style.display !== "none") return;
    hideBar();
    if (dock) dock.lastKey = "";
    listener?.onMenuHidden(mapPointerDown?.press);
  }).observe(menuEl, { attributes: true, attributeFilter: ["style"] });
};

// No claim fires from here: a map tap only selects, and Expand To spends on its own button or a
// confirming second tap (select first, then confirm: client-tile-interaction.ts).

/** Called at the end of every floating-menu render. */
export const dockTileActionMenuForHudV2 = (state: ClientState, view: TileMenuView, deps: TileDockDeps, rerender: () => void): void => {
  // FOOD-slot rows in this menu, its Build sidebar and the town screen read the pointer's state as they draw.
  setFarmPlotPointerState(state);
  const menuEl = deps.tileActionMenuEl;
  const bar = barEl();
  if (!bar) return;
  if (!dock) {
    // The map closes the tile menu on any mousedown outside it (client-map-input.ts); the bar and the
    // Build / Aether sidebar are part of that menu.
    for (const el of [bar, document.getElementById(BUILD_ID)]) {
      el?.addEventListener("click", onBarClick);
      el?.addEventListener("mousedown", (event) => event.stopPropagation());
    }
    watchMenuVisibility(menuEl);
    // Tells a real map tap from other menu opens (feed/alert "Center", tips, town stepping) for onMenuView.
    trackMapTaps();
    dock = { deps, state, rerender, lastHtml: "", lastSideHtml: "", lastView: undefined, lastKey: "", panel: undefined, buildSelection: undefined, buildCategory: undefined, lastArmSeq: undefined };
  }
  dock.deps = deps;
  dock.state = state;
  dock.rerender = rerender;
  const selectedTile = state.tiles.get(state.tileActionMenu.currentTileKey);
  dock.lastView = state.tileActionMenu.mode === "single" && selectedTile?.ownerId === state.me && selectedTile.afc?.ownerId === state.me
    ? { ...view, afcUpgradesReady: readyAfcUpgradeCount(state) } : view;
  const key = state.tileActionMenu.mode === "single" ? state.tileActionMenu.currentTileKey : "";
  const fresh = key !== dock.lastKey;
  dock.lastKey = key;
  if (fresh) {
    dock.panel = undefined;
    dock.buildSelection = undefined;
    dock.buildCategory = undefined;
    // Selecting your own flag opens its menu (Attack, Orders, Disband) straight away: it is why you tapped it
    // (playtest 2026-12-09). Decided on the selection only, against the view the bar paints (an own AFC's
    // ready upgrades keep gold), so a repaint never swaps an open panel for it or reopens it once closed.
    if (key && selectBarButtons(dock.lastView).some((b) => b.kind === "panel" && b.panel === "flag" && b.primary)) dock.panel = "flag";
  }
  // A tap on an own AFC's arm tile opens straight onto Modules, spotlighting that arm's module.
  const arm = state.tileActionMenu.afcArmFocus;
  if (arm && arm.seq !== dock.lastArmSeq && view.tabs.includes("modules")) {
    dock.panel = "modules";
    dock.lastArmSeq = arm.seq;
  }
  menuEl.classList.add(DOCKED);
  const tap = lastMapTapAt !== consumedMapTapAt && Date.now() - lastMapTapAt < MAP_CLICK_WINDOW_MS;
  if (tap) consumedMapTapAt = lastMapTapAt;
  if (key && listener?.onMenuView(view, key, tap ? lastTapPress : undefined)) {
    hideBar();
    return;
  }
  paintBar();
};
