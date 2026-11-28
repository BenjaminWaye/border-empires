import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { COMBAT_LOCK_MS } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";
import { acceptedMusterMarchCommands, makePlayer } from "./muster-march-test-support.js";
import { musterMarchCounter } from "./muster-march-metrics.js";

// Regression (first-15 round 2, Priya): a march the commit screen had accepted stalled with "No target within
// range -- retrying", twice. Its only step toward the target was a tile already being fought over (Insurgents
// were attacking around her flag), so every candidate was skipped as locked and the flag reported that nothing
// was in range at all. It now waits for that fight and says so.

const RESOLVES_AT = 1_000 + COMBAT_LOCK_MS * 2;

const tiles = (): DomainTileState[] => [
  { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", muster: { ownerId: "player-1", amount: 200, mode: "MARCH", targetX: 10, targetY: 13, updatedAt: 1_000 } },
  { x: 10, y: 11, terrain: "LAND", ownerId: "player-2", ownershipState: "FRONTIER" },
  { x: 10, y: 12, terrain: "LAND", ownerId: "player-2", ownershipState: "FRONTIER" },
  { x: 10, y: 13, terrain: "LAND", ownerId: "player-2", ownershipState: "FRONTIER" },
  { x: 11, y: 12, terrain: "LAND", ownerId: "player-3", ownershipState: "SETTLED" }
];

const buildRuntime = (locked: boolean) => {
  const runtime = new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([["player-1", makePlayer("player-1")], ["player-2", makePlayer("player-2")], ["player-3", makePlayer("player-3")]]),
    seedTiles: new Map(),
    initialState: {
      tiles: tiles(),
      // player-3 is already fighting for the march's next step.
      activeLocks: locked
        ? [{ commandId: "p3-attack", playerId: "player-3", actionType: "ATTACK" as const, manpowerCost: 10, originX: 11, originY: 12, targetX: 10, targetY: 11, originKey: "11,12", targetKey: "10,11", resolvesAt: RESOLVES_AT, source: "command" as const }]
        : []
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

describe("MARCH whose next step is being fought over", () => {
  it("waits for that fight instead of reporting no target in range, and counts the wait", () => {
    const before = musterMarchCounter("blockedByFight");
    const { runtime, seen } = buildRuntime(true);
    runtime.tickMuster(1_000);
    expect(acceptedMusterMarchCommands(seen).map((e) => e.commandId)).toEqual([]);
    const muster = flagMuster(runtime);
    expect(muster?.mode).toBe("MARCH");
    expect(muster?.noTargetInRange).toBeUndefined();
    expect(muster?.blockedByFight).toEqual({ x: 10, y: 11 });
    expect(muster?.nextActionAt).toBe(RESOLVES_AT);
    expect(musterMarchCounter("blockedByFight")).toBe(before + 1);
  });

  it("marches as before when nothing is in the way", () => {
    const { runtime, seen } = buildRuntime(false);
    runtime.tickMuster(1_000);
    expect(acceptedMusterMarchCommands(seen)).toHaveLength(1);
    expect(flagMuster(runtime)?.blockedByFight).toBeUndefined();
  });
});
