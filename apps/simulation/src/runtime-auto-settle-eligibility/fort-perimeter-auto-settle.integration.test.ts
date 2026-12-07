import { NEW_PLAYER_AUTO_SETTLE_PREFS } from "@border-empires/shared";
import { describe, expect, it, vi } from "vitest";
import { SimulationRuntime } from "../runtime/runtime.js";
import { afcModuleFixtureTile, buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";

// A town at (0,0) reaches 3 tiles. The Fort goes on the garrisoned tile (1,0);
// (2,1), (3,0) and (3,2) are frontier inside its radius-2 perimeter, and (1,3)
// is frontier just outside it (3 from the Fort) but still inside town reach,
// so only the perimeter decides it.
describe("fort perimeter auto-garrison (runtime)", () => {
  it.each([
    ["with every auto-garrison switch on", undefined],
    ["with the town auto-garrison switch off", NEW_PLAYER_AUTO_SETTLE_PREFS]
  ] as const)("garrisons the frontier tiles inside a finished Fort's perimeter and leaves the rest, %s", async (_label, autoSettle) => {
    vi.useFakeTimers();
    try {
      const runtime = new SimulationRuntime({
        now: () => 1_000,
        initialPlayers: new Map([["player-1", buildPlayer("player-1", { points: 5_000, manpower: 10_000, techIds: new Set(["masonry"]), ...(autoSettle ? { autoSettle: { ...autoSettle } } : {}) })]]),
        initialState: {
          tiles: [
            { ...afcModuleFixtureTile("player-1"), x: 20, y: 20 },
            { x: 0, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Home", type: "FARMING", populationTier: "SETTLEMENT" } },
            { x: 1, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" },
            { x: 0, y: -1, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "TITANIUM" },
            { x: 2, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" },
            { x: 3, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER" },
            { x: 2, y: 1, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER" },
            { x: 3, y: 2, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER" },
            { x: 1, y: 3, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER" }
          ],
          activeLocks: []
        }
      });
      const events = collectEvents(runtime);
      runtime.submitCommand({
        commandId: "fort-1", sessionId: "session-1", playerId: "player-1", clientSeq: 1, issuedAt: 1_000,
        type: "BUILD_FORT", payloadJson: JSON.stringify({ x: 1, y: 0 })
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(events.filter((e) => e.eventType === "COMMAND_REJECTED")).toEqual([]);
      const at = (x: number, y: number) => runtime.exportState().tiles.find((t) => t.x === x && t.y === y);
      const fortAt = (x: number, y: number) => JSON.parse(at(x, y)?.fortJson ?? "null");
      expect(fortAt(1, 0)).toEqual(expect.objectContaining({ variant: "FORT", status: "under_construction" }));
      // Before the Fort stands, nothing is garrisoned for it.
      expect(at(3, 0)?.ownershipState).toBe("FRONTIER");

      await vi.advanceTimersByTimeAsync(60 * 60_000);

      expect(fortAt(1, 0)).toEqual(expect.objectContaining({ variant: "FORT", status: "active" }));
      expect(at(2, 1)?.ownershipState).toBe("SETTLED");
      expect(at(3, 0)?.ownershipState).toBe("SETTLED");
      expect(at(3, 2)?.ownershipState).toBe("SETTLED");
      expect(at(1, 3)?.ownershipState).toBe("FRONTIER");
    } finally {
      vi.useRealTimers();
    }
  });
});
