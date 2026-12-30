import { describe, expect, it } from "vitest";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer, collectEvents } from "./runtime.test-helpers.js";

// First-15 playtest (confirmed in the PR #3095 sweep): garrisoning a food tile fed an unfed town, and the top bar
// showed "+4 free" FOOD at once, but the town kept reading "Unfed" and 0 coin for up to a minute. Its isFed was
// only re-sent on the 60s population growth tick. The settle that changes FOOD supply now re-sends it.
let clientSeq = 0;
const command = (commandId: string, type: CommandEnvelope["type"], payload: unknown): CommandEnvelope => ({
  commandId, sessionId: "session-1", playerId: "player-1", clientSeq: ++clientSeq, issuedAt: 1_000, type, payloadJson: JSON.stringify(payload)
});

type TownWire = { isFed?: boolean; goldPerMinute?: number };
const townOf = (tile: { townJson?: string } | undefined): TownWire | undefined =>
  tile?.townJson ? (JSON.parse(tile.townJson) as TownWire) : undefined;

// supportCurrent/supportMax mark a real town summary, so the wire delta re-derives its coin (refreshTownEconomyFields).
// A TOWN-tier town needs 4 FOOD; each FISH tile supplies 2. One settled FISH leaves it short until the second settles.
const setup = (secondTileResource: "FISH" | undefined) => {
  const tasks: Array<() => void> = [];
  const runtime = new SimulationRuntime({
    now: () => 1_000,
    scheduleAfter: (_delayMs, task) => { tasks.push(task); },
    initialPlayers: new Map([["player-1", buildPlayer("player-1", { points: 10_000, manpower: 10_000, manpowerUpdatedAt: 1_000 })]]),
    seedTiles: new Map(),
    initialState: {
      tiles: [
        { x: 40, y: 40, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Home", type: "FARMING", populationTier: "TOWN", population: 50_000, maxPopulation: 5_000_000, isFed: false, supportCurrent: 0, supportMax: 0 } },
        { x: 40, y: 41, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FISH" },
        { x: 41, y: 40, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER", ...(secondTileResource ? { resource: secondTileResource } : {}) },
        // A town makes coin once it has a working coin building, which takes the FARM's 1 FOOD.
        { x: 39, y: 41, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FARM" },
        { x: 39, y: 40, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "TRADE_NEXUS", status: "active" } }
      ],
      activeLocks: []
    }
  });
  const seen = collectEvents(runtime);
  const runAll = (): void => { while (tasks.length) tasks.shift()?.(); };
  return { runtime, seen, runAll };
};

const settleSecondTile = async (secondTileResource: "FISH" | undefined) => {
  const { runtime, seen, runAll } = setup(secondTileResource);
  runtime.submitCommand(command("settle-1", "SETTLE", { x: 41, y: 40 }));
  await Promise.resolve();
  runAll();
  expect(runtime.exportState().tiles.find((tile) => tile.x === 41 && tile.y === 40)?.ownershipState).toBe("SETTLED");
  const townDeltas = seen
    .filter((event) => event.eventType === "TILE_DELTA_BATCH" && event.commandId === "settle-1")
    .flatMap((event) => (event as { tileDeltas?: Array<{ x: number; y: number; townJson?: string }> }).tileDeltas ?? [])
    .filter((delta) => delta.x === 40 && delta.y === 40);
  return { runtime, townDeltas };
};

describe("settling a food tile re-sends the towns it feeds", () => {
  it("pushes the town as fed, with its coin rate, as part of the settle", async () => {
    const { runtime, townDeltas } = await settleSecondTile("FISH");
    // No population growth tick has run.
    expect(townDeltas.map(townOf)).toContainEqual(expect.objectContaining({ isFed: true }));
    expect(townDeltas.map(townOf).find((town) => town?.isFed)?.goldPerMinute ?? 0).toBeGreaterThan(0);
    expect(townOf(runtime.exportState().tiles.find((tile) => tile.x === 40 && tile.y === 40))?.isFed).toBe(true);
  });

  it("leaves the towns alone when the settle does not change FOOD supply", async () => {
    const { runtime, townDeltas } = await settleSecondTile(undefined);
    expect(townDeltas).toEqual([]);
    expect(townOf(runtime.exportState().tiles.find((tile) => tile.x === 40 && tile.y === 40))?.isFed).toBe(false);
  });
});
