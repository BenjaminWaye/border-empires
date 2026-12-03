import { describe, expect, it } from "vitest";
import { readableVictoryLabel } from "./client-victory-labels.js";

// UI review 2026-12-03: Ranks read "Need 55979 realm-controlled land tiles" and "1/55979".
describe("readable victory labels", () => {
  it("groups the digits of large whole numbers", () => {
    expect(readableVictoryLabel("Need 55979 realm-controlled land tiles (66%) and be the realm's top liege"))
      .toBe("Need 55,979 realm-controlled land tiles (66%) and be the realm's top liege");
    expect(readableVictoryLabel("Need at least 1000 gross coin/day and 33% lead")).toBe("Need at least 1,000 gross coin/day and 33% lead");
    expect(readableVictoryLabel("1/55979 alliance-controlled land · leader 1 tiles")).toBe("1/55,979 alliance-controlled land · leader 1 tiles");
  });

  it("keeps decimals, short numbers and already-grouped numbers as they are", () => {
    expect(readableVictoryLabel("1234.5 gross coin/day vs 16.0")).toBe("1,234.5 gross coin/day vs 16.0");
    expect(readableVictoryLabel("1/200 towns")).toBe("1/200 towns");
    expect(readableVictoryLabel("Need 43 garrisoned docks (55% of world docks)")).toBe("Need 43 garrisoned docks (55% of world docks)");
    expect(readableVictoryLabel("12,500 tiles")).toBe("12,500 tiles");
    expect(readableVictoryLabel(undefined)).toBe("");
  });
});
