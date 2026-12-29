import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { createInitialSeasonState } from "../season-lifecycle.js";

// Fast playtest 2026-12-29 (pt-grandparent): a player connects before they have a House, so the push of their
// regiments found nobody. Their client then showed flags that fill from manpower, and those never filled.
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());

const { SimulationRuntime } = await import("../runtime/runtime.js");
const { createSimulationMetrics } = await import("../metrics/metrics.js");
const { joinSeasonHandler } = await import("./prepare-and-join-player.js");

describe("a new House's regiments", () => {
  it("reach the player when they join, after connecting without a House", () => {
    const tiles = Array.from({ length: 60 * 60 }, (_, i) => ({ x: i % 60, y: Math.floor(i / 60), terrain: "LAND" as const }));
    const runtime = new SimulationRuntime({ now: () => 1_000, initialPlayers: new Map(), initialState: { tiles, activeLocks: [] } as never });
    const sent: string[] = [];
    runtime.onEvent((event) => {
      if (event.eventType === "PLAYER_MESSAGE" && event.playerId === "new-player") sent.push(event.messageType);
    });
    // The push on connecting: no House yet.
    runtime.resendSideTickersForPlayer("new-player");
    expect(sent).not.toContain(REGIMENTS_MESSAGE_TYPE);

    let season = createInitialSeasonState({ seasonSequence: 1, rulesetId: "standard", worldSeed: 1, startedAt: 1 });
    const callback = vi.fn();
    joinSeasonHandler(
      {
        runtime, log: { info: vi.fn(), error: vi.fn() }, simulationMetrics: createSimulationMetrics(), deleteCachedSnapshot: vi.fn(),
        getSeasonState: () => season, setSeasonState: (next) => { season = next; }, maxSeasonPlayers: 120
      },
      { request: { player_id: "new-player" } },
      callback
    );
    expect(callback).toHaveBeenCalledWith(null, expect.objectContaining({ ok: true, spawned: true }));
    expect(sent).toContain(REGIMENTS_MESSAGE_TYPE);
  });
});
