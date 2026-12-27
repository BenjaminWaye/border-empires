import { afterEach, describe, expect, it, vi } from "vitest";

import { SimulationRuntime } from "../runtime/runtime.js";
import { buildAiOpponent, testRuntimePlayer } from "../runtime/runtime.test-helpers.js";

// The planner player view carries an AI House's regiment homes only while regiments are on
// (runtime-state-export.ts → ai-regiment-defence-view.ts); the worker reads its absence as "off".
const runtimeWithAiCity = (): SimulationRuntime =>
  new SimulationRuntime({
    now: () => 60_000,
    initialPlayers: new Map([
      ["player-2", buildAiOpponent()],
      ["player-1", testRuntimePlayer("player-1")]
    ]),
    seedTiles: new Map(),
    initialState: {
      tiles: [
        { x: 5, y: 5, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", town: { name: "Ai City", type: "MARKET", populationTier: "CITY", population: 30_000 } },
        { x: 9, y: 9, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Human City", type: "MARKET", populationTier: "CITY", population: 30_000 } }
      ],
      activeLocks: []
    }
  } as ConstructorParameters<typeof SimulationRuntime>[0]);

afterEach(() => vi.unstubAllEnvs());

describe("planner view regimentDefence", () => {
  it("is attached to AI Houses while regiments are on", () => {
    vi.stubEnv("REGIMENTS_ENABLED", "true");
    const [ai, human] = runtimeWithAiCity().exportPlannerPlayerViews(["player-2", "player-1"]);
    expect(ai?.regimentDefence).toEqual({ homes: [{ x: 5, y: 5, capacity: 2, count: 0, waiting: 0, ready: [] }], total: 0, training: 0, flagsWaiting: [] });
    expect(human?.regimentDefence).toBeUndefined();
  });

  it("is left off while regiments are off", () => {
    vi.stubEnv("REGIMENTS_ENABLED", "false");
    const [ai] = runtimeWithAiCity().exportPlannerPlayerViews(["player-2"]);
    expect(ai?.regimentDefence).toBeUndefined();
  });
});
