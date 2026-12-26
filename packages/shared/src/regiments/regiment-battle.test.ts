import { describe, expect, it } from "vitest";
import { fightRegimentBattle, parseRegimentBattleReport, regimentBattleWinChance } from "./regiment-battle.js";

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
    const outcome = fightRegimentBattle({ attackerStrength: 60, defenders: [{ id: "militia", strength: 36 }, { id: "r1", strength: 100 }, { id: "r2", strength: 100 }], frontage: 3, edge: 0.7 }, fixed(0.5));
    expect(outcome.attackerWon).toBe(false);
    expect(outcome.broke).toBe("ATTACKER");
    expect(outcome.rounds.length).toBeLessThanOrEqual(10);
  });

  it("only the front fights: reserves outside the frontage take no losses that round", () => {
    const outcome = fightRegimentBattle({ attackerStrength: 100, defenders: [{ id: "militia", strength: 0 }, { id: "a", strength: 100 }, { id: "b", strength: 100 }, { id: "c", strength: 100 }], frontage: 2, edge: 1 }, fixed(0.5));
    expect(outcome.defenderLosses.c).toBeUndefined();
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
