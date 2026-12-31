// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { queueDevelopmentAction } from "../client-development-queue/client-development-queue.js";
import { announceBuildPlaced } from "../client-queue-logic/client-build-placed-feedback.js";
import { refineryPickerHighlight } from "../client-refineries/refinery-picker-highlight.js";
import { createInitialState } from "../client-state/client-state.js";
import { handleTownPlotPlacementTap, TOWN_PLOT_PICK_BODY_CLASS, townPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";
import type { Tile, TileActionDef, TileMenuView } from "../client-types.js";
import { screen, SCREEN_HOST_ID, setScreen, type HudV2Deps } from "./client-hud-v2-context.js";
import { screenClick, screenEscape } from "./client-hud-v2-screens.js";
import { closeTownScreen, townOnMenuHidden, townOnMenuView } from "./client-hud-v2-town-runtime.js";
import { pickBarCost, townPlotPickBarHtml } from "./client-hud-v2-town-plot-pick.js";

const view: TileMenuView = { title: "Alder", subtitle: "", tabs: ["overview"], overviewLines: [], actions: [], buildings: [], crystal: [] };
const hub: Tile = {
  x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", detailLevel: "full",
  town: {
    name: "Alder", type: "FARMING", terrainProfile: "GRASS", coastal: false, populationTier: "TOWN",
    population: 25000, maxPopulation: 100000, populationGrowthPerMinute: 10,
    baseGoldPerMinute: 0, goldPerMinute: 0, cap: 0, supportCurrent: 0, supportMax: 8, isFed: true,
    connectedTownCount: 0, connectedTownBonus: 0, hasManufactory: false, manufactoryActive: false,
    hasIncubationEngine: false, incubationEngineActive: false
  }
};
const plot = (x: number, y: number): Tile => ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });

const setup = (compact: boolean) => {
  document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
  document.body.classList.toggle("hud-v2-compact", compact);
  const state = createInitialState();
  state.me = "me";
  // A Manufactory needs a free FOOD slot; Build here refuses one no slot is left for.
  state.resourceSlots = { supply: { FOOD: 10, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, demand: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } } as typeof state.resourceSlots;
  for (const tile of [hub, plot(6, 5), plot(6, 6), plot(4, 5)]) state.tiles.set(`${tile.x},${tile.y}`, tile);
  const manufactory: TileActionDef = { id: "build_manufactory", label: "Build Manufactory", cost: "300 coin" };
  const buildView: TileMenuView = { ...view, buildings: [manufactory] };
  const sent: string[] = [];
  const deps: HudV2Deps = {
    state, renderHud: vi.fn(), requestViewRefresh: vi.fn(), wrapX: (x) => x, wrapY: (y) => y,
    setActivePanel: vi.fn(), sendGameMessage: () => true, ownerColor: () => "#888",
    actionFlow: {
      chooseTech: vi.fn(), cancelOngoingCapture: vi.fn(), hideTileActionMenu: vi.fn(), requestTileDetailIfNeeded: vi.fn(),
      tileMenuViewForTile: () => buildView,
      openSingleTileActionMenu: (tile) => {
        state.tileActionMenu.mode = "single";
        state.tileActionMenu.visible = true;
        state.tileActionMenu.currentTileKey = `${tile.x},${tile.y}`;
        townOnMenuView(deps, buildView, state.tileActionMenu.currentTileKey);
      },
      handleTileAction: () => {
        const key = state.tileActionMenu.currentTileKey;
        const tile = state.tiles.get(key)!;
        if (queueDevelopmentAction(state, { kind: "BUILD", tileKey: key, x: tile.x, y: tile.y,
          label: "Manufactory", optimisticKind: "MANUFACTORY", payload: { type: "BUILD_STRUCTURE", x: tile.x, y: tile.y, structureType: "MANUFACTORY" } },
          { renderHud: vi.fn(), pushFeed: vi.fn() })) {
          sent.push(key);
          // As the real build path does (client-generic-build-action.ts): a queued Place counts as a press.
          announceBuildPlaced({ pushFeed: vi.fn() }, "BUILD_STRUCTURE", "Manufactory", "queued", {});
        }
        state.tileActionMenu.visible = false;
        townOnMenuHidden(undefined);
      }
    }
  };
  deps.actionFlow.openSingleTileActionMenu(hub, 0, 0);
  const click = (selector: string) => screenClick(deps, document.querySelector<HTMLElement>(selector)!);
  return { deps, state, sent, click, manufactory };
};

const ROW = '[data-v2-build-pick="build_manufactory"]';
const picking = (): boolean => document.body.classList.contains(TOWN_PLOT_PICK_BODY_CLASS);

describe("phone town plot pick", () => {
  afterEach(() => {
    closeTownScreen();
    document.body.className = "";
    document.body.innerHTML = "";
  });

  it("moves building onto the map: the row starts a pick, a tap moves it, Build here builds there", () => {
    const { sent, click } = setup(true);
    click(ROW);
    expect(sent).toEqual([]);
    expect(picking()).toBe(true);
    const first = townPlotPlacement();
    expect(first?.candidates).toHaveLength(3);
    expect(document.getElementById("v2t-pick")?.textContent).toContain("Build Manufactory");
    // Every open plot glows; the chosen one stands out (drawn by both renderers from this slot).
    expect(refineryPickerHighlight()?.get(first!.chosenKey)).toBe("site");
    expect([...refineryPickerHighlight()!.values()].filter((tone) => tone === "eligible")).toHaveLength(2);

    expect(handleTownPlotPlacementTap(6, 6)).toBe(true);
    expect(townPlotPlacement()?.chosenKey).toBe("6,6");
    expect(document.getElementById("v2t-pick")?.textContent).toContain("Builds on the framed plot");
    // A tap off the plots keeps the choice and says where to tap; it never selects the tile behind.
    expect(handleTownPlotPlacementTap(9, 9)).toBe(true);
    expect(townPlotPlacement()?.chosenKey).toBe("6,6");
    expect(document.querySelector("#v2t-pick .v2t-warn")?.textContent).toContain("Tap a glowing plot");

    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toEqual(["6,6"]);
    // The pick stays on the map with the next open plot framed: the next one is a single tap.
    expect(townPlotPlacement()?.candidates).not.toContain("6,6");
    expect(townPlotPlacement()?.placed).toBe(1);
    expect(document.getElementById("v2t-pick")?.textContent).toContain("✓ 1 queued");
    click('[data-v2-plot-pick="cancel"]');
    expect(townPlotPlacement()).toBeUndefined();
    expect(picking()).toBe(false);
    expect(refineryPickerHighlight()).toBeUndefined();
    expect(screen.id).toBe("town");
    expect(screen.townBuildSelection).toBe("build_manufactory");

    // "Place another" opens the next pick, without the plot just taken.
    click('#v2t-build [data-hud-v2-action="build_manufactory"]');
    expect(sent).toEqual(["6,6"]);
    expect(townPlotPlacement()?.candidates).not.toContain("6,6");
  });

  // Regression (2026-12-11 playtest): pressing a building lagged before the pick showed, because finding the
  // open plots built the whole tile menu view (overview text scanning every tile, progress cards, a tile detail
  // request) for every plot in the ring, just to read its Buildings tab.
  it("finds the open plots without building a tile menu view for each", () => {
    const { deps, click, manufactory } = setup(true);
    const viewed: string[] = [];
    const fullView = deps.actionFlow.tileMenuViewForTile;
    deps.actionFlow.tileMenuViewForTile = (tile) => { viewed.push(`${tile.x},${tile.y}`); return fullView(tile); };
    deps.actionFlow.menuActionsForSingleTile = () => [manufactory];
    deps.actionFlow.splitTileActionsIntoTabs = (actions) => ({ actions: [], buildings: actions, crystal: [] });
    click(ROW);
    expect(townPlotPlacement()?.candidates).toHaveLength(3);
    expect(viewed.filter((key) => key !== "5,5")).toEqual([]);
    // Moving the choice re-checks only the town's building, still without a view per plot.
    expect(handleTownPlotPlacementTap(6, 6)).toBe(true);
    expect(viewed.filter((key) => key !== "5,5")).toEqual([]);
  });

  // Review of #3266: the fast path refused the town when any queued order on it was a build, where its menu
  // (queuedBuildProgressForTile) looks only at the first -- a settle queued ahead of a build kept the menu's
  // Buildings tab but silently stopped the pick from starting.
  it("gates a queued build on the town as its menu does: by the first queued order only", () => {
    const { deps, state, click, manufactory } = setup(true);
    deps.actionFlow.menuActionsForSingleTile = () => [manufactory];
    deps.actionFlow.splitTileActionsIntoTabs = (actions) => ({ actions: [], buildings: actions, crystal: [] });
    const payload = { type: "BUILD_STRUCTURE" as const, x: 5, y: 5, structureType: "MANUFACTORY" as const };
    state.developmentQueue.push({ kind: "SETTLE", x: 5, y: 5, tileKey: "5,5", label: "Settle" },
      { kind: "BUILD", x: 5, y: 5, tileKey: "5,5", label: "Manufactory", optimisticKind: "MANUFACTORY", payload });
    click(ROW);
    expect(townPlotPlacement()?.candidates).toHaveLength(3);
  });

  // Regression (2026-12-11 review): the bar showed the building's whole cost line -- effect and upkeep
  // included -- which wrapped to four lines and covered a third of a small phone, and named the chosen plot
  // by world coordinates ("Plot (565, 298)") that match nothing on screen.
  it("keeps the bar to the price and points at the framed plot, not coordinates", () => {
    const pick = { townKey: "5,5", actionId: "build_vivarium", candidates: ["565,298", "6,5"], chosenKey: "565,298" };
    const html = townPlotPickBarHtml(pick, { id: "build_vivarium", label: "Build Vivarium",
      cost: "200 manpower • 1m • covers 1 of this town's luxury biota slot, so it needs one less from biota sites • Upkeep: 1 FOOD slot" });
    document.body.innerHTML = html;
    expect(document.querySelector(".v2t-pick-cost")?.textContent).toBe("200 manpower • 1m • Upkeep: 1 FOOD slot");
    // A free building (empty price) leaves no stray bullet.
    expect(pickBarCost(" • 1m • Upkeep: 1 FOOD slot")).toBe("1m • Upkeep: 1 FOOD slot");
    const hint = document.querySelector(".v2t-pick-hint")?.textContent ?? "";
    expect(hint).not.toContain("565");
    expect(hint).toContain("framed plot");
  });

  it("cancels back to the town screen with nothing built, by Cancel or Esc", () => {
    const { deps, sent, click } = setup(true);
    click(ROW);
    click('[data-v2-plot-pick="cancel"]');
    expect(townPlotPlacement()).toBeUndefined();
    expect(picking()).toBe(false);
    expect(screen.id).toBe("town");
    click(ROW);
    expect(screenEscape(deps)).toBe(true);
    expect(townPlotPlacement()).toBeUndefined();
    expect(screen.id).toBe("town");
    expect(sent).toEqual([]);
  });

  it("ends the pick when the town screen closes, so map taps select again", () => {
    const { click } = setup(true);
    click(ROW);
    closeTownScreen();
    expect(townPlotPlacement()).toBeUndefined();
    expect(handleTownPlotPlacementTap(6, 6)).toBe(false);
  });

  it("keeps the list and Place on desktop, where the map stays visible", () => {
    const { sent, click } = setup(false);
    click(ROW);
    expect(townPlotPlacement()).toBeUndefined();
    expect(screen.townBuildSelection).toBe("build_manufactory");
    // Place asks where, as a Manufactory gives more on some plots; nothing is built until Build here.
    click('#v2t-build [data-hud-v2-action="build_manufactory"]');
    expect(sent).toHaveLength(0);
    expect(townPlotPlacement()).toBeDefined();
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toHaveLength(1);
  });

  // Regression (review of #2864): when the building stopped being buildable mid-pick (coin spent elsewhere),
  // the bar went empty but the pick stayed, so the panels stayed hidden, nothing could be pressed and every
  // map tap was swallowed.
  it("ends the pick and brings the town screen back when the building can no longer be built", () => {
    const { click, manufactory } = setup(true);
    click(ROW);
    manufactory.disabled = true;
    manufactory.disabledReason = "Need 300 coin";
    expect(handleTownPlotPlacementTap(6, 6)).toBe(true);
    expect(townPlotPlacement()).toBeUndefined();
    expect(picking()).toBe(false);
    expect(screen.id).toBe("town");
    expect(handleTownPlotPlacementTap(6, 6)).toBe(false);
  });

  // Regression (review of #2864): a screen opened over the town screen (a live battle) kept the glow and the
  // hidden-panel class, and its first Esc went to the stale pick instead of closing that screen.
  it("drops the pick when another screen replaces the town screen", () => {
    const { deps, click } = setup(true);
    click(ROW);
    setScreen("battle", "<div></div>");
    expect(townPlotPlacement()).toBeUndefined();
    expect(picking()).toBe(false);
    expect(refineryPickerHighlight()).toBeUndefined();
    expect(screenEscape(deps)).toBe(true);
    expect(screen.id).toBeNull();
  });

  // Review of #3357: with the last FOOD slot taken by a queued build, Build here said why instead of queueing a build
  // the server refuses when its turn comes.
  // Second review of #3357: Build here re-read only the plot and the slots, so a build the coin no longer covered
  // (or a tech, a limit or a slot now held by a queued build) was still queued. It now re-reads the town's row.
  it("refuses Build here, with the row's reason, when the town's row was disabled meanwhile", () => {
    const { state, sent, click, manufactory } = setup(true);
    click(ROW);
    manufactory.disabled = true;
    manufactory.disabledReason = "Need 300 coin";
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toEqual([]);
    expect(JSON.stringify(state.feed)).toContain("Need 300 coin");
    // Back on the town screen, where the row shows the same reason.
    expect(townPlotPlacement()).toBeUndefined();
  });

  it("moves Build here to another open plot when the chosen one was taken meanwhile", () => {
    const { state, sent, click } = setup(true);
    click(ROW);
    expect(handleTownPlotPlacementTap(6, 6)).toBe(true);
    state.tiles.set("6,6", { ...state.tiles.get("6,6")!, ownerId: "rival" });
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toEqual([]);
    expect(townPlotPlacement()?.chosenKey).not.toBe("6,6");
    expect(townPlotPlacement()?.candidates).not.toContain("6,6");
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toBe("6,6");
  });
});
