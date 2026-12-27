import { describe, expect, it } from "vitest";
import { REGIMENT_MILITIA_STRENGTH, fightRegimentBattle, parseRegimentBattleReport, regimentBattleWinChance } from "./regiment-battle.js";

// Battles between regiments (owner 2026-12-23, option C).
const fixed = (value: number) => () => value;

describe("fightRegimentBattle", () => {
  it("lets the far larger side win and costs the winner less", () => {
    const outcome = fightRegimentBattle({ attackerStrength: 600, defenders: [{ id: "militia", strength: 50 }], frontage: 2, edge: 1 }, fixed(0.5));
    expect(outcome.attackerWon).toBe(true);
    expect(outcome.broke).toBe("DEFENDER");
    expect(outcome.attackerLoss).toBeLessThan(600);
    expect(outcome.defenderLosses.militia).toBeGreaterThan(0);
  });

  it("breaks a small attack against regiments and stops after the last round at the latest", () => {
    const outcome = fightRegimentBattle({ attackerStrength: 60, defenders: [{ id: "militia", strength: REGIMENT_MILITIA_STRENGTH }, { id: "r1", strength: 100 }, { id: "r2", strength: 100 }], frontage: 3, edge: 0.7 }, fixed(0.5));
    expect(outcome.attackerWon).toBe(false);
    expect(outcome.broke).toBe("ATTACKER");
    expect(outcome.rounds.length).toBeLessThanOrEqual(10);
  });

  it("only the front fights: reserves outside the frontage take no losses that round", () => {
    const outcome = fightRegimentBattle({ attackerStrength: 100, defenders: [{ id: "militia", strength: 0 }, { id: "a", strength: 100 }, { id: "b", strength: 100 }, { id: "c", strength: 100 }], frontage: 2, edge: 1 }, fixed(0.5));
    expect(outcome.defenderLosses.c).toBeUndefined();
  });

  // Owner 2026-12-27: Extra and Double read "same as normal", which "doesn't sound good".
  it("makes each step of effort pay against a town with a regiment", () => {
    const defenders = [{ id: "militia", strength: REGIMENT_MILITIA_STRENGTH }, { id: "a", strength: 100 }];
    const [light, normal, extra, double] = [1, 2, 3, 4].map((ratio) => regimentBattleWinChance({ attackerStrength: ratio * 200, defenders, frontage: 2, edge: 0.67 }, 2_000)) as [number, number, number, number];
    expect(light).toBeLessThan(0.1);
    expect(normal).toBeGreaterThan(0.65);
    expect(extra - normal).toBeGreaterThan(0.07);
    expect(double - extra).toBeGreaterThan(0.04);
    expect(double).toBeLessThan(1);
  });

  it("still can't be won by numbers alone against a full fort", () => {
    const defenders = [{ id: "militia", strength: REGIMENT_MILITIA_STRENGTH }, ...["a", "b", "c"].map((id) => ({ id, strength: 100 }))];
    expect(regimentBattleWinChance({ attackerStrength: 1_600, defenders, frontage: 3, edge: 0.67 / 2.5 }, 2_000)).toBeLessThan(0.05);
  });

  // Owner 2026-12-27, on bastions no army could take: "0% doesn't sound good?" Edges: a town's 0.67 over the fort's multiplier.
  const militia = { id: "militia", strength: REGIMENT_MILITIA_STRENGTH };
  it.each([["Fort", 2.5, 3], ["Titanium Bastion", 4, 5], ["Thunder Bastion", 6.5, 10]])("lets an empty %s fall without siege engines, and one with a regiment fall to a Dread Tower", (_name, mult, floorRegiments) => {
    const strength = (units: number) => Math.max(floorRegiments, 4 * units) * 100;
    expect(regimentBattleWinChance({ attackerStrength: strength(1), defenders: [militia], frontage: 3, edge: 0.67 / mult })).toBeGreaterThan(0.9);
    const held = { attackerStrength: strength(2), defenders: [militia, { id: "a", strength: 100 }], frontage: 3 };
    expect(regimentBattleWinChance({ ...held, edge: (0.67 * 2) / mult })).toBeGreaterThan(0.3);
    expect(regimentBattleWinChance({ ...held, edge: 0.67 / mult })).toBeLessThan(0.55);
  });

  it("wears a full Thunder Bastion down: a failed assault still costs it regiments", () => {
    const defenders = [militia, ...Array.from({ length: 9 }, (_, i) => ({ id: `r${i}`, strength: 100 }))];
    const outcome = fightRegimentBattle({ attackerStrength: 4_000, defenders, frontage: 3, edge: (0.67 * 2) / 6.5 }, fixed(0.5));
    expect(outcome.attackerWon).toBe(false);
    const lost = Object.entries(outcome.defenderLosses).reduce((sum, [id, loss]) => sum + (id === "militia" ? 0 : loss), 0);
    expect(lost).toBeGreaterThan(200);
  });

  it("a better edge wins more often", () => {
    const input = { attackerStrength: 120, defenders: [{ id: "militia", strength: 100 }], frontage: 2 };
    expect(regimentBattleWinChance({ ...input, edge: 1.5 }, 400)).toBeGreaterThan(regimentBattleWinChance({ ...input, edge: 0.5 }, 400));
  });
});

describe("parseRegimentBattleReport", () => {
  it("keeps a whole report and drops a malformed one", () => {
    const report = { id: "b", at: 1, x: 2, y: 3, side: "DEFENDER", won: true, rounds: 4, attackerStart: 300, attackerLoss: 90, defenderStart: 236, defenderLoss: 60, militia: 36, regiments: 2, regimentsLost: 0 };
    expect(parseRegimentBattleReport(report)).toEqual(report);
    expect(parseRegimentBattleReport({ ...report, side: "X" })).toBeUndefined();
    expect(parseRegimentBattleReport({ ...report, rounds: "4" })).toBeUndefined();
  });
});
