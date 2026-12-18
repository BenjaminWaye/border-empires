import { describe, expect, it } from "vitest";
import {
  SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_RADIUS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS
} from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer } from "../runtime/runtime.test-helpers.js";

// Worldbreaker Shot into fog (owner ask 2026-12-18): the shooter gets a live
// look around the target from acceptance until REVEAL_TTL after impact.

type TileFixture = Record<string, unknown>;

const ownTiles: TileFixture[] = [
  { x: 0, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "SOVEREIGN_SIEGE_ENGINE", status: "active" } },
  { x: 1, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "AMBARIC_TRANSFORMER", status: "active" } },
  ...[3, 4, 6, 7, 8].map((x) => ({ x, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "GEMS" })),
  { x: 5, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FISH" }
];

// A strip of enemy land on row 50, far outside player-1's own sight.
const enemyRow: TileFixture[] = Array.from({ length: 13 }, (_, i) => ({
  x: 44 + i, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED",
  ...(i === 6 ? { town: { type: "MARKET", name: "Target", populationTier: "TOWN", population: 20_000 } } : {})
}));

describe("Worldbreaker Shot reveal", () => {
  it("shows the shooter the fogged target area through impact, then fogs it again", async () => {
    let now = 1_000;
    const pending: Array<() => void> = [];
    const runtime = new SimulationRuntime({
      now: () => now,
      scheduleAfter: (delayMs, task) => { if (delayMs === SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS) pending.push(task); },
      initialPlayers: new Map([
        ["player-1", buildPlayer("player-1", { points: 20_000, manpower: 10_000 })],
        ["player-2", buildPlayer("player-2", { isAi: true, manpower: 100 })]
      ]) as never,
      initialState: { tiles: [...ownTiles, ...enemyRow] as never, activeLocks: [] }
    });
    const events: SimulationEvent[] = [];
    runtime.onEvent((event) => events.push(event));
    const visibleXs = (): Set<number> =>
      new Set(runtime.exportVisibleStateForPlayer("player-1").tiles.filter((t) => t.y === 50).map((t) => t.x));
    const edge = 50 + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_RADIUS;

    expect(visibleXs().has(50)).toBe(false);

    runtime.submitCommand({
      commandId: "strike", sessionId: "session-1", playerId: "player-1", clientSeq: 1, issuedAt: now,
      type: "SOVEREIGN_SIEGE_ENGINE_STRIKE", payloadJson: JSON.stringify({ fromX: 0, fromY: 0, toX: 50, toY: 50 })
    });
    await Promise.resolve();
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_RESOLVED", commandId: "strike" }));
    // Visible while the engine charges, out to the reveal radius and no further.
    expect(visibleXs().has(50)).toBe(true);
    expect(visibleXs().has(edge)).toBe(true);
    expect(visibleXs().has(edge + 1)).toBe(false);

    now += SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS;
    for (const task of pending.splice(0)) task();
    const crater = runtime.exportVisibleStateForPlayer("player-1").tiles.find((t) => t.x === 50 && t.y === 50);
    expect(crater).toBeDefined();
    expect(crater?.townJson ?? "").toBe("");

    runtime.tickWatchtowerReveals(now + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS - 1);
    expect(visibleXs().has(50)).toBe(true);

    runtime.tickWatchtowerReveals(now + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS);
    expect(visibleXs().has(50)).toBe(false);
    expect(events.some((e) => e.eventType === "TILE_DELTA_BATCH" && e.commandId.startsWith("worldbreaker-shot-expire:"))).toBe(true);
  });
});
