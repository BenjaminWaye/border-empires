import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "@border-empires/sim-protocol";

import { createDefenceThreatRuntime, tileLossFromEvent } from "./ai-defence-threat-runtime.js";
import type { AiProducerRuntime } from "./ai-victory-standings.js";
import type { PlannerPlayerView } from "./planner-world-view.js";

const won = (attacker: string, defender: string, overrides: Record<string, unknown> = {}) =>
  ({ eventType: "COMBAT_RESOLVED", commandId: "c", playerId: attacker, actionType: "ATTACK", originX: 0, originY: 0, targetX: 1, targetY: 0, attackerWon: true, combatResult: { defenderOwnerId: defender }, ...overrides }) as unknown as SimulationEvent;

describe("tileLossFromEvent", () => {
  it("reads a won ATTACK on another player's tile", () => {
    expect(tileLossFromEvent(won("human-1", "ai-1"))).toEqual({ defenderId: "ai-1", attackerId: "human-1" });
  });

  it("ignores lost attacks, expansions and unowned targets", () => {
    expect(tileLossFromEvent(won("human-1", "ai-1", { attackerWon: false }))).toBeUndefined();
    expect(tileLossFromEvent(won("human-1", "ai-1", { actionType: "EXPAND" }))).toBeUndefined();
    expect(tileLossFromEvent(won("human-1", "ai-1", { combatResult: {} }))).toBeUndefined();
  });
});

describe("createDefenceThreatRuntime", () => {
  it("marks an AI threatened after a weaker neighbour takes its tile, and reports it", () => {
    const listeners: Array<(event: SimulationEvent) => void> = [];
    const view = { id: "ai-1", manpower: 500, hostileNeighbours: [{ playerId: "human-1", availableManpower: 100 }] } as unknown as PlannerPlayerView;
    const base = {
      queueDepths: () => ({}),
      onEvent: (listener: (event: SimulationEvent) => void) => { listeners.push(listener); return () => undefined; },
      exportPlannerWorldView: () => ({ tiles: [], players: [view] }),
      exportPlannerPlayerViews: () => [view],
      exportTilesForKeys: () => []
    } as unknown as AiProducerRuntime;
    const reported: Array<[string, boolean]> = [];
    const runtime = createDefenceThreatRuntime(base, {
      now: () => 10,
      metrics: { setSimAiDefenceThreatened: (id, threatened) => reported.push([id, threatened]), setSimAiRecentAttackTracker: () => undefined }
    });
    expect(runtime.exportPlannerPlayerViews(["ai-1"])[0]?.defenceThreat).toEqual({ threatened: false, threatPlayerIds: [] });
    listeners.forEach((listener) => listener(won("human-1", "ai-1")));
    expect(runtime.exportPlannerWorldView(["ai-1"]).players[0]?.defenceThreat).toEqual({ threatened: true, threatPlayerIds: ["human-1"] });
    expect(reported).toEqual([["ai-1", false], ["ai-1", true]]);
  });
});
