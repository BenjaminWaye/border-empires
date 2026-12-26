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
});
