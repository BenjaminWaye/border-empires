import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { acceptedAttackTargets, makePlayer } from "./muster-march-test-support.js";
import { musterMarchCounter } from "./muster-march-metrics.js";

// Regression (first-15 round 2, pt-predator): a march committed against House Galewright at (0, 252) reported
// fighting at (14, 283) and then (629, 283) -- House Vanecliff's land on the way -- and then stalled with "No
// target in range". A march sent against one House now fights only that House (and Insurgents) on the way;
// another House's land in the way stops it with a reason instead.

const flag: DomainTileState = {
  x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED",
  muster: { ownerId: "player-1", amount: 500, mode: "MARCH", targetX: 10, targetY: 13, updatedAt: 1_000 }
};

const build = (between: string) => {
  const runtime = new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map(["player-1", "galewright", "vanecliff", "barbarian-1"].map((id) => [id, makePlayer(id)])),
    seedTiles: new Map(),
    initialState: {
      tiles: [
        flag,
        { x: 10, y: 11, terrain: "LAND", ownerId: between, ownershipState: "FRONTIER" },
        { x: 10, y: 12, terrain: "LAND", ownerId: "galewright", ownershipState: "FRONTIER" },
        { x: 10, y: 13, terrain: "LAND", ownerId: "galewright", ownershipState: "SETTLED" }
      ],
      activeLocks: []
    }
  });
  const seen: SimulationEvent[] = [];
  runtime.onEvent((event) => seen.push(event));
  return { runtime, seen };
};

const flagMuster = (runtime: SimulationRuntime) => {
  const tile = runtime.exportState().tiles.find((t) => t.x === 10 && t.y === 10);
  return tile?.musterJson ? JSON.parse(tile.musterJson) : undefined;
};

describe("MARCH against one House", () => {
  it("doesn't attack another House on the way: it stops and says whose land blocks it", () => {
    const before = musterMarchCounter("routeBlocked");
    const { runtime, seen } = build("vanecliff");
    runtime.tickMuster(1_000);
    expect(acceptedAttackTargets(seen)).toEqual([]);
    const muster = flagMuster(runtime);
    expect(muster?.routeBlockedBy).toEqual({ x: 10, y: 11, ownerId: "vanecliff" });
    expect(muster?.noTargetInRange).toBeUndefined();
    expect(musterMarchCounter("routeBlocked")).toBe(before + 1);
  });

  it("still fights the target House, and Insurgents, on the way", () => {
    for (const between of ["galewright", "barbarian-1"]) {
      const { runtime, seen } = build(between);
      runtime.tickMuster(1_000);
      expect(acceptedAttackTargets(seen)).toEqual(["10,11"]);
      expect(flagMuster(runtime)?.routeBlockedBy).toBeUndefined();
    }
  });
});
