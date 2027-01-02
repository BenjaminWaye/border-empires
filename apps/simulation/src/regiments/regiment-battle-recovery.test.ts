import { describe, expect, it } from "vitest";
import { createLocksFromInitialState } from "../runtime-hydration.js";

// A battle between regiments is fought when the attack is rolled and its losses applied when it resolves; a lock
// still in flight across a restart must keep the battle, or it would charge the attacker's full commitment and
// leave the defending regiments untouched.
describe("a recovered lock keeps its battle", () => {
  it("passes the regiment battle through recovery", () => {
    const battle = { attackerWon: false, winChance: 0.2, rounds: 3, attackerStart: 300, attackerLoss: 90, defenderStart: 136, militia: 36, regimentLosses: { r1: 30 }, regimentIds: ["r1"], militiaLoss: 10 };
    const locks = createLocksFromInitialState({
      tiles: [],
      activeLocks: [{
        commandId: "attack-1", playerId: "attacker", actionType: "ATTACK", originX: 5, originY: 5, targetX: 6, targetY: 5,
        originKey: "5,5", targetKey: "6,5", resolvesAt: 10_000,
        combatResolutionJson: JSON.stringify({ result: { attackerWon: false, atkEff: 1, defEff: 1, winChance: 0.2 }, regimentBattle: battle })
      }]
    });
    expect([...locks.values()][0]?.combatResolution?.regimentBattle).toEqual(battle);
  });
});
