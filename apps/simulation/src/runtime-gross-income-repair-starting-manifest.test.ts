import { STARTING_MODULE_TECH_ID, type DomainTileState } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { SimulationRuntime } from "./runtime/runtime.js";
import { buildPlayer } from "./runtime/runtime.test-helpers.js";

describe("Houses already in play when towns stopped making coin by themselves", () => {
  const boot = (techIds: string[]) => {
    const tiles: DomainTileState[] = [
      { x: 10, y: 10, terrain: "LAND", ownerId: "house", ownershipState: "SETTLED", afc: { ownerId: "house", status: "active", activatedAt: 1, landedAt: 1 } },
      { x: 14, y: 10, terrain: "LAND", ownerId: "house", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "TOWN", name: "Bare" } }
    ];
    const runtime = new SimulationRuntime({
      now: () => 1_000, seedTiles: new Map(), initialState: { tiles, activeLocks: [] },
      initialPlayers: new Map([["house", buildPlayer("house", { points: 0, techIds: new Set(techIds) })]])
    });
    runtime.repairZeroGrossIncomeSettlements(["house"]);
    return runtime;
  };
  const house = (runtime: SimulationRuntime) => runtime.exportState().players.find((player) => player.id === "house")!;

  // Without it a House with no coin and no Manufactory Manifest could never earn any again.
  it("are given the starting Manifest at boot, docked and without raising the next price", () => {
    const runtime = boot([]);
    expect(house(runtime).techIds).toContain(STARTING_MODULE_TECH_ID);
    expect(house(runtime).manifestsGifted).toBe(1);
    expect(runtime.exportState().tiles.find((tile) => tile.x === 10 && tile.y === 10)?.afcJson ?? "").toContain(STARTING_MODULE_TECH_ID);
    runtime.repairZeroGrossIncomeSettlements(["house"]);
    expect(house(runtime).manifestsGifted).toBe(1);
  });

  it("keep what they bought themselves as bought", () => {
    expect(house(boot([STARTING_MODULE_TECH_ID])).manifestsGifted ?? 0).toBe(0);
  });
});
