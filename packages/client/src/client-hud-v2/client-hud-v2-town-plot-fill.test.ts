import { describe, expect, it } from "vitest";
import { WORLD_WIDTH } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townPlotPickSelection } from "../client-town-plot-placement/client-town-plot-placement.js";
import { affordablePlotBuilds, plotBuildLimit, plotBuildsCost, repeatablePlotBuilding } from "./client-hud-v2-town-plot-fill.js";
import { pickHintText, pickLimitNote, pickMaxCount } from "./client-hud-v2-town-plot-count.js";

const foodSlots = (free: number) => ({ supply: { FOOD: free + 2, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, demand: { FOOD: 2, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } });

describe("town plot fill", () => {
  // Review of #3340: fill-all on a refinery row opened its field picker and then reported "no open plot";
  // on a one-per-town building it queued a copy per plot that the server refused.
  it("fills only buildings a town holds many of", () => {
    expect(repeatablePlotBuilding("build_manufactory")).toBe("MANUFACTORY");
    expect(repeatablePlotBuilding("build_census_hall")).toBeUndefined();
    expect(repeatablePlotBuilding("build_titanium_refinery")).toBeUndefined();
    expect(repeatablePlotBuilding("build_fort")).toBeUndefined();
  });

  it("counts what coin and manpower cover, after the builds already queued", () => {
    const state = createInitialState();
    state.me = "me";
    state.gold = 0;
    state.manpower = 620; // Manufactory: 150 manpower each -> 4
    state.resourceSlots = foodSlots(10) as typeof state.resourceSlots;
    expect(affordablePlotBuilds(state, "MANUFACTORY", 10)).toBe(4);
    expect(affordablePlotBuilds(state, "MANUFACTORY", 3)).toBe(3);
    state.developmentQueue.push({ kind: "BUILD", x: 1, y: 1, tileKey: "1,1", label: "Manufactory", optimisticKind: "MANUFACTORY",
      payload: { type: "BUILD_STRUCTURE", x: 1, y: 1, structureType: "MANUFACTORY" } });
    expect(affordablePlotBuilds(state, "MANUFACTORY", 10)).toBe(3);
    state.manpower = 100;
    expect(affordablePlotBuilds(state, "MANUFACTORY", 10)).toBe(0);
  });

  // Playtest Run 7 (optimiser, Day 14): "Build 6, every open plot" was offered with FOOD for one Manufactory,
  // and the server refused the other five without a word.
  it("offers only as many as the free FOOD slots cover, and says so", () => {
    const state = createInitialState();
    state.me = "me";
    state.manpower = 10_000;
    state.resourceSlots = foodSlots(1) as typeof state.resourceSlots;
    expect(plotBuildLimit(state, "MANUFACTORY", 6)).toEqual({ count: 1, slot: "FOOD" });
    expect(affordablePlotBuilds(state, "MANUFACTORY", 6)).toBe(1);
    const pick = { townKey: "5,5", actionId: "build_manufactory", candidates: ["1,1", "2,2", "3,3", "4,4", "6,6", "7,7"], chosenKey: "1,1" };
    expect(pickMaxCount(state, pick)).toBe(1);
    expect(pickLimitNote(state, pick)).toBe("FOOD slots for 1 of 6");
    expect(pickHintText(pick, 1, pickLimitNote(state, pick))).toContain("FOOD slots for 1 of 6");
    // A queued build takes its slot when it runs, so nothing more fits.
    state.developmentQueue.push({ kind: "BUILD", x: 1, y: 1, tileKey: "1,1", label: "Vivarium", optimisticKind: "VIVARIUM",
      payload: { type: "BUILD_STRUCTURE", x: 1, y: 1, structureType: "VIVARIUM" } });
    expect(affordablePlotBuilds(state, "MANUFACTORY", 6)).toBe(0);
    // With FOOD to spare, coin and manpower set the count and there is no note.
    state.developmentQueue = [];
    state.resourceSlots = foodSlots(20) as typeof state.resourceSlots;
    expect(plotBuildLimit(state, "MANUFACTORY", 6)).toEqual({ count: 6 });
    expect(pickLimitNote(state, pick)).toBe("");
  });

  // Review of #3357: builds already sent but not yet in the server's slot figures still take their slots, so
  // "Place another" right after a batch doesn't offer what the server will refuse.
  it("counts builds sent but not yet confirmed against the free slots", () => {
    const state = createInitialState();
    state.me = "me";
    state.manpower = 10_000;
    state.resourceSlots = foodSlots(2) as typeof state.resourceSlots;
    expect(affordablePlotBuilds(state, "MANUFACTORY", 6)).toBe(2);
    const sent = { x: 3, y: 3, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", optimisticPending: "structure_build",
      economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "under_construction" } } as Tile;
    state.tiles.set("3,3", sent);
    state.optimisticTileSnapshots.set("3,3", { ...sent, optimisticPending: undefined, economicStructure: undefined } as unknown as Tile);
    state.tilesRevision += 1;
    expect(plotBuildLimit(state, "MANUFACTORY", 6)).toEqual({ count: 1, slot: "FOOD" });
    // Once the server confirms (the optimistic copy is cleared), its slot shows up in the server figures instead.
    state.optimisticTileSnapshots.delete("3,3");
    state.resourceSlots = foodSlots(1) as typeof state.resourceSlots;
    expect(plotBuildLimit(state, "MANUFACTORY", 6)).toEqual({ count: 1, slot: "FOOD" });
  });

  it("totals what the next N cost", () => {
    const state = createInitialState();
    state.me = "me";
    expect(plotBuildsCost(state, "MANUFACTORY", 4)).toEqual({ gold: 0, manpower: 600 });
    expect(plotBuildsCost(state, "MANUFACTORY", 0)).toEqual({ gold: 0, manpower: 0 });
  });

  it("frames the chosen plot first, then its nearest open plots, as many as the count", () => {
    const pick = { townKey: "5,5", actionId: "build_manufactory", candidates: ["9,9", "4,4", "6,6", "3,3"], chosenKey: "4,4" };
    expect(townPlotPickSelection(pick)).toEqual(["4,4"]);
    expect(townPlotPickSelection({ ...pick, count: 2 })).toEqual(["4,4", "3,3"]);
    expect(townPlotPickSelection({ ...pick, count: 3 })).toEqual(["4,4", "3,3", "6,6"]);
    expect(townPlotPickSelection({ ...pick, count: 9 })).toEqual(["4,4", "3,3", "6,6", "9,9"]);
  });

  // Review of #3343: the world wraps, so a plot across the seam is the chosen plot's neighbour.
  it("counts plots across the world's edge as near", () => {
    const pick = { townKey: "0,5", actionId: "build_manufactory", candidates: ["3,5", `${WORLD_WIDTH - 1},5`], chosenKey: "0,4" };
    expect(townPlotPickSelection({ ...pick, count: 2 })).toEqual(["0,4", `${WORLD_WIDTH - 1},5`]);
  });
});
