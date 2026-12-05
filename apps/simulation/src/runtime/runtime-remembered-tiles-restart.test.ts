import { describe, expect, it } from "vitest";

import { SimulationRuntime } from "./runtime.js";
import { buildPlayer } from "./runtime.test-helpers.js";

// Regression (playtest 2026-12-05): after a server restart, farmland and a
// waystation the player had seen disappeared from the fog until they looked
// again. What stood on fogged tiles lived only in the browser tab; the
// simulation saved which tiles were explored but not what was on them. It now
// keeps the last-seen contents, saves them in snapshots and sends them on subscribe.
type InitialState = ReturnType<SimulationRuntime["exportSnapshotSections"]>["initialState"];

const buildRuntime = (initialState?: Partial<InitialState>) =>
  new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([["explorer-1", buildPlayer("explorer-1", { mods: { attack: 1, defense: 1, income: 1, vision: 1 } })]]),
    initialState: {
      ...(initialState ? { ...initialState, reachBorder: [] } : {}),
      tiles: [
        { x: 200, y: 200, terrain: "LAND", ownerId: "explorer-1", ownershipState: "SETTLED" },
        // A rival's farm far outside the player's vision.
        { x: 10, y: 10, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED", economicStructure: { type: "FARM", status: "active" } } as never
      ],
      activeLocks: []
    }
  });

const lastSeen = [
  { playerId: "explorer-1", x: 10, y: 10, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED", economicStructure: { type: "FARM", status: "active" } },
  { playerId: "explorer-1", x: 12, y: 10, terrain: "LAND", resource: "FARM" }
];

describe("simulation runtime — remembered fog tiles survive restart", () => {
  it("serves what the player last saw on a fogged tile after a restart", () => {
    const first = buildRuntime({ rememberedTiles: lastSeen } as Partial<InitialState>);
    const snapshot = first.exportSnapshotSections().initialState;
    expect(snapshot.rememberedTiles?.map((entry) => entry.playerId)).toEqual(["explorer-1", "explorer-1"]);

    const restarted = buildRuntime(snapshot);
    const [structure, farmland] = restarted.fogMemoryFor("explorer-1").rememberedTiles;
    expect(structure).toMatchObject({ x: 10, y: 10, ownerId: "rival", visibilityState: "FOG" });
    expect(JSON.parse(structure!.economicStructureJson!)).toMatchObject({ type: "FARM" });
    expect(farmland).toMatchObject({ x: 12, y: 10, resource: "FARM", visibilityState: "FOG" });
  });

  it("never reveals a fogged tile's contents the player did not see", () => {
    const runtime = buildRuntime();
    expect(runtime.fogMemoryFor("explorer-1").rememberedTiles).toEqual([]);
  });

  it("starts empty on a snapshot written before remembered tiles were saved", () => {
    const first = buildRuntime({ rememberedTiles: lastSeen } as Partial<InitialState>);
    const { rememberedTiles: _dropped, ...legacy } = first.exportSnapshotSections().initialState;
    expect(buildRuntime(legacy).fogMemoryFor("explorer-1").rememberedTiles).toEqual([]);
  });
});
