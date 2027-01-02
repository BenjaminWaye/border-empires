import { describe, expect, it } from "vitest";
import { fightRegimentBattle, garrisonUnit, parseRegimentBattleReport, regimentBattleWinChance } from "./regiment-battle.js";

// Battles between regiments (owner 2026-12-23, option C).
const fixed = (value: number) => () => value;

describe("fightRegimentBattle", () => {
  const militia = garrisonUnit(true);
  const held = (count: number) => [militia, ...Array.from({ length: count }, (_, i) => ({ id: `r${i}`, strength: 100 }))];
  it("lets the far larger side win and costs the winner less", () => {
    const outcome = fightRegimentBattle({ attackerStrength: 600, defenders: [{ id: "militia", strength: 50 }], frontage: 2, edge: 1 }, fixed(0.5));
    expect(outcome.attackerWon).toBe(true);
    expect(outcome.broke).toBe("DEFENDER");
    expect(outcome.attackerLoss).toBeLessThan(600);
    expect(outcome.defenderLosses.militia).toBeGreaterThan(0);
  });

  it("breaks a small attack against regiments and stops after the last round at the latest", () => {
    const outcome = fightRegimentBattle({ attackerStrength: 60, defenders: [garrisonUnit(true), { id: "r1", strength: 100 }, { id: "r2", strength: 100 }], frontage: 3, edge: 0.7 }, fixed(0.5));
    expect(outcome.attackerWon).toBe(false);
    expect(outcome.broke).toBe("ATTACKER");
    expect(outcome.rounds.length).toBeLessThanOrEqual(30);
  });

  // Round 20 (pt-predator): 338 of 338 lost at 87%, "your morale broke", and nobody had run.
  it("lets a quarter of a routed attacker get away, and never changes who wins", () => {
    const outcome = fightRegimentBattle({ attackerStrength: 338, defenders: held(3), frontage: 3, edge: 0.4 }, fixed(0.5));
    expect(outcome.broke).toBe("ATTACKER");
    expect(outcome.attackerLoss).toBeCloseTo(338 * 0.75, 0);
    const counts = outcome.rounds.map((round) => round.attacker);
    expect(counts.at(-1)).toBeCloseTo(338 * 0.25, 0);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });

  it("only the front fights: reserves outside the frontage take no losses that round", () => {
    const outcome = fightRegimentBattle({ attackerStrength: 100, defenders: [{ id: "militia", strength: 0 }, { id: "a", strength: 100 }, { id: "b", strength: 100 }, { id: "c", strength: 100 }], frontage: 2, edge: 1 }, fixed(0.5));
    expect(outcome.defenderLosses.c).toBeUndefined();
  });

  // Owner 2026-12-27: Extra and Double read "same as normal", which "doesn't sound good".
  /** The odds at 1:1, 2:1, 3:1 and 4:1 against a fort on open land (0.77), its wall at `wall`. */
  const fortOdds = (count: number, wall: number) =>
    [1, 2, 3, 4].map((ratio) => regimentBattleWinChance({ attackerStrength: ratio * (count + 1) * 100, defenders: held(count), frontage: 3, edge: 0.77 / wall }, 2_000)) as [number, number, number, number];

  // Owner 2026-12-27: "I don't like the 0% for fort even with double the army", "Equal army has 0% with Dread
  // Tower??" and "100% with Dread tower seems like it would be pointless to even have the fort".
  it.each([["Fort", 3], ["Titanium Bastion", 4], ["Thunder Bastion", 9]])("gives twice the army a chance at a full %s, and an equal one with a Dread Tower", (_name, count) => {
    const walled = fortOdds(count, 2);
    const breached = fortOdds(count, 1.2);
    expect(walled[1]).toBeGreaterThan(0.08);
    expect(breached[0]).toBeGreaterThan(0.08);
    expect(breached[1]).toBeGreaterThan(0.5);
    expect(breached[1]).toBeLessThan(0.8);
    for (const odds of [walled, breached]) {
      expect(odds[1] - odds[0]).toBeGreaterThan(0.05);
      expect(odds[2] - odds[1]).toBeGreaterThan(0.05);
      expect(odds[3] - odds[2]).toBeGreaterThan(0.03);
      expect(odds[3]).toBeLessThan(1);
    }
  });

  it("never makes a town easier to take by adding a regiment", () => {
    const equalArmy = [1, 2, 3].map((count) => regimentBattleWinChance({ attackerStrength: 2 * (count + 1) * 100, defenders: held(count), frontage: 2, edge: 0.64 }, 2_000)) as [number, number, number];
    expect(equalArmy[1]).toBeLessThan(equalArmy[0]);
    expect(equalArmy[2]).toBeLessThan(equalArmy[1]);
  });

  it("defending behind walls stays cheaper than attacking", () => {
    let attackerLoss = 0;
    let defenderLoss = 0;
    for (let i = 0; i < 500; i += 1) {
      const outcome = fightRegimentBattle({ attackerStrength: 800, defenders: held(3), frontage: 3, edge: 0.77 / 1.2 });
      attackerLoss += outcome.attackerLoss;
      defenderLoss += Object.values(outcome.defenderLosses).reduce((sum, loss) => sum + loss, 0);
    }
    expect(attackerLoss).toBeGreaterThan(defenderLoss * 1.1);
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
