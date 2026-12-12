import { describe, expect, it } from "vitest";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer } from "./runtime.test-helpers.js";

// Kept out of runtime.test.ts, which is far over the 500-line cap.
const buildStrikeRuntime = (): SimulationRuntime =>
  new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([
      ["player-1", buildPlayer("player-1", { points: 20_000, manpower: 10_000, strategicResources: { CRYSTAL: 1_000 } })],
      ["player-2", buildPlayer("player-2", { isAi: true, manpower: 100 })]
    ]) as never,
    initialState: {
      tiles: [
        { x: 0, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "SOVEREIGN_SIEGE_ENGINE", status: "active" } },
        { x: 1, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "AMBARIC_TRANSFORMER", status: "active" } },
        // §5.4 slot supply so neither structure is dormant (same fixture as runtime.test.ts's strike suite).
        { x: 3, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "GEMS" },
        { x: 4, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "GEMS" },
        { x: 6, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "GEMS" },
        { x: 7, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "GEMS" },
        { x: 8, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "GEMS" },
        { x: 5, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FISH" },
        { x: 50, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED" }
      ] as never,
      activeLocks: []
    }
  });

describe("Sovereign Siege Engine strike scorch mark", () => {
  it("announces 24 h scorched ground on the target tile to every player", async () => {
    const runtime = buildStrikeRuntime();
    const events: Array<Record<string, unknown>> = [];
    runtime.onEvent((event) => events.push(event as unknown as Record<string, unknown>));
    runtime.submitCommand({
      commandId: "strike-scorch",
      sessionId: "session-1",
      playerId: "player-1",
      clientSeq: 1,
      issuedAt: 1_000,
      type: "SOVEREIGN_SIEGE_ENGINE_STRIKE",
      payloadJson: JSON.stringify({ fromX: 0, fromY: 0, toX: 50, toY: 50 })
    });
    await Promise.resolve();
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_RESOLVED", commandId: "strike-scorch" }));
    const scorch = events.find((e) => e.eventType === "PLAYER_MESSAGE" && e.playerId === "__broadcast__" && e.messageType === "SCORCH_MARKS");
    expect(scorch).toBeDefined();
    expect(JSON.parse(scorch!.payloadJson as string)).toEqual({
      type: "SCORCH_MARKS",
      burnId: "strike-scorch:scorch",
      marks: [{ x: 50, y: 50, occurredAt: 1_000, source: "siege_engine" }]
    });
  });
});
