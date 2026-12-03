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

  it("groups a number followed by a prose comma, and long digit runs without losing precision", () => {
    expect(readableVictoryLabel("Need 55979, then hold for 24h")).toBe("Need 55,979, then hold for 24h");
    expect(readableVictoryLabel("12345678901234567890")).toBe("12,345,678,901,234,567,890");
    expect(readableVictoryLabel("5000")).toBe("5,000");
  });

  // Safari before 16.4 (the iOS app supports iOS 15) throws on lookbehind when the module loads.
  it("uses no regex lookbehind", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("./client-victory-labels.ts", import.meta.url), "utf8");
    expect(source.replace(/\/\/.*$/gm, "")).not.toMatch(/\(\?<[!=]/);
  });
});
