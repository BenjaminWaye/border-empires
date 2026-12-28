import { describe, expect, it } from "vitest";
import { manufactoryGoldProductionMultiplier } from "../server-game-constants/server-game-constants.js";
import { plainTownCoinPerMinute, townCoinBonusMultiplier, townFlatCoinPerMinute } from "./town-coin.js";

const none = { tierMultiplier: 1, outerRatio: 1, connectedTownBonus: 0, manufactoryMultiplier: 1 };
const perDay = (perMinute: number): number => perMinute * 24 * 60;

describe("town coin", () => {
  it("leaves a plain town, and a town with a single bonus, as they were", () => {
    expect(perDay(plainTownCoinPerMinute(1, 1))).toBeCloseTo(10);
    expect(townCoinBonusMultiplier(none)).toBe(1);
    expect(townCoinBonusMultiplier({ ...none, connectedTownBonus: 0.5 })).toBe(1.5);
    expect(townCoinBonusMultiplier({ ...none, tierMultiplier: 1.25 })).toBe(1.25);
  });

  // Regression (production, 2026-09-17): the bonuses multiplied each other, so 37 towns made 2,296 Coin a day.
  it("adds a developed town's bonuses together", () => {
    const manufactoryMultiplier = manufactoryGoldProductionMultiplier(5, true); // 2.75
    const bonus = townCoinBonusMultiplier({ tierMultiplier: 2.1, outerRatio: 1, connectedTownBonus: 1.2, manufactoryMultiplier, firstThreeTownMultiplier: 1.5 });
    expect(bonus).toBeCloseTo(1 + 1.1 + 1.2 + 1.75 + 0.5);
    expect(perDay(plainTownCoinPerMinute(1, 1) * bonus + townFlatCoinPerMinute(5))).toBeCloseTo(75.5);
  });

  // Owner rule 2026-11-24: growing into a City never lowers a town's coin, however little of the new ring is held.
  it("scales only the tier bonus by the outer ring", () => {
    expect(townCoinBonusMultiplier({ ...none, tierMultiplier: 1.25, outerRatio: 0 })).toBe(1);
    expect(townCoinBonusMultiplier({ ...none, tierMultiplier: 1.25, outerRatio: 0.5 })).toBeCloseTo(1.125);
  });
});
