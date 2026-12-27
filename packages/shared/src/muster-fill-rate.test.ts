import { describe, expect, it } from "vitest";
import { MUSTER_BASE_RATE_PER_MIN, MUSTER_FULL_RESERVE_MINUTES, musterFillRatePerMin } from "./index.js";

describe("musterFillRatePerMin", () => {
  it("keeps the base rate for small Houses", () => {
    for (const reserve of [0, 1_350, 3_999]) expect(musterFillRatePerMin(reserve, 0)).toBe(MUSTER_BASE_RATE_PER_MIN);
  });

  it("stages the larger of cap and pool in about one visit", () => {
    expect(11_000 / musterFillRatePerMin(1_350, 11_000)).toBe(MUSTER_FULL_RESERVE_MINUTES);
    expect(11_000 / musterFillRatePerMin(11_000, 200)).toBe(MUSTER_FULL_RESERVE_MINUTES);
  });

  it("does not move with a trickle into the pool, which would re-send idle flags every tick", () => {
    expect(musterFillRatePerMin(1_350, 11_001)).toBe(musterFillRatePerMin(1_350, 11_900));
  });
});
