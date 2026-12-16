import { describe, expect, it } from "vitest";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer, collectEvents } from "./runtime.test-helpers.js";

// Owner rule 2026-12-15: a relic makes reach at dock radius once garrisoned,
// so a relic captured outside its owner's reach can be garrisoned and then
// holds the ring of land around it. Before, Garrison was refused OUT_OF_REACH
// and a garrisoned relic projected no reach at all.
describe("relic reach", () => {
  it("garrisons an out-of-reach relic, which then puts its neighbours (and only them) in reach", async () => {
    const scheduledTasks: Array<() => void> = [];
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      scheduleAfter: (_delayMs, task) => { scheduledTasks.push(task); },
      initialPlayers: new Map([["player-1", buildPlayer("player-1", { points: 10_000, manpower: 10_000 })]]),
      seedTiles: new Map(),
      initialState: {
        tiles: [
          { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Home", type: "FARMING", populationTier: "TOWN" } },
          { x: 50, y: 50, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER", naturalWonder: { type: "WARPRESS", relicVersion: 1, remainingUses: 5 } },
          { x: 51, y: 51, terrain: "LAND" },
          { x: 52, y: 50, terrain: "LAND" }
        ],
        docks: [],
        activeLocks: []
      }
    });
    const seen = collectEvents(runtime);
    expect(runtime.isPlayerTileInReach("player-1", 51, 51)).toBe(false);

    runtime.submitCommand({ commandId: "cmd-settle", sessionId: "session-1", playerId: "player-1", clientSeq: 1, issuedAt: 1_000, type: "SETTLE", payloadJson: JSON.stringify({ x: 50, y: 50 }) });
    await Promise.resolve();
    while (scheduledTasks.length > 0) scheduledTasks.shift()?.();
    await Promise.resolve();

    expect(seen.find((event) => event.eventType === "COMMAND_REJECTED")).toBeUndefined();
    expect(runtime.exportState().tiles.find((tile) => tile.x === 50 && tile.y === 50)?.ownershipState).toBe("SETTLED");
    expect(runtime.isPlayerTileInReach("player-1", 50, 50)).toBe(true);
    expect(runtime.isPlayerTileInReach("player-1", 51, 51)).toBe(true);
    expect(runtime.isPlayerTileInReach("player-1", 52, 50)).toBe(false);
  });

  // Review of #3329: a relic garrisoned inside a rival's live reach left its own footprint in the rival's
  // border ("Inside <rival> Reach" on the holder's garrisoned site). The site is guaranteed to its holder.
  it("keeps the whole relic site in its holder's reach when a rival's town reach covers it", async () => {
    const scheduledTasks: Array<() => void> = [];
    const site = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        site.push({
          x: 50 + dx, y: 50 + dy, terrain: "LAND" as const, ownerId: "player-1", ownershipState: "FRONTIER" as const,
          ...(dx === 0 && dy === 0 ? { naturalWonder: { type: "WARPRESS" as const, relicVersion: 1 as const, remainingUses: 5 } } : {})
        });
      }
    }
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      scheduleAfter: (_delayMs, task) => { scheduledTasks.push(task); },
      initialPlayers: new Map([
        ["player-1", buildPlayer("player-1", { points: 10_000, manpower: 10_000 })],
        ["player-2", buildPlayer("player-2", { points: 10_000, manpower: 10_000 })]
      ]),
      seedTiles: new Map(),
      initialState: {
        tiles: [
          { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Home", type: "FARMING", populationTier: "TOWN" } },
          // Rival town 3 east of the relic: its reach covers the site's middle and east columns.
          { x: 53, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", town: { name: "Rival", type: "FARMING", populationTier: "TOWN" } },
          { x: 52, y: 50, terrain: "LAND" },
          ...site
        ],
        docks: [],
        activeLocks: []
      }
    });
    expect(runtime.isPlayerTileInReach("player-2", 51, 50)).toBe(true);

    runtime.submitCommand({ commandId: "cmd-settle", sessionId: "session-1", playerId: "player-1", clientSeq: 1, issuedAt: 1_000, type: "SETTLE", payloadJson: JSON.stringify({ x: 50, y: 50 }) });
    await Promise.resolve();
    while (scheduledTasks.length > 0) scheduledTasks.shift()?.();
    await Promise.resolve();

    for (const member of site) expect(runtime.isPlayerTileInReach("player-1", member.x, member.y)).toBe(true);
    // Reach never extends past the site: the rival keeps the ground beyond it.
    expect(runtime.isPlayerTileInReach("player-2", 52, 50)).toBe(true);
  });
});
