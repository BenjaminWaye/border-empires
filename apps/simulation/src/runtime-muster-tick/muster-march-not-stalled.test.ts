import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import type { DomainTileState } from "@border-empires/game-domain";
import { SimulationRuntime } from "../runtime/runtime.js";
import { makePlayer } from "./muster-march-test-support.js";

// Regression (six-player playtest 2026-12-29, Mark and Jay): the tracker said "Flag stalled: No target in range"
// while the army was walking, and the army stood still between tiles. A search made during the flag's own claim finds
// no other step: it recorded "no target in range" and a full cooldown, both of which outlived the claim.
const START = 1_000;
const LAST_Y = 15;

const tiles = (): DomainTileState[] => [
  { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", muster: { ownerId: "player-1", amount: 400, mode: "MARCH", targetX: 10, targetY: LAST_Y, updatedAt: START } },
  ...Array.from({ length: LAST_Y - 10 }, (_, i): DomainTileState => ({ x: 10, y: 11 + i, terrain: "LAND" }))
];

describe("a MARCH flag claiming its way to the target", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
  });
  afterEach(() => vi.useRealTimers());

  const march = () => {
    const runtime = new SimulationRuntime({
      now: () => Date.now(),
      initialPlayers: new Map([["player-1", { ...makePlayer("player-1"), manpower: 1_000 }]]),
      seedTiles: new Map(),
      initialState: { tiles: tiles(), activeLocks: [] }
    });
    const stalledAt: number[] = [];
    let idleTicks = 0;
    let endedAt: number | undefined;
    for (let tick = 0; tick < 200 && endedAt === undefined; tick += 1) {
      runtime.tickMuster(Date.now());
      const state = runtime.exportState();
      const muster = JSON.parse(state.tiles.find((t) => t.x === 10 && t.y === 10)!.musterJson ?? "{}") as { mode?: string; noTargetInRange?: boolean; inFlight?: boolean };
      if (muster.mode !== "MARCH") endedAt = Date.now();
      else {
        if (muster.noTargetInRange) stalledAt.push(Date.now());
        if (!muster.inFlight) idleTicks += 1;
      }
      vi.advanceTimersByTime(1_000);
    }
    return { stalledAt, idleTicks, endedAt };
  };

  it("never reads as stalled, and starts the next tile as soon as the last one is taken", () => {
    const { stalledAt, idleTicks, endedAt } = march();
    expect(endedAt).toBeDefined();
    expect(stalledAt).toEqual([]);
    expect(idleTicks).toBeLessThanOrEqual(LAST_Y - 10);
  });
});
