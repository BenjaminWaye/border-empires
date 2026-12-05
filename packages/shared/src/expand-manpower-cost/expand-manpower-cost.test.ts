import { describe, expect, it } from "vitest";
import { EXPAND_MANPOWER_COST, WORLD_WIDTH } from "../config.js";
import { expandDistanceToNearestAnchor, expandManpowerCostAt, expandManpowerCostForClaim, expandManpowerCostForDistance } from "./expand-manpower-cost.js";

describe("expandManpowerCostForDistance", () => {
  it("is the base price up to 3 tiles from home", () => {
    for (const distance of [0, 1, 2, 3]) expect(expandManpowerCostForDistance(distance)).toBe(EXPAND_MANPOWER_COST);
  });

  it("adds 5 per tile beyond that", () => {
    expect(expandManpowerCostForDistance(4)).toBe(15);
    expect(expandManpowerCostForDistance(6)).toBe(25);
    expect(expandManpowerCostForDistance(10)).toBe(45);
    expect(expandManpowerCostForDistance(20)).toBe(95);
  });

  it("scales only the surcharge by the per-tile multiplier, floored", () => {
    expect(expandManpowerCostForDistance(10, 0.5)).toBe(27);
    expect(expandManpowerCostForDistance(3, 0.5)).toBe(EXPAND_MANPOWER_COST);
  });
});

describe("expandManpowerCostAt", () => {
  const anchors = [{ x: 10, y: 10 }, { x: 40, y: 10 }];

  it("measures from the nearest anchor", () => {
    expect(expandDistanceToNearestAnchor(20, 10, anchors)).toBe(10);
    expect(expandManpowerCostAt(36, 12, anchors)).toBe(15);
  });

  it("wraps around the world edge", () => {
    expect(expandDistanceToNearestAnchor(WORLD_WIDTH - 2, 10, [{ x: 1, y: 10 }])).toBe(3);
  });

  it("charges the base price when the House has no anchor", () => {
    expect(expandManpowerCostAt(5, 5, [])).toBe(EXPAND_MANPOWER_COST);
  });
});

describe("expandManpowerCostForClaim", () => {
  const anchors = [{ x: 10, y: 10 }];

  it("prices an adjacent claim by its target's distance from home", () => {
    expect(expandManpowerCostForClaim({ x: 20, y: 10 }, anchors, 1, { x: 19, y: 10 })).toBe(45);
    expect(expandManpowerCostForClaim({ x: 20, y: 10 }, anchors)).toBe(45);
  });

  it("prices a non-adjacent (crossing) claim at the base price", () => {
    expect(expandManpowerCostForClaim({ x: 20, y: 10 }, anchors, 1, { x: 14, y: 10 })).toBe(EXPAND_MANPOWER_COST);
  });
});
