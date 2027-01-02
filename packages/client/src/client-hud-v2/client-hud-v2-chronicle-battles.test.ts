import type { PersonalActivityCard } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { ownBattles, ownBattlesLine } from "./client-hud-v2-chronicle-battles.js";

const combat = (extra: Partial<Extract<PersonalActivityCard, { kind: "COMBAT" }>>): PersonalActivityCard => ({
  kind: "COMBAT", id: "c", occurredAt: 100, attackerId: "me", defenderId: "barbarian-1", attackerWon: true, manpowerLoss: 30,
  x: 1, y: 1, pillagedGold: 0, defenderGoldLoss: 0, targetWasSettled: false, ...extra
});
const push: PersonalActivityCard = {
  kind: "COMBAT_GROUP", id: "g", occurredAt: 120, role: "ATTACKER", counterpartyPlayerId: "ai-1", attempts: 4, captures: 3,
  originsSeized: 0, manpowerLoss: 75, pillagedGold: 0, defenderGoldLoss: 0, x: 2, y: 2
};

// Six-player playtest 2026-12-30 (pt-grandparent): "What it did not tell me was how the fight went."
describe("the Chronicle's own battles", () => {
  it("adds up single fights and pushes, leaving out defences, open land and what was already seen", () => {
    const cards = [combat({}), push, combat({ attackerId: "ai-1", defenderId: "me" }), combat({ defenderId: undefined }), combat({ occurredAt: 10 })];
    expect(ownBattles(cards, "me", 50)).toEqual({ fought: 5, won: 4, cost: 105 });
  });

  it("says how they went and what they cost", () => {
    expect(ownBattlesLine({ fought: 0, won: 0, cost: 0 })).toBeUndefined();
    expect(ownBattlesLine({ fought: 1, won: 1, cost: 0 })).toBe("Your regiments won their attack, without a loss.");
    expect(ownBattlesLine({ fought: 3, won: 3, cost: 105.2 })).toBe("Your regiments won all 3 attacks, at a cost of 105 strength.");
    expect(ownBattlesLine({ fought: 5, won: 4, cost: 1_265 })).toBe("Your regiments won 4 of 5 attacks, at a cost of 1,265 strength.");
  });
});
