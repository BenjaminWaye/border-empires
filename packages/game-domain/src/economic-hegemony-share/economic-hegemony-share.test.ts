import { describe, expect, it } from "vitest";

import {
  economicHegemonyStanding,
  economicIncomeShare,
  totalEconomicIncomePerMinute
} from "./economic-hegemony-share.js";
import { SEASON_VICTORY_ECONOMY_INCOME_SHARE } from "../server-game-constants/server-game-constants.js";

const share = (): number => SEASON_VICTORY_ECONOMY_INCOME_SHARE;

describe("economicHegemonyStanding", () => {
  it("has no leader and no progress on an empty leaderboard", () => {
    const standing = economicHegemonyStanding([], share);
    expect(standing.leaderPlayerId).toBeUndefined();
    expect(standing.conditionMet).toBe(false);
    expect(standing.progress).toBe(0);
    expect(standing.leaderShare).toBe(0);
  });

  it("ignores negative or non-finite incomes in the world total", () => {
    const entries = [
      { id: "a", name: "A", incomePerMinute: 3 },
      { id: "b", name: "B", incomePerMinute: -5 },
      { id: "c", name: "C", incomePerMinute: Number.NaN },
      { id: "d", name: "D", incomePerMinute: 1 }
    ];
    expect(totalEconomicIncomePerMinute(entries)).toBe(4);
    const standing = economicHegemonyStanding(entries, share);
    expect(standing.leaderPlayerId).toBe("a");
    expect(standing.leaderShare).toBeCloseTo(0.75, 10);
    expect(standing.conditionMet).toBe(true);
  });

  it("is met at exactly the required share", () => {
    const entries = [
      { id: "a", name: "A", incomePerMinute: 55 },
      { id: "b", name: "B", incomePerMinute: 45 }
    ];
    expect(economicIncomeShare(55, 100)).toBeCloseTo(0.55, 10);
    expect(economicHegemonyStanding(entries, share).conditionMet).toBe(true);
    expect(economicHegemonyStanding(entries, () => 0.56).conditionMet).toBe(false);
  });
});
