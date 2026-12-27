import { describe, expect, it } from "vitest";
import { regimentBattlePreview } from "./attack-preview-regiment-battle.js";

describe("the attack preview's battle odds", () => {
  it("scores no battle where the sim listed no defenders (no town or AFC in range)", () => {
    expect(regimentBattlePreview({ defenders: undefined, floor: 60, targetHasActiveFort: false, atkEff: 1, defEff: 1 })).toBeUndefined();
  });

  // Playtest 2026-12-26: the sheet showed the single roll for what the sim fights as a battle.
  it("counts the militia as a unit and scores each ratio, more regiments winning more often", () => {
    const preview = regimentBattlePreview({ defenders: [100], floor: 60, targetHasActiveFort: false, atkEff: 1, defEff: 1 })!;
    expect(preview.units).toBe(2);
    expect(preview.odds.map((o) => [o.ratio, o.regiments])).toEqual([[1, 2], [2, 4], [3, 6], [4, 8]]);
    expect(preview.odds[0]!.winChance).toBeLessThan(preview.odds[1]!.winChance);
  });

  // Playtest 2026-12-27: 91% on the tile, 86% on the sheet for the same battle, and 85% for twice the regiments.
  it("reads the same every time, and never lower for more regiments", () => {
    for (const edge of [0.64, 0.77, 0.9, 1.1]) {
      const score = () => regimentBattlePreview({ defenders: [100], floor: 60, targetHasActiveFort: false, atkEff: edge, defEff: 1 })!.odds.map((o) => o.winChance);
      const odds = score();
      expect(score()).toEqual(odds);
      expect([...odds].sort((a, b) => a - b)).toEqual(odds);
    }
  });

  // Owner 2026-12-27: a fort's militia is a town's, and the sheet counts the regiments the flag really sends:
  // never fewer than the fort's own attack cost (muster-regiment-sizing.ts).
  it("never offers fewer regiments than a fort's attack cost, and gives an empty Thunder Bastion a chance", () => {
    const preview = regimentBattlePreview({ defenders: [], floor: 960, targetHasActiveFort: true, atkEff: 0.67, defEff: 6.5 })!;
    expect(preview.odds.map((o) => o.regiments)).toEqual([10, 10, 10, 10]);
    expect(preview.odds[0]!.winChance).toBeGreaterThan(0.9);
  });
});
