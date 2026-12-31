import { STARTING_MODULE_TECH_ID, type DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { describe, expect, it } from "vitest";
import { SimulationRuntime } from "../runtime/runtime.js";
import { collectEvents } from "../runtime/runtime.test-helpers.js";

describe("starting Manifest", () => {
  // Regression: a new House's screen listed its starting module as not owned, so buying the guide's pick failed.
  it("tells a House that just landed which Manifests it holds", () => {
    const tiles: DomainTileState[] = [];
    for (let y = 0; y <= 20; y += 1) for (let x = 0; x <= 24; x += 1) tiles.push({ x, y, terrain: "LAND" });
    const runtime = new SimulationRuntime({ now: () => 1_000, initialPlayers: new Map(), seedTiles: new Map(), initialState: { tiles, activeLocks: [] } });
    const events = collectEvents(runtime) as SimulationEvent[];
    expect(runtime.ensurePlayerHasSpawnTerritory("newcomer")).toBe(true);
    const updates = events.flatMap((event) => (event.eventType === "TECH_UPDATE" && event.playerId === "newcomer" ? [JSON.parse(event.payloadJson) as { techIds: string[]; nextChoices: string[] }] : []));
    expect(updates).toHaveLength(1);
    expect(updates[0]!.techIds).toEqual([STARTING_MODULE_TECH_ID]);
    expect(updates[0]!.nextChoices).not.toContain(STARTING_MODULE_TECH_ID);
  });
});
