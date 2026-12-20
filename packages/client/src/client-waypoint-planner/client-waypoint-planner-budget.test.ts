import { describe, expect, it } from "vitest";

import { baseDeps, stateWith, tile } from "./client-waypoint-planner-fixtures.js";
import { planWaypoint } from "./client-waypoint-planner.js";

// The no-town Towns step (client-town-empty-step.ts) must tell "ran out of search budget" from "no route".
describe("planWaypoint search budget", () => {
  it("flags a search that hit its node budget, and not one that found no route", () => {
    const state = stateWith([tile(5, 5, { ownerId: "me" })]);
    const capped = planWaypoint({ x: 5, y: 40 }, { ...baseDeps(state), maxExpanded: 3 });
    expect(capped.reachable).toBe(false);
    expect(capped.searchCapped).toBe(true);
    expect(planWaypoint({ x: 5, y: 40 }, baseDeps(state)).reachable).toBe(true);
    const walled = stateWith([tile(5, 5, { ownerId: "me" }), tile(5, 6, { terrain: "SEA" }), tile(9, 9, { terrain: "SEA" })]);
    expect(planWaypoint({ x: 9, y: 9 }, baseDeps(walled)).searchCapped).toBeUndefined();
  });
});
