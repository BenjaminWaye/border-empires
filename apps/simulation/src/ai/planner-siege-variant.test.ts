import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";

import { mergePlannerTileDelta, toPlannerTileDelta } from "./planner-tile-delta-merge.js";
import { toPlannerTileView } from "./planner-world-view-slice.js";

// The AI's siege coverage compares tiers (build/siege-aura-coverage.ts), so the
// planner's tile view must keep a siege engine's variant on both feeds.
describe("planner siege variant", () => {
  it("keeps the variant when building a planner tile from world state", () => {
    const tile = {
      x: 3, y: 4, terrain: "LAND", ownerId: "ai-1",
      siegeBattery: { ownerId: "ai-1", status: "active", variant: "SIEGE_TOWER" }
    } as unknown as DomainTileState;
    expect(toPlannerTileView(tile).siegeBattery).toEqual({ ownerId: "ai-1", status: "active", variant: "SIEGE_TOWER" });
  });

  it("keeps the variant through a tile delta, and drops none when absent", () => {
    const merged = mergePlannerTileDelta(undefined, {
      x: 3, y: 4, terrain: "LAND",
      siegeBatteryJson: JSON.stringify({ ownerId: "ai-1", status: "active", variant: "DREAD_TOWER" })
    });
    expect(merged?.siegeBattery).toEqual({ ownerId: "ai-1", status: "active", variant: "DREAD_TOWER" });
    const roundTrip = mergePlannerTileDelta(undefined, toPlannerTileDelta(merged!));
    expect(roundTrip?.siegeBattery?.variant).toBe("DREAD_TOWER");
    const plain = mergePlannerTileDelta(undefined, {
      x: 3, y: 4, terrain: "LAND", siegeBatteryJson: JSON.stringify({ ownerId: "ai-1", status: "active" })
    });
    expect(plain?.siegeBattery).toEqual({ ownerId: "ai-1", status: "active" });
  });
});
