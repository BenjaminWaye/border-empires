// @vitest-environment happy-dom
// Regression (2026-12-17 playtest): "it takes too long to build 10 Manufactories, too many clicks and the lag is
// terrible". On a phone every Manufactory was its own pick (row, then Build here, then back to the town screen),
// and every Build here / Place opened and drew the plot's own tile menu, redrew the town screen around it, then
// reopened the town's -- and scanned the whole support ring for open plots each time.
import { afterEach, describe, expect, it, vi } from "vitest";
import { queueDevelopmentAction } from "../client-development-queue/client-development-queue.js";
import { announceBuildPlaced } from "../client-queue-logic/client-build-placed-feedback.js";
import { createInitialState } from "../client-state/client-state.js";
import { refineryPickerHighlight } from "../client-refineries/refinery-picker-highlight.js";
import { handleTownPlotPlacementTap, TOWN_PLOT_PICK_BODY_CLASS, townPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";
import type { Tile, TileActionDef, TileMenuView } from "../client-types.js";
import { screen, SCREEN_HOST_ID, type HudV2Deps } from "./client-hud-v2-context.js";
import { screenClick } from "./client-hud-v2-screens.js";
import { buildingActionCategory } from "../client-tile-menu-building-category/client-tile-menu-building-category.js";
import { townBuildTarget } from "./client-hud-v2-town-build-target.js";
import { shortfallReason } from "./client-hud-v2-town-plot-pick.js";
import { onTownKey } from "./client-hud-v2-town-keys.js";
import { closeTownScreen, townOnMenuHidden, townOnMenuView } from "./client-hud-v2-town-runtime.js";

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
const PLOTS = [plot(6, 5), plot(6, 6), plot(4, 5), plot(4, 4)];

type SetupOpts = { refuseAfter?: number; manpower?: number; building?: { id: TileActionDef["id"]; label: string; type: "MANUFACTORY" | "CENSUS_HALL" } };

const setup = (compact: boolean, opts: SetupOpts = {}) => {
  document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
  document.body.classList.toggle("hud-v2-compact", compact);
  const state = createInitialState();
  state.me = "me";
  // Manufactory: 0 coin, 600 manpower each (structure-costs.ts).
  state.manpower = opts.manpower ?? 10_000;
  state.gold = 10_000;
  // Each Manufactory needs a free FOOD slot: plenty, so coin and manpower set the counts here.
  state.resourceSlots = { supply: { FOOD: 20, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, demand: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } } as typeof state.resourceSlots;
  for (const tile of [hub, ...PLOTS]) state.tiles.set(`${tile.x},${tile.y}`, tile);
  const building = opts.building ?? { id: "build_manufactory", label: "Build Manufactory", type: "MANUFACTORY" as const };
  const manufactory: TileActionDef = { id: building.id, label: building.label, cost: "600 manpower" };
  const buildView: TileMenuView = { title: "Alder", subtitle: "", tabs: ["overview"], overviewLines: [], actions: [], buildings: [manufactory], crystal: [] };
  const sent: string[] = [];
  const opened: string[] = [];
  const menuActionsFor: string[] = [];
  const deps: HudV2Deps = {
    state, renderHud: vi.fn(), requestViewRefresh: vi.fn(), wrapX: (x) => x, wrapY: (y) => y,
    setActivePanel: vi.fn(), sendGameMessage: () => true, ownerColor: () => "#888",
    actionFlow: {
      chooseTech: vi.fn(), cancelOngoingCapture: vi.fn(), hideTileActionMenu: vi.fn(), requestTileDetailIfNeeded: vi.fn(),
      tileMenuViewForTile: () => buildView,
      menuActionsForSingleTile: (tile) => { menuActionsFor.push(`${tile.x},${tile.y}`); return [manufactory]; },
      splitTileActionsIntoTabs: (actions) => ({ actions: [], buildings: actions, crystal: [] }),
      openSingleTileActionMenu: (tile) => {
        opened.push(`${tile.x},${tile.y}`);
        state.tileActionMenu.mode = "single";
        state.tileActionMenu.visible = true;
        state.tileActionMenu.currentTileKey = `${tile.x},${tile.y}`;
        townOnMenuView(deps, buildView, state.tileActionMenu.currentTileKey);
      },
      handleTileAction: () => {
        const key = state.tileActionMenu.currentTileKey;
        const tile = state.tiles.get(key)!;
        state.tileActionMenu.visible = false;
        townOnMenuHidden(undefined);
        if (opts.refuseAfter !== undefined && sent.length >= opts.refuseAfter) return;
        if (queueDevelopmentAction(state, { kind: "BUILD", tileKey: key, x: tile.x, y: tile.y,
          label: building.label, optimisticKind: building.type, payload: { type: "BUILD_STRUCTURE", x: tile.x, y: tile.y, structureType: building.type } },
          { renderHud: vi.fn(), pushFeed: vi.fn() })) {
          sent.push(key);
          announceBuildPlaced({ pushFeed: vi.fn() }, "BUILD_STRUCTURE", "Manufactory", "queued", {});
        }
      }
    }
  };
  deps.actionFlow.openSingleTileActionMenu(hub, 0, 0);
  opened.length = 0;
  const click = (selector: string) => screenClick(deps, document.querySelector<HTMLElement>(selector)!);
  return { deps, state, sent, opened, menuActionsFor, click };
};

const ROW = '[data-v2-build-pick="build_manufactory"]';
const picking = (): boolean => document.body.classList.contains(TOWN_PLOT_PICK_BODY_CLASS);
const siteKeys = (): string[] => [...(refineryPickerHighlight() ?? new Map()).entries()].filter(([, tone]) => tone === "site").map(([key]) => key);
const drag = (value: number): void => {
  const slider = document.querySelector<HTMLInputElement>("[data-v2-plot-count]")!;
  slider.value = String(value);
  slider.dispatchEvent(new Event("input", { bubbles: true }));
};

describe("building many plot buildings in a town", () => {
  afterEach(() => {
    closeTownScreen();
    document.body.className = "";
    document.body.innerHTML = "";
  });

  it("phone: Build here stays on the map with the next plot framed, one tap per building", () => {
    const { sent, click } = setup(true);
    click(ROW);
    const label = (): string | undefined => document.querySelector('[data-v2-plot-pick="confirm"]')?.textContent ?? undefined;
    expect(label()).toBe("Build here");
    click('[data-v2-plot-pick="confirm"]');
    expect(label()).toBe("Build another");
    click('[data-v2-plot-pick="confirm"]');
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toHaveLength(3);
    expect(new Set(sent).size).toBe(3);
    expect(picking()).toBe(true);
    expect(townPlotPlacement()?.placed).toBe(3);
    expect(document.querySelector('[data-v2-plot-pick="cancel"]')?.textContent).toBe("Done");
    // The last open plot: Build here takes it and the town screen comes back.
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toHaveLength(4);
    expect(picking()).toBe(false);
    expect(screen.id).toBe("town");
  });

  // 2026-12-18 owner ask: a slider in the plot selection view -- the further it is pulled, the more plots are
  // framed on the map -- showing the total manpower before anything is built.
  it("phone: the slider frames more plots the further it is pulled and shows their total cost", () => {
    const { sent, click } = setup(true);
    click(ROW);
    const slider = document.querySelector<HTMLInputElement>("[data-v2-plot-count]")!;
    expect(slider.max).toBe("4");
    expect(slider.value).toBe("1");
    expect(siteKeys()).toHaveLength(1);
    drag(3);
    expect(townPlotPlacement()?.count).toBe(3);
    // The chosen plot and its nearest open neighbours, in both renderers' shared highlight.
    expect(siteKeys()).toHaveLength(3);
    expect(siteKeys()).toContain(townPlotPlacement()!.chosenKey);
    expect(document.querySelector(".v2t-pick-total")?.textContent).toBe("3 × Manufactory · 1,800 manpower");
    // What the three do to the town moves with the slider too (2026-12-25 playtest).
    expect(document.querySelector(".v2t-pick-effect")?.textContent).toBe("Town coin 0 → 7/day (+7)");
    expect(document.querySelector('[data-v2-plot-pick="confirm"]')?.textContent).toBe("Build 3");
    const framed = siteKeys();
    click('[data-v2-plot-pick="confirm"]');
    expect([...sent].sort()).toEqual([...framed].sort());
    expect(picking()).toBe(false);
    expect(screen.id).toBe("town");
  });

  it("moving the chosen plot moves the framed group with it", () => {
    const { click } = setup(true);
    click(ROW);
    drag(2);
    expect(handleTownPlotPlacementTap(4, 4)).toBe(true);
    expect(siteKeys()).toContain("4,4");
    expect(siteKeys()).toContain("4,5");
  });

  it("stops at the first plot the game refuses", () => {
    const { sent, click } = setup(true, { refuseAfter: 2 });
    click(ROW);
    drag(4);
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toHaveLength(2);
    expect(screen.id).toBe("town");
  });

  it("desktop: Place several… opens the plot selection with the slider at the most you can build", () => {
    const { sent, click } = setup(false);
    click(ROW);
    click('[data-v2-place-many="build_manufactory"]');
    expect(picking()).toBe(true);
    expect(document.querySelector<HTMLInputElement>("[data-v2-plot-count]")?.value).toBe("4");
    expect(siteKeys()).toHaveLength(4);
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toHaveLength(4);
    expect(screen.id).toBe("town");
  });

  it("builds on the plot without opening the plot's own tile menu", () => {
    const { sent, opened, click } = setup(false);
    click(ROW);
    click('#v2t-build [data-hud-v2-action="build_manufactory"]');
    click('[data-v2-plot-pick="confirm"]');
    click('[data-v2-plot-pick="cancel"]');
    expect(sent).toHaveLength(1);
    // Only the town's menu is reopened for the next press; the plot's menu is never opened or drawn.
    expect(opened).toEqual(["5,5"]);
  });

  it("keeps the picked building and its tab after building on a picked plot", () => {
    const { deps, sent, click } = setup(false);
    deps.actionFlow.openSingleTileActionMenu(plot(6, 5), 0, 0);
    click(ROW);
    const category = buildingActionCategory({ id: "build_manufactory", label: "" });
    screen.townCategory = category;
    click('#v2t-build [data-hud-v2-action="build_manufactory"]');
    expect(sent).toEqual(["6,5"]);
    expect(screen.townBuildSelection).toBe("build_manufactory");
    expect(screen.townCategory).toBe(category);
  });

  // Review of #3340: a batch must not outrun the player's manpower -- queued builds reserve nothing on the
  // client, so every build past what they can pay for would be refused by the server when its turn came.
  // Review of #3343: Build N re-clamped to what was affordable at the press and quietly built fewer.
  it("lowers the count and says so, instead of building fewer than Build N said", () => {
    const { state, sent, click } = setup(true);
    click(ROW);
    drag(4);
    state.manpower = 1_220;
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toEqual([]);
    expect(townPlotPlacement()?.count).toBe(2);
    expect(document.querySelector('[data-v2-plot-pick="confirm"]')?.textContent).toBe("Build 2");
    expect(JSON.stringify(state.feed)).toContain("the count was lowered");
  });

  // Review of #3343: a batch cut short closed the pick without a word.
  it("says how many went when a batch stops short, and why", () => {
    const { state, sent, click } = setup(true, { refuseAfter: 2 });
    click(ROW);
    drag(4);
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toHaveLength(2);
    expect(JSON.stringify(state.feed)).toContain("Queued 2 of 4");
  });

  // Review of #3433: "Queued 3 of 5: Plots full. Remove a building first." broke the sentence in two.
  it("ends the sentence with a full town's reason", () => {
    const { state } = setup(true);
    for (const tile of PLOTS) state.tiles.set(`${tile.x},${tile.y}`, { ...tile, economicStructure: { type: "MANUFACTORY", ownerId: "me", status: "active" } } as Tile);
    expect(shortfallReason({ state } as HudV2Deps, hub, "build_manufactory")).toBe("plots full, remove a building first");
  });

  // Review of #3343: the handle stayed past the most the player could still afford.
  it("keeps the slider handle on the count when spending lowered the most", () => {
    const { state, click } = setup(true);
    click(ROW);
    state.manpower = 1_220;
    drag(4);
    const slider = document.querySelector<HTMLInputElement>("[data-v2-plot-count]")!;
    expect(slider.value).toBe("2");
    expect(slider.max).toBe("2");
    expect(document.querySelector(".v2t-pick-total")?.textContent).toBe("2 × Manufactory · 1,200 manpower");
  });

  // Review of #3343: on desktop, ← / → stepped to another town mid-pick, leaving Build N aimed at the old one.
  it("leaves town keys alone while plots are being picked", () => {
    const { deps, click } = setup(false);
    click(ROW);
    click('[data-v2-place-many="build_manufactory"]');
    expect(onTownKey(deps, { key: "ArrowRight", target: null, altKey: false, ctrlKey: false, metaKey: false })).toBe(false);
    expect(onTownKey(deps, { key: "1", target: null, altKey: false, ctrlKey: false, metaKey: false })).toBe(false);
  });

  it("lets the slider go only as far as the player can pay for", () => {
    const { sent, click } = setup(true, { manpower: 1_220 });
    click(ROW);
    expect(document.querySelector<HTMLInputElement>("[data-v2-plot-count]")?.max).toBe("2");
    drag(4);
    expect(townPlotPlacement()?.count).toBe(2);
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toHaveLength(2);
  });

  it("offers no Place several… when only one is affordable", () => {
    const { click } = setup(false, { manpower: 200 });
    click(ROW);
    expect(document.querySelector("[data-v2-place-many]")).toBeNull();
  });

  // Review of #3340: one-per-town buildings were offered on every plot (each copy past the first refused by the
  // server), and Build here kept the pick open for a second copy.
  it("offers no fill and closes the pick for a one-per-town building", () => {
    const { sent, click } = setup(true, { building: { id: "build_census_hall", label: "Build Census Hall", type: "CENSUS_HALL" } });
    click('[data-v2-build-pick="build_census_hall"]');
    expect(document.querySelector("[data-v2-plot-count]")).toBeNull();
    click('[data-v2-plot-pick="confirm"]');
    expect(sent).toHaveLength(1);
    expect(picking()).toBe(false);
    expect(screen.id).toBe("town");
    expect(document.querySelector("[data-v2-place-many]")).toBeNull();
  });

  // Review of #3357: Place reads each plot's placement, not its whole tile menu (which scans every known tile).
  it("Place finds its plot without building any plot's tile menu", () => {
    const { deps, menuActionsFor } = setup(false);
    menuActionsFor.length = 0;
    expect(townBuildTarget(deps, hub, "build_manufactory")).toBeDefined();
    expect(menuActionsFor).toHaveLength(0);
  });
});
