import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";

// Owner decision 2026-11-27: a human House redeploys only onto a viable
// landing site. Withdrawal releases all its land before landing again, so on
// a map with no viable site it must be refused up front, or the House would
// be left with nothing.
const flush = async (): Promise<void> => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

// Every tile sits inside the rival towns' reach; "p" holds a strip with no AFC.
const crowdedWorld = (): DomainTileState[] => {
  const tiles: DomainTileState[] = [];
  for (let y = 7; y <= 13; y += 1) {
    for (let x = 8; x <= 16; x += 1) {
      const isTown = y === 10 && (x === 10 || x === 14);
      if (isTown) tiles.push({ x, y, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED", town: { name: `Rival ${x}`, type: "FARMING", populationTier: "TOWN" } });
      else if (y === 7) tiles.push({ x, y, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED" });
      else tiles.push({ x, y, terrain: "LAND" });
    }
  }
  return tiles;
};

describe("withdraw and redeploy with no viable landing site", () => {
  it("is refused and the House keeps its land", async () => {
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      scheduleAfter: (_delay, callback) => callback(),
      initialPlayers: new Map([["rival", buildPlayer("rival")], ["p", buildPlayer("p")]]),
      seedTiles: new Map(),
      initialState: { tiles: crowdedWorld(), activeLocks: [] }
    });
    const ownedBefore = runtime.exportState().tiles.filter((tile) => tile.ownerId === "p").length;
    expect(ownedBefore).toBeGreaterThan(0);
    const events = collectEvents(runtime);

    runtime.submitCommand({ type: "WITHDRAW_AND_REDEPLOY", commandId: "withdraw-1", playerId: "p", sessionId: "test", clientSeq: 1, issuedAt: 1_000, payloadJson: "{}" });
    await flush();

    expect(events.some((event) => event.commandId === "withdraw-1" && event.eventType === "COMMAND_REJECTED")).toBe(true);
    expect(runtime.exportState().tiles.filter((tile) => tile.ownerId === "p").length).toBe(ownedBefore);
  });
});

// PR #3225 review: withdrawing silently forfeited an ally's flag raised on the House's land.
describe("withdraw with an ally's flag on the House's land", () => {
  it("sends the ally's troops home and tells the ally the flag is gone", async () => {
    const tiles: DomainTileState[] = [];
    for (let x = 0; x <= 40; x += 1) for (let y = 0; y <= 30; y += 1) tiles.push({ x, y, terrain: "LAND" });
    const own = (x: number, y: number, ownerId: string): DomainTileState => {
      const tile = tiles.find((t) => t.x === x && t.y === y)!;
      tile.ownerId = ownerId; tile.ownershipState = "SETTLED";
      return tile;
    };
    own(5, 5, "p");
    own(4, 5, "ally").town = { name: "Ally Town", type: "FARMING", populationTier: "TOWN" }; // a manpower cap to refund into
    own(5, 5, "p").muster = { ownerId: "ally", amount: 40, mode: "HOLD", updatedAt: 1_000, setAt: 1_000 };
    const ally = buildPlayer("ally", { manpower: 10, allies: new Set(["p"]) });
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      scheduleAfter: (_delay, callback) => callback(),
      initialPlayers: new Map([["p", buildPlayer("p", { allies: new Set(["ally"]) })], ["ally", ally]]),
      seedTiles: new Map(),
      initialState: { tiles, activeLocks: [] }
    });
    const events = collectEvents(runtime);
    ally.manpower = 100; // below the cap, so the refund shows
    const before = runtime.exportPlayerDebugSnapshot().find((p) => p.id === "ally")!.manpower;
    runtime.submitCommand({ type: "WITHDRAW_AND_REDEPLOY", commandId: "withdraw-ally", playerId: "p", sessionId: "test", clientSeq: 1, issuedAt: 1_000, payloadJson: "{}" });
    await flush();
    expect(events.some((event) => event.commandId === "withdraw-ally" && event.eventType === "COMMAND_RESOLVED")).toBe(true);
    expect(runtime.exportPlayerDebugSnapshot().find((p) => p.id === "ally")!.manpower).toBe(before + 40);
    const allyDeltas = events.filter((event) => event.eventType === "TILE_DELTA_BATCH" && event.playerId === "ally");
    expect(allyDeltas.some((event) => event.eventType === "TILE_DELTA_BATCH" && event.tileDeltas.some((d) => d.x === 5 && d.y === 5 && d.musterJson === ""))).toBe(true);
  });
});
