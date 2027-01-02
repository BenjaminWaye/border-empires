import { afterEach, describe, expect, it, vi } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { marchHoldsAutoGarrisons } from "./regiment-march-priority.js";

afterEach(() => vi.unstubAllEnvs());

type Muster = NonNullable<DomainTileState["muster"]>;
const flag = (extra: Partial<Muster>): DomainTileState =>
  ({ x: 1, y: 1, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 100, mode: "MARCH", targetX: 9, targetY: 1, updatedAt: 0, ...extra } }) as DomainTileState;
const holds = (extra: Partial<Muster>, isAi = false): boolean =>
  marchHoldsAutoGarrisons({ players: new Map([["me", { isAi }]]), musterTilesByOwner: new Map([["me", new Set(["1,1"])]]), tiles: new Map([["1,1", flag(extra)]]) }, "me");

// Six-player playtest 2026-12-30 (pt-techtree, pt-warlord): automatic garrisons took the manpower a march needed.
describe("a march goes before automatic garrisons", () => {
  it("holds them only while a player's march needs nothing but manpower", () => {
    vi.stubEnv("REGIMENTS_ENABLED", "true");
    expect(holds({})).toBe(true);
    expect(holds({ mode: "HOLD" })).toBe(false);
    expect(holds({ regimentWait: { x: 9, y: 1, need: 4, have: 1 } as unknown as Muster["regimentWait"] })).toBe(false);
    expect(holds({ routeBlockedBy: { x: 5, y: 1, ownerId: "ai-1" } })).toBe(false);
    expect(holds({ unfundableTarget: { x: 9, y: 1, required: 9_000 } })).toBe(false);
    expect(holds({}, true)).toBe(false);
    vi.stubEnv("REGIMENTS_ENABLED", "false");
    expect(holds({})).toBe(false);
  });

  const garrisonsStarted = async (mode: "HOLD" | "MARCH"): Promise<number> => {
    vi.stubEnv("REGIMENTS_ENABLED", "true");
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      initialPlayers: new Map([["player-1", buildPlayer("player-1", { points: 10_000, manpower: 10_000, manpowerUpdatedAt: 1_000 })]]),
      seedTiles: new Map(),
      initialState: {
        tiles: [
          { x: 40, y: 40, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Home", type: "FARMING", populationTier: "TOWN" }, muster: { ownerId: "player-1", amount: 0, mode, ...(mode === "MARCH" ? { targetX: 50, targetY: 40 } : {}), updatedAt: 1_000 } },
          { x: 41, y: 40, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER", resource: "FARM" }
        ],
        activeLocks: []
      }
    });
    const seen = collectEvents(runtime);
    await runtime.tickTerritoryAutomation(1_000);
    return seen.filter((event: SimulationEvent) => event.eventType === "SETTLEMENT_STARTED").length;
  };

  // Round 20 (pt-warlord): a freed slot started ten, 500 manpower, while the tick held them.
  it("starts none when a garrison ends and frees its slot, nor lists any for the client to send", async () => {
    vi.useFakeTimers();
    try {
      vi.stubEnv("REGIMENTS_ENABLED", "true");
      const garrisoned = async (mode: "HOLD" | "MARCH"): Promise<number> => {
        const runtime = new SimulationRuntime({
          now: () => Date.now(),
          initialPlayers: new Map([["player-1", buildPlayer("player-1", { points: 10_000, manpower: 10_000, manpowerUpdatedAt: Date.now() })]]),
          seedTiles: new Map(),
          initialState: {
            tiles: [
              { x: 40, y: 40, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Home", type: "FARMING", populationTier: "TOWN" }, muster: { ownerId: "player-1", amount: 0, mode, ...(mode === "MARCH" ? { targetX: 50, targetY: 40 } : {}), updatedAt: Date.now() } },
              ...[[41, 40], [39, 40], [40, 41], [40, 39]].map(([x, y]) => ({ x: x!, y: y!, terrain: "LAND" as const, ownerId: "player-1", ownershipState: "FRONTIER" as const }))
            ],
            activeLocks: []
          }
        });
        const seen = collectEvents(runtime);
        runtime.submitCommand({ commandId: "garrison-1", sessionId: "s", playerId: "player-1", clientSeq: 1, issuedAt: Date.now(), type: "SETTLE", payloadJson: JSON.stringify({ x: 41, y: 40 }) });
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        return seen.filter((event: SimulationEvent) => event.eventType === "SETTLEMENT_STARTED").length;
      };
      expect(await garrisoned("MARCH")).toBe(1);
      expect(await garrisoned("HOLD")).toBeGreaterThan(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts none on the tick while the flag marches, and does while it stands", async () => {
    expect(await garrisonsStarted("MARCH")).toBe(0);
    expect(await garrisonsStarted("HOLD")).toBe(1);
  });
});
