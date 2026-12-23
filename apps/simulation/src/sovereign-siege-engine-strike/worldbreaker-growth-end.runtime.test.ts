import { describe, expect, it } from "vitest";
import { SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS } from "@border-empires/game-domain";
import { capturedTownAftermath } from "../runtime-capture-aftermath.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer } from "../runtime/runtime.test-helpers.js";

// Owner ask 2026-12-23: a town that survives a Worldbreaker Shot never grows
// again for the rest of the season, including after a restart.

const HOUR = 60 * 60_000;
const settled = (x: number, y: number, ownerId: string, extra: Record<string, unknown> = {}) => ({ x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", ...extra });
const metropolis = { type: "MARKET", name: "Vel", populationTier: "METROPOLIS", population: 6_000_000, maxPopulation: 10_000_000, isFed: true };

const tiles = [
  settled(0, 0, "player-1", { economicStructure: { ownerId: "player-1", type: "SOVEREIGN_SIEGE_ENGINE", status: "active" } }),
  settled(1, 0, "player-1", { economicStructure: { ownerId: "player-1", type: "AMBARIC_TRANSFORMER", status: "active" } }),
  ...[3, 4, 6, 7, 8].map((x) => settled(x, 0, "player-1", { resource: "GEMS" })),
  settled(5, 0, "player-1", { resource: "FISH" }),
  settled(50, 50, "player-2", { town: metropolis }),
  settled(70, 50, "player-2", { town: { ...metropolis, name: "Unhit", populationTier: "TOWN", population: 20_000 } }),
  ...Array.from({ length: 30 }, (_, i) => settled(50 + i, 60, "player-2", { resource: "FISH" }))
];

const players = () => new Map([
  ["player-1", buildPlayer("player-1", { points: 20_000, manpower: 10_000 })],
  ["player-2", buildPlayer("player-2", { manpower: 100 })]
]) as never;

const townAt = (runtime: SimulationRuntime, x: number) =>
  JSON.parse(runtime.exportState().tiles.find((t) => t.x === x && t.y === 50)?.townJson ?? "{}") as { population: number; growthEndedByWorldbreaker?: boolean };

const growFor = (runtime: SimulationRuntime, now: { value: number }) => {
  runtime.tickPopulationGrowth(now.value);
  now.value += HOUR;
  return runtime.tickPopulationGrowth(now.value);
};

describe("Worldbreaker Shot ends a surviving town's growth", () => {
  it("never grows again, across a restart, while other towns do", async () => {
    const now = { value: 1_700_000_000_000 };
    const pending: Array<() => void> = [];
    const runtime = new SimulationRuntime({
      now: () => now.value,
      scheduleAfter: (delayMs, task) => { if (delayMs === SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS) pending.push(task); },
      initialPlayers: players(),
      initialState: { tiles: tiles as never, activeLocks: [] }
    });
    growFor(runtime, now);
    const before = townAt(runtime, 50).population;
    expect(before).toBeGreaterThan(6_000_000);

    runtime.submitCommand({
      commandId: "strike", sessionId: "s", playerId: "player-1", clientSeq: 1, issuedAt: now.value,
      type: "SOVEREIGN_SIEGE_ENGINE_STRIKE", payloadJson: JSON.stringify({ fromX: 0, fromY: 0, toX: 50, toY: 50 })
    });
    await Promise.resolve();
    now.value += SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS;
    for (const task of pending.splice(0)) task();
    const after = townAt(runtime, 50);
    expect(after.population).toBeCloseTo(before - 5_000_000, 0);
    expect(after.growthEndedByWorldbreaker).toBe(true);

    const unhit = townAt(runtime, 70).population;
    const result = growFor(runtime, now);
    expect(result.townsSkippedWorldbreaker).toBe(1);
    expect(townAt(runtime, 50).population).toBe(after.population);
    expect(townAt(runtime, 70).population).toBeGreaterThan(unhit);

    // Boot a fresh runtime from the checkpoint sections, as a restart would.
    const sections = await runtime.exportSnapshotSectionsAsync(async () => {});
    const restarted = new SimulationRuntime({ now: () => now.value, initialPlayers: players(), initialState: sections.initialState });
    growFor(restarted, now);
    expect(townAt(restarted, 50).population).toBe(after.population);
  });

  it("stays ended when the town is captured", () => {
    const hit = { type: "MARKET", populationTier: "GREAT_CITY", population: 1_000_000, maxPopulation: 10_000_000, growthEndedByWorldbreaker: true } as const;
    expect(capturedTownAftermath(hit, "player-2", "player-3", 1_000).town?.growthEndedByWorldbreaker).toBe(true);
  });
});
