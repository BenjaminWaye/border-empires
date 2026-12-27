import { describe, expect, it } from "vitest";
import { fitFlagRegiments, flagRegimentsAfterLoss, flagRegimentsAfterSpend, flagRegimentsStrength, flagRegimentsTotal, sentRegimentCount, type FlagRegiment } from "./flag-regiments.js";

const regiment = (id: string, size = 100): FlagRegiment => ({ id, homeX: 0, homeY: 0, size });

// Owner 2026-12-23: "I want to see the health of each regiment on the flag".
describe("a flag's regiments", () => {
  it("lose an attack's casualties from the ones it sent, by strength", () => {
    // 2 regiments sent (200), 48 lost: 24 each; the third stayed behind.
    expect(flagRegimentsAfterLoss([regiment("a"), regiment("b"), regiment("c")], 48, 200).map((r) => r.size)).toEqual([76, 76, 100]);
    // A hurt regiment takes a smaller share.
    expect(flagRegimentsAfterLoss([regiment("a", 50), regiment("b", 100)], 30, 200).map((r) => r.size)).toEqual([40, 80]);
  });

  it("lose a whole regiment that a single roll spends", () => {
    expect(flagRegimentsAfterLoss([regiment("a"), regiment("b")], 100, 100).map((r) => r.id)).toEqual(["b"]);
  });

  it("never add up to more than the flag holds", () => {
    const trimmed = fitFlagRegiments([regiment("a"), regiment("b")], 130);
    expect(trimmed.map((r) => r.size)).toEqual([100, 30]);
    expect(flagRegimentsTotal(fitFlagRegiments([regiment("a")], 0))).toBe(0);
  });

  // Owner 2026-12-27: AI Houses send regiments to flags that also hold manpower from the pool.
  it("share a loss with the flag's other manpower, which is sent first", () => {
    // 300 loose + 1 regiment, all 400 sent, 200 lost: half of each.
    expect(flagRegimentsAfterSpend([regiment("a")], 400, 200, 400).map((r) => r.size)).toEqual([50]);
    // A 10 manpower frontier tile is paid from the loose manpower.
    expect(flagRegimentsAfterSpend([regiment("a")], 150, 10, 10).map((r) => r.size)).toEqual([100]);
    // A flag of regiments alone pays as before.
    expect(flagRegimentsAfterSpend([regiment("a"), regiment("b")], 200, 48, 200).map((r) => r.size)).toEqual([76, 76]);
  });

  // Review 2026-12-25: an 85-strength regiment could never cover a "1 regiment" need sized as 100.
  it("commit a worn regiment at its own strength, and count it as the one sent", () => {
    const flag = [regiment("a", 85), regiment("b", 40), regiment("c")];
    expect(flagRegimentsStrength(flag, 2)).toBe(125);
    expect(flagRegimentsStrength(flag, 4)).toBeUndefined();
    expect(sentRegimentCount(flag, 85)).toBe(1);
    expect(sentRegimentCount(flag, 125)).toBe(2);
    expect(sentRegimentCount(flag, 15)).toBe(1);
    // Two worn regiments sent (125), 25 lost: only they take it.
    expect(flagRegimentsAfterLoss(flag, 25, 125).map((r) => r.size)).toEqual([68, 32, 100]);
  });
});
