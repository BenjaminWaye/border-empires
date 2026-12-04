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

  it("turns the blocked minor button into a link to that town", () => {
    setFarmPlotPointerState(stateWith([townAt(5, 5, "Alder"), ...ring(5, 5)], "9,9"));
    const host = document.createElement("div");
    host.innerHTML = minorActionButtonHtml(beacon, "", "");
    const button = host.querySelector("button")!;
    expect(button.disabled).toBe(false);
    expect(button.hasAttribute("data-hud-v2-action")).toBe(false);
    expect(button.querySelector(".hud-v2-minor-why")?.textContent).toBe("Need a free FOOD slot · Farm Plot ›");
    expect(button.title).toBe("Build a Farm Plot in Alder");
    const go = vi.fn();
    expect(farmPlotPointerClick(button.querySelector("span")!, go)).toBe(true);
    expect(go).toHaveBeenCalledWith(5, 5);
  });

  it("adds the link under a Build list row greyed for a FOOD slot", () => {
    setFarmPlotPointerState(stateWith([townAt(5, 5, "Alder"), ...ring(5, 5)], "9,9"));
    const html = buildListHtml({ buildings: [beacon], focusLabel: "", focusHighlighted: false, selection: undefined, category: undefined, emptyText: "", targetKey: "9,9", placeLabel: "Place" });
    expect(html).toContain('data-hud-v2-farm-plot-x="5" data-hud-v2-farm-plot-y="5"');
    expect(html).toContain("Build a Farm Plot in Alder →");
  });

  it("opens the town screen with Farm Plot picked", () => {
    document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
    const state = stateWith([townAt(5, 5, "Alder"), ...ring(5, 5)], "9,9");
    const view: TileMenuView = { title: "Alder", subtitle: "", tabs: ["overview"], overviewLines: [], actions: [], buildings: [], crystal: [] };
    const deps: HudV2Deps = {
      state, renderHud: vi.fn(), requestViewRefresh: vi.fn(), wrapX: (x) => x, wrapY: (y) => y,
      setActivePanel: vi.fn(), sendGameMessage: () => true, ownerColor: () => "#888",
      actionFlow: {
        chooseTech: vi.fn(), cancelOngoingCapture: vi.fn(), handleTileAction: vi.fn(), hideTileActionMenu: vi.fn(),
        requestTileDetailIfNeeded: vi.fn(), tileMenuViewForTile: () => view,
        openSingleTileActionMenu: (tile) => { townOnMenuView(deps, view, `${tile.x},${tile.y}`); }
      }
    };
    openTownAt(deps, 5, 5, FARM_PLOT_POINTER_ACTION);
    expect(screen.id).toBe("town");
    expect(screen.townBuildSelection).toBe("build_farm_plot");
    // The pick is for that one opening: the next plain open starts with nothing picked.
    closeTownScreen();
    openTownAt(deps, 5, 5);
    expect(screen.townBuildSelection).toBeUndefined();
  });
});
