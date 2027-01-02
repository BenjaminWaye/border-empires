import { describe, expect, it } from "vitest";
import { attackAlertEvent } from "./attack-alert-event.js";

const alert = (battle?: Parameters<typeof attackAlertEvent>[0]["battle"]): Record<string, unknown> => {
  const event = attackAlertEvent({
    command: { commandId: "c1", playerId: "ai-1" }, defenderOwnerId: "player-1", attackerName: "House Brassmoor",
    origin: { x: 1, y: 2 }, target: { x: 2, y: 2 }, resolvesAt: 15_000, winChance: 0.9, transitEndsAt: undefined, battle
  });
  return JSON.parse((event as { payloadJson: string }).payloadJson);
};

describe("attack alert", () => {
  it("carries a regiment battle's rounds and what weighs in it, never who won by name", () => {
    const factors = [{ label: "Target missing Umbrite Weapons Factory", mult: 2 }];
    const payload = alert({ course: [[200, 50], [190, 0]], why: { winChance: 0.9, edge: 1.7, factors, attackerLuck: 1, defenderLuck: 1, ended: "BROKE" } });
    expect(payload).toMatchObject({ battleCourse: [[200, 50], [190, 0]], factors });
    expect(payload).not.toHaveProperty("attackerWon");
  });

  it("carries none for any other fight", () => {
    expect(alert()).not.toHaveProperty("battleCourse");
  });
});
