import { AETHER_BRIDGE_MAX_SEA_TILES } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer, collectEvents } from "./runtime.test-helpers.js";

// Pins the Aether Bridge crossing length: a bridge may cross up to
// AETHER_BRIDGE_MAX_SEA_TILES sea tiles (10 since 2026-12-06, owner call;
// was 4) and is refused one tile further. The home tile carries the Aether
// Tower, whose cast range (20) covers both targets, so only the sea-tile
// limit decides.
const buildStraitRuntime = (seaTiles: number) => {
  const sea = Array.from({ length: seaTiles }, (_, i) => ({ x: 0, y: i + 1, terrain: "SEA" as const }));
  return new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([
      [
        "player-1",
        buildPlayer("player-1", { points: 20_000, manpower: 10_000, techIds: new Set<string>(["navigation", "harborcraft"]), strategicResources: { CRYSTAL: 2_000 } })
      ]
    ]),
    initialState: {
      tiles: [
        { x: 0, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", observatory: { ownerId: "player-1", status: "active" }, town: { name: "Home", type: "FARMING", populationTier: "SETTLEMENT" } },
        ...sea,
        { x: 0, y: seaTiles + 1, terrain: "LAND" },
        // CRYSTAL supply so the Aether Tower isn't dormant.
        { x: 20, y: 20, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "GEMS" }
      ],
      activeLocks: []
    }
  });
};

const castAcross = async (seaTiles: number) => {
  const runtime = buildStraitRuntime(seaTiles);
  const events = collectEvents(runtime);
  runtime.submitCommand({
    commandId: "bridge-1",
    sessionId: "session-1",
    playerId: "player-1",
    clientSeq: 1,
    issuedAt: 1_000,
    type: "CAST_AETHER_BRIDGE",
    payloadJson: JSON.stringify({ x: 0, y: seaTiles + 1 })
  });
  await Promise.resolve();
  const tiles = (runtime as unknown as { state: { tiles: Map<string, { ownerId?: string; ownershipState?: string }> } }).state.tiles;
  return { events, landing: tiles.get(`0,${seaTiles + 1}`) };
};

describe("aether bridge maximum crossing", () => {
  it("allows a crossing of 10 sea tiles", async () => {
    expect(AETHER_BRIDGE_MAX_SEA_TILES).toBe(10);
    const { events, landing } = await castAcross(10);
    expect(events.some((e) => e.eventType === "COMMAND_REJECTED")).toBe(false);
    expect(events.some((e) => e.eventType === "COMMAND_RESOLVED" && e.commandId === "bridge-1")).toBe(true);
    expect(landing).toMatchObject({ ownerId: "player-1", ownershipState: "FRONTIER" });
  });

  it("refuses a crossing one sea tile past the limit", async () => {
    const { events, landing } = await castAcross(AETHER_BRIDGE_MAX_SEA_TILES + 1);
    const rejection = events.find((e) => e.eventType === "COMMAND_REJECTED" && e.commandId === "bridge-1");
    expect(rejection).toMatchObject({ code: "AETHER_BRIDGE_INVALID", message: "no garrisoned coastal tile can reach this target" });
    expect(landing?.ownerId).toBeUndefined();
  });
});
