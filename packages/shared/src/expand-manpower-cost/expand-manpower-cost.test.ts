import { describe, expect, it } from "vitest";
import { EXPAND_MANPOWER_COST, WORLD_WIDTH } from "../config.js";
import { expandDistanceToNearestAnchor, expandManpowerCostAt, expandManpowerCostForClaim, expandManpowerCostForDistance } from "./expand-manpower-cost.js";

describe("expandManpowerCostForDistance", () => {
  it("is the same however far from home (owner decision 2026-12-31)", () => {
    for (const distance of [0, 3, 4, 20, 200]) expect(expandManpowerCostForDistance(distance)).toBe(EXPAND_MANPOWER_COST);
  });

  it("halves the whole price for Expansion Doctrine", () => {
    expect(expandManpowerCostForDistance(1, 0.5)).toBe(EXPAND_MANPOWER_COST / 2);
    expect(expandManpowerCostForDistance(40, 0.5)).toBe(EXPAND_MANPOWER_COST / 2);
  });
});

describe("expandManpowerCostAt", () => {
  const anchors = [{ x: 10, y: 10 }, { x: 40, y: 10 }];

  it("measures from the nearest anchor, and charges the same there as anywhere", () => {
    expect(expandDistanceToNearestAnchor(20, 10, anchors)).toBe(10);
    expect(expandManpowerCostAt(25, 12, anchors)).toBe(EXPAND_MANPOWER_COST);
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

  it("prices a claim beside your land and a crossing the same", () => {
    for (const from of [undefined, { x: 19, y: 10 }, { x: 14, y: 10 }]) {
      expect(expandManpowerCostForClaim({ x: 20, y: 10 }, anchors, 1, from)).toBe(EXPAND_MANPOWER_COST);
      expect(expandManpowerCostForClaim({ x: 20, y: 10 }, anchors, 0.5, from)).toBe(EXPAND_MANPOWER_COST / 2);
    }
  });
});
