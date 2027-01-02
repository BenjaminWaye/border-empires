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
    expect(flagRegimentsStrength(flag, 2)).toBe(185);
    expect(flagRegimentsStrength(flag, 4)).toBeUndefined();
    expect(sentRegimentCount(flag, 100)).toBe(1);
    expect(sentRegimentCount(flag, 185)).toBe(2);
    expect(sentRegimentCount(flag, 225)).toBe(3);
    // The two strongest sent (185), 37 lost: only they take it.
    expect(flagRegimentsAfterLoss(flag, 37, 185).map((r) => r.size)).toEqual([68, 40, 80]);
  });

  // Six-player playtest 2026-12-29, pt-predator: 96% on the sheet, 50% in the fight. The attack's own land had worn
  // the front two regiments to 105, and those two were sent while whole ones stood behind them.
  it("pay for open land with the most worn regiment, so an attack's battle still gets whole ones", () => {
    let flag = [regiment("a"), regiment("b"), regiment("c"), regiment("d")];
    for (let tile = 0; tile < 7; tile += 1) flag = flagRegimentsAfterSpend(flag, flagRegimentsTotal(flag), 15, 15);
    // 105 of land: one worn down to 30, 35 off the next.
    expect(flag.map((r) => r.size)).toEqual([100, 100, 65, 30]);
    expect(flagRegimentsStrength(flag, 2)).toBe(200);
  });

  // Round 21 (pt-warlord): 27 tiles of walking used up two of seven regiments, taken for a battle's losses.
  it("lose none to walking while another can pay", () => {
    let flag = ["a", "b", "c", "d", "e", "f", "g"].map((id) => regiment(id));
    for (let tile = 0; tile < 27; tile += 1) flag = flagRegimentsAfterSpend(flag, flagRegimentsTotal(flag), 10, 10);
    expect(flag).toHaveLength(7);
    expect(flagRegimentsTotal(flag)).toBe(430);
    expect(flagRegimentsStrength(flag, 3)).toBe(300);
    // Worn through, the last of them pays.
    expect(flagRegimentsAfterSpend([regiment("a", 30), regiment("b", 5)], 35, 10, 10)).toEqual([regiment("a", 25)]);
  });
});
