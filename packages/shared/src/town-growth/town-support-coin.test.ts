import { describe, expect, it } from "vitest";
import { isInnerSupportRing, townSupportCoinRatios } from "./town-support-coin.js";
import { isPreferredSupportTown } from "./town-support-ring.js";

// Owner rule 2026-11-24: a City's base coin comes from its inner ring, its tier bonus from its outer ring. How the two
// become coin is town-coin.ts's (game-domain), tested there.
describe("townSupportCoinRatios", () => {
  const counts = (innerCurrent: number, innerMax: number, outerCurrent: number, outerMax: number) =>
    ({ innerCurrent, innerMax, supportCurrent: innerCurrent + outerCurrent, supportMax: innerMax + outerMax });

  it("gives each ring its own garrisoned share", () => {
    expect(townSupportCoinRatios(counts(8, 8, 0, 16))).toEqual({ inner: 1, outer: 0 });
    expect(townSupportCoinRatios(counts(4, 8, 8, 16))).toEqual({ inner: 0.5, outer: 0.5 });
  });

  it("counts a ring with no land as held", () => {
    expect(townSupportCoinRatios(counts(0, 0, 0, 0))).toEqual({ inner: 1, outer: 1 });
  });

  it("splits the rings at distance 1", () => {
    expect(isInnerSupportRing(1, -1)).toBe(true);
    expect(isInnerSupportRing(2, 0)).toBe(false);
  });
});

describe("isPreferredSupportTown", () => {
  // Regression: a tile two towns reach went to the lower (x, y), handing a Town's own inner plot to a farther City.
  it("gives a shared plot to the closer town, then to the lower (x, y)", () => {
    expect(isPreferredSupportTown({ x: 12, y: 10, distance: 1 }, { x: 10, y: 10, distance: 2 })).toBe(true);
    expect(isPreferredSupportTown({ x: 10, y: 10, distance: 2 }, { x: 12, y: 10, distance: 1 })).toBe(false);
    expect(isPreferredSupportTown({ x: 9, y: 10, distance: 1 }, { x: 12, y: 10, distance: 1 })).toBe(true);
    expect(isPreferredSupportTown({ x: 9, y: 10, distance: 1 }, undefined)).toBe(true);
  });
});
