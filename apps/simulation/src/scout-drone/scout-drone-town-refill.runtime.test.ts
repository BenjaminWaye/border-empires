import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { SCOUT_DRONE_MAX_CHARGES, type ScoutChargeGrantedPayload, type ScoutDronePayload } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";
import { scoutTownRefillCounters } from "./scout-drone-town-refill.js";

// Owner decision 2026-11-30, end to end through the real runtime: the drone flies over a town the player
// has never seen and one charge comes back; after a restart (explored memory and spends restored) the same
// town seen again pays nothing.
const humanPlayer = (id: string, spends?: number[]) => ({
  id,
  isAi: false,
  points: 1_000,
  manpower: 1_000,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>(),
  ...(spends ? { scoutChargeSpends: spends } : {})
});

const town = { type: "SETTLEMENT", populationTier: "SETTLEMENT" } as unknown as DomainTileState["town"];

// Land rows 15..25, x 0..60; player-1 holds x 10..14 on row 20 (AFC at 12, 20); a neutral town at (25, 20).
const worldTiles = (): DomainTileState[] => {
  const tiles: DomainTileState[] = [];
  for (let y = 15; y <= 25; y += 1) {
    for (let x = 0; x <= 60; x += 1) {
      const owned = y === 20 && x >= 10 && x <= 14;
      tiles.push({
        x,
        y,
        terrain: "LAND",
        ...(owned ? { ownerId: "player-1", ownershipState: "SETTLED" as const } : {}),
        ...(owned && x === 12 ? { afc: { ownerId: "player-1", status: "active" as const } } : {}),
        ...(x === 25 && y === 20 ? { town } : {})
      });
    }
  }
  return tiles;
};

type Clock = { now: number };

const fly = async (runtime: SimulationRuntime, clock: Clock, events: SimulationEvent[], commandId: string, clientSeq: number): Promise<void> => {
  runtime.tickWatchtowerReveals(clock.now); // the first scout tick arms the refill (booted)
  runtime.submitCommand({ commandId, sessionId: "session-1", playerId: "player-1", clientSeq, issuedAt: clock.now, type: "EXPLORE", payloadJson: JSON.stringify({ x: 34, y: 20 }) });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(events.find((event) => event.eventType === "COMMAND_REJECTED")).toBeUndefined();
  const launch = events.filter((event) => event.eventType === "PLAYER_MESSAGE" && event.messageType === "SCOUT_DRONE").at(-1);
  const flight = launch?.eventType === "PLAYER_MESSAGE" ? (JSON.parse(launch.payloadJson) as ScoutDronePayload).flight : null;
  for (const step of flight!.steps) {
    clock.now = step.at;
    runtime.tickWatchtowerReveals(clock.now);
  }
};

const grants = (events: SimulationEvent[]): ScoutChargeGrantedPayload[] =>
  events.flatMap((event) => (event.eventType === "PLAYER_MESSAGE" && event.messageType === "SCOUT_CHARGE_GRANTED" ? [JSON.parse(event.payloadJson) as ScoutChargeGrantedPayload] : []));

const spendsOf = (runtime: SimulationRuntime): number[] => runtime.exportState().players.find((player) => player.id === "player-1")?.scoutChargeSpends ?? [];

describe("scout drone charge refill on a found town (runtime)", () => {
  it("gives back one charge when the drone finds a new town, once, and not again after a restart", async () => {
    const clock: Clock = { now: 1_000 };
    const events: SimulationEvent[] = [];
    const first = new SimulationRuntime({
      now: () => clock.now,
      initialPlayers: new Map([["player-1", humanPlayer("player-1", [500, 600])]]),
      seedTiles: new Map(),
      initialState: { tiles: worldTiles(), activeLocks: [] }
    });
    first.onEvent((event) => events.push(event));
    await fly(first, clock, events, "explore-1", 1);
    // Two spends before, one for the flight, one back for the town.
    expect(grants(events)).toEqual([expect.objectContaining({ type: "SCOUT_CHARGE_GRANTED", reason: "TOWN_FOUND", x: 25, y: 20 })]);
    expect(grants(events)[0]!.charges.usedAt).toHaveLength(2);
    expect(spendsOf(first)).toHaveLength(2);
    expect(spendsOf(first).length).toBeLessThan(SCOUT_DRONE_MAX_CHARGES);

    // Fly the same route again: the town is explored now and pays nothing.
    await fly(first, clock, events, "explore-2", 2);
    expect(grants(events)).toHaveLength(1);
    expect(spendsOf(first)).toHaveLength(3);

    // Restart from the snapshot: explored memory and spends come back; booting rebuilds coverage without paying,
    // and the next flight over the town pays nothing either.
    const snapshot = first.exportSnapshotSections().initialState;
    const restartedEvents: SimulationEvent[] = [];
    const restarted = new SimulationRuntime({
      now: () => clock.now,
      initialPlayers: new Map([["player-1", humanPlayer("player-1", spendsOf(first))]]),
      seedTiles: new Map(),
      initialState: { ...snapshot, reachBorder: [], tiles: worldTiles(), activeLocks: [] }
    });
    restarted.onEvent((event) => restartedEvents.push(event));
    expect(spendsOf(restarted)).toHaveLength(3);
    await fly(restarted, clock, restartedEvents, "explore-3", 3);
    expect(grants(restartedEvents)).toEqual([]);
    expect(spendsOf(restarted)).toHaveLength(4);
  });

  it("pays nothing for towns already in sight when the runtime boots", async () => {
    const clock: Clock = { now: 1_000 };
    const events: SimulationEvent[] = [];
    // The town sits next to the player's land, so it is in sight from the first moment.
    const tiles = worldTiles().map((tile) => (tile.x === 15 && tile.y === 20 ? { ...tile, town } : tile));
    const runtime = new SimulationRuntime({
      now: () => clock.now,
      initialPlayers: new Map([["player-1", humanPlayer("player-1", [500])]]),
      seedTiles: new Map(),
      initialState: { tiles, activeLocks: [] }
    });
    runtime.onEvent((event) => events.push(event));
    runtime.tickWatchtowerReveals(clock.now);
    expect(grants(events)).toEqual([]);
    expect(spendsOf(runtime)).toEqual([500]);
  });

  it("pays nothing for towns in sight when a House lands", () => {
    // Towns every 4 tiles, so whatever site the House lands on has some in sight.
    const tiles: DomainTileState[] = [];
    for (let y = 0; y <= 40; y += 1) for (let x = 0; x <= 40; x += 1) tiles.push({ x, y, terrain: "LAND", ...(x % 4 === 0 && y % 4 === 0 ? { town } : {}) });
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      initialPlayers: new Map([["player-2", { ...humanPlayer("player-2", [500, 600]), id: "player-2" }]]),
      seedTiles: new Map(),
      initialState: { tiles, activeLocks: [] }
    });
    const events: SimulationEvent[] = [];
    runtime.onEvent((event) => events.push(event));
    runtime.tickWatchtowerReveals(1_000);
    const before = scoutTownRefillCounters.snapshot();
    expect(runtime.ensurePlayerHasSpawnTerritory("player-2")).toBe(true);
    runtime.tickWatchtowerReveals(2_000);
    const after = scoutTownRefillCounters.snapshot();
    expect(after.landing).toBeGreaterThan(before.landing);
    expect(after.granted).toBe(before.granted);
    expect(grants(events)).toEqual([]);
    expect(runtime.exportState().players.find((player) => player.id === "player-2")?.scoutChargeSpends).toEqual([500, 600]);
  });
});
