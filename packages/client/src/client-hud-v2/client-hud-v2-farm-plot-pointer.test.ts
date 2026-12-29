// @vitest-environment happy-dom
// Owner 2026-12-04: a Relay Beacon greyed with "Need a free FOOD slot" should link to the closest town and
// open it with a Farm Plot picked.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile, TileActionDef, TileMenuView } from "../client-types.js";
import { screen, SCREEN_HOST_ID, type HudV2Deps } from "./client-hud-v2-context.js";
import { buildListHtml } from "./client-hud-v2-build-list.js";
import { farmPlotPointerClick, farmPlotPointerFor, FARM_PLOT_POINTER_ACTION, setFarmPlotPointerState } from "./client-hud-v2-farm-plot-pointer.js";
import { minorActionButtonHtml } from "./client-hud-v2-minor-button.js";
import { closeTownScreen, openTownAt, townOnMenuView } from "./client-hud-v2-town-runtime.js";

const mine = (x: number, y: number, extra: Record<string, unknown> = {}): Tile =>
  ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra }) as unknown as Tile;
const townAt = (x: number, y: number, name: string): Tile => mine(x, y, { town: { type: "MARKET", populationTier: "TOWN", name } });
/** The town's support ring, garrisoned and empty, unless `taken`: then every plot holds a building. */
const ring = (cx: number, cy: number, taken = false): Tile[] => {
  const tiles: Tile[] = [];
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    if (dx || dy) tiles.push(mine(cx + dx, cy + dy, taken ? { economicStructure: { type: "MANUFACTORY", ownerId: "me", status: "active" } } : {}));
  }
  return tiles;
};

const stateWith = (tiles: Tile[], selected: string) => {
  const s = createInitialState();
  s.me = "me";
  s.homeTile = { x: 0, y: 0 };
  s.manpower = 1000;
  s.tiles = new Map(tiles.map((t) => [`${t.x},${t.y}`, t]));
  s.tileActionMenu.currentTileKey = selected;
  return s;
};

const beacon = { id: "build_relay_beacon_frontier", label: "Build Relay Beacon", disabled: true, disabledReason: "Need a free FOOD slot" } as unknown as TileActionDef;

afterEach(() => {
  setFarmPlotPointerState(undefined);
  closeTownScreen();
  document.body.innerHTML = "";
});

describe("the Farm Plot pointer on a build short of FOOD slots", () => {
  it("points at the town nearest the selected tile that has a free plot", () => {
    // Home is near Alder, but the beacon tile is beside Birch: Birch wins. A town with every plot taken is skipped.
    const tiles = [townAt(5, 5, "Alder"), ...ring(5, 5), townAt(40, 5, "Birch"), ...ring(40, 5), townAt(48, 5, "Cedar"), ...ring(48, 5, true)];
    setFarmPlotPointerState(stateWith(tiles, "50,5"));
    expect(farmPlotPointerFor("Need a free FOOD slot · 5 short")).toEqual({ x: 40, y: 5, name: "Birch" });
    expect(farmPlotPointerFor("Need 2 free FOOD slots (have 1)")).toEqual({ x: 40, y: 5, name: "Birch" });
    expect(farmPlotPointerFor("Need a free UMBRITE slot")).toBeUndefined();
    expect(farmPlotPointerFor("Need 40 coin")).toBeUndefined();
  });

  it("offers nothing when no town can take a plot", () => {
    setFarmPlotPointerState(stateWith([townAt(5, 5, "Alder"), ...ring(5, 5, true)], "6,6"));
    expect(farmPlotPointerFor("Need a free FOOD slot")).toBeUndefined();
    expect(minorActionButtonHtml(beacon, "", "")).toContain(" disabled");
  });

  // Review of #3156: the link took over the beacon's own button, so a tap on "Build Relay Beacon" left the tile.
  it("leaves the blocked build as it was and adds the link beside it", () => {
    setFarmPlotPointerState(stateWith([townAt(5, 5, "Alder"), ...ring(5, 5)], "9,9"));
    const host = document.createElement("div");
    host.innerHTML = minorActionButtonHtml(beacon, "", "");
    const [build, link] = Array.from(host.querySelectorAll("button"));
    expect(build!.disabled).toBe(true);
    expect(build!.dataset.hudV2Action).toBe("build_relay_beacon_frontier");
    expect(build!.querySelector(".hud-v2-minor-why")?.textContent).toBe("Need a free FOOD slot");
    expect(farmPlotPointerClick(build!, vi.fn())).toBe(false);
    expect(link!.textContent).toBe("Farm Plot in Alder ›");
    expect(link!.title).toBe("Build a Farm Plot in Alder");
    const go = vi.fn();
    expect(farmPlotPointerClick(link!, go)).toBe(true);
    expect(go).toHaveBeenCalledWith(5, 5);
  });

  // Review of #3156: with less manpower than a plot costs, the town screen only showed Farm Plot greyed.
  it("offers nothing while a Farm Plot is unaffordable", () => {
    const state = stateWith([townAt(5, 5, "Alder"), ...ring(5, 5)], "9,9");
    state.manpower = 100;
    setFarmPlotPointerState(state);
    expect(farmPlotPointerFor("Need a free FOOD slot")).toBeUndefined();
    state.manpower = 300;
    expect(farmPlotPointerFor("Need a free FOOD slot")).toEqual({ x: 5, y: 5, name: "Alder" });
  });

  // Review of #3156: every tap and Place queued one more plot, past what the shortfall needed.
  it("stops once plots queued or building cover the shortfall", () => {
    const tiles = [townAt(5, 5, "Alder"), ...ring(5, 5), townAt(30, 5, "Birch"), ...ring(30, 5)];
    const state = stateWith(tiles, "9,9");
    state.resourceSlots = { supply: { FOOD: 3, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, demand: { FOOD: 4, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } };
    setFarmPlotPointerState(state);
    // 1 FOOD short and the build needs 1 more: a shortfall of 2.
    expect(farmPlotPointerFor("Need a free FOOD slot · 1 short")).toBeDefined();
    state.developmentQueue.push({ kind: "BUILD", x: 4, y: 4, tileKey: "4,4", label: "Farm Plot", payload: { type: "BUILD_STRUCTURE", x: 4, y: 4, structureType: "FARM_PLOT" }, optimisticKind: "economic" } as unknown as (typeof state.developmentQueue)[number]);
    expect(farmPlotPointerFor("Need a free FOOD slot · 1 short")).toBeDefined();
    state.tiles.set("31,6", mine(31, 6, { economicStructure: { type: "FARM_PLOT", ownerId: "me", status: "under_construction" } }));
    state.tilesRevision += 1;
    expect(farmPlotPointerFor("Need a free FOOD slot · 1 short")).toBeUndefined();
  });

  it("adds the link under a Build list row greyed for a FOOD slot", () => {
    setFarmPlotPointerState(stateWith([townAt(5, 5, "Alder"), ...ring(5, 5)], "9,9"));
    const html = buildListHtml({ buildings: [beacon], focusLabel: "", focusHighlighted: false, selection: undefined, category: undefined, emptyText: "", targetKey: "9,9", placeLabel: "Place" });
    expect(html).toContain('data-hud-v2-farm-plot-x="5" data-hud-v2-farm-plot-y="5"');
    expect(html).toContain("Build a Farm Plot in Alder →");
  });

  // On a phone the panel around the list is what scrolls; seen in the game, where scrolling the list did nothing.
  it.each(["[data-v2-scroll='build-list']", "#v2t-build"])("opens the town screen with Farm Plot picked, scrolling %s to it", (scroller) => {
    document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
    const state = stateWith([townAt(5, 5, "Alder"), ...ring(5, 5)], "9,9");
    const view: TileMenuView = { title: "Alder", subtitle: "", tabs: ["overview"], overviewLines: [], actions: [], buildings: [{ id: "build_farm_plot", label: "Build Farm Plot" }], crystal: [] };
    const deps: HudV2Deps = {
      state, renderHud: vi.fn(), requestViewRefresh: vi.fn(), wrapX: (x) => x, wrapY: (y) => y,
      setActivePanel: vi.fn(), sendGameMessage: () => true, ownerColor: () => "#888",
      actionFlow: {
        chooseTech: vi.fn(), cancelOngoingCapture: vi.fn(), handleTileAction: vi.fn(), hideTileActionMenu: vi.fn(),
        requestTileDetailIfNeeded: vi.fn(), tileMenuViewForTile: () => view,
        openSingleTileActionMenu: (tile) => { townOnMenuView(deps, view, `${tile.x},${tile.y}`); }
      }
    };
    // The picked row may sit far down the list (run 9's Condenser was 240px below the fold): it is scrolled to.
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return { top: this.matches("[data-v2-build-pick]") ? 640 : 400, height: 0, bottom: 0, left: 0, right: 0, width: 0 } as DOMRect;
    });
    const height = vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) { return this.matches(scroller) ? 900 : 0; });
    openTownAt(deps, 5, 5, FARM_PLOT_POINTER_ACTION);
    rect.mockRestore();
    height.mockRestore();
    expect(screen.id).toBe("town");
    expect(screen.townBuildSelection).toBe("build_farm_plot");
    expect(document.querySelector(scroller)!.scrollTop).toBe(240);
    // The pick is for that one opening: the next plain open starts with nothing picked.
    closeTownScreen();
    openTownAt(deps, 5, 5);
    expect(screen.townBuildSelection).toBeUndefined();
  });
});
