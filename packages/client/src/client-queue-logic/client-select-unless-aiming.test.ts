import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { selectUnlessAiming } from "./client-select-unless-aiming.js";

// Regression (fast playtest run 7, pt-techtree): the Aether Wall origin jumped to whichever tile the queue claimed next.
describe("selectUnlessAiming", () => {
  it("selects an order's tile, but leaves the pick alone while an ability is aimed", () => {
    const state = createInitialState();
    selectUnlessAiming(state, { x: 3, y: 4 });
    expect(state.selected).toEqual({ x: 3, y: 4 });
    state.aetherWallTargeting.active = true;
    selectUnlessAiming(state, { x: 9, y: 9 });
    expect(state.selected).toEqual({ x: 3, y: 4 });
    state.aetherWallTargeting.active = false;
    state.crystalTargeting.active = true;
    selectUnlessAiming(state, { x: 9, y: 9 });
    expect(state.selected).toEqual({ x: 3, y: 4 });
  });
});
