import { describe, expect, it } from "vitest";
import { parseAfcCombatFacts } from "@border-empires/sim-protocol";
import { attackPreviewResult } from "./attack-preview.js";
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

  it("says what a win costs at each ratio, never more than is sent", () => {
    for (const { regiments, winChance, winCost } of regimentBattlePreview({ defenders: [100], floor: 60, garrisoned: true, targetHasActiveFort: false, atkEff: 1, defEff: 1 })!.odds) {
      expect(winChance).toBeGreaterThan(0);
      expect(winCost!.low).toBeGreaterThan(0);
      expect(winCost!.high).toBeGreaterThan(winCost!.low);
      expect(winCost!.high).toBeLessThan(regiments * 100);
    }
    expect(regimentBattlePreview({ defenders: [100, 100, 100], floor: 60, garrisoned: true, targetHasActiveFort: false, atkEff: 1, defEff: 50 })!.odds[0]).toEqual({ ratio: 1, regiments: 4, winChance: 0 });
  });

  // Six-player playtest 2027-01-01 (pt-predator): 43% for six regiments, and three to send.
  it("scores the numbers between the ratios too, a few at most", () => {
    const preview = regimentBattlePreview({ defenders: [100], floor: 60, garrisoned: true, targetHasActiveFort: false, atkEff: 1, defEff: 1 })!;
    expect(preview.between.map((o) => o.regiments)).toEqual([3, 5, 7]);
    expect(preview.between[0]!.winChance).toBeGreaterThan(preview.odds[0]!.winChance);
    expect(regimentBattlePreview({ defenders: [100, 100, 100], floor: 60, garrisoned: true, targetHasActiveFort: false, atkEff: 1, defEff: 1 })!.between).toHaveLength(4);
  });

  // Owner 2026-12-31: a flag on another side and experienced regiments must be in the odds, or the plan is a guess.
  it("raises the odds for a flank and for veterans, and says it was flanked", async () => {
    const odds = async (flags: unknown[], defenders: number[] = [100]) => {
      const facts = parseAfcCombatFacts(JSON.stringify({ factoryEquivalents: { titanium: 0, umbrite: 0 }, regimentsOn: true, regimentFlags: flags, targetRegimentDefenders: defenders }))!;
      const tiles = [{ x: 4, y: 5, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED" }, { x: 5, y: 5, terrain: "LAND", ownerId: "e", ownershipState: "SETTLED" }];
      const result = await attackPreviewResult("p", tiles as never, undefined, { fromX: 4, fromY: 5, toX: 5, toY: 5 }, [], [], undefined, undefined, async () => facts);
      return (result as { regimentBattle?: { flanked: boolean; regiments: number; strength: number; odds: Array<{ winChance: number }> } }).regimentBattle!;
    };
    const plain = { x: 4, y: 5, regiments: [{ size: 100, wins: 0 }, { size: 100, wins: 0 }] };
    const alone = await odds([plain]);
    const flanked = await odds([plain, { x: 7, y: 5, regiments: [{ size: 100, wins: 0 }] }]);
    const veterans = await odds([{ ...plain, regiments: plain.regiments.map((r) => ({ ...r, wins: 8 })) }]);
    expect(alone).toMatchObject({ flanked: false, regiments: 1, strength: 100 });
    expect(flanked.flanked).toBe(true);
    expect(flanked.odds[0]!.winChance).toBeGreaterThan(alone.odds[0]!.winChance);
    expect(veterans.odds[0]!.winChance).toBeGreaterThan(alone.odds[0]!.winChance);
  });

  // Playtest 2026-12-27: 91% on the tile, 86% on the sheet for the same battle, and 85% for twice the regiments.
  it("reads the same every time, and never lower for more regiments", () => {
    for (const edge of [0.64, 0.77, 0.9, 1.1]) {
      const score = () => regimentBattlePreview({ defenders: [100], floor: 60, garrisoned: true, targetHasActiveFort: false, atkEff: edge, defEff: 1 })!.odds.map((o) => o.winChance);
      const odds = score();
      expect(score()).toEqual(odds);
      expect([...odds].sort((a, b) => a - b)).toEqual(odds);
    }
  });

  // Owner 2026-12-27: a garrison is 50 soldiers with a bonus, so one regiment wins 40-45% of the time.
  it("gives one regiment 40-45% against a plain garrison", () => {
    const [light] = regimentBattlePreview({ defenders: [], floor: 60, garrisoned: true, targetHasActiveFort: false, atkEff: 10, defEff: 13 })!.odds;
    expect(light!.regiments).toBe(1);
    expect(light!.winChance).toBeGreaterThanOrEqual(0.4);
    expect(light!.winChance).toBeLessThanOrEqual(0.45);
  });

  // Owner 2026-12-27: a fort's garrison is a town's, and the sheet counts the regiments the flag really sends:
  // never fewer than the fort's own attack cost (muster-regiment-sizing.ts).
  it("never offers fewer regiments than a fort's attack cost, and gives an empty Thunder Bastion a chance", () => {
    const preview = regimentBattlePreview({ defenders: [], floor: 960, garrisoned: true, targetHasActiveFort: true, atkEff: 0.67, defEff: 6.5 })!;
    expect(preview.odds.map((o) => o.regiments)).toEqual([10, 10, 10, 10]);
    expect(preview.odds[0]!.winChance).toBeGreaterThan(0.9);
  });

  // Owner 2026-12-27: every fort has the same x2 wall, and a Dread Tower only breaks walls. The sheet must score the
  // sim's fight, so the switch travels with the sim's combat facts.
  it("scores a fort's wall and a Dread Tower by the regiment rules when the sim says regiments are on", async () => {
    const edge = async (regimentsOn: boolean, extra: { fort?: string; dread?: boolean }) => {
      const factoryEquivalents = { titanium: 0, umbrite: 0 };
      const facts = parseAfcCombatFacts(JSON.stringify({ factoryEquivalents, ...(regimentsOn ? { regimentsOn: true } : {}) }))!;
      const tiles = [
        { x: 4, y: 5, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED", ...(extra.dread ? { siegeBatteryJson: JSON.stringify({ ownerId: "p", status: "active", variant: "DREAD_TOWER" }) } : {}) },
        { x: 5, y: 5, terrain: "LAND", ownerId: "e", ownershipState: "SETTLED", ...(extra.fort ? { fortJson: JSON.stringify({ ownerId: "e", status: "active", variant: extra.fort }) } : {}) }
      ];
      const result = await attackPreviewResult("p", tiles as never, undefined, { fromX: 4, fromY: 5, toX: 5, toY: 5 }, [], [], undefined, undefined, async () => facts);
      return Number(result.atkEff) / Number(result.defEff);
    };
    const open = await edge(true, {});
    expect(open / (await edge(true, { fort: "THUNDER_BASTION" }))).toBeCloseTo(2, 5);
    expect(open / (await edge(true, { fort: "THUNDER_BASTION", dread: true }))).toBeCloseTo(1.2, 5);
    expect(await edge(true, { dread: true })).toBeCloseTo(open, 5);
    expect((await edge(false, { dread: true })) / open).toBeCloseTo(2, 5);
  });
});
