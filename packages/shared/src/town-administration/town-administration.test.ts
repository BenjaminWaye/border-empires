import { describe, expect, it } from "vitest";
import { townAdministrationCoinPerMinute, townAdministrationCoinPerTownPerDay } from "./town-administration.js";

const totalPerDay = (towns: number): number => townAdministrationCoinPerMinute(towns) * 24 * 60;

// Owner rule 2026-12-28: each further town raises what all of them cost.
describe("town administration", () => {
  it("is free for the first five towns", () => {
    for (const towns of [0, 1, 5]) expect(totalPerDay(towns)).toBe(0);
  });

  it("rises with every further town, for all of them", () => {
    expect(totalPerDay(8)).toBeCloseTo(4.8);
    expect(totalPerDay(37)).toBeCloseTo(236.8);
    expect(totalPerDay(9) - totalPerDay(8)).toBeGreaterThan(totalPerDay(8) - totalPerDay(7));
  });

  it("never costs one town more than 8 Coin a day, under a plain town's 10", () => {
    expect(townAdministrationCoinPerTownPerDay(45)).toBeCloseTo(8);
    expect(totalPerDay(125)).toBeCloseTo(1_000);
  });
});
