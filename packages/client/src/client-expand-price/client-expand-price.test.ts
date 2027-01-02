import { describe, expect, it } from "vitest";
import { EXPAND_MANPOWER_COST } from "@border-empires/shared";
import { expandManpowerCostForTarget, type ExpandPriceState } from "./client-expand-price.js";

const state = (overrides: Partial<ExpandPriceState> = {}): ExpandPriceState => ({
  expandPriceAnchors: [{ x: 10, y: 10 }],
  expandDistanceCostMult: 1,
  ...overrides
});

describe("expandManpowerCostForTarget", () => {
  it("charges the same near home, far away, over a crossing and with no home at all", () => {
    expect(expandManpowerCostForTarget(state(), { x: 12, y: 10 })).toBe(EXPAND_MANPOWER_COST);
    expect(expandManpowerCostForTarget(state(), { x: 60, y: 10 }, { x: 59, y: 10 })).toBe(EXPAND_MANPOWER_COST);
    expect(expandManpowerCostForTarget(state(), { x: 30, y: 10 }, { x: 20, y: 10 })).toBe(EXPAND_MANPOWER_COST);
    expect(expandManpowerCostForTarget(state({ expandPriceAnchors: [] }), { x: 99, y: 99 })).toBe(EXPAND_MANPOWER_COST);
  });

  it("halves it with Expansion Doctrine", () => {
    expect(expandManpowerCostForTarget(state({ expandDistanceCostMult: 0.5 }), { x: 60, y: 10 })).toBe(EXPAND_MANPOWER_COST / 2);
  });
});
