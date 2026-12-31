import { describe, expect, it } from "vitest";
import { summedBonusMultiplierForPlayer } from "./summed-bonus.js";

describe("summedBonusMultiplierForPlayer", () => {
  it("adds doctrine bonuses together instead of multiplying them", () => {
    const player = { techIds: [], domainIds: ["provincial-governors", "treasury-state", "enduring-realm"] };
    // +25%, +20% and +15%; multiplied they would be 1.725.
    expect(summedBonusMultiplierForPlayer(player, "townGoldOutputMult")).toBeCloseTo(1.6);
  });

  it("is 1 for a House with none, and skips ids it doesn't know", () => {
    expect(summedBonusMultiplierForPlayer({ techIds: ["no-such-tech"] }, "townGoldOutputMult")).toBe(1);
  });
});
