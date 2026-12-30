import { describe, expect, it } from "vitest";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer, collectEvents } from "./runtime.test-helpers.js";

// First-15 playtest round 3 (pt-optimiser): after Founding Concession (first three towns +50% Coin) the Economy
// panel read Towns +28.8/day while the town screen kept +19/day. The upgrade re-priced the town but no town tile
// was re-sent, so the client kept the old goldPerMinute. Mercantile Charter carries the same first-three-towns
// effect without the AFC progression gate.
let clientSeq = 0;
const command = (commandId: string, type: CommandEnvelope["type"], payload: unknown): CommandEnvelope => ({
  commandId, sessionId: "session-1", playerId: "player-1", clientSeq: ++clientSeq, issuedAt: 1_000, type, payloadJson: JSON.stringify(payload)
});

type TownWire = { goldPerMinute?: number; firstThreeTownGoldMult?: number };
const townOf = (delta: { townJson?: string }): TownWire | undefined => (delta.townJson ? (JSON.parse(delta.townJson) as TownWire) : undefined);

const townDeltasFor = (seen: ReturnType<typeof collectEvents>, commandId: string) =>
  seen
    .filter((event) => event.eventType === "TILE_DELTA_BATCH" && event.commandId === commandId)
    .flatMap((event) => (event as { tileDeltas?: Array<{ x: number; y: number; townJson?: string }> }).tileDeltas ?? [])
    .filter((delta) => delta.x === 40 && delta.y === 40);

describe("choosing a domain re-prices the player's towns on the wire", () => {
  it("sends the town with its new Coin as part of the choice", async () => {
    const tasks: Array<() => void> = [];
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      scheduleAfter: (_delayMs, task) => { tasks.push(task); },
      initialPlayers: new Map([["player-1", buildPlayer("player-1", { points: 10_000, manpower: 10_000, manpowerUpdatedAt: 1_000, techIds: new Set(["trade"]) })]]),
      seedTiles: new Map(),
      initialState: {
        tiles: [
          { x: 40, y: 40, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Home", type: "FARMING", populationTier: "TOWN", population: 50_000, maxPopulation: 5_000_000, isFed: false, supportCurrent: 0, supportMax: 0 } },
          { x: 40, y: 41, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FISH" },
          { x: 41, y: 40, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER", resource: "FISH" },
          // A town makes coin once it has a working coin building; it and the town need three FISH.
          { x: 39, y: 39, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FISH" },
          { x: 39, y: 40, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "TRADE_NEXUS", status: "active" } }
        ],
        activeLocks: []
      }
    });
    const seen = collectEvents(runtime);
    const runAll = (): void => { while (tasks.length) tasks.shift()?.(); };
    // Feed the town first (a settle that completes its FOOD re-sends it, runtime-settle-food-fed-refresh.test.ts).
    runtime.submitCommand(command("settle-1", "SETTLE", { x: 41, y: 40 }));
    await Promise.resolve();
    runAll();
    const before = townDeltasFor(seen, "settle-1").map(townOf).find((town) => (town?.goldPerMinute ?? 0) > 0)?.goldPerMinute ?? 0;
    expect(before).toBeGreaterThan(0);

    runtime.submitCommand(command("domain-1", "CHOOSE_DOMAIN", { domainId: "mercantile-charter" }));
    await Promise.resolve();
    runAll();
    const after = townDeltasFor(seen, "domain-1").map(townOf).find((town) => town?.goldPerMinute !== undefined);
    expect(after?.firstThreeTownGoldMult).toBe(1.5);
    expect(after?.goldPerMinute ?? 0).toBeCloseTo(before * 1.5, 5);
  });
});
