import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer, collectEvents } from "./runtime.test-helpers.js";

/**
 * Manual Garrison (SETTLE) outside reach: only tiles that produce their own
 * reach (towns, docks, AFCs, relics, Relay Beacons -- settleIgnoresReach) are accepted.
 * Plain land and every other captured building stay OUT_OF_REACH.
 */
const settleAt = async (extraTile: Record<string, unknown>): Promise<SimulationEvent[]> => {
  const scheduledTasks: Array<() => void> = [];
  const runtime = new SimulationRuntime({
    now: () => 1_000,
    scheduleAfter: (_delayMs, task) => { scheduledTasks.push(task); },
    initialPlayers: new Map([["player-1", buildPlayer("player-1", { points: 10_000, manpower: 10_000 })]]),
    seedTiles: new Map(),
    initialState: {
      tiles: [
        { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Home", type: "FARMING", populationTier: "TOWN" } },
        { x: 50, y: 50, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER", ...extraTile }
      ],
      docks: [],
      activeLocks: []
    }
  });
  const seen = collectEvents(runtime);
  runtime.submitCommand({
    commandId: "cmd-settle",
    sessionId: "session-1",
    playerId: "player-1",
    clientSeq: 1,
    issuedAt: 1_000,
    type: "SETTLE",
    payloadJson: JSON.stringify({ x: 50, y: 50 })
  });
  await Promise.resolve();
  while (scheduledTasks.length > 0) scheduledTasks.shift()?.();
  await Promise.resolve();
  return seen;
};

const rejection = (seen: SimulationEvent[]): string | undefined =>
  seen.find((event) => event.eventType === "COMMAND_REJECTED")?.code as string | undefined;

describe("manual Garrison on out-of-reach frontier tiles", () => {
  it("still rejects plain land outside reach", async () => {
    expect(rejection(await settleAt({}))).toBe("OUT_OF_REACH");
  });

  // Owner rule 2026-12-12: only tiles that produce their own reach garrison outside reach. A captured
  // Hydrogarden out of reach was garrisoned from the FOOD warning's "Garrison" fix (playtest screenshot).
  it.each([
    ["a captured fort", { fort: { ownerId: "player-1", status: "active" } }],
    ["a captured observatory", { observatory: { ownerId: "player-1", status: "active" } }],
    ["a captured Hydrogarden", { resource: "FARM", economicStructure: { ownerId: "player-1", type: "HYDROGARDEN", status: "active" } }]
  ])("rejects %s outside reach", async (_label, extra) => {
    expect(rejection(await settleAt(extra))).toBe("OUT_OF_REACH");
  });

  it("accepts a town tile outside reach (it makes its own reach)", async () => {
    const seen = await settleAt({ town: { name: "Far", type: "FARMING", populationTier: "TOWN" } });
    expect(rejection(seen)).toBeUndefined();
    expect(seen.some((event) => event.eventType === "SETTLEMENT_STARTED")).toBe(true);
  });

  // Owner rule 2026-12-15: a garrisoned relic makes dock-radius reach, so it garrisons outside reach like a dock.
  it("accepts a relic outside reach", async () => {
    const seen = await settleAt({ naturalWonder: { type: "WARPRESS", relicVersion: 1, remainingUses: 5 } });
    expect(rejection(seen)).toBeUndefined();
    expect(seen.some((event) => event.eventType === "SETTLEMENT_STARTED")).toBe(true);
  });
});
