import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { affordablePlotBuilds, repeatablePlotBuilding } from "./client-hud-v2-town-plot-fill.js";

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
    expect(affordablePlotBuilds(state, "MANUFACTORY", 10)).toBe(4);
    expect(affordablePlotBuilds(state, "MANUFACTORY", 3)).toBe(3);
    state.developmentQueue.push({ kind: "BUILD", x: 1, y: 1, tileKey: "1,1", label: "Manufactory", optimisticKind: "MANUFACTORY",
      payload: { type: "BUILD_STRUCTURE", x: 1, y: 1, structureType: "MANUFACTORY" } });
    expect(affordablePlotBuilds(state, "MANUFACTORY", 10)).toBe(3);
    state.manpower = 100;
    expect(affordablePlotBuilds(state, "MANUFACTORY", 10)).toBe(0);
  });
});
