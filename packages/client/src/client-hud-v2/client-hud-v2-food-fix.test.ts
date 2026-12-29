// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile, TileMenuView } from "../client-types.js";
import { foodShortageForState, foodShortageHtml, primaryFoodFix, scanFoodSources } from "./client-hud-v2-food-shortage.js";
import { queueFarmPlotsAndReport } from "./client-hud-v2-food-plots.js";
import { runFoodFix } from "./client-hud-v2-food-fix.js";
import { townScreenRegions } from "./client-hud-v2-town.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";

const tile = (x: number, y: number, extra: Record<string, unknown> = {}): Tile => ({ x, y, terrain: "LAND", ...extra }) as unknown as Tile;
const mine = (x: number, y: number, extra: Record<string, unknown> = {}): Tile => tile(x, y, { ownerId: "me", ownershipState: "SETTLED", ...extra });
const town = mine(10, 10, { town: { type: "MARKET", populationTier: "TOWN", name: "Bryn", isFed: false, population: 2_000 } });
const ring = (): Tile[] => {
  const tiles: Tile[] = [];
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (dx || dy) tiles.push(mine(10 + dx, 10 + dy));
  return tiles;
};
const state = (tiles: Tile[], food = { supply: 3, demand: 4 }, manpower = 1000) => {
  const s = createInitialState();
  s.me = "me";
  s.manpower = manpower;
  s.manpowerCap = 2000;
  s.homeTile = { x: 10, y: 10 };
  s.resourceSlots = { supply: { FOOD: food.supply, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, demand: { FOOD: food.demand, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } };
  s.tiles = new Map(tiles.map((t) => [`${t.x},${t.y}`, t]));
  return s;
};
const fixFor = (s: ReturnType<typeof state>) => primaryFoodFix(foodShortageForState(s, scanFoodSources(s)));

// First-15 playtest 2026-11-28: "Short 1 FOOD" and "City growth paused (town is unfed)" named the problem but
// not the fix. Owner: the warning offers "Garrison a farm" or "Build a farm plot" directly.
describe("one-tap FOOD fix", () => {
  it("prefers grain or fish you hold, then unclaimed food in reach, then Farm Plots", () => {
    const farm = mine(12, 10, { resource: "FARM", ownershipState: "FRONTIER" });
    expect(fixFor(state([town, ...ring(), farm]))).toMatchObject({ kind: "garrison", x: 12, y: 10, label: "Garrison grain" });
    expect(fixFor(state([town, ...ring()]))).toMatchObject({ kind: "plots", x: 10, y: 10, count: 1, label: "Build 1 Farm Plot · 300 MP" });
    // Short 3, but only manpower for two plots.
    expect(fixFor(state([town, ...ring()], { supply: 1, demand: 4 }, 620))).toMatchObject({ kind: "plots", count: 2, label: "Build 2 Farm Plots · 600 MP" });
  });

  // Fast playtest 2026-12-27: with three plots going up the button still asked for two more, and the player paid.
  it("counts Farm Plots already queued or building toward the shortage", () => {
    const building = mine(9, 9, { economicStructure: { ownerId: "me", type: "FARM_PLOT", status: "under_construction" } });
    const tiles = [town, ...ring().filter((t) => t.x !== 9 || t.y !== 9), building];
    const s = state(tiles, { supply: 1, demand: 4 }, 2000);
    expect(fixFor(s)).toMatchObject({ kind: "plots", count: 2 });
    s.developmentQueue.push({ kind: "BUILD", x: 9, y: 10, tileKey: "9,10", label: "Farm Plot", payload: { type: "BUILD_STRUCTURE", x: 9, y: 10, structureType: "FARM_PLOT" }, optimisticKind: "FARM_PLOT" } as never);
    expect(fixFor(s)).toMatchObject({ kind: "plots", count: 1 });
    expect(fixFor(state(tiles))).toBeUndefined();
  });

  // Playtest 2026-12-12: the fix garrisoned a captured Hydrogarden outside reach. Only towns, docks and AFCs
  // garrison outside reach now, so a captured food building out there is skipped for the next fix.
  it("skips grain you hold outside your reach, even with a captured Hydrogarden on it", () => {
    const far = mine(30, 10, { resource: "FARM", ownershipState: "FRONTIER", economicStructure: { ownerId: "me", type: "HYDROGARDEN", status: "active" } });
    const s = state([town, ...ring(), far]);
    s.serverReach = new Set(ring().map((t) => `${t.x},${t.y}`).concat("10,10", "12,10"));
    s.serverReachRevision = 1;
    expect(fixFor(s)).toMatchObject({ kind: "plots", x: 10, y: 10 });
    const near = mine(12, 10, { resource: "FARM", ownershipState: "FRONTIER" });
    const both = state([town, ...ring(), far, near]);
    both.serverReach = s.serverReach;
    both.serverReachRevision = 1;
    expect(fixFor(both)).toMatchObject({ kind: "garrison", x: 12, y: 10 });
  });

  // Fast playtest run 10 (pt-oldphone): short of FOOD, every warning said Farm Plots (300 MP for +1) while a
  // Hydrogarden on grain they already held cost 160 for +2.
  it("offers a Hydrogarden on grain you garrison before Farm Plots, once Hyperfeed is commissioned", () => {
    const grain = mine(12, 10, { resource: "FARM" });
    const s = state([town, ...ring(), grain], { supply: 1, demand: 4 });
    expect(fixFor(s)).toMatchObject({ kind: "plots" });
    s.techIds = ["agriculture"];
    expect(fixFor(s)).toMatchObject({ kind: "garden", x: 12, y: 10, label: "Build Hydrogarden · 160 MP" });
    // One going up covers 2 of the 3 short; the last one is a Farm Plot's.
    s.tiles.set("12,10", mine(12, 10, { resource: "FARM", economicStructure: { ownerId: "me", type: "HYDROGARDEN", status: "under_construction" } }));
    expect(fixFor(s)).toMatchObject({ kind: "plots", count: 1 });
    // Too little manpower for one: no button that would be refused.
    s.tiles.set("12,10", grain);
    s.manpower = 100;
    expect(fixFor(s)).toBeUndefined();
  });

  it("orders the Hydrogarden through the tile's own action", () => {
    const s = state([town, ...ring(), mine(12, 10, { resource: "FARM" })]);
    s.techIds = ["agriculture"];
    const handleTileAction = vi.fn();
    const deps = { state: s, renderHud: vi.fn(), requestViewRefresh: vi.fn(), wrapX: (x: number) => x, wrapY: (y: number) => y, actionFlow: {
      tileMenuViewForTile: () => ({ actions: [{ id: "build_hydrogarden" }] }) as unknown as TileMenuView, openSingleTileActionMenu: vi.fn(), handleTileAction, hideTileActionMenu: vi.fn() } } as unknown as HudV2Deps;
    expect(runFoodFix(deps)).toBe("garden");
    expect(handleTileAction).toHaveBeenCalledWith("build_hydrogarden", "12,10", undefined);
  });

  it("offers nothing when FOOD isn't short or nothing in reach fixes it", () => {
    expect(fixFor(state([town, ...ring()], { supply: 4, demand: 4 }))).toBeUndefined();
    expect(fixFor(state([town, ...ring()], undefined, 10))).toBeUndefined();
  });

  it("shows the fix beside the folded Short N FOOD header", () => {
    const html = foodShortageHtml(foodShortageForState(state([town, ...ring()]), scanFoodSources(state([town, ...ring()])))!, false);
    expect(html).toContain("Short 1 FOOD");
    expect(html).toContain('data-hud-v2-food-fix>Build 1 Farm Plot · 300 MP ›</button>');
  });

  it("offers it under an unfed town's paused growth on the town screen", () => {
    const view = { title: "Bryn", actions: [], buildings: [] } as unknown as TileMenuView;
    const base = { focus: town, townView: view, focusView: view, townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined };
    expect(townScreenRegions({ ...base, town, foodFixLabel: "Garrison grain" }).left).toContain("data-hud-v2-food-fix>Garrison grain ›");
    const fed = mine(10, 10, { town: { type: "MARKET", populationTier: "TOWN", name: "Bryn", isFed: true, population: 2_000 } });
    expect(townScreenRegions({ ...base, town: fed, focus: fed, foodFixLabel: "Garrison grain" }).left).not.toContain("data-hud-v2-food-fix");
  });

  const depsFor = (s: ReturnType<typeof state>, settleEnabled: boolean) => {
    const actionFlow = {
      tileMenuViewForTile: vi.fn(() => ({ actions: [{ id: "settle_land", label: "Garrison", disabled: !settleEnabled }], buildings: [] })),
      openSingleTileActionMenu: vi.fn(),
      handleTileAction: vi.fn(),
      hideTileActionMenu: vi.fn()
    };
    const deps = { state: s, renderHud: vi.fn(), requestViewRefresh: vi.fn(), wrapX: (x: number) => x, wrapY: (y: number) => y, actionFlow } as unknown as HudV2Deps;
    return { deps, actionFlow };
  };

  it("garrisons the grain in one tap when its Garrison is open to you", () => {
    const s = state([town, ...ring(), mine(12, 10, { resource: "FARM", ownershipState: "FRONTIER" })]);
    const { deps, actionFlow } = depsFor(s, true);
    expect(runFoodFix(deps)).toBe("garrison");
    expect(actionFlow.handleTileAction).toHaveBeenCalledWith("settle_land", "12,10", undefined);
    expect(s.selected).toEqual({ x: 12, y: 10 });
  });

  it("jumps to the grain with its menu open when Garrison isn't available now", () => {
    const s = state([town, ...ring(), mine(12, 10, { resource: "FARM", ownershipState: "FRONTIER" })]);
    const { deps, actionFlow } = depsFor(s, false);
    expect(runFoodFix(deps)).toBe("shown");
    expect(actionFlow.handleTileAction).not.toHaveBeenCalled();
    expect(actionFlow.openSingleTileActionMenu).toHaveBeenCalled();
  });

  // Fast playtest run 2, pt-explorer: a tap meant for the map hit "Build 4 Farm Plots" and spent 1,200 manpower.
  it("asks before several Farm Plots, queues them on Build, and queues one straight away", () => {
    const s = state([town, ...ring()]);
    const { deps, actionFlow } = depsFor(s, true);
    queueFarmPlotsAndReport(deps, "10,10", 4);
    expect(document.body.textContent).toContain("Build 4 Farm Plots?");
    expect(document.body.textContent).toContain("1,200 manpower");
    expect(s.feed).toHaveLength(0);
    document.querySelector<HTMLButtonElement>("[data-pact-go]")!.click();
    expect(s.feed).toHaveLength(1);
    expect(actionFlow.hideTileActionMenu).toHaveBeenCalledTimes(1);
    queueFarmPlotsAndReport(deps, "10,10", 1);
    expect(document.querySelector("[data-pact-go]")).toBeNull();
    expect(s.feed).toHaveLength(2);
  });

  it("says so when nothing fixes it", () => {
    const s = state([town, ...ring()], undefined, 10);
    const { deps } = depsFor(s, true);
    expect(runFoodFix(deps)).toBe("none");
  });
});
