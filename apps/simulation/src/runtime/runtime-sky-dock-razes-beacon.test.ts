import { afterEach, describe, expect, it, vi } from "vitest";
import { RAZED_WRECK_DURATION_MS } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationTileWireDelta } from "../runtime-types.js";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer } from "./runtime.test-helpers.js";

// A Sky Dock bombardment that strips a tile's owner razes its Relay Beacon the
// same way Aether Lance, capture and abandon do (capture-structures.ts).
// Before this the beacon stayed standing on the unclaimed tile.
const NOW = 1_000;

const bombard = async (target: Partial<DomainTileState>) => {
  // Every roll lands above the miss chance, so the target tile is always hit.
  vi.spyOn(Math, "random").mockReturnValue(0.999);
  const own = { terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" } as const;
  const runtime = new SimulationRuntime({
    now: () => NOW,
    seedTiles: new Map(),
    initialPlayers: new Map([
      ["player-1", buildPlayer("player-1", { points: 20_000, manpower: 10_000 })],
      ["player-2", buildPlayer("player-2", { manpower: 100 })]
    ]),
    initialState: {
      tiles: [
        { ...own, x: 0, y: 0, economicStructure: { ownerId: "player-1", type: "SKY_DOCK", status: "active" } },
        { ...own, x: 1, y: 0, economicStructure: { ownerId: "player-1", type: "AMBARIC_TRANSFORMER", status: "active" } },
        // CRYSTAL and FOOD slots so neither structure is dormant.
        ...[3, 4, 6, 7].map((x) => ({ ...own, x, y: 0, resource: "GEMS" as const })),
        { ...own, x: 5, y: 0, resource: "FISH" },
        { x: 2, y: 20, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", ...target },
        // Distant land keeps player-2 alive, so no elimination respawn lands on the bombed tile.
        { x: 60, y: 60, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED" }
      ],
      activeLocks: []
    }
  });
  const deltas: SimulationTileWireDelta[] = [];
  runtime.onEvent((event) => {
    if (event.eventType === "TILE_DELTA_BATCH" && event.commandId === "bombard-beacon") deltas.push(...event.tileDeltas);
  });
  runtime.submitCommand({
    commandId: "bombard-beacon",
    sessionId: "session-1",
    playerId: "player-1",
    clientSeq: 1,
    issuedAt: NOW,
    type: "SKY_DOCK_BOMBARD",
    payloadJson: JSON.stringify({ fromX: 0, fromY: 0, toX: 2, toY: 20 })
  });
  await Promise.resolve();
  const tile = runtime.exportState().tiles.find((entry) => entry.x === 2 && entry.y === 20);
  expect(tile).toBeDefined();
  expect(tile?.ownerId).toBeUndefined();
  // The last delta for the tile is what the bomber's client ends up showing.
  return { tile, delta: deltas.filter((entry) => entry.x === 2 && entry.y === 20).at(-1) };
};

describe("Sky Dock bombardment razes Relay Beacons", () => {
  afterEach(() => vi.restoreAllMocks());

  it("destroys a finished beacon and leaves its wreck", async () => {
    const { tile, delta } = await bombard({ economicStructure: { ownerId: "player-2", type: "RELAY_BEACON", status: "active" } });
    expect(tile?.economicStructureJson).toBeUndefined();
    expect(tile?.razedWreck).toBe("RELAY_BEACON");
    expect(tile?.razedWreckUntil).toBe(NOW + RAZED_WRECK_DURATION_MS);
    // Present but empty: a missing key would leave the beacon on the client's map.
    expect(delta).toHaveProperty("economicStructureJson");
    expect(delta?.economicStructureJson).toBeFalsy();
    expect(delta?.razedWreck).toBe("RELAY_BEACON");
  });

  it("clears a beacon that was still under construction", async () => {
    const { tile } = await bombard({
      economicStructure: { ownerId: "player-2", type: "RELAY_BEACON", status: "under_construction", startedAt: 0, completesAt: NOW + 60_000 }
    });
    expect(tile?.economicStructureJson).toBeUndefined();
    expect(tile?.razedWreck).toBeUndefined();
  });

  it("destroys a siege structure and leaves its wreck", async () => {
    const { tile, delta } = await bombard({ siegeBattery: { ownerId: "player-2", status: "active", variant: "SIEGE_TOWER" } });
    expect(tile?.siegeBatteryJson).toBeUndefined();
    expect(tile?.razedWreck).toBe("SIEGE_TOWER");
    expect(delta).toHaveProperty("siegeBatteryJson");
    expect(delta?.siegeBatteryJson).toBeFalsy();
  });

  it("drops a fort mid-upgrade back to its standing tier", async () => {
    const { tile } = await bombard({
      fort: { ownerId: "player-2", status: "under_construction", variant: "TITANIUM_BASTION", upgradingFrom: "FORT", startedAt: 0, completesAt: NOW + 60_000 }
    });
    expect(JSON.parse(tile?.fortJson ?? "{}")).toMatchObject({ status: "active", variant: "FORT" });
  });

  it("leaves other finished buildings standing", async () => {
    const { tile } = await bombard({ economicStructure: { ownerId: "player-2", type: "MANUFACTORY", status: "active" } });
    expect(tile?.economicStructureJson).toContain("MANUFACTORY");
  });
});
