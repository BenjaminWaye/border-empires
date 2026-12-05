import { describe, expect, it } from "vitest";
import { EXPAND_MANPOWER_COST } from "@border-empires/shared";
import { expandManpowerCostForTarget, type ExpandPriceState } from "./client-expand-price.js";

const state = (overrides: Partial<ExpandPriceState> = {}): ExpandPriceState => ({
  expandPriceAnchors: [{ x: 10, y: 10 }],
  expandDistanceCostMult: 1,
  ...overrides
});

describe("expandManpowerCostForTarget", () => {
  it("charges the base price near home and more per tile beyond 3", () => {
    expect(expandManpowerCostForTarget(state(), { x: 12, y: 10 })).toBe(EXPAND_MANPOWER_COST);
    expect(expandManpowerCostForTarget(state(), { x: 15, y: 10 })).toBe(EXPAND_MANPOWER_COST + 10);
  });

  it("prices an adjacent claim at its target tile", () => {
    expect(expandManpowerCostForTarget(state(), { x: 15, y: 10 }, { x: 14, y: 10 })).toBe(EXPAND_MANPOWER_COST + 10);
  });

  it("prices a non-adjacent (dock/bridge crossing) claim at the base price", () => {
    expect(expandManpowerCostForTarget(state(), { x: 30, y: 10 }, { x: 20, y: 10 })).toBe(EXPAND_MANPOWER_COST);
  });

  it("applies the distance multiplier and charges base with no anchors", () => {
    expect(expandManpowerCostForTarget(state({ expandDistanceCostMult: 0.5 }), { x: 15, y: 10 })).toBe(EXPAND_MANPOWER_COST + 5);
    expect(expandManpowerCostForTarget(state({ expandPriceAnchors: [] }), { x: 99, y: 99 })).toBe(EXPAND_MANPOWER_COST);
  });
});
