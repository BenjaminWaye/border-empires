import { describe, expect, it } from "vitest";
import { fitFlagRegiments, flagRegimentsAfterLoss, flagRegimentsTotal, type FlagRegiment } from "./flag-regiments.js";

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
});
