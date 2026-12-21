import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { makePlayer } from "./muster-march-test-support.js";

// Owner 2026-12-09: a flag that finishes its orders stays on Hold (keeping what it holds; since Run 7 it stops
// refilling, muster-fill-pause.test.ts) but says it is awaiting orders, until the player gives it new ones or clears it.
const marchDoneRuntime = (isAi = false): SimulationRuntime =>
  new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([["player-1", { ...makePlayer("player-1"), isAi }]]),
    initialState: {
      tiles: [
        {
          x: 10,
          y: 10,
          terrain: "LAND",
          ownerId: "player-1",
          ownershipState: "SETTLED",
          muster: { ownerId: "player-1", amount: 60, mode: "MARCH", targetX: 11, targetY: 10, updatedAt: 1_000 }
        },
        { x: 11, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" }
      ],
      activeLocks: []
    }
  });

const musterAt = (runtime: SimulationRuntime) => {
  const tile = runtime.exportState().tiles.find((t) => t.x === 10 && t.y === 10);
  return tile?.musterJson ? JSON.parse(tile.musterJson) : undefined;
};

describe("a flag that finished its orders awaits new ones", () => {
  it("marks a march that reached its target as awaiting orders and tells the player", () => {
    const runtime = marchDoneRuntime();
    const seen: SimulationEvent[] = [];
    runtime.onEvent((event) => seen.push(event));
    runtime.tickMuster(1_000);

    expect(musterAt(runtime)).toMatchObject({ mode: "HOLD", amount: 60, awaitingOrders: { at: 1_000, x: 11, y: 10 } });
    const player = runtime.exportState().players.find((entry) => entry.id === "player-1");
    expect(player?.eventLog).toEqual([expect.objectContaining({ type: "MARCH_COMPLETE", x: 10, y: 10 })]);
    expect(seen.some((event) => event.eventType === "PLAYER_MESSAGE" && event.playerId === "player-1" && event.payloadJson.includes("MARCH_COMPLETE"))).toBe(true);
  });

  const setMuster = async (runtime: SimulationRuntime, payload: Record<string, unknown>): Promise<void> => {
    runtime.submitCommand({
      commandId: `set-${JSON.stringify(payload)}`,
      sessionId: "session-1",
      playerId: "player-1",
      clientSeq: 1,
      issuedAt: 1_000,
      type: "SET_MUSTER",
      payloadJson: JSON.stringify({ x: 10, y: 10, ...payload })
    });
    await Promise.resolve();
  };

  it("drops the awaiting-orders mark once the player gives the flag new orders", async () => {
    const runtime = marchDoneRuntime();
    runtime.tickMuster(1_000);
    await setMuster(runtime, { mode: "ADVANCE" });

    const muster = musterAt(runtime);
    expect(muster?.mode).toBe("ADVANCE");
    expect(muster?.awaitingOrders).toBeUndefined();
  });

  it("counts the Orders sheet's Stay as orders", async () => {
    const runtime = marchDoneRuntime();
    runtime.tickMuster(1_000);
    await setMuster(runtime, { mode: "HOLD", focus: "NONE" });
    expect(musterAt(runtime)?.awaitingOrders).toBeUndefined();
  });

  it("keeps the mark through a commitment change, which gives no orders", async () => {
    const runtime = marchDoneRuntime();
    runtime.tickMuster(1_000);
    await setMuster(runtime, { mode: "HOLD", commitManpower: 40 });
    expect(musterAt(runtime)).toMatchObject({ mode: "HOLD", commitManpower: 40, awaitingOrders: { at: 1_000, x: 11, y: 10 } });
  });

  it("leaves AI flags unmarked: their planner gives new orders on its own", () => {
    const runtime = marchDoneRuntime(true);
    runtime.tickMuster(1_000);
    const muster = musterAt(runtime);
    expect(muster?.mode).toBe("HOLD");
    expect(muster?.awaitingOrders).toBeUndefined();
  });
});
