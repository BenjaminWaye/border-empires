/**
 * Owner decision 2026-12-22: a town may hold any number of Ancillary Factories,
 * so a player can pour manpower into one city. Neural Works pays per factory,
 * not per town with a factory.
 */
import { describe, expect, it, vi } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { economicStructureBuildDurationMs } from "@border-empires/shared";
import { afcModuleFixtureTile } from "../afc-test-fixture/afc-test-fixture.js";
import {
  buildConnectedTownNetworkForPlayer,
  neuralWorksNetworkAncillaryFactoryCountForPlayer
} from "../economy-network/economy-network.js";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer, collectEvents } from "./runtime.test-helpers.js";

const owned = { terrain: "LAND" as const, ownerId: "player-1", ownershipState: "SETTLED" as const };

const RING = [[15, 15], [16, 15], [17, 15], [15, 16], [17, 16], [15, 17]] as const;

const runtimeWithOneTown = () => {
  const runtime = new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([
      ["player-1", buildPlayer("player-1", { points: 5_000, manpower: 10_000, techIds: new Set<string>(["remade-concordat"]) })]
    ]),
    initialState: {
      tiles: [
        afcModuleFixtureTile("player-1"),
        { x: 16, y: 16, ...owned, town: { name: "Town A", type: "FARMING", populationTier: "TOWN" } },
        ...RING.map(([x, y]) => ({ x, y, ...owned })),
        ...Array.from({ length: 12 }, (_, i) => ({ x: 24 + (i % 4), y: 16 + Math.floor(i / 4), ...owned, resource: "FARM" as const }))
      ],
      activeLocks: []
    }
  });
  runtime.exportPlayerDebugSnapshot(); // settle the one-time cap grant
  return runtime;
};

const buildFactoryAt = async (runtime: SimulationRuntime, x: number, y: number, seq: number) => {
  const raw = (runtime as unknown as { state: { players: Map<string, { manpower: number }> } }).state.players.get("player-1")!;
  raw.manpower = 10_000;
  runtime.submitCommand({
    commandId: `factory-${seq}`, sessionId: "session-1", playerId: "player-1", clientSeq: seq, issuedAt: 1_000,
    type: "BUILD_ECONOMIC_STRUCTURE",
    payloadJson: JSON.stringify({ x, y, structureType: "ANCILLARY_FACTORY" })
  });
  await Promise.resolve();
  vi.advanceTimersByTime(economicStructureBuildDurationMs("ANCILLARY_FACTORY"));
  await Promise.resolve();
};

const regenPerDay = (runtime: SimulationRuntime): number =>
  (runtime.exportPlayerDebugSnapshot().find((player) => player.id === "player-1")?.manpowerRegenPerMinute ?? 0) * 1_440;

const factories = (runtime: SimulationRuntime) =>
  runtime.exportState().tiles.filter((tile) => tile.economicStructureJson?.includes("ANCILLARY_FACTORY")).length;

describe("Ancillary Factory stacking", () => {
  it.each([
    ["the town tile", [[16, 16], [16, 16], [16, 16]]],
    ["its support tiles", [[15, 15], [16, 15], [17, 15]]]
  ] as const)("accepts a third factory in one town, built from %s", async (_path, targets) => {
    vi.useFakeTimers();
    try {
      const runtime = runtimeWithOneTown();
      const seen = collectEvents(runtime);
      const before = regenPerDay(runtime);
      for (const [i, [x, y]] of targets.entries()) await buildFactoryAt(runtime, x, y, i + 1);
      expect(seen.filter((event) => event.eventType === "COMMAND_REJECTED")).toEqual([]);
      expect(factories(runtime)).toBe(3);
      expect(regenPerDay(runtime) - before).toBeCloseTo(900, 0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts every copy in the network for Neural Works", () => {
    const town = (x: number, y: number): DomainTileState => ({ x, y, ...owned, town: { name: `T${x}`, type: "FARMING", populationTier: "TOWN" } });
    const building = (x: number, y: number, type: "ANCILLARY_FACTORY" | "NEURAL_WORKS"): DomainTileState => ({
      x, y, ...owned, economicStructure: { ownerId: "player-1", type, status: "active" }
    });
    const tiles = new Map(
      [
        town(10, 10), building(9, 9, "NEURAL_WORKS"), building(9, 10, "ANCILLARY_FACTORY"), building(9, 11, "ANCILLARY_FACTORY"),
        { x: 11, y: 10, ...owned }, { x: 12, y: 10, ...owned }, { x: 13, y: 10, ...owned },
        town(14, 10), building(15, 9, "ANCILLARY_FACTORY"), building(15, 10, "ANCILLARY_FACTORY"), building(15, 11, "ANCILLARY_FACTORY")
      ].map((tile) => [`${tile.x},${tile.y}`, tile as DomainTileState] as const)
    );
    const network = buildConnectedTownNetworkForPlayer({ id: "player-1", techIds: [], domainIds: [] }, tiles, tiles.values());
    expect(neuralWorksNetworkAncillaryFactoryCountForPlayer("player-1", tiles, network, ["10,10", "14,10"])).toBe(5);
  });
});
