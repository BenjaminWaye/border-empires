import { describe, expect, it } from "vitest";
import { EXPAND_MANPOWER_COST } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer, collectEvents } from "./runtime.test-helpers.js";

// EXPAND's manpower price grows with distance from the player's nearest
// settled town, AFC or dock: the base price up to 3 tiles out, +5 a tile
// beyond (owner decision 2026-12-05). It used to grow with the number of
// FRONTIER tiles held instead.
describe("EXPAND distance-priced manpower cost", () => {
  const START_MANPOWER = 200; // below the manpower cap, so regen clamping can't hide the charge
  const HOME = { x: 10, y: 9 };
  const NEAR = { x: 11, y: 10 }; // 1 tile from home
  const FAR = { x: 21, y: 9 }; // 11 tiles from home: 10 + 8 × 5

  // A FRONTIER strip running east from home plus a wide block, so the House
  // holds 200+ frontier tiles: the old frontier-count price would be 15+.
  const frontier = (): DomainTileState[] => {
    const tiles: DomainTileState[] = [];
    for (let x = 11; x < FAR.x; x += 1) tiles.push({ x, y: 9, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER" });
    for (let y = 11; y <= 21; y += 1) {
      for (let x = 0; x < 20; x += 1) tiles.push({ x, y, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER" });
    }
    tiles.push({ x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER" });
    return tiles;
  };

  const buildRuntime = (manpower: number) =>
    new SimulationRuntime({
      now: () => 1_000,
      scheduleAfter: () => undefined,
      initialPlayers: new Map([["player-1", buildPlayer("player-1", { points: 10_000, manpower, manpowerUpdatedAt: 1_000 })]]),
      seedTiles: new Map(),
      initialState: {
        tiles: [
          ...frontier(),
          { ...HOME, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Home", type: "FARMING", populationTier: "SETTLEMENT" } },
          { ...NEAR, terrain: "LAND" },
          { ...FAR, terrain: "LAND" }
        ],
        activeLocks: []
      }
    });

  const latestPlayerUpdate = (seen: SimulationEvent[]): { manpower: number; expandPriceAnchors: Array<{ x: number; y: number }> } =>
    JSON.parse(
      seen.findLast(
        (event): event is Extract<SimulationEvent, { eventType: "PLAYER_MESSAGE" }> =>
          event.eventType === "PLAYER_MESSAGE" && event.messageType === "PLAYER_UPDATE"
      )!.payloadJson
    ) as { manpower: number; expandPriceAnchors: Array<{ x: number; y: number }> };

  const submitExpand = (runtime: SimulationRuntime, from: { x: number; y: number }, to: { x: number; y: number }): void => {
    runtime.submitCommand({
      commandId: `expand-${to.x}-${to.y}`,
      sessionId: "session-1",
      playerId: "player-1",
      clientSeq: 1,
      issuedAt: 1_000,
      type: "EXPAND",
      payloadJson: JSON.stringify({ fromX: from.x, fromY: from.y, toX: to.x, toY: to.y })
    });
  };

  it("charges the base price next to home however much frontier the House holds", async () => {
    const runtime = buildRuntime(START_MANPOWER);
    const seen = collectEvents(runtime);
    submitExpand(runtime, { x: 10, y: 10 }, NEAR);
    await Promise.resolve();

    expect(seen.map((event) => event.eventType)).toContain("COMMAND_ACCEPTED");
    const update = latestPlayerUpdate(seen);
    expect(update.manpower).toBe(START_MANPOWER - EXPAND_MANPOWER_COST);
    expect(update.expandPriceAnchors).toEqual([HOME]);
  });

  it("charges 5 more per tile beyond 3 from home", async () => {
    const runtime = buildRuntime(START_MANPOWER);
    const seen = collectEvents(runtime);
    submitExpand(runtime, { x: 20, y: 9 }, FAR);
    await Promise.resolve();

    expect(seen.map((event) => event.eventType)).toContain("COMMAND_ACCEPTED");
    expect(latestPlayerUpdate(seen).manpower).toBe(START_MANPOWER - 50);
  });

  it("rejects a far claim the House can't pay for", async () => {
    const runtime = buildRuntime(49);
    const seen = collectEvents(runtime);
    submitExpand(runtime, { x: 20, y: 9 }, FAR);
    await Promise.resolve();

    const rejected = seen.find(
      (event): event is Extract<SimulationEvent, { eventType: "COMMAND_REJECTED" }> => event.eventType === "COMMAND_REJECTED"
    );
    expect(rejected?.code).toBe("INSUFFICIENT_MANPOWER");
  });
});
