import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";
import { COMBAT_LOCK_MS } from "@border-empires/shared";
import { applyTileDeltasToSnapshot } from "../subscription-snapshot-cache/subscription-snapshot-cache.js";
import { createRuntimeTileDeltaFanout } from "../tile-delta-fanout-filter.js";
import { buildPlayer } from "./runtime.test-helpers.js";
import { SimulationRuntime } from "./runtime.js";

type SeedTiles = NonNullable<ConstructorParameters<typeof SimulationRuntime>[0]["initialState"]>["tiles"];
type SnapshotTile = PlayerSubscriptionSnapshot["tiles"][number];

const land = (ownerId: string, ownershipState: "FRONTIER" | "SETTLED") => ({ ownerId, ownershipState });

// "me" holds frontier land inside the reach of a rival's lone Relay Beacon at 19,10.
const seedTiles = (): SeedTiles => {
  const tiles: SeedTiles = [];
  for (let x = 5; x <= 40; x += 1) {
    for (let y = 3; y <= 17; y += 1) {
      const mine = x >= 9 && x <= 18 && y >= 7 && y <= 13;
      tiles.push({ x, y, terrain: "LAND", ...(mine ? land("me", "FRONTIER") : {}) });
    }
  }
  const put = (x: number, y: number, fields: Partial<SeedTiles[number]>): void => {
    Object.assign(tiles.find((tile) => tile.x === x && tile.y === y)!, fields);
  };
  put(8, 10, { ...land("me", "SETTLED"), town: { type: "MARKET", name: "Home", populationTier: "TOWN" } });
  put(18, 10, { muster: { ownerId: "me", amount: 999, mode: "HOLD", updatedAt: 0 } });
  put(19, 10, { ...land("rival", "SETTLED"), economicStructure: { ownerId: "rival", type: "RELAY_BEACON", status: "active" } });
  put(35, 10, { ...land("rival", "SETTLED"), town: { type: "MARKET", name: "Far", populationTier: "TOWN" } });
  return tiles;
};

// The simulation keeps each subscribed player's login snapshot current by merging the same per-player deltas it
// streams (simulation-service.ts TILE_DELTA_BATCH), and serves it as INIT on a reload or reconnect.
describe("rival reach after its Relay Beacon is captured", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  // Production filters every batch for each subscribed player in turn, and the loser's fog reveals share one global
  // sparse-delta baseline with the winner, so who else is online (and in which order) matters.
  it.each([
    ["only the winner online", ["me"]],
    ["the rival online, served first", ["rival", "me"]],
    ["the rival online, served last", ["me", "rival"]]
  ])("leaves the winner's cached login snapshot as soon as the fight resolves: %s", async (_label, subscribers) => {
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      initialPlayers: new Map([
        ["me", buildPlayer("me", { manpower: 10_000, mods: { attack: 1_000, defense: 1, income: 1, vision: 1 } })],
        ["rival", buildPlayer("rival")]
      ]),
      initialState: { tiles: seedTiles(), activeLocks: [] }
    });
    let snapshot: PlayerSubscriptionSnapshot = {
      playerId: "me",
      tiles: [...runtime.exportVisibleStateForPlayer("me").tiles].sort((a, b) => a.x - b.x || a.y - b.y) as SnapshotTile[]
    };
    const cachedReachAt = (x: number, y: number) => snapshot.tiles.find((tile) => tile.x === x && tile.y === y)?.reachOwnerId;
    expect(cachedReachAt(16, 8)).toBe("rival");

    const fanout = createRuntimeTileDeltaFanout<SnapshotTile>(() => runtime as unknown as ReturnType<Parameters<typeof createRuntimeTileDeltaFanout<SnapshotTile>>[0]>);
    runtime.onEvent((event) => {
      if (event.eventType !== "TILE_DELTA_BATCH") return;
      const transitions = runtime.takeVisionTransitions();
      for (const playerId of subscribers) {
        const filtered = fanout.filter(event.tileDeltas as SnapshotTile[], playerId, transitions);
        if (playerId === "me") snapshot = applyTileDeltasToSnapshot(snapshot, filtered);
      }
    });
    runtime.submitCommand({
      commandId: "take-beacon", sessionId: "s", playerId: "me", clientSeq: 1, issuedAt: 1_000, type: "ATTACK",
      payloadJson: JSON.stringify({ fromX: 18, fromY: 10, toX: 19, toY: 10 })
    });
    await Promise.resolve();
    vi.advanceTimersByTime(COMBAT_LOCK_MS + 100);

    const live = new Map(runtime.exportState().tiles.map((tile) => [`${tile.x},${tile.y}`, tile]));
    expect(live.get("19,10")?.ownerId).toBe("me");
    expect(live.get("16,8")?.reachOwnerId).toBeUndefined();
    const stale = snapshot.tiles
      .filter((tile) => live.get(`${tile.x},${tile.y}`)?.ownerId === "me" && (tile.reachOwnerId ?? undefined) !== live.get(`${tile.x},${tile.y}`)?.reachOwnerId)
      .map((tile) => `${tile.x},${tile.y}:${tile.reachOwnerId}`);
    expect(stale).toEqual([]);
  });
});
