// @vitest-environment happy-dom
// First-15 playtest round 2 (pt-snacker, 2026-11-28): step 11/22 "A Manufactory needs a free food slot" marked
// fog beyond the coast and asked for a drone flight. Twice the drone found only sea, the step never moved,
// and with 0 Coin the player quit. Each case below failed before the fix.
import { describe, expect, it } from "vitest";
import { tileKey } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { guideExploreTarget } from "./tutorial-guide-explore-target.js";
import { farmPlotWhy, guideFarmPlot } from "./tutorial-guide-farm-plot.js";
import { scanGuideTiles } from "./tutorial-guide-input.js";
import { evaluateGuide, GUIDE_STEPS, guideBeaconSite, type GuideInput } from "./tutorial-guide-steps.js";
import { EMPTY_GUIDE_GROW } from "./tutorial-guide-grow-input.js";

const ME = "p1";
const HOME = { x: 50, y: 50 };
const TOWN = { x: 50, y: 50 };
const PLOT = { x: 51, y: 50 };

const empty = { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] };

const stepInput = (overrides: Partial<GuideInput> = {}): GuideInput => ({
  checklist: { step: "DONE", townFound: true, townExpanded: true, foodFound: true, foodExpanded: true, foodSlotsFound: 4, foodSlotsClaimed: 4, foodSlotsTarget: 4, highlightTiles: [], relayBeaconSite: { x: 3, y: 3 } },
  footholdTargets: { town: empty, food: empty },
  manufactoryResearched: true,
  manufactoryUnlocked: false,
  afcUpgradeReady: false,
  afcUpgradeInstalled: true,
  foodSlotFree: false,
  rivalHouseMet: false,
  diplomacyUsed: false,
  panned: true,
  zoomed: true,
  openPanel: null,
  hudV2: true,
  activityDashboardOpen: false,
  manifestCount: 1,
  ownsBuiltStructure: false,
  ownsRelayBeacon: true,
  beaconSite: () => undefined,
  buildTargetTiles: [TOWN],
  musterUnlocked: false,
  ownsMusterFlag: false,
  musterTargetTiles: [],
  attackLaunched: false,
  attackTargetTiles: () => [],
  truceStage: "none",
  camp: { inFog: false, sighted: false, won: false, bordersMine: false, selected: false, flagTiles: [], landRoute: false, marching: false },
  grow: () => EMPTY_GUIDE_GROW,
  allianceStanding: "SWEAR",
  allianceSeen: false,
  // The drone is ready and fog lies off the coast: before the fix the step marked it and asked for Explore.
  scout: "ready",
  exploreTarget: () => ({ x: 50, y: 34 }),
  nothingToExplore: () => false,
  scoutFlights: 0,
  ...overrides
});

const doneBefore = (id: string): Set<string> => {
  const index = GUIDE_STEPS.findIndex((s) => s.id === id);
  return new Set(GUIDE_STEPS.slice(0, index).map((s) => s.id));
};

const foodSlotView = (input: GuideInput) => {
  const view = evaluateGuide(input, doneBefore("build-food-slot"));
  if (view.kind !== "step") throw new Error("expected a step");
  expect(view.step.id).toBe("build-food-slot");
  return view;
};

describe("food-slot step: no food in reach", () => {
  it("marks an open plot in a held town for a Farm Plot instead of sending the drone over fog", () => {
    const view = foodSlotView(stepInput({ farmPlot: () => ({ site: PLOT, underway: false }) }));
    expect(view.title).toMatch(/Build Farm Plot/);
    expect(view.title).not.toMatch(/Explore/);
    expect(view.why).toMatch(/not coin/);
    expect(view.highlightTiles).toEqual([PLOT]);
    expect(guideBeaconSite("build-food-slot", stepInput({ farmPlot: () => ({ site: PLOT, underway: false }) }))).toBeUndefined();
  });

  it("waits on a Farm Plot already going up, with no mark and no new ask", () => {
    const view = foodSlotView(stepInput({ farmPlot: () => ({ site: PLOT, underway: true }) }));
    expect(view.title).toMatch(/Farm Plot is going up/);
    expect(view.highlightTiles).toEqual([]);
  });

  it("still asks for grain or fish in reach first", () => {
    const food = { ...empty, garrison: [{ x: 7, y: 7 }] };
    const view = foodSlotView(stepInput({ footholdTargets: { town: empty, food }, farmPlot: () => ({ site: PLOT, underway: false }) }));
    expect(view.title).toMatch(/Garrison/);
    expect(view.highlightTiles).toEqual([{ x: 7, y: 7 }]);
  });

  it("falls back to the drone when no held town has a free plot", () => {
    const view = foodSlotView(stepInput({ farmPlot: () => ({ underway: false }) }));
    expect(view.title).toMatch(/Explore/);
  });
});

const reachOf = (tiles: ReadonlyMap<string, Tile>): Set<string> => new Set(tiles.keys());

describe("guideFarmPlot", () => {
  const town = (): Tile =>
    ({ ...TOWN, terrain: "LAND", ownerId: ME, ownershipState: "SETTLED", town: { name: "Bryn", type: "MARKET", populationTier: "TOWN" } }) as unknown as Tile;
  const ring = (overrides: Record<string, Partial<Tile>> = {}): Map<string, Tile> => {
    const tiles = new Map<string, Tile>([[tileKey(TOWN.x, TOWN.y), town()]]);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const key = tileKey(TOWN.x + dx, TOWN.y + dy);
      tiles.set(key, { x: TOWN.x + dx, y: TOWN.y + dy, terrain: "LAND", ownerId: ME, ownershipState: "SETTLED", ...overrides[key] } as Tile);
    }
    return tiles;
  };

  it("finds an open plain plot and skips resource tiles", () => {
    const farm: Partial<Tile> = { resource: "FARM" };
    const tiles = ring(Object.fromEntries([...ring().keys()].filter((k) => k !== tileKey(TOWN.x, TOWN.y) && k !== "51,51").map((k) => [k, farm])));
    expect(guideFarmPlot({ tiles, me: ME, developmentQueue: [] }, [TOWN], reachOf(tiles))).toEqual({ site: { x: 51, y: 51 }, underway: false, built: false });
  });

  it("reports a Farm Plot under construction or queued", () => {
    const building = ring({ "51,50": { economicStructure: { ownerId: ME, type: "FARM_PLOT", status: "under_construction" } as never } });
    expect(guideFarmPlot({ tiles: building, me: ME, developmentQueue: [] }, [TOWN], reachOf(ring())).underway).toBe(true);
    const queue = [{ kind: "BUILD" as const, x: 51, y: 50, tileKey: "51,50", label: "Farm Plot", payload: { type: "BUILD_STRUCTURE" as const, x: 51, y: 50, structureType: "FARM_PLOT" }, optimisticKind: "FARM_PLOT" as never }];
    expect(guideFarmPlot({ tiles: ring(), me: ME, developmentQueue: queue }, [TOWN], reachOf(ring())).underway).toBe(true);
  });

  // First-15 playtest round 4 (pt-optimiser): the marked plot (452, 64) was "Beyond your reach" and its menu had
  // no Farm Plot. Before the fix guideFarmPlot never asked about reach and marked it.
  it("never marks a plot outside reach, and moves on to one inside it", () => {
    const tiles = ring();
    const reach = reachOf(tiles);
    reach.delete("49,49");
    expect(guideFarmPlot({ tiles, me: ME, developmentQueue: [] }, [TOWN], reach).site).toEqual({ x: 50, y: 49 });
    expect(guideFarmPlot({ tiles, me: ME, developmentQueue: [] }, [TOWN], new Set([tileKey(TOWN.x, TOWN.y)])).site).toBeUndefined();
  });

  it("does not let a Farm Plot tick off the Manufactory steps", () => {
    const plot = ring({ "51,50": { economicStructure: { ownerId: ME, type: "FARM_PLOT", status: "under_construction" } as never } });
    expect(scanGuideTiles(plot, ME, HOME).ownsBuiltStructure).toBe(false);
  });
});

describe("explore target on a coast", () => {
  it("marks fog at the edge of seen land, not past the shoreline", () => {
    // Seen out to radius 5: sea north of home (y < 50), land from home southward. Every ring tile is the same
    // distance away; before the fix the scan order picked the north-west corner, out at sea.
    const discovered = new Set<string>();
    const land = new Set<string>();
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
      const key = tileKey(HOME.x + dx, HOME.y + dy);
      discovered.add(key);
      if (dy >= 0) land.add(key);
    }
    const target = guideExploreTarget(discovered, HOME, (x, y) => land.has(tileKey(x, y)));
    expect(target).toBeDefined();
    expect(target!.y).toBeGreaterThanOrEqual(HOME.y);
  });
});

// Regression (fast playtest run 5, pt-grandparent): "build a Farm Plot" stayed up with 126 manpower against its 300.
describe("a Farm Plot the player can't pay for yet", () => {
  const plot = () => ({ site: { x: 1, y: 1 }, underway: false, cost: 300 });
  it("names the price and what is in hand, and only then", () => {
    expect(farmPlotWhy({ manpower: { current: 126.7 }, farmPlot: plot }, "why")).toBe("Needs 300 manpower. You have 126.");
    expect(farmPlotWhy({ manpower: { current: 300 }, farmPlot: plot }, "why")).toBe("why");
    expect(farmPlotWhy({ manpower: { current: 10 }, farmPlot: () => ({ underway: false, cost: 300 }) }, "why")).toBe("why");
  });
});
