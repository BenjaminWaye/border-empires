import { describe, expect, it } from "vitest";
import { battleOddsDetail, defenderBattleOddsDetail } from "./client-battle-odds.js";

describe("chances in a battle", () => {
  it("add up to 100 on a half: 95.5% read \"96% you, 5% them\"", () => {
    const battle = { attackerColor: "#fff", defenderColor: "#000", attackerShare: 0.955, attackerLabel: "You", defenderLabel: "House Gildmoor" };
    expect(battleOddsDetail(battle)).toBe("Chance of winning: 96% you, 4% House Gildmoor.");
    expect(defenderBattleOddsDetail({ ...battle, attackerLabel: "House Gildmoor", defenderLabel: "You" })).toBe("Chance of holding this tile: 4% you, 96% House Gildmoor.");
  });
});
