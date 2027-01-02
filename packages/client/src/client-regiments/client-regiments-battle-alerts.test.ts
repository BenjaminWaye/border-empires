// @vitest-environment happy-dom
import type { RegimentBattleReport } from "@border-empires/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { announceRegimentBattles, regimentBattleAlert } from "./client-regiments-battle-alerts.js";

// Owner 2026-12-23: battles between regiments tell both Houses what happened.
const report = (overrides: Partial<RegimentBattleReport> = {}): RegimentBattleReport => ({
  id: "battle:5,5:1", at: 1, x: 5, y: 5, side: "ATTACKER", won: true, rounds: 4,
  attackerStart: 400, attackerLoss: 120, defenderStart: 236, defenderLoss: 176, militia: 36, regiments: 2, regimentsLost: 1, ...overrides
});

describe("battle alerts", () => {
  beforeEach(() => window.localStorage.clear());

  it("words a battle from each side", () => {
    expect(regimentBattleAlert(report())).toEqual({ title: "Battle won at (5, 5)", text: "4 rounds. You lost 120 of 400. They lost 176 of 236 (garrison 36, 2 regiments)." });
    expect(regimentBattleAlert(report({ side: "DEFENDER", won: false }))).toEqual({
      title: "Lost (5, 5) in battle",
      text: "4 rounds. You lost 176 of 236 (garrison 36, 2 regiments). They lost 120 of 400. 1 regiment destroyed."
    });
  });

  // Round 21 (pt-warlord): "Lost (430, 29) in battle", and it took the map to learn who had done it.
  it("names the House that attacked", () => {
    const state = createInitialState();
    state.playerNames.set("foe", "House Hollowmere");
    announceRegimentBattles(state, [report({ side: "DEFENDER", won: false, foeId: "foe" })]);
    expect(state.feed[0]?.title).toBe("House Hollowmere took (5, 5)");
    expect(regimentBattleAlert(report({ side: "DEFENDER", won: true }), "House Hollowmere").title).toBe("Held (5, 5) against House Hollowmere");
  });

  it("says when a tile fell with no regiment near enough to help", () => {
    expect(regimentBattleAlert(report({ side: "DEFENDER", won: false, regiments: 0, regimentsLost: 0 })).text).toContain("No regiment was waiting within 3 tiles.");
    // Six-player playtest 2027-01-06 (pt-grandparent): "1 regiment destroyed" over "1 ready".
    expect(regimentBattleAlert(report({ side: "DEFENDER", won: false, regimentsLost: 1, refilling: 1 })).text).toContain("1 regiment beaten, filling up again at home.");
    expect(regimentBattleAlert(report({ side: "DEFENDER", won: false, regimentsLost: 1, refilling: 1 })).text).not.toContain("destroyed");
    expect(regimentBattleAlert(report({ side: "DEFENDER", won: true, regiments: 0, regimentsLost: 0 })).text).not.toContain("No regiment");
  });

  it("announces each battle once, even when the server resends it", () => {
    const state = createInitialState();
    expect(announceRegimentBattles(state, [report()])).toBe(1);
    expect(announceRegimentBattles(state, [report()])).toBe(0);
    expect(announceRegimentBattles(state, [report({ id: "battle:6,5:2" }), report()])).toBe(1);
    expect(state.feed[0]?.title).toBe("Battle won at (5, 5)");
  });
});
