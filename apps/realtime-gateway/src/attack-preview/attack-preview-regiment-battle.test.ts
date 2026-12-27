import { describe, expect, it } from "vitest";
import { REGIMENT_GARRISON_DEFENSE_MULT } from "@border-empires/shared";
import { regimentBattlePreview } from "./attack-preview-regiment-battle.js";

describe("the attack preview's battle odds", () => {
  it("scores no battle where the sim listed no defenders (an Insurgent camp, bare frontier)", () => {
    expect(regimentBattlePreview({ defenders: undefined, floor: 60, garrisoned: true, targetHasActiveFort: false, atkEff: 1, defEff: 1 })).toBeUndefined();
  });

  // Playtest 2026-12-26: the sheet showed the single roll for what the sim fights as a battle.
  it("counts the garrison as a unit and scores each ratio, more regiments winning more often", () => {
    const preview = regimentBattlePreview({ defenders: [100], floor: 60, garrisoned: true, targetHasActiveFort: false, atkEff: 1, defEff: 1 })!;
    expect(preview.units).toBe(2);
    expect(preview.odds.map((o) => [o.ratio, o.regiments])).toEqual([[1, 2], [2, 4], [3, 6], [4, 8]]);
    expect(preview.odds[0]!.winChance).toBeLessThan(preview.odds[1]!.winChance);
  });

  // Owner 2026-12-27: a garrison is 50 soldiers with a bonus, so one regiment wins 40-45% of the time.
  it("gives one regiment 40-45% against a plain garrison, and never sends fewer than the tile's floor takes", () => {
    let seed = 7;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const edge = { atkEff: 10, defEff: 10 * REGIMENT_GARRISON_DEFENSE_MULT };
    const runs = Array.from({ length: 20 }, () => regimentBattlePreview({ defenders: [], floor: 60, garrisoned: true, targetHasActiveFort: false, ...edge, random })!.odds[0]!.winChance);
    const average = runs.reduce((sum, value) => sum + value, 0) / runs.length;
    expect(average).toBeGreaterThanOrEqual(0.4);
    expect(average).toBeLessThanOrEqual(0.45);
    const fort = regimentBattlePreview({ defenders: [], floor: 300, garrisoned: true, targetHasActiveFort: true, ...edge, random })!;
    expect(fort.odds.map((o) => o.regiments)).toEqual([3, 3, 3, 4]);
  });
});
