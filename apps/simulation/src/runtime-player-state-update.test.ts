import { describe, expect, it, vi } from "vitest";

import { emitPlayerStateUpdate, type RuntimePlayerStateUpdateContext } from "./runtime-player-state-update.js";
import type { RuntimePlayer } from "./runtime-types.js";

// Only the fields read before the AI exit are real; anything past it throws, so a
// build that goes further than the guard fails the test loudly.
const contextFor = (players: RuntimePlayer[]) => {
  const applyManpowerRegen = vi.fn();
  const emitPlayerMessage = vi.fn();
  const context = new Proxy(
    { players: new Map(players.map((player) => [player.id, player])), applyManpowerRegen, emitPlayerMessage },
    {
      get: (target, key) => {
        if (key in target) return target[key as keyof typeof target];
        throw new Error(`context.${String(key)} read`);
      }
    }
  ) as unknown as RuntimePlayerStateUpdateContext;
  return { context, applyManpowerRegen, emitPlayerMessage };
};

const player = (id: string, isAi: boolean): RuntimePlayer => ({ id, isAi }) as RuntimePlayer;

describe("emitPlayerStateUpdate", () => {
  it("builds no update for AI players, who have no client (bug report e9325a27)", () => {
    const { context, applyManpowerRegen, emitPlayerMessage } = contextFor([player("ai-7", true)]);
    emitPlayerStateUpdate(context, { commandId: "income-tick:ai-7", playerId: "ai-7" });
    // The income tick still has to run the AI's economy/upkeep accrual.
    expect(applyManpowerRegen).toHaveBeenCalledTimes(1);
    expect(emitPlayerMessage).not.toHaveBeenCalled();
  });

  it("builds no update for barbarians, which are AI-controlled without the isAi flag", () => {
    const { context, applyManpowerRegen, emitPlayerMessage } = contextFor([player("barbarian-1", false)]);
    emitPlayerStateUpdate(context, { commandId: "c1", playerId: "barbarian-1" });
    expect(applyManpowerRegen).toHaveBeenCalledTimes(1);
    expect(emitPlayerMessage).not.toHaveBeenCalled();
  });

  it("still builds the update for a human player", () => {
    const { context, applyManpowerRegen } = contextFor([player("human-1", false)]);
    expect(() => emitPlayerStateUpdate(context, { commandId: "c1", playerId: "human-1" })).toThrow(/context\.summaryForPlayer read/);
    expect(applyManpowerRegen).toHaveBeenCalledTimes(1);
  });
});
