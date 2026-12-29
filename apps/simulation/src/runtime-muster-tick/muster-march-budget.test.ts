import { describe, expect, it, vi } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { acceptedMusterMarchCommands, makePlayer } from "./muster-march-test-support.js";

// Regression (fast playtest run 6, pt-warlord): a march committed 1,050 manpower to a town, spent all of it on the
// garrisoned tile in front of the town and never attacked the town. The tile now gets a quarter, the town the rest.
describe("muster march at a town behind a garrisoned tile", () => {
  const COMMIT = 1_000;
  const setUp = (pool: number, extra: DomainTileState[] = []) => {
    const clock = { now: 1_000 };
    const runtime = new SimulationRuntime({
      now: () => clock.now,
      initialPlayers: new Map([
        ["player-1", { ...makePlayer("player-1"), manpower: pool, manpowerUpdatedAt: 1_000 }],
        ["player-2", makePlayer("player-2")]
      ]),
      initialState: {
        tiles: [
          { x: 10, y: 9, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "SETTLEMENT" } },
          { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", muster: { ownerId: "player-1", amount: COMMIT, mode: "MARCH", targetX: 10, targetY: 12, updatedAt: 1_000, commitManpower: COMMIT, capLevel: 100 } },
          { x: 10, y: 11, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED" },
          { x: 10, y: 12, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "SETTLEMENT" } },
          ...extra
        ] as DomainTileState[],
        activeLocks: []
      }
    });
    const seen: SimulationEvent[] = [];
    runtime.onEvent((event) => seen.push(event));
    const flag = () => JSON.parse(runtime.exportState().tiles.find((t) => t.x === 10 && t.y === 10)!.musterJson!) as { commitManpower: number; amount: number };
    return { runtime, clock, seen, flag };
  };

  it("spends a quarter on the tile in front and keeps the rest for the town", () => {
    const { runtime, seen, flag } = setUp(0);
    runtime.tickMuster(1_000);
    const [step] = acceptedMusterMarchCommands(seen);
    expect(step?.commandId).toContain("10,11");
    expect(step?.combatResult?.manpowerDelta).toBeCloseTo(-250, 6);
    expect(flag().commitManpower).toBe(750);
  });

  it("keeps the whole commitment when the pool can refill the flag", () => {
    const { runtime, flag } = setUp(500);
    runtime.tickMuster(1_000);
    expect(flag().commitManpower).toBe(COMMIT);
  });

  // Regression (fast playtest run 7, pt-oldphone): a full flag stood before a claim the empty pool couldn't pay.
  it("pays a claim on the way from what the flag holds beyond its commitment, never from the commitment", () => {
    const march = (amount: number, refuse = false) => {
      const events: SimulationEvent[] = [];
      const runtime = new SimulationRuntime({
        now: () => 1_000,
        initialPlayers: new Map([["player-1", { ...makePlayer("player-1"), manpower: 0, manpowerUpdatedAt: 1_000 }], ["player-2", makePlayer("player-2")]]),
        initialState: {
          tiles: [
            { x: 10, y: 9, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "SETTLEMENT" } },
            { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", muster: { ownerId: "player-1", amount, mode: "MARCH", targetX: 10, targetY: 12, updatedAt: 1_000, commitManpower: 400, capLevel: 100 } },
            { x: 10, y: 11, terrain: "LAND" },
            { x: 10, y: 12, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "SETTLEMENT" } }
          ] as DomainTileState[],
          activeLocks: []
        }
      });
      runtime.onEvent((event) => events.push(event));
      if (refuse) (runtime as unknown as { handleFrontierCommand: () => unknown }).handleFrontierCommand = () => ({ accepted: false });
      runtime.tickMuster(1_000);
      const accepted = events.some((event) => event.eventType === "COMMAND_ACCEPTED" && event.commandId.includes("muster-march:player-1:10,11"));
      const tile = runtime.exportState().tiles.find((t) => t.x === 10 && t.y === 10)!;
      return { accepted, amount: (JSON.parse(tile.musterJson!) as { amount: number }).amount };
    };
    const funded = march(600);
    expect(funded.accepted).toBe(true);
    expect(funded.amount).toBeLessThan(600);
    expect(funded.amount).toBeGreaterThanOrEqual(400);
    expect(march(400)).toEqual({ accepted: false, amount: 400 });
    // PR 3415 review: a refused claim left the flag short and the manpower in the pool.
    expect(march(600, true)).toEqual({ accepted: false, amount: 600 });
  });

  it("then strikes the town with what is left, without a second foothold it can't afford", () => {
    vi.useFakeTimers({ now: 1_000 });
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      const { runtime, clock, seen } = setUp(0, [{ x: 11, y: 11, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED" } as DomainTileState]);
      runtime.tickMuster(1_000);
      for (let i = 0; i < 90 && acceptedMusterMarchCommands(seen).length < 2; i += 1) {
        clock.now += 1_000;
        vi.advanceTimersByTime(1_000);
        runtime.tickMuster(clock.now);
      }
      const [, strike] = acceptedMusterMarchCommands(seen);
      expect(strike?.commandId).toContain("10,12");
      // The capped share went on one tile only: at least 700 of the 1,000 reaches the town.
      expect(-(strike?.combatResult?.manpowerDelta ?? 0)).toBeGreaterThanOrEqual(700);
    } finally {
      random.mockRestore();
      vi.useRealTimers();
    }
  });
});
