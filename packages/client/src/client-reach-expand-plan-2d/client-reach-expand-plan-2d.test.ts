import { describe, expect, it } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { isPlanningExpandTo2D, reachBoundaryFrame2D, reachBoundarySetForTile2D } from "./client-reach-expand-plan-2d.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const deps = { keyFor, wrapX: (v: number) => v, wrapY: (v: number) => v };

const baseState = () => {
  const state = createInitialState();
  state.me = "me";
  state.selected = undefined;
  state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me" } as never);
  state.tiles.set("1,0", { x: 1, y: 0, terrain: "LAND" } as never);
  state.tiles.set("2,0", { x: 2, y: 0, terrain: "SEA" } as never);
  state.tiles.set("3,0", { x: 3, y: 0, terrain: "LAND", ownerId: "ai-1" } as never);
  return state;
};
const reach = new Set(["0,0", "1,0", "2,0"]);

describe("2D reach border while planning Expand To", () => {
  it("counts as planning with a neutral land tile selected or a waypoint queued", () => {
    const state = baseState();
    expect(isPlanningExpandTo2D(state, keyFor)).toBe(false);
    state.selected = { x: 0, y: 0 };
    expect(isPlanningExpandTo2D(state, keyFor)).toBe(false);
    state.selected = { x: 2, y: 0 };
    expect(isPlanningExpandTo2D(state, keyFor)).toBe(false);
    state.selected = { x: 3, y: 0 };
    expect(isPlanningExpandTo2D(state, keyFor)).toBe(false);
    state.selected = { x: 1, y: 0 };
    expect(isPlanningExpandTo2D(state, keyFor)).toBe(true);
    state.selected = undefined;
    state.waypoint.push({ target: { x: 1, y: 0 } } as never);
    expect(isPlanningExpandTo2D(state, keyFor)).toBe(true);
  });

  // Regression: the 2D border only ran along owned tiles, so where reach ended past them was invisible (true-3D traced it).
  it("draws the border over unowned land only while planning, against land-only reach", () => {
    const state = baseState();
    const idle = reachBoundaryFrame2D(state, reach, "#fff", deps);
    expect(reachBoundarySetForTile2D({ ownerId: "me" }, idle)).toBe(reach);
    expect(reachBoundarySetForTile2D({}, idle)).toBeUndefined();

    state.selected = { x: 1, y: 0 };
    const planning = reachBoundaryFrame2D(state, reach, "#fff", deps);
    expect(reachBoundarySetForTile2D({ ownerId: "me" }, planning)).toBe(reach);
    expect([...(reachBoundarySetForTile2D({}, planning) ?? [])].sort()).toEqual(["0,0", "1,0"]);
  });
});
