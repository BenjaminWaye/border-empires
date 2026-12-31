import { describe, expect, it } from "vitest";

import { planWaypoint } from "./client-waypoint-planner.js";
import { baseDeps, stateWith, tile } from "./client-waypoint-planner-fixtures.js";
import type { Tile } from "../client-types.js";

// Review of #3408: a relic's nine tiles are claimed as one, but the plan for its centre quoted two claims (the edge,
// then the centre), so a player with manpower for one read "Need 20 manpower".
const relic = { naturalWonder: { type: "WARPRESS" } } as unknown as Partial<Tile>;
const world = (centre: Partial<Tile>): Tile[] => {
  const tiles: Tile[] = [];
  for (let y = 18; y <= 22; y += 1) {
    for (let x = 17; x <= 22; x += 1) tiles.push(tile(x, y, x <= 18 ? { ownerId: "me", ownershipState: "SETTLED" } : x === 20 && y === 20 ? centre : {}));
  }
  return tiles;
};

describe("planning a claim on a relic", () => {
  it("is one claim when your land touches the ruin", () => {
    const plan = planWaypoint({ x: 20, y: 20 }, baseDeps(stateWith(world(relic))));
    expect(plan.steps).toHaveLength(1);
    expect(plan).toMatchObject({ reachable: true, expandCount: 1, totalManpower: 10, target: { x: 20, y: 20 } });
  });

  it("prices that claim at the centre, as the server does", () => {
    const near = stateWith(world(relic), "me", { expandPriceAnchors: [{ x: 16, y: 20 }] });
    expect(planWaypoint({ x: 20, y: 20 }, baseDeps(near)).totalManpower).toBe(15);
  });

  it("still counts every tile to plain ground", () => {
    expect(planWaypoint({ x: 20, y: 20 }, baseDeps(stateWith(world({})))).steps).toHaveLength(2);
  });
});
